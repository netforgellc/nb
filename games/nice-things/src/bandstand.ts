// The square round the corner: four more fronts and a bandstand he can take apart. It is built again whenever he comes back.
import type { Kind, Room } from './room';
import { BULL_R } from './sim';
import { before, row, STREET, Street, type Door, type Fixed, type House, type Quarter } from './street';

/** Widths, boards and ladders as in tools/corner.py. */
const houses: House[] = row([
  ['crescent', 'arch2', 5.4, 0, 3.1, 3.5], ['grocery', 'grocer', 8.4, 0, 2, 2.6],
  ['museum', 'museum', 9, 0, 2.1, 3.3, { x: 0, half: 2.75, out: 1.85 }], ['garden', 'garden', 7.8, 0, 1.7, 2.6, { x: 0, half: 2.35, out: 1.25 }], ['lab', 'lab', 7.4, -0.9, 1.9, 2.6, { x: -0.9, half: 2.2, out: 1.25 }],
]);
const at = (id: Door, along: number, out: number) => { const h = houses.find((q) => q.id === id)!; return { ...before(h.a, along, out), a: h.a }; };
const fixed: Fixed[] = [
  ...houses.slice(1).map((h) => ({ model: 'lamp', ...before(h.a - h.half, 0, 2.05), a: h.a, r: 0.2 })),
  // The feet of the ladders.
  { model: '', ...at('museum', 2.15, 2.35), r: 0.3 }, { model: '', ...at('garden', 1.75, 1.75), r: 0.3 }, { model: '', ...at('lab', 0.7, 1.75), r: 0.3 },
  ...[-3.6, 3.6].map((along) => ({ model: 'tree', ...at('grocery', along, 1.7), r: 0.45, size: 0.9 })),
];
const thing = (kind: Kind, id: Door, along: number, out: number): [Kind, number, number] => { const { x, z } = at(id, along, out); return [kind, x, z]; };
const SQUARE: Room = {
  ...STREET, id: 'square', name: 'The square', w: 16, tables: [],
  floor: [['pot', -2.9, -3.1], ['pot', 2.9, -3.1], ['pot', -4.4, 3.1], ['pot', 4.4, 3.1], thing('pot', 'grocery', -2.2, 2.2), thing('pot', 'grocery', 2.2, 2.2), thing('pot', 'garden', -2.7, 2.1), thing('pot', 'lab', 2.4, 2.1), thing('milk', 'grocery', 2.9, 2.5), thing('milk', 'crescent', 1.9, 2.3)],
  // What the band left behind, on the platform.
  sturdy: [['tuba', -0.75, -0.55, 0.4], ['stool', -0.15, -0.95], ['music', 0.6, -0.75, 0.3], ['music', 0.95, 0.25, 1], ['music', -1, 0.35, -0.7], thing('barrel', 'grocery', -3, 2.5) as [Kind, number, number],
    // Benches round it, for whoever likes music. They fly, too.
    ...[0.05, 0.85, Math.PI - 0.05, Math.PI - 0.85].map((t): [Kind, number, number, number] => ['bench', Math.cos(t) * 4.5, Math.sin(t) * 4.5, t + Math.PI / 2])],
};
export const PLAZA: Quarter = { id: 'square', houses, middle: { x: 0, z: 0, r: 2.25 }, wet: false, fixed, room: SQUARE };

/** The platform has eight sides. A side's middle is at this angle, and the steps are at side 2, towards the camera. */
export const SIDE = Math.PI / 4;
const STEPS = 2;
export const HIGH = 0.54;
/** From the middle: where the railings run, where the posts stand, and where the platform ends. */
export const RAIL = 1.8;
export const POST = 1.95;
const END = 2.1;
const HALF = POST * Math.sin(SIDE / 2);
/** With fewer posts than this the roof comes down. */
const HOLDS = 4;
/** Its lower edge, and its tip. */
const EAVE = 2.5, TIP = 3.84, WIDE = 2.32;

/** Which side a spot is on, how far out from the middle, square to that side, and how far along it. */
const side = (x: number, z: number): { k: number; n: number; t: number } => { const k = (Math.round(Math.atan2(z, x) / SIDE) + 8) % 8, c = Math.cos(k * SIDE), s = Math.sin(k * SIDE); return { k, n: x * c + z * s, t: z * c - x * s }; };
/** The way up. Only he may use all of it: where a railing is gone he hops up at the edge. */
const ramp = (n: number, from: number) => HIGH * Math.max(0, Math.min(1, (from - n) / (from - END)));

export class Corner extends Street {
  /** What still stands. There is no railing at the steps. */
  readonly rails = Array.from({ length: 8 }, (_, k) => k !== STEPS);
  readonly posts = Array.from({ length: 8 }, () => true);
  /** `drop` is how far the roof has come down. */
  readonly roof = { state: 'up' as 'up' | 'falling' | 'gone', drop: 0, v: 0 };

  constructor(seed: number, from: Door, fame = 0, keepers: Partial<Record<Door, boolean>> = {}) { super(seed, from, fame, keepers, PLAZA); }

  override ground(x: number, z: number): number {
    const { k, n, t } = side(x, z);
    return n < END ? HIGH : k === STEPS && Math.abs(t) < 0.65 ? ramp(n, 2.72) : 0;
  }
  protected override floor(x: number, z: number): number { return this.ground(x, z); }
  protected override climb(): void { const { k, n } = side(this.bull.x, this.bull.z); this.bull.y = ramp(n, k === STEPS ? 2.8 : END + BULL_R - 0.05); }

  /** On foot, railings and posts hold him. At a charge he goes through them. */
  protected override centre(hard: boolean): boolean {
    const b = this.bull;
    if (Math.hypot(b.x, b.z) > 3.2) return true;
    if (hard && this.snap(b.x, b.z, BULL_R - 0.05, b.y, b.vx, b.vz, true)) { b.vx *= 0.94; b.vz *= 0.94; }
    for (let k = 0; k < 8; k++) {
      if (!this.posts[k]) continue;
      const a = (k + 0.5) * SIDE, dx = b.x - Math.cos(a) * POST, dz = b.z - Math.sin(a) * POST, d = Math.hypot(dx, dz) || 1, by = 0.45 - d;
      if (by > 0) this.moveOut({ x: dx / d, z: dz / d, by });
    }
    const { k, n } = side(b.x, b.z);
    if (!this.rails[k]) return true;
    // Inside he stops at the railing, outside at the edge of the platform.
    const by = n < RAIL ? RAIL - BULL_R - n : END + BULL_R - n;
    if (n < RAIL ? by < 0 : by > 0) this.moveOut({ x: Math.cos(k * SIDE), z: Math.sin(k * SIDE), by: Math.max(-0.12, Math.min(0.12, by)) });
    return true;
  }

  /** Breaks what stands within r of this spot. He takes the nearest post along with a railing. */
  private snap(x: number, z: number, r: number, y: number, vx: number, vz: number, own = false): boolean {
    let hit = false;
    const post = (k: number) => {
      if (!this.posts[k]) return;
      const a = (k + 0.5) * SIDE;
      this.posts[k] = false;
      hit = true;
      this.events.push({ type: 'wood', x: Math.cos(a) * POST, y: 1.4, z: Math.sin(a) * POST, w: 0.3, d: 0.3, vx: vx * 0.5, vz: vz * 0.5 });
    };
    if (y < 1.6) for (let k = 0; k < 8; k++) {
      const c = Math.cos(k * SIDE), s = Math.sin(k * SIDE), n = x * c + z * s, t = z * c - x * s;
      if (!this.rails[k] || Math.abs(n - RAIL) > r + 0.08 || Math.abs(t) > HALF + r * 0.3) continue;
      this.rails[k] = false;
      hit = true;
      this.events.push({ type: 'wood', x: c * RAIL - s * t * 0.5, y: 1, z: s * RAIL + c * t * 0.5, w: 1.3, d: 0.4, vx: vx * 0.6, vz: vz * 0.6 });
      if (own) post(t > 0 ? k : (k + 7) % 8);
    }
    if (y < EAVE) for (let k = 0; k < 8; k++) { const a = (k + 0.5) * SIDE; if (Math.hypot(x - Math.cos(a) * POST, z - Math.sin(a) * POST) < r + 0.06) post(k); }
    if (this.roof.state === 'up' && this.posts.filter(Boolean).length < HOLDS) {
      this.roof.state = 'falling';
      // The last ones can't hold it alone.
      for (let k = 0; k < 8; k++) post(k);
      this.events.push({ type: 'creak', x: 0, z: 0, power: 1 });
    }
    return hit;
  }
  protected override swat(reached: (x: number, z: number, wide: number) => boolean, ux: number, uz: number, kick: boolean): void {
    super.swat(reached, ux, uz, kick);
    // His heels are harder than his horns.
    if (!kick) return;
    const { x, z, y } = this.bull;
    for (const far of [0.9, 1.4]) this.snap(x + ux * far, z + uz * far, 0.35, y, ux * 9, uz * 9);
  }
  /** Whatever flies into it takes a piece along. */
  protected override strikes(o: { x: number; y: number; z: number; vx: number; vz: number }, r: number): boolean {
    return super.strikes(o, r) || (Math.hypot(o.vx, o.vz) > 4 && this.snap(o.x, o.z, r * 0.6, o.y, o.vx, o.vz));
  }
  /** Whoever comes down on the roof slides off it. */
  protected override solidAt(x: number, y: number, z: number, r: number): { x: number; z: number } | null {
    const d = Math.hypot(x, z) || 0.01, low = EAVE - this.roof.drop;
    if (this.roof.state === 'up' && y > low && y < TIP) { const edge = ((TIP - y) / (TIP - EAVE)) * WIDE + r; if (d < edge && edge - d < 0.6) return { x: (x / d) * edge, z: (z / d) * edge }; }
    return super.solidAt(x, y, z, r);
  }

  protected override more(): void {
    super.more();
    for (const p of this.people) { if (!p.doll || p.sat) continue; const v = p.doll.speed(), m = p.doll.middle(); if (Math.hypot(v.x, v.z) > 4) this.snap(m.x, m.z, 0.25, m.y, v.x, v.z); }
    const { roof } = this;
    if (roof.state !== 'falling') return;
    roof.v += 9.8 * this.dt;
    roof.drop += roof.v * this.dt;
    if (roof.drop < EAVE - HIGH - 0.5) return;
    // Down it comes, and takes along whatever still stood.
    roof.state = 'gone';
    this.posts.fill(false);
    this.rails.fill(false);
    for (let k = 0; k < 8; k++) { const c = Math.cos(k * SIDE), s = Math.sin(k * SIDE); this.events.push({ type: 'wood', x: c * 1.4, y: 1.3, z: s * 1.4, w: 1.4, d: 1.4, vx: c * 3.5, vz: s * 3.5, quiet: true }); }
    this.events.push({ type: 'collapse', x: 0, z: 0, power: 1 });
    for (const p of this.near(0, 0, 2)) this.loosen(p, p.x * 2, 4 + this.rnd() * 2, p.z * 2, true);
    // Nobody misses that.
    for (const p of this.people) if (!p.doll && !p.keeper && Math.hypot(p.x, p.z) < 9) p.upset = p.fan ? 2.6 : 4;
  }
}
