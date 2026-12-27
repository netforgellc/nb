// The grid every generated map is made on, and two helpers for shaping it.
import { clamp, type Spot } from './util';

export const HALF = 1200;
export const CELL = 2;
export const SIDE = (HALF * 2) / CELL + 1;
export const EDGE = 1090;

/** Slow-changing noise, worked out every 8 m and filled in between. */
export class Slow {
  private readonly n = (HALF * 2) / 8 + 2;
  private readonly v = new Float32Array(this.n * this.n);
  constructor(f: (x: number, z: number) => number) {
    for (let j = 0; j < this.n; j++) for (let i = 0; i < this.n; i++) this.v[j * this.n + i] = f(i * 8 - HALF, j * 8 - HALF);
  }
  at(x: number, z: number): number {
    const [u, w] = [clamp((x + HALF) / 8, 0, this.n - 1.001), clamp((z + HALF) / 8, 0, this.n - 1.001)];
    const [i, j] = [u | 0, w | 0];
    const [a, b, k] = [u - i, w - j, j * this.n + i];
    return (this.v[k] * (1 - a) + this.v[k + 1] * a) * (1 - b) + (this.v[k + this.n] * (1 - a) + this.v[k + this.n + 1] * a) * b;
  }
}

/** For every cell near a line: how far from it, and a value carried along it. */
export class Trace {
  readonly far = new Float32Array(SIDE * SIDE).fill(1e9);
  readonly val = new Float32Array(SIDE * SIDE);
  /** With `wide`, distances are from the edge of the line, `val` being half its width. */
  draw(points: (Spot & { v: number })[], reach: number, wide = false): void {
    const { far, val } = this;
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1], points[i]];
      const [dx, dz] = [b.x - a.x, b.z - a.z];
      const l = dx * dx + dz * dz || 1;
      const c = (v: number, up: number) => clamp(Math.round((v + HALF) / CELL) + up, 0, SIDE - 1);
      const r = Math.ceil(reach / CELL);
      for (let j = c(Math.min(a.z, b.z), -r); j <= c(Math.max(a.z, b.z), r); j++)
        for (let q = c(Math.min(a.x, b.x), -r); q <= c(Math.max(a.x, b.x), r); q++) {
          const [x, z] = [q * CELL - HALF - a.x, j * CELL - HALF - a.z];
          const t = clamp((x * dx + z * dz) / l);
          const v = a.v + (b.v - a.v) * t;
          const d = Math.hypot(x - dx * t, z - dz * t) - (wide ? v : 0);
          const k = j * SIDE + q;
          if (d < far[k] && d < reach) {
            far[k] = d;
            val[k] = v;
          }
        }
    }
  }
  /** The same as `draw` with `wide`, much faster over a long reach. The coast keeps the old one: its maps must not change by a hair. */
  sweep(points: (Spot & { v: number })[], reach: number): void {
    const { far, val } = this;
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1], points[i]];
      const [dx, dz, dv] = [b.x - a.x, b.z - a.z, b.v - a.v];
      const l = 1 / (dx * dx + dz * dz || 1);
      const r = reach + Math.max(a.v, b.v);
      const c = (v: number) => clamp(Math.round((v + HALF) / CELL), 0, SIDE - 1);
      const [i0, i1] = [c(Math.min(a.x, b.x) - r), c(Math.max(a.x, b.x) + r)];
      for (let j = c(Math.min(a.z, b.z) - r), j1 = c(Math.max(a.z, b.z) + r); j <= j1; j++) {
        const z = j * CELL - HALF - a.z;
        for (let q = i0, k = j * SIDE + i0; q <= i1; q++, k++) {
          const x = q * CELL - HALF - a.x;
          let t = (x * dx + z * dz) * l;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          const v = a.v + dv * t;
          const [ex, ez] = [x - dx * t, z - dz * t];
          const most = (far[k] < reach ? far[k] : reach) + v;
          const d = ex * ex + ez * ez;
          if (most <= 0 || d >= most * most) continue;
          far[k] = Math.sqrt(d) - v;
          val[k] = v;
        }
      }
    }
  }
  at(p: Spot): number {
    const c = (v: number) => clamp(Math.round((v + HALF) / CELL), 0, SIDE - 1);
    return this.far[c(p.z) * SIDE + c(p.x)];
  }
}
