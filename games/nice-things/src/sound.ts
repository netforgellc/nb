// Everything you hear. All of it is recorded, see assets/sounds/CREDITS.md. Nothing here changes the rules.
import { Music, type Mood } from './music';
import { STUFF } from './room';
import type { Event, Sim } from './sim';

const FILES = import.meta.glob<string>('../assets/sounds/*.mp3', { query: '?url', import: 'default', eager: true });
/** How loud each sound is, how many versions it has, and the least time between two of them, in seconds. */
export const CLIPS = {
  small_break: { loud: 0.85, n: 6, gap: 0.055 },
  big_break: { loud: 1, n: 3, gap: 0.12 },
  crunch: { loud: 0.4, n: 4, gap: 0.13 },
  shelf_crash: { loud: 1, n: 2, gap: 0.12 },
  table_hit: { loud: 0.95, n: 3, gap: 0.07 },
  toss_kick: { loud: 0.8, n: 3, gap: 0.05 },
  tick: { loud: 0.7, n: 3, gap: 0.05 },
  charge: { loud: 0.8, n: 1, gap: 0 },
  bump: { loud: 0.95, n: 1, gap: 0.1 },
  juggle: { loud: 0.8, n: 1, gap: 0.04 },
  tower_wobble: { loud: 0.75, n: 1, gap: 0.3 },
  tower_fall: { loud: 1.25, n: 1, gap: 1 },
  drum_roll: { loud: 0.7, n: 1, gap: 2 },
  sneeze: { loud: 1, n: 1, gap: 0 },
  ching: { loud: 0.75, n: 1, gap: 0 },
  stamp: { loud: 0.95, n: 1, gap: 0.05 },
  secret: { loud: 0.8, n: 1, gap: 0 },
} as const;
export type Clip = keyof typeof CLIPS;
/** Half tones up for each hit of a juggle, so that a long one plays a tune. */
const SCALE = [0, 2, 4, 7, 9, 12];
interface How { loud?: number; pitch?: number; pan?: number; wait?: number }

/** What a moment in the room sounds like. */
export function soundsOf(e: Event, falling: boolean, foot = { x: 0, z: 0 }): [Clip, How?][] {
  if (e.type === 'break') return [[STUFF[e.kind].bits >= 8 ? 'big_break' : 'small_break']];
  if (e.type === 'wood') {
    // The foot of the tower has its own crash.
    if (falling && Math.hypot(e.x - foot.x, e.z - foot.z) < 0.01) return [];
    return [['shelf_crash', e.w < 1 ? { loud: 0.65, pitch: 1.25 } : {}]];
  }
  switch (e.type) {
    case 'flip': return [['table_hit', { pitch: e.power > 0.5 ? 0.92 : 1.12 }]];
    case 'knock': return [['table_hit', { loud: 0.6, pitch: 1.2 }]];
    case 'toss': case 'kick': return [['toss_kick', { pitch: e.type === 'kick' ? 0.9 : 1.05 }]];
    case 'juggle': return [['juggle', { pitch: 2 ** (SCALE[Math.min(SCALE.length, e.power) - 1]! / 12) }], ['toss_kick', { loud: 0.5 }]];
    // Cloth, a dragged table and the fan make do with the swish and the knock of wood.
    case 'cloth': return e.power ? [['toss_kick', { pitch: 0.75 }], ['table_hit']] : [['toss_kick', { pitch: 0.75 }]];
    case 'drag': return [['table_hit', { loud: Math.min(0.5, 0.15 + e.power * 0.04), pitch: 0.8 }]];
    case 'spin': case 'whirl': return [['toss_kick', { loud: 0.7 + e.power * 0.5, pitch: 0.55 + e.power * 0.3 }]];
    // The warehouse makes do as well, until it has sounds of its own.
    case 'drive': return [['shelf_crash', { loud: 0.5, pitch: 0.7 }], ['charge', { loud: 0.7, pitch: 0.7 }]];
    case 'ram': return [['shelf_crash', { loud: Math.min(1, 0.4 + e.power * 0.06), pitch: 0.8 }]];
    case 'dead': return [['bump', { pitch: 0.8 }]];
    case 'lever': return [['stamp', { pitch: 0.8 }]];
    case 'fire': return [['toss_kick', { pitch: 0.8 }], ['table_hit', { loud: 0.7 }]];
    case 'bump': return [['bump']];
    case 'charge': return [['charge']];
    case 'wobble': return [['tower_wobble', { loud: Math.min(1.2, 0.7 + e.power * 0.1) }]];
    case 'fall': return [['tower_wobble', { loud: 1.2, pitch: 0.8 }]];
    case 'ready': return [['drum_roll']];
    case 'sneeze': return [['sneeze']];
    case 'clump': return [['crunch', { loud: 1.6 }]];
    default: return [];
  }
}

export class Sound {
  private c: AudioContext | null = null;
  private fx!: GainNode;
  private band!: GainNode;
  private music: Music | null = null;
  private raw = new Map<string, Promise<ArrayBuffer | null>>();
  private clips = new Map<string, AudioBuffer>();
  private last = new Map<Clip, { at: number; k: number }>();
  private gallop: GainNode | null = null;
  /** When the drum last rolled, and whether the tower has landed. */
  private roll = 0;
  private crashed = false;
  /** Names of what was really started, for the scripted checks. */
  readonly log: string[] = [];

  constructor(public effects: number, public tunes: number) {
    // Fetched right away, so that the first crash is not a silent one. Playing has to wait for a press.
    for (const [path, url] of Object.entries(FILES)) this.raw.set(path.slice(path.lastIndexOf('/') + 1, -4), fetch(url).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null));
  }

  /** Call on every press: browsers only allow sound after one, and phones stop it after a call. */
  wake(): void {
    if (this.c) { if (this.c.state !== 'running') this.c.resume().catch(() => {}); return; }
    const c = (this.c = new AudioContext());
    c.resume().catch(() => {});
    // A chain of smashes is held down by a limiter. The music goes past it, or every crash would push it away.
    const limit = c.createDynamicsCompressor(), ceiling = c.createWaveShaper();
    limit.threshold.value = -14;
    limit.ratio.value = 9;
    limit.attack.value = 0.002;
    limit.release.value = 0.12;
    ceiling.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * 1.2) / 1.2);
    ceiling.connect(c.destination);
    this.fx = c.createGain();
    this.band = c.createGain();
    this.fx.connect(limit).connect(ceiling);
    this.band.connect(ceiling);
    this.volume(this.effects, this.tunes);
    this.music = new Music(c, this.band, this.clips);
    for (const [name, raw] of this.raw) void raw.then((b) => b && c.decodeAudioData(b)).then((b) => b && this.clips.set(name, b)).catch(() => {}); // the game is fine without
    this.raw.clear();
  }
  /** The page is put away. */
  rest(): void { this.c?.suspend().catch(() => {}); }

  /** From 0 to 1, where 0.7 is as loud as the recordings were chosen at. */
  volume(effects: number, tunes: number): void {
    [this.effects, this.tunes] = [effects, tunes];
    if (!this.c) return;
    this.fx.gain.value = (effects / 0.7) ** 1.5 * 0.8;
    this.band.gain.value = (tunes / 0.7) ** 1.5 * 0.45;
  }

  play(clip: Clip, { loud = 1, pitch = 1, pan = 0, wait = 0 }: How = {}): GainNode | null {
    const { c } = this, how = CLIPS[clip], was = this.last.get(clip);
    if (!c || c.state !== 'running') return null;
    const at = c.currentTime + wait;
    if (was && at - was.at < how.gap) return null;
    // Never the same version twice running.
    const k = how.n > 1 ? ((was?.k ?? 0) + 1 + Math.floor(Math.random() * (how.n - 1))) % how.n : 0;
    const buffer = this.clips.get(how.n > 1 ? `${clip}_${k}` : clip);
    if (!buffer) return null;
    this.last.set(clip, { at, k });
    const src = c.createBufferSource(), gain = c.createGain(), side = c.createStereoPanner();
    src.buffer = buffer;
    // What repeats varies a little. A tune has to stay in tune.
    src.playbackRate.value = pitch * (how.n > 1 ? 0.95 + Math.random() * 0.1 : 1);
    gain.gain.value = how.loud * loud;
    side.pan.value = Math.max(-0.6, Math.min(0.6, pan));
    src.connect(gain).connect(side).connect(this.fx);
    src.start(at);
    if (this.log.length < 4000) this.log.push(clip);
    return gain;
  }

  hear(e: Event, sim: Sim): void {
    const falling = sim.tower.state !== 'stand', pan = (e.x - sim.bull.x) / 11;
    for (const [clip, how] of soundsOf(e, falling, sim.room.tower)) {
      const gain = this.play(clip, { ...how, pan });
      if (clip === 'charge' && gain) this.gallop = gain;
      if (clip === 'drum_roll') this.roll = sim.time;
    }
    // The big crash comes when the first of the giant pieces lands, not when the tower starts to lean.
    if (falling && !this.crashed && ((e.type === 'break' && e.y < 0.6 && STUFF[e.kind].bits >= 8) || (e.type === 'wood' && sim.tower.state === 'down'))) { this.crashed = true; this.play('tower_fall'); }
  }

  /** A new go. */
  fresh(): void {
    this.crashed = false;
    this.roll = 0;
    this.music?.restart();
  }

  /** Every frame. crunched: how many shards he has just stepped on. */
  update(sim: Sim, mood: Mood, crunched: number): void {
    const { c } = this;
    if (!c || c.state !== 'running') return;
    if (this.clips.has('menuet') && this.clips.has('finale')) this.music!.update(mood);
    const b = sim.bull;
    if (crunched) this.play('crunch', { loud: Math.min(1.3, 0.5 + crunched * 0.12) });
    // The hooves stop when he does.
    if (this.gallop && b.mode !== 'run' && b.mode !== 'skid') { this.gallop.gain.setTargetAtTime(0, c.currentTime, 0.04); this.gallop = null; }
    // The drum rolls again when he comes back to the tower, but not all the time.
    if (sim.ready && sim.tower.state === 'stand' && (mood === 'polite' || mood === 'frantic') && sim.time - this.roll > 8 && Math.hypot(b.x - sim.room.tower.x, b.z - sim.room.tower.z) < 2.6) { this.roll = sim.time; this.play('drum_roll', { loud: 0.7 }); }
  }
  get tune(): string | null { return this.music?.tune ?? null; }
}
