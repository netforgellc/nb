// What makes the coast a desert: fields of crescent dunes, and wadis with steep sides and a flat floor.
import { Line, rounded } from './land';
import type { Home, Settled } from './nomads';
import { Grid, relax } from './paths';
import { turned } from './sites';
import { CELL, EDGE, HALF, SIDE, Trace } from './terrain';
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
        // Most of this square gets no sand, and asking what is in the way is slow
        const some = within([e], { x, z }, salt);
        if (some <= 0) continue;
        const w = some * keep(k, { x, z });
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

/** What the map maker lends out for the places below. */
export interface Country {
  r: () => number;
  h: Float32Array;
  salt: number;
  beds: Spot[][];
  fields: Erg[];
  height: (p: Spot) => number;
  bumps: (p: Spot, w: number, d: number) => number;
  /** Meters to the closest road, river, sea, wadi, place, and solid thing. */
  road: (p: Spot) => number;
  bank: (p: Spot) => number;
  dry: (p: Spot) => number;
  wadi: (p: Spot) => number;
  free: (p: Spot, size: number, gap: number) => boolean;
  clearOf: (p: Spot, size: number, gap?: number) => boolean;
  /** Runs over the cells within `far` of a spot. */
  around: (p: Spot, far: number, f: (k: number, x: number, z: number) => void) => void;
  put: (name: string, x: number, y: number, z: number, yaw?: number, s?: number) => void;
  stand: (name: string, p: Spot, yaw: number, y?: number) => void;
  /** Everything a caravan goes round, with how wide. */
  walls: () => (Spot & { r: number })[];
  /** Keeps plants and poles out. */
  hold: (p: Spot, r: number) => void;
  /** A name on the map. */
  name: (name: string, p: Spot, size: number) => void;
  /** Any spot on the map that a place could have. */
  spot: () => Spot;
}
/** How far the green of an oasis reaches. */
export const GREEN = 36;

/** Oases in the wadis, Bedouin camps, the trail between them, and a few things to find. */
export function inhabit(c: Country): { settled: Settled[]; trail?: Spot[]; pools: Spot[] } {
  const { r, h, height, put, stand } = c;
  const span = (a: number, b: number) => a + r() * (b - a);
  const settled: Settled[] = [];
  const pools: Spot[] = [];
  const apart = (p: Spot, d: number) => settled.every((s) => flat(s, p) > d);
  const best = (n: number, at: () => Spot, score: (p: Spot) => number, most: number): Spot | null => {
    let [low, found]: [number, Spot | null] = [most, null];
    for (let i = 0; i < n; i++) {
      const p = at();
      const v = score(p);
      if (v < low) [low, found] = [v, p];
    }
    return found;
  };
  const flock = (at: Spot, n: number, wide: number) => {
    for (let i = 0; i < n; i++) {
      const [a, d] = [r() * 6.283, wide * Math.sqrt(r())];
      const p = { x: at.x + Math.sin(a) * d, z: at.z + Math.cos(a) * d };
      if (c.clearOf(p, 0.5, 0.5) && c.road(p) > 9 && height(p) > 1) put(`goat_${r() < 0.55 ? 0 : 1}`, p.x, height(p), p.z, r() * 6.283, 0.9 + r() * 0.25);
    }
  };

  // ---------- oases: where the floor of a wadi comes down to the water ----------
  const lines = c.beds.map((b) => new Line(b));
  for (let i = 0; i < 2; i++) {
    const p = best(160, () => {
      const l = lines[(r() * lines.length) | 0];
      return l.place(l.length * span(0.15, 0.85));
    }, (q) => (Math.max(Math.abs(q.x), Math.abs(q.z)) > EDGE - 90 || height(q) > 6.5 || c.road(q) < 62 || c.bank(q) < 66 || c.dry(q) < 150 || !c.free(q, GREEN, 35) || !apart(q, 420) || !c.clearOf(q, 34, 4) ? 1e6 : height(q) * 10 + r() * 20), 1e5);
    if (!p) continue;
    const y = Math.max(2.9, height(p));
    const turn = r() * 3.14;
    c.around(p, 60, (k, x, z) => {
      const [dx, dz] = [x - p.x, z - p.z];
      const [a, b] = [dx * Math.cos(turn) - dz * Math.sin(turn), dx * Math.sin(turn) + dz * Math.cos(turn)];
      const n = noise(x / 17, z / 17, c.salt + 60 + i) * 5;
      const pool = Math.hypot(a * 0.78, b * 1.18) + n * 0.6;
      const far = Math.hypot(dx, dz) + n;
      const floor = pool < 13 ? mix(-2.1, 0, smooth(4, 13, pool)) : mix(0, y, smooth(13, 24, pool));
      // The walls of the wadi step back here
      h[k] = far < 40 ? Math.min(h[k], floor + Math.max(0, h[k] - floor) * 0.04) : Math.min(h[k], mix(floor, h[k], smooth(40, 50, far)));
    });
    pools.push(p);
    c.hold(p, 15);
    c.name('Oasis', p, GREEN);
    const men: Home[] = [];
    // Mud houses at the edge of the green, doors to the water
    let built = 0;
    for (let k = 0; k < 40 && built < 4; k++) {
      const a = r() * 6.283;
      const q = { x: p.x + Math.sin(a) * 33, z: p.z + Math.cos(a) * 33 };
      if (!c.clearOf(q, 5, 2.5) || c.bumps(q, 4, 4) > 1.1 || height(q) < 2) continue;
      stand(['house_0', 'house_3'][built % 2], q, a + Math.PI, height(q) - 0.15);
      built++;
      const f = { x: p.x + Math.sin(a + 0.1) * 25, z: p.z + Math.cos(a + 0.1) * 25 };
      men.push({ ...f, yaw: r() * 6.283, habit: built % 2 ? 'walk' : 'stand' });
    }
    for (let k = 0; k < 2; k++) {
      const a = r() * 6.283;
      men.push({ x: p.x + Math.sin(a) * 20, z: p.z + Math.cos(a) * 20, yaw: a + Math.PI, habit: 'stand' });
    }
    // Date palms, thickest at the water
    const palms: Spot[] = [];
    for (let k = 0; k < 420 && palms.length < 84; k++) {
      const a = r() * 6.283;
      const d = 14 + 24 * r() ** 1.5;
      const q = { x: p.x + Math.sin(a) * d, z: p.z + Math.cos(a) * d };
      if (height(q) < 0.45 || height(q) > y + 1.2 || !c.clearOf(q, 0.3, 0.8) || palms.some((o) => flat(o, q) < 2.3)) continue;
      palms.push(q);
      put(`palm_${(r() * 3) | 0}`, q.x, height(q) - 0.15, q.z, r() * 6.283, 0.8 + r() * 0.5);
      if (r() < 0.8) put('bush_1', q.x + span(-1.5, 1.5), height(q) - 0.05, q.z + span(-1.5, 1.5), r() * 6.283, 0.8 + r() * 0.8);
    }
    const camels: Home[] = [];
    for (let k = 0; k < 40 && camels.length < 4; k++) {
      const a = r() * 6.283;
      let d = 8;
      while (d < 30 && height({ x: p.x + Math.sin(a) * d, z: p.z + Math.cos(a) * d }) < 0.5) d += 0.5;
      const q = { x: p.x + Math.sin(a) * (d + 0.6), z: p.z + Math.cos(a) * (d + 0.6) };
      if (camels.some((o) => flat(o, q) < 4.5) || palms.some((o) => flat(o, q) < 1.8)) continue;
      camels.push({ ...q, yaw: a + Math.PI, habit: 'drink' });
    }
    flock({ x: p.x + Math.sin(turn) * 27, z: p.z + Math.cos(turn) * 27 }, 6, 7);
    settled.push({ kind: 'oasis', x: p.x, z: p.z, men, camels, fire: p });
  }

  // ---------- Bedouin camps: tents in a row, their backs to the wind ----------
  for (let i = 0; i < 3; i++) {
    const p = best(420, c.spot, (q) => (c.road(q) < 48 || c.bank(q) < 50 || c.dry(q) < 130 || c.wadi(q) < 42 || within(c.fields, q, c.salt) > 0 || !c.free(q, 34, 40) || !apart(q, 330) || !c.clearOf(q, 32, 2) ? 1e6 : c.bumps(q, 26, 20) * 40 + Math.min(...c.fields.map((e) => flat(e, q) - e.r), 500) * 0.15 + r() * 30), 1e5);
    if (!p) continue;
    const y = height(p);
    c.around(p, 48, (k, x, z) => {
      const d = Math.hypot(x - p.x, z - p.z);
      h[k] = mix(h[k], mix(y, h[k], 0.12), smooth(48, 24, d));
    });
    const at = { ...p, yaw: r() * 6.283 };
    const on = (x: number, z: number) => turned(at, x, z);
    c.name('Bedouin camp', p, 30);
    const tents = 3 + +(r() < 0.5);
    for (let k = 0; k < tents; k++) {
      const q = on((k - (tents - 1) / 2) * 13.5, -9 + Math.abs(k - (tents - 1) / 2) * 2.4);
      stand('nomad_tent', q, at.yaw + (k - (tents - 1) / 2) * -0.14 + span(-0.05, 0.05), height(q) - 0.05);
    }
    const fire = on(span(-3, 3), 5);
    put('campfire', fire.x, height(fire), fire.z, r() * 6);
    c.hold(fire, 4);
    const men: Home[] = [];
    for (const a of [0.5, 2.1, 4.2]) {
      const q = { x: fire.x + Math.sin(a + at.yaw) * 2.2, z: fire.z + Math.cos(a + at.yaw) * 2.2 };
      men.push({ ...q, yaw: a + at.yaw + Math.PI, habit: a === 2.1 ? 'stand' : 'sit' });
      if (a !== 2.1) put('rug', q.x, height(q), q.z, a + at.yaw, 0.7);
    }
    men.push({ ...on(-12, 2), yaw: r() * 6, habit: 'walk' }, { ...on(14, 4), yaw: r() * 6, habit: 'walk' });
    const herd = on((r() < 0.5 ? 1 : -1) * 19, 15);
    const camels: Home[] = [];
    for (let k = 0; k < 60 && camels.length < 6; k++) {
      const q = { x: herd.x + span(-11, 11), z: herd.z + span(-9, 9) };
      if (camels.some((o) => flat(o, q) < 4.6) || !c.clearOf(q, 2, 1) || c.bumps(q, 1.5, 1.5) > 0.9) continue;
      camels.push({ ...q, yaw: r() * 6.283, habit: (['rest', 'graze', 'stand', 'rest', 'graze', 'stand'] as const)[camels.length] });
    }
    const w = on(herd.x === p.x ? 0 : -6, 24);
    if (c.clearOf(w, 3, 1)) stand('well', w, r() * 6.283);
    flock(on(4, 17), 9, 8);
    settled.push({ kind: 'camp', x: p.x, z: p.z, men, camels, fire });
  }

  // ---------- things to find ----------
  const lone = (gap: number) => best(200, c.spot, (q) => (c.road(q) < 24 || c.bank(q) < 30 || c.dry(q) < 90 || c.wadi(q) < 20 || !c.free(q, 8, gap) || !c.clearOf(q, 8, 3) ? 1e6 : c.bumps(q, 6, 6) * 10 + r() * 30), 1e5);
  const tomb = lone(90);
  if (tomb) {
    stand('tomb', tomb, r() * 6.283, height(tomb) - 0.1);
    c.name('Old tomb', tomb, 8);
  }
  for (let k = 0; k < 2; k++) {
    const p = lone(120);
    if (!p) continue;
    stand('well', p, r() * 6.283, height(p) - 0.05);
    flock(p, 7, 9);
  }
  // Trucks that didn't make it through the dunes
  for (const e of c.fields.slice(0, 3)) {
    const p = best(60, () => ({ x: e.x + span(-e.r, e.r), z: e.z + span(-e.r, e.r) }), (q) => (within([e], q, c.salt) < 0.2 || !c.clearOf(q, 4, 2) || c.road(q) < 14 ? 1e6 : c.bumps(q, 3, 3) * 10 + r() * 8), 1e5);
    if (p) stand('old_truck', p, r() * 6.283, height(p));
  }

  // ---------- the caravan's way, from a camp to an oasis if there is one ----------
  const pairs = settled.flatMap((a, i) => settled.slice(i + 1).map((b) => [b, a] as const)).filter(([b]) => b.kind === 'camp');
  pairs.sort(([b, a], [d, e]) => +(a.kind === 'camp') - +(e.kind === 'camp') || flat(a, b) - flat(e, d));
  let trail: Spot[] | undefined;
  const ground = footing(c);
  for (const [from, to] of pairs) if ((trail = walk(ground, from, to))) break;
  return { settled, pools, trail };
}
/** What walking costs, everywhere: level ground all the way, and a wide berth round whatever is fenced in. */
function footing(c: Country): { grid: Grid; cost: Float32Array } {
  const grid = new Grid(HALF, 12);
  const cost = new Float32Array(grid.size);
  for (let k = 0; k < grid.size; k++) {
    const p = grid.spot(k);
    const y = c.height(p);
    let steep = 0;
    for (const [a, b] of [[8, 0], [-8, 0], [0, 8], [0, -8]]) steep = Math.max(steep, Math.abs(c.height({ x: p.x + a, z: p.z + b }) - y) / 8);
    cost[k] = y < 1.2 || steep > 1.05 || c.bank(p) < 10 || c.dry(p) < 16 ? Infinity : 12 * (1 + 26 * steep * steep);
  }
  // Marked once, which is much faster than asking everywhere what is close
  for (const s of c.walls()) {
    const n = Math.ceil(s.r / 12);
    for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) {
      const p = { x: s.x + a * 12, z: s.z + b * 12 };
      if (Math.max(Math.abs(p.x), Math.abs(p.z)) >= HALF) continue;
      const k = grid.at(p);
      if (flat(grid.spot(k), s) < s.r) cost[k] = Infinity;
    }
  }
  return { grid, cost };
}
/** The way from one to the other, from the edge of each. */
function walk({ grid, cost }: { grid: Grid; cost: Float32Array }, from: Spot, to: Spot): Spot[] | undefined {
  const ends = [from, to].map((p, i) => {
    let [low, at] = [1e9, -1];
    for (let k = 0; k < grid.size; k++) {
      const d = Math.abs(flat(grid.spot(k), p) - (i ? 26 : 34));
      if (d < low && cost[k] < Infinity) [low, at] = [d, k];
    }
    return at;
  });
  const way = ends.some((k) => k < 0) ? null : grid.route([ends[0]], (k) => k === ends[1], cost);
  if (!way || way.nodes.length < 9) return undefined;
  return rounded(relax(way.nodes.map((k) => grid.spot(k)), new Set(), 4), 2);
}
