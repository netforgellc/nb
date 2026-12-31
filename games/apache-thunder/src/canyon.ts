// Zone 2, canyon country: a high plateau, cut open. A loop canyon carries the railway, a river canyon crosses it, and side
// canyons lead to the bases. Radars and missiles stand up on the rim.
import { check, convoy, DEFENDED, EXPOSED, exposure } from './check';
import { Land, Line, rounded } from './land';
import { build, LAYOUTS, SCENERY, turned, type Layout } from './sites';
import { CELL, EDGE, HALF, SIDE, Slow, Trace } from './terrain';
import { houses } from './towns';
import { clamp, flat, mix, noise, rng, rough, smooth, type Spot } from './util';
import { launcher, openSky, Props, type Block, type Bridge, type Objective, type Road, type Site, type SiteKind, type Unit, type Zone } from './zone';

/** The canyon floors, and the plateau above them. */
const FLOOR = 7;
const RIM = 40;

/** The tightest bend the railway may have, as a radius. */
export const BEND = 95;
/** The tightest bend of a closed line, over three of its points at a time. */
export function bend(l: Spot[]): number {
  let least = 1e9;
  for (let i = 0; i < l.length; i++) {
    const [a, b, c] = [l[(i + l.length - 3) % l.length], l[i], l[(i + 3) % l.length]];
    const [p, q] = [Math.atan2(b.x - a.x, b.z - a.z), Math.atan2(c.x - b.x, c.z - b.z)];
    const by = Math.abs(Math.atan2(Math.sin(q - p), Math.cos(q - p)));
    least = Math.min(least, (flat(a, b) + flat(b, c)) / 2 / (by || 1e-9));
  }
  return least;
}

export interface Bowl extends Spot {
  what: 'home' | 'base' | 'prison' | 'depot' | 'power' | 'town' | 'slot';
  r: number;
}
export interface Ground {
  h: Float32Array;
  /** The middle of the loop canyon. It ends where it starts. */
  loop: Spot[];
  river: Spot[];
  sides: Spot[][];
  spurs: Spot[][];
  slot: Spot[];
  /** Wide places, for the bases and towns. */
  bowls: Bowl[];
  /** Level spots up on the rim. */
  tops: Spot[];
  /** How far each cell is from the nearest canyon wall. Negative inside. */
  wall: Trace;
  bank: Trace;
}

export function ground(seed: number, tries: number): Ground {
  const r = rng(seed ^ Math.imul(tries + 1, 0x9e3779b1));
  const S = (r() * 1e6) | 0;
  const span = (a: number, b: number) => a + r() * (b - a);

  // ---------- the loop ----------
  const turn = r() * 6.283;
  const loopAt = (a: number): Spot => {
    // Noise on a circle, so that the ends meet
    const far = 640 + noise(Math.sin(a) * 1.5 + 7, Math.cos(a) * 1.5, S) * 150 + noise(Math.sin(a) * 4, Math.cos(a) * 4 + 9, S + 1) * 55;
    return { x: Math.sin(a) * far, z: Math.cos(a) * far };
  };
  let ring = Array.from({ length: 160 }, (_, i) => loopAt(turn + (i / 160) * 6.2832));
  // Trains need gentle bends: the corners are worn down until the tightest is wide enough
  for (let n = 0; n < 400 && bend(ring) < BEND; n++) ring = ring.map((p, i) => {
    const [a, b] = [ring[(i + 159) % 160], ring[(i + 1) % 160]];
    return { x: p.x * 0.5 + (a.x + b.x) * 0.25, z: p.z * 0.5 + (a.z + b.z) * 0.25 };
  });
  const loop = [...ring, { ...ring[0] }];

  // ---------- the river ----------
  const way = Math.floor(r() * 4) * (Math.PI / 2) + span(-0.35, 0.35);
  const [dx, dz] = [Math.sin(way), Math.cos(way)];
  const off = span(-110, 110);
  const river = rounded(Array.from({ length: 21 }, (_, i) => {
    const s = (i / 20 - 0.5) * 2 * HALF * 1.45;
    const o = off + noise(s / 330, 3, S + 2) * 190 + noise(s / 120, 5, S + 2) * 45;
    return { x: dx * s + dz * o, z: dz * s - dx * o };
  }), 2).filter((p) => Math.max(Math.abs(p.x), Math.abs(p.z)) < HALF + 60);

  // ---------- wide places, and the canyons that lead to them ----------
  const bowls: Bowl[] = [];
  const spurs: Spot[][] = [];
  const riverLine = new Line(river);
  const awayFromRiver = (p: Spot) => flat(p, riverLine.place(riverLine.near(p)));
  /** A bent path from the loop to a place. */
  const spur = (to: Spot, size: number, bend = 0.22): Spot[] => {
    const from = loop.reduce((a, b) => (flat(b, to) < flat(a, to) ? b : a));
    const d = flat(from, to);
    const [ux, uz] = [(to.x - from.x) / (d || 1), (to.z - from.z) / (d || 1)];
    const side = r() < 0.5 ? -1 : 1;
    const k = side * d * bend;
    const mid = (t: number, o: number) => ({ x: mix(from.x, to.x, t) + uz * o, z: mix(from.z, to.z, t) - ux * o });
    // The last stretch comes in from the side, so that nobody looks straight down the canyon
    const last = size + 44;
    if (d < last + 60) return rounded([from, mid(0.45, k), to], 3);
    const t = 1 - (last * 0.62) / d;
    return rounded([from, mid(0.32, k * 0.7), mid(Math.max(0.5, t - 45 / d), -side * last * 0.7), mid(t, -side * last * 0.8), to], 3);
  };
  // The four corners lie outside the loop
  const corners = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([x, z]) => ({ x: x * span(790, 880), z: z * span(790, 880) }));
  corners.sort((a, b) => awayFromRiver(b) - awayFromRiver(a));
  const outer = (['home', 'base', 'prison', 'depot'] as const).map((what, i) => ({ what, r: [66, 82, 60, 62][i], ...corners[i] }));
  // Home and the main base face each other across the map
  const across = outer.slice(1).sort((a, b) => flat(b, outer[0]) - flat(a, outer[0]))[0];
  const main = outer[1];
  [main.x, main.z, across.x, across.z] = [across.x, across.z, main.x, main.z];
  for (const b of outer) {
    bowls.push(b);
    spurs.push(spur(b, b.r));
  }
  // Inside the loop: a town and the power station, on different sides of the river
  for (const [what, size] of [['town', 78], ['power', 58]] as const) {
    let [best, at]: [number, Spot | null] = [-1e9, null];
    for (let i = 0; i < 260; i++) {
      const [a, d] = [r() * 6.283, span(90, 400)];
      const p = { x: Math.sin(a) * d, z: Math.cos(a) * d };
      const room = Math.min(awayFromRiver(p) - 60, ...loop.map((q) => flat(q, p) - 46), ...bowls.map((q) => flat(q, p) - q.r)) - size;
      const v = Math.min(room, 70) + r() * 8;
      if (room > 26 && v > best) [best, at] = [v, p];
    }
    if (!at) throw new Error(`no room for the ${what}`);
    bowls.push({ what, r: size, ...at });
    spurs.push(spur(at, size, 0.12));
  }
  // Towns where the loop widens, far from everything else
  for (let n = 0; n < 2; n++) {
    const p = loop.filter((q) => awayFromRiver(q) > 130 && bowls.every((b) => flat(b, q) > b.r + 210)).sort((a, b) => Math.min(...bowls.map((q) => flat(q, b))) - Math.min(...bowls.map((q) => flat(q, a))))[0];
    if (p) bowls.push({ what: 'town', r: 84, x: p.x, z: p.z });
  }

  // ---------- hopeless cases stop here, before the slow part ----------
  const near = (p: Spot) => flat(p, riverLine.place(riverLine.near(p)));
  for (const by of [17, -19]) {
    const l = new Line(loop.slice(0, -1).map((p, i, q) => {
      const [a, b] = [q[(i + q.length - 1) % q.length], q[(i + 1) % q.length]];
      const yaw = Math.atan2(b.x - a.x, b.z - a.z);
      return { x: p.x + Math.cos(yaw) * by, z: p.z - Math.sin(yaw) * by };
    }));
    let wet = 0;
    for (let s = 0; s < l.length; s += 4) {
      wet = near(l.place(s)) < 22 ? wet + 4 : 0;
      if (wet > 72) throw new Error('the loop runs along the river');
    }
  }
  for (const l of spurs) {
    const line = new Line(l);
    for (let s = 46; s < line.length; s += 8) if (near(line.place(s)) < 28) throw new Error('a side canyon meets the river');
  }

  const wall = new Trace();
  /** Distances have to be right as far as the widest shelf goes. */
  const REACH = 135;
  const cut = (l: Spot[], half: (s: number) => number) => {
    const line = new Line(l);
    const n = Math.ceil(line.length / 20);
    wall.sweep(Array.from({ length: n + 1 }, (_, i) => ({ ...line.place((i / n) * line.length), v: half((i / n) * line.length) })), REACH);
  };
  const round = new Line(loop).length;
  cut(loop, (s) => 56 + Math.sin((s / round) * 6.2832 * 5 + S) * 11);
  cut(river, (s) => 62 + noise(s / 160, 1, S + 10) * 16);
  for (const s of spurs) cut(s, () => 38);
  for (const b of bowls) wall.sweep([{ x: b.x - 1, z: b.z, v: b.r }, { x: b.x + 1, z: b.z, v: b.r }], REACH);

  // ---------- side canyons that lead nowhere, and get narrower on the way ----------
  const sides: Spot[][] = [];
  for (let i = 0; i < 900 && sides.length < 17; i++) {
    const out = [loop, river, ...spurs, ...sides.slice(0, 9)][Math.floor(r() * (7 + Math.min(9, sides.length)))] ?? loop;
    const from = new Line(out).place(r() * new Line(out).length);
    let a = from.yaw + (r() < 0.5 ? 1 : -1) * span(0.8, 1.6);
    const l: Spot[] = [{ x: from.x, z: from.z }];
    for (let k = 0, n = 5 + ((r() * 6) | 0); k < n; k++) {
      const p = l[l.length - 1];
      l.push({ x: p.x + Math.sin(a) * 48, z: p.z + Math.cos(a) * 48 });
      a += span(-0.6, 0.6);
    }
    if (l.slice(3).some((p) => Math.max(Math.abs(p.x), Math.abs(p.z)) > 1130 || wall.at(p) < 48)) continue;
    const path = rounded(l, 2);
    const long = new Line(path).length;
    cut(path, (s) => mix(40, 17, s / long) + noise(s / 60, i, S + 11) * 6);
    sides.push(path);
  }

  // ---------- the slot: narrow, winding, and a dead end ----------
  let slot: Spot[] = [];
  let most = 0;
  for (let i = 0; i < 500; i++) {
    const from = loop[(r() * 160) | 0];
    // The camera looks north, so it runs north or south: across, its near wall would hide the helicopter
    const main = r() < 0.5 ? 0 : Math.PI;
    let a = main;
    const l = [from];
    for (let k = 0; k < 9; k++) {
      a = clamp(a + span(-0.75, 0.75), main - 0.62, main + 0.62);
      const p = l[l.length - 1];
      l.push({ x: p.x + Math.sin(a) * 42, z: p.z + Math.cos(a) * 42 });
    }
    // Rock on both sides all the way, once it has left the loop
    const room = Math.min(...l.slice(3).map((p) => (Math.max(Math.abs(p.x), Math.abs(p.z)) > 1000 ? -1 : wall.at(p))));
    const wide = flat(l[0], l[9]);
    const v = Math.min(room, 60) + wide * 0.12;
    if (room > 30 && v > most) [most, slot] = [v, rounded(l, 3)];
  }
  if (!slot.length) throw new Error('no room for a slot canyon');
  const end = slot[slot.length - 1];
  const narrow = new Trace();
  const line = new Line(slot);
  narrow.draw(Array.from({ length: 60 }, (_, i) => ({ ...line.place((i / 59) * line.length), v: 13 })), 40, true);
  narrow.draw([{ ...end, v: 29 }, { x: end.x + 1, z: end.z, v: 29 }], 60, true);
  bowls.push({ what: 'slot', r: 29, ...end });

  const bank = new Trace();
  bank.draw(river.map((p) => ({ ...p, v: 11 })), 72, true);

  // ---------- the land ----------
  const swell = new Slow((x, z) => rough(x * 0.0052, z * 0.0052, S + 3));
  const ragged = new Slow((x, z) => rough(x * 0.022, z * 0.022, S + 4));
  const upper = new Slow((x, z) => noise(x / 260, z / 260, S + 5) + noise(x / 90, z / 90, S + 6) * 0.35);
  /** How far the lower step reaches before the next one: from a ledge to a wide shelf with rocks standing on it. */
  const shelf = new Slow((x, z) => 66 * smooth(-0.15, 0.4, noise(x / 230, z / 230, S + 12)) + 15 * smooth(0.1, 0.4, noise(x / 60, z / 60, S + 13)));
  const h = new Float32Array(SIDE * SIDE);
  for (let j = 0; j < SIDE; j++)
    for (let i = 0; i < SIDE; i++) {
      const [x, z, k] = [i * CELL - HALF, j * CELL - HALF, j * SIDE + i];
      const fine = noise(x * 0.075, z * 0.075, S + 7);
      const wob = ragged.at(x, z);
      const floor = FLOOR + swell.at(x, z) * 1.6 + noise(x * 0.1, z * 0.1, S + 8) * 0.25;
      // The plateau has a second step in places
      const u = upper.at(x, z) + fine * 0.03;
      const top = RIM + swell.at(x, z) * 4 + 9 * smooth(0.22, 0.25, u) + 7 * smooth(0.42, 0.45, u);
      const step = (d: number, at: number) => smooth(-1.9, 1.9, d - at);
      const d = wall.far[k] + wob * 11 + fine * 4;
      const s = shelf.at(x, z);
      const wide = 0.09 * smooth(-15, 0, d) + 0.35 * step(d, 0) + 0.32 * step(d, 7 + s) + 0.24 * step(d, 15 + s * 1.25);
      // The slot has sheer sides
      const e = narrow.far[k] + wob * 3 + fine * 1.5;
      const tight = 0.6 * step(e, 0) + 0.4 * step(e, 3.5);
      let y = mix(floor, top, Math.min(wide, tight));
      const b = bank.far[k] + noise(x * 0.09, z * 0.09, S + 9) * 2.2;
      if (b < 60) y = Math.min(y, mix(-3.4, Math.max(y, 0.1), smooth(-4, 7.5, b)));
      h[k] = y;
    }

  // ---------- up on the rim ----------
  const tops: Spot[] = [];
  for (let i = 0; i < 4000 && tops.length < 7; i++) {
    const p = { x: span(-980, 980), z: span(-980, 980) };
    const d = wall.at(p);
    if (d < 24 || d > 120 || narrow.at(p) < 40 || awayFromRiver(p) < 95 || flat(p, bowls[0]) < 380 || tops.some((q) => flat(q, p) < 330)) continue;
    // Really up there, and level
    const y = [[0, 0], [16, 0], [-16, 0], [0, 16], [0, -16]].map(([a, b]) => h[Math.round((p.z + b + HALF) / CELL) * SIDE + Math.round((p.x + a + HALF) / CELL)]);
    if (Math.min(...y) < 33 || Math.max(...y) - Math.min(...y) > 3) continue;
    tops.push(p);
  }
  return { h, loop, river, sides, spurs, slot, bowls, tops, wall, bank };
}

const SYLLABLES = [['Red', 'Dry', 'Stone', 'Copper', 'Dust', 'Echo', 'Iron', 'Coyote'], [' Gulch', ' Wells', ' Fork', ' Bend', ' Flats', ' Crossing']];

/** Everything on the ground. `finish` paints it and scatters plants, once the map has passed its checks. */
export function attempt(seed: number, tries: number): { zone: Zone; finish: () => void } {
  const g = ground(seed, tries);
  const { h, loop, spurs, slot, bowls, tops, bank } = g;
  const r = rng(seed ^ Math.imul(tries + 1, 0x51f15e35));
  const S = (r() * 1e6) | 0;
  const span = (a: number, b: number) => a + r() * (b - a);
  const pick = <T>(l: T[]): T => l[(r() * l.length) | 0];
  const cell = (v: number) => clamp(Math.round((v + HALF) / CELL), 0, SIDE - 1);
  const height = (p: Spot) => h[cell(p.z) * SIDE + cell(p.x)];
  const around = (p: Spot, far: number, f: (k: number, x: number, z: number) => void) => {
    for (let j = cell(p.z - far); j <= cell(p.z + far); j++) for (let i = cell(p.x - far); i <= cell(p.x + far); i++) f(j * SIDE + i, i * CELL - HALF, j * CELL - HALF);
  };
  const bumps = (p: Spot, w: number, d: number) => {
    let [lo, hi] = [99, -99];
    for (let a = -1; a <= 1; a += 0.5) for (let b = -1; b <= 1; b += 0.5) {
      const y = height({ x: p.x + a * w, z: p.z + b * d });
      [lo, hi] = [Math.min(lo, y), Math.max(hi, y)];
    }
    return hi - lo;
  };

  // ---------- places ----------
  const sites: Site[] = [];
  const layouts = new Map<Site, Layout>();
  const towns: Site[] = [];
  const settle = (kind: keyof typeof LAYOUTS, name: string, p: Spot, yaw: number, high = false): Site => {
    const l = pick(LAYOUTS[kind]);
    const s: Site = { kind, name, x: p.x, z: p.z, y: 0, yaw, w: l.w, d: l.d, ...(high ? { high } : {}) };
    layouts.set(s, l);
    sites.push(s);
    return s;
  };
  const NAMES = { home: 'Home base', base: 'Main base', prison: 'Prison camp', depot: 'Fuel depot', power: 'Power station' };
  const roadTo = new Map<Site, Spot[]>();
  bowls.forEach((b, i) => {
    if (b.what === 'slot') return;
    const path = spurs[i];
    if (b.what === 'town') {
      let name = pick(SYLLABLES[0]) + pick(SYLLABLES[1]);
      while (towns.some((q) => q.name === name)) name = pick(SYLLABLES[0]) + pick(SYLLABLES[1]);
      const s: Site = { kind: 'town', name, x: b.x, z: b.z, y: 0, yaw: 0, w: b.r * 0.72, d: b.r * 0.72 };
      towns.push(s);
      sites.push(s);
      if (path) roadTo.set(s, path);
      return;
    }
    // The gate faces the way in
    const from = new Line(path).place(new Line(path).length - b.r);
    const s = settle(b.what, NAMES[b.what], b, Math.atan2(from.x - b.x, from.z - b.z));
    roadTo.set(s, path);
  });
  const home = sites.find((s) => s.kind === 'home')!;
  // Up on the rim: radars far apart, missiles close to what they cover, the radio on what is left
  const rim = [...tops];
  const take = (score: (p: Spot) => number): Spot | undefined => {
    rim.sort((a, b) => score(a) - score(b));
    return rim.shift();
  };
  const find = (k: SiteKind) => sites.find((s) => s.kind === k);
  (['base', 'depot', 'prison'] as const).forEach((k, i) => {
    const of = find(k)!;
    const p = take((q) => flat(q, of));
    if (p) settle('sam', `SAM site ${'ABC'[i]}`, p, r() * 6.28, true);
  });
  const one = take((p) => -flat(p, home));
  const two = one && take((p) => -flat(p, one));
  if (one && two) {
    const across = Math.abs(one.x - two.x) > Math.abs(one.z - two.z);
    const [a, b] = [one, two].sort((p, q) => (across ? p.x - q.x : p.z - q.z));
    settle('radar', across ? 'West radar' : 'North radar', a, r() * 6.28, true);
    settle('radar', across ? 'East radar' : 'South radar', b, r() * 6.28, true);
  }
  const three = take((p) => -flat(p, home));
  if (three) settle('mast', 'Radio mast', three, r() * 6.28, true);
  const level = (s: Site) => {
    const [c, q] = [Math.cos(s.yaw), Math.sin(s.yaw)];
    if (!s.y) {
      let [sum, n] = [0, 0];
      around(s, Math.max(s.w, s.d) * 0.7, (k) => {
        sum += h[k];
        n++;
      });
      s.y = Math.max(5.5, sum / n);
    }
    around(s, Math.hypot(s.w, s.d) + 26, (k, x, z) => {
      const [dx, dz] = [x - s.x, z - s.z];
      const d = s.kind === 'town' ? Math.hypot(dx, dz) - s.w * 0.8 : Math.hypot(Math.max(0, Math.abs(dx * c - dz * q) - s.w - 3), Math.max(0, Math.abs(dx * q + dz * c) - s.d - 3));
      h[k] = mix(h[k], s.y, smooth(s.high ? 9 : 20, 0, d) * smooth(1, 14, bank.far[k]));
    });
  };
  sites.forEach(level);

  const beside = (by: number): Spot[] => loop.slice(0, -1).map((p, i, l) => {
    const [a, b] = [l[(i + l.length - 1) % l.length], l[(i + 1) % l.length]];
    const yaw = Math.atan2(b.x - a.x, b.z - a.z);
    return { x: p.x + Math.cos(yaw) * by, z: p.z - Math.sin(yaw) * by };
  });

  // ---------- a hidden way in: rock towers between the guns and the open ground ----------
  const towers: { p: Spot; r: number }[] = [];
  const draft = { h, half: HALF, side: SIDE, cell: CELL, edge: EDGE, blocks: [], bridges: [] } as unknown as Zone;
  const land = new Land(draft);
  const keep = [beside(17), beside(-19), ...[...roadTo.values()].map((l) => rounded(l, 1))].map((l) => new Line(l));
  const onWay = (p: Spot) => Math.min(...keep.map((l) => flat(l.place(l.near(p)), p)));
  const tower = (p: Spot, size: number): boolean => {
    if (height(p) > 14 || bank.at(p) < size + 14 || onWay(p) < size + 15 || towers.some((t) => flat(t.p, p) < t.r + size) || sites.some((s) => !s.high && flat(s, p) < Math.hypot(s.w, s.d) + size + 6)) return false;
    const tall = span(27, 34);
    around(p, size + 16, (k, x, z) => {
      const d = Math.hypot(x - p.x, z - p.z) - size + noise(x * 0.06, z * 0.06, S + 1) * 9 + noise(x * 0.15, z * 0.15, S + 2) * 3;
      h[k] = Math.max(h[k], FLOOR + tall * (0.12 * smooth(12, 0, d) + 0.5 * smooth(1.9, -1.9, d) + 0.38 * smooth(1.9, -1.9, d + 6)));
    });
    towers.push({ p, r: size });
    return true;
  };
  for (const s of sites) {
    if (!DEFENDED.includes(s.kind)) continue;
    for (let k = 0; k < 9 && exposure(land, s) > EXPOSED * 0.85; k++)
      for (let i = 0; i < 60; i++) {
        const [a, d] = [r() * 6.283, span(70, 190)];
        if (tower({ x: s.x + Math.sin(a) * d, z: s.z + Math.cos(a) * d }, span(13, 21))) break;
      }
    if (exposure(land, s) > EXPOSED * 1.4) throw new Error(`${s.kind} in plain sight`);
  }
  // Tall rocks up on the plateau: something to look at, and to hide behind
  const spires: Spot[] = [];
  const gulch = new Line(slot);
  const spire = (p: Spot, size: number, beside = false): boolean => {
    const y = height(p);
    if (y < 34 || y > 60 || g.wall.at(p) < size + (beside ? -2 : 9) || flat(gulch.place(gulch.near(p)), p) < size + 36 || Math.max(Math.abs(p.x), Math.abs(p.z)) > EDGE + 60) return false;
    if (sites.some((s) => flat(s, p) < (beside ? Math.max(s.w, s.d) + size + 3 : Math.hypot(s.w, s.d) + size + 10))) return false;
    const tall = beside ? 33 : span(21, 31);
    around(p, size + 12, (k, x, z) => {
      // Never into somebody's yard
      if (beside && sites.some((s) => {
        const [a, b, c, q] = [x - s.x, z - s.z, Math.cos(s.yaw), Math.sin(s.yaw)];
        return Math.abs(a * c - b * q) < s.w + 2 && Math.abs(a * q + b * c) < s.d + 2;
      })) return;
      const d = Math.hypot(x - p.x, z - p.z) - size + noise(x * 0.09, z * 0.09, S + 5) * 5 + noise(x * 0.2, z * 0.2, S + 6) * 2;
      h[k] = Math.max(h[k], y + tall * (0.1 * smooth(9, 0, d) + 0.42 * smooth(1.8, -1.8, d) + 0.3 * smooth(1.8, -1.8, d + 3) + 0.18 * smooth(1.6, -1.6, d + 5.5)));
    });
    return true;
  };
  // One beside each radar and the radio mast, towards the launcher: cover to work in
  const north = launcher(seed);
  for (const s of sites) {
    if (s.kind !== 'mast' && s.kind !== 'radar') continue;
    for (let i = 0; i < 40; i++) {
      const [a, size] = [north + (i % 2 ? 1 : -1) * i * 0.03, 10];
      const d = Math.max(s.w, s.d) + size + 4 + (i >> 3) * 2;
      const p = { x: s.x + Math.sin(a) * d, z: s.z + Math.cos(a) * d };
      if (!spire(p, size, true)) continue;
      spires.push(p);
      break;
    }
  }
  for (let i = 0; i < 5000 && spires.length < 190; i++) {
    const p = { x: span(-1140, 1140), z: span(-1140, 1140) };
    if (spires.some((q) => flat(q, p) < 72) || !spire(p, span(7, 12))) continue;
    spires.push(p);
    // Often with smaller ones beside it
    for (let k = 0, n = (r() * 3) | 0; k < n; k++) {
      const [a, d] = [r() * 6.283, span(15, 26)];
      const q = { x: p.x + Math.sin(a) * d, z: p.z + Math.cos(a) * d };
      if (height(q) < 60) spire(q, span(5, 8));
    }
  }
  // Loose boulders over the main road, on its inner side, away from the railway
  const slides: (Spot & { to: Spot })[] = [];
  const inner = keep[1];
  for (let i = 0; i < 240 && slides.length < 6; i++) {
    const on = inner.place(r() * inner.length);
    if (slides.some((q) => flat(q.to, on) < 420)) continue;
    // `turned` puts +x to the right of the way, and the middle of the loop canyon is on that side
    for (const k of [-27, -29]) {
      const p = turned(on, k, 0);
      if (!tower(p, 10.5)) continue;
      slides.push({ ...p, to: { x: on.x, z: on.z } });
      break;
    }
  }
  // And some just because they look good
  for (let i = 0; i < 500 && towers.length < 26; i++) tower({ x: span(-1000, 1000), z: span(-1000, 1000) }, span(8, 17));

  // ---------- railway and roads ----------
  const roads: Road[] = [];
  const bridges: Bridge[] = [];
  const [roadway, railway, ways] = [new Trace(), new Trace(), new Trace()];
  const pinned: { p: Spot; y: number }[] = [];
  /** Lays a line on the ground every 4 m: straight and level over water, gentle everywhere else. */
  const lay = (points: Spot[], ring: boolean, rail: boolean): { at: Spot[]; y: number[] } => {
    const line = new Line(points);
    const n = Math.round(line.length / 4);
    const at: Spot[] = Array.from({ length: n + 1 }, (_, i) => {
      const { x, z } = line.place((i / n) * line.length);
      return { x, z };
    });
    if (ring) at[n] = { ...at[0] };
    const wet = at.map((p) => bank.at(p) < 9);
    if (wet[0]) throw new Error('starts in the river');
    const fixed = new Map<number, number>();
    for (let i = 1; i < n; i++) {
      if (!wet[i]) continue;
      let e = i;
      while (wet[e + 1]) e++;
      const [a, b] = [at[i - 1], at[Math.min(n, e + 1)]];
      const half = flat(a, b) / 2;
      if (half > 38 || e + 1 >= n) throw new Error('river crossing too long');
      const deck = clamp((height(a) + height(b)) / 2, 6, 8.5);
      const yaw = Math.atan2(-(b.z - a.z), b.x - a.x);
      bridges.push({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, y: deck, yaw, half, ...(rail ? { rail } : {}) });
      for (let k = i - 2; k <= e + 2; k++) {
        if (k >= i && k <= e) at[k] = { x: mix(a.x, b.x, (k - i + 1) / (e - i + 2)), z: mix(a.z, b.z, (k - i + 1) / (e - i + 2)) };
        if (k >= 0 && k <= n) fixed.set(k, deck);
      }
      i = e;
    }
    at.forEach((p, i) => {
      const s = sites.find((q) => !q.high && q.kind !== 'town' && flat(q, p) < Math.max(q.w, q.d) + 6);
      if (s && !rail) fixed.set(i, s.y);
      const on = pinned.find((q) => flat(q.p, p) < 5);
      if (on && !fixed.has(i)) fixed.set(i, on.y);
    });
    let y = at.map((p, i) => fixed.get(i) ?? Math.max(5, height(p)));
    for (let k = 0; k < (rail ? 420 : 160); k++) y = y.map((v, i) => fixed.get(i) ?? (ring || (i && i < n) ? v * 0.4 + (y[i ? i - 1 : n - 1] + y[i < n ? i + 1 : 1]) * 0.3 : v));
    // Not drawn into the river under its own bridge
    let part: (Spot & { v: number })[] = [];
    const flush = () => {
      if (part.length > 1) for (const t of [rail ? railway : roadway, ways]) t.draw(part, 40);
      part = [];
    };
    at.forEach((p, i) => (wet[i] ? flush() : part.push({ ...p, v: y[i] })));
    flush();
    at.forEach((p, i) => pinned.push({ p, y: y[i] }));
    return { at, y };
  };
  const closed = (l: Spot[]) => [...l, { ...l[0] }];
  // The seam lies away from the river and from every side road
  const shift = (l: Spot[]) => {
    let [best, k] = [-1, 0];
    l.forEach((p, i) => {
      const v = Math.min(bank.at(p), 60) + Math.min(60, ...bowls.map((b) => flat(b, p) - b.r));
      if (v > best) [best, k] = [v, i];
    });
    return [...l.slice(k), ...l.slice(0, k)];
  };
  const track = lay(closed(shift(beside(17))), true, true);
  const main = lay(closed(shift(beside(-19))), true, false);
  roads.push({ kind: 'road', points: main.at });
  const onMain = new Line(main.at);
  for (const [s, path] of roadTo) {
    // From the loop road, down the middle of the side canyon, to the gate
    const start = onMain.place(onMain.near(path[0]));
    const inner = new Line(path);
    const stop = s.kind === 'town' ? inner.length : inner.length - s.d - 26;
    const l: Spot[] = [{ x: start.x, z: start.z }];
    for (let d = 46; d < stop - 8; d += 16) l.push(inner.place(d));
    if (s.kind === 'town') l.push({ x: s.x, z: s.z });
    else l.push(turned(s, 0, s.d + 26), turned(s, 0, s.d), turned(s, 0, s.d - 14));
    if (l.some((p) => bank.at(p) < 14)) throw new Error('side road meets the river');
    roads.push({ kind: 'road', points: lay(rounded(l.map(({ x, z }) => ({ x, z })), 2), false, false).at });
  }
  for (let k = 0; k < SIDE * SIDE; k++) {
    const d = ways.far[k];
    if (d > 38) continue;
    const w = smooth(5.5 + clamp(6 + Math.abs(h[k] - ways.val[k]) * 1.7, 8, 32), 5.5, d) * smooth(-1, 6, bank.far[k]);
    h[k] = mix(h[k], ways.val[k], w);
  }

  // ---------- standing things ----------
  const props = new Props().hold('tent', 'crates', 'sandbags', 'barrels', 'water_tower', 'pole');
  const blocks: Block[] = [];
  const units: Unit[] = [];
  const put = (name: string, x: number, y: number, z: number, yaw = 0, s = 1) => props.put(name, x, y, z, yaw, s);
  for (const [s, l] of layouts) build(l, s, { units, blocks, put });
  for (const s of slides) put('boulders', s.x, height(s) - 0.2, s.z, r() * 6.28);
  const solids: { x: number; z: number; r: number }[] = [];
  const stand = (name: string, p: Spot, yaw: number, y = height(p)) => {
    put(name, p.x, y, p.z, yaw);
    const s = SCENERY[name];
    if (!s) return;
    blocks.push({ ...p, w: s[0], d: s[1], yaw, top: y + s[2] });
    solids.push({ ...p, r: Math.hypot(s[0], s[1]) });
  };
  const clearOf = (p: Spot, size: number, gap = 1.5) => !solids.some((s) => flat(s, p) < s.r + size + gap) && bank.at(p) > size + 6 && railway.at(p) > size + 3 && g.wall.at(p) < -size - 9;
  houses(towns, { r, roads, roadway: ways, trackway: new Trace(), solids, bank: (p) => bank.at(p), dry: () => 999, height, bumps, stand, put, clearOf });

  // Checkpoints watch the road bridges
  let posts = 0;
  for (const b of bridges) {
    if (b.rail || posts > 2) continue;
    const p = onMain.place(onMain.near(b) + (b.half + 26) * (r() < 0.5 ? -1 : 1));
    if (sites.some((q) => !q.high && flat(q, p) < Math.max(q.w, q.d) + 30)) continue;
    posts++;
    const c: Site = { kind: 'checkpoint', name: 'Checkpoint', x: p.x, z: p.z, y: height(p), yaw: p.yaw, w: 12, d: 10 };
    sites.push(c);
    put('barrier', p.x, c.y, p.z, p.yaw);
    solids.push({ x: p.x, z: p.z, r: 12 });
    for (const [kind, x, z] of [['trooper', 5, 3], ['trooper', -6, -3], ['pickup', -9, 8]] as const) units.push({ kind, ...turned(c, x, z), yaw: p.yaw + x });
  }

  // ---------- gun posts along the loop, between the railway and the road ----------
  const nests: Spot[] = [];
  for (let i = 0; i < 400 && nests.length < 7; i++) {
    const p = turned(onMain.place(r() * onMain.length), span(12, 24), 0);
    if (flat(p, home) < 420 || nests.some((q) => flat(q, p) < 330) || bank.at(p) < 24 || railway.at(p) < 9 || roadway.at(p) < 9 || height(p) > 13 || bumps(p, 5, 5) > 1.5) continue;
    if (sites.some((s) => !s.high && flat(s, p) < Math.max(s.w, s.d) + 45) || !clearOf(p, 6)) continue;
    nests.push(p);
    const at = { ...p, yaw: r() * 6.28 };
    units.push({ kind: 'flak', ...p, yaw: at.yaw }, { kind: 'trooper', ...turned(at, 5, 2), yaw: 1 }, { kind: 'trooper', ...turned(at, -4, -4), yaw: 4 });
    for (const [x, z, a] of [[0, 4.6, 0], [0, -4.6, Math.PI]]) {
      const q = turned(at, x, z);
      put('sandbags', q.x, height(q), q.z, at.yaw + a);
    }
    solids.push({ ...p, r: 7 });
  }

  // ---------- a ledge halfway up, where the crew came down ----------
  let ledge: Spot | null = null;
  let low = 1e9;
  for (let i = 0; i < 6000; i++) {
    const p = { x: span(-960, 960), z: span(-960, 960) };
    const y = height(p);
    if (y < 15 || y > 32 || flat(p, home) < 700 || sites.some((s) => flat(s, p) < Math.max(s.w, s.d) + 40) || ways.at(p) < 30) continue;
    const w = g.wall.at(p);
    if (w < 8 || w > 34 || bumps(p, 9, 9) > 1.2) continue;
    // In view of the guns, but not on top of them
    const guns = Math.min(...sites.filter((s) => ['sam', 'base', 'prison', 'depot', 'radar'].includes(s.kind)).map((s) => flat(s, p)));
    const v = Math.abs(guns - 150) + r() * 25;
    if (v < low) [low, ledge] = [v, p];
  }
  const crew: Spot[] = [];
  if (ledge) {
    const y = height(ledge);
    sites.push({ kind: 'crash', name: 'Cliff ledge', ...ledge, y, yaw: 0, w: 14, d: 14 });
    put('downed', ledge.x + 3, y, ledge.z - 3, 2.2);
    crew.push({ x: ledge.x - 5, z: ledge.z + 3 }, { x: ledge.x - 6, z: ledge.z + 1 });
  }
  const end = slot[slot.length - 1];
  // Towards the back wall, where the camera sees it best
  const nook = { x: end.x, z: end.z - 6 };
  sites.push({ kind: 'landmark', name: 'Slot canyon', ...nook, y: height(nook), yaw: 0, w: 14, d: 14 });

  const paint = new Uint8Array(SIDE * SIDE * 4);
  const more = new Uint8Array(SIDE * SIDE * 4);
  const objectives: Objective[] = [];
  const add = (job: Objective['job'], name: string, p: Spot | undefined | null) => {
    if (p && objectives.length < 6 && !objectives.some((o) => flat(o, p) < 150)) objectives.push({ job, name, x: p.x, z: p.z });
  };
  const zone: Zone = {
    seed, tries, name: 'Canyon country', half: HALF, cell: CELL, side: SIDE, edge: EDGE, h, paint, more, roads, bridges, rail: { points: track.at, y: track.y }, slides, sites, blocks, units, crew, props: {},
    home: { x: home.x, z: home.z }, anchorage: null, objectives, hard: 1, guns: -0.35, mercy: { aim: 3, lock: 1.4 }, mission: false, faults: [],
  };
  const trip = convoy(zone);
  add('destroy', 'Knock out a radar', find('radar'));
  add('rescue', 'Free the prisoners', find('prison'));
  add('capture', 'Lift out the radio codes', find('mast'));
  add('hunt', 'Stop the convoy', trip?.[Math.floor(trip.length / 2)]);
  add('protect', `Defend ${towns[1]?.name ?? towns[0].name}`, towns[1] ?? towns[0]);
  add('destroy', 'Burn the fuel depot', find('depot'));
  add('destroy', 'Black out the power station', find('power'));
  add('rescue', 'Bring back the downed crew', ledge);

  const finish = () => {
    for (let k = 0; k < SIDE * SIDE; k++) {
      const [x, z] = [(k % SIDE) * CELL - HALF, Math.floor(k / SIDE) * CELL - HALF];
      const [a, b, d] = [roadway.far[k], railway.far[k], bank.far[k]];
      if (a < 8) paint[k * 4] = 255 * smooth(5.2, 3.4, a + noise(x * 0.4, z * 0.4, 5) * 0.7);
      if (b < 6) paint[k * 4 + 1] = 255 * smooth(4.2, 2.4, b + noise(x * 0.3, z * 0.3, 6) * 0.6);
      if (d < 50) paint[k * 4 + 2] = 255 * smooth(26, 5, d + noise(x * 0.07, z * 0.07, 7) * 11);
      if (h[k] > 12) more[k * 4 + 3] = 255;
    }
    for (const s of sites) {
      if (s.kind === 'landmark' || s.kind === 'crash') continue;
      const [c, q] = [Math.cos(s.yaw), Math.sin(s.yaw)];
      around(s, Math.hypot(s.w, s.d) + 20, (k, x, z) => {
        const [dx, dz] = [x - s.x, z - s.z];
        const o = s.kind === 'town' ? Math.hypot(dx, dz) / s.w + noise(x * 0.03, z * 0.03, 9) * 0.35 : Math.max(Math.abs(dx * c - dz * q) / s.w, Math.abs(dx * q + dz * c) / s.d);
        const n = noise(x * 0.12, z * 0.12, 8) * 0.12;
        paint[k * 4 + 3] = Math.max(paint[k * 4 + 3], 255 * (s.kind === 'town' ? 0.75 * smooth(1.05, 0.6, o + n) : smooth(1.12, 0.92, o + n)));
      });
    }
    openSky(h, SIDE, CELL, more);
    for (const road of roads) {
      if (road.kind !== 'road') continue;
      const line = new Line(road.points);
      for (let d = 20; d < line.length; d += 42) {
        const p = line.place(d);
        const at = turned(p, -8.5, 0);
        if (bridges.some((b) => flat(b, p) < b.half + 6) || ways.at(at) < 7 || sites.some((s) => !s.high && flat(s, at) < Math.max(s.w, s.d) + 3) || solids.some((s) => flat(s, at) < s.r)) continue;
        put('pole', at.x, height(at) - 0.1, at.z, p.yaw);
      }
    }
    const taken = new Uint8Array(SIDE * SIDE);
    for (const s of [...solids, ...(ledge ? [{ ...ledge, r: 13 }] : [])]) around(s, s.r, (k, x, z) => { if (Math.hypot(x - s.x, z - s.z) < s.r) taken[k] = 1; });
    const m = 4 * SIDE;
    for (let i = 0; i < 420000; i++) {
      const [x, z] = [(r() - 0.5) * (HALF * 2 - 40), (r() - 0.5) * (HALF * 2 - 40)];
      const k = cell(z) * SIDE + cell(x);
      const y = h[k];
      if (y < 0.5 || taken[k] || paint[k * 4] > 5 || paint[k * 4 + 1] > 5 || paint[k * 4 + 3] > 150) continue;
      const steep = Math.hypot(h[k + 1] - h[k - 1], h[k + SIDE] - h[k - SIDE]) / 4;
      if (steep > 0.5) continue;
      const dice = r();
      const wet = paint[k * 4 + 2] / 255;
      const foot = Math.max(h[k + 4], h[k - 4], h[k + m], h[k - m]) - y > 5;
      if (foot && dice < 0.3) put(`rock_${(r() * 4) | 0}`, x, y - 0.2, z, r() * 6.3, 0.5 + r() * r() * 2.6);
      else if (dice < (y > 30 ? 0.022 : 0.01)) put(`rock_${(r() * 4) | 0}`, x, y - 0.1, z, r() * 6.3, 0.3 + r() * 0.9);
      else if (dice < 0.02 + wet * 0.28 + 0.07 * smooth(0.1, 0.5, noise(x * 0.025, z * 0.025, S))) put(`bush_${r() < 0.3 + wet * 0.5 ? 1 : 0}`, x, y - 0.05, z, r() * 6.3, 0.7 + r());
      else if (wet > 0.4 && y > 1.6 && y < 12 && dice > 0.95) put(`palm_${(r() * 3) | 0}`, x, y - 0.1, z, r() * 6.3, 0.85 + r() * 0.4);
    }
    zone.props = props.done();
  };
  return { zone, finish };
}

/** Makes maps from one seed until one passes every check. */
export function makeCanyon(seed: number, most = 14): Zone {
  let best: ReturnType<typeof attempt> | null = null;
  for (let tries = 0; tries < most; tries++) {
    let made: ReturnType<typeof attempt>;
    try {
      made = attempt(seed, tries);
    } catch (e) {
      if (e instanceof TypeError || e instanceof RangeError) throw e;
      continue;
    }
    made.zone.faults = check(made.zone);
    if (!best || made.zone.faults.length < best.zone.faults.length) best = made;
    if (!made.zone.faults.length) break;
  }
  if (!best) throw new Error(`Seed ${seed} makes no map`);
  best.finish();
  return best.zone;
}
