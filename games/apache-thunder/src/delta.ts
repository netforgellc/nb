// Zone 3, the river delta. High country in the north holds a lake behind a dam. Below it one river fans out into channels
// that run south to the sea, between low fields, villages on mounds and steep limestone hills.
import { check, convoy, DEFENDED, EXPOSED, exposure } from './check';
import { Land, Line, rounded } from './land';
import { Grid, relax, RoadNet, type Shortcut } from './paths';
import { build, LAYOUTS, SCENERY, turned, type Layout } from './sites';
import { houses } from './towns';
import { CELL, EDGE, HALF, SIDE, Slow, Trace } from './terrain';
import { clamp, flat, mix, noise, rng, rough, smooth, type Spot } from './util';
import { openSky, Props, type Block, type Bridge, type Canal, type Objective, type Road, type Site, type SiteKind, type Unit, type Zone } from './zone';

const Q = Math.PI / 2;

/** The lake's surface. The rest of the water lies at 0. */
export const LAKE = 17;
/** How high the water stands once the dam is gone. Fields go under, mounds don't. */
export const FLOOD = 3.4;
/** Fields, and the ground villages and bases stand on. */
const FIELD = 2.1;
export const MOUND = 6;
/** The flat-topped hills under radars and the mast. */
const TABLE = 25;

export interface Channel {
  points: Spot[];
  /** Half its width where it starts and where it ends. */
  from: number;
  to: number;
  /** The channel it leaves, and how far along that one. -1 for the river itself. */
  off: number;
  at: number;
}
export interface Place extends Spot {
  what: 'home' | 'base' | 'town' | 'prison' | 'depot' | 'power' | 'sam' | 'radar' | 'mast';
  r: number;
  y: number;
}
export interface Ground {
  h: Float32Array;
  dam: Spot & { half: number };
  channels: Channel[];
  places: Place[];
  hills: (Spot & { r: number })[];
  /** Distance to the nearest bank. Negative in the water. */
  bank: Trace;
}

export function ground(seed: number, tries: number): Ground {
  const r = rng(seed ^ Math.imul(tries + 1, 0x9e3779b1));
  const S = (r() * 1e6) | 0;
  const span = (a: number, b: number) => a + r() * (b - a);

  // ---------- the dam, and the river below it ----------
  const dam = { x: span(-330, 330), z: -735, half: 58 };
  const sea = (x: number) => 1010 + noise(x / 260, 4, S) * 70 + noise(x / 80, 5, S) * 18;
  /** A winding way from one spot to another. It starts and ends exactly there. */
  const wind = (a: Spot, b: Spot, sway: number, salt: number): Spot[] => {
    const n = Math.max(4, Math.round(flat(a, b) / 70));
    const [ux, uz] = [(b.x - a.x) / flat(a, b), (b.z - a.z) / flat(a, b)];
    let l = Array.from({ length: n + 1 }, (_, i) => {
      const t = i / n;
      const o = (noise(t * n * 0.3, salt, S + 1) * sway + noise(t * n * 0.62, salt + 9, S + 1) * sway * 0.22) * Math.min(1, t * 4, (1 - t) * 4);
      return { x: mix(a.x, b.x, t) + uz * o, z: mix(a.z, b.z, t) - ux * o };
    });
    for (let k = 0; k < 3; k++) l = l.map((p, i) => (i && i < n ? { x: p.x * 0.5 + (l[i - 1].x + l[i + 1].x) * 0.25, z: p.z * 0.5 + (l[i - 1].z + l[i + 1].z) * 0.25 } : p));
    return rounded(l, 2);
  };
  const channels: Channel[] = [];
  const mouth = (x: number) => ({ x, z: HALF + 40 });
  // The river leaves the gorge straight, then wanders to the sea
  const gorge = { x: dam.x, z: -500 };
  const main = [{ x: dam.x, z: dam.z }, { x: dam.x, z: dam.z + 60 }, ...wind(gorge, mouth(clamp(dam.x * 0.4 + span(-140, 140), -300, 300)), 150, 1)];
  channels.push({ points: main, from: 23, to: 25, off: -1, at: 0 });
  const branch = (off: number, share: number, to: Spot, from: number, end: number, sway: number) => {
    const line = new Line(channels[off].points);
    const at = line.length * share;
    channels.push({ points: wind(line.place(at), to, sway, channels.length * 7 + 3), from, to: end, off, at });
  };
  // One big arm each way, and each of those splits again
  branch(0, 0.21, mouth(-span(700, 800)), 17, 22, 130);
  branch(0, 0.28, mouth(span(700, 800)), 17, 22, 130);
  branch(1, span(0.36, 0.44), { x: -HALF - 40, z: span(260, 560) }, 13, 16, 90);
  branch(2, span(0.36, 0.44), { x: HALF + 40, z: span(260, 560) }, 13, 16, 90);
  // Cross channels, so that boats can come round behind you
  const join = (a: number, sa: number, b: number, sb: number) => {
    const p = new Line(channels[a].points);
    const q = new Line(channels[b].points);
    channels.push({ points: wind(p.place(p.length * sa), q.place(q.length * sb), 50, channels.length * 7 + 3), from: 12, to: 12, off: a, at: p.length * sa });
  };
  join(0, span(0.5, 0.58), 1, span(0.62, 0.72));
  join(0, span(0.62, 0.72), 2, span(0.66, 0.78));

  const bank = new Trace();
  channels.forEach((c, i) => {
    const line = new Line(c.points);
    const n = Math.ceil(line.length / 16);
    bank.sweep(Array.from({ length: n + 1 }, (_, k) => {
      const s = (k / n) * line.length;
      return { ...line.place(s), v: mix(c.from, c.to, k / n) + noise(s / 90, i, S + 2) * 3 };
    }), 130);
  });

  // The pool at the foot of the dam
  bank.sweep([{ x: dam.x, z: dam.z, v: 48 }, { x: dam.x, z: dam.z + 34, v: 45 }, { x: dam.x, z: dam.z + 84, v: 20 }], 130);

  // ---------- places ----------
  const places: Place[] = [];
  const front = (x: number) => -575 + 150 * smooth(260, 900, Math.abs(x - dam.x)) + noise(x / 240, 2, S + 3) * 120 * smooth(90, 260, Math.abs(x - dam.x)) + noise(x / 80, 3, S + 3) * 34;
  const seek = (what: Place['what'], size: number, y: number, z: [number, number], gap: number, score: (p: Spot) => number) => {
    let [low, at]: [number, Spot | null] = [1e9, null];
    for (let i = 0; i < 900; i++) {
      const p = { x: span(-960, 960), z: span(...z) };
      if (bank.at(p) < size + 20 || p.z > sea(p.x) - size - 60 || p.z < front(p.x) + size + 50 || places.some((q) => flat(q, p) < q.r + size + gap)) continue;
      const v = score(p);
      if (v < low) [low, at] = [v, p];
    }
    if (!at) throw new Error(`no room for the ${what}`);
    places.push({ what, r: size, y, ...at });
  };
  const river = new Line(main);
  const fromRiver = (p: Spot) => flat(river.place(river.near(p)), p);
  // The main base lies low beside the river, right in the way of what will come down it
  seek('base', 62, 2.7, [-330, 60], 0, (p) => fromRiver(p) + Math.abs(p.z + 130) * 0.3 + r() * 40);
  const base = places[0];
  // The big town is over on one side of the dam's valley. Its own channel can be shut off
  seek('town', 84, MOUND, [-330, 260], 160, (p) => Math.abs(fromRiver(p) - 420) * 0.6 + bank.at(p) * 0.8 + r() * 40);
  seek('home', 56, MOUND + 0.5, [560, 900], 260, (p) => -flat(p, base) * 0.6 - Math.abs(p.x) * 0.3 + r() * 60);
  const apart = (p: Spot) => -Math.min(...places.map((q) => flat(q, p) - q.r), 520) + r() * 70;
  seek('town', 62, MOUND, [100, 900], 190, (p) => apart(p) + bank.at(p) * 1.2);
  seek('town', 58, MOUND, [-300, 900], 170, (p) => apart(p) + bank.at(p) * 1.2);
  seek('prison', 44, MOUND, [-300, 800], 130, apart);
  seek('depot', 46, MOUND, [-200, 850], 130, apart);
  seek('power', 42, MOUND, [-350, 500], 120, apart);
  // Missiles close to what they cover, radars and the radio mast on flat-topped hills
  const by = (k: Place['what']) => places.find((p) => p.what === k)!;
  for (const k of ['base', 'depot', 'prison'] as const) seek('sam', 30, MOUND, [-420, 900], 45, (p) => Math.abs(flat(p, by(k)) - 215) + Math.max(0, 480 - flat(p, by('home'))) + r() * 20);
  seek('radar', 24, TABLE, [-380, 850], 60, (p) => -flat(p, by('home')) * 0.4 + r() * 200);
  seek('radar', 24, TABLE, [-380, 850], 60, (p) => -flat(p, places[places.length - 1]) * 0.6 + Math.max(0, 600 - flat(p, by('home'))) + r() * 80);
  seek('mast', 22, TABLE, [-380, 850], 60, (p) => apart(p) + Math.max(0, 600 - flat(p, by('home'))));

  // ---------- limestone hills: tall, steep, alone or in rows ----------
  const hills: (Spot & { r: number })[] = [];
  const hill = (p: Spot, size: number) => {
    if (bank.at(p) < size + 12 || p.z > sea(p.x) - 30 || p.z < front(p.x) + size || hills.some((q) => flat(q, p) < (q.r + size) * 0.72) || places.some((q) => flat(q, p) < q.r + size + 16)) return false;
    hills.push({ ...p, r: size });
    return true;
  };
  for (let i = 0; i < 1500 && hills.length < 118; i++) {
    let p = { x: span(-1150, 1150), z: span(-560, 980) };
    if (noise(p.x / 340, p.z / 340, S + 4) < -0.12) continue;
    let way = r() * 6.283;
    for (let k = 0, n = 1 + ((r() * 8) | 0); k < n; k++) {
      const size = span(13, 30);
      if (!hill(p, size)) break;
      way += span(-0.6, 0.6);
      p = { x: p.x + Math.sin(way) * size * 1.7, z: p.z + Math.cos(way) * size * 1.7 };
    }
  }

  // ---------- the land ----------
  const swell = new Slow((x, z) => rough(x * 0.0052, z * 0.0052, S + 5));
  const ragged = new Slow((x, z) => rough(x * 0.022, z * 0.022, S + 6));
  const rise = new Slow((x, z) => {
    const o = Math.abs(x - mix(dam.x, 0, smooth(-500, 600, z)));
    return 3.1 * smooth(-0.5, 0.6, noise(x / 210, z / 210, S + 13) + noise(x / 75, z / 75, S + 15) * 0.25 + (o - 520) / 620);
  });
  const h = new Float32Array(SIDE * SIDE);
  const valley = new Trace();
  valley.sweep([{ x: dam.x, z: dam.z - 20, v: 54 }, { x: dam.x, z: dam.z + 50, v: 52 }, { x: dam.x, z: -560, v: 46 }, { x: dam.x, z: -430, v: 90 }], 120);
  // The lake: a wide middle with arms reaching into the hills
  const lake = new Trace();
  const middle = { x: dam.x + span(-60, 60), z: -960 };
  lake.sweep([{ x: dam.x, z: dam.z - 10, v: 42 }, { x: dam.x, z: -815, v: 110 }, { ...middle, v: 165 }, { x: middle.x + span(-80, 80), z: -HALF - 60, v: 120 }], 120);
  // Side valleys that run out into the fields
  const side = new Trace();
  const valleys: number[] = [];
  for (let i = 0, n = 0; i < 60 && n < 4; i++) {
    const x = span(-1050, 1050);
    const deep = span(150, 280);
    const a = { x, z: front(x) + 50 };
    // Never as far back as the dam, or the lake would run out through it
    const b = { x: x + (r() < 0.5 ? -1 : 1) * span(90, 230), z: Math.max(dam.z + 52, front(x) - deep) };
    if (Math.abs(x - dam.x) < 200 || (Math.abs(b.x - middle.x) < 640 && b.z < -720) || Math.abs(b.x - dam.x) < 200 || valleys.some((v) => Math.abs(v - x) < 300)) continue;
    valleys.push(x);
    n++;
    const l = new Line(wind(a, b, 110, 60 + n));
    side.sweep(Array.from({ length: 16 }, (_, k) => ({ ...l.place((k / 15) * l.length), v: mix(78, 24, k / 15) })), 60);
  }
  for (const k of [-1, 1]) for (const [far, wide] of [[span(380, 470), 78], [span(300, 400), 48]] as const) {
    const l = new Line(wind({ x: middle.x + k * 80, z: middle.z }, { x: middle.x + k * far, z: middle.z + (wide > 60 ? span(-20, 60) : span(-190, -120)) }, 110, 40 + k * 3 + wide));
    lake.sweep(Array.from({ length: 16 }, (_, i) => ({ ...l.place((i / 15) * l.length), v: mix(wide, 20, i / 15) + noise(i * 0.6, k, S + 14) * 14 })), 120);
  }

  for (let j = 0; j < SIDE; j++)
    for (let i = 0; i < SIDE; i++) {
      const [x, z, k] = [i * CELL - HALF, j * CELL - HALF, j * SIDE + i];
      const fine = noise(x * 0.075, z * 0.075, S + 7);
      const wob = ragged.at(x, z) * 9 + fine * 3;
      const d = bank.far[k];
      // Rivers build their own banks: a low rise along the water, then fields lying lower
      let y = FIELD - 0.2 + rise.at(x, z) + swell.at(x, z) * 0.5 + noise(x * 0.1, z * 0.1, S + 8) * 0.14 + 1.7 * smooth(1, 9, d) * smooth(38, 14, d + wob * 0.6);
      // The sea
      const s = sea(x) - z + fine * 4;
      if (s < 60) y = mix(-Math.min(6, 0.4 + Math.max(0, -s) * 0.06), y, smooth(-4, 46, s));
      // High country, in two steps
      const up = front(x) - z + wob;
      if (up > -40) y = mix(y, 27 + swell.at(x, z) * 6 + fine * 0.4, 0.12 * smooth(-40, 0, up) + 0.48 * smooth(-2, 2, up) + 0.4 * smooth(-2, 2, up - 13 - 20 * smooth(-0.2, 0.4, noise(x / 130, z / 130, S + 9))));
      const v = side.far[k] + wob * 0.7;
      if (v < 30 && z < -300) y = Math.min(y, mix(5.5, Math.max(y, 5.5), 0.5 * smooth(-3, 3, v) + 0.5 * smooth(-3, 3, v - 11)));
      // The gorge below the dam
      const g = valley.far[k] + wob * 0.6;
      if (z > dam.z && g < 30) y = Math.min(y, mix(FIELD + 1.2, Math.max(y, FIELD + 1.2), 0.55 * smooth(-2, 2, g) + 0.45 * smooth(-2, 2, g - 8)));
      if (z <= dam.z) {
        const e = lake.far[k] + wob;
        // Its shore stays above the water all the way round
        if (e < 60) y = mix(LAKE - 7, Math.max(y, LAKE + 4), smooth(-22, 12, e));
      }
      h[k] = z > dam.z ? Math.min(y, mix(-3.4, Math.max(y, 0.1), smooth(-4, 7.5, d + fine * 2))) : y;
    }
  const cell = (v: number) => clamp(Math.round((v + HALF) / CELL), 0, SIDE - 1);
  const around = (p: Spot, far: number, f: (k: number, x: number, z: number) => void) => {
    for (let j = cell(p.z - far); j <= cell(p.z + far); j++) for (let i = cell(p.x - far); i <= cell(p.x + far); i++) f(j * SIDE + i, i * CELL - HALF, j * CELL - HALF);
  };
  for (const p of places) around(p, p.r + 34, (k, x, z) => {
    h[k] = mix(h[k], p.y, smooth(p.r + (p.y === TABLE ? 8 : 26), p.r, Math.hypot(x - p.x, z - p.z) + noise(x * 0.05, z * 0.05, S + 10) * 5) * smooth(1, 12, bank.far[k]));
  });
  for (const p of hills) {
    const tall = span(20, 36) * mix(0.75, 1.1, (p.r - 13) / 17);
    around(p, p.r + 16, (k, x, z) => {
      const d = Math.hypot(x - p.x, z - p.z) - p.r + noise(x * 0.06, z * 0.06, S + 11) * 9 + noise(x * 0.15, z * 0.15, S + 12) * 3;
      // Sheer sides and a rounded head
      const up = 0.1 * smooth(12, 0, d) + 0.5 * smooth(2, -2.4, d) + 0.25 * smooth(0, -7, d) + 0.15 * smooth(-4, -p.r, d);
      if (bank.far[k] > 4) h[k] = Math.max(h[k], FIELD + tall * up);
    });
  }
  return { h, dam, channels, places, hills, bank };
}

const SYLLABLES = [['Ban', 'Nam', 'Kho', 'Pak', 'Tha', 'Mae', 'Lum', 'Sao'], [' Lai', ' Rin', ' Moa', ' Tien', ' Vang', ' Song', ' Khet']];
const NAMES = { home: 'Home base', base: 'Main base', prison: 'Prison camp', depot: 'Fuel depot', power: 'Power station', mast: 'Radio mast' };
const DECK = 5.8;

/** Everything on the ground. `finish` paints it and scatters plants, once the map has passed its checks. */
export function attempt(seed: number, tries: number): { zone: Zone; finish: () => void } {
  const g = ground(seed, tries);
  const { h, dam, channels, places, bank } = g;
  const r = rng(seed ^ Math.imul(tries + 1, 0x51f15e35));
  const S = (r() * 1e6) | 0;
  const span = (a: number, b: number) => a + r() * (b - a);
  const pick = <T>(l: T[]): T => l[(r() * l.length) | 0];
  const cell = (v: number) => clamp(Math.round((v + HALF) / CELL), 0, SIDE - 1);
  const height = (p: Spot) => h[cell(p.z) * SIDE + cell(p.x)];
  const around = (p: Spot, far: number, f: (k: number, x: number, z: number) => void) => {
    for (let j = cell(p.z - far); j <= cell(p.z + far); j++) for (let i = cell(p.x - far); i <= cell(p.x + far); i++) f(j * SIDE + i, i * CELL - HALF, j * CELL - HALF);
  };
  const bumps = (p: Spot, w: number, q: number) => {
    let [lo, hi] = [99, -99];
    for (let a = -1; a <= 1; a += 0.5) for (let b = -1; b <= 1; b += 0.5) {
      const y = height({ x: p.x + a * w, z: p.z + b * q });
      [lo, hi] = [Math.min(lo, y), Math.max(hi, y)];
    }
    return hi - lo;
  };

  // ---------- places ----------
  const sites: Site[] = [];
  const towns: Site[] = [];
  const layouts = new Map<Site, Layout>();
  const middle = { x: 0, z: 150 };
  let sams = 0;
  const radars: Site[] = [];
  for (const p of places) {
    if (p.what === 'town') {
      let name = pick(SYLLABLES[0]) + pick(SYLLABLES[1]);
      while (towns.some((q) => q.name === name)) name = pick(SYLLABLES[0]) + pick(SYLLABLES[1]);
      const s: Site = { kind: 'town', name, x: p.x, z: p.z, y: p.y, yaw: 0, w: p.r * 0.86, d: p.r * 0.86 };
      towns.push(s);
      sites.push(s);
      continue;
    }
    const high = p.y === TABLE;
    const l = pick(LAYOUTS[p.what]);
    // Gates look towards the middle of the map, where the roads are
    const yaw = high ? r() * 6.28 : Math.round(Math.atan2(middle.x - p.x, middle.z - p.z) / Q) * Q + span(-0.12, 0.12);
    const name = p.what === 'sam' ? `SAM site ${'ABC'[sams++]}` : p.what === 'radar' ? 'Radar' : NAMES[p.what];
    const s: Site = { kind: p.what, name, x: p.x, z: p.z, y: p.y, yaw, w: l.w, d: l.d, ...(high ? { high } : {}) };
    if (p.what === 'radar') radars.push(s);
    layouts.set(s, l);
    sites.push(s);
  }
  const across = Math.abs(radars[0].x - radars[1].x) > Math.abs(radars[0].z - radars[1].z);
  radars.sort((a, b) => (across ? a.x - b.x : a.z - b.z));
  [radars[0].name, radars[1].name] = across ? ['West radar', 'East radar'] : ['North radar', 'South radar'];
  const home = sites.find((s) => s.kind === 'home')!;
  const yard = (s: Site, soft: number, hard: number) => {
    if (s.kind === 'town') return;
    const [c, q] = [Math.cos(s.yaw), Math.sin(s.yaw)];
    around(s, Math.hypot(s.w, s.d) + soft + 4, (k, x, z) => {
      const [dx, dz] = [x - s.x, z - s.z];
      const o = Math.hypot(Math.max(0, Math.abs(dx * c - dz * q) - s.w - hard), Math.max(0, Math.abs(dx * q + dz * c) - s.d - hard));
      h[k] = mix(h[k], s.y, smooth(s.high ? 7 : soft, 0, o) * smooth(1, 12, bank.far[k]));
    });
  };
  sites.forEach((s) => yard(s, 20, 3));

  // ---------- roads: along the ground, and over the channels where a bridge fits ----------
  const grid = new Grid(HALF, 12);
  const base = new Float32Array(grid.size);
  const inYard = (p: Spot, s: Site, gap: number) => {
    const [dx, dz, c, q] = [p.x - s.x, p.z - s.z, Math.cos(s.yaw), Math.sin(s.yaw)];
    return Math.abs(dx * c - dz * q) < s.w + gap && Math.abs(dx * q + dz * c) < s.d + gap;
  };
  for (let k = 0; k < grid.size; k++) {
    const p = grid.spot(k);
    const y = height(p);
    let steep = 0;
    for (const [a, b] of [[10, 0], [-10, 0], [0, 10], [0, -10]]) steep = Math.max(steep, Math.abs(height({ x: p.x + a, z: p.z + b }) - y) / 10);
    const shut = bank.at(p) < 14 || y < 1.2 || y > 11 || p.z < -470 || sites.some((s) => s.kind !== 'town' && inYard(p, s, 12));
    base[k] = shut ? Infinity : 12 * (1 + 60 * steep * steep + noise(p.x / 90, p.z / 90, S + 30) * 0.3 + smooth(4, 2, y) * 0.6);
  }
  const shortcuts = new Map<number, Shortcut[]>();
  const spans: { mid: Spot; yaw: number; half: number; used: boolean; from: number; to: number }[] = [];
  for (const c of channels) {
    const line = new Line(c.points);
    for (let s = 70; s < line.length - 60; s += 12) {
      const [a, p, b] = [line.place(s - 22), line.place(s), line.place(s + 22)];
      if (Math.hypot((a.x + b.x) / 2 - p.x, (a.z + b.z) / 2 - p.z) > 5 || p.z < -430 || p.z > 930 || Math.abs(p.x) > 1080) continue;
      const way = Math.atan2(b.x - a.x, b.z - a.z);
      const [nx, nz] = [Math.cos(way), -Math.sin(way)];
      const end = (k: number, q: number) => ({ x: p.x + nx * k * q, z: p.z + nz * k * q });
      let half = 12;
      while (half < 39 && Math.min(bank.at(end(-1, half)), bank.at(end(1, half))) < 9) half++;
      if (half > 38) continue;
      const ends = [end(-1, half + 24), end(-1, half + 6), end(1, half + 6), end(1, half + 24)];
      if (ends.some((e) => !Number.isFinite(base[grid.at(e)]) || bank.at(e) < 13)) continue;
      const [from, to] = [grid.at(ends[0]), grid.at(ends[3])];
      if (from === to || spans.some((q) => (q.from === from && q.to === to) || (q.from === to && q.to === from))) continue;
      spans.push({ mid: { x: p.x, z: p.z }, yaw: Math.atan2(-nz, nx), half, used: false, from, to });
      const through = [ends[0], end(-1, half), end(1, half), ends[3]];
      for (const [x, y, t] of [[from, to, through], [to, from, [...through].reverse()]] as const) shortcuts.set(x, [...(shortcuts.get(x) ?? []), { to: y, cost: 260, through: [...t] }]);
    }
  }
  const roads: Road[] = [];
  const bridges: Bridge[] = [];
  const onNet = new Uint8Array(grid.size);
  const nearBridge = (p: Spot, q: number) => bridges.some((b) => flat(b, p) < b.half + q);
  const onto = (p: Spot): Spot => {
    let [low, at] = [1e9, p];
    for (const q of roads) for (const a of q.points) {
      const f = flat(a, p);
      if (f < low && !nearBridge(a, 12)) [low, at] = [f, a];
    }
    return at;
  };
  const lay = (kind: Road['kind'], found: ReturnType<Grid['route']>, lead: Spot[], tail: Spot[] | 'net') => {
    if (!found) throw new Error('no road');
    const fixed = new Set<Spot>(lead);
    const l = [...lead];
    found.nodes.forEach((k, i) => {
      const cut = found.via[i];
      if (!cut) {
        if (i || !lead.length) l.push(grid.spot(k));
        return;
      }
      if (!fixed.has(l[l.length - 1])) l.pop();
      for (const p of cut.through) {
        const q = { ...p };
        fixed.add(q);
        l.push(q);
      }
      const was = found.nodes[i - 1];
      const s = spans.find((b) => (b.from === k && b.to === was) || (b.to === k && b.from === was))!;
      if (!s.used) bridges.push({ ...s.mid, y: DECK, yaw: s.yaw, half: s.half });
      s.used = true;
    });
    const last = l[l.length - 1];
    if (l.length > 2 && !fixed.has(last)) l.pop();
    for (const p of tail === 'net' ? [onto(last)] : tail) {
      const q = { ...p };
      fixed.add(q);
      l.push(q);
    }
    const points = rounded(relax(l, fixed), 2);
    roads.push({ kind, points });
    const line = new Line(points);
    for (let s = 0; s < line.length; s += 6) if (!nearBridge(line.place(s), 30)) onNet[grid.at(line.place(s))] = 1;
  };
  const gate = (s: Site): Spot[] => (s.kind === 'town' ? [{ x: s.x, z: s.z }] : [turned(s, 0, s.d - 14), turned(s, 0, s.d), turned(s, 0, s.d + 26)]);
  const open = (p: Spot): number => {
    let [low, k] = [1e9, grid.at(p)];
    if (Number.isFinite(base[k])) return k;
    around(p, 60, (_, x, z) => {
      const q = grid.at({ x, z });
      const f = flat(grid.spot(q), p);
      if (f < low && Number.isFinite(base[q])) [low, k] = [f, q];
    });
    return k;
  };
  const start = (s: Site) => [open(gate(s)[gate(s).length - 1])];
  // The big town and home first, then everything else, the nearest first
  const goal = start(towns[0])[0];
  lay('road', grid.route(start(home), (k) => k === goal, base, shortcuts), gate(home), gate(towns[0]));
  const rest = sites.filter((s) => s !== home && s !== towns[0] && !s.high).sort((a, b) => flat(a, towns[0]) - flat(b, towns[0]));
  for (const s of rest) lay(s.kind === 'sam' || s.kind === 'prison' ? 'track' : 'road', grid.route(start(s), (k) => onNet[k] === 1, base, shortcuts), gate(s), 'net');
  // Ways round, so that one lost bridge doesn't cut the map in two
  const hubs = sites.filter((s) => ['town', 'base', 'depot', 'power', 'home'].includes(s.kind));
  const pairs = hubs.flatMap((a, i) => hubs.slice(i + 1).map((b) => [a, b] as const)).sort((p, q) => flat(...p) - flat(...q));
  let loops = 0;
  for (const [a, b] of pairs) {
    if (loops >= 4 || flat(a, b) > 1100) break;
    const net = new RoadNet(roads);
    if (net.from(net.near(a)).far[net.near(b)] < flat(a, b) * 1.7 + 160) continue;
    const to = start(b)[0];
    const found = grid.route(start(a), (k) => k === to, base.map((c, k) => (onNet[k] ? c * 0.45 : c)), shortcuts);
    if (!found) continue;
    // Only the longest stretch that is new
    let [from, best, len] = [-1, -1, 0];
    found.nodes.forEach((k, i) => {
      if (onNet[k]) from = i;
      else if (i - from > len && found.nodes.slice(i).some((q) => onNet[q])) [best, len] = [from, i - from];
    });
    if (best < 0 || len < 12) continue;
    const till = found.nodes.findIndex((k, i) => i > best && onNet[k]);
    if (till < 0) continue;
    const part = { nodes: found.nodes.slice(best, till + 1), via: found.via.slice(best, till + 1), cost: 0 };
    part.via[0] = null;
    const p = onto(grid.spot(part.nodes[0]));
    if (flat(p, grid.spot(part.nodes[0])) > 30) continue;
    lay('road', part, [{ ...p }], 'net');
    loops++;
  }

  // ---------- roads on the ground: on low banks through the fields ----------
  const [roadway, trackway] = [new Trace(), new Trace()];
  const done: (Spot & { y: number })[] = [];
  for (const road of roads) {
    const line = new Line(road.points);
    const n = Math.max(2, Math.round(line.length / 4));
    const at = Array.from({ length: n + 1 }, (_, i) => line.place((i / n) * line.length));
    const pins = new Map<number, number>();
    at.forEach((p, i) => {
      const s = sites.find((q) => q.kind !== 'town' && !q.high && inYard(p, q, 3));
      if (s) pins.set(i, s.y);
      if ((i === 0 || i === n) && !pins.has(i)) {
        const j = done.find((q) => flat(q, p) < 5);
        if (j) pins.set(i, j.y);
      }
      if (nearBridge(p, 7)) pins.set(i, DECK);
    });
    let y = at.map((p, i) => pins.get(i) ?? Math.max(2.7, height(p) + 0.3));
    for (let k = 0; k < 260; k++) y = y.map((v, i) => pins.get(i) ?? (i && i < n ? v * 0.4 + (y[i - 1] + y[i + 1]) * 0.3 : v));
    let part: (Spot & { v: number })[] = [];
    const flush = () => {
      if (part.length > 1) (road.kind === 'road' ? roadway : trackway).draw(part, 40);
      part = [];
    };
    at.forEach((p, i) => (bridges.some((b) => flat(b, p) < b.half - 1) ? flush() : part.push({ x: p.x, z: p.z, v: y[i] })));
    flush();
    at.forEach((p, i) => done.push({ x: p.x, z: p.z, y: y[i] }));
  }
  for (let k = 0; k < SIDE * SIDE; k++) {
    const [a, b] = [roadway.far[k], trackway.far[k]];
    if (a > 38 && b > 38) continue;
    const [f, y, wide] = a < b + 3 ? [a, roadway.val[k], 6] : [b, trackway.val[k], 4.4];
    h[k] = mix(h[k], y, smooth(wide + clamp(4 + Math.abs(h[k] - y) * 1.9, 6, 32), wide, f) * smooth(-1, 6, bank.far[k]));
  }
  sites.forEach((s) => yard(s, 5, 1));

  // ---------- a hidden way in: more limestone between the guns and the fields ----------
  const ways = (p: Spot) => Math.min(roadway.at(p), trackway.at(p));
  const land = new Land({ h, half: HALF, side: SIDE, cell: CELL, edge: EDGE, blocks: [], bridges: [], lake: { ...dam, y: LAKE, flood: FLOOD } } as unknown as Zone);
  const crag = (p: Spot, size: number) => {
    if (bank.at(p) < size + 12 || ways(p) < size + 14 || p.z < -520 || sites.some((s) => flat(s, p) < (s.kind === 'town' || s.high ? Math.max(s.w, s.d) + 10 : Math.hypot(s.w, s.d)) + size + 4)) return false;
    const tall = span(24, 33);
    around(p, size + 14, (k, x, z) => {
      const f = Math.hypot(x - p.x, z - p.z) - size + noise(x * 0.06, z * 0.06, S + 1) * 8 + noise(x * 0.15, z * 0.15, S + 2) * 3;
      h[k] = Math.max(h[k], 2 + tall * (0.1 * smooth(12, 0, f) + 0.55 * smooth(2, -2.4, f) + 0.25 * smooth(0, -7, f) + 0.1 * smooth(-4, -size, f)));
    });
    return true;
  };
  for (const s of sites) {
    if (!DEFENDED.includes(s.kind)) continue;
    for (let k = 0; k < 14 && exposure(land, s) > EXPOSED * 0.85; k++)
      for (let i = 0; i < 60; i++) {
        const [a, f] = [r() * 6.283, span(75, 185)];
        if (crag({ x: s.x + Math.sin(a) * f, z: s.z + Math.cos(a) * f }, span(13, 22))) break;
      }
    if (exposure(land, s) > EXPOSED * 1.3) throw new Error(`${s.kind} in plain sight`);
  }

  // ---------- standing things ----------
  const props = new Props();
  const blocks: Block[] = [];
  const units: Unit[] = [];
  const put = (name: string, x: number, y: number, z: number, yaw = 0, s = 1) => props.put(name, x, y, z, yaw, s);
  for (const [s, l] of layouts) build(l, s, { units, blocks, put });
  blocks.push({ x: dam.x, z: dam.z + 5, w: 74, d: 5, yaw: 0, top: 21 });
  const solids: { x: number; z: number; r: number }[] = [];
  const stand = (name: string, p: Spot, yaw: number, y = height(p)) => {
    put(name, p.x, y, p.z, yaw);
    const s = SCENERY[name];
    if (!s) return;
    blocks.push({ ...p, w: s[0], d: s[1], yaw, top: y + s[2] });
    solids.push({ ...p, r: Math.hypot(s[0], s[1]) });
  };
  const clearOf = (p: Spot, size: number, gap = 1.5) => !solids.some((s) => flat(s, p) < s.r + size + gap) && bank.at(p) > size + 6 && height(p) > FLOOD + 0.6 && height(p) < 12;
  let posts = 0;
  for (const b of bridges) {
    const road = roads.find((q) => q.kind === 'road' && q.points.some((p) => flat(p, b) < 12));
    if (!road || posts > 3) continue;
    const line = new Line(road.points);
    const s = line.near(b) + (b.half + 26) * (r() < 0.5 ? -1 : 1);
    if (s < 10 || s > line.length - 10) continue;
    const p = line.place(s);
    if (sites.some((q) => flat(q, p) < Math.max(q.w, q.d) + 30) || bank.at(p) < 14) continue;
    posts++;
    const c: Site = { kind: 'checkpoint', name: 'Checkpoint', x: p.x, z: p.z, y: height(p), yaw: p.yaw, w: 12, d: 10 };
    sites.push(c);
    put('barrier', p.x, c.y, p.z, p.yaw);
    solids.push({ x: p.x, z: p.z, r: 12 });
    for (const [kind, x, z] of [['trooper', 5, 3], ['trooper', -6, -3], ['pickup', -9, 8]] as const) if (bank.at(turned(c, x, z)) > 5) units.push({ kind, ...turned(c, x, z), yaw: p.yaw + x });
  }
  houses(towns, { r, roads, roadway, trackway, solids, bank: (p) => bank.at(p), dry: () => 999, height, bumps, stand, put, clearOf, homes: ['hut_0', 'hut_1', 'hut_2', 'hut_3'] });

  // ---------- the flood gate above the big town ----------
  const gates: (Spot & { yaw: number; half: number; town: Spot & { r: number }; v: number })[] = [];
  const town = { x: towns[0].x, z: towns[0].z, r: places.find((p) => p.what === 'town')!.r };
  channels.forEach((c, i) => {
    const line = new Line(c.points);
    const by = line.near(town);
    if (!i || flat(line.place(by), town) > town.r + 150) return;
    for (let s = Math.max(50, by - 330); s < by - 50; s += 8) {
      const [a, p, b] = [line.place(s - 14), line.place(s), line.place(s + 14)];
      if (Math.hypot((a.x + b.x) / 2 - p.x, (a.z + b.z) / 2 - p.z) > 3 || flat(p, town) < town.r + 14 || Math.abs(p.x) > EDGE - 60 || nearBridge(p, 26) || solids.some((q) => flat(q, p) < q.r + 24)) continue;
      const way = Math.atan2(b.x - a.x, b.z - a.z);
      const end = (k: number, q: number) => ({ x: p.x + Math.cos(way) * k * q, z: p.z - Math.sin(way) * k * q });
      let half = 12;
      while (half < 30 && Math.min(bank.at(end(-1, half)), bank.at(end(1, half))) < 5) half++;
      if (half > 29 || sites.some((q) => q !== towns[0] && flat(q, p) < Math.hypot(q.w, q.d) + 30)) continue;
      gates.push({ x: p.x, z: p.z, yaw: way, half, town, v: half * 3 + Math.abs(by - s - 170) * 0.3 + flat(line.place(by), town) });
    }
  });
  if (!gates.length) throw new Error('no room for the flood gate');
  const { v: _, ...floodgate } = gates.sort((a, b) => a.v - b.v)[0];
  blocks.push({ x: floodgate.x, z: floodgate.z, w: floodgate.half, d: 3, yaw: floodgate.yaw, top: 17.6 });
  solids.push({ x: floodgate.x, z: floodgate.z, r: floodgate.half + 6 });

  // ---------- who is on the water ----------
  // The river and the cross channels are the gunboats'. One arm is full of fishermen, the other has guns in its reeds
  const busy = r() < 0.5 ? 1 : 2;
  const part = (i: number): Canal['part'] => (i === busy || i === busy + 2 ? 'mixed' : i === 3 - busy || i === 5 - busy ? 'ambush' : 'patrol');
  const canals: Canal[] = channels.map((c, i) => ({ part: part(i), points: c.points.filter((p) => Math.abs(p.x) < EDGE - 20 && p.z < EDGE - 40 && p.z > dam.z + 95) }));
  for (const [i, c] of channels.entries()) {
    if (part(i) !== 'ambush') continue;
    const line = new Line(c.points);
    let last = -999;
    for (let s = 90, n = 0; s < line.length - 60 && n < 5; s += 14) {
      if (s - last < 150) continue;
      const p = line.place(s);
      const k = r() < 0.5 ? -1 : 1;
      let q = 8;
      const at = () => ({ x: p.x + Math.cos(p.yaw) * k * q, z: p.z - Math.sin(p.yaw) * k * q });
      while (q < 45 && (bank.at(at()) < 9 || height(at()) < 0.9)) q++;
      const g = at();
      if (q > 44 || Math.abs(g.x) > EDGE - 60 || g.z > 930 || height(g) > 7.5 || bumps(g, 3, 3) > 1.8 || flat(g, home) < 330 || ways(g) < 12 || nearBridge(g, 20) || sites.some((e) => flat(e, g) < Math.hypot(e.w, e.d) + 40) || solids.some((e) => flat(e, g) < e.r + 5)) continue;
      last = s;
      n++;
      units.push({ kind: 'flak', ...g, yaw: p.yaw + (k * Math.PI) / -2, hidden: true });
      for (let j = 0; j < 9; j++) {
        const [a, f] = [j * 0.7 + r() * 0.4, 2.6 + r() * 1.6];
        const b = { x: g.x + Math.sin(a) * f, z: g.z + Math.cos(a) * f };
        put('reeds', b.x, height(b) - 0.1, b.z, r() * 6.3, 1 + r() * 0.4);
      }
      const palm = turned({ ...g, yaw: p.yaw }, k * 6, 3);
      put(`palm_${(r() * 3) | 0}`, palm.x, height(palm) - 0.1, palm.z, r() * 6.3, 1);
    }
  }
  // Most reeds are only reeds, or every clump would give a gun away
  for (const c of channels) {
    const line = new Line(c.points);
    for (let s = 30 + r() * 40; s < line.length - 30; s += 28 + r() * 60) {
      const p = line.place(s);
      const k = r() < 0.5 ? -1 : 1;
      let q = 8;
      const at = () => ({ x: p.x + Math.cos(p.yaw) * k * q, z: p.z - Math.sin(p.yaw) * k * q });
      while (q < 45 && (bank.at(at()) < 6 + (s % 5) || height(at()) < 0.7)) q++;
      const g = at();
      if (q > 44 || g.z > 950 || height(g) > 7.5 || ways(g) < 10 || nearBridge(g, 12) || sites.some((e) => flat(e, g) < Math.hypot(e.w, e.d) + 8) || solids.some((e) => flat(e, g) < e.r + 5) || units.some((e) => flat(e, g) < 12)) continue;
      for (let j = 0, n = 5 + ((r() * 6) | 0); j < n; j++) {
        const [a, f] = [r() * 6.3, 1 + r() * 3.4];
        const b = { x: g.x + Math.sin(a) * f, z: g.z + Math.cos(a) * f };
        if (height(b) > 0.3) put('reeds', b.x, height(b) - 0.1, b.z, r() * 6.3, 0.9 + r() * 0.5);
      }
    }
  }
  // Its patrol boat lies at a landing of the enemy's, a good way from your base
  const landings: (Spot & { yaw: number; v: number; shore: Spot })[] = [];
  channels.forEach((c, i) => {
    if (part(i) === 'ambush') return;
    const line = new Line(c.points);
    for (let s = 60; s < line.length - 40; s += 10) for (const k of [-1, 1]) {
      const p = line.place(s);
      let q = 6;
      const at = (o = 0) => ({ x: p.x + Math.cos(p.yaw) * k * (q + o), z: p.z - Math.sin(p.yaw) * k * (q + o) });
      while (q < 40 && bank.at(at()) < 1) q++;
      const shore = at(13);
      if (q > 39 || Math.abs(p.x) > 960 || p.z > 880 || p.z < -400 || flat(p, home) < 480 || nearBridge(p, 40) || flat(p, floodgate) < 90 || bumps(shore, 7, 7) > 2.2 || height(shore) < 1 || bank.at(shore) < 9 || ways(shore) < 10 || sites.some((e) => flat(e, shore) < Math.hypot(e.w, e.d) + 60) || solids.some((e) => flat(e, shore) < e.r + 12)) continue;
      landings.push({ ...at(-8), yaw: p.yaw, shore, v: Math.abs(flat(p, home) - 750) + r() * 160 });
    }
  });
  const moored = landings.sort((a, b) => a.v - b.v)[0];
  if (moored) {
    const { shore } = moored;
    const out = Math.atan2(moored.x - shore.x, moored.z - shore.z);
    const pier = { x: moored.x - Math.sin(out) * 4 + Math.cos(out) * 4.6, z: moored.z - Math.cos(out) * 4 - Math.sin(out) * 4.6 };
    put('pier', pier.x, 1.5, pier.z, out);
    solids.push({ ...pier, r: 9 }, { ...shore, r: 10 });
    put('tent', shore.x, height(shore), shore.z, out);
    const side = turned({ ...shore, yaw: out }, 5, 2);
    put('crates', side.x, height(side), side.z, out + 0.4);
    for (const [kind, x, z] of [['trooper', -4, 5], ['trooper', 3, 6], ['pickup', -8, -2]] as const) {
      const g = turned({ ...shore, yaw: out }, x, z);
      if (height(g) > 0.7 && bank.at(g) > 3) units.push({ kind, ...g, yaw: out });
    }
  }
  // Once round the lake, as wide as the water allows
  let round: Spot[] = [];
  for (let k = 1; k > 0.3 && !round.length; k -= 0.08)
    for (const o of [0, -40, 40, -80, 80]) {
      const l = Array.from({ length: 24 }, (_, i) => ({ x: dam.x + o + Math.sin((i / 24) * 6.283) * 100 * k, z: dam.z - 45 - 85 * k - 85 * k * Math.cos((i / 24) * 6.283) }));
      if (l.some((p) => height(p) > LAKE - 2.5)) continue;
      round = l;
      break;
    }
  if (!round.length) throw new Error('no room on the lake');

  // ---------- where the crew came down ----------
  let [low, crash]: [number, Spot | null] = [1e9, null];
  for (let i = 0; i < 3000; i++) {
    const p = { x: span(-950, 950), z: span(-380, 880) };
    if (height(p) < 3 || height(p) > 9 || bank.at(p) < 34 || ways(p) < 30 || flat(p, home) < 600 || bumps(p, 13, 13) > 1.6 || sites.some((s) => flat(s, p) < Math.max(s.w, s.d) + 110)) continue;
    const v = r() * 60 + bumps(p, 13, 13) * 20;
    if (v < low) [low, crash] = [v, p];
  }
  const crew: Spot[] = [];
  if (crash) {
    sites.push({ kind: 'crash', name: 'Crash site', ...crash, y: height(crash), yaw: 0, w: 20, d: 20 });
    put('downed', crash.x + 4, height(crash), crash.z - 5, 2.2);
    crew.push({ x: crash.x - 7, z: crash.z + 4 }, { x: crash.x - 9, z: crash.z + 1 });
    solids.push({ ...crash, r: 15 });
  }

  // ---------- rice fields, square to each other ----------
  const paint = new Uint8Array(SIDE * SIDE * 4);
  const more = new Uint8Array(SIDE * SIDE * 4);
  for (let i = 0, n = 0; i < 2600 && n < 520; i++) {
    const p = { x: Math.round(span(-1150, 1150) / 27) * 27, z: Math.round(span(-430, 960) / 21) * 21 };
    if (noise(p.x / 230, p.z / 230, S + 40) < -0.18 || height(p) > 6.3 || height(p) < 1.2 || bank.at(p) < 24 || ways(p) < 19 || bumps(p, 13, 10) > 1.5 || more[(cell(p.z) * SIDE + cell(p.x)) * 4] || sites.some((s) => flat(s, p) < Math.hypot(s.w, s.d) + 12)) continue;
    n++;
    const shade = 90 + r() * 165;
    around(p, 18, (k, x, z) => {
      if (Math.abs(x - p.x) < 12.4 && Math.abs(z - p.z) < 9.4) more[k * 4] = shade;
    });
  }

  const objectives: Objective[] = [];
  const add = (job: Objective['job'], name: string, p: Spot | undefined | null) => {
    if (p && objectives.length < 6 && !objectives.some((o) => flat(o, p) < 150)) objectives.push({ job, name, x: p.x, z: p.z });
  };
  const get = (k: SiteKind) => sites.find((s) => s.kind === k);
  const zone: Zone = {
    seed, tries, name: 'River delta', half: HALF, cell: CELL, side: SIDE, edge: EDGE, h, paint, more, roads, bridges, sites, blocks, units, crew, props: {},
    lake: { ...dam, y: LAKE, flood: FLOOD }, green: true, home: { x: home.x, z: home.z }, anchorage: null, objectives, canals, round, floodgate, ...(moored ? { moored: { x: moored.x, z: moored.z, yaw: moored.yaw } } : {}), hard: 2, guns: 2.4, mission: false, faults: [],
  };
  const trip = convoy(zone);
  add('destroy', 'Knock out a radar', get('radar'));
  add('rescue', 'Free the prisoners', get('prison'));
  add('capture', 'Lift out the radio codes', get('mast'));
  add('hunt', 'Stop the convoy', trip?.[Math.floor(trip.length / 2)]);
  add('protect', `Defend ${towns[1].name}`, towns[1]);
  add('destroy', 'Burn the fuel depot', get('depot'));
  add('destroy', 'Black out the power station', get('power'));
  add('rescue', 'Bring back the downed crew', crash);

  const finish = () => {
    for (let k = 0; k < SIDE * SIDE; k++) {
      const [x, z] = [(k % SIDE) * CELL - HALF, Math.floor(k / SIDE) * CELL - HALF];
      const [a, b, q] = [roadway.far[k], trackway.far[k], bank.far[k]];
      if (a < 8) paint[k * 4] = 255 * smooth(5.2, 3.4, a + noise(x * 0.4, z * 0.4, 5) * 0.7);
      if (b < 6) paint[k * 4 + 1] = 255 * smooth(3.6, 1.6, b + noise(x * 0.3, z * 0.3, 6) * 0.8);
      if (q < 50) paint[k * 4 + 2] = 255 * smooth(26, 5, q + noise(x * 0.07, z * 0.07, 7) * 11);
      if (h[k] > 12) more[k * 4 + 3] = 255;
    }
    for (const s of sites) {
      if (s.kind === 'crash') continue;
      const [c, q] = [Math.cos(s.yaw), Math.sin(s.yaw)];
      around(s, Math.hypot(s.w, s.d) + 20, (k, x, z) => {
        const [dx, dz] = [x - s.x, z - s.z];
        const n = noise(x * 0.12, z * 0.12, 8) * 0.12;
        const o = s.kind === 'town' ? Math.hypot(dx, dz) / s.w + noise(x * 0.03, z * 0.03, 9) * 0.35 : Math.max(Math.abs(dx * c - dz * q) / s.w, Math.abs(dx * q + dz * c) / s.d);
        paint[k * 4 + 3] = Math.max(paint[k * 4 + 3], 255 * (s.kind === 'town' ? 0.6 * smooth(1.05, 0.6, o + n) : smooth(1.12, 0.92, o + n)));
      });
    }
    openSky(h, SIDE, CELL, more);
    for (const road of roads) {
      if (road.kind !== 'road') continue;
      const line = new Line(road.points);
      for (let q = 20; q < line.length; q += 42) {
        const p = line.place(q);
        const at = turned(p, -8.5, 0);
        if (nearBridge(p, 6) || ways(at) < 7 || bank.at(at) < 4 || sites.some((s) => flat(s, at) < Math.max(s.w, s.d) + 3) || solids.some((s) => flat(s, at) < s.r)) continue;
        put('pole', at.x, height(at) - 0.1, at.z, p.yaw);
      }
    }
    const taken = new Uint8Array(SIDE * SIDE);
    for (const s of solids) around(s, s.r, (k, x, z) => { if (Math.hypot(x - s.x, z - s.z) < s.r) taken[k] = 1; });
    const m = 4 * SIDE;
    for (let i = 0; i < 420000; i++) {
      const [x, z] = [(r() - 0.5) * (HALF * 2 - 40), (r() - 0.5) * (HALF * 2 - 40)];
      const k = cell(z) * SIDE + cell(x);
      const y = h[k];
      if (y < (z < dam.z ? LAKE + 0.5 : 0.7) || taken[k] || more[k * 4] || paint[k * 4] > 5 || paint[k * 4 + 1] > 5 || paint[k * 4 + 3] > 130) continue;
      const steep = Math.hypot(h[k + 1] - h[k - 1], h[k + SIDE] - h[k - SIDE]) / 4;
      if (steep > 0.6) continue;
      const dice = r();
      const wood = smooth(0.05, 0.5, noise(x * 0.014, z * 0.014, S + 41));
      const wet = paint[k * 4 + 2] / 255;
      if (Math.max(h[k + 4], h[k - 4], h[k + m], h[k - m]) - y > 6 && dice < 0.2) put(`rock_${(r() * 4) | 0}`, x, y - 0.2, z, r() * 6.3, 0.5 + r() * r() * 2.2);
      else if (dice < 0.03 + wood * 0.16 + wet * 0.1) put(`bush_${r() < 0.6 ? 1 : 0}`, x, y - 0.05, z, r() * 6.3, 0.7 + r() * 1.2);
      else if (wet > 0.8 && y < 1.6 && z > dam.z && dice > 0.5) put('reeds', x, y - 0.1, z, r() * 6.3, 0.8 + r() * 0.5);
      else if (z < 1000 && dice > 0.985 - wood * 0.05 - wet * 0.03) put(r() < 0.25 + wood * 0.45 ? `tree_${(r() * 2) | 0}` : `palm_${(r() * 3) | 0}`, x, y - 0.1, z, r() * 6.3, 0.85 + r() * 0.45);
    }
    zone.props = props.done();
  };
  return { zone, finish };
}

/** Makes maps from one seed until one passes every check. */
export function makeDelta(seed: number, most = 14): Zone {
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
