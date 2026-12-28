// The ground everything stands on. One height grid answers everything: what is drawn, what blocks sight, what stops a
// shot and how high the helicopter flies. x grows to the right, z towards the camera, in meters.
import { clamp, flat, mix, smooth, type Point, type Spot } from './util';
import { Scenery } from './scenery';
import type { Block, Bridge, Zone } from './zone';

export const WATER = 0;
/** The flood rises over this many meters behind its front. */
export const FRONT = 90;
const SQUARE = 32;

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

/** A road as a length you can drive along. */
export class Line {
  private at: number[] = [0];
  constructor(readonly points: Spot[]) {
    for (let i = 1; i < points.length; i++) this.at.push(this.at[i - 1] + flat(points[i - 1], points[i]));
  }
  get length(): number {
    return this.at[this.at.length - 1];
  }
  place(s: number): Spot & { yaw: number } {
    const d = clamp(s, 0, this.length - 0.01);
    let [lo, hi] = [0, this.at.length - 1];
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (this.at[m] <= d) lo = m;
      else hi = m;
    }
    const [a, b] = [this.points[lo], this.points[hi]];
    const t = (d - this.at[lo]) / (this.at[hi] - this.at[lo] || 1);
    return { x: mix(a.x, b.x, t), z: mix(a.z, b.z, t), yaw: Math.atan2(b.x - a.x, b.z - a.z) };
  }
  /** The place on the road closest to a spot. */
  near(p: Spot): number {
    let [best, s] = [1e9, 0];
    for (let d = 0; d < this.length; d += 6) {
      const f = flat(this.place(d), p);
      if (f < best) [best, s] = [f, d];
    }
    return s;
  }
}

export class Land {
  readonly h: Float32Array;
  readonly half: number;
  readonly side: number;
  readonly cell: number;
  readonly edge: number;
  /** Bridges can be brought down. */
  readonly bridges: (Bridge & { down: boolean })[];
  /** Solid things, by the squares they touch, so that looking one up stays quick on a big map. */
  /** Solid things that move: the parts of a ship. */
  moving: Block[] = [];
  /** How far from the first of them the others can be. */
  reach = 50;
  /** Walls, houses, trees and the like. */
  readonly things: Scenery;
  private squares = new Map<number, Block[]>();
  private tallest = 60;
  /** The lake's surface now, and how far the flood has come from the dam. */
  lake = 0;
  surge = 0;
  /** Which of the dam's gates are gone, and whether all of it is. */
  open = [false, false, false];
  broken = false;
  /** A town the flood got into: the water stands this much higher there. */
  town: (Spot & { r: number; up: number }) | null = null;
  private wall?: Block;

  constructor(readonly zone: Zone) {
    ({ h: this.h, half: this.half, side: this.side, cell: this.cell, edge: this.edge } = zone);
    this.bridges = zone.bridges.map((b) => ({ ...b, down: false }));
    // Copies, because buildings that are blown up get lower
    const blocks = zone.blocks.map((b) => ({ ...b }));
    for (const b of blocks) this.add(b);
    this.things = new Scenery(zone, blocks);
    this.lake = zone.lake?.y ?? 0;
    if (zone.lake) this.wall = blocks.find((b) => b.w === 74);
  }

  /** How high the water stands here, or would if the ground were lower. */
  water(x: number, z: number): number {
    const l = this.zone.lake;
    if (!l) return WATER;
    if (z <= l.z) return this.lake;
    if (!this.surge) return WATER;
    const { town } = this;
    const up = town ? town.up * smooth(town.r + 170, town.r + 20, Math.hypot(x - town.x, z - town.z)) : 0;
    return (l.flood + up) * smooth(this.surge, this.surge - FRONT, Math.hypot(x - l.x, z - l.z));
  }
  /** The middle of the dam goes. */
  breach(): void {
    this.broken = true;
    this.surge = Math.max(this.surge, 1);
    const b = this.wall;
    if (!b) return;
    for (const s of [-1, 1]) this.add({ ...b, x: b.x + s * 54, w: 20 });
    [b.w, b.top] = [34, 4];
  }
  /** Open water, with no bridge over it. */
  wet(x: number, z: number): boolean {
    return this.height(x, z) < this.water(x, z) && !this.onBridge(x, z);
  }

  add(b: Block): void {
    const r = Math.hypot(b.w, b.d);
    this.tallest = Math.max(this.tallest, b.top + 1);
    for (let j = Math.floor((b.z - r) / SQUARE); j <= Math.floor((b.z + r) / SQUARE); j++)
      for (let i = Math.floor((b.x - r) / SQUARE); i <= Math.floor((b.x + r) / SQUARE); i++) {
        const k = i * 4096 + j;
        const l = this.squares.get(k);
        if (l) l.push(b);
        else this.squares.set(k, [b]);
      }
  }

  /** The bare ground. */
  height(x: number, z: number): number {
    const { h, side } = this;
    const u = clamp((x + this.half) / this.cell, 0, side - 1.001);
    const v = clamp((z + this.half) / this.cell, 0, side - 1.001);
    const [i, j] = [u | 0, v | 0];
    const [a, b, k] = [u - i, v - j, j * side + i];
    return (h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + side] * (1 - a) + h[k + side + 1] * a) * b;
  }

  /** One of the ground's paints at a spot, from 0 to 1. */
  paint(x: number, z: number, channel: number, more = false): number {
    const at = (v: number) => clamp(Math.round((v + this.half) / this.cell), 0, this.side - 1);
    return (more ? this.zone.more : this.zone.paint)[(at(z) * this.side + at(x)) * 4 + channel] / 255;
  }

  slope(x: number, z: number): { x: number; z: number } {
    return { x: (this.height(x + 1.5, z) - this.height(x - 1.5, z)) / 3, z: (this.height(x, z + 1.5) - this.height(x, z - 1.5)) / 3 };
  }

  onBridge(x: number, z: number, wide = 4): Bridge | null {
    for (const b of this.bridges) {
      if (b.down) continue;
      const [dx, dz] = [x - b.x, z - b.z];
      if (Math.abs(dx) > b.half + wide || Math.abs(dz) > b.half + wide) continue;
      const [c, s] = [Math.cos(b.yaw), Math.sin(b.yaw)];
      if (Math.abs(dx * c - dz * s) < b.half && Math.abs(dx * s + dz * c) < wide) return b;
    }
    return null;
  }

  /** Where wheels and feet stand: the ground, the water or the bridge. */
  floor(x: number, z: number): number {
    return this.onBridge(x, z)?.y ?? Math.max(this.water(x, z), this.height(x, z));
  }

  /** The top of whatever is here, buildings too. */
  top(x: number, z: number): number {
    let y = this.floor(x, z);
    for (const b of this.squares.get(Math.floor(x / SQUARE) * 4096 + Math.floor(z / SQUARE)) ?? []) {
      const [dx, dz] = [x - b.x, z - b.z];
      const [c, s] = [Math.cos(b.yaw), Math.sin(b.yaw)];
      if (Math.abs(dx * c - dz * s) < b.w && Math.abs(dx * s + dz * c) < b.d) y = Math.max(y, b.top);
    }
    if (this.moving.length && Math.abs(x - this.moving[0].x) < this.reach && Math.abs(z - this.moving[0].z) < this.reach)
      for (const b of this.moving) {
        const [dx, dz] = [x - b.x, z - b.z];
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

  /** What the crosshair is on: the ground, a building, or anything else that stands there. */
  under(from: Point, way: Point): Point {
    const end = this.hit(from, way);
    // Things are at most 20 m tall, so only the last stretch matters
    const long = Math.min(120, 22 / Math.max(0.2, -way.y));
    const start = { x: end.x - way.x * long, y: end.y - way.y * long, z: end.z - way.z * long };
    const h = this.things.along(start, end).find((q) => !q.t.make.light);
    return h ? { x: mix(start.x, end.x, h.at), y: mix(start.y, end.y, h.at), z: mix(start.z, end.z, h.at) } : end;
  }
  /** The first solid point along a line from the camera. */
  hit(from: Point, way: Point, far = 600): Point {
    let last = 0;
    for (let t = 20; t < far; t += 2) {
      const [x, y, z] = [from.x + way.x * t, from.y + way.y * t, from.z + way.z * t];
      if (y > this.tallest) continue;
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
