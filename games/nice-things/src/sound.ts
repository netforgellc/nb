// Everything you hear. All of it is recorded, see assets/sounds/CREDITS.md. Nothing here changes the rules.
import { Market } from './grocery';
import { BANDS, isTune, Music, type Band, type Mood } from './music';
import { STUFF, SHELF_L, type Kind, type Room } from './room';
import type { Event, Sim } from './sim';
import { FOUNTAIN, Street } from './street';
import { PIANO_HITS, Yard } from './yard';

const FILES = import.meta.glob<string>('../assets/sounds/*.mp3', { query: '?url', import: 'default', eager: true });
const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1, -4);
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
  cloth: { loud: 0.9, n: 2, gap: 0.08 },
  drag: { loud: 0.7, n: 3, gap: 0.16 },
  forklift: { loud: 0.85, n: 1, gap: 0.3 },
  beep: { loud: 0.4, n: 1, gap: 1.8 },
  crate: { loud: 0.85, n: 4, gap: 0.06 },
  lever: { loud: 1, n: 1, gap: 0 },
  barrel: { loud: 1, n: 2, gap: 0.07 },
  chair: { loud: 0.75, n: 3, gap: 0.12 },
  leap: { loud: 1.2, n: 1, gap: 0 },
  flop: { loud: 1.2, n: 1, gap: 0 },
  gavel: { loud: 0.95, n: 1, gap: 0.1 },
  gong: { loud: 1.1, n: 1, gap: 1 },
  gate: { loud: 0.9, n: 1, gap: 1 },
  bell: { loud: 0.85, n: 1, gap: 0.3 },
  piano_hit: { loud: 0.95, n: 4, gap: 0.2 },
  piano_burst: { loud: 1, n: 1, gap: 0.5 },
  swing: { loud: 0.9, n: 1, gap: 0.3 },
  chandelier_crash: { loud: 1, n: 1, gap: 0.5 },
  roll: { loud: 0.9, n: 1, gap: 0.3 },
  elephant_crash: { loud: 1, n: 1, gap: 0.5 },
  giant_plate: { loud: 0.8, n: 5, gap: 0.1 },
  pop: { loud: 0.8, n: 3, gap: 0.06 },
  thud: { loud: 1, n: 3, gap: 0.07 },
  splash: { loud: 1, n: 1, gap: 0.15 },
  shop_door: { loud: 0.85, n: 1, gap: 0.4 },
  pot: { loud: 0.95, n: 3, gap: 0.06 },
  can: { loud: 0.77, n: 5, gap: 0.055 },
  jar: { loud: 0.9, n: 4, gap: 0.06 },
  box: { loud: 0.9, n: 4, gap: 0.06 },
  bottle: { loud: 0.9, n: 4, gap: 0.06 },
  squash: { loud: 0.9, n: 4, gap: 0.06 },
  melon: { loud: 1.15, n: 2, gap: 0.12 },
  fizz: { loud: 0.7, n: 3, gap: 0.1 },
  cart_crash: { loud: 1.15, n: 2, gap: 0.25 },
  geyser: { loud: 1.25, n: 1, gap: 1 },
  cans_fall: { loud: 1.5, n: 1, gap: 1 },
  metal_shelf: { loud: 1.15, n: 2, gap: 0.12 },
  tuba: { loud: 1.15, n: 2, gap: 0.15 },
  roof_fall: { loud: 1.4, n: 1, gap: 1 },
} as const;
export type Clip = keyof typeof CLIPS;
/** What is only heard round the corner. It is fetched once he gets there. */
const CORNER: ReadonlySet<string> = new Set<Clip | 'cart'>(['can', 'jar', 'box', 'bottle', 'squash', 'melon', 'fizz', 'cart', 'cart_crash', 'geyser', 'cans_fall', 'metal_shelf', 'tuba', 'roof_fall']);
/** What the goods of Fine Foods sound like when they burst. */
const GOODS: Partial<Record<Kind, Clip>> = { jam: 'jar', cereal: 'box', milk1: 'bottle', soda: 'bottle', eggs: 'squash', orange: 'squash', melon: 'melon' };
/** And what can't be broken, when it is hit. */
const HIT: Partial<Record<Kind, [Clip, How?]>> = { tuba: ['tuba'], barrel: ['barrel'], chair: ['chair'], bench: ['chair', { pitch: 0.85 }], music: ['chair', { pitch: 1.25 }], can: ['can'], dented: ['can'] };
/** What runs on until it is told to stop, and the part of the recording that goes round, in seconds. */
export const LOOPS: Record<'fan' | 'belt' | 'fountain' | 'day' | 'evening' | 'cart', { loud: number; from: number; to: number; /** No motor: it only gets louder and softer. */ even?: boolean }> = {
  fan: { loud: 0.6, from: 0.1, to: 3.8911 },
  belt: { loud: 0.6, from: 0.1, to: 4.13 },
  fountain: { loud: 0.34, from: 0.1, to: 8.6638, even: true },
  day: { loud: 0.32, from: 0.1, to: 28.1297, even: true },
  evening: { loud: 0.32, from: 0.1, to: 32.0783, even: true },
  cart: { loud: 1, from: 0.1, to: 4.3145 },
};
type Loop = keyof typeof LOOPS;
/** The forklift beeps a D sharp. Half a tone lower it fits the quartet, which plays in D. */
const IN_TUNE = 2 ** (-1 / 12);
/** Half tones up for each hit of a juggle, so that a long one plays a tune. */
const SCALE = [0, 2, 4, 7, 9, 12];
interface How { loud?: number; pitch?: number; pan?: number; wait?: number }

/** What a moment in the room sounds like. store: in Fine Foods, where shelves are metal and the tower is a pyramid of cans. */
export function soundsOf(e: Event, falling: boolean, foot = { x: 0, z: 0 }, store = false): [Clip, How?][] {
  if (e.type === 'break' && GOODS[e.kind]) return [[GOODS[e.kind]!]];
  if (e.type === 'break' && e.kind === 'pot') return [['pot']];
  if (e.type === 'break') return e.giant ? [['giant_plate']] : [[e.kind === 'crate' ? 'crate' : STUFF[e.kind].bits >= 8 ? 'big_break' : 'small_break']];
  if (e.type === 'wood') {
    if (e.quiet) return [];
    // The foot of the tower has its own crash.
    if (falling && Math.hypot(e.x - foot.x, e.z - foot.z) < 0.01) return [];
    if (store && e.d >= SHELF_L) return [['metal_shelf']];
    return [['shelf_crash', e.w < 1 ? { loud: 0.65, pitch: 1.25 } : {}]];
  }
  switch (e.type) {
    case 'flip': return [['table_hit', { pitch: e.power > 0.5 ? 0.92 : 1.12 }]];
    case 'knock': return [(e.kind && HIT[e.kind]) ?? ['table_hit', { loud: 0.6, pitch: 1.2 }]];
    case 'toss': case 'kick': return [['toss_kick', { pitch: e.type === 'kick' ? 0.9 : 1.05 }]];
    case 'juggle': return [['juggle', { pitch: 2 ** (SCALE[Math.min(SCALE.length, e.power) - 1]! / 12) }], e.kind && HIT[e.kind] ? [HIT[e.kind]![0], { ...HIT[e.kind]![1], loud: 0.6 }] : ['toss_kick', { loud: 0.5 }]];
    // Caught on his tail it takes the table along.
    case 'cloth': return e.power ? [['cloth'], ['table_hit', { loud: 0.7 }]] : [['cloth']];
    case 'drag': return [['drag', { loud: Math.min(1, 0.35 + e.power * 0.06), pitch: 0.9 }]];
    // The fan and the belt themselves are loops, see update.
    case 'spin': return [['cloth', { pitch: 0.8 }]];
    case 'drive': return [['forklift'], ['beep', { pitch: IN_TUNE }]];
    case 'ram': return [store ? ['cart_crash', { loud: Math.min(1, 0.4 + e.power * 0.09) }] : ['shelf_crash', { loud: Math.min(1, 0.4 + e.power * 0.06), pitch: 0.8 }]];
    // Out of fuel: the switch clicks, and that is all.
    case 'dead': return [['lever', { loud: 0.6, pitch: 1.3 }]];
    case 'lever': return [['lever']];
    case 'leap': return [['leap']];
    case 'flop': return [['flop', { pitch: 1.05 - e.power * 0.15 }]];
    // People: how hard they come down. Nobody cries out.
    case 'land': return [['thud', { loud: 0.45 + e.power * 0.55 }]];
    case 'splash': return [['splash']];
    case 'shut': return [['shop_door']];
    case 'sold': return [['gavel']];
    case 'gong': return [['gong']];
    case 'delivery': return [['gate']];
    case 'bell': return [['bell']];
    // Nothing comes: a dull click.
    case 'full': return [['lever', { pitch: 0.8 }]];
    // The last hit bursts it, and that has notes enough.
    case 'notes': return e.power < PIANO_HITS ? [['piano_hit']] : [];
    case 'swing': return [['swing']];
    case 'roll': return [['roll']];
    case 'crash': return [[(['piano_burst', 'chandelier_crash', 'elephant_crash'] as const)[e.power - 1]!]];
    case 'pop': return [['pop']];
    // Shards in front of the broom.
    case 'sweep': return [['crunch', { loud: 1.3, pitch: 1.1 }]];
    case 'fire': return [['toss_kick', { pitch: 0.8 }], ['table_hit', { loud: 0.7 }]];
    // While the pyramid comes down, its own crash is the loud one.
    case 'dent': return [['can', { loud: falling ? 0.45 : 1 }]];
    case 'fizz': return [['fizz']];
    // The rolling is a loop, see update. This is him jumping in.
    case 'ride': return [['cart_crash', { loud: 0.35, pitch: 1.25 }]];
    case 'geyser': return [['geyser']];
    case 'creak': return [['crate', { pitch: 0.7 }]];
    case 'collapse': return [['roof_fall']];
    case 'bump': return [['bump']];
    case 'charge': return [['charge']];
    // A pyramid of cans clatters. Nothing in it is china.
    case 'wobble': return store ? [0, 1, 2].map((k) => ['can', { wait: k * 0.07 }]) : [['tower_wobble', { loud: Math.min(1.2, 0.7 + e.power * 0.1) }]];
    case 'fall': return store ? [['can'], ['can', { wait: 0.06 }]] : [['tower_wobble', { loud: 1.2, pitch: 0.8 }]];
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
  private motor: GainNode | null = null;
  /** The elephant's wheels, and the crystals of the chandelier. */
  private wheels: GainNode | null = null;
  private crystals: GainNode | null = null;
  private loops = new Map<Loop, { src: AudioBufferSourceNode; gain: GainNode }>();
  /** When the drum last rolled, and whether the tower has landed. */
  private roll = 0;
  private crashed = false;
  /** Names of what was really started, for the scripted checks. */
  readonly log: string[] = [];

  constructor(public effects: number, public tunes: number) {
    // Fetched right away, so that the first crash is not a silent one. Playing has to wait for a press.
    for (const path of Object.keys(FILES)) { const name = nameOf(path); if (name !== 'day' && name !== 'evening' && !CORNER.has(name.replace(/_\d$/, '')) && name !== 'cool' && name !== 'hurry') this.get(name); }
  }
  /** Who plays here, and where that is. */
  private players: Band = BANDS.quartet;
  private where: Room['id'] | null = null;
  /** He has come to another place. Two unpacked tunes are 45 MB, so a phone only keeps those of the band that plays. */
  private arrive(at: Room['id']): void {
    if (at === this.where) return;
    this.where = at;
    this.players = at === 'grocery' ? BANDS.jazz : BANDS.quartet;
    for (const name of this.clips.keys()) if (isTune(name) && !this.needs(name)) this.clips.delete(name);
    if (at === 'square' || at === 'grocery') for (const path of Object.keys(FILES)) { const name = nameOf(path); if (CORNER.has(name.replace(/_\d$/, ''))) this.get(name); }
    // On the square the next band is already on its way.
    for (const t of [this.players.polite, this.players.frantic, ...(at === 'square' ? [BANDS.jazz.polite, BANDS.jazz.frantic] : [])]) this.get(t);
    if (this.c) this.decode();
  }
  private needs(name: string): boolean { return !isTune(name) || name === this.players.polite || name === this.players.frantic; }
  /** Inside the tailor's nothing is heard of the street. */
  indoors = false;
  private now: 'day' | 'evening' | null = null;
  /** What the street sounds like. Only that one of the two is fetched. */
  set hour(hour: 'day' | 'evening') { if (hour !== this.now) { this.now = hour; this.get(hour); } }
  private get(name: string): void {
    if (this.raw.has(name) || this.clips.has(name)) return;
    this.raw.set(name, fetch(FILES[`../assets/sounds/${name}.mp3`]!).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null));
    if (this.c) this.decode();
  }
  private decode(): void {
    for (const [name, raw] of this.raw) {
      if (!this.needs(name)) continue;
      this.raw.delete(name);
      // The game is fine without it. He may also have moved on by the time it is ready.
      void raw.then((b) => b && this.c!.decodeAudioData(b)).then((b) => { if (b && this.needs(name)) this.clips.set(name, b); }).catch(() => {});
    }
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
    this.decode();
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
    for (const [clip, how] of soundsOf(e, falling, sim.room.tower, !!sim.room.carts)) {
      const gain = this.play(clip, { ...how, pan });
      if (clip === 'charge' && gain) this.gallop = gain;
      if (clip === 'forklift' && gain) this.motor = gain;
      if (clip === 'roll' && gain) this.wheels = gain;
      if (clip === 'swing' && gain) this.crystals = gain;
      if (clip === 'drum_roll') this.roll = sim.time;
    }
    // The pyramid slides apart, and crashes with the first can that lands.
    if (sim instanceof Market) { if (falling && !this.crashed && (e.type === 'dent' || sim.tower.state === 'down')) { this.crashed = true; this.play('cans_fall', { pan }); } return; }
    // The big crash comes when the first of the giant pieces lands, not when the tower starts to lean.
    if (falling && !this.crashed && ((e.type === 'break' && e.y < 0.6 && STUFF[e.kind].bits >= 8) || (e.type === 'wood' && sim.tower.state === 'down'))) { this.crashed = true; this.play('tower_fall'); }
  }

  /** Keep a loop running at this strength, from 0 to 1. At 0 it fades out. */
  private hold(name: Loop, power: number): void {
    const c = this.c!, how = LOOPS[name], on = this.loops.get(name), buffer = this.clips.get(name);
    if (power <= 0) {
      if (!on) return;
      on.gain.gain.setTargetAtTime(0, c.currentTime, 0.12);
      on.src.stop(c.currentTime + 0.8);
      this.loops.delete(name);
      return;
    }
    if (on) {
      on.gain.gain.setTargetAtTime(how.loud * (how.even ? power : 0.4 + power * 0.6), c.currentTime, how.even ? 0.4 : 0.1);
      if (!how.even) on.src.playbackRate.setTargetAtTime(0.7 + power * 0.3, c.currentTime, 0.2);
      return;
    }
    if (!buffer) return;
    const src = c.createBufferSource(), gain = c.createGain();
    Object.assign(src, { buffer, loop: true, loopStart: how.from, loopEnd: how.to });
    if (!how.even) src.playbackRate.value = 0.7;
    gain.gain.value = 0;
    src.connect(gain).connect(this.fx);
    src.start(0, how.from);
    this.loops.set(name, { src, gain });
    this.log.push(name);
  }

  /** A new go. */
  fresh(): void {
    this.crashed = false;
    this.roll = 0;
    this.music?.restart();
  }

  /** Every frame. crunched: how many shards he has just stepped on. */
  update(sim: Sim, mood: Mood, crunched: number): void {
    this.arrive(sim.room.id);
    const { c, players } = this;
    if (!c || c.state !== 'running') return;
    // A new band waits until it is complete, and the old one has stopped by then.
    const here = this.clips.has(players.polite) && this.clips.has(players.frantic);
    if (here) this.music!.band = players;
    this.music!.update(here ? mood : 'off');
    const b = sim.bull;
    if (crunched) this.play('crunch', { loud: Math.min(1.3, 0.5 + crunched * 0.12) });
    // The hooves stop when he does.
    if (this.gallop && b.mode !== 'run' && b.mode !== 'skid') { this.gallop.gain.setTargetAtTime(0, c.currentTime, 0.04); this.gallop = null; }
    // So does the motor when the forklift stands.
    if (this.motor && !sim.lift?.v) { this.motor.gain.setTargetAtTime(0, c.currentTime, 0.08); this.motor = null; }
    if (sim instanceof Yard) {
      const quiet = (g: GainNode | null, on: boolean) => { if (g && !on) g.gain.setTargetAtTime(0, c.currentTime, 0.06); return on ? g : null; };
      this.wheels = quiet(this.wheels, sim.shows.some((s) => s.type === 'roller' && Math.hypot(s.vx, s.vz) > 0.6));
      this.crystals = quiet(this.crystals, sim.shows.some((s) => s.type === 'chandelier' && s.swing > 0));
    }
    // The fan and the belt slow down in their last second. On the cards they are silent.
    for (const name of ['fan', 'belt'] as const) this.hold(name, mood === 'quiet' ? 0 : Math.min(1, Math.max(0, sim[name].left)));
    // A cart rattles for as long as it rolls, loudest with him in it.
    const roll = sim instanceof Market && mood !== 'quiet' ? Math.max(0, ...sim.carts.map((q) => (Math.hypot(q.vx, q.vz) / 9) * (sim.trip?.cart === q ? 1 : 0.5))) : 0;
    this.hold('cart', roll > 0.12 ? Math.min(1, roll) : 0);
    // Out in the street: the hour, and the fountain, louder the closer he is.
    const out = sim instanceof Street && !this.indoors;
    for (const name of ['day', 'evening'] as const) this.hold(name, out && this.now === name ? 1 : 0);
    this.hold('fountain', out && sim.town.wet ? Math.max(0.3, 1.15 - Math.hypot(b.x - FOUNTAIN.x, b.z - FOUNTAIN.z) / 11) : 0);
    // The drum rolls again when he comes back to the tower, but not all the time.
    if (sim.ready && sim.tower.state === 'stand' && (mood === 'polite' || mood === 'frantic') && sim.time - this.roll > 8 && Math.hypot(b.x - sim.room.tower.x, b.z - sim.room.tower.z) < 2.6) { this.roll = sim.time; this.play('drum_roll', { loud: 0.7 }); }
  }
  get tune(): string | null { return this.music?.tune ?? null; }
}
