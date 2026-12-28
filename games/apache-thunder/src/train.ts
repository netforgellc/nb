// The armored train: the canyon's last target. From the start it circles the map with its guns live and its armor shut, and
// nothing hurts it. Once it is time, a cut in the line stops it. Standing still it opens up, and every car can be wrecked,
// while soldiers from the coach mend the track. If they finish, it shuts its armor and rolls on.
import type { Stage, Mount } from './ship';
import type { Foe, Kind, Sim } from './sim';
import { clamp, ease, flat, mix, type Point, type Spot } from './util';
import type { Block, Rail } from './zone';

/** From the front: what stands on the car, as an enemy, how high, how strong, and how high the car blocks sight. */
const CARS: [Mount | undefined, Kind, number, number, number][] = [
  [undefined, 'loco', 0, 900, 4.2], ['aa', 'flak', 1.7, 160, 1.8], ['gun', 'naval', 1.7, 360, 1.8], [undefined, 'wagon', 0, 200, 4], ['sam', 'sam', 1.7, 180, 1.8], [undefined, 'coach', 0, 420, 4.2], ['aa', 'flak', 1.7, 160, 1.8],
];
/** From one car's middle to the next. */
export const GAP = 17.2;
const FAST = 13;
const BRAKE = 2.2;
/** Seconds for a full crew to mend plain track, and a bridge. */
const MEND = [40, 75];
const CREW = 4;

export interface Cut extends Spot {
  /** Where on the line, and how much of it is mended. */
  s: number;
  done: number;
  /** Which bridge, or -1. */
  bridge: number;
  yaw: number;
}

export class Train {
  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  v = FAST;
  /** 0 on its rounds, 1 its turn has come, 4 blowing up. */
  stage: Stage = 0;
  /** Where its middle car is not, but the engine is. */
  s = 0;
  readonly escaped = 0;
  readonly parts: Foe[];
  readonly cars: { x: number; y: number; z: number; yaw: number; pitch: number }[] = CARS.map(() => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }));
  cuts: Cut[] = [];
  crew: Foe[] = [];
  private blocks: Block[];
  private spans: { foe: Foe; bridge: number; s: number }[] = [];
  private at: number[] = [0];
  private wait = 5;
  private shut = 0;
  private whistle = 0;
  private burning = 0;

  constructor(private sim: Sim, private rail: Rail) {
    const { points } = rail;
    for (let i = 1; i < points.length; i++) this.at.push(this.at[i - 1] + flat(points[i - 1], points[i]));
    this.blocks = CARS.map(([, , , , top]) => ({ x: 0, z: 0, w: 1.6, d: 7.8, yaw: 0, top }));
    sim.land.moving = this.blocks;
    sim.land.reach = CARS.length * GAP;
    this.parts = CARS.map(([mount, kind, , hp], i) => sim.foe(kind, 0, 0, 0, { mount, car: i, hp, full: hp, tough: true, asleep: kind === 'sam', ...(mount ? {} : { block: this.blocks[i] }) }));
    // It starts on the far side
    this.s = this.near({ x: -sim.home.x, z: -sim.home.z });
    sim.land.bridges.forEach((b, i) => {
      if (!b.rail) return;
      const foe = sim.foe('bridge', b.x, b.z, b.yaw, { y: b.y, asleep: true });
      foe.block = { x: b.x, z: b.z, w: b.half, d: 4.6, yaw: b.yaw, top: b.y };
      this.spans.push({ foe, bridge: i, s: this.near(b) });
    });
    this.place(0);
  }
  get length(): number {
    return this.at[this.at.length - 1];
  }
  private wrap(s: number): number {
    return ((s % this.length) + this.length) % this.length;
  }
  /** How far ahead of one place another is, going forwards. */
  private ahead(from: number, to: number): number {
    return this.wrap(to - from);
  }
  /** A place on the line, with its height and direction. */
  on(s: number): Point & { yaw: number } {
    const d = this.wrap(s);
    let [lo, hi] = [0, this.at.length - 1];
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (this.at[m] <= d) lo = m;
      else hi = m;
    }
    const { points, y } = this.rail;
    const t = (d - this.at[lo]) / (this.at[hi] - this.at[lo] || 1);
    const [a, b] = [points[lo], points[hi]];
    return { x: mix(a.x, b.x, t), z: mix(a.z, b.z, t), y: mix(y[lo], y[hi], t), yaw: Math.atan2(b.x - a.x, b.z - a.z) };
  }
  near(p: Spot): number {
    let [best, k] = [1e9, 0];
    this.rail.points.forEach((q, i) => {
      const d = flat(p, q);
      if (d < best) [best, k] = [d, i];
    });
    return this.at[k];
  }
  private place(dt: number): void {
    this.cars.forEach((c, i) => {
      // Each car stands on its two sets of wheels
      const [a, b] = [this.on(this.s - i * GAP + 5), this.on(this.s - i * GAP - 5)];
      Object.assign(c, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2, yaw: Math.atan2(a.x - b.x, a.z - b.z), pitch: Math.atan2(a.y - b.y, flat(a, b) || 1) });
      const f = this.parts[i];
      const turned = f.yaw;
      Object.assign(f, { x: c.x, y: c.y + CARS[i][2], z: c.z, yaw: c.yaw, vx: this.v * Math.sin(c.yaw), vz: this.v * Math.cos(c.yaw) });
      f.home = { x: c.x, z: c.z };
      f.aim += dt ? Math.atan2(Math.sin(c.yaw - turned), Math.cos(c.yaw - turned)) : c.yaw - f.aim;
      Object.assign(this.blocks[i], { x: c.x, z: c.z, yaw: c.yaw, top: c.y + (f.alive || f.mount ? CARS[i][4] : 2.4) });
    });
    const m = this.cars[CARS.length >> 1];
    [this.x, this.y, this.z, this.yaw] = [m.x, m.y, m.z, m.yaw];
  }

  // ---------- what the missions ask ----------
  left(...m: (Mount | Kind)[]): Foe[] {
    return this.parts.filter((f) => f.alive && (!m.length || m.includes(f.mount ?? f.kind)));
  }
  get halted(): boolean {
    return this.v < 0.6;
  }
  /** It will never move again. */
  get stalled(): boolean {
    return !this.parts[0].alive;
  }
  get targets(): Foe[] {
    return this.stage === 1 && this.parts.some((f) => f.alive && !f.tough) ? this.left() : [];
  }
  /** The cut it stands at. */
  get stop(): Cut | undefined {
    return this.cuts.find((c) => this.ahead(this.s, c.s) < 34 + (c.bridge < 0 ? 0 : this.sim.land.bridges[c.bridge].half));
  }
  /** The track worth breaking, from just ahead of it on. Nothing when there is no need. */
  get lit(): Point[] {
    if (this.stage !== 1 || this.halted || this.cuts.length) return [];
    return Array.from({ length: 24 }, (_, i) => this.on(this.s + 50 + i * 9));
  }
  /** Where to break the line: on the rails, a good way ahead of it. */
  get weak(): Point {
    return this.on(this.s + 95);
  }
  wake(): void {
    if (this.stage) return;
    this.stage = 1;
    for (const f of this.parts) f.asleep = false;
    for (const b of this.spans) b.foe.asleep = false;
  }
  /** Back to how it was saved. The line has been mended meanwhile. */
  restore(gone: number[], s: number): void {
    this.wake();
    this.s = this.wrap(s);
    for (const i of gone) if (this.parts[i]) this.sim.quiet(this.parts[i]);
    if (this.stalled) this.v = 0;
    this.place(0);
  }

  // ---------- the line ----------
  /** The nearest piece of rail in a direction, for thumbs that only point. */
  mark(from: Point, way: number): Point | null {
    if (this.stage !== 1 || this.halted) return null;
    let [best, found]: [number, Point | null] = [0.35, null];
    for (let d = 12; d < 95; d += 6) {
      const p = { x: from.x + Math.sin(way) * d, z: from.z + Math.cos(way) * d };
      const q = this.on(this.near(p));
      const far = flat(q, from);
      if (far < 8 || far > 95) continue;
      const off = Math.atan2(q.x - from.x, q.z - from.z) - way;
      const miss = Math.abs(Math.atan2(Math.sin(off), Math.cos(off)));
      if (miss < best) [best, found] = [miss, q];
    }
    return found;
  }
  /** Something exploded here. On the rails, that breaks them. */
  hit(p: Spot): void {
    if (this.stage !== 1 || this.stalled || this.cuts.length > 5) return;
    const s = this.near(p);
    const q = this.on(s);
    if (flat(p, q) > 3.4 || this.spans.some((b) => flat(b.foe, q) < b.foe.block!.w + 4)) return;
    this.cut(s, -1);
  }
  private cut(s: number, bridge: number): void {
    // Not under the train, and not twice in one place
    const back = this.ahead(s, this.s);
    if (back < CARS.length * GAP || this.ahead(this.s, s) < 9 || this.cuts.some((c) => Math.min(this.ahead(c.s, s), this.ahead(s, c.s)) < 26)) return;
    const { x, z, yaw } = this.on(s);
    this.cuts.push({ s, x, z, yaw, done: 0, bridge });
    this.sim.events.push({ k: 'railcut', x, z });
    this.sim.radio('trackCut', 3.5, true);
  }

  // ---------- every step ----------
  step(dt: number): void {
    const { sim } = this;
    if (this.stage === 4) return this.blow(dt);
    if (this.stage === 1 && !this.left().length) {
      this.stage = 4;
      sim.events.push({ k: 'horn', x: this.x, z: this.z });
      sim.radio('trainBlows', 4, true);
      return;
    }
    for (const b of this.spans) if (!b.foe.alive && !this.cuts.some((c) => c.bridge === b.bridge)) this.cut(b.s, b.bridge);
    // It sees a break in time to stop before it
    let gap = 1e9;
    for (const c of this.cuts) gap = Math.min(gap, this.ahead(this.s, c.s) - (c.bridge < 0 ? 22 : 22 + sim.land.bridges[c.bridge].half));
    const want = this.stalled ? 0 : Math.min(FAST, Math.sqrt(2 * BRAKE * Math.max(0, gap)));
    const was = this.halted;
    this.v = want < this.v ? Math.max(want, this.v - BRAKE * 1.6 * dt) : Math.min(want, this.v + 0.9 * dt);
    if (gap < 0.3) this.v = 0;
    this.s = this.wrap(this.s + this.v * dt);
    // The shutters take a moment to close
    this.shut = this.stage === 1 && this.halted ? 4 : this.shut - dt;
    for (const f of this.parts) f.tough = this.shut <= 0;
    if (this.stage === 1 && !was && this.halted && !this.stalled) {
      this.wait = 3;
      sim.events.push({ k: 'cut', title: 'It has stopped', words: 'Its armor is open. Wreck it car by car before they mend the track' });
      sim.radio('trainStops', 5, true);
    }
    if (this.stage === 1) this.mend(dt);
    this.place(dt);
    this.warn(dt);
  }
  /** Soldiers climb down from the coach and mend the line, as long as there is a coach. */
  private mend(dt: number): void {
    const { sim } = this;
    const c = this.stop;
    this.crew = this.crew.filter((f) => f.alive);
    if (!c || !this.halted || this.stalled) return;
    const coach = this.parts.find((f) => f.kind === 'coach')!;
    if (!this.crew.length && coach.alive && (this.wait -= dt) <= 0) {
      this.wait = 16;
      const e = this.cars[0];
      const edge = this.on(c.s - (c.bridge < 0 ? 4 : sim.land.bridges[c.bridge].half + 5));
      for (let i = 0; i < CREW; i++) {
        const side = i % 2 ? 3.2 : -3.2;
        const [x, z] = [e.x + Math.cos(e.yaw) * side + Math.sin(e.yaw) * (4 + i), e.z - Math.sin(e.yaw) * side + Math.cos(e.yaw) * (4 + i)];
        const f = sim.foe('trooper', x, z, e.yaw);
        f.home = { x: edge.x + Math.cos(e.yaw) * side * 0.6, z: edge.z - Math.sin(e.yaw) * side * 0.6 };
        this.crew.push(f);
      }
      sim.radio('trainCrew', 4);
    }
    const busy = this.crew.filter((f) => flat(f, f.home) < 9).length;
    c.done += (busy / CREW) * (dt / MEND[+(c.bridge >= 0)]);
    if (c.done < 1) return;
    this.cuts = this.cuts.filter((q) => q !== c);
    if (c.bridge >= 0) {
      const b = this.spans.find((q) => q.bridge === c.bridge)!;
      sim.land.bridges[c.bridge].down = false;
      Object.assign(b.foe, { alive: true, hp: 260, gone: 0 });
      b.foe.block!.top = b.foe.y;
    }
    // Back on board
    for (const f of this.crew) [f.alive, f.away] = [false, true];
    this.crew = [];
    sim.events.push({ k: 'horn', x: this.x, z: this.z });
    sim.radio('trainRolls', 4, true);
  }
  /** You hear it before you see it. */
  private warn(dt: number): void {
    const { sim } = this;
    this.whistle -= dt;
    if (this.halted || sim.me.state !== 'flying' || this.whistle > 0) return;
    const e = this.cars[0];
    if (flat(e, sim.me) > 300) return;
    this.whistle = 26;
    sim.events.push({ k: 'horn', x: e.x, z: e.z });
    if (!this.stage) sim.radio('trainNear', 4);
  }
  private blow(dt: number): void {
    const { sim } = this;
    this.v = mix(this.v, 0, ease(1, dt));
    const was = this.burning;
    this.burning += dt;
    this.cars.forEach((c, i) => {
      for (const k of [0, 1]) {
        const at = 0.3 + i * 0.55 + k * 1.9;
        if (was < at && this.burning >= at) sim.events.push({ k: 'boom', x: c.x, y: c.y + 2, z: c.z, size: k ? 0.9 : 1.5 });
      }
    });
    if (was < 0.3 && this.burning >= 0.3) sim.blast(this.x, this.y + 2, this.z, 24, 30);
    if (was < 4 && this.burning >= 4) sim.events.push({ k: 'creak', x: this.x, z: this.z });
    this.place(dt);
    if (this.burning > 7) sim.finish('won');
  }
  /** How far the crew is, from 0 to 1. */
  get mended(): number {
    return clamp(this.stop?.done ?? 0);
  }
}
