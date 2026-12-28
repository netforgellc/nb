// Zone 3, the river delta. High country in the north holds a lake behind a dam. Below it one river fans out into channels
// that run south to the sea, between low fields, villages on mounds and steep limestone hills.
import { Line, rounded } from './land';
import { CELL, EDGE, HALF, SIDE, Slow, Trace } from './terrain';
import { clamp, flat, mix, noise, rng, rough, smooth, type Spot } from './util';
import { openSky, Props, type Site, type Zone } from './zone';

/** The lake's surface. The rest of the water lies at 0. */
export const LAKE = 17;
/** How high the water stands once the dam is gone. Fields go under, mounds don't. */
export const FLOOD = 3.4;
/** Fields, and the ground villages and bases stand on. */
const FIELD = 2.1;
export const MOUND = 6;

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
  what: 'home' | 'base' | 'town' | 'prison' | 'depot' | 'power' | 'port';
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
  valley.sweep([{ x: dam.x, z: dam.z - 20, v: 40 }, { x: dam.x, z: -560, v: 46 }, { x: dam.x, z: -430, v: 90 }], 120);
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
    h[k] = mix(h[k], p.y, smooth(p.r + 26, p.r, Math.hypot(x - p.x, z - p.z) + noise(x * 0.05, z * 0.05, S + 10) * 5) * smooth(1, 12, bank.far[k]));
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

/** Everything on the ground. For now that is only the ground. */
export function makeDelta(seed: number): Zone {
  const { h, dam, places, bank } = ground(seed, 0);
  const paint = new Uint8Array(SIDE * SIDE * 4);
  const more = new Uint8Array(SIDE * SIDE * 4);
  for (let k = 0; k < SIDE * SIDE; k++) {
    const [x, z] = [(k % SIDE) * CELL - HALF, Math.floor(k / SIDE) * CELL - HALF];
    if (bank.far[k] < 50) paint[k * 4 + 2] = 255 * smooth(26, 5, bank.far[k] + noise(x * 0.07, z * 0.07, 7) * 11);
  }
  openSky(h, SIDE, CELL, more);
  const sites: Site[] = places.map((p) => ({ kind: p.what, name: p.what, x: p.x, z: p.z, y: p.y, yaw: 0, w: p.r * 0.7, d: p.r * 0.7 }));
  const home = places.find((p) => p.what === 'home')!;
  return {
    seed, tries: 0, name: 'River delta', half: HALF, cell: CELL, side: SIDE, edge: EDGE, h, paint, more, roads: [{ kind: 'road', points: Array.from({ length: 30 }, (_, i) => ({ x: -1180 + i * 12, z: -1180 })) }], bridges: [], sites, blocks: [], units: [], crew: [], props: new Props().done(),
    lake: { ...dam, y: LAKE, flood: FLOOD }, green: true, home: { x: home.x, z: home.z }, anchorage: null, objectives: [], hard: 2, mission: false, faults: [],
  };
}
