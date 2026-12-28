// Real recordings, picked by ear and mixed by what happens. See public/CREDITS.md.
import { HALF } from './fall';
import type { Happened } from './game';
import { Mood } from './mood';
import type { Block, Kind } from './structure';

/** How many recordings of each, how loud, how many at once, and the shortest time between two. */
const SOUNDS = {
  glass_break: [4, 0.6, 7, 0.03],
  stone_break: [3, 0.7, 6, 0.03],
  stone_hit: [4, 0.6, 5, 0.03],
  metal_hit: [4, 0.8, 5, 0.04],
  bat: [1, 0.7, 3, 0.05],
  glass_big: [1, 0.7, 2, 0.4],
  collapse: [1, 0.75, 2, 0.5],
  chain_cut: [1, 0.7, 2, 0.1],
  creak: [1, 0.45, 1, 0.8],
  catch: [1, 0.6, 2, 0.1],
  lost: [1, 0.8, 1, 0.3],
} as const;
type Name = keyof typeof SOUNDS;
/** Where the loops start and end inside their files: mp3 adds a little silence at the ends. */
const MUSIC = { files: ['music_calm', 'music_mid', 'music_full'], from: 0.1, to: 65.184739 };
const AMBIENCE = { file: 'ambience_0', from: 0.5, to: 26.5 };

/** What something is made of, for the ear. Wood borrows the stone sounds until its own world is built. */
const stuff = (k: Kind | 'chain', b?: Block) =>
  b?.part === 'pane' || k === 'glass' || k === 'ice' ? 'glass' : b?.part || k === 'steel' || k === 'hard' || k === 'chain' ? 'metal' : 'stone';

/** How loud each layer is at each level. The first layer alone sounds muffled, so the second is never quite off. */
const LEVELS = [
  [0.7, 0.45, 0.12],
  [0.7, 0.7, 0.35],
  [0.7, 0.7, 0.7],
];

export class Sound {
  volume = 0.8;
  music = 0.6;
  private ctx?: AudioContext;
  private out?: GainNode;
  private tune?: GainNode;
  private layers: GainNode[] = [];
  private buffers = new Map<string, AudioBuffer>();
  private playing = new Map<Name, number>();
  private last = new Map<Name, number>();
  private mood = new Mood();
  private set = false;

  /** Browsers only allow sound after a tap or key. */
  wake() {
    if (!this.ctx) {
      const c = (this.ctx = new AudioContext()),
        squeeze = c.createDynamicsCompressor();
      squeeze.threshold.value = -10;
      squeeze.ratio.value = 4;
      squeeze.connect(c.destination);
      this.out = c.createGain();
      this.out.gain.value = this.volume;
      this.out.connect(squeeze);
      this.tune = c.createGain();
      this.tune.gain.value = this.music;
      this.tune.connect(squeeze);
      const load = async (f: string) => c.decodeAudioData(await (await fetch(`${import.meta.env.BASE_URL}sounds/${f}.mp3`)).arrayBuffer());
      // The game plays on without any that fail
      const all = Object.entries(SOUNDS).flatMap(([name, [n]]) =>
        Array.from({ length: n }, (_, i) => load(`${name}_${i}`).then((b) => void this.buffers.set(`${name}_${i}`, b), () => {})),
      );
      void Promise.all(all)
        .then(() => load(AMBIENCE.file))
        .then((b) => this.loop(b, AMBIENCE, 0.3, this.out!))
        .then(() => Promise.all(MUSIC.files.map(load)))
        .then((bs) => {
          const at = c.currentTime + 0.1;
          this.layers = bs.map((b, i) => this.loop(b, MUSIC, LEVELS[0][i], this.tune!, at));
        })
        .catch(() => {});
    }
    if (this.ctx.state !== 'running') void this.ctx.resume();
  }
  private loop(b: AudioBuffer, { from, to }: { from: number; to: number }, loud: number, into: GainNode, at = 0) {
    const s = this.ctx!.createBufferSource(),
      g = this.ctx!.createGain();
    s.buffer = b;
    s.loop = true;
    s.loopStart = from;
    s.loopEnd = to;
    g.gain.value = loud;
    s.connect(g).connect(into);
    s.start(at, from);
    return g;
  }
  setVolume(v: number) {
    this.volume = v;
    if (this.out) this.out.gain.value = v;
  }
  setMusic(v: number) {
    this.music = v;
    if (this.tune) this.tune.gain.value = v;
  }
  hush() {
    void this.ctx?.suspend();
  }
  /** The music fills out as the streak grows, and stays up for a good while after it. */
  follow(streak: number, dt: number) {
    const was = this.mood.level,
      level = this.mood.step(streak, dt);
    if (!this.layers.length || (level === was && this.set)) return;
    this.set = true;
    this.layers.forEach((g, i) => g.gain.setTargetAtTime(LEVELS[level][i], this.ctx!.currentTime, level > was ? 0.35 : 2.5));
  }

  play(name: Name, loud = 1, x = 0, pitch = 1) {
    const c = this.ctx,
      [n, level, most, gap] = SOUNDS[name],
      b = this.buffers.get(`${name}_${Math.floor(Math.random() * n)}`);
    if (!c || !b || c.state !== 'running') return;
    const now = c.currentTime,
      busy = this.playing.get(name) ?? 0;
    if (busy >= most || now - (this.last.get(name) ?? -9) < gap) return;
    this.playing.set(name, busy + 1);
    this.last.set(name, now);
    const s = c.createBufferSource(),
      g = c.createGain(),
      p = c.createStereoPanner();
    s.buffer = b;
    s.playbackRate.value = pitch * (0.95 + Math.random() * 0.1);
    g.gain.value = level * Math.min(1.2, loud);
    p.pan.value = Math.max(-0.6, Math.min(0.6, (x / HALF) * 0.6));
    s.connect(g).connect(p).connect(this.out!);
    s.onended = () => this.playing.set(name, (this.playing.get(name) ?? 1) - 1);
    s.start();
  }

  /** `pitch` is lower for the replay. */
  hear(list: Happened[], pitch = 1) {
    for (const h of list)
      switch (h.t) {
        case 'hit': {
          const what = stuff(h.kind, h.block);
          // Glass breaks at once, so its break is all you hear
          if (h.kind !== 'chain' && what !== 'glass') this.play(what === 'metal' ? 'metal_hit' : 'stone_hit', h.block?.state === 'gone' ? 0.35 : 0.9, h.x, pitch);
          if (h.block && h.block.carries >= 4 && h.block.state === 'up') this.play('creak', 1, h.x, pitch);
          break;
        }
        case 'break': {
          const what = stuff(h.block.kind, h.block);
          if (h.block.part === 'mirror') this.play('glass_big', 0.6, h.x, pitch);
          else if (what === 'metal') this.play('metal_hit', 1, h.x, pitch * 0.8);
          else this.play(what === 'glass' ? 'glass_break' : 'stone_break', 0.6 + Math.min(0.4, h.speed * 0.05), h.x, pitch);
          break;
        }
        case 'cut':
          this.play('chain_cut', 1, h.x, pitch);
          break;
        case 'loose':
          this.play('creak', 1, h.x, pitch * 0.9);
          if (h.count >= 5) this.play('collapse', 0.9, h.x, pitch);
          break;
        case 'land':
          if (h.force > 3) this.play(stuff(h.kind) === 'metal' ? 'metal_hit' : 'stone_hit', Math.min(0.8, h.force * 0.07), h.x, pitch * 0.85);
          break;
        case 'rib':
          this.play('metal_hit', 1.2, h.x, pitch * 0.6);
          this.play('collapse', h.left ? 0.8 : 1.2, h.x, pitch);
          this.play('glass_big', 1, h.x, pitch);
          break;
        case 'blast':
          this.play('collapse', 0.7, h.x, pitch * 1.3);
          break;
        case 'bat':
        case 'held':
          this.play('bat', h.t === 'held' ? 0.6 : 1, 0, pitch);
          break;
        case 'power':
          this.play('catch', 1, h.x, pitch);
          break;
        case 'stun':
          this.play('metal_hit', 1.2, h.x, pitch * 0.55);
          break;
        case 'lost':
          this.play('lost', 1);
          break;
      }
  }
}
