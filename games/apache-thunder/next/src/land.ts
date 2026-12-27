// The proof's hand-made piece of desert. One height grid answers everything: what is drawn, what blocks sight,
// what stops a shot and how high the helicopter flies. x grows to the right, z towards the camera, in meters.
import { clamp, flat, mix, noise, rough, smooth, type Point, type Spot } from './util';

export const HALF = 400;
export const CELL = 2;
export const SIDE = (HALF * 2) / CELL + 1;
/** The storm turns you back between these distances from the middle. */
export const EDGE = 300;
export const WATER = 0;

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
export function lineDistance(line: Spot[], x: number, z: number): number {
  let best = 1e9;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    // Too far to matter
    if (x < Math.min(a.x, b.x) - 40 || x > Math.max(a.x, b.x) + 40 || z < Math.min(a.z, b.z) - 40 || z > Math.max(a.z, b.z) + 40) continue;
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz));
    best = Math.min(best, Math.hypot(x - a.x - dx * t, z - a.z - dz * t));
  }
  return best;
}
/** The road's corners are rounded, so that it bends and vehicles do too. */
export function rounded(line: Spot[], times = 3): Spot[] {
  let l = line;
  for (let k = 0; k < times; k++) {
    const next = [l[0]];
    for (let i = 1; i < l.length; i++) {
      const [a, b] = [l[i - 1], l[i]];
      next.push({ x: mix(a.x, b.x, 0.25), z: mix(a.z, b.z, 0.25) }, { x: mix(a.x, b.x, 0.75), z: mix(a.z, b.z, 0.75) });
    }
    next.push(l[l.length - 1]);
    l = next;
  }
  return l;
}
export const road = rounded(ROAD);
export const track = rounded(TRACK);

/** Things that stand on the ground and are too solid to see, shoot or fly through. */
export interface Block extends Spot {
  /** Half sizes along its own axes, and its turn. */
  w: number;
  d: number;
  yaw: number;
  top: number;
}

export class Land {
  /** Made once: every new game stands on the same ground. */
  private static made: Land | null = null;
  readonly h = new Float32Array(SIDE * SIDE);
  /** How far each point is from the road, the track and the river, for painting the ground. */
  readonly paint = new Uint8Array(SIDE * SIDE * 4);
  blocks: Block[] = [];

  constructor() {
    if (Land.made) {
      this.h.set(Land.made.h);
      this.paint.set(Land.made.paint);
      return;
    }
    Land.made = this;
    for (let j = 0; j < SIDE; j++)
      for (let i = 0; i < SIDE; i++) {
        const [x, z] = [i * CELL - HALF, j * CELL - HALF];
        const k = j * SIDE + i;
        const toRoad = lineDistance(road, x, z);
        const toTrack = lineDistance(track, x, z);
        this.h[k] = this.shape(x, z, toRoad, toTrack);
        const bank = Math.abs(x - river(z));
        const yard = Math.max(this.yard(x, z, FORT, 46, 36), this.yard(x, z, HOME, 34, 28), this.yard(x, z, RADAR, 17, 14));
        this.paint[k * 4] = 255 * smooth(5.2, 3.4, toRoad + noise(x * 0.4, z * 0.4, 5) * 0.7);
        this.paint[k * 4 + 1] = 255 * smooth(3.6, 1.6, toTrack + noise(x * 0.3, z * 0.3, 6) * 0.8);
        this.paint[k * 4 + 2] = 255 * smooth(36, 15, bank + noise(x * 0.07, z * 0.07, 7) * 12);
        this.paint[k * 4 + 3] = 255 * yard;
      }
  }

  private yard(x: number, z: number, at: Spot, w: number, d: number): number {
    const n = noise(x * 0.12, z * 0.12, 8) * 0.12;
    return smooth(1.12, 0.92, Math.max(Math.abs(x - at.x) / w, Math.abs(z - at.z) / d) + n);
  }

  private shape(x: number, z: number, toRoad: number, toTrack: number): number {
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

  /** The bare ground. */
  height(x: number, z: number): number {
    const u = clamp((x + HALF) / CELL, 0, SIDE - 1.001);
    const v = clamp((z + HALF) / CELL, 0, SIDE - 1.001);
    const [i, j] = [u | 0, v | 0];
    const [a, b, k] = [u - i, v - j, j * SIDE + i];
    const h = this.h;
    return (h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + SIDE] * (1 - a) + h[k + SIDE + 1] * a) * b;
  }

  slope(x: number, z: number): { x: number; z: number } {
    return { x: (this.height(x + 1.5, z) - this.height(x - 1.5, z)) / 3, z: (this.height(x, z + 1.5) - this.height(x, z - 1.5)) / 3 };
  }

  onBridge(x: number, z: number, wide = 4): boolean {
    const [dx, dz] = [x - BRIDGE.x, z - BRIDGE.z];
    const [c, s] = [Math.cos(BRIDGE.yaw), Math.sin(BRIDGE.yaw)];
    return Math.abs(dx * c - dz * s) < 23 && Math.abs(dx * s + dz * c) < wide;
  }

  /** Where wheels and feet stand: the ground, the water or the bridge. */
  floor(x: number, z: number): number {
    if (this.onBridge(x, z)) return BRIDGE.y;
    return Math.max(WATER, this.height(x, z));
  }

  /** The top of whatever is here, buildings too. */
  top(x: number, z: number): number {
    let y = this.floor(x, z);
    for (const b of this.blocks) {
      const [dx, dz] = [x - b.x, z - b.z];
      if (Math.abs(dx) + Math.abs(dz) > (b.w + b.d) * 1.5) continue;
      const [c, s] = [Math.cos(b.yaw), Math.sin(b.yaw)];
      if (Math.abs(dx * c - dz * s) < b.w && Math.abs(dx * s + dz * c) < b.d) y = Math.max(y, b.top);
    }
    return y;
  }

  /** True when nothing solid stands between two points. The last few meters at each end don't count. */
  clear(a: Point, b: Point): boolean {
    const far = flat(a, b);
    const n = Math.ceil(far / 3);
    for (let i = 1; i < n; i++) {
      const t = i / n;
      if (t * far < 5 || (1 - t) * far < 4) continue;
      if (this.top(mix(a.x, b.x, t), mix(a.z, b.z, t)) > mix(a.y, b.y, t)) return false;
    }
    return true;
  }

  /** The first solid point along a line from the camera. */
  hit(from: Point, way: Point, far = 600): Point {
    let last = 0;
    for (let t = 20; t < far; t += 2) {
      const [x, y, z] = [from.x + way.x * t, from.y + way.y * t, from.z + way.z * t];
      if (y > 60) continue;
      if (this.top(x, z) >= y) {
        let [lo, hi] = [last || t - 2, t];
        for (let k = 0; k < 6; k++) {
          const m = (lo + hi) / 2;
          if (this.top(from.x + way.x * m, from.z + way.z * m) >= from.y + way.y * m) hi = m;
          else lo = m;
        }
        return { x: from.x + way.x * hi, y: from.y + way.y * hi, z: from.z + way.z * hi };
      }
      last = t;
    }
    return { x: from.x + way.x * far, y: 0, z: from.z + way.z * far };
  }
}
