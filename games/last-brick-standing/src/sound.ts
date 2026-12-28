// Real recordings, picked by ear and mixed by what happens. See public/CREDITS.md.
import { HALF } from './fall';
import type { Happened } from './game';
import type { Place } from './level';
import { Mood } from './mood';
import { isMetal, type Block, type Kind } from './structure';

/** How many recordings of each, how loud, how many at once, and the shortest time between two. */
const SOUNDS = {
  glass_break: [4, 0.6, 7, 0.03],
  stone_break: [3, 0.7, 6, 0.03],
  stone_hit: [4, 0.6, 5, 0.03],
  metal_hit: [4, 0.8, 5, 0.04],
  bat: [1, 0.7, 3, 0.05],
  glass_big: [1, 0.7, 2, 0.4],
  collapse: [1, 0.75, 2, 0.5],
  wood_break: [4, 0.65, 7, 0.03],
  wood_hit: [4, 0.6, 5, 0.03],
  wood_collapse: [1, 0.75, 2, 0.5],
  log_land: [1, 0.9, 3, 0.06],
  winch: [1, 0.35, 1, 0.05],
  stone_collapse: [1, 0.75, 2, 0.5],
  gate_move: [1, 0.5, 1, 0.5],
  gate_slam: [1, 0.8, 2, 0.2],
  cannon: [1, 0.8, 2, 0.2],
  stone_ball: [1, 0.7, 3, 0.05],
  chain_cut: [1, 0.7, 2, 0.1],
  creak: [1, 0.45, 1, 0.8],
  catch: [1, 0.6, 2, 0.1],
  lost: [1, 0.8, 1, 0.3],
} as const;
type Name = keyof typeof SOUNDS;
/** The music and the background of each place, and where the loops start and end inside their files: mp3 adds a little silence. */
const PLACES = {
  glasshouse: { music: [0.1, 65.184739], ambience: [0.5, 26.5] },
  mill: { music: [0.1, 88.988889], ambience: [0.5, 26.5] },
  castle: { music: [0.1, 86.5], ambience: [0.5, 26.5] },
} as const satisfies Partial<Record<Place, unknown>>;
type Heard = keyof typeof PLACES;
/** What a big collapse sounds like there. */
const FALLS = { glasshouse: 'collapse', mill: 'wood_collapse', castle: 'stone_collapse' } as const;

const WOODEN = new Set(['leg', 'jib', 'truss', 'shelf', 'log']);
/** What something is made of, for the ear. */
const stuff = (k: Kind | 'chain', b?: Block) =>
  b?.part === 'pane' || k === 'glass' || k === 'ice'
    ? 'glass'
    : b?.part !== 'key' && (k === 'hard' || isMetal(k, b))
      ? 'metal'
      : k === 'wood' || k === 'post' || k === 'beam' || (b?.part && WOODEN.has(b.part))
        ? 'wood'
        : 'stone';

/** What each pipe of the organ plays, in half tones: the taller, the lower, and all of it fits together. */
const NOTES = [0, -5, 0, 9, 7, 4, -3, -8, -12, -8, -3, 4, 7, 9, 0, -5, 0];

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
  private place: Heard = 'glasshouse';
  private gateWas = '';
  private loops: { s: AudioBufferSourceNode; g: GainNode }[] = [];
  private buffers = new Map<string, AudioBuffer>();
  private playing = new Map<Name, number>();
  private last = new Map<Name, number>();
  private mood = new Mood();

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
      // The game plays on without any that fail
      const all = Object.entries(SOUNDS).flatMap(([name, [n]]) =>
        Array.from({ length: n }, (_, i) => this.load(`${name}_${i}`).then((b) => void this.buffers.set(`${name}_${i}`, b), () => {})),
      );
      void Promise.all(all).then(() => this.settle());
    }
    if (this.ctx.state !== 'running') void this.ctx.resume();
  }
  private async load(f: string) {
    return this.ctx!.decodeAudioData(await (await fetch(`${import.meta.env.BASE_URL}sounds/${f}.mp3`)).arrayBuffer());
  }
  /** Another world has its own music and background. */
  go(where: Place) {
    this.gateWas = '';
    // Until the Ice Cavern has its own
    const place = where === 'cavern' ? 'glasshouse' : where;
    if (place === this.place) return;
    this.place = place;
    if (this.loops.length) void this.settle();
  }
  /** Fade out what plays, then load and start what belongs here. Only one place is kept: music takes a lot of memory. */
  private async settle() {
    const c = this.ctx!,
      place = this.place,
      { music, ambience } = PLACES[place];
    for (const { s, g } of this.loops.splice(0)) {
      g.gain.setTargetAtTime(0, c.currentTime, 0.4);
      s.stop(c.currentTime + 2);
    }
    this.layers = [];
    try {
      const b = await this.load(`ambience_${place}_0`);
      if (place !== this.place) return;
      this.loop(b, ambience, 0.3, this.out!);
      const bs = await Promise.all(['calm', 'mid', 'full'].map((l) => this.load(`${place}_${l}`)));
      if (place !== this.place) return;
      const at = c.currentTime + 0.1;
      this.layers = bs.map((q, i) => this.loop(q, music, LEVELS[this.mood.level][i], this.tune!, at));
    } catch {
      // The game plays on without it
    }
  }
  private loop(b: AudioBuffer, [from, to]: readonly [number, number], loud: number, into: GainNode, at = 0) {
    const s = this.ctx!.createBufferSource(),
      g = this.ctx!.createGain();
    s.buffer = b;
    s.loop = true;
    s.loopStart = from;
    s.loopEnd = to;
    g.gain.value = loud;
    s.connect(g).connect(into);
    s.start(at, from);
    this.loops.push({ s, g });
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
    if (!this.layers.length || level === was) return;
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
    return { s, g };
  }

  /** The winch of the crane, for as long as it turns. */
  winch(on: boolean, x: number) {
    if (on) this.play('winch', 1, x);
  }

  /** The gate of the Gatehouse slams shut, and rattles up again. */
  gate(phase: string) {
    const was = this.gateWas;
    this.gateWas = phase;
    if (phase === was) return;
    if (phase === 'closed') this.play('gate_slam');
    if (phase !== 'raise') return;
    // The recording is longer than the gate takes
    const p = this.play('gate_move');
    p?.g.gain.setTargetAtTime(0, this.ctx!.currentTime + 1.3, 0.12);
    p?.s.stop(this.ctx!.currentTime + 2);
  }

  /** `pitch` is lower for the replay. */
  hear(list: Happened[], pitch = 1) {
    for (const h of list)
      switch (h.t) {
        case 'hit': {
          const what = stuff(h.kind, h.block);
          // Glass breaks at once, so its break is all you hear
          if (h.kind !== 'chain' && what !== 'glass') this.play(`${what}_hit`, h.block?.state === 'gone' ? 0.35 : 0.9, h.x, pitch);
          if (h.block && h.block.carries >= 4 && h.block.state === 'up') this.play('creak', 1, h.x, pitch);
          break;
        }
        case 'break': {
          const what = stuff(h.block.kind, h.block);
          if (h.block.part === 'shot') this.play('stone_ball', 1, h.x, pitch);
          else if (h.block.part === 'mirror') this.play('glass_big', 0.6, h.x, pitch);
          else if (what === 'metal') this.play('metal_hit', 1, h.x, pitch * 0.8);
          else this.play(`${what}_break`, 0.6 + Math.min(0.4, h.speed * 0.05), h.x, pitch);
          break;
        }
        case 'crack':
          // Each hit sounds higher than the last, whether it takes three or eight
          this.play(h.part === 'key' ? 'stone_break' : h.part === 'pipe' ? 'glass_break' : 'chain_cut', 0.9, h.x, pitch * (0.85 + 0.5 / h.left));
          break;
        case 'cut':
          this.play('chain_cut', 1, h.x, pitch);
          break;
        case 'loose':
          this.play('creak', 1, h.x, pitch * 0.9);
          if (h.count >= 5) this.play(FALLS[this.place], 0.9, h.x, pitch);
          break;
        case 'land':
          if (h.block.part === 'log' || h.block.part === 'jib') this.play('log_land', Math.min(1.2, 0.4 + h.force * 0.03), h.x, pitch);
          else if (h.force > 3) {
            const what = stuff(h.kind);
            this.play(what === 'glass' ? 'stone_hit' : `${what}_hit`, Math.min(0.8, h.force * 0.07), h.x, pitch * 0.85);
          }
          break;
        case 'rib':
          this.play('metal_hit', 1.2, h.x, pitch * 0.6);
          this.play(this.place === 'glasshouse' ? 'glass_big' : 'chain_cut', 1.2, h.x, pitch);
          if (this.place !== 'castle') this.play(FALLS[this.place], h.left ? 0.7 : 1.2, h.x, pitch);
          // At the Gatehouse, first a chain goes, then the gate drops, then all of it
          else if (h.left < 2) this.play(h.left ? 'gate_slam' : 'stone_collapse', 1.2, h.x, pitch * (h.left ? 0.75 : 1));
          break;
        case 'note':
          // Until there are organ notes to pick from
          this.play('catch', 0.55, h.x, pitch * 2 ** (NOTES[h.pipe] / 12));
          break;
        case 'shot':
          this.play('cannon', 1, h.x, pitch);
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
