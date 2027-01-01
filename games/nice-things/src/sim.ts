// The rules of a room. Nothing in here draws anything.
import { BOARDS, FRONT, GRAND, HIGH_Y, KINDS, SHELF_D, SHELF_H, SHELF_L, STUFF, TABLE_H, TOUGH, type Kind, type Room } from './room';

export const STEP = 1 / 60;
export const GAP = 2;
export const READY_AT = 0.85;
/** Seconds of standing about until he admires a teacup, and until he sneezes. */
export const ADMIRE = 6;
export const SNEEZE = 8.5;
const G = 9.8;
export const BULL_R = 0.55;
const WALK = 3.1;
/** How fast he turns, in radians a second: on foot, and at most while he charges. */
const TURN = 11;
const STEER = 2.6;
/** China breaks when it hits something faster than this. */
const BREAK_V = 2;
const REACH = 1.9;
/** Hits that a table and a small stand take. The last one breaks it. */
export const BIG_HITS = 6;
export const SMALL_HITS = 4;
/** How long a caught tablecloth holds, in seconds, and how far behind him the table is. */
export const TOW = 2;
/** It holds at least this long, even when he has braked already. */
const HOLD = 1.4;
const ROPE = 1.95;
/** The forklift takes this many shoves. How it slows down, and how fast it leaves. */
export const FUEL = 5;
const ROLL = 7;
/** Its body and its forks, seen from above: how far in front of its middle, and how wide. */
const LIFT = [[0, 0.75], [1.15, 0.5]] as const;
/** What is in a crate. */
const PACKED = 4;
/** The belt runs this long once the lever is kicked, and shoots a crate this often. */
const BELT = 5;
const SHOT = 0.42;
/** A belly flop smashes this far around him, and a bit further the harder he left the stage. */
const FLOP = 1.5;
/** The ring of the gong crosses the room this fast, in metres a second. */
const RING = 9;
/** What the treasure in the spotlight fetches, times its price. */
export const LOT = 5;
/** The fan spins this long, and throws so many pieces a second. */
const SPIN = 5.5;
const HURLS = 15;
/** From how far a tossed cloth gets into the fan. */
const DRAFT = 3.4;
/** Things juggled can be hit when they are this low and on their way down. */
export const LOW = 1.95;

export interface Input {
  /** Direction to walk, length up to 1. */
  x: number;
  z: number;
  /** Direction to aim a charge while winding up. Left out: turn with x and z. */
  aim?: { x: number; z: number };
  charge: boolean;
  kick: boolean;
  toss: boolean;
}
export const IDLE: Input = { x: 0, z: 0, charge: false, kick: false, toss: false };

/** still: standing on something. loose: flying or falling. gone: in pieces. */
export type State = 'still' | 'loose' | 'gone';
export interface Piece {
  kind: Kind;
  tint: number;
  state: State;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  /** Tumbling: how far and how fast, round a level axis at angle `axis`. */
  turn: number; spin: number; axis: number;
  /** Where it stood when the room was built. */
  home: { x: number; y: number; z: number };
  /** What it stands on: a shelf number, 't0' and so on for a table, 's0' for a stack of crates, 'belt', 'tower', or null. */
  on: number | 'tower' | 'belt' | `t${number}` | `s${number}` | null;
  /** Came out of a crate: worth its price, but not counted towards the tower being ready. */
  extra?: boolean;
  /** Later deliveries cost more: times its price. */
  worth?: number;
  /** Belongs to the tower, wherever it is now. */
  tower: boolean;
  /** The lean at which it slides off. */
  slip: number;
  /** Thrown or kicked, and not yet at rest. */
  thrown: boolean;
  size: number;
  /** Flung by him, and how many things it has hit on this flight. */
  flung: boolean;
  struck: number;
  /** How many things it goes through before it bounces back. */
  force: number;
  /** On its way back to him, high enough to be hit again. How often that has happened in a row, and where it comes down. */
  back: boolean;
  jug: number;
  land: { x: number; z: number };
  /** Shelves this throw has already pushed. */
  hit: number;
  /** Where a chair faces. */
  face?: number;
}
/** Tables are tough: they fly, flip and land, and only break at the last of several hits. */
export interface Table {
  x: number; z: number; r: number; y: number;
  vx: number; vy: number; vz: number;
  turn: number; spin: number; axis: number;
  hits: number; air: boolean; down: boolean;
  /** Seconds until it can be hit again. */
  rest: number;
  /** Shelves pushed on this flight. */
  hit: number;
  /** The same as for pieces. */
  flung: boolean; struck: number; back: boolean; jug: number; land: { x: number; z: number };
  /** Slung off a cloth, and still on that first flight. */
  slung?: boolean;
  /** Tossed or kicked, not just run into. */
  thrown?: boolean;
}
interface Spot { x: number; y: number; z: number }
type Flyer = Pick<Table, 'x' | 'y' | 'z' | 'vx' | 'vy' | 'vz' | 'spin' | 'flung' | 'back' | 'jug' | 'land'>;
export interface Shelf { x: number; z: number; free: boolean; /** Lean in radians, to +x or -x. */ lean: number; v: number; down: boolean; rubbed: number }
/** A loose tablecloth. on: lying on its table. tow: caught on his tail, with the table at the other end. */
export interface Cloth { table: number; state: 'on' | 'tow' | 'air' | 'floor' | 'fan'; x: number; y: number; z: number; vx: number; vy: number; vz: number; /** Sent to the fan. */ up: boolean }
/** The showpieces of the endless deliveries. */
export type Showpiece = 'piano' | 'chandelier' | 'roller' | 'dominoes';
export type Counted = Kind | 'shelf' | 'table' | 'piano' | 'chandelier' | 'roller' | 'giantplate' | 'broom' | 'shopper';
export type Event =
  | { type: 'break'; kind: Kind; tint: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; bits: number; /** One of the plates as tall as he is. */ giant?: boolean; /** What it cost, and whether it stood in the spotlight. */ paid?: number; lot?: boolean }
  | { type: 'wood'; x: number; y: number; z: number; w: number; d: number; vx: number; vz: number; /** Something else already made the noise. */ quiet?: boolean }
  | { type: 'bump' | 'kick' | 'toss' | 'charge' | 'wobble' | 'ready' | 'fall' | 'done' | 'clump' | 'ladder' | 'admire' | 'sneeze' | 'juggle' | 'flip' | 'knock' | 'cloth' | 'drag' | 'spin' | 'whirl' | 'drive' | 'ram' | 'dead' | 'lever' | 'fire' | 'leap' | 'flop' | 'sold' | 'gong' | 'delivery' | 'bell' | 'full' | 'notes' | 'swing' | 'roll' | 'crash' | 'pop' | 'sweep' | 'swept' | 'splash' | 'land' | 'shut' | 'dent' | 'fizz' | 'ride' | 'geyser' | 'creak' | 'collapse'; x: number; z: number; power: number; /** What was hit, if it matters. */ kind?: Kind; /** What it cost. */ paid?: number };

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const turnTo = (a: number, b: number, most: number) => {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + clamp(d, -most, most);
};
export const multiplier = (combo: number) => Math.min(100, 1 + Math.floor(combo / 4));

export class Sim {
  /** Seconds in this step. Shorter ones make slow motion. */
  protected dt = STEP;
  time = 0;
  pieces: Piece[] = [];
  shelves: Shelf[];
  tables: Table[];
  cloths: Cloth[];
  /** The table he pulls along, and for how much longer. `run` is how far it has come since it last scraped. */
  tow: { table: number; left: number; run: number; /** His best speed since he caught it. */ top: number } | null = null;
  /** Seconds the fan goes on spinning, and how much of the next throw has passed. */
  fan = { left: 0, next: 0 };
  /** The forklift: facing `a`, driving at speed v. `hit` marks the shelves of this drive. */
  lift: { x: number; z: number; a: number; to: number; v: number; fuel: number; hit: number; rest: number } | null = null;
  belt = { left: 0, next: 0, run: 0 };
  /** The treasure in the spotlight, and how many have been sold. */
  lot: Piece | null = null;
  sold = 0;
  /** How far the ring of the gong has got. */
  wave = 0;
  /** What just pushed a crate, for the ones above it. */
  protected push = { x: 0, z: 0 };
  /** The longest juggle of this go. */
  juggle = 0;
  tower = { lean: 0, v: 0, dx: 1, dz: 0, hits: 0, rest: 0, state: 'stand' as 'stand' | 'fall' | 'down' };
  bull = { x: 0, z: 0, /** Height of his feet, and how fast that changes while he is in the air. */ y: 0, vy: 0, air: false, /** Off the stage with a run-up: he comes down on his belly. */ leap: false, /** Seconds he goes on lying flat. */ flat: 0, /** Facing; 0 is +x, a quarter turn is +z. */ a: 0, vx: 0, vz: 0, wind: 0, run: 0, power: 0, mode: 'walk' as 'walk' | 'wind' | 'run' | 'skid' | 'daze' | 'act', act: 0, move: '' as '' | 'kick' | 'toss' };
  /** The ladder on rails. `v` is its speed while it rolls. */
  ladder = { x: 0, v: 0, goal: 0 };
  /** This room's challenge is done: the tower was brought down in its special way. */
  feat = false;
  /** The room's secret has been set off. */
  secret = false;
  /** Seconds without anything to do, and whether he has sneezed yet. */
  idle = 0;
  sneezed = false;
  combo = 0;
  gap = 0;
  best = 0;
  bill = 0;
  broken = 0;
  /** Pieces of the room outside the tower, and how many of them are broken. */
  stock = 0;
  spoiled = 0;
  ready = false;
  over = false;
  counts: Partial<Record<Counted, { n: number; cost: number }>> = {};
  events: Event[] = [];
  /** How many things broke in each square metre: what is lying there can be kicked. */
  rubble: Float32Array;
  protected grid = new Map<number, Piece[]>();
  private want: { kick: boolean; left: number } | null = null;
  private held = { charge: false, kick: false, toss: false };
  private seed: number;

  constructor(seed = 1, readonly room: Room = FRONT) {
    this.seed = seed;
    this.shelves = room.shelves.map((s) => ({ ...s, lean: 0, v: 0, down: false, rubbed: 0 }));
    this.tables = room.tables.map((t) => ({ ...t, y: this.ground(t.x, t.z), vx: 0, vy: 0, vz: 0, turn: 0, spin: 0, axis: 0, hits: t.r > 0.5 ? BIG_HITS : SMALL_HITS, air: false, down: false, rest: 0, hit: 0, flung: false, struck: 0, back: false, jug: 0, land: { x: t.x, z: t.z } }));
    this.cloths = room.tables.flatMap((t, i) => (t.cloth ? [{ table: i, state: 'on' as const, x: t.x, y: TABLE_H, z: t.z, vx: 0, vy: 0, vz: 0, up: false }] : []));
    Object.assign(this.bull, room.start);
    if (room.lift) this.lift = { ...room.lift, to: room.lift.a, v: 0, fuel: FUEL, hit: 0, rest: 0 };
    if (room.ladder) this.ladder.x = this.ladder.goal = room.ladder.x;
    this.rubble = new Float32Array(room.w * 2 * Math.ceil(room.d * 2));
    this.fill();
    this.stock = this.pieces.filter((p) => p.on !== 'tower' && !TOUGH.has(p.kind)).length;
    this.light();
  }

  protected rnd(): number {
    this.seed = (this.seed + 0x6d2b79f5) | 0;
    let t = Math.imul(this.seed ^ (this.seed >>> 15), 1 | this.seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** How high the floor is: the stage and its ramps, or 0. */
  ground(x: number, z: number): number {
    const s = this.room.stage;
    if (!s || Math.abs(z - s.z) > s.hd) return 0;
    const out = Math.abs(x - s.x) - s.hw;
    return out <= 0 ? s.h : out < s.ramp ? s.h * (1 - out / s.ramp) : 0;
  }

  // ---------- setting out the shop ----------
  protected put(kind: Kind, x: number, y: number, z: number, on: Piece['on'], slip = 0.13 + this.rnd() * 0.4, size = 1): void {
    const p: Piece = { kind, tint: Math.floor(this.rnd() * 9), state: 'still', x, y, z, vx: 0, vy: 0, vz: 0, turn: 0, spin: 0, axis: 0, home: { x, y, z }, on, tower: on === 'tower', slip, thrown: false, hit: 0, size, flung: false, struck: 0, force: 3, back: false, jug: 0, land: { x, z } };
    this.pieces.push(p);
    this.enter(p);
  }

  protected any(): Kind {
    const r = this.rnd();
    return this.room.mix.find(([, upTo]) => r < upTo)![0];
  }

  protected fill(): void {
    this.shelves.forEach((s, i) => {
      const n = s.free ? 8 : this.room.shelves[i]!.caged ? 5 : 7;
      const len = this.half(i) * 2;
      for (const y of BOARDS)
        for (let k = 0; k < n; k++) {
          const at = ((k + 0.5) / n - 0.5) * (len - 0.1);
          const deep = k % 2 ? 0.09 : -0.09, kind = this.any();
          // Vases are too tall for the top board.
          this.put(kind === 'vase' && y === BOARDS.at(-1) ? 'teapot' : kind, s.free ? s.x + deep : s.x + at, y, s.free ? s.z + at : s.z + deep, i, undefined, 0.9 + this.rnd() * 0.18);
        }
    });
    for (const h of this.room.highs)
      for (let u = 0.2; u < h.len; u += 0.37) this.put(this.room.high[Math.floor(this.rnd() * this.room.high.length)]!, h.alongX ? h.x - h.len / 2 + u : h.x, h.y, h.alongX ? h.z : h.z - h.len / 2 + u, null);
    this.tables.forEach((t, i) => {
      const big = t.r > 0.5, [outer, all] = big ? [11, 16] : this.room.small.edge ? [5, 6] : [0, 1];
      for (let k = 0; k < all; k++) {
        const a = (k / (k < outer ? outer : Math.max(1, all - outer - 1))) * 6.283, r = k < outer ? t.r - (big ? 0.16 : 0.08) : k < all - 1 ? t.r * 0.5 : 0;
        const set = big ? this.room.big : this.room.small, inner = big && k >= outer ? this.room.big.inner : set.edge ?? [];
        this.put(k === all - 1 ? set.middle[i % set.middle.length]! : inner[k % inner.length]!, t.x + Math.cos(a) * r, TABLE_H + t.y, t.z + Math.sin(a) * r, `t${i}`);
      }
    });
    for (const [n, r, kind, y, size] of this.room.tiers) {
      // It holds together until it is well over, and each tier lets go nearly as one.
      const slip = 1.2 - y * 0.08;
      for (let k = 0; k < n; k++) this.put(kind, this.room.tower.x + Math.cos((k / n) * 6.283 + y) * r, y, this.room.tower.z + Math.sin((k / n) * 6.283 + y) * r, 'tower', slip + this.rnd() * 0.12, size);
    }
    this.room.stacks?.forEach(([x, z, n], i) => { for (let k = 0; k < n; k++) this.put('crate', x + (this.rnd() - 0.5) * 0.08 * k, k * STUFF.crate.h, z + (this.rnd() - 0.5) * 0.08 * k, `s${i}`); });
    const { belt } = this.room;
    if (belt) for (let u = 0.5; u < belt.len; u += 0.95) this.put('crate', belt.x - u, belt.h, belt.z + 0.12, 'belt', undefined, 0.9);
    for (const [kind, x, z] of this.room.floor) this.put(kind, x, 0, z, null);
    for (const [kind, x, z, face] of this.room.sturdy) { this.put(kind, x, this.ground(x, z), z, null); this.pieces.at(-1)!.face = face; }
  }

  // ---------- finding what is near ----------
  protected cell(x: number, z: number): number { return Math.floor((x + 16) * 2) * 64 + Math.floor((z + 16) * 2); }
  protected enter(p: Piece): void {
    const c = this.cell(p.x, p.z), l = this.grid.get(c);
    if (l) l.push(p); else this.grid.set(c, [p]);
  }
  private leave(p: Piece): void {
    const l = this.grid.get(this.cell(p.home.x, p.home.z)), i = l ? l.indexOf(p) : -1;
    if (i >= 0) l!.splice(i, 1);
    if (typeof p.on !== 'string' || p.on[0] !== 's') return;
    // A crate goes, and those on top of it come down, pushed the same way.
    const stack = p.on, { x, z } = this.push;
    p.on = null;
    for (const q of this.pieces) if (q.on === stack && q.state === 'still' && q.y > p.y) this.loosen(q, x * (0.3 + 0.12 * q.y) + this.rnd() - 0.5, 0.5, z * (0.3 + 0.12 * q.y) + this.rnd() - 0.5, true);
  }
  /** Pieces standing within r of a spot, seen from above. */
  near(x: number, z: number, r: number): Piece[] {
    const out: Piece[] = [];
    for (let i = Math.floor((x - r + 16) * 2); i <= Math.floor((x + r + 16) * 2); i++)
      for (let j = Math.floor((z - r + 16) * 2); j <= Math.floor((z + r + 16) * 2); j++)
        for (const p of this.grid.get(i * 64 + j) ?? []) if ((p.x - x) ** 2 + (p.z - z) ** 2 < r * r) out.push(p);
    return out;
  }
  rubbleAt(x: number, z: number): number { return this.rubble[this.patch(x, z)]!; }
  private patch(x: number, z: number): number { return clamp(Math.floor(x + this.room.w), 0, this.room.w * 2 - 1) * Math.ceil(this.room.d * 2) + clamp(Math.floor(z + this.room.d), 0, Math.ceil(this.room.d * 2) - 1); }

  // ---------- breaking ----------
  protected loosen(p: Piece, vx: number, vy: number, vz: number, thrown = false): void {
    if (p.state === 'gone') return;
    if (p.state === 'still') { this.push = { x: vx, z: vz }; this.leave(p); }
    Object.assign(p, { state: 'loose', vx, vy, vz, thrown, hit: 0, on: null, flung: false, back: false, struck: 0, axis: Math.atan2(vx, -vz), spin: 3 + this.rnd() * 7 });
  }

  protected count(what: Counted, price: number): number {
    this.combo++;
    this.gap = GAP;
    this.best = Math.max(this.best, this.combo);
    const cost = price * multiplier(this.combo);
    this.bill += cost;
    const c = (this.counts[what] ??= { n: 0, cost: 0 });
    c.n++;
    c.cost += cost;
    return cost;
  }

  protected smash(p: Piece, vx = p.vx, vy = p.vy, vz = p.vz): void {
    if (p.state === 'gone' || TOUGH.has(p.kind)) return;
    if (p.state === 'still') { this.push = { x: vx, z: vz }; this.leave(p); }
    p.state = 'gone';
    p.x = clamp(p.x, -this.room.w, this.room.w);
    p.y = Math.max(0, p.y);
    p.z = clamp(p.z, -this.room.d, this.room.d);
    this.broken++;
    this.rubble[this.patch(p.x, p.z)]!++;
    const lot = p === this.lot, paid = this.count(p.kind, STUFF[p.kind].price * (lot ? LOT : 1) * (p.worth ?? 1));
    if (lot) {
      this.sold++;
      // Time to get to the next one.
      this.gap = GAP * 1.6;
      this.events.push({ type: 'sold', x: p.x, z: p.z, power: paid });
      this.light();
    }
    this.events.push({ type: 'break', kind: p.kind, tint: p.tint, x: p.x, y: p.y, z: p.z, vx, vy, vz, bits: STUFF[p.kind].bits, paid, lot });
    if (p.kind === 'crate') this.spill(p, vx, vy, vz);
    this.spoil(p);
  }
  /** Once enough of the room is broken, the tower is ready. */
  protected spoil(p: Piece): void {
    if (!p.tower && !p.extra) this.spoiled++;
    if (this.ready || !this.room.tiers.length || this.spoiled < this.stock * READY_AT) return;
    this.ready = true;
    this.events.push({ type: 'ready', x: this.room.tower.x, z: this.room.tower.z, power: 1 });
  }

  /** The spotlight goes to another treasure, some way off, so that there is always somewhere to go. */
  private light(): void {
    this.lot = null;
    if (!this.room.stage) return;
    const b = this.bull, left = this.pieces.filter((p) => p.state === 'still' && typeof p.on === 'string' && p.on[0] === 't' && p.on !== 'tower' && this.tables[+p.on.slice(1)]!.r < 0.5), far = left.filter((p) => { const d = Math.hypot(p.x - b.x, p.z - b.z); return d > 4 && d < 11; }), from = far.length ? far : left;
    if (from.length) this.lot = from[Math.floor(this.rnd() * from.length)]!;
  }

  /** Out comes what was in the crate. */
  private spill(c: Piece, vx: number, vy: number, vz: number): void {
    this.events.push({ type: 'wood', x: c.x, y: c.y + 0.3, z: c.z, w: 0.7, d: 0.7, vx: vx * 0.5, vz: vz * 0.5, quiet: true });
    for (let k = 0; k < PACKED; k++) {
      const a = this.rnd() * 6.283, x = clamp(c.x + Math.cos(a) * 0.25, 0.3 - this.room.w, this.room.w - 0.3), z = clamp(c.z + Math.sin(a) * 0.25, 0.3 - this.room.d, this.room.d - 0.3);
      this.put(this.any(), x, c.y + 0.2 + this.rnd() * 0.3, z, null);
      const p = this.pieces.at(-1)!;
      p.extra = true;
      p.worth = c.worth;
      this.loosen(p, vx * 0.5 + Math.cos(a) * 2.5, Math.max(1, vy) + 1.5 + this.rnd() * 2, vz * 0.5 + Math.sin(a) * 2.5);
    }
  }

  /** Shake things off a shelf, close to where it was hit. */
  protected jolt(i: number, x: number, z: number, reach: number, vx: number, vz: number): void {
    for (const p of this.pieces)
      if (p.on === i && p.state === 'still' && Math.hypot(p.x - x, p.z - z) < reach) this.loosen(p, vx * 0.25 + (this.rnd() - 0.5) * 2, 1 + this.rnd() * 1.5, vz * 0.25 + (this.room.shelves[i]!.free ? (this.rnd() - 0.5) * 2 : 1 + this.rnd() * 1.5));
  }

  protected shove(s: Shelf, v: number): void {
    if (s.free && !s.down && Math.abs(v) > Math.abs(s.v)) s.v = v;
  }

  /** A hit on a table: off goes the china, and the table flips away. The last hit breaks it. */
  protected overturn(i: number, vx: number, vz: number, lift = 4.2, own = false): void {
    const t = this.tables[i]!;
    if (t.down || t.rest > 0) return;
    if (this.tow?.table === i) this.letGo(false);
    this.whisk(i, vx, vz, own && lift > 5);
    for (const p of this.pieces) if (p.on === `t${i}`) this.loosen(p, vx * (0.4 + this.rnd() * 0.5), 2 + this.rnd() * 3, vz * (0.4 + this.rnd() * 0.5));
    if (--t.hits <= 0) return this.splinter(t, vx, vz);
    const v = Math.hypot(vx, vz) || 1, k = Math.min(8.5, Math.max(4, v)) / v;
    Object.assign(t, { air: true, rest: 0.3, hit: 0, flung: own, slung: false, thrown: false, struck: 0, back: false, jug: 0, vx: vx * k * 0.75, vz: vz * k * 0.75, vy: lift + this.rnd(), axis: Math.atan2(vx, -vz), spin: 6.5 + this.rnd() * 3 });
    if (this.combo) this.gap = GAP;
    this.events.push({ type: 'flip', x: t.x, z: t.z, power: t.r });
  }

  private splinter(t: Table, vx: number, vz: number): void {
    t.down = true;
    t.air = false;
    this.count('table', t.r > 0.5 ? 120 : 45);
    this.events.push({ type: 'wood', x: t.x, y: t.y + 0.6, z: t.z, w: t.r * 1.8, d: t.r * 1.8, vx: vx * 0.5, vz: vz * 0.5 });
  }

  private moveTables(): void {
    for (const [i, t] of this.tables.entries()) {
      if (t.down || this.tow?.table === i) continue;
      t.rest -= this.dt;
      if (!t.air) {
        // Down it lies flat, the right way up or upside down.
        t.turn += (Math.round(t.turn / Math.PI) * Math.PI - t.turn) * Math.min(1, 14 * this.dt);
        continue;
      }
      t.vy -= G * this.dt;
      t.x += t.vx * this.dt;
      t.y += t.vy * this.dt;
      t.z += t.vz * this.dt;
      t.turn += t.spin * this.dt;
      const floor = this.ground(t.x, t.z);
      if (!t.back && t.y < floor - 0.35) {
        // Against the side of the stage.
        t.x -= t.vx * this.dt * 1.5;
        t.z -= t.vz * this.dt * 1.5;
        t.vx *= -0.4;
        t.vz *= -0.4;
        if (t.flung) this.comeBack(t);
        continue;
      }
      if (t.flung && t.thrown && this.strikes(t, t.r)) { this.comeBack(t); continue; }
      if (t.back) {
        if (t.y > floor) continue;
        // Missed: it lands like any other.
        t.back = false;
        t.jug = 0;
      }
      for (const p of this.near(t.x, t.z, t.r + 0.15 + Math.min(0.5, t.jug * 0.08))) {
        if (TOUGH.has(p.kind) || p.y > t.y + 0.45 + t.r || p.y + STUFF[p.kind].h * p.size < t.y - 0.05) continue;
        if (p.on === 'tower') { if (t.slung) this.pull(t); else this.strike(t.vx, t.vz, 0.6); }
        else this.smash(p, t.vx * 0.5, 1.5, t.vz * 0.5);
        t.struck++;
      }
      if (t.y < SHELF_H)
        this.shelves.forEach((s, i) => {
          const hw = s.free ? SHELF_D / 2 : this.half(i), hd = s.free ? SHELF_L / 2 : SHELF_D / 2;
          if (s.down || t.hit & (1 << i) || Math.hypot(t.x - clamp(t.x, s.x - hw, s.x + hw), t.z - clamp(t.z, s.z - hd, s.z + hd)) > t.r * 0.8) return;
          t.hit |= 1 << i;
          t.struck += 3;
          if (s.free) this.shove(s, (Math.sign(t.vx) || 1) * 2);
          this.jolt(i, t.x, t.z, 1.2, t.vx, t.vz);
          if (s.free) { t.vx *= 0.7; t.vz *= 0.7; } else t.vz = Math.abs(t.vz) * 0.4;
        });
      const [lx, lz] = [this.room.w - t.r, this.room.d - t.r];
      const wall = Math.abs(t.x) > lx || Math.abs(t.z) > lz;
      if (Math.abs(t.x) > lx) { t.x = Math.sign(t.x) * lx; t.vx *= -0.5; }
      if (Math.abs(t.z) > lz) { t.z = Math.sign(t.z) * lz; t.vz *= -0.5; }
      if (t.flung && (wall || t.struck > (t.slung ? 14 : 5) || (t.y <= floor && t.struck))) { t.y = Math.max(floor, t.y); this.comeBack(t); continue; }
      if (t.y > floor) continue;
      t.y = floor;
      t.flung = false;
      if (t.vy < -2.5) { t.vy *= -0.32; t.vx *= 0.6; t.vz *= 0.6; t.spin *= 0.55; continue; }
      t.air = t.slung = false;
      t.vx = t.vy = t.vz = t.spin = 0;
      this.settle(t);
      t.y = this.ground(t.x, t.z);
    }
  }

  // ---------- the forklift ----------
  /** Shoved from behind or from the side, it turns that way and off it goes. */
  private drive(ux: number, uz: number, v: number): void {
    const l = this.lift;
    if (!l || l.rest > 0) return;
    l.rest = 0.6;
    if (l.fuel <= 0) return void this.events.push({ type: 'dead', x: l.x, z: l.z, power: 0 });
    l.fuel--;
    Object.assign(l, { to: Math.atan2(uz, ux), v, hit: 0 });
    if (this.combo) this.gap = GAP;
    this.events.push({ type: 'drive', x: l.x, z: l.z, power: v });
  }

  private moveLift(): void {
    const l = this.lift;
    if (!l) return;
    l.rest -= this.dt;
    if (l.v <= 0) return;
    l.v = Math.max(0, l.v - ROLL * this.dt);
    l.a = turnTo(l.a, l.to, 11 * this.dt);
    const ux = Math.cos(l.to), uz = Math.sin(l.to), vx = ux * l.v, vz = uz * l.v;
    l.x += vx * this.dt;
    l.z += vz * this.dt;
    const stop = () => { if (l.v > 2) this.events.push({ type: 'ram', x: l.x, z: l.z, power: l.v }); l.v = 0; };
    for (const [far, r] of LIFT) {
      const x = l.x + Math.cos(l.a) * far, z = l.z + Math.sin(l.a) * far;
      for (const p of this.near(x, z, r + 0.3)) {
        if (p.y > 1.9 || Math.hypot(p.x - x, p.z - z) > r + STUFF[p.kind].r * 0.8) continue;
        if (p.on === 'tower') continue;
        if (TOUGH.has(p.kind)) {
          this.loosen(p, vx * 1.1 + this.rnd() - 0.5, 2 + this.rnd() * 2, vz * 1.1 + this.rnd() - 0.5, true);
          this.events.push({ type: 'knock', x: p.x, z: p.z, power: 0, kind: p.kind });
        }
        else if (l.v > 1) this.smash(p, vx * 0.7, 2, vz * 0.7);
      }
      this.tables.forEach((t, i) => { if (!t.down && t.y < 1 && Math.hypot(t.x - x, t.z - z) < t.r + r) { this.overturn(i, vx * 0.9, vz * 0.9); l.v *= 0.96; } });
      this.shelves.forEach((s, i) => {
        const hw = s.free ? SHELF_D / 2 : this.half(i), hd = s.free ? SHELF_L / 2 : SHELF_D / 2;
        if (s.down || Math.hypot(x - clamp(x, s.x - hw, s.x + hw), z - clamp(z, s.z - hd, s.z + hd)) > r) return;
        const side = s.free && Math.abs(ux) > 0.45;
        if (!(l.hit & (1 << i))) {
          l.hit |= 1 << i;
          if (side) { this.shove(s, Math.sign(ux) * 2.4); l.v *= 0.85; }
          this.jolt(i, x, z, 1.3, vx, vz);
        }
        // It drives on through what falls over ahead of it.
        if (!side) stop();
      });
      const { tower } = this.room;
      if (this.tower.state !== 'down' && Math.hypot(x - tower.x, z - tower.z) < tower.r + r - 0.1) {
        const stood = this.tower.state === 'stand';
        if (l.v > 2) this.strike(vx, vz, 0.8);
        if (stood && this.tower.state === 'fall' && this.room.id === 'store') this.feat = true;
        stop();
      }
      if (this.solid(x, z, r)) stop();
    }
    this.unstick(l);
  }

  /** Does something here never move: a wall, the counter or the belt? */
  private solid(x: number, z: number, r: number): boolean {
    return Math.abs(x) > this.room.w - r || Math.abs(z) > this.room.d - r || this.boxes().some((c) => Math.hypot(x - clamp(x, c.x - c.hw, c.x + c.hw), z - clamp(z, c.z - c.hd, c.z + c.hd)) < r);
  }
  /** Standing still, neither end of the forklift may be inside a wall or the tower. */
  private unstick(l: { x: number; z: number; a: number }): void {
    for (const [far, r] of LIFT) {
      const x = l.x + Math.cos(l.a) * far, z = l.z + Math.sin(l.a) * far;
      l.x += clamp(x, r - this.room.w, this.room.w - r) - x;
      l.z += clamp(z, r - this.room.d, this.room.d - r) - z;
      const { tower } = this.room, off = (ax: number, az: number, by: number) => { const d = Math.hypot(x - ax, z - az) || 1; if (by > d) { l.x += ((x - ax) / d) * (by - d); l.z += ((z - az) / d) * (by - d); } };
      if (this.tower.state !== 'down') off(tower.x, tower.z, tower.r + r - 0.12);
      for (const c of this.boxes()) off(clamp(x, c.x - c.hw, c.x + c.hw), clamp(z, c.z - c.hd, c.z + c.hd), r);
    }
  }
  /** The counter, and the belt if there is one. */
  protected boxes(): Room['counters'] {
    const { belt, counters } = this.room;
    return belt ? [...counters, { x: belt.x - belt.len / 2, z: belt.z, hw: belt.len / 2, hd: 0.45, h: belt.h }] : counters;
  }

  // ---------- the conveyor belt ----------
  private pullLever(): void {
    const { belt } = this.room;
    if (!belt || this.secret) return;
    this.secret = true;
    this.belt.left = BELT;
    this.events.push({ type: 'lever', x: belt.lever.x, z: belt.lever.z, power: 1 });
  }

  /** It runs backward, and shoots its crates across the room one by one. New ones keep coming through the hatch. */
  private moveBelt(): void {
    const { belt: at } = this.room, b = this.belt;
    if (b.left <= 0 || !at) return;
    b.left -= this.dt;
    b.run += 2.2 * this.dt;
    b.next -= this.dt;
    const here = this.pieces.filter((p) => p.on === 'belt' && p.state === 'still');
    for (const p of here) { this.leave(p); p.x = p.home.x = Math.min(at.x - 0.35, p.x + 2.2 * this.dt); this.enter(p); }
    if (b.next > 0) return;
    b.next = SHOT;
    let p = here.sort((q, r) => r.x - q.x)[0];
    if (!p || p.x < at.x - 1.6) { this.put('crate', at.x - 0.4, at.h, at.z + 0.12, 'belt', undefined, 0.9); p = this.pieces.at(-1)!; p.extra = true; }
    const goals = this.pieces.filter((q) => q.state === 'still' && !TOUGH.has(q.kind) && q.on !== 'tower' && q.on !== 'belt' && q.y < 2.4 && q.x > at.x - 3 && Math.hypot(q.x - at.x, q.z - at.z) > 3.5);
    const g = goals[Math.floor(this.rnd() * goals.length)] ?? { x: at.x + 4 + this.rnd() * 8, y: 0.3, z: at.z + 3 + this.rnd() * 7 }, far = Math.hypot(g.x - p.x, g.z - p.z), t = 0.35 + far / 15;
    this.loosen(p, (g.x - p.x) / t, (g.y + 0.2 - p.y) / t + (G * t) / 2, (g.z - p.z) / t, true);
    this.events.push({ type: 'fire', x: at.x, z: at.z, power: 1 });
  }

  // ---------- the stage and the gong ----------
  /** Up and down the ramps, over the edge, and through the air. */
  protected climb(from: { x: number; z: number }): void {
    if (!this.room.stage) return;
    const b = this.bull, floor = this.ground(b.x, b.z), v = Math.hypot(b.vx, b.vz);
    if (floor > b.y + 0.3) {
      // The side of the stage or a ramp is too steep. He slides along it.
      b.z = from.z;
      if (this.ground(b.x, b.z) > b.y + 0.3) b.x = from.x;
    } else if (b.air) {
      b.vy -= G * this.dt;
      b.y += b.vy * this.dt;
      if (b.y > floor) return;
      b.y = floor;
      b.air = false;
      if (b.leap) this.flop();
    } else if (floor < b.y - 0.2) {
      b.air = true;
      b.leap = (b.mode === 'run' || b.mode === 'skid') && v > 4;
      b.vy = b.leap ? 2.4 + 1.8 * b.power : 0.6;
      if (b.leap) this.events.push({ type: 'leap', x: b.x, z: b.z, power: b.power });
    } else b.y = floor;
  }

  /** Down he comes, flat on his belly. What is close breaks, what is a little further off jumps. */
  protected flop(): void {
    const b = this.bull, reach = FLOP + b.power * 0.7, wide = reach + 1.3, { tower } = this.room;
    b.leap = false;
    b.mode = 'daze';
    b.act = 0.35;
    b.flat = 0.4;
    b.vx *= 0.25;
    b.vz *= 0.25;
    this.events.push({ type: 'flop', x: b.x, z: b.z, power: b.power });
    if (this.combo) this.gap = GAP;
    for (const p of this.near(b.x, b.z, wide)) {
      if (p.on === 'tower' || p.y > b.y + 2.2) continue;
      const dx = p.x - b.x, dz = p.z - b.z, d = Math.hypot(dx, dz) || 1, k = 5.5 - d;
      if (d < reach && !TOUGH.has(p.kind)) this.smash(p, (dx / d) * 4, 3, (dz / d) * 4);
      else {
        this.loosen(p, (dx / d) * k, 3.4 + this.rnd() * 2, (dz / d) * k, true);
        if (TOUGH.has(p.kind)) this.events.push({ type: 'knock', x: p.x, z: p.z, power: 0, kind: p.kind });
      }
    }
    this.tables.forEach((t, i) => { const dx = t.x - b.x, dz = t.z - b.z, d = Math.hypot(dx, dz) || 1; if (!t.down && Math.abs(t.y - b.y) < 1.2 && d < reach + t.r) this.overturn(i, (dx / d) * 6, (dz / d) * 6, 4.6, true); });
    this.shelves.forEach((s, i) => {
      const dx = s.x - b.x, d = Math.hypot(dx, Math.max(0, Math.abs(s.z - b.z) - (s.free ? SHELF_L / 2 : 0)));
      if (s.down || d > wide) return;
      this.shove(s, (Math.sign(dx) || 1) * 2.2);
      this.jolt(i, b.x, b.z, wide, 0, 0);
    });
    if (Math.hypot(tower.x - b.x, tower.z - b.z) < tower.r + reach) this.topple(tower.x - b.x, tower.z - b.z);
  }
  /** He came down on the tower, or flew into it. Bringing it down like that is this room's challenge. */
  private topple(dx: number, dz: number): void {
    const stood = this.tower.state === 'stand';
    this.strike(dx, dz, 1);
    if (stood && this.tower.state === 'fall') this.feat = true;
  }

  /** Did something flung just hit the gong? */
  protected strikes(o: Spot & { vx: number; vz: number }, r: number): boolean {
    const g = this.room.gong;
    if (!g || this.secret || Math.hypot(o.vx, o.vz) < 1.2 || Math.hypot(o.x - g.x, o.y - g.y) > g.r + r || Math.abs(o.z - g.z) > 0.25 + r) return false;
    this.secret = true;
    this.wave = 0.01;
    this.events.push({ type: 'gong', x: g.x, z: g.z, power: 1 });
    return true;
  }
  /** Its ring goes out across the room, and every treasure hops off its plinth as it passes. */
  private ringOut(): void {
    const g = this.room.gong;
    if (!g || !this.wave) return;
    const was = this.wave;
    this.wave += RING * this.dt;
    if (this.combo) this.gap = Math.max(this.gap, GAP * 0.6);
    for (const p of this.pieces) {
      if (p.state !== 'still' || p.on === 'tower' || TOUGH.has(p.kind)) continue;
      const d = Math.hypot(p.x - g.x, p.z - g.z);
      if (d <= was || d > this.wave) continue;
      const plinth = typeof p.on === 'string' && p.on[0] === 't';
      if (plinth || this.rnd() < 0.25) this.loosen(p, ((p.x - g.x) / d) * 1.8 + this.rnd() - 0.5, 2.6 + this.rnd() * 1.5, ((p.z - g.z) / d) * 1.8 + this.rnd() - 0.5, true);
    }
    if (this.wave > 2 * Math.hypot(this.room.w, this.room.d)) this.wave = 0;
  }

  // ---------- tablecloths ----------
  /** Off the table goes its cloth, into the air. Thrown up high near the fan, it gets caught in it. */
  private whisk(i: number, vx: number, vz: number, high: boolean): void {
    const c = this.cloths.find((q) => q.table === i && q.state === 'on'), t = this.tables[i]!, fan = this.room.fan;
    if (!c) return;
    Object.assign(c, { state: 'air', x: t.x, y: TABLE_H + 0.1, z: t.z, vx: vx * 0.3, vy: high ? 6 : 3.6, vz: vz * 0.3 });
    this.events.push({ type: 'cloth', x: t.x, z: t.z, power: 0 });
    if (!high || !fan || this.secret) return;
    const dx = fan.x - t.x, dz = fan.z - t.z, d = Math.hypot(dx, dz);
    if (d > DRAFT || (dx * vx + dz * vz) / (d * Math.hypot(vx, vz) || 1) < 0.3) return;
    const time = 0.75;
    Object.assign(c, { up: true, vx: dx / time, vz: dz / time, vy: (fan.y - c.y) / time + (G * time) / 2 });
  }

  /** He charged through a hanging cloth: it stays on his tail, and the table comes along. */
  private hook(i: number): void {
    const b = this.bull, t = this.tables[i]!;
    for (const p of this.pieces) if (p.on === `t${i}`) this.loosen(p, b.vx * (0.1 + this.rnd() * 0.5) + this.rnd() - 0.5, 1.5 + this.rnd() * 2.5, b.vz * (0.1 + this.rnd() * 0.5) + this.rnd() - 0.5);
    this.cloths.find((q) => q.table === i)!.state = 'tow';
    this.tow = { table: i, left: TOW, run: 0, top: 0 };
    Object.assign(t, { vx: b.vx * 0.3, vz: b.vz * 0.3, vy: 0, y: 0 });
    if (this.combo) this.gap = GAP;
    this.events.push({ type: 'cloth', x: t.x, z: t.z, power: 1 });
  }

  /** The cloth slips off his tail. A table with some speed flies on, and can be juggled. */
  private letGo(fly = true): void {
    const { tow } = this;
    if (!tow) return;
    this.tow = null;
    // Half the swing of the table and most of his best speed, the way he faces: it flies on past him, off to the side it was swinging.
    const t = this.tables[tow.table]!, c = this.cloths.find((q) => q.table === tow.table)!, b = this.bull;
    t.vx = t.vx * 0.5 + Math.cos(b.a) * tow.top * 0.75;
    t.vz = t.vz * 0.5 + Math.sin(b.a) * tow.top * 0.75;
    const v = Math.hypot(t.vx, t.vz);
    Object.assign(c, { state: 'air', x: (t.x + this.bull.x) / 2, y: 1, z: (t.z + this.bull.z) / 2, vx: t.vx * 0.3, vy: 3, vz: t.vz * 0.3 });
    if (fly && v > 1.5) Object.assign(t, { air: true, rest: 0.2, hit: 0, flung: true, slung: true, struck: 0, back: false, jug: 0, vy: 1.6 + Math.min(3, v * 0.25), axis: Math.atan2(t.vx, -t.vz), spin: 3 + v * 0.5 });
    else { t.vx = t.vz = 0; this.settle(t); }
  }

  /** The table swings after him like a ball on a rope, and breaks what it meets. */
  private moveTow(): void {
    const { tow, bull: b } = this;
    if (!tow) return;
    // Once he has braked and the table has had its swing, off it flies past him.
    const pace = Math.hypot(b.vx, b.vz);
    tow.top = Math.max(tow.top, pace);
    if ((tow.left -= this.dt) <= 0 || (tow.left < TOW - HOLD && b.mode !== 'run' && pace < tow.top * 0.65)) return this.letGo();
    const t = this.tables[tow.table]!, was = { x: t.x, z: t.z }, slow = Math.exp(-1.6 * this.dt);
    t.rest -= this.dt;
    t.x += t.vx * slow * this.dt;
    t.z += t.vz * slow * this.dt;
    const dx = t.x - b.x, dz = t.z - b.z, d = Math.hypot(dx, dz), to = clamp(d, BULL_R + t.r, ROPE), go = pace;
    let a = Math.atan2(dz, dx);
    // Ahead of him it whips round to his tail, on the side it is on, instead of being pushed along.
    const back = Math.atan2(-b.vz, -b.vx), off = Math.atan2(Math.sin(back - a), Math.cos(back - a));
    if (go > 2 && Math.abs(off) > 1.2) a = turnTo(a, back, (4 + go * 0.6) * this.dt);
    t.x = b.x + Math.cos(a) * to;
    t.z = b.z + Math.sin(a) * to;
    t.x = clamp(t.x, t.r - this.room.w, this.room.w - t.r);
    t.z = clamp(t.z, t.r - this.room.d, this.room.d - t.r);
    // At most as fast as his fastest charge and a half: a whip, not a bullet.
    const top = 17, far = Math.hypot(t.x - was.x, t.z - was.z) / this.dt, k = far > top ? top / far : 1;
    t.vx = ((t.x - was.x) / this.dt) * k;
    t.vz = ((t.z - was.z) / this.dt) * k;
    const v = far * k;
    // Left lying, then dragged: it stands up again.
    t.turn += (Math.round(t.turn / 6.2832) * 6.2832 - t.turn) * Math.min(1, 10 * this.dt);
    if ((tow.run += v * this.dt) > 1.3) { tow.run = 0; this.events.push({ type: 'drag', x: t.x, z: t.z, power: v }); }
    for (const p of this.near(t.x, t.z, t.r + 0.2)) {
      if (p.y > 1.5) continue;
      if (p.on === 'tower') { if (v > 3.5 && Math.hypot(this.room.tower.x - t.x, this.room.tower.z - t.z) < this.room.tower.r + t.r + 0.1) this.pull(t); }
      else if (TOUGH.has(p.kind)) this.loosen(p, t.vx * 0.9, 1.5 + v * 0.2, t.vz * 0.9, v > 3);
      else if (v > 1.6) this.smash(p, t.vx * 0.5, 1.5, t.vz * 0.5);
    }
    this.crash(t, v);
  }

  /** A table in tow, or just slung off its cloth, hits the tower. Bringing it down like that is this room's challenge. */
  private pull(t: Table): void {
    const stood = this.tower.state === 'stand';
    this.strike(t.vx, t.vz, 0.7);
    if (stood && this.tower.state === 'fall' && this.room.id === 'tea') this.feat = true;
  }

  /** What the table in tow does to furniture. */
  private crash(t: Table, v: number): void {
    this.shelves.forEach((s, i) => {
      const hw = s.free ? SHELF_D / 2 : this.half(i), hd = s.free ? SHELF_L / 2 : SHELF_D / 2, qx = clamp(t.x, s.x - hw, s.x + hw), qz = clamp(t.z, s.z - hd, s.z + hd);
      if (s.down || Math.hypot(t.x - qx, t.z - qz) > t.r) return;
      if (v > 3 && t.rest <= 0) {
        t.rest = 0.25;
        if (s.free) this.shove(s, (Math.sign(t.vx) || 1) * (1.2 + v * 0.1));
        this.jolt(i, t.x, t.z, 1.2, t.vx, t.vz);
      }
    });
    this.tables.forEach((o, i) => { if (o !== t && !o.down && !o.air && v > 3 && Math.hypot(o.x - t.x, o.z - t.z) < o.r + t.r) this.overturn(i, t.vx * 0.8, t.vz * 0.8, undefined, false); });
    const { x, z } = t;
    this.settle(t);
    if (Math.hypot(t.x - x, t.z - z) > 0.001) {
      // Pushed out of something solid, it loses speed. Stuck behind it, the cloth slips off.
      t.vx *= 0.75;
      t.vz *= 0.75;
      if (Math.hypot(t.x - this.bull.x, t.z - this.bull.z) > ROPE + 0.9) this.letGo(false);
    }
  }

  private moveCloths(): void {
    const { fan } = this.room;
    for (const c of this.cloths) {
      if (c.state !== 'air') continue;
      // Cloth sails: it falls no faster than this.
      c.vy = Math.max(c.up ? -9 : -1.9, c.vy - G * this.dt);
      c.x = clamp(c.x + c.vx * this.dt, 0.9 - this.room.w, this.room.w - 0.9);
      c.z = clamp(c.z + c.vz * this.dt, 0.9 - this.room.d, this.room.d - 0.9);
      c.y += c.vy * this.dt;
      if (c.up && fan && Math.hypot(c.x - fan.x, c.z - fan.z) < 0.25) {
        Object.assign(c, { state: 'fan', x: fan.x, y: fan.y, z: fan.z });
        this.secret = true;
        this.fan.left = SPIN;
        this.events.push({ type: 'spin', x: fan.x, z: fan.z, power: 1 });
      } else if (c.y <= 0) { c.y = 0; c.state = 'floor'; }
    }
  }

  /** The fan sucks up what stands around it, nearest first, and hurls it across the room. */
  private whirl(): void {
    const f = this.fan, at = this.room.fan;
    if (f.left <= 0 || !at) return;
    const before = Math.floor(f.left * 2.5);
    f.left -= this.dt;
    if (Math.floor(f.left * 2.5) !== before) this.events.push({ type: 'whirl', x: at.x, z: at.z, power: f.left / SPIN });
    f.next += HURLS * this.dt;
    while (f.next >= 1) {
      f.next--;
      const p = this.near(at.x, at.z, 7.5).filter((q) => !TOUGH.has(q.kind) && q.on !== 'tower' && q.state === 'still').sort((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z))[Math.floor(this.rnd() * 5)];
      if (!p) return;
      const a = this.rnd() * 6.283, v = 6 + this.rnd() * 5;
      this.loosen(p, Math.cos(a) * v, 5 + this.rnd() * 3, Math.sin(a) * v, true);
    }
  }

  /** A table may not come to rest inside something solid. */
  private settle(t: Table): void {
    const off = (x: number, z: number, hw: number, hd: number, r = 0) => {
      const qx = clamp(t.x, x - hw, x + hw), qz = clamp(t.z, z - hd, z + hd);
      let dx = t.x - qx, dz = t.z - qz, d = Math.hypot(dx, dz);
      if (d >= t.r + r) return;
      if (d < 0.01) [dx, dz, d] = [0, 1, 1];
      const by = t.r + r - Math.hypot(t.x - qx, t.z - qz) + 0.01;
      t.x += (dx / d) * by;
      t.z += (dz / d) * by;
    };
    for (let k = 0; k < 6; k++) {
      for (const c of this.boxes()) off(c.x, c.z, c.hw, c.hd);
      const l = this.lift;
      if (l) for (const [far, r] of LIFT) off(l.x + Math.cos(l.a) * far, l.z + Math.sin(l.a) * far, 0, 0, r);
      this.shelves.forEach((s, i) => { if (!s.down) off(s.x, s.z, s.free ? SHELF_D / 2 : this.half(i), s.free ? SHELF_L / 2 : SHELF_D / 2); });
      if (this.tower.state !== 'down') off(this.room.tower.x, this.room.tower.z, 0, 0, this.room.tower.r);
      const { stage, gong } = this.room;
      if (stage && t.y < stage.h - 0.3) off(stage.x, stage.z, stage.hw, stage.hd);
      if (gong) off(gong.x, gong.z, 0, 0, 0.5);
      const rail = this.room.ladder;
      if (rail) off(rail.x, rail.z, 0, 0, rail.r);
      for (const o of this.tables) if (o !== t && !o.down && !o.air) off(o.x, o.z, 0, 0, o.r);
      t.x = clamp(t.x, t.r - this.room.w, this.room.w - t.r);
      t.z = clamp(t.z, t.r - this.room.d, this.room.d - t.r);
    }
  }

  /** Something hit the tower, moving along (dx, dz). */
  protected strike(dx: number, dz: number, power: number): void {
    const t = this.tower;
    if (t.state !== 'stand' || t.rest > 0) return;
    const d = Math.hypot(dx, dz) || 1;
    t.dx = dx / d;
    t.dz = dz / d;
    t.rest = 0.7;
    if (this.ready) {
      t.state = 'fall';
      t.lean = Math.abs(t.lean);
      t.v = 0.45;
      this.events.push({ type: 'fall', x: this.room.tower.x, z: this.room.tower.z, power: 1 });
      return;
    }
    t.hits++;
    t.v = Math.min(1.5, 0.6 + t.hits * 0.18) * (0.6 + power * 0.4);
    this.events.push({ type: 'wobble', x: this.room.tower.x, z: this.room.tower.z, power: t.hits });
    if (t.hits <= 5) {
      const left = this.pieces.filter((p) => p.on === 'tower' && p.state === 'still' && !GRAND.has(p.kind));
      for (let k = 0; k < 3 && left.length; k++) {
        const p = left.splice(Math.floor(this.rnd() * left.length), 1)[0]!;
        this.loosen(p, (p.x - this.room.tower.x) * 3 + dx / d, 1.5, (p.z - this.room.tower.z) * 3 + dz / d);
      }
    }
  }

  // ---------- one step ----------
  step(input: Input, dt = STEP): void {
    if (this.over) return;
    this.dt = dt;
    this.time += this.dt;
    if (this.combo && (this.gap -= this.dt) <= 0) this.combo = 0;
    this.bull.flat -= this.dt;
    this.moveBull(input);
    this.moveTow();
    this.moveCloths();
    this.whirl();
    this.moveLift();
    this.moveBelt();
    this.ringOut();
    this.moveShelves();
    this.moveTower();
    this.moveTables();
    this.moveLadder();
    this.wait(input);
    this.more(input);
    for (const p of this.pieces) if (p.state === 'loose') this.fly(p);
    if (this.tower.state === 'down' && !this.combo && !this.pieces.some((p) => p.state === 'loose' && !TOUGH.has(p.kind)) && !this.tables.some((t) => t.air) && !this.tow && this.fan.left <= 0 && this.belt.left <= 0 && !this.lift?.v && !this.wave && !this.bull.leap && !this.busy()) {
      this.over = true;
      this.events.push({ type: 'done', x: 0, z: 0, power: 1 });
    }
  }

  // What the yard, the street and the grocery store add.
  protected busy(): boolean { return false; }
  /** How well his hooves hold the floor here, and how much speed what lands here keeps. */
  protected hold(): number { return 1; }
  protected rub(_x: number, _z: number): number { return 0.86; }
  protected more(_input: Input): void {}
  protected meet(_fast: boolean, _v: number): void {}
  protected swat(_reached: (x: number, z: number, wide: number) => boolean, _ux: number, _uz: number, _kick: boolean): void {}

  /** Left alone after the first crash, he admires a teacup. That ends in a sneeze, and the nearest shelf goes. */
  private wait(input: Input): void {
    const b = this.bull, busy = b.mode !== 'walk' || input.charge || input.kick || input.toss || Math.hypot(input.x, input.z) > 0.1;
    if (busy || this.sneezed || !this.broken || this.tower.state !== 'stand') { this.idle = 0; return; }
    const was = this.idle;
    this.idle += this.dt;
    if (was < ADMIRE && this.idle >= ADMIRE) this.events.push({ type: 'admire', x: b.x, z: b.z, power: 1 });
    if (this.idle < SNEEZE) return;
    this.idle = 0;
    this.sneezed = true;
    this.events.push({ type: 'sneeze', x: b.x, z: b.z, power: 1 });
    let near = -1, least = 1e9;
    this.shelves.forEach((s, i) => { const d = Math.hypot(s.x - b.x, s.z - b.z); if (s.free && !s.down && d < least) { least = d; near = i; } });
    if (near >= 0) { const s = this.shelves[near]!; this.shove(s, (Math.sign(s.x - b.x) || 1) * 2.4); }
  }

  /** Off it rolls to the other end, taking the high shelves along. */
  private roll(): void {
    const l = this.ladder, rail = this.room.ladder;
    if (l.v || !rail) return;
    l.goal = l.goal === rail.x ? rail.to : rail.x;
    l.v = Math.sign(l.goal - l.x) * 7.5;
    this.secret = true;
    this.events.push({ type: 'ladder', x: l.x, z: rail.z, power: 1 });
  }

  private moveLadder(): void {
    const l = this.ladder;
    if (!l.v) return;
    l.x += l.v * this.dt;
    for (const p of this.near(l.x, this.room.highs[0]!.z, 0.35)) if (p.y >= HIGH_Y) this.loosen(p, l.v * 0.35 + (this.rnd() - 0.5), 1.2 + this.rnd(), 1.2 + this.rnd() * 1.8);
    if ((l.goal - l.x) * l.v <= 0) { l.x = l.goal; l.v = 0; }
  }

  protected moveBull(input: Input): void {
    const b = this.bull;
    // Pressed while he is still skidding or shaking his head: it happens as soon as he can.
    if (input.kick && !this.held.kick) this.want = { kick: true, left: 0.45 };
    else if (input.toss && !this.held.toss) this.want = { kick: false, left: 0.45 };
    const able = (b.mode === 'walk' || b.mode === 'wind') && !b.leap, kick = able && this.want?.kick === true, toss = able && this.want?.kick === false;
    if (able || (this.want && (this.want.left -= this.dt) <= 0)) this.want = null;
    this.held = { charge: input.charge, kick: input.kick, toss: input.toss };
    const push = Math.min(1, Math.hypot(input.x, input.z));
    if (kick || toss) {
      b.mode = 'act';
      b.move = kick ? 'kick' : 'toss';
      b.act = 0.3;
      b.wind = 0;
      // Whatever he was pulling flies off, and a kick sends it on its way.
      if (this.tow && !kick) this.letGo();
      if (!this.volley(kick)) this.fling(kick);
      this.letGo();
    } else if (able && input.charge) {
      b.mode = 'wind';
      b.wind = Math.min(1, b.wind + this.dt / 0.9);
      // He keeps walking while he winds up, slower and slower.
      this.walk(input, 1 - 0.6 * b.wind);
      const to = input.aim ?? (push > 0.1 ? input : null);
      if (to) b.a = turnTo(b.a, Math.atan2(to.z, to.x), 9 * this.dt);
    } else if (b.mode === 'wind') {
      b.power = b.wind;
      b.mode = 'run';
      b.run = 0.15 + 0.35 * b.power;
      const v = 6 + 6 * b.power;
      b.vx = Math.cos(b.a) * v;
      b.vz = Math.sin(b.a) * v;
      b.wind = 0;
      this.events.push({ type: 'charge', x: b.x, z: b.z, power: b.power });
    } else if (b.mode === 'walk') {
      this.stroll(input);
    } else if (b.mode === 'run' || b.mode === 'skid') {
      let v = Math.hypot(b.vx, b.vz);
      if (b.mode === 'run' && !b.leap && (b.run -= this.dt) <= 0) b.mode = 'skid';
      if (b.mode === 'skid' && !b.leap) v = Math.max(0, v - 26 * this.hold() * this.dt);
      // He can be steered, slowly. The pointer stops counting once he has run past it, or he would double back.
      if (push > 0.1) {
        const to = Math.atan2(input.z, input.x), off = Math.atan2(Math.sin(to - b.a), Math.cos(to - b.a));
        if (!input.aim || Math.abs(off) < 1.2) b.a = turnTo(b.a, to, STEER * push * this.dt);
      }
      b.vx = Math.cos(b.a) * v;
      b.vz = Math.sin(b.a) * v;
      // Out of the skid straight into a walk, without standing still in between.
      if (v < (push > 0.1 ? WALK : 1.5)) b.mode = 'walk';
    } else {
      if (b.mode === 'act') {
        // He walks and turns on, whatever his head or his heels are doing.
        this.stroll(input);
        // The swing is still under way: whatever comes down into it is hit too.
        if (b.act > 0.06) this.volley(b.move === 'kick');
      } else if (b.act > 0.23) { b.vx *= 0.88; b.vz *= 0.88; }
      // Seeing stars, he can totter off already.
      else this.stroll(input, 0.7);
      if ((b.act -= this.dt) <= 0) { b.mode = 'walk'; b.move = ''; }
    }
    const from = { x: b.x, z: b.z };
    b.x += b.vx * this.dt;
    b.z += b.vz * this.dt;
    this.climb(from);
    this.touch();
  }

  private stroll(input: Input, share = 1): void {
    if (Math.hypot(input.x, input.z) > 0.1) this.bull.a = turnTo(this.bull.a, Math.atan2(input.z, input.x), TURN * share * this.dt);
    this.walk(input, share);
  }
  private walk(input: Input, share: number): void {
    const b = this.bull, hold = this.hold(), k = 1 - Math.exp(-14 * hold * this.dt), top = WALK * share * (hold < 1 ? 1.3 : 1);
    b.vx += (input.x * top - b.vx) * k;
    b.vz += (input.z * top - b.vz) * k;
  }

  /** What the bull runs into. */
  private touch(): void {
    const b = this.bull;
    const fast = b.mode === 'run' || b.mode === 'skid';
    const v = Math.hypot(b.vx, b.vz);
    for (const p of this.near(b.x, b.z, BULL_R + 0.25)) {
      if (p.on === 'tower' || p.y > b.y + 1.6 || p.y + STUFF[p.kind].h * p.size < b.y || Math.hypot(p.x - b.x, p.z - b.z) > BULL_R + STUFF[p.kind].r) continue;
      if (TOUGH.has(p.kind) || !fast) {
        // Walking only nudges what lies on the floor. Shelves and tables keep him off the rest.
        if (p.on === null) {
          const d = Math.hypot(p.x - b.x, p.z - b.z) || 1, k = fast ? v * 1.15 : 1.6;
          this.loosen(p, ((p.x - b.x) / d) * k * 0.4 + b.vx * (fast ? 0.9 : 0.4), fast ? 2.2 : 0, ((p.z - b.z) / d) * k * 0.4 + b.vz * (fast ? 0.9 : 0.4), fast);
          if (!fast) p.spin = 0;
          else if (p.kind !== 'stool' && p.kind !== 'dented') this.events.push({ type: 'knock', x: p.x, z: p.z, power: 0, kind: p.kind });
        }
        else if (p.kind === 'crate' && p.y < 1) {
          // Crates are too heavy to nudge.
          const dx = b.x - p.x, dz = b.z - p.z, d = Math.hypot(dx, dz) || 1, by = BULL_R + STUFF.crate.r * 0.9 - d;
          if (by > 0) this.moveOut({ x: dx / d, z: dz / d, by });
        }
      } else this.smash(p, b.vx * 0.8, 2.5, b.vz * 0.8);
    }
    const l = this.lift;
    if (l) for (const [far, r] of LIFT) {
      const dx = b.x - (l.x + Math.cos(l.a) * far), dz = b.z - (l.z + Math.sin(l.a) * far), d = Math.hypot(dx, dz) || 1, by = BULL_R + r - d;
      if (by <= 0) continue;
      if (fast && v > 4 && l.v < v) {
        // It takes his speed, and he skids to a stop.
        const f = Math.hypot(b.vx, b.vz) || 1;
        this.drive(b.vx / f, b.vz / f, v * 0.95);
        b.mode = 'skid';
        b.vx *= 0.45;
        b.vz *= 0.45;
      }
      this.moveOut({ x: dx / d, z: dz / d, by });
    }
    const lever = this.room.belt?.lever;
    if (lever) { const d = Math.hypot(b.x - lever.x, b.z - lever.z) || 1; if (d < BULL_R + 0.15) this.moveOut({ x: (b.x - lever.x) / d, z: (b.z - lever.z) / d, by: BULL_R + 0.15 - d }); }
    const { stage, gong } = this.room;
    if (stage) {
      // The front of the stage and the sides of its ramps are one long wall. He is let out gently, after a hop or beside a ramp.
      const front = stage.z + stage.hd, by = front + BULL_R - b.z;
      if (by > 0 && b.z > front - 0.1 && this.ground(b.x, front - 0.01) > b.y + 0.3) {
        const n = { x: 0, z: 1, by: Math.min(by, 6 * this.dt) };
        if (fast && v > 4 && !b.air) this.bump(n, v);
        this.moveOut(n);
      }
    }
    if (gong && b.y > 0.5) { const d = Math.hypot(b.x - gong.x, b.z - gong.z) || 1, by = BULL_R + 0.35 - d; if (by > 0) this.moveOut({ x: (b.x - gong.x) / d, z: (b.z - gong.z) / d, by }); }
    this.shelves.forEach((s, i) => {
      if (s.down || Math.abs(s.lean) > 0.35 || b.y > SHELF_H - 0.2) return;
      const hw = s.free ? SHELF_D / 2 : this.half(i), hd = s.free ? SHELF_L / 2 : SHELF_D / 2;
      const n = this.outOf(s.x, s.z, hw, hd);
      if (!n) return;
      if (b.leap && s.free) {
        // From above he takes it along.
        this.shove(s, (Math.sign(s.x - b.x) || 1) * 2.4);
        this.jolt(i, b.x, b.z, 1.4, b.vx, b.vz);
        return;
      }
      if (fast && v > 4) {
        if (s.free && Math.abs(b.vx) > v * 0.45) {
          this.shove(s, Math.sign(b.vx) * (1.5 + v * 0.16));
          this.jolt(i, b.x, b.z, 1, b.vx, b.vz);
          b.vx *= 0.8;
          b.vz *= 0.8;
          return;
        }
        this.jolt(i, b.x, b.z, 1.1 + v * 0.06, b.vx, b.vz);
        // Racks on wheels go over from their narrow end too.
        if (this.room.yard) this.shove(s, (Math.sign(s.x - b.x) || 1) * 2.4);
        this.bump(n, v);
      } else if (this.time > s.rubbed && v > 1) {
        s.rubbed = this.time + 0.8;
        this.shove(s, Math.sign(b.vx || 1) * 0.35);
      }
      this.moveOut(n);
    });
    this.tables.forEach((t, i) => {
      const d = Math.hypot(b.x - t.x, b.z - t.z), gap = BULL_R + t.r - d;
      if (t.down || t.y > b.y + 1.2 || b.y > t.y + TABLE_H || this.tow?.table === i) return;
      // A cloth hangs out a little further than its table.
      const laid = !this.tow && !t.air && this.cloths.some((c) => c.table === i && c.state === 'on');
      if (gap <= (laid && fast ? -0.15 : 0)) return;
      if (laid && fast && v > 4) return this.hook(i);
      if (fast && v > 4) this.overturn(i, b.vx, b.vz, undefined, true);
      else if (!t.air) this.moveOut({ x: (b.x - t.x) / (d || 1), z: (b.z - t.z) / (d || 1), by: gap });
    });
    for (const c of this.boxes()) {
      const n = this.outOf(c.x, c.z, c.hw, c.hd);
      if (n) { if (fast && v > 4) this.bump(n, v); this.moveOut(n); }
    }
    const rail = this.room.ladder;
    if (rail && !this.ladder.v) {
      const d = Math.hypot(b.x - this.ladder.x, b.z - rail.z), gap = BULL_R + rail.r - d;
      if (gap > 0) {
        if (fast && v > 4) this.roll();
        else this.moveOut({ x: (b.x - this.ladder.x) / (d || 1), z: (b.z - rail.z) / (d || 1), by: gap });
      }
    }
    if (this.tower.state !== 'down') {
      const d = Math.hypot(b.x - this.room.tower.x, b.z - this.room.tower.z), gap = BULL_R + this.room.tower.r - d;
      if (gap > 0) {
        const n = { x: (b.x - this.room.tower.x) / (d || 1), z: (b.z - this.room.tower.z) / (d || 1), by: gap };
        if (fast && v > 4) { if (b.leap) this.topple(b.vx, b.vz); else this.strike(b.vx, b.vz, b.power); this.bump(n, v, true); }
        this.moveOut(n);
      }
    }
    this.meet(fast, v);
    const [lx, lz] = [this.room.w - BULL_R, this.room.d - BULL_R];
    if (Math.abs(b.x) > lx) { const n = { x: -Math.sign(b.x), z: 0, by: Math.abs(b.x) - lx }; if (fast && Math.abs(b.vx) > 4) this.bump(n, v); this.moveOut(n); }
    if (Math.abs(b.z) > lz) { const n = { x: 0, z: -Math.sign(b.z), by: Math.abs(b.z) - lz }; if (fast && Math.abs(b.vz) > 4) this.bump(n, v); this.moveOut(n); }
  }

  /** Half the length of a shelf along the back wall. */
  half(i: number): number { return this.room.shelves[i]!.caged ? 0.75 : SHELF_L / 2; }

  /** How to get the bull out of a box, or null if he is not in it. */
  private outOf(x: number, z: number, hw: number, hd: number): { x: number; z: number; by: number } | null {
    const b = this.bull, qx = clamp(b.x, x - hw, x + hw), qz = clamp(b.z, z - hd, z + hd), dx = b.x - qx, dz = b.z - qz, d = Math.hypot(dx, dz);
    if (d >= BULL_R) return null;
    if (d > 0.001) return { x: dx / d, z: dz / d, by: BULL_R - d };
    const px = hw + BULL_R - Math.abs(b.x - x), pz = hd + BULL_R - Math.abs(b.z - z);
    return px < pz ? { x: Math.sign(b.x - x) || 1, z: 0, by: px } : { x: 0, z: Math.sign(b.z - z) || 1, by: pz };
  }
  protected moveOut(n: { x: number; z: number; by: number }): void { this.bull.x += n.x * n.by; this.bull.z += n.z * n.by; }

  protected bump(n: { x: number; z: number }, v: number, hard = false): void {
    const b = this.bull, into = b.vx * n.x + b.vz * n.z;
    // In the middle of a leap a wall only stops him: he drops down along it, and still lands on his belly.
    if (b.leap && !hard) { if (into < 0) { b.vx -= n.x * into; b.vz -= n.z * into; } return; }
    // A glancing touch slides along.
    if (b.vx * n.x + b.vz * n.z > -v * 0.5) return;
    this.events.push({ type: 'bump', x: b.x, z: b.z, power: v });
    b.mode = 'daze';
    b.leap = false;
    b.act = 0.35;
    b.vx = n.x * 3;
    b.vz = n.z * 3;
  }

  // ---------- juggling ----------
  /** Hit what is in the air around him, whichever way he faces. Says whether there was anything. */
  private volley(kick: boolean): boolean {
    const b = this.bull, a = kick ? b.a + Math.PI : b.a, ux = Math.cos(a), uz = Math.sin(a);
    const near = (o: Flyer, r: number) => o.back && o.y < LOW + b.y && o.vy < 0 && Math.hypot(o.x - b.x, o.z - b.z) < 1.6 + r;
    const up: (Piece | Table)[] = [...this.pieces.filter((p) => p.state === 'loose' && near(p, 0)), ...this.tables.filter((t) => !t.down && near(t, t.r * 0.5))];
    if (!up.length) return false;
    const goals = this.goals(b.x, b.z, ux, uz, kick);
    up.forEach((o, k) => {
      const jug = o.jug + 1;
      this.combo++;
      this.gap = GAP;
      this.best = Math.max(this.best, this.combo);
      this.juggle = Math.max(this.juggle, jug);
      this.events.push({ type: 'juggle', x: o.x, z: o.z, power: jug, kind: (o as Partial<Piece>).kind });
      const table = 'hits' in o ? o : null;
      if (table && --table.hits <= 0) return this.burst(table, ux * 6, uz * 6);
      const g = goals[k] ?? this.anywhere(o);
      o.jug = jug;
      // Nothing left to aim at: straight up again.
      if (!g) return this.comeBack(o);
      const far = Math.hypot(g.x - o.x, g.z - o.z), t = Math.max(0.14, far / (11 + Math.min(6, jug))), y = Math.max(0.2, o.y);
      const [vx, vy, vz] = [(g.x - o.x) / t, (g.y + 0.1 - y) / t + (G * t) / 2, (g.z - o.z) / t];
      if (table) Object.assign(table, { y, vx, vy, vz, air: true, rest: 0.3, hit: 0, struck: 0, back: false, axis: Math.atan2(vx, -vz), spin: 8 + this.rnd() * 3 });
      else { this.loosen(o as Piece, vx, vy, vz, true); (o as Piece).force = kick ? 7 : 3; }
      o.flung = true;
    });
    return true;
  }

  /** The last hit of a juggled table: it goes to pieces, and so does what stands around it. */
  private burst(t: Table, vx: number, vz: number): void {
    this.splinter(t, vx, vz);
    for (const p of this.near(t.x, t.z, 1.5 + t.r)) if (!TOUGH.has(p.kind) && p.on !== 'tower') this.smash(p, (p.x - t.x) * 3, 3, (p.z - t.z) * 3);
  }

  /** The nearest whole china in any direction, for a hit with nothing in front of it. */
  private anywhere(from: Flyer): Piece | null {
    let best: Piece | null = null, least = 9;
    for (const p of this.pieces) {
      if (p.state !== 'still' || TOUGH.has(p.kind) || (p.on === 'tower' && !this.ready)) continue;
      const d = Math.hypot(p.x - from.x, p.z - from.z);
      if (d < least && d > 1) { least = d; best = p; }
    }
    return best;
  }

  /**
   * It bounces off what it hit and comes down somewhere around him, so he has to go and meet it. The longer the juggle, the
   * quicker it is and the further off it lands, but never further than he can walk.
   */
  private comeBack(o: Flyer): void {
    if ('slung' in o) o.slung = false;
    const b = this.bull, n = Math.min(8, o.jug), t = 1.38 - 0.06 * n, a = this.rnd() * 6.283, off = Math.min(0.3 + n * 0.22 + this.rnd() * 0.5, 0.8 + (t - 0.25) * WALK * 0.8);
    // From the nearer side when he stands at a wall.
    let x = b.x + Math.cos(a) * off, z = b.z + Math.sin(a) * off;
    if (Math.abs(x) > this.room.w - 0.7) x = b.x - Math.cos(a) * off;
    if (Math.abs(z) > this.room.d - 0.7) z = b.z - Math.sin(a) * off;
    const d = Math.hypot(x - o.x, z - o.z), k = Math.min(1, 10 / (d || 1));
    x = clamp(o.x + (x - o.x) * k, 0.7 - this.room.w, this.room.w - 0.7);
    z = clamp(o.z + (z - o.z) * k, 0.7 - this.room.d, this.room.d - 0.7);
    Object.assign(o, { back: true, flung: false, thrown: false, land: { x, z }, vx: (x - o.x) / t, vz: (z - o.z) / t, vy: (this.ground(x, z) + 0.1 - o.y) / t + (G * t) / 2, spin: 8 });
    this.events.push({ type: 'knock', x: o.x, z: o.z, power: o.jug, kind: (o as Partial<Piece>).kind });
  }

  // ---------- kicking and throwing ----------
  private fling(kick: boolean): void {
    const b = this.bull, a = kick ? b.a + Math.PI : b.a, ux = Math.cos(a), uz = Math.sin(a);
    this.events.push({ type: kick ? 'kick' : 'toss', x: b.x + ux, z: b.z + uz, power: 1 });
    const inFront = (x: number, z: number, wide: number) => { const d = Math.hypot(x - b.x, z - b.z); return d < REACH + wide && ((x - b.x) * ux + (z - b.z) * uz) > d * 0.6; };
    const load = this.near(b.x, b.z, REACH + 0.2).filter((p) => p.on !== 'tower' && p.y < b.y + 1.75 && p.y > b.y - 0.4 && inFront(p.x, p.z, 0)).sort((p, q) => Number(TOUGH.has(q.kind)) - Number(TOUGH.has(p.kind)) || Math.hypot(p.x - b.x, p.z - b.z) - Math.hypot(q.x - b.x, q.z - b.z)).slice(0, 7);
    if (!load.length && this.rubbleAt(b.x + ux, b.z + uz) + this.rubbleAt(b.x, b.z) >= 3) {
      // Nothing whole in reach, but plenty of wreckage: a bundle of that will do.
      this.events.push({ type: 'clump', x: b.x + ux, z: b.z + uz, power: 1 });
      const p: Piece = { kind: 'stool', tint: -1, state: 'loose', x: b.x + ux, y: b.y + 0.3, z: b.z + uz, vx: 0, vy: 0, vz: 0, turn: 0, spin: 9, axis: 0, home: { x: 0, y: 0, z: 0 }, on: null, tower: false, slip: 1, thrown: true, hit: 0, size: 1, flung: true, struck: 0, force: 3, back: false, jug: 0, land: { x: 0, z: 0 } };
      this.pieces.push(p);
      load.push(p);
    }
    const hit = load.find((p) => TOUGH.has(p.kind) && p.tint >= 0);
    if (hit) this.events.push({ type: 'knock', x: hit.x, z: hit.z, power: 0, kind: hit.kind });
    const goals = this.goals(b.x, b.z, ux, uz, kick);
    load.forEach((p, k) => {
      const g = goals[k % Math.max(1, goals.length)];
      const y = Math.max(p.y, b.y + 0.3);
      p.y = y;
      let [vx, vy, vz] = kick ? [ux * 12 + (this.rnd() - 0.5) * 2, 2.6 + this.rnd(), uz * 12 + (this.rnd() - 0.5) * 2] : [ux * 5.5 + (this.rnd() - 0.5) * 1.5, 7 + this.rnd(), uz * 5.5 + (this.rnd() - 0.5) * 1.5];
      if (g) {
        const far = Math.hypot(g.x - p.x, g.z - p.z), t = kick ? Math.max(0.12, far / 12) : 0.55 + far * 0.07;
        [vx, vy, vz] = [(g.x - p.x) / t, (g.y + 0.1 - y) / t + (G * t) / 2, (g.z - p.z) / t];
      }
      this.loosen(p, vx, vy, vz, true);
      p.flung = true;
      p.force = kick ? 7 : 3;
      p.jug = 0;
    });
    this.shelves.forEach((s, i) => {
      if (s.down || !inFront(clamp(b.x, s.x - 0.3, s.x + 0.3), clamp(b.z, s.z - 1.2, s.z + 1.2), -0.5)) return;
      if (s.free && Math.abs(ux) > 0.5) this.shove(s, Math.sign(ux) * (kick ? 2.2 : 1));
      else if (kick) this.jolt(i, b.x + ux, b.z + uz, 1.2, ux * 4, uz * 4);
    });
    this.tables.forEach((t, i) => { if (!t.down && Math.abs(t.y - b.y) < 1.2 && inFront(t.x, t.z, t.r * 0.45)) { this.overturn(i, ux * (kick ? 8 : 4.5), uz * (kick ? 8 : 4.5), kick ? 3.4 : 6.2, true); t.thrown = true; } });
    const l = this.lift, lever = this.room.belt?.lever;
    if (kick && l && LIFT.some(([far, r]) => inFront(l.x + Math.cos(l.a) * far, l.z + Math.sin(l.a) * far, r * 0.6))) this.drive(ux, uz, 9);
    if (kick && lever && inFront(lever.x, lever.z, 0)) this.pullLever();
    if (kick && this.room.ladder && inFront(this.ladder.x, this.room.ladder.z, 0)) this.roll();
    if (inFront(this.room.tower.x, this.room.tower.z, 0.2)) this.strike(ux, uz, 0.6);
    this.swat(inFront, ux, uz, kick);
  }

  /** A little help with aiming: whole china roughly in the right direction. Throws look up high first, kicks straight ahead. */
  protected goals(x: number, z: number, ux: number, uz: number, kick: boolean): Spot[] {
    // Aimed well at the gong, it goes there.
    const g = this.room.gong;
    if (g && !this.secret) { const dx = g.x - x, dz = g.z - z, d = Math.hypot(dx, dz); if (d > 1.5 && d < 6 && dx * ux + dz * uz > d * 0.985 && Math.abs(this.bull.y - this.room.stage!.h) < 0.2) return [{ x: g.x, y: g.y - 0.1, z: g.z }]; }
    const score = (p: Piece) => {
      const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz), c = (dx * ux + dz * uz) / d;
      if (d < 2.2 || d > (kick ? 13 : 8.5) || c < (kick ? 0.95 : 0.9)) return 1e9;
      return d * 0.4 + (1 - c) * 40 - (!kick && p.y > 2 ? 6 : 0);
    };
    const list = this.pieces.filter((p) => p.state === 'still' && !TOUGH.has(p.kind) && (p.on !== 'tower' || this.ready)).map((p) => ({ p, s: score(p) })).filter((q) => q.s < 1e9).sort((a, b) => a.s - b.s);
    // Spread a big load over neighbours instead of sending all of it to one cup.
    return list.slice(0, 16).filter((_, i) => i % 2 === 0).map((q) => q.p);
  }

  // ---------- falling furniture ----------
  /** Something long leans over from (x, z) along (dx, dz), and hits whatever its flat side has reached. */
  private sweep(x: number, z: number, dx: number, dz: number, lean: number, h: number, wide: number, self: number): void {
    const far = h * Math.sin(lean), slope = 1 / Math.tan(lean);
    for (const p of this.near(x + dx * far * 0.5, z + dz * far * 0.5, Math.max(far, wide) + 0.3)) {
      const u = (p.x - x) * dx + (p.z - z) * dz, side = Math.abs((p.x - x) * dz - (p.z - z) * dx);
      if (p.on === self || (self < 0 && p.on === 'tower') || TOUGH.has(p.kind) || u < 0 || u > far || side > wide || p.y + STUFF[p.kind].h < u * slope) continue;
      if (p.on === 'tower') this.strike(dx, dz, 0.5);
      else this.smash(p, dx * 2, 1.5, dz * 2);
    }
    this.shelves.forEach((s, i) => {
      if (i === self || s.down) return;
      const hw = s.free ? SHELF_D / 2 : this.half(i), hd = s.free ? SHELF_L / 2 : SHELF_D / 2;
      const u = (s.x - x) * dx + (s.z - z) * dz - Math.abs(dx) * hw - Math.abs(dz) * hd, side = Math.abs((s.x - x) * dz - (s.z - z) * dx) - Math.abs(dz) * hw - Math.abs(dx) * hd;
      if (u < -0.1 || u > far || side > wide || u * slope > SHELF_H) return;
      if (s.free && Math.abs(dx) > 0.35) this.shove(s, Math.sign(dx) * 1.9);
      else this.jolt(i, x + dx * far, z + dz * far, 1.6, dx * 5, dz * 5);
    });
    this.tables.forEach((t, i) => {
      const u = (t.x - x) * dx + (t.z - z) * dz - t.r, side = Math.abs((t.x - x) * dz - (t.z - z) * dx) - t.r;
      if (!t.down && !t.air && u < far && u > -0.5 && side < wide && Math.max(0, u) * slope < TABLE_H) { this.overturn(i, dx * 4, dz * 4); t.rest = 1.2; }
    });
  }

  private moveShelves(): void {
    this.shelves.forEach((s, i) => {
      if (s.down || !s.free || (!s.v && !s.lean)) return;
      const tip = 0.27, was = Math.abs(s.lean);
      // Up to the tipping point it rocks back, past that it goes.
      s.v += (was < tip ? -26 * s.lean - 1.6 * s.v : Math.sign(s.lean) * 6 * Math.sin(was)) * this.dt;
      s.lean += s.v * this.dt;
      const lean = Math.abs(s.lean), side = Math.sign(s.lean);
      if (lean < 0.004 && Math.abs(s.v) < 0.02) s.lean = s.v = 0;
      for (const p of this.pieces) {
        if (p.on !== i || p.state !== 'still') continue;
        this.ride(p, s);
        if (lean > p.slip) this.loosen(p, side * (p.home.y * Math.abs(s.v) * Math.cos(lean) + 0.6), -p.home.y * Math.abs(s.v) * Math.sin(lean) * 0.5, (this.rnd() - 0.5) * 1.2);
      }
      if (lean < 0.2) return;
      const hinge = s.x + (side * SHELF_D) / 2;
      this.sweep(hinge, s.z, side, 0, lean, SHELF_H, SHELF_L / 2, i);
      if (lean > 1.45 || SHELF_H * Math.sin(lean) > this.room.w - side * hinge) {
        s.down = true;
        for (const p of this.pieces) if (p.on === i) this.loosen(p, side * 2, 1, 0);
        this.count('shelf', 80);
        this.events.push({ type: 'wood', x: hinge + side * SHELF_H * 0.5 * Math.sin(lean), y: SHELF_H * 0.5 * Math.cos(lean), z: s.z, w: SHELF_H * Math.sin(lean), d: SHELF_L, vx: side * 1.5, vz: 0 });
      }
    });
  }

  /** Where a piece on a leaning shelf is. */
  private ride(p: Piece, s: Shelf): void {
    const hinge = s.x + (Math.sign(s.lean || 1) * SHELF_D) / 2, u = p.home.x - hinge, c = Math.cos(s.lean), q = Math.sin(s.lean);
    p.x = hinge + u * c + p.home.y * q;
    p.y = Math.max(0, -u * q + p.home.y * c);
  }

  /** How far the tower leans at a height: the foot lags behind, the top swings out. */
  bend(y: number): number { return this.tower.lean * (0.72 + 0.4 * Math.min(1, (y - this.room.tower.base) / this.room.tower.h)); }

  private moveTower(): void {
    const t = this.tower;
    t.rest -= this.dt;
    if (t.state === 'down' || (t.state === 'stand' && !t.v && !t.lean)) return;
    if (t.state === 'stand') {
      t.v += (-22 * t.lean - 1.3 * t.v) * this.dt;
      if (Math.abs(t.lean) < 0.003 && Math.abs(t.v) < 0.02) t.lean = t.v = 0;
    } else t.v += 3.2 * Math.sin(t.lean + 0.05) * this.dt;
    t.lean += t.v * this.dt;
    for (const p of this.pieces) {
      if (p.on !== 'tower' || p.state !== 'still') continue;
      const hx = p.home.x - this.room.tower.x, hz = p.home.z - this.room.tower.z, u = hx * t.dx + hz * t.dz, y = p.home.y - this.room.tower.base, a = this.bend(p.home.y), c = Math.cos(a), q = Math.sin(a), foot = this.bend(this.room.tower.base), m = (a + foot) / 2;
      // Along the curve to its height, then out to its place on the tier.
      const by = y * Math.sin(m) + u * (c - 1);
      p.x = p.home.x + t.dx * by;
      p.z = p.home.z + t.dz * by;
      p.y = this.room.tower.base + Math.max(0, y * Math.cos(m) - u * q);
      if (t.state === 'fall' && t.lean > p.slip) this.loosen(p, t.dx * (y * t.v * c + 0.8) + (this.rnd() - 0.5), -y * t.v * q * 0.6, t.dz * (y * t.v * c + 0.8) + (this.rnd() - 0.5));
    }
    if (t.state !== 'fall') return;
    if (t.lean > 0.15) this.sweep(this.room.tower.x, this.room.tower.z, t.dx, t.dz, Math.min(1.5, t.lean), this.room.tower.h, 0.75, -1);
    if (t.lean > 1.4) {
      t.state = 'down';
      for (const p of this.pieces) if (p.on === 'tower') this.loosen(p, t.dx * 3, 0, t.dz * 3);
      this.events.push({ type: 'wood', x: this.room.tower.x, y: 0.3, z: this.room.tower.z, w: 1.6, d: 1.6, vx: t.dx * 2, vz: t.dz * 2 });
    }
  }

  // ---------- flying china ----------
  protected fly(p: Piece): void {
    const { r } = STUFF[p.kind], tough = TOUGH.has(p.kind);
    p.vy -= G * this.dt;
    const v = Math.hypot(p.vx, p.vy, p.vz), below = p.y;
    p.x += p.vx * this.dt;
    p.y += p.vy * this.dt;
    p.z += p.vz * this.dt;
    p.turn += p.spin * this.dt;
    // Splash grows with the juggle.
    const blow = r + 0.2 + Math.min(0.5, p.jug * 0.07);
    if (v > 2.2 && !p.back) {
      for (const q of this.near(p.x, p.z, blow)) {
        const h = STUFF[q.kind].h * q.size;
        if (p.y > q.y + h || p.y + STUFF[p.kind].h < q.y) continue;
        if (q.on === 'tower') { if (!p.thrown) continue; const stood = this.tower.state === 'stand'; this.strike(p.vx, p.vz, 0.4); if (stood && this.tower.state === 'fall' && tough && p.tint >= 0 && this.room.id === 'front') this.feat = true; }
        else if (TOUGH.has(q.kind)) continue;
        else this.smash(q, p.vx * 0.5, 1.5, p.vz * 0.5);
        if (!tough) return this.smash(p, p.vx * 0.3, 1, p.vz * 0.3);
        const drag = p.force > 3 ? 0.97 : 0.93;
        p.vx *= drag; p.vy *= drag; p.vz *= drag;
        p.struck++;
      }
      if (tough && p.tint >= 0 && p.flung && p.struck >= p.force) return this.comeBack(p);
    }
    if (p.thrown && tough && !p.back)
      this.shelves.forEach((s, i) => {
        if (!s.free || s.down || p.hit & (1 << i) || p.y > SHELF_H || Math.abs(p.x - s.x) > 0.4 || Math.abs(p.z - s.z) > SHELF_L / 2) return;
        p.hit |= 1 << i;
        this.shove(s, Math.sign(p.vx) * Math.min(1.9, Math.abs(p.vx) * 0.17));
      });
    const wall = Math.abs(p.x) > this.room.w - r || p.z < r - this.room.d || p.z > this.room.d - r;
    if (wall) {
      if (!tough && v > BREAK_V) return this.smash(p, -p.vx * 0.2, 0.5, -p.vz * 0.2);
      if (tough && p.tint >= 0 && p.flung && v > 5) { p.x = clamp(p.x, r - this.room.w, this.room.w - r); p.z = clamp(p.z, r - this.room.d, this.room.d - r); return this.comeBack(p); }
      if (Math.abs(p.x) > this.room.w - r) p.vx *= -0.4;
      if (Math.abs(p.z) > this.room.d - r) p.vz *= -0.4;
      p.x = clamp(p.x, r - this.room.w, this.room.w - r);
      p.z = clamp(p.z, r - this.room.d, this.room.d - r);
    }
    if (p.flung && this.strikes(p, r)) return tough && p.tint >= 0 ? this.comeBack(p) : this.smash(p);
    let floor = this.ground(p.x, p.z);
    if (floor && !p.back && below < floor - 0.3) {
      // Against the side of the stage.
      if (!tough && v > BREAK_V) return this.smash(p, -p.vx * 0.2, 0.5, -p.vz * 0.2);
      p.x -= p.vx * this.dt * 1.5; p.z -= p.vz * this.dt * 1.5; p.vx *= -0.4; p.vz *= -0.4;
      floor = 0;
    }
    for (const c of this.boxes()) if (Math.abs(p.x - c.x) < c.hw && Math.abs(p.z - c.z) < c.hd) {
      if (p.back) continue;
      if (below >= c.h - 0.12) floor = c.h;
      else if (!tough && v > BREAK_V) return this.smash(p, -p.vx * 0.2, 0.5, -p.vz * 0.2);
      else { p.x -= p.vx * this.dt * 1.5; p.z -= p.vz * this.dt * 1.5; p.vx *= -0.4; p.vz *= -0.4; }
    }
    if (p.y > floor) return;
    p.y = floor;
    // It touched the floor: the juggle is over, unless this throw has just hit something and still has to bounce back.
    if (tough && p.tint >= 0 && p.flung && p.struck) return this.comeBack(p);
    p.back = p.flung = false;
    p.jug = 0;
    if (p.tint < 0) {
      // A bundle of wreckage falls apart where it lands.
      p.state = 'gone';
      this.events.push({ type: 'clump', x: p.x, z: p.z, power: 0 });
      return;
    }
    if (!tough && v > BREAK_V) return this.smash(p, p.vx * 0.5, 1.2, p.vz * 0.5);
    p.vy = p.vy < -1.5 ? -p.vy * 0.35 : 0;
    const rub = this.rub(p.x, p.z);
    p.vx *= rub;
    p.vz *= rub;
    p.spin *= 0.8;
    if (Math.hypot(p.vx, p.vz) < 0.15 && !p.vy) {
      p.state = 'still';
      p.thrown = false;
      p.turn = p.spin = 0;
      p.home = { x: p.x, y: p.y, z: p.z };
      this.enter(p);
    }
  }

  /** For measuring the worst moment: everything comes down at once. */
  collapse(): void {
    this.shelves.forEach((s, i) => { if (s.free) this.shove(s, i < 5 ? 3 : -3); else this.jolt(i, s.x, s.z, 9, 0, 3); });
    this.tables.forEach((_, i) => this.overturn(i, 3, 2));
    for (const p of this.pieces) if (p.home.y >= HIGH_Y) this.loosen(p, 0, 1, 2);
    for (const p of this.pieces.filter((q) => q.kind === 'crate' && q.y === 0)) this.smash(p, 3, 2, 1);
    this.drive(1, 0, 11);
    if (this.room.gong) this.wave = 0.01;
    this.ready = true;
    this.strike(1, 0.4, 1);
  }
}
export { KINDS };
