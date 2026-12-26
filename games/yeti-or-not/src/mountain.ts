// The mountain: a pure function of its seed. Nothing here knows about drawing.
// x runs across the slope (right on the screen), y runs downhill, both in metres.

export type Kind = 'tree' | 'sapling' | 'rock';

export interface Obstacle {
  id: string;
  kind: Kind;
  x: number;
  y: number;
  /** How close you can get before you hit it. */
  r: number;
  /** Jump higher than this to clear it. */
  h: number;
  /** Drawing size and turn. */
  size: number;
  turn: number;
}

export interface Ramp {
  x: number;
  y: number;
}

export const CELL = 40;
export const RAMP = { half: 1.7, length: 3.4 };
/** Half the width of the lane that is always free of obstacles. */
export const CLEAR = 2.4;
const START = 28;

/** Small seeded random number generator (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function mix(...n: number[]): number {
  let h = 2166136261;
  for (const v of n) {
    h = Math.imul(h ^ (v | 0), 16777619);
    h ^= h >>> 13;
  }
  return h >>> 0;
}

/** Gentle bumps in the snow. Only for looks: jumps are measured from the surface. */
export function height(x: number, y: number): number {
  return 0.45 * Math.sin(x * 0.11 + 1.3) * Math.sin(y * 0.09) + 0.22 * Math.sin(x * 0.23 + y * 0.17);
}

export class Mountain {
  private cells = new Map<string, Obstacle[]>();
  private p1: number;
  private p2: number;

  constructor(readonly seed: number) {
    const r = rng(mix(seed, 77));
    this.p1 = r() * 6.28;
    this.p2 = r() * 6.28;
  }

  /** Middle of the ski run. The forest gets thicker away from it. */
  centre(y: number): number {
    return 9 * (Math.sin(y * 0.021 + this.p1) - Math.sin(this.p1));
  }

  /** The lane that is always clear, weaving inside the run. */
  route(y: number): number {
    return this.centre(y) + 5 * (Math.sin(y * 0.047 + this.p2) - Math.sin(this.p2));
  }

  /** At most one ramp in each 40 m of slope. Half of them sit on the clear lane. */
  ramp(row: number): Ramp | null {
    if (row < 1) return null;
    const r = rng(mix(this.seed, row, 5));
    if (r() > 0.75) return null;
    const y = (row + 0.2 + r() * 0.6) * CELL;
    return { x: r() < 0.5 ? this.route(y) : this.centre(y) + (r() - 0.5) * 26, y };
  }

  cell(cx: number, cy: number): Obstacle[] {
    const key = cx + ',' + cy;
    let list = this.cells.get(key);
    if (!list) {
      if (this.cells.size > 400) this.cells.clear();
      this.cells.set(key, (list = this.build(cx, cy, key)));
    }
    return list;
  }

  private build(cx: number, cy: number, key: string): Obstacle[] {
    const r = rng(mix(this.seed, cx, cy, 11));
    const ramps = [cy - 1, cy, cy + 1].map((n) => this.ramp(n)).filter((n) => n !== null);
    const out: Obstacle[] = [];
    for (let i = 0; i < 52; i++) {
      const x = (cx + r()) * CELL;
      const y = (cy + r()) * CELL;
      const chance = r();
      const pick = r();
      const size = 0.8 + r() * 0.4;
      const turn = r() * 6.28;
      if (y < START && Math.abs(x) < 14) continue;
      const off = Math.abs(x - this.centre(y));
      const run = 0.26 + 0.2 * Math.min(1, Math.max(0, y) / 3000);
      if (chance > run + (1 - run) * Math.min(1, Math.max(0, (off - 17) / 18))) continue;
      if (Math.abs(x - this.route(y)) < CLEAR + 0.9) continue;
      if (ramps.some((p) => Math.abs(x - p.x) < 3 && y > p.y - 10 && y < p.y + 26)) continue;
      if (out.some((o) => Math.hypot(o.x - x, o.y - y) < 3.2)) continue;
      const kind: Kind = pick < 0.62 || off > 24 ? 'tree' : pick < 0.8 ? 'sapling' : 'rock';
      const [rad, h] = { tree: [0.5, 3.4], sapling: [0.4, 1.0], rock: [0.8, 0.75] }[kind];
      out.push({ id: key + ':' + i, kind, x, y, r: rad * size, h: h * size, size, turn });
    }
    return out;
  }

  /** Calls `fn` for every obstacle in the cells that touch a square around a point. */
  around(x: number, y: number, reach: number, fn: (o: Obstacle) => void): void {
    for (let cx = Math.floor((x - reach) / CELL); cx <= Math.floor((x + reach) / CELL); cx++)
      for (let cy = Math.floor((y - reach) / CELL); cy <= Math.floor((y + reach) / CELL); cy++)
        for (const o of this.cell(cx, cy)) fn(o);
  }
}
