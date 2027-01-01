// The street in front of the shops: a crescent of doors round a fountain. It plays by the same rules as a room, but there
// is nothing to finish and nothing to pay. The square round the corner is built on it, see bandstand.ts.
import { Doll, HAT, POINTS, pose, type Place, type Posture } from './doll';
import type { Kind, Room } from './room';
import { STUFF, TOUGH } from './room';
import { BULL_R, Sim, turnTo, type Counted, type Input } from './sim';

/** The fronts stand on this circle round MID, from left to right. Widths as in tools/street.py. `door` is where on the front it is. */
export const RING = 17.5;
export const MID = { x: 0, z: 8.3 };
export type Door = 'tailor' | 'front' | 'tea' | 'store' | 'hall' | 'yard' | 'square' | 'crescent' | 'grocery' | 'museum' | 'garden' | 'lab';
export interface House {
  id: Door; model: string; w: number;
  /** Its middle, and half of what it covers, as angles round MID. 0 is straight back. */
  a: number; half: number;
  /** Its door, along the front, how wide the way in is, and how high. */
  door: number; way: number; high: number;
  /** Where he stands to go in. */
  spot: { x: number; z: number };
  /** An archway: nothing to open and nobody inside, it leads to the other street. */
  arch: boolean;
  /** Boards round what isn't open yet: their middle and half their width along the front, and how far out they stand. */
  boards?: { x: number; half: number; out: number };
}
type Front = [id: Door, model: string, wide: number, door: number, way: number, high: number, boards?: House['boards']];
const FRONTS: Front[] = [['tailor', 'tailor', 5.2, 1.65, 1.4, 2.35], ['front', 'front', 7.4, 0, 1.6, 2.55], ['tea', 'tea', 6.2, 1.7, 1.5, 2.4], ['store', 'store', 7.2, 0, 3.3, 2.85], ['hall', 'hall', 8.2, 0, 1.9, 3.1], ['yard', 'gate', 5.8, 0, 3.36, 3.05]];
/** A place in front of a house: along it to the right, and out into the street. */
export const before = (a: number, along: number, out: number): { x: number; z: number } => ({ x: MID.x + Math.sin(a) * (RING - out) + Math.cos(a) * along, z: MID.z - Math.cos(a) * (RING - out) + Math.sin(a) * along });
const STAND = 2.75;
/** Puts fronts side by side round MID. Those in `beyond` follow on the right without moving the others. */
export function row(fronts: Front[], beyond: Front[] = []): House[] {
  const halves = [...fronts, ...beyond].map(([, , w]) => Math.atan(w / 2 / RING));
  let a = -halves.slice(0, fronts.length).reduce((x, y) => x + y, 0);
  return [...fronts, ...beyond].map(([id, model, w, door, way, high, boards], i) => { const half = halves[i]!, mid = a + half; a += half * 2; return { id, model, w, a: mid, half, door, way, high, boards, arch: id === 'square' || id === 'crescent', spot: before(mid, door, Math.max(STAND, (boards?.out ?? 0) + 1.35)) }; });
}
export const HOUSES: House[] = row(FRONTS, [['square', 'arch', 5.4, 0, 3.1, 3.5]]);
/** The other way round: how far along a front something is, and how far out in the street. */
export const facing = (h: House, p: { x: number; z: number }): { along: number; out: number } => { const dx = p.x - MID.x, dz = p.z - MID.z, s = Math.sin(h.a), c = Math.cos(h.a); return { along: c * dx + s * dz - h.door, out: RING - (s * dx - c * dz) }; };
/** Just inside. Whoever aims for it walks in. */
const within = (h: House) => before(h.a, h.door, -0.7);
/** From here on he counts as gone in, and how quickly a door opens. */
const THROUGH = 0.45;
const SWING = 3.4;
const house = (id: Door) => HOUSES.find((h) => h.id === id)!;

/** How close he gets to the fronts, where the street ends towards the camera, and the fountain. */
const NEAR = RING - 1.5;
const EDGE = 5.6;
export const FOUNTAIN = { x: 0, z: 0, r: 2.2 };
/** What never moves: model, place, which way it faces, and how wide it is. */
export interface Fixed { /** Empty: it is part of something else, and only in the way. */ model: string; x: number; z: number; a: number; r: number; size?: number }
export const FIXED: Fixed[] = [
  ...HOUSES.slice(0, 5).map((h) => ({ model: 'lamp', ...before(h.a, h.w / 2, 2.05), a: h.a, r: 0.2 })),
  { model: 'letterbox', ...before(house('tailor').a, -1.9, 1.9), a: house('tailor').a, r: 0.32 },
  { model: 'bench', ...before(house('store').a, 2.4, 1.5), a: house('store').a, r: 0.6 },
  { model: 'bench', x: 3.1, z: 1.9, a: -0.55 + Math.PI, r: 0.7 },
  { model: 'tree', ...before(house('front').a, -2.6, 1.9), a: 0, r: 0.45, size: 0.9 },
  { model: 'tree', ...before(house('store').a, -2.5, 1.9), a: 0.5, r: 0.45, size: 0.9 },
  { model: 'tree', ...before(house('hall').a, -3.3, 1.9), a: 1, r: 0.45, size: 0.9 },
];
const thing = (kind: Kind, id: Door, along: number, out: number): [Kind, number, number] => { const { x, z } = before(house(id).a, along, out); return [kind, x, z]; };
const cafe = before(house('tea').a, -1.7, 3.2);

export const STREET: Room = {
  id: 'street', name: 'The street', w: 19, d: 10,
  start: { x: 0, z: 4, a: -Math.PI / 2 },
  tower: { x: 0, z: -90, r: 0.01, h: 1, base: 0 }, tiers: [],
  tables: [{ ...cafe, r: 0.75 }],
  shelves: [], counters: [], highs: [],
  floor: [
    thing('pot', 'tailor', -0.4, 2.3), thing('pot', 'front', -1.9, 2.2), thing('pot', 'front', 1.9, 2.2), thing('pot', 'tea', 2.55, 2.2), thing('milk', 'tea', -0.2, 2.1), thing('milk', 'front', 2.9, 2.3),
    thing('pot', 'hall', -1.7, 2.3), thing('pot', 'hall', 1.7, 2.3), thing('pot', 'yard', -2.2, 2.2), ['pot', -2.6, 2.4], ['pot', 2.6, -2.4],
  ],
  sturdy: [...([[-1.3, 0], [1.3, Math.PI]] as const).map(([dx, face]): [Kind, number, number, number] => ['chair', cafe.x + dx, cafe.z + 0.3, face]), thing('barrel', 'store', -1.7, 2.5), thing('barrel', 'store', 1.5, 2.2)],
  mix: [['cup', 0.5], ['teaset', 0.8], ['teapot', 1]], high: [],
  big: { edge: ['teaset', 'cup'], inner: ['teaset', 'caddy'], middle: ['cakestand'] }, small: { edge: ['cup', 'cup'], middle: ['teapot'] },
  window: { x: 0, y: 3, w: 1, h: 1 },
  street: true,
  combo: 0, feat: '', need: '',
};

/** One of the two streets: its fronts, what is in the middle, and what never moves. */
export interface Quarter { id: 'crescent' | 'square'; houses: House[]; middle: { x: number; z: number; r: number }; /** Is there water in the middle? */ wet: boolean; fixed: Fixed[]; room: Room }
export const CRESCENT: Quarter = { id: 'crescent', houses: HOUSES, middle: FOUNTAIN, wet: true, fixed: FIXED, room: STREET };
/** How far out of the fronts the boards reach here. They taper off over `soft` metres to both sides, so that he slides round them. */
function boarded(q: Quarter, x: number, z: number, soft: number): number {
  let out = 0;
  for (const h of q.houses) if (h.boards) { const p = facing(h, { x, z }), by = Math.abs(p.along + h.door - h.boards.x) - h.boards.half; out = Math.max(out, h.boards.out * (by <= 0 ? 1 : soft ? Math.max(0, 1 - by / soft) : 0)); }
  return out;
}
/** As far from MID as he can get here, measured to his skin. */
const most = (q: Quarter, x: number, z: number) => RING - Math.max(1.5, boarded(q, x, z, 2) + 0.08);

/** Someone in the street: out for a walk, or the keeper of a shop. */
export interface Walker {
  look: string;
  x: number; y: number; z: number; a: number;
  /** Their way round: how far from MID, where on it, and which way. */
  ring: number; at: number; way: number; pace: number; steps: number;
  /** Knows him, and is glad to see him. */
  fan: boolean;
  how: Posture;
  /** The body as drawn, see doll.ts. */
  points: Float32Array;
  /** Sent flying: first the tumble, then they sit up, dazed, and then they stand. */
  doll: Doll | null;
  sat: number; from: Float32Array | null; to: { x: number; z: number } | null;
  /** Seconds until they can be hit again, how often before they landed, and how long they stay upset. */
  rest: number; jug: number; upset: number;
  wet: boolean;
  keeper: Keeper | null;
}
interface Keeper { id: Door; home: { x: number; z: number }; door: { x: number; z: number }; /** Knows what happens when he comes in. */ wary: boolean; /** 0 out on the pavement, 1 gone inside. */ inside: number; fright: number }
const HOP = 1.15;
const GREET = 5;
const QUICK = 1.65;
const CLEAR = 0.9;
/** Dizzy on the ground, sitting up, sitting there, getting up. */
const LIE = 0.45, RISE = 0.4, SIT = 1.3, UP = 0.6;
const PASSERS = ['gent', 'lady', 'lad', 'nana', 'gent', 'lady'];

export class Street extends Sim {
  readonly people: Walker[] = [];
  /** The house whose door he stands at. */
  at: House | null = null;
  /** For the outfits: people sent flying, charged into, landed in the fountain, and the most hits before anybody landed. */
  /** Doors he may go through, how far each door is open, and the one he has gone in at. */
  unlocked: ReadonlySet<Door> = new Set();
  readonly ajar: Partial<Record<Door, number>> = {};
  entered: House | null = null;
  readonly tally = { flown: 0, rammed: 0, wet: 0, air: 0 };

  /** `fame` from 0 to 1: how many of the passersby have heard of him. `keepers`: shops with somebody at the door, and whether they fear him. */
  constructor(seed: number, at: Door, readonly fame = 0, keepers: Partial<Record<Door, boolean>> = {}, readonly town: Quarter = CRESCENT) {
    super(seed, town.room);
    const h = town.houses.find((q) => q.id === at)!;
    for (const q of town.houses) this.ajar[q.id] = 0;
    // Out of an archway he comes walking, and looks where he is going.
    Object.assign(this.bull, h.spot, { a: h.a + (h.arch ? Math.PI / 2 : -Math.PI / 2) });
    this.at = h;
    for (const p of this.pieces) if (p.kind === 'pot') p.tint = 8;
    const n = PASSERS.length;
    for (let k = 0; k < n; k++) {
      const ring = RING - 4.9 - (k % 3) * 1.1, spot = (k / (n - 1) - 0.5) * 1.5 + (this.rnd() - 0.5) * 0.2;
      this.people.push(someone(PASSERS[k]!, MID.x + Math.sin(spot) * ring, MID.z - Math.cos(spot) * ring, { ring, at: spot, way: k % 2 ? 1 : -1, pace: 0.8 + this.rnd() * 0.5, steps: this.rnd() * 9, fan: k < Math.ceil(fame * n) }));
      // Nobody begins right in front of him.
      const p = this.people[k]!;
      if (Math.hypot(p.x - h.spot.x, p.z - h.spot.z) < 3.5) { p.at += p.at < h.a ? -0.3 : 0.3; p.x = MID.x + Math.sin(p.at) * ring; p.z = MID.z - Math.cos(p.at) * ring; }
    }
    for (const g of town.houses) {
      const wary = keepers[g.id];
      if (wary === undefined) continue;
      const home = before(g.a, g.door + (g.id === 'hall' || g.id === 'front' || g.id === 'grocery' ? 1.15 : -1.15), 1.95), k: Keeper = { id: g.id, home, door: before(g.a, g.door, 0.2), wary, inside: 0, fright: 0 };
      const p = someone(`keep_${g.id}`, home.x, home.z, { a: g.a + Math.PI / 2, keeper: k });
      // Whoever has him at the door already is inside.
      if (wary && g === h) { k.inside = 1; p.x = k.door.x; p.z = k.door.z; }
      this.people.push(p);
    }
    for (const p of this.people) this.stroller(p, 0);
  }

  /** Nobody sends a bill for flowerpots. */
  protected override count(_what: Counted, _price: number): number { return 0; }
  /** Nobody is in the way of a stroll, so he is quicker on his feet here. */
  override step(input: Input, dt?: number): void {
    let { x, z } = input;
    const h = this.at, long = Math.hypot(x, z);
    // With keys nobody can aim for a door that stands at an angle. Whoever pushes towards it is led in, instead of along to the next one.
    if (!input.aim && long > 0.3 && h && this.unlocked.has(h.id) && (x * Math.sin(h.a) - z * Math.cos(h.a)) / long > 0.5) {
      const to = route(this.bull, within(h), this.town), dx = to.x - this.bull.x, dz = to.z - this.bull.z, d = Math.hypot(dx, dz) || 1;
      [x, z] = [(dx / d) * long, (dz / d) * long];
    }
    super.step({ ...input, x: x * QUICK, z: z * QUICK }, dt);
  }

  protected override meet(fast: boolean, v: number): void {
    const b = this.bull, hard = fast && v > 4;
    const round = (o: { x: number; z: number; r: number }) => { const dx = b.x - o.x, dz = b.z - o.z, d = Math.hypot(dx, dz) || 1, by = BULL_R + o.r - d; if (by > 0) stop({ x: dx / d, z: dz / d, by }); };
    const stop = (n: { x: number; z: number; by: number }) => { if (hard) this.bump(n, v); this.moveOut(n); };
    for (const o of this.town.fixed) round(o);
    if (!this.centre(hard)) round(this.town.middle);
    const dx = MID.x - b.x, dz = MID.z - b.z, d = Math.hypot(dx, dz) || 1, by = d - (most(this.town, b.x, b.z) - BULL_R);
    if (by > 0 && !this.doorway(hard)) stop({ x: dx / d, z: dz / d, by });
    if (b.z > EDGE) stop({ x: 0, z: -1, by: b.z - EDGE });
    // At a charge he goes straight through people.
    if (!hard) return;
    for (const p of this.people) if (this.reach(p, 0.45) && Math.abs(this.height(p) - 0.9) < 1.3) { this.send(p, b.vx * 0.95, 4.6 + v * 0.22, b.vz * 0.95); this.tally.rammed++; this.events.push({ type: 'bump', x: p.x, z: p.z, power: v }); }
  }

  /** What stands in the middle may have its own rules. True: they have been played. */
  protected centre(_hard: boolean): boolean { return false; }

  // ---------- doors ----------
  /** Is he on his way through a door? Then only the frame holds him. */
  private doorway(hard: boolean): boolean {
    const b = this.bull;
    for (const h of this.town.houses) {
      if (!this.unlocked.has(h.id) || (!h.arch && (this.ajar[h.id] ?? 0) < 0.55 && !hard)) continue;
      const { along, out } = facing(h, b);
      // Wide in front and narrow at the frame, so that he slips in without having to aim.
      const free = h.way / 2 - 0.42 + Math.max(0, Math.min(1, (out - 0.6) / 1.4)) * 0.75;
      if (Math.abs(along) > free + 0.12 || out < -1.2) continue;
      const by = Math.abs(along) - free, side = -Math.sign(along);
      if (by > 0) this.moveOut({ x: Math.cos(h.a) * side, z: Math.sin(h.a) * side, by });
      if (out < THROUGH) this.entered ??= h;
      return true;
    }
    return false;
  }
  /** Doors open for him, and for a keeper who runs in. */
  private swing(): void {
    for (const h of this.town.houses) {
      if (h.arch) { this.ajar[h.id] = this.unlocked.has(h.id) ? 1 : 0; continue; }
      const near = this.unlocked.has(h.id) && Math.hypot(this.bull.x - h.spot.x, this.bull.z - h.spot.z) < 3.1, flees = this.people.some((p) => p.keeper?.id === h.id && p.how === 'panic' && !p.doll && p.keeper.inside < 0.9);
      this.ajar[h.id] = Math.max(0, Math.min(1, (this.ajar[h.id] ?? 0) + (near || flees ? SWING : -SWING * 0.6) * this.dt));
    }
  }
  /** Up the steps of the auction hall. */
  override ground(x: number, z: number): number {
    // Asked while the street is still being set up, too.
    if (this.room !== STREET) return 0;
    const h = house('hall'), { along, out } = facing(h, { x, z });
    return Math.abs(along) < 1.2 && out < 1.7 && out > -3 ? Math.min(1, (1.7 - out) / 1.1) * 0.48 : 0;
  }

  // ---------- sending people flying ----------
  private reach(p: Walker, r: number): boolean { return p.rest <= 0 && !(p.keeper && p.keeper.inside > 0.6) && Math.hypot(p.x - this.bull.x, p.z - this.bull.z) < BULL_R + r; }
  private height(p: Walker): number { return p.doll ? p.doll.middle().y : 0.9; }
  protected override swat(reached: (x: number, z: number, wide: number) => boolean, ux: number, uz: number, kick: boolean): void {
    for (const p of this.people) {
      if (p.rest > 0 || (p.keeper && p.keeper.inside > 0.6) || this.height(p) > 3 || !reached(p.x, p.z, 0.35)) continue;
      const w = () => (this.rnd() - 0.5) * 2;
      if (kick) this.send(p, ux * 12 + w(), 5.6 + this.rnd(), uz * 12 + w()); else this.send(p, ux * 4 + w(), 10 + this.rnd(), uz * 4 + w());
      // Caught again before they landed.
      if (p.jug > 1) this.events.push({ type: 'juggle', x: p.x, z: p.z, power: p.jug });
    }
  }
  /** Whatever he threw knocks people over, too. */
  protected override strikes(o: { x: number; y: number; z: number; vx: number; vz: number }, r: number): boolean {
    const v = Math.hypot(o.vx, o.vz);
    if (v < 3 || o.y > 2) return false;
    const p = this.people.find((q) => q.rest <= 0 && !q.doll && !(q.keeper && q.keeper.inside > 0.6) && Math.hypot(q.x - o.x, q.z - o.z) < 0.3 + r);
    if (!p) return false;
    this.send(p, o.vx * 0.6, 4, o.vz * 0.6);
    return true;
  }
  send(p: Walker, vx: number, vy: number, vz: number): void {
    const up = !!p.doll && this.height(p) > 1;
    p.jug = up ? p.jug + 1 : 1;
    this.tally.flown++;
    this.tally.air = Math.max(this.tally.air, p.jug);
    if (!p.doll) { p.doll = new Doll(p.points); p.sat = 0; p.from = p.to = null; }
    else if (p.sat) { p.doll = new Doll(p.points); p.sat = 0; p.from = p.to = null; }
    p.doll.launch(vx, vy, vz, 3 + this.rnd() * 5, () => this.rnd());
    p.rest = 0.3;
    p.wet = false;
    if (p.keeper) p.keeper.wary = true;
  }
  private readonly place: Place = {
    floor: (x, z) => this.floor(x, z),
    solid: (x, y, z, r) => this.solidAt(x, y, z, r),
  };
  /** What somebody who was sent flying comes down on, and what they bounce off. */
  protected floor(x: number, z: number): number { const d = Math.hypot(x - FOUNTAIN.x, z - FOUNTAIN.z); return d < 0.45 ? 1.4 : d < 1.9 ? 0.3 : d < FOUNTAIN.r ? 0.56 : 0; }
  protected solidAt(x: number, y: number, z: number, r: number): { x: number; z: number } | null {
    for (const o of this.town.fixed) { const dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz) || 0.01, wide = (o.model === 'lamp' ? 0.1 : o.r) + r; if (d < wide && y < (o.model === 'bench' ? 0.9 : 3)) return { x: o.x + (dx / d) * wide, z: o.z + (dz / d) * wide }; }
    const dx = x - MID.x, dz = z - MID.z, d = Math.hypot(dx, dz) || 1, far = RING - Math.max(0.75, boarded(this.town, x, z, 0)) - r;
    if (d > far) return { x: MID.x + (dx / d) * far, z: MID.z + (dz / d) * far };
    return z > EDGE + 3 ? { x, z: EDGE + 3 } : null;
  }
  /** In the air, on the ground, and back on their feet. */
  private tumble(p: Walker, dt: number): void {
    const d = p.doll!, b = this.bull;
    if (!p.sat) {
      d.step(dt, this.place);
      const at = d.middle(), v = d.speed(), fast = Math.hypot(v.x, v.z);
      Object.assign(p, { x: at.x, y: 0, z: at.z });
      const basin = this.town.wet && Math.hypot(at.x - FOUNTAIN.x, at.z - FOUNTAIN.z) < 1.9, wet = basin && (at.y < 0.75 || (d.thud > 4 && at.y < 1.3));
      // Water has its own sound.
      if (d.thud > 4) { if (!basin) this.events.push({ type: 'land', x: at.x, z: at.z, power: Math.min(1, d.thud / 14) }); p.jug = 0; }
      d.thud = 0;
      if (!p.wet && wet) { p.wet = true; this.tally.wet++; this.events.push({ type: 'splash', x: at.x, z: at.z, power: 1 }); }
      // They take things along, and each other.
      if (fast > 3.5 && at.y < 1.6) {
        for (const o of this.near(at.x, at.z, 0.55)) if (o.state === 'still' && Math.abs(o.y + 0.2 - at.y) < 0.8) { if (TOUGH.has(o.kind)) this.loosen(o, v.x * 0.6, 2.5, v.z * 0.6, true); else this.smash(o, v.x * 0.5, 2, v.z * 0.5); }
        this.tables.forEach((t, i) => { if (!t.down && !t.air && Math.hypot(t.x - at.x, t.z - at.z) < t.r + 0.2) this.overturn(i, v.x * 0.5, v.z * 0.5, 3); });
        for (const q of this.people) if (q !== p && !q.doll && q.rest <= 0 && !(q.keeper && q.keeper.inside > 0.6) && Math.hypot(q.x - at.x, q.z - at.z) < 0.7) { this.send(q, v.x * 0.7, 3.6, v.z * 0.7); this.events.push({ type: 'bump', x: q.x, z: q.z, power: fast }); }
      }
      // He nudges them along rather than walk through them.
      const dx = at.x - b.x, dz = at.z - b.z, far = Math.hypot(dx, dz) || 0.01;
      if (at.y < 1.2 && far < 0.95 && !b.leap && p.rest <= 0) d.shift((dx / far) * (0.95 - far) * 0.3, (dz / far) * (0.95 - far) * 0.3);
      if (d.still < LIE && d.time < 7) return;
      p.sat = 0.001;
      p.from = p.points.slice();
      // Up onto their feet facing the way their chest points, clear of anything solid.
      const [hl, hr] = [p.points.subarray(6, 9), p.points.subarray(9, 12)];
      p.a = Math.atan2(-(hr[0]! - hl[0]!), hr[2]! - hl[2]!);
      const to = { x: at.x, z: at.z };
      this.keepIn(to);
      p.to = to;
      p.y = this.place.floor(at.x, at.z);
      return;
    }
    p.sat += dt;
    const ease = (k: number) => { const q = Math.max(0, Math.min(1, k)); return q * q * (3 - 2 * q); }, to = p.to!;
    if (p.sat < RISE + SIT) {
      pose(p.points, 'sit', p.x, p.y, p.z, p.a, this.time);
      const k = ease(p.sat / RISE), hat = HAT * 3;
      for (let i = 0; i < POINTS * 3; i++) if (i >= hat || k < 1) p.points[i] = i >= hat ? p.from![i]! : p.from![i]! + (p.points[i]! - p.from![i]!) * k;
      if (p.sat + dt >= RISE + SIT) p.from = p.points.slice();
      return;
    }
    const k = ease((p.sat - RISE - SIT) / UP), hop = Math.sin(k * Math.PI) * (p.y ? 0.7 : 0);
    pose(p.points, 'stand', to.x, hop, to.z, p.a, 0);
    for (let i = 0; i < POINTS * 3; i++) p.points[i] = p.from![i]! + (p.points[i]! - p.from![i]!) * k + (i % 3 === 1 && k < 1 ? hop * (1 - k) : 0);
    if (k < 1) return;
    Object.assign(p, { x: to.x, y: 0, z: to.z, doll: null, from: null, to: null, sat: 0, jug: 0, upset: p.fan ? 2.6 : 4, at: Math.atan2(to.x - MID.x, MID.z - to.z) });
    // Fans can't believe their luck. The others would rather be elsewhere.
    if (!p.fan) p.way = Math.sign(p.at - Math.atan2(b.x - MID.x, MID.z - b.z)) || 1;
  }

  protected override more(): void {
    const b = this.bull, dt = this.dt;
    // The fronts are solid for whatever flies about, too.
    for (const p of this.pieces) {
      if (p.state !== 'loose') continue;
      const dx = p.x - MID.x, dz = p.z - MID.z, d = Math.hypot(dx, dz) || 1, by = d - (RING - Math.max(0.3, boarded(this.town, p.x, p.z, 0)) - STUFF[p.kind].r);
      if (by <= 0) continue;
      const nx = dx / d, nz = dz / d, into = p.vx * nx + p.vz * nz;
      p.x -= nx * by; p.z -= nz * by;
      if (into > 2 && !TOUGH.has(p.kind)) { this.smash(p, -nx * 2, 0.5, -nz * 2); continue; }
      if (into > 0) { p.vx -= nx * into * 1.4; p.vz -= nz * into * 1.4; }
    }
    for (const t of this.tables) { const dx = t.x - MID.x, dz = t.z - MID.z, d = Math.hypot(dx, dz) || 1, by = d - (RING - Math.max(1.2, boarded(this.town, t.x, t.z, 0)) - t.r); if (by > 0) { t.x -= (dx / d) * by; t.z -= (dz / d) * by; } }

    const far = (h: House) => Math.hypot(b.x - h.spot.x, b.z - h.spot.z);
    const near = this.town.houses.reduce((p, q) => (far(q) < far(p) ? q : p));
    this.at = far(near) < (near === this.at ? 2.1 : 1.6) ? near : null;
    for (const p of this.people) this.stroller(p, dt);
    this.swing();
  }

  private stroller(p: Walker, dt: number): void {
    p.rest -= dt;
    p.upset -= dt;
    if (p.doll) return this.tumble(p, dt);
    p.how = p.keeper ? this.keep(p, p.keeper, dt) : this.wander(p, dt);
    pose(p.points, p.how, p.x, 0, p.z, p.a, p.how === 'walk' ? p.steps : this.time + p.pace * 9);
  }
  private wander(p: Walker, dt: number): Posture {
    const b = this.bull, dx = p.x - b.x, dz = p.z - b.z, d = Math.hypot(dx, dz) || 1, face = (v: number) => (p.a = turnTo(p.a, Math.atan2(-dz, -dx), v * dt)), speed = Math.hypot(b.vx, b.vz);
    if (p.fan && p.upset > 0) { face(8); this.apart(p); return 'cheer'; }
    // Lowering his head, or on his way already.
    if (d < 7 && (b.mode === 'wind' || (speed > 6 && b.vx * dx + b.vz * dz > 0)) && !p.fan) { face(10); this.apart(p); return 'gasp'; }
    if (d < HOP && dt) {
      // Out of the way, sideways if he is coming straight on.
      const v = (HOP - d) * 6 + 1, side = speed > 1 ? (b.vx * dz - b.vz * dx >= 0 ? 1 : -1) : 0, mx = (dx / d) * v - side * b.vz * 0.9, mz = (dz / d) * v + side * b.vx * 0.9;
      p.x += mx * dt;
      p.z += mz * dt;
      p.steps += Math.hypot(mx, mz) * dt;
      face(9);
      this.keepIn(p);
      this.apart(p);
      return 'walk';
    }
    if (p.fan && d < GREET) { face(6); return 'wave'; }
    if (Math.abs(p.at) > 0.95 && Math.sign(p.at) === p.way) p.way *= -1;
    const away = p.upset > 0, pace = away ? 2.7 : p.pace;
    this.toward(p, (() => { const at = Math.atan2(p.x - MID.x, MID.z - p.z) + (p.way * 1.2) / p.ring; p.at = at; return { x: MID.x + Math.sin(at) * p.ring, z: MID.z - Math.cos(at) * p.ring }; })(), pace, dt);
    this.keepIn(p);
    return away ? 'panic' : 'walk';
  }
  /** At the door of a shop: calm until the first visit, and in a great hurry after that. */
  private keep(p: Walker, k: Keeper, dt: number): Posture {
    const b = this.bull, d = Math.hypot(k.home.x - b.x, k.home.z - b.z), away = Math.hypot(p.x - k.home.x, p.z - k.home.z);
    if (k.wary && (d < 5.2 || p.upset > 0)) {
      k.fright += dt;
      p.a = turnTo(p.a, Math.atan2(b.z - p.z, b.x - p.x), 9 * dt);
      // A moment of horror, then in and the sign round.
      if (d > 3.4 && k.fright < 1.1 && away < 0.3) return 'panic';
      const gone = this.toward(p, k.door, 3.6, dt) < 1;
      if (gone && !k.inside) this.events.push({ type: 'shut', x: p.x, z: p.z, power: 1 });
      if (gone) k.inside = Math.min(1, k.inside + dt * 5);
      return 'panic';
    }
    if (k.wary && k.inside && d < 6.5) return 'stand';
    k.fright = 0;
    k.inside = Math.max(0, k.inside - dt * 3);
    if (away > 0.12) { this.toward(p, k.home, 1.5, dt); return 'walk'; }
    p.a = turnTo(p.a, d < 7 ? Math.atan2(b.z - p.z, b.x - p.x) : this.town.houses.find((h) => h.id === k.id)!.a + Math.PI / 2, 4 * dt);
    this.apart(p);
    if (d < 4 && b.mode === 'wind') return 'gasp';
    return d < 4 && !k.wary && this.fame === 0 ? 'wave' : 'stand';
  }
  /** Walks on. Returns how far it still is. */
  private toward(p: Walker, to: { x: number; z: number }, pace: number, dt: number): number {
    const dx = to.x - p.x, dz = to.z - p.z, d = Math.hypot(dx, dz), by = Math.min(d, pace * dt);
    if (d < 0.01) return 0;
    p.a = turnTo(p.a, Math.atan2(dz, dx), 7 * dt);
    p.x += (dx / d) * by;
    p.z += (dz / d) * by;
    p.steps += by;
    return d - by;
  }
  /** Nobody is ever walked over: whoever has nowhere to go stops him. */
  private apart(p: Walker): void {
    const b = this.bull, dist = () => Math.hypot(p.x - b.x, p.z - b.z) || 0.01;
    let d = dist();
    if (d >= CLEAR) return;
    const ux = (p.x - b.x) / d, uz = (p.z - b.z) / d;
    p.x = b.x + ux * CLEAR;
    p.z = b.z + uz * CLEAR;
    this.keepIn(p);
    d = dist();
    if (d < CLEAR) this.moveOut({ x: (b.x - p.x) / d, z: (b.z - p.z) / d, by: CLEAR - d });
  }
  private keepIn(p: { x: number; z: number }): void {
    for (const o of [this.town.middle, ...this.town.fixed]) { const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz) || 1, by = o.r + 0.35 - d; if (by > 0) { p.x += (dx / d) * by; p.z += (dz / d) * by; } }
    const dx = p.x - MID.x, dz = p.z - MID.z, d = Math.hypot(dx, dz) || 1, by = d - (most(this.town, p.x, p.z) - 0.3);
    if (by > 0) { p.x -= (dx / d) * by; p.z -= (dz / d) * by; }
    // Whoever landed out here walks back by themselves.
    p.z = Math.min(p.z, EDGE + 3);
  }
}
const someone = (look: string, x: number, z: number, more: Partial<Walker>): Walker => ({ look, x, y: 0, z, a: 0, ring: 0, at: 0, way: 1, pace: 1, steps: 0, fan: false, how: 'stand', points: new Float32Array(POINTS * 3), doll: null, sat: 0, from: null, to: null, rest: 0, jug: 0, upset: 0, wet: false, keeper: null, ...more });

interface Ray { x: number; y: number; z: number; ux: number; uy: number; uz: number }
/** Where a tap sends him, looking along this ray: through a door, to the front of a house, or to a spot in the street. */
export function aim(r: Ray, unlocked: ReadonlySet<Door> = new Set(), town: Quarter = CRESCENT): { x: number; z: number } {
  const floor = r.uy < 0 ? (0.6 - r.y) / r.uy : Infinity, ox = r.x - MID.x, oz = r.z - MID.z, a = r.ux ** 2 + r.uz ** 2, k = ox * r.ux + oz * r.uz, c = ox ** 2 + oz ** 2 - RING ** 2, root = k * k - a * c;
  if (root > 0) {
    // The far side of the circle is where the fronts are.
    const t = (-k + Math.sqrt(root)) / a, x = ox + t * r.ux, z = oz + t * r.uz, y = r.y + t * r.uy, angle = Math.atan2(x, -z);
    const h = t > 0 && t < floor && y < 9.5 ? town.houses.find((q) => Math.abs(q.a - angle) < q.half) : undefined;
    if (h) return unlocked.has(h.id) && y < h.high + 0.15 && y > -0.2 && Math.abs(facing(h, { x: x + MID.x, z: z + MID.z }).along) < h.way / 2 + 0.1 ? within(h) : h.spot;
  }
  if (!Number.isFinite(floor)) return { x: 0, z: -3 };
  const x = r.x + floor * r.ux, z = r.z + floor * r.uz, dx = x - MID.x, dz = z - MID.z, d = Math.hypot(dx, dz), s = Math.min(1, (most(town, x, z) - BULL_R - 0.05) / (d || 1));
  return { x: MID.x + dx * s, z: Math.min(EDGE, MID.z + dz * s) };
}
/** The next point on the way there: round what is in the middle if that is in between. */
export function route(from: { x: number; z: number }, to: { x: number; z: number }, town: Quarter = CRESCENT): { x: number; z: number } {
  // Into a house: first in front of its door, then straight in.
  if (Math.hypot(to.x - MID.x, to.z - MID.z) > NEAR) {
    const h = town.houses.find((q) => { const p = facing(q, to); return p.out < 0 && Math.abs(p.along) < 0.3; }), p = h && facing(h, from);
    if (h && p && !(Math.abs(p.along) < 0.75 && p.out < STAND + 1.4)) to = h.spot;
  }
  const { middle } = town;
  if (!town.wet) {
    // The bandstand has steps, and they are the way up and down.
    const on = (p: { x: number; z: number }) => Math.hypot(p.x - middle.x, p.z - middle.z) < middle.r, steps = { x: middle.x, z: middle.z + middle.r + 0.9 }, at = Math.abs(from.x - steps.x) < 0.3 && from.z > middle.z;
    if (on(to) && (on(from) || (at && from.z < steps.z + 1))) return to;
    if (on(from) || (at && from.z < steps.z - 0.15 && !on(to))) return at ? { x: steps.x, z: steps.z + 0.3 } : { x: middle.x, z: middle.z + 0.3 };
    if (on(to)) to = steps;
  }
  const keep = middle.r + BULL_R + 0.12, dx = to.x - from.x, dz = to.z - from.z, long = Math.hypot(dx, dz), fx = middle.x - from.x, fz = middle.z - from.z, d = Math.hypot(fx, fz);
  if (long < 0.01) return to;
  const along = (fx * dx + fz * dz) / long, off = (fx * dz - fz * dx) / long;
  if (along <= 0 || along > long + keep || Math.abs(off) >= keep || d < 0.01) return to;
  // Along the tangent on the shorter side.
  const side = off >= 0 ? 1 : -1, bend = Math.asin(Math.min(1, keep / d)), at = Math.atan2(fz, fx) + side * bend, go = Math.max(1.2, Math.sqrt(Math.max(0, d * d - keep * keep)));
  return { x: from.x + Math.cos(at) * go, z: from.z + Math.sin(at) * go };
}
