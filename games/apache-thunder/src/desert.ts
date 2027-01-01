// What makes the coast a desert: fields of crescent dunes, and wadis with steep sides and a flat floor.
import { CELL, HALF, SIDE, Trace } from './terrain';
import { Line } from './land';
import { clamp, flat, mix, noise, smooth, type Spot } from './util';

/** How deep a wadi is down on the plain, and up in the high country, where it hides you. */
const SHALLOW = 6;
const DEEP = 14;

/** A sand sea: where it is, and how far it reaches. */
export interface Erg extends Spot {
  r: number;
}
interface Dune extends Spot {
  tall: number;
}
const cell = (v: number) => clamp(Math.round((v + HALF) / CELL), 0, SIDE - 1);

/** Cuts a wadi into the land. Its floor only ever runs downhill, whatever the ground above it does. */
export function carve(h: Float32Array, beds: Spot[][], wadi: Trace, bank: Trace, salt: number): void {
  const floor = new Trace();
  for (const bed of beds) {
    const line = new Line(bed);
    const n = Math.ceil(line.length / 10);
    const at = Array.from({ length: n + 1 }, (_, i) => line.place((i / n) * line.length));
    const ground = at.map((p) => {
      let [sum, count] = [0, 0];
      for (let a = -24; a <= 24; a += 8) for (let b = -24; b <= 24; b += 8) {
        sum += h[cell(p.z + b) * SIDE + cell(p.x + a)];
        count++;
      }
      return sum / count;
    });
    let low = 99;
    const line2 = at.map((p, i) => {
      // It starts as a dip, not as a hole
      const deep = mix(SHALLOW, DEEP, smooth(13, 19, ground[i])) * smooth(0, 9, i);
      low = Math.min(low, Math.max(2.8, ground[i] - deep));
      return { x: p.x, z: p.z, v: low };
    });
    floor.draw(line2, 40);
  }
  for (let j = 0; j < SIDE; j++)
    for (let i = 0; i < SIDE; i++) {
      const k = j * SIDE + i;
      const w = wadi.far[k];
      if (w > 16 || floor.far[k] > 39) continue;
      const [x, z] = [i * CELL - HALF, j * CELL - HALF];
      const n = w + noise(x * 0.05, z * 0.05, salt) * 3.2 + noise(x * 0.16, z * 0.16, salt + 1) * 1.1;
      // Two steps of rock with a ledge between them
      const wall = 0.55 * smooth(-0.5, 3, n) + 0.45 * smooth(4.5, 8, n);
      const y = mix(floor.val[k] + noise(x * 0.1, z * 0.1, salt + 2) * 0.25, h[k], wall);
      h[k] = mix(h[k], Math.min(h[k], y), smooth(3, 18, bank.far[k]));
    }
}

/** Finds room for the dune fields: open ground, away from water and from everything that is built. */
export function ergs(r: () => number, n: number, spot: () => Spot, open: (p: Spot, gap: number) => boolean): Erg[] {
  const l: Erg[] = [];
  for (let i = 0; i < n; i++) {
    let [most, found]: [number, Erg | null] = [0.62, null];
    for (let t = 0; t < 260; t++) {
      const e = { ...spot(), r: 150 + r() * 75 };
      if (l.some((o) => flat(o, e) < o.r + e.r + 70)) continue;
      let good = 0;
      for (let k = 0; k < 36; k++) {
        const d = e.r * Math.sqrt((k + 0.5) / 36);
        if (open({ x: e.x + Math.sin(k * 2.4) * d, z: e.z + Math.cos(k * 2.4) * d }, 20)) good++;
      }
      const score = good / 36 + e.r / 1500;
      if (score > most) [most, found] = [score, e];
    }
    if (found) l.push(found);
  }
  return l;
}

/** How much of a dune field is at a spot: 1 in the middle, 0 outside, with a ragged edge. */
export const within = (l: Erg[], p: Spot, salt: number): number =>
  Math.max(0, ...l.map((e) => {
    const far = flat(e, p);
    if (far > e.r * 1.7) return 0;
    // No two alike: stretched one way, with bays and tongues
    const way = Math.atan2(p.x - e.x, p.z - e.z);
    const r = e.r * (1 + 0.2 * Math.cos(2 * way + e.r) + noise(p.x / 130, p.z / 130, salt) * 0.42);
    return smooth(r * 1.08, r * 0.8, far + noise(p.x / 38, p.z / 38, salt + 9) * 16);
  }));

/** Height of one crescent at a spot. The wind blows along `a`: a long slope up, a sharp crest, a short steep slope down, and two horns. */
function crescent(d: Dune, a: number, b: number): number {
  const half = d.tall * 4.3;
  const q = (b / half) ** 2;
  if (q >= 1) return 0;
  const tall = d.tall * (1 - q) ** 0.85;
  const along = a - q * half * 0.85;
  if (along > 0) {
    // Sand comes to rest at this angle
    const y = tall - along * 0.58;
    return y > 1 ? y : y > -1 ? ((y + 1) / 2) ** 2 : 0;
  }
  const t = 1 + along / (d.tall * 4.8);
  return t <= 0 ? 0 : tall * t * t * (3 - 2 * t) * (1.08 - 0.08 * t);
}

/** Heaps the dunes up. `keep` is how much of them a spot may have: none on roads or by walls. Returns how sandy each cell is. */
export function heap(h: Float32Array, fields: Erg[], r: () => number, wind: number, salt: number, keep: (k: number, p: Spot) => number, old: (x: number, z: number) => number): Float32Array {
  const sand = new Float32Array(SIDE * SIDE);
  const [s, c] = [Math.sin(wind), Math.cos(wind)];
  for (const e of fields) {
    const dunes: Dune[] = [];
    for (let i = 0; i < 420; i++) {
      const d = e.r * Math.sqrt(r()) * 1.25;
      const way = r() * 6.283;
      // The big ones come first, near the middle
      const big = dunes.length < 3;
      const p = { x: e.x + Math.sin(way) * d * (big ? 0.5 : 1), z: e.z + Math.cos(way) * d * (big ? 0.5 : 1), tall: big ? 14.5 + r() * 2 : 7.5 + r() * 2.8 };
      if (within([e], p, salt) < 0.5 || keep(cell(p.z) * SIDE + cell(p.x), p) < 0.8) continue;
      if (dunes.some((o) => flat(o, p) < (o.tall + p.tall) * 2.75)) continue;
      dunes.push(p);
    }
    const reach = e.r * 1.7;
    for (let j = cell(e.z - reach); j <= cell(e.z + reach); j++)
      for (let i = cell(e.x - reach); i <= cell(e.x + reach); i++) {
        const [x, z, k] = [i * CELL - HALF, j * CELL - HALF, j * SIDE + i];
        const w = within([e], { x, z }, salt) * keep(k, { x, z });
        if (w <= 0) continue;
        // Crests wander a little
        const [wx, wz] = [x + noise(x / 34, z / 34, salt + 1) * 7, z + noise(x / 34, z / 34, salt + 2) * 7];
        let up = 0;
        for (const d of dunes) {
          const [dx, dz] = [wx - d.x, wz - d.z];
          if (Math.abs(dx) > 90 || Math.abs(dz) > 90) continue;
          up = Math.max(up, crescent(d, dx * s + dz * c, dx * c - dz * s));
        }
        // The low waves that were here make way for them
        h[k] += (up + 0.5 - old(x, z) * 0.85) * w;
        sand[k] = Math.max(sand[k], w);
      }
  }
  return sand;
}
