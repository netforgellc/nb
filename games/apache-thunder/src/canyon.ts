// Zone 2, canyon country: a high plateau, cut open. A loop canyon carries the railway, a river canyon crosses it, and side
// canyons lead to the bases. Radars and missiles stand up on the rim.
import { Line, rounded } from './land';
import { LAYOUTS, build } from './sites';
import { CELL, EDGE, HALF, SIDE, Slow, Trace } from './terrain';
import { flat, mix, noise, rng, rough, smooth, type Spot } from './util';
import { openSky, Props, type Block, type Site, type Unit, type Zone } from './zone';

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
  const spur = (to: Spot, bend = 0.22): Spot[] => {
    const from = loop.reduce((a, b) => (flat(b, to) < flat(a, to) ? b : a));
    const d = flat(from, to);
    const [ux, uz] = [(to.x - from.x) / (d || 1), (to.z - from.z) / (d || 1)];
    const k = (r() < 0.5 ? -1 : 1) * d * bend;
    const mid = (t: number, o: number) => ({ x: mix(from.x, to.x, t) + uz * o, z: mix(from.z, to.z, t) - ux * o });
    return rounded([from, mid(0.3, k), mid(0.7, -k * 0.5), to], 3);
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
    spurs.push(spur(b));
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
    spurs.push(spur(at, 0.12));
  }
  // Towns where the loop widens, far from everything else
  for (let n = 0; n < 2; n++) {
    const p = loop.filter((q) => awayFromRiver(q) > 130 && bowls.every((b) => flat(b, q) > b.r + 210)).sort((a, b) => Math.min(...bowls.map((q) => flat(q, b))) - Math.min(...bowls.map((q) => flat(q, a))))[0];
    if (p) bowls.push({ what: 'town', r: 84, x: p.x, z: p.z });
  }

  const wall = new Trace();
  /** Distances have to be right as far as the widest shelf goes. */
  const REACH = 135;
  const cut = (l: Spot[], half: (s: number) => number) => {
    const line = new Line(l);
    const n = Math.ceil(line.length / 20);
    wall.draw(Array.from({ length: n + 1 }, (_, i) => ({ ...line.place((i / n) * line.length), v: half((i / n) * line.length) })), REACH + 84, true);
  };
  const round = new Line(loop).length;
  cut(loop, (s) => 56 + Math.sin((s / round) * 6.2832 * 5 + S) * 11);
  cut(river, (s) => 62 + noise(s / 160, 1, S + 10) * 16);
  for (const s of spurs) cut(s, () => 42);
  for (const b of bowls) wall.draw([{ x: b.x - 1, z: b.z, v: b.r }, { x: b.x + 1, z: b.z, v: b.r }], REACH + b.r, true);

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
    let a = r() * 6.283;
    const l = [from];
    for (let k = 0; k < 9; k++) {
      a += span(-0.75, 0.75);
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
  narrow.draw([{ ...end, v: 24 }, { x: end.x + 1, z: end.z, v: 24 }], 60, true);
  bowls.push({ what: 'slot', r: 24, ...end });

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

/** Only the land and home so far, for looking around. */
export function makeCanyon(seed: number): Zone {
  const g = ground(seed, 0);
  const { h, bank, loop } = g;
  const r = rng(seed ^ 0x77);
  const S = (r() * 1e6) | 0;
  const at = g.bowls[0];
  const l = LAYOUTS.home[0];
  const height = (x: number, z: number) => h[Math.round((z + HALF) / CELL) * SIDE + Math.round((x + HALF) / CELL)];
  const home: Site = { kind: 'home', name: 'Home base', x: at.x, z: at.z, y: height(at.x, at.z), yaw: 0, w: l.w, d: l.d };
  const [paint, more] = [new Uint8Array(SIDE * SIDE * 4), new Uint8Array(SIDE * SIDE * 4)];
  const props = new Props();
  const [units, blocks]: [Unit[], Block[]] = [[], []];
  const track = new Trace();
  track.draw(loop.map((p) => ({ ...p, v: 0 })), 8);
  for (let k = 0; k < SIDE * SIDE; k++) {
    const [x, z] = [(k % SIDE) * CELL - HALF, Math.floor(k / SIDE) * CELL - HALF];
    if (Math.hypot(Math.max(0, Math.abs(x - home.x) - l.w), Math.max(0, Math.abs(z - home.z) - l.d)) < 4) h[k] = home.y;
    paint[k * 4] = 255 * smooth(5.2, 3.4, track.far[k]);
    paint[k * 4 + 2] = 255 * smooth(26, 5, bank.far[k] + noise(x * 0.07, z * 0.07, 7) * 11);
  }
  openSky(h, SIDE, CELL, more);
  build(l, home, { units, blocks, put: (name, x, y, z, yaw) => props.put(name, x, y, z, yaw) });
  for (let i = 0; i < 260000; i++) {
    const [x, z] = [(r() - 0.5) * (HALF * 2 - 40), (r() - 0.5) * (HALF * 2 - 40)];
    const k = Math.round((z + HALF) / CELL) * SIDE + Math.round((x + HALF) / CELL);
    const y = h[k];
    if (y < 0.8 || paint[k * 4] > 5 || (Math.abs(x - home.x) < l.w + 4 && Math.abs(z - home.z) < l.d + 4)) continue;
    const steep = Math.hypot(h[k + 1] - h[k - 1], h[k + SIDE] - h[k - SIDE]) / 4;
    const foot = Math.max(h[k + 5], h[k - 5], h[k + 5 * SIDE], h[k - 5 * SIDE]) - y > 6;
    const dice = r();
    const wet = paint[k * 4 + 2] / 255;
    if (steep > 0.5) continue;
    if (foot && dice < 0.3) props.put(`rock_${(r() * 4) | 0}`, x, y - 0.2, z, r() * 6.3, 0.5 + r() * r() * 2.6);
    else if (dice < 0.02 + wet * 0.3 + 0.07 * smooth(0.1, 0.5, noise(x * 0.025, z * 0.025, S))) props.put(`bush_${r() < 0.3 + wet * 0.5 ? 1 : 0}`, x, y - 0.05, z, r() * 6.3, 0.7 + r());
    else if (wet > 0.4 && y < 12 && dice > 0.95) props.put(`palm_${(r() * 3) | 0}`, x, y - 0.1, z, r() * 6.3, 0.85 + r() * 0.4);
  }
  return {
    seed, tries: 0, name: 'Canyon country', half: HALF, cell: CELL, side: SIDE, edge: EDGE, h, paint, more, roads: [{ kind: 'road', points: loop }], bridges: [], sites: [home], blocks, units, crew: [], props: props.done(),
    home: { x: home.x, z: home.z }, anchorage: null, objectives: [], mission: false, faults: [],
  };
}
