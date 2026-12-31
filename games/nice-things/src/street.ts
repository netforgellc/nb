// The street in front of the shops: a crescent of doors round a fountain. It plays by the same rules as a room, but there
// is nothing to finish and nothing to pay.
import type { Kind, Room } from './room';
import { STUFF, TOUGH } from './room';
import { BULL_R, Sim, turnTo, type Counted, type Input } from './sim';

/** The fronts stand on this circle round MID, from left to right. Widths as in tools/street.py. `door` is where on the front it is. */
export const RING = 17.5;
export const MID = { x: 0, z: 8.3 };
export type Door = 'tailor' | 'front' | 'tea' | 'store' | 'hall' | 'yard';
const FRONTS: [id: Door, model: string, wide: number, door: number][] = [['tailor', 'tailor', 5.2, 1.65], ['front', 'front', 7.4, 0], ['tea', 'tea', 6.2, 1.7], ['store', 'store', 7.2, 0], ['hall', 'hall', 8.2, 0], ['yard', 'gate', 5.8, 0]];
export interface House { id: Door; model: string; w: number; /** Its middle, and half of what it covers, as angles round MID. 0 is straight back. */ a: number; half: number; /** Where he stands to go in. */ spot: { x: number; z: number } }
/** A place in front of a house: along it to the right, and out into the street. */
export const before = (a: number, along: number, out: number): { x: number; z: number } => ({ x: MID.x + Math.sin(a) * (RING - out) + Math.cos(a) * along, z: MID.z - Math.cos(a) * (RING - out) + Math.sin(a) * along });
const STAND = 2.75;
export const HOUSES: House[] = (() => {
  const halves = FRONTS.map(([, , w]) => Math.atan(w / 2 / RING));
  let a = -halves.reduce((x, y) => x + y, 0);
  return FRONTS.map(([id, model, w, door], i) => { const half = halves[i]!, mid = a + half; a += half * 2; return { id, model, w, a: mid, half, spot: before(mid, door, STAND) }; });
})();
const house = (id: Door) => HOUSES.find((h) => h.id === id)!;

/** How close he gets to the fronts, where the street ends towards the camera, and the fountain. */
const NEAR = RING - 1.5;
const EDGE = 5.6;
export const FOUNTAIN = { x: 0, z: 0, r: 2.2 };
/** What never moves: model, place, which way it faces, and how wide it is. */
export const FIXED: { model: string; x: number; z: number; a: number; r: number; size?: number }[] = [
  ...HOUSES.slice(0, -1).map((h) => ({ model: 'lamp', ...before(h.a, h.w / 2, 2.05), a: h.a, r: 0.2 })),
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
  id: 'street', name: 'The street', w: 16, d: 10,
  start: { x: 0, z: 4, a: -Math.PI / 2 },
  tower: { x: 0, z: -90, r: 0.01, h: 1, base: 0 }, tiers: [],
  tables: [{ ...cafe, r: 0.75 }],
  shelves: [], counters: [], highs: [],
  floor: [
    thing('pot', 'tailor', -0.4, 2.3), thing('pot', 'front', -1.5, 2.2), thing('pot', 'front', 1.5, 2.2), thing('pot', 'tea', 0.4, 2.2), thing('milk', 'tea', 2.6, 2.4), thing('milk', 'front', 2.9, 2.3),
    thing('pot', 'hall', -1.7, 2.3), thing('pot', 'hall', 1.7, 2.3), thing('pot', 'yard', -2.2, 2.2), ['pot', -2.6, 2.4], ['pot', 2.6, -2.4],
  ],
  sturdy: [...([[-1.3, 0], [1.3, Math.PI]] as const).map(([dx, face]): [Kind, number, number, number] => ['chair', cafe.x + dx, cafe.z + 0.3, face]), thing('barrel', 'store', -1.7, 2.5), thing('barrel', 'store', 1.5, 2.2)],
  mix: [['cup', 0.5], ['teaset', 0.8], ['teapot', 1]], high: [],
  big: { edge: ['teaset', 'cup'], inner: ['teaset', 'caddy'], middle: ['cakestand'] }, small: { edge: ['cup', 'cup'], middle: ['teapot'] },
  window: { x: 0, y: 3, w: 1, h: 1 },
  street: true,
  combo: 0, feat: '', need: '',
};

/** Someone out for a walk, round the square and back. */
export interface Walker { x: number; z: number; a: number; /** Their way round: how far from MID, where on it, and which way. */ ring: number; at: number; way: number; pace: number; /** Height of a hop aside. */ y: number; vy: number; steps: number; /** Knows him, and is glad to see him. */ fan: boolean; waving: boolean }
const HOP = 1.75;
const GREET = 5;
const CLEAR = 0.9;
const QUICK = 1.65;

export class Street extends Sim {
  readonly people: Walker[] = [];
  /** The house whose door he stands at. */
  at: House | null = null;

  /** `fame` from 0 to 1: how many of the passersby have heard of him. */
  constructor(seed: number, at: Door, readonly fame = 0) {
    super(seed, STREET);
    const h = house(at);
    Object.assign(this.bull, h.spot, { a: h.a - Math.PI / 2 });
    this.at = h;
    for (const p of this.pieces) if (p.kind === 'pot') p.tint = 8;
    const n = 5;
    for (let k = 0; k < n; k++) {
      const ring = RING - 4.9 - (k % 3) * 1.1, spot = (k / (n - 1) - 0.5) * 1.5 + (this.rnd() - 0.5) * 0.2;
      this.people.push({ x: MID.x + Math.sin(spot) * ring, z: MID.z - Math.cos(spot) * ring, a: 0, ring, at: spot, way: k % 2 ? 1 : -1, pace: 0.8 + this.rnd() * 0.5, y: 0, vy: 0, steps: 0, fan: k < Math.ceil(fame * n), waving: false });
      // Nobody begins right in front of him.
      const p = this.people[k]!;
      if (Math.hypot(p.x - h.spot.x, p.z - h.spot.z) < 3.5) { p.at += p.at < h.a ? -0.3 : 0.3; p.x = MID.x + Math.sin(p.at) * ring; p.z = MID.z - Math.cos(p.at) * ring; }
    }
  }

  /** Nobody sends a bill for flowerpots. */
  protected override count(_what: Counted, _price: number): number { return 0; }
  /** Nobody is in the way of a stroll, so he is quicker on his feet here. */
  override step(input: Input, dt?: number): void { super.step({ ...input, x: input.x * QUICK, z: input.z * QUICK }, dt); }

  protected override meet(fast: boolean, v: number): void {
    const b = this.bull, hard = fast && v > 4;
    const stop = (n: { x: number; z: number; by: number }) => { if (hard) this.bump(n, v); this.moveOut(n); };
    for (const o of [FOUNTAIN, ...FIXED]) { const dx = b.x - o.x, dz = b.z - o.z, d = Math.hypot(dx, dz) || 1, by = BULL_R + o.r - d; if (by > 0) stop({ x: dx / d, z: dz / d, by }); }
    const dx = MID.x - b.x, dz = MID.z - b.z, d = Math.hypot(dx, dz) || 1, by = d - (NEAR - BULL_R);
    if (by > 0) stop({ x: dx / d, z: dz / d, by });
    if (b.z > EDGE) stop({ x: 0, z: -1, by: b.z - EDGE });
  }

  protected override more(): void {
    const b = this.bull, dt = this.dt;
    // The fronts are solid for whatever flies about, too.
    for (const p of this.pieces) {
      if (p.state !== 'loose') continue;
      const dx = p.x - MID.x, dz = p.z - MID.z, d = Math.hypot(dx, dz) || 1, by = d - (RING - 0.3 - STUFF[p.kind].r);
      if (by <= 0) continue;
      const nx = dx / d, nz = dz / d, into = p.vx * nx + p.vz * nz;
      p.x -= nx * by; p.z -= nz * by;
      if (into > 2 && !TOUGH.has(p.kind)) { this.smash(p, -nx * 2, 0.5, -nz * 2); continue; }
      if (into > 0) { p.vx -= nx * into * 1.4; p.vz -= nz * into * 1.4; }
    }
    for (const t of this.tables) { const dx = t.x - MID.x, dz = t.z - MID.z, d = Math.hypot(dx, dz) || 1, by = d - (RING - 1.2 - t.r); if (by > 0) { t.x -= (dx / d) * by; t.z -= (dz / d) * by; } }

    const far = (h: House) => Math.hypot(b.x - h.spot.x, b.z - h.spot.z);
    const near = HOUSES.reduce((p, q) => (far(q) < far(p) ? q : p));
    this.at = far(near) < (near === this.at ? 2.1 : 1.6) ? near : null;
    for (const p of this.people) this.stroller(p, dt);
  }

  private stroller(p: Walker, dt: number): void {
    const b = this.bull, dx = p.x - b.x, dz = p.z - b.z, d = Math.hypot(dx, dz) || 1, rush = Math.hypot(b.vx, b.vz) > 6;
    p.vy -= 12 * dt;
    p.y = Math.max(0, p.y + p.vy * dt);
    if (!p.y) p.vy = 0;
    p.waving = false;
    const close = HOP + (rush ? 0.9 : 0);
    if (d < close) {
      // Out of the way, sideways if he is coming straight on.
      if (!p.y) p.vy = 2.6;
      const v = (close - d) * 6 + 1.5, speed = Math.hypot(b.vx, b.vz), side = speed > 1 ? (b.vx * dz - b.vz * dx >= 0 ? 1 : -1) : 0;
      p.x += ((dx / d) * v - (side * b.vz) * 0.9) * dt;
      p.z += ((dz / d) * v + (side * b.vx) * 0.9) * dt;
      p.a = turnTo(p.a, Math.atan2(-dz, -dx), 9 * dt);
      this.keepIn(p);
      this.apart(p);
      return;
    }
    if (p.fan && d < GREET) { p.waving = true; p.a = turnTo(p.a, Math.atan2(-dz, -dx), 6 * dt); return; }
    if (Math.abs(p.at) > 0.95 && Math.sign(p.at) === p.way) p.way *= -1;
    p.at = Math.atan2(p.x - MID.x, MID.z - p.z) + (p.way * 1.2) / p.ring;
    const gx = MID.x + Math.sin(p.at) * p.ring - p.x, gz = MID.z - Math.cos(p.at) * p.ring - p.z, g = Math.hypot(gx, gz) || 1;
    p.a = turnTo(p.a, Math.atan2(gz, gx), 5 * dt);
    p.x += (gx / g) * p.pace * dt;
    p.z += (gz / g) * p.pace * dt;
    p.steps += p.pace * dt;
    this.keepIn(p);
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
  private keepIn(p: Walker): void {
    for (const o of [FOUNTAIN, ...FIXED]) { const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz) || 1, by = o.r + 0.35 - d; if (by > 0) { p.x += (dx / d) * by; p.z += (dz / d) * by; } }
    const dx = p.x - MID.x, dz = p.z - MID.z, d = Math.hypot(dx, dz) || 1, by = d - (NEAR - 0.3);
    if (by > 0) { p.x -= (dx / d) * by; p.z -= (dz / d) * by; }
    p.z = Math.min(p.z, EDGE);
  }
}

interface Ray { x: number; y: number; z: number; ux: number; uy: number; uz: number }
/** Where a tap sends him, looking along this ray: to the door of a front, or to a spot in the street. */
export function aim(r: Ray): { x: number; z: number } {
  const floor = r.uy < 0 ? (0.6 - r.y) / r.uy : Infinity, ox = r.x - MID.x, oz = r.z - MID.z, a = r.ux ** 2 + r.uz ** 2, k = ox * r.ux + oz * r.uz, c = ox ** 2 + oz ** 2 - RING ** 2, root = k * k - a * c;
  if (root > 0) {
    // The far side of the circle is where the fronts are.
    const t = (-k + Math.sqrt(root)) / a, x = ox + t * r.ux, z = oz + t * r.uz, y = r.y + t * r.uy, angle = Math.atan2(x, -z);
    const h = t > 0 && t < floor && y < 9.5 ? HOUSES.find((q) => Math.abs(q.a - angle) < q.half) : undefined;
    if (h) return h.spot;
  }
  if (!Number.isFinite(floor)) return { x: 0, z: -3 };
  const x = r.x + floor * r.ux, z = r.z + floor * r.uz, dx = x - MID.x, dz = z - MID.z, d = Math.hypot(dx, dz), most = NEAR - BULL_R - 0.05, s = Math.min(1, most / (d || 1));
  return { x: MID.x + dx * s, z: Math.min(EDGE, MID.z + dz * s) };
}
/** The next point on the way there: round the fountain if that is in between. */
export function route(from: { x: number; z: number }, to: { x: number; z: number }): { x: number; z: number } {
  const keep = FOUNTAIN.r + BULL_R + 0.12, dx = to.x - from.x, dz = to.z - from.z, long = Math.hypot(dx, dz), fx = FOUNTAIN.x - from.x, fz = FOUNTAIN.z - from.z, d = Math.hypot(fx, fz);
  if (long < 0.01) return to;
  const along = (fx * dx + fz * dz) / long, off = (fx * dz - fz * dx) / long;
  if (along <= 0 || along > long + keep || Math.abs(off) >= keep || d < 0.01) return to;
  // Along the tangent on the shorter side.
  const side = off >= 0 ? 1 : -1, bend = Math.asin(Math.min(1, keep / d)), at = Math.atan2(fz, fx) + side * bend, go = Math.max(1.2, Math.sqrt(Math.max(0, d * d - keep * keep)));
  return { x: from.x + Math.cos(at) * go, z: from.z + Math.sin(at) * go };
}
