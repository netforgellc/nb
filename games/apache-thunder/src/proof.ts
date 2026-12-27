// The hand-made piece of desert from step 1, with its own small mission. The tests fly it, because it never changes.
import { Line, lineDistance, rounded } from './land';
import { SOLID } from './sites';
import type { Kind } from './sim';
import { flat, mix, noise, rng, rough, smooth, type Point, type Spot } from './util';
import { openSky, Props, type Block, type Unit, type Zone } from './zone';

export const HALF = 400;
export const CELL = 2;
export const SIDE = (HALF * 2) / CELL + 1;
/** The storm turns you back between these distances from the middle. */
export const EDGE = 300;

export const HOME: Spot = { x: -205, z: 205 };
export const FORT: Spot = { x: 165, z: 0 };
export const RADAR: Spot = { x: 8, z: -188 };
export const CRASH: Spot = { x: 222, z: -222 };

/** The road, from west to east. It crosses the river at the bridge. */
export const ROAD: Spot[] = [
  { x: -400, z: 128 }, { x: -300, z: 120 }, { x: -220, z: 132 }, { x: -150, z: 108 }, { x: -100, z: 84 }, { x: -78, z: 78 }, { x: -34, z: 70 }, { x: 10, z: 62 }, { x: 50, z: 40 },
  { x: 92, z: 12 }, { x: 118, z: 0 }, { x: 165, z: 0 }, { x: 214, z: 0 }, { x: 255, z: -14 }, { x: 310, z: -8 }, { x: 400, z: -30 },
];
/** A track from the road up to the foot of the radar hill. */
export const TRACK: Spot[] = [{ x: 12, z: 62 }, { x: 20, z: 20 }, { x: 2, z: -40 }, { x: 16, z: -90 }, { x: 40, z: -130 }];
export const BRIDGE: Point & { yaw: number } = { x: -56, z: 74, y: 5.6, yaw: Math.atan2(8, 44) };

/** Rock tables: middle, size, how tall, and stretch. */
const TABLES = [
  { x: 8, z: -190, r: 44, h: 27, sx: 1, sz: 0.85 }, // the radar hill
  { x: 78, z: 118, r: 40, h: 23, sx: 0.55, sz: 1.1 }, // cover south of the fort
  { x: 165, z: 100, r: 28, h: 18, sx: 0.7, sz: 1 },
  { x: 108, z: -112, r: 36, h: 25, sx: 0.55, sz: 1 }, // between the radar and the fort
  { x: 150, z: -238, r: 34, h: 26, sx: 1.1, sz: 0.6 }, // the canyon round the crash
  { x: 278, z: -180, r: 40, h: 28, sx: 1.15, sz: 0.6 },
  { x: 236, z: -300, r: 40, h: 27, sx: 0.6, sz: 1.2 },
  { x: 205, z: -135, r: 26, h: 21, sx: 0.55, sz: 1.2 },
  { x: -150, z: -20, r: 38, h: 22, sx: 0.9, sz: 0.8 },
  { x: -230, z: -150, r: 58, h: 26, sx: 0.8, sz: 0.8 },
  { x: -140, z: 285, r: 34, h: 18, sx: 0.6, sz: 1.1 },
  { x: 40, z: 250, r: 46, h: 24, sx: 0.6, sz: 1.1 },
  { x: 260, z: 200, r: 60, h: 27, sx: 0.75, sz: 0.9 },
  { x: 330, z: -70, r: 34, h: 22, sx: 1, sz: 0.8 },
  { x: -110, z: -290, r: 40, h: 22, sx: 0.6, sz: 1 },
];

export const river = (z: number): number => -56 + 30 * Math.sin((z - 74) / 82) + 9 * Math.sin((z - 74) / 31);
export const road = rounded(ROAD);
export const track = rounded(TRACK);
/** Kept, because every test starts from it. */
let made: Zone | null = null;

function yard(x: number, z: number, at: Spot, w: number, d: number): number {
  const n = noise(x * 0.12, z * 0.12, 8) * 0.12;
  return smooth(1.12, 0.92, Math.max(Math.abs(x - at.x) / w, Math.abs(z - at.z) / d) + n);
}

function shape(x: number, z: number, toRoad: number, toTrack: number): number {
  // Low dunes, with their steep side away from the wind
  const wind = x * 0.8 + z * 0.35;
  const dune = Math.pow(0.5 + 0.5 * Math.sin(wind * 0.055 + rough(x * 0.012, z * 0.012, 3) * 3.2), 1.7);
  let y = 6 + rough(x * 0.011, z * 0.011, 1) * 3.2 + dune * 2.6 * smooth(-0.3, 0.5, noise(x * 0.006, z * 0.006, 4)) + noise(x * 0.12, z * 0.12, 2) * 0.22;
  // Rock tables rise in steps, so that their sides show layers
  const wob = rough(x * 0.022, z * 0.022, 11) * 15 + rough(x * 0.075, z * 0.075, 12) * 6;
  let rise = 0;
  for (const t of TABLES) {
    const d = Math.hypot((x - t.x) * t.sx, (z - t.z) * t.sz) - t.r * 0.8 + wob * 0.8;
    if (d > 26) continue;
    const step = (at: number) => smooth(1.9, -1.9, d + at);
    rise = Math.max(rise, t.h * (0.12 * smooth(22, 0, d) + 0.4 * step(0) + 0.27 * step(5) + 0.21 * step(10.5)));
  }
  y += rise * (1 + noise(x * 0.05, z * 0.05, 9) * 0.06);
  // Level ground for the road, the track and the bases
  const level = (flatness: number, at: number) => {
    y = mix(y, at, flatness);
  };
  level(smooth(19, 6.5, toTrack), 6.2);
  level(smooth(26, 6, toRoad), 5.6);
  level(smooth(1.45, 1.0, Math.max(Math.abs(x - FORT.x) / 46, Math.abs(z - FORT.z) / 36)), 5.6);
  level(smooth(1.5, 1.0, Math.max(Math.abs(x - HOME.x) / 34, Math.abs(z - HOME.z) / 28)), 5.6);
  level(smooth(1.35, 0.95, Math.hypot(x - RADAR.x, (z - RADAR.z) * 1.15) / 21), 34.5);
  level(smooth(34, 14, flat({ x, z }, CRASH)), 7);
  // The river cuts through whatever is there
  const bank = Math.abs(x - river(z)) + noise(x * 0.09, z * 0.09, 13) * 2.4;
  y = mix(Math.min(y, 5.4 + (bank - 19) * 0.12), y, smooth(17, 42, bank));
  return mix(-3.4, y, smooth(6.5, 17.5, bank));
}


export function proof(): Zone {
  if (made) return made;
  const h = new Float32Array(SIDE * SIDE);
  const paint = new Uint8Array(SIDE * SIDE * 4);
  const more = new Uint8Array(SIDE * SIDE * 4);
  for (let j = 0; j < SIDE; j++)
    for (let i = 0; i < SIDE; i++) {
      const [x, z] = [i * CELL - HALF, j * CELL - HALF];
      const k = j * SIDE + i;
      const toRoad = lineDistance(road, x, z);
      const toTrack = lineDistance(track, x, z);
      h[k] = shape(x, z, toRoad, toTrack);
      paint[k * 4] = 255 * smooth(5.2, 3.4, toRoad + noise(x * 0.4, z * 0.4, 5) * 0.7);
      paint[k * 4 + 1] = 255 * smooth(3.6, 1.6, toTrack + noise(x * 0.3, z * 0.3, 6) * 0.8);
      paint[k * 4 + 2] = 255 * smooth(36, 15, Math.abs(x - river(z)) + noise(x * 0.07, z * 0.07, 7) * 12);
      paint[k * 4 + 3] = 255 * Math.max(yard(x, z, FORT, 46, 36), yard(x, z, HOME, 34, 28), yard(x, z, RADAR, 17, 14));
    }
  openSky(h, SIDE, CELL, more);
  const at = (x: number, z: number) => h[Math.round((z + HALF) / CELL) * SIDE + Math.round((x + HALF) / CELL)];
  const props = new Props();
  const blocks: Block[] = [];
  const put = (name: string, x: number, z: number, yaw = 0, s = 1, y = at(x, z)) => props.put(name, x, y, z, yaw, s);
  const units: Unit[] = [];
  const r = rng(12);
  scatter(at, paint, put, r);

  // ---------- who is where ----------
  const Q = Math.PI / 2;
  const unit = (kind: Kind, x: number, z: number, yaw = 0) => units.push({ kind, x, z, yaw, solid: SOLID[kind] });
  const [fx, fz] = [FORT.x, FORT.z];
  unit('radar', RADAR.x, RADAR.z);
  unit('flak', RADAR.x + 13, RADAR.z + 8, 0.6);
  unit('command', fx + 22, fz - 21);
  unit('barracks', fx - 12, fz - 24);
  unit('barracks', fx - 30, fz - 22, Q);
  unit('sam', fx + 8, fz + 24, -2);
  unit('flak', fx - 26, fz + 15, -1.2);
  for (const [x, z] of [[33, 14], [33, 23], [25, 27]]) unit('fuel', fx + x, fz + z);
  unit('tower', fx - 40, fz - 30);
  unit('tower', fx + 40, fz + 31);
  for (const [x, z] of [[-10, 22], [-18, 27]]) unit('tent', fx + x, fz + z, 0.2);
  unit('lorry', fx - 4, fz + 13, 1.2);
  unit('lorry', fx + 12, fz + 11, 1.5);
  const [main, up] = [new Line(road), new Line(track)];
  const drive = (kind: Kind, on: number, from: number, to: number, s: number) => units.push({ kind, x: 0, z: 0, yaw: 0, patrol: { road: on, from, to, s } });
  const east = main.near({ x: 100, z: 6 });
  drive('tank', 0, main.near({ x: 20, z: 60 }), east, east - 20);
  drive('tank', 0, main.near({ x: 150, z: 0 }), main.near({ x: 250, z: -10 }), main.near({ x: 160, z: 0 }));
  drive('pickup', 0, main.near({ x: -110, z: 88 }), main.near({ x: 60, z: 30 }), main.near({ x: -20, z: 68 }));
  drive('pickup', 1, 4, up.length - 4, 90);
  const squad = (x: number, z: number, n: number, wide: number) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.28 + r();
      unit('trooper', x + Math.sin(a) * wide * (0.5 + r() * 0.6), z + Math.cos(a) * wide * (0.5 + r() * 0.6), a);
    }
  };
  squad(fx - 6, fz + 6, 5, 12);
  squad(RADAR.x + 5, RADAR.z + 9, 3, 5);
  squad(CRASH.x - 22, CRASH.z + 14, 3, 6);
  squad(CRASH.x + 20, CRASH.z + 22, 3, 6);
  unit('pickup', CRASH.x - 6, CRASH.z + 34, 2.6);

  made = {
    seed: 0, tries: 0, name: 'The proof', half: HALF, cell: CELL, side: SIDE, edge: EDGE, h, paint, more,
    roads: [{ kind: 'road', points: road }, { kind: 'track', points: track }], bridges: [{ ...BRIDGE, half: 23 }],
    sites: [
      { kind: 'home', name: 'Home base', ...HOME, y: 5.6, yaw: 0, w: 34, d: 28 }, { kind: 'base', name: 'Main base', ...FORT, y: 5.6, yaw: Q, w: 46, d: 36 },
      { kind: 'radar', name: 'Radar', ...RADAR, y: 34.5, yaw: 0, w: 17, d: 14 }, { kind: 'crash', name: 'Crash site', ...CRASH, y: 7, yaw: 0, w: 20, d: 20 },
    ],
    blocks, units, crew: [{ x: CRASH.x - 7, z: CRASH.z + 4 }, { x: CRASH.x - 9, z: CRASH.z + 1 }], props: props.done(), home: { ...HOME }, anchorage: null, objectives: [], mission: true, faults: [],
  };
  return made;
}

type Put = (name: string, x: number, z: number, yaw?: number, s?: number, y?: number) => void;
function scatter(at: (x: number, z: number) => number, paint: Uint8Array, put: Put, r: () => number): void {
  const free = (x: number, z: number) => flat({ x, z }, HOME) > 38 && Math.max(Math.abs(x - FORT.x) / 52, Math.abs(z - FORT.z) / 42) > 1 && flat({ x, z }, CRASH) > 16 && flat({ x, z }, RADAR) > 18;
  const painted = (x: number, z: number, c: number) => paint[(Math.round((z + HALF) / CELL) * SIDE + Math.round((x + HALF) / CELL)) * 4 + c] / 255;
  for (let i = 0; i < 90000; i++) {
    const [x, z] = [(r() - 0.5) * 760, (r() - 0.5) * 760];
    if (!free(x, z) || painted(x, z, 0) > 0.02 || painted(x, z, 1) > 0.02) continue;
    const y = at(x, z);
    if (y < 0.5) continue;
    const steep = Math.hypot(at(x + 2, z) - at(x - 2, z), at(x, z + 2) - at(x, z - 2)) / 4;
    const dice = r();
    // Fallen rock lies at the feet of cliffs
    const foot = steep < 0.5 && Math.max(at(x + 7, z), at(x - 7, z), at(x, z + 7), at(x, z - 7)) - y > 5;
    if (foot && dice < 0.35) put(`rock_${(r() * 4) | 0}`, x, z, r() * 6.3, 0.5 + r() * r() * 2.6, y - 0.2);
    else if (steep < 0.4 && dice < 0.011) put(`rock_${(r() * 4) | 0}`, x, z, r() * 6.3, 0.3 + r() * 0.9, y - 0.1);
    else if (steep < 0.5 && y < 12) {
      const wet = painted(x, z, 2);
      if (dice < 0.02 + wet * 0.2 + smooth(0.25, 0.6, noise(x * 0.03, z * 0.03, 20)) * 0.07) put(`bush_${r() < 0.3 + wet * 0.6 ? 1 : 0}`, x, z, r() * 6.3, 0.7 + r() * 1.1, y - 0.05);
      else if (wet > 0.45 && y > 1.6 && dice > 0.955) put(`palm_${(r() * 3) | 0}`, x, z, r() * 6.3, 0.85 + r() * 0.4, y - 0.1);
    }
  }
  const line = new Line(road);
  for (let d = 20; d < line.length; d += 42) {
    const p = line.place(d);
    if (Math.abs(p.x - BRIDGE.x) < 26 || Math.abs(p.x - FORT.x) < 60) continue;
    put('pole', p.x - Math.cos(p.yaw) * 8.5, p.z + Math.sin(p.yaw) * 8.5, p.yaw);
  }
  // The fort's walls, open where the road goes through
  const Q = Math.PI / 2;
  const [fx, fz] = [FORT.x, FORT.z];
  for (let x = -42; x <= 42; x += 6) for (const z of [-34, 35]) put('wall', fx + x, fz + z);
  for (let z = -31; z <= 32; z += 6) for (const x of [-45, 45]) if (Math.abs(z) > 6) put('wall', fx + x, fz + z, Q);
  for (const x of [-45, 45]) put('gate', fx + x, fz, Q);
  for (const [x, z, a] of [[8, 29.5, 0], [8, 18.5, Math.PI], [-26, 20, 0], [-31, 15, -Q], [-40, 6, -Q]]) put('sandbags', fx + x, fz + z, a);
  for (const [x, z, a] of [[38, 18, 1], [12, -12, 0.4], [-22, -14, 2], [38, -26, 0]]) put('crates', fx + x, fz + z, a);
  for (const [x, z] of [[27, 17], [-4, -14], [28, 32], [-38, -10]]) put('barrels', fx + x, fz + z, x);
  put('sandbags', RADAR.x + 14, RADAR.z + 12, 0.5);
  put('crates', RADAR.x - 7, RADAR.z + 6, 0.3);
  put('barrels', RADAR.x + 6, RADAR.z + 6);
  const [hx, hz] = [HOME.x, HOME.z];
  for (const [x, z, a] of [[17, -17, 0.5], [25, -12, 0.7], [-20, -14, -0.4]]) put('tent', hx + x, hz + z, a);
  for (const [x, z, a] of [[-14, 14, 0.4], [16, 12, 1.2], [20, 8, 2]]) put('crates', hx + x, hz + z, a);
  for (const [x, z, a] of [[0, -23, Math.PI], [-24, 6, -Q], [24, 20, 0.9]]) put('sandbags', hx + x, hz + z, a);
  for (const [x, z] of [[-17, 8], [13, 17]]) put('barrels', hx + x, hz + z);
  put('downed', CRASH.x + 4, CRASH.z - 5, 2.2);
}
