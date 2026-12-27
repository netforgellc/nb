// Real recordings, picked and mixed by what happens. See public/CREDITS.md.
import { HALF } from './fall';
import type { Happened } from './game';
import type { Kind } from './structure';

const isWood = (k: Kind | 'chain') => k === 'wood' || k === 'post' || k === 'beam';

const FILES = {
  stoneHit: ['stone_hit_0', 'stone_hit_1', 'stone_hit_2'],
  stoneBreak: ['stone_break_0', 'stone_break_1', 'stone_break_2'],
  woodHit: ['wood_hit_0', 'wood_hit_1'],
  woodBreak: ['wood_break_0', 'wood_break_1'],
  creak: ['creak_0', 'creak_1', 'creak_2'],
  chain: ['chain_0', 'chain_1'],
  bat: ['bat_0', 'bat_1'],
  collapse: ['collapse'],
  rubble: ['rubble'],
  woodFall: ['wood_fall'],
};
type Name = keyof typeof FILES;
/** At most this many of one kind at once, and this long between two. */
const MOST: Partial<Record<Name, [number, number]>> = { stoneBreak: [5, 0.04], stoneHit: [6, 0.03], woodHit: [6, 0.03], woodBreak: [5, 0.04], creak: [2, 0.4] };

export class Sound {
  volume = 0; // off until the sounds get their own pass
  private ctx?: AudioContext;
  private out?: GainNode;
  private buffers = new Map<string, AudioBuffer>();
  private playing = new Map<Name, number>();
  private last = new Map<Name, number>();

  /** Browsers only allow sound after a tap or key. */
  wake() {
    if (!this.ctx) {
      const c = (this.ctx = new AudioContext());
      this.out = c.createGain();
      this.out.gain.value = this.volume;
      const squeeze = c.createDynamicsCompressor();
      squeeze.threshold.value = -16;
      squeeze.ratio.value = 5;
      // Rounds off the very loudest moments instead of letting them crackle
      const soft = c.createWaveShaper();
      soft.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh(((i - 512) / 512) * 1.4) * 0.92);
      this.out.connect(squeeze).connect(soft).connect(c.destination);
      for (const f of Object.values(FILES).flat())
        fetch(`${import.meta.env.BASE_URL}sounds/${f}.mp3`)
          .then((r) => r.arrayBuffer())
          .then((b) => c.decodeAudioData(b))
          .then((b) => this.buffers.set(f, b))
          .catch(() => {}); // the game plays on without it
    }
    if (this.ctx.state !== 'running') void this.ctx.resume();
  }
  setVolume(v: number) {
    this.volume = v;
    if (this.out) this.out.gain.value = v;
  }
  hush() {
    void this.ctx?.suspend();
  }

  play(name: Name, loud: number, x = 0, pitch = 1) {
    const c = this.ctx,
      files = FILES[name],
      b = this.buffers.get(files[Math.floor(Math.random() * files.length)]);
    if (!c || !b || c.state !== 'running') return;
    const [most, gap] = MOST[name] ?? [3, 0.05],
      now = c.currentTime;
    if ((this.playing.get(name) ?? 0) >= most || now - (this.last.get(name) ?? -9) < gap) return;
    this.playing.set(name, (this.playing.get(name) ?? 0) + 1);
    this.last.set(name, now);
    const s = c.createBufferSource(),
      g = c.createGain(),
      p = c.createStereoPanner();
    s.buffer = b;
    s.playbackRate.value = pitch * (0.92 + Math.random() * 0.16);
    g.gain.value = Math.min(1, loud);
    p.pan.value = Math.max(-0.7, Math.min(0.7, (x / HALF) * 0.7));
    s.connect(g).connect(p).connect(this.out!);
    s.onended = () => this.playing.set(name, (this.playing.get(name) ?? 1) - 1);
    s.start();
  }

  hear(list: Happened[]) {
    for (const h of list)
      switch (h.t) {
        case 'hit':
          if (h.kind === 'chain') this.play('chain', 0.8, h.x, 1.1);
          else this.play(isWood(h.kind) ? 'woodHit' : 'stoneHit', 0.55, h.x);
          if (h.block && h.block.carries >= 4 && h.block.state === 'up') this.play('creak', 0.5, h.x);
          break;
        case 'break':
          this.play(isWood(h.block.kind) ? 'woodBreak' : 'stoneBreak', 0.35 + Math.min(0.45, h.speed * 0.05), h.x, h.block.w > 2 ? 0.7 : 1);
          break;
        case 'cut':
          this.play('chain', 0.9, h.x, 0.9);
          break;
        case 'loose':
          if (h.count >= 2) this.play('creak', 0.7, h.x, 0.85);
          if (h.count >= 5) {
            this.play(Math.random() < 0.5 ? 'collapse' : 'woodFall', 0.7, h.x);
            this.play('rubble', 0.5, h.x);
          }
          break;
        case 'land':
          this.play(h.kind === 'stone' ? 'stoneHit' : 'woodHit', Math.min(0.7, h.force * 0.06), h.x, 0.85);
          break;
        case 'wall':
          this.play('stoneHit', 0.16, h.x, 1.5);
          break;
        case 'bat':
          this.play('bat', 0.3, h.x, 0.75);
          break;
        case 'stun':
          this.play('bat', 0.9, h.x, 0.45);
          break;
      }
  }
}
