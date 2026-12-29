// What happens in the mining test: the ship, its charges, loose ore, falling rock and the tractor beam.
import { CORE, Ground, NX, NZ, force, xOf, yOf, zOf, type Nodule, type Point } from './ground';

export interface Input {
  /** Sideways and forward, each from -1 to 1. */
  side: number; ahead: number;
  /** -1 sinks, 1 rises. */
  lift: number;
  yaw: number; pitch: number;
  beam: boolean;
}
export const still = (): Input => ({ side: 0, ahead: 0, lift: 0, yaw: 0, pitch: -0.35, beam: false });

export interface Ship extends Point {
  vx: number; vy: number; vz: number; yaw: number;
  /** Height above the ground that the player has chosen. */
  hover: number;
  /** Lean, for drawing. */
  roll: number; nose: number;
  /** Seconds of tumbling left, and how it spins. */
  tumble: number; spinX: number; spinZ: number; turnX: number; turnZ: number;
}
export interface Shot extends Point { vx: number; vy: number; vz: number; age: number }
export interface Ore extends Point {
  id: number; vx: number; vy: number; vz: number; r: number; whole: boolean; worth: number;
  /** Seconds in the beam, and seconds in it without getting closer. */
  held: number; stuck: number; rest: boolean;
}
export interface Falling extends Point {
  id: number; cells: number[]; r: number; vy: number; wait: number; fell: number;
  turnX: number; turnZ: number; spinX: number; spinZ: number;
  /** Undersides, measured from the middle. */
  feet: Point[];
}
export type News =
  | { t: 'blast'; charges: Point[]; broken: number[] }
  | { t: 'shatter'; at: Point }
  | { t: 'thud'; piece: Falling }
  | { t: 'stick'; at: Point }
  | { t: 'got'; whole: boolean; at: Point };

export const SHIP = 2.3;
const TOP = 23, HOVER = 5.2, LOW = 2.9, HIGH = 26, BEAM = 27;

export const aim = (yaw: number, pitch: number): Point => ({
  x: -Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch),
});

export class Sim {
  readonly ship: Ship;
  readonly charges: Point[] = [];
  readonly shots: Shot[] = [];
  readonly ores: Ore[] = [];
  readonly falling: Falling[] = [];
  /** What just happened, for the drawing. The reader empties it. */
  news: News[] = [];
  whole = 0; bits = 0; worth = 0; used = 0;
  time = 0;
  private next = 1;
  private cool = 0;

  constructor(readonly ground: Ground) {
    const x = NX / 2, z = NZ / 2;
    this.ship = { x, y: ground.floor(x, 63, z) + HOVER, z, vx: 0, vy: 0, vz: 0, yaw: 0, hover: HOVER, roll: 0, nose: 0, tumble: 0, spinX: 0, spinZ: 0, turnX: 0, turnZ: 0 };
    // Facing the strongest stain in sight, so there is something to dig straight away
    let best = 0;
    for (let yaw = 0; yaw < 6.28; yaw += 0.07) for (let pitch = -0.7; pitch < 0; pitch += 0.05) {
      const e = this.eye(yaw, pitch), d = aim(yaw, pitch), hit = ground.ray(e.x, e.y, e.z, d.x, d.y, d.z, 60);
      const v = hit && hit.cell >= 0 ? ground.stain[hit.cell]! * (1.3 - hit.t / 60) : 0;
      if (v > best) { best = v; this.ship.yaw = yaw; }
    }
  }

  /** Where the player's aim starts: just above the ship as seen on screen, but never inside rock. */
  eye(yaw: number, pitch: number): Point {
    const s = this.ship, up = { x: Math.sin(yaw) * Math.sin(pitch), y: Math.cos(pitch), z: Math.cos(yaw) * Math.sin(pitch) };
    const hit = this.ground.ray(s.x, s.y, s.z, up.x, up.y, up.z, 4.8);
    const d = hit ? Math.max(0, hit.t - 0.6) : 4.2;
    return { x: s.x + up.x * d, y: s.y + up.y * d, z: s.z + up.z * d };
  }
  /** The point the player is aiming at. */
  target(yaw: number, pitch: number): Point {
    const e = this.eye(yaw, pitch), d = aim(yaw, pitch);
    return this.ground.ray(e.x, e.y, e.z, d.x, d.y, d.z, 120) ?? { x: e.x + d.x * 120, y: e.y + d.y * 120, z: e.z + d.z * 120 };
  }

  /** Fires one charge at whatever is aimed at. */
  plant(yaw: number, pitch: number): boolean {
    if (this.cool > 0 || this.ship.tumble > 0) return false;
    this.cool = 0.12;
    const s = this.ship, g = this.target(yaw, pitch);
    const d = Math.hypot(g.x - s.x, g.y - s.y, g.z - s.z) || 1, v = 85 / d;
    this.shots.push({ x: s.x, y: s.y, z: s.z, vx: (g.x - s.x) * v, vy: (g.y - s.y) * v, vz: (g.z - s.z) * v, age: 0 });
    return true;
  }

  /** Sets off every planted charge. */
  boom(): boolean {
    if (!this.charges.length) return false;
    const all = this.charges.splice(0), b = this.ground.blast(all);
    this.used += all.length;
    const away = (p: Point) => {
      let x = 0, y = 0, z = 0;
      for (const c of all) {
        const d = Math.max(1, Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z)), w = 1 / d ** 4;
        x += (p.x - c.x) * w; y += (p.y - c.y) * w; z += (p.z - c.z) * w;
      }
      const l = Math.hypot(x, y, z) || 1;
      return { x: x / l, y: y / l, z: z / l };
    };
    this.news.push({ t: 'blast', charges: all, broken: b.broken });
    // Ore already lying about is thrown, or shattered if it is too close
    for (const o of [...this.ores]) {
      const f = force(all, o.x, o.y, o.z);
      if (f < 0.1) continue;
      const d = away(o), v = Math.min(16, 5 + f * 4);
      if (o.whole && f >= 3) { this.ores.splice(this.ores.indexOf(o), 1); this.scatter(o, o.worth, d); continue; }
      o.vx += d.x * v; o.vy += Math.abs(d.y) * v + 4; o.vz += d.z * v; o.rest = false;
    }
    for (const n of b.shattered) this.scatter(n, n.cells.length, away(n));
    for (const n of b.freed) this.free(n, away(n), force(all, n.x, n.y, n.z));
    for (const cells of b.pieces) this.drop(cells);
    const s = this.ship, f = force(all, s.x, s.y, s.z);
    if (f > 0.2) this.knock(away(s), Math.min(34, 13 + f * 12));
    return true;
  }

  private free(n: Nodule, d: Point, f: number): void {
    const v = f > 0.4 ? 4 : 0.5;
    this.ores.push({ id: this.next++, x: n.x, y: n.y, z: n.z, vx: d.x * v, vy: v * 1.4, vz: d.z * v, r: n.r * 0.85, whole: true, worth: n.cells.length, held: 0, stuck: 0, rest: false });
  }
  private scatter(at: Point, worth: number, d: Point): void {
    this.news.push({ t: 'shatter', at: { x: at.x, y: at.y, z: at.z } });
    for (let k = 0; k < 6; k++) {
      const a = k * 1.05 + at.x, v = 3 + (k % 3) * 2;
      this.ores.push({
        id: this.next++, x: at.x, y: at.y, z: at.z, vx: d.x * 4 + Math.cos(a) * v, vy: 8 + (k % 2) * 4, vz: d.z * 4 + Math.sin(a) * v,
        r: 0.36, whole: false, worth: worth / 18, held: 0, stuck: 0, rest: false,
      });
    }
  }
  private drop(cells: number[]): void {
    let x = 0, y = 0, z = 0;
    for (const c of cells) { x += xOf(c) + 0.5; y += yOf(c) + 0.5; z += zOf(c) + 0.5; }
    x /= cells.length; y /= cells.length; z /= cells.length;
    const low = new Map<number, number>();
    let r = 1;
    for (const c of cells) {
      const k = xOf(c) + zOf(c) * NX;
      low.set(k, Math.min(low.get(k) ?? 99, yOf(c)));
      r = Math.max(r, Math.hypot(xOf(c) + 0.5 - x, zOf(c) + 0.5 - z));
    }
    const every = Math.max(1, Math.floor(low.size / 60));
    const feet = [...low].filter((_, i) => i % every === 0).map(([k, j]) => ({ x: (k % NX) + 0.5 - x, y: j - y, z: Math.floor(k / NX) + 0.5 - z }));
    const id = this.next++, lazy = 0.35 / (1 + r * 0.15);
    this.falling.push({ id, cells, x, y, z, r, vy: 0, wait: 0.25 + (id % 3) * 0.08, fell: 0, turnX: 0, turnZ: 0, spinX: ((id * 7) % 5 - 2) * lazy, spinZ: ((id * 3) % 5 - 2) * lazy, feet });
  }

  private knock(d: Point, v: number): void {
    const s = this.ship;
    s.vx += d.x * v; s.vz += d.z * v; s.vy += Math.max(0.45, d.y) * v * 0.75;
    s.tumble = 0.9 + v * 0.03;
    // Whole turns, so it ends the right way up
    const turns = v > 24 ? 2 : 1;
    s.spinX = (-(d.x * Math.sin(s.yaw) + d.z * Math.cos(s.yaw)) >= 0 ? -1 : 1) * turns * Math.PI * 2 / s.tumble;
    s.spinZ = (Math.abs(d.x * Math.cos(s.yaw) - d.z * Math.sin(s.yaw)) > 0.6 ? 1 : 0) * Math.PI * 2 / s.tumble;
  }

  step(dt: number, by: Input): void {
    this.time += dt;
    this.cool -= dt;
    this.fly(dt, by);
    for (const s of [...this.shots]) this.shoot(s, dt);
    for (const f of [...this.falling]) this.fall(f, dt);
    this.haul(dt, by);
  }

  private fly(dt: number, by: Input): void {
    const s = this.ship, g = this.ground;
    const turn = Math.atan2(Math.sin(by.yaw - s.yaw), Math.cos(by.yaw - s.yaw));
    if (s.tumble > 0) {
      s.tumble -= dt;
      s.turnX += s.spinX * dt; s.turnZ += s.spinZ * dt;
      s.vy -= 26 * dt;
      if (s.tumble <= 0) s.turnX = s.turnZ = 0;
    } else {
      s.yaw += turn * Math.min(1, 7 * dt);
      const l = Math.max(1, Math.hypot(by.side, by.ahead)), sin = Math.sin(by.yaw), cos = Math.cos(by.yaw);
      const wx = (cos * by.side - sin * by.ahead) / l * TOP, wz = (-sin * by.side - cos * by.ahead) / l * TOP;
      const k = 1 - Math.exp(-3.4 * dt);
      s.vx += (wx - s.vx) * k; s.vz += (wz - s.vz) * k;
      s.hover = Math.min(HIGH, Math.max(LOW, s.hover + by.lift * 13 * dt));
      // The highest ground under the ship, and just ahead of it so that it climbs in time
      let under = 0;
      for (let n = 0; n < 9; n++) {
        const a = n * Math.PI / 4, r = n < 8 ? 1.9 : 0;
        under = Math.max(under, g.floor(s.x + Math.cos(a) * r, s.y, s.z + Math.sin(a) * r));
      }
      const speed = Math.hypot(s.vx, s.vz);
      if (speed > 2) for (let n = 1; n <= 3; n++) {
        const x = s.x + s.vx / speed * (2 + n * speed * 0.11), z = s.z + s.vz / speed * (2 + n * speed * 0.11);
        let y = Math.floor(s.y);
        while (y < 64 && g.solidAt(x, y, z)) y++;
        under = Math.max(under, g.floor(x, y, z) - n + 1);
      }
      const want = Math.max(-20, Math.min(24, (under + s.hover - s.y) * 4.2));
      s.vy += (want - s.vy) * (1 - Math.exp(-7 * dt));
    }
    // Small steps, so that it never passes through a wall
    const n = Math.max(1, Math.ceil(Math.hypot(s.vx, s.vy, s.vz) * dt / 0.8));
    for (let i = 0; i < n; i++) {
      s.x += s.vx * dt / n; s.y += s.vy * dt / n; s.z += s.vz * dt / n;
      s.x = Math.min(NX - 9, Math.max(9, s.x)); s.z = Math.min(NZ - 9, Math.max(9, s.z));
      const p = g.eject(s, SHIP);
      if (p) {
        const into = s.vx * p.x + s.vy * p.y + s.vz * p.z, back = s.tumble > 0 ? 1.45 : 1;
        if (into < 0) { s.vx -= p.x * into * back; s.vy -= p.y * into * back; s.vz -= p.z * into * back; }
      }
    }
    const right = s.vx * Math.cos(s.yaw) - s.vz * Math.sin(s.yaw), fore = -s.vx * Math.sin(s.yaw) - s.vz * Math.cos(s.yaw);
    const k = 1 - Math.exp(-6 * dt);
    s.roll += (-right / TOP * 0.42 + turn * 0.35 - s.roll) * k;
    s.nose += (-fore / TOP * 0.24 - s.nose) * k;
  }

  private shoot(s: Shot, dt: number): void {
    s.age += dt;
    if (s.age > 1) s.vy -= 40 * dt;
    const v = Math.hypot(s.vx, s.vy, s.vz), hit = this.ground.ray(s.x, s.y, s.z, s.vx / v, s.vy / v, s.vz / v, v * dt);
    if (hit) {
      const p = { x: hit.x + hit.nx * 0.2, y: hit.y + hit.ny * 0.2, z: hit.z + hit.nz * 0.2 };
      this.charges.push(p);
      this.news.push({ t: 'stick', at: p });
    } else { s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; }
    if (hit || s.age > 4) this.shots.splice(this.shots.indexOf(s), 1);
  }

  private fall(f: Falling, dt: number): void {
    f.wait -= dt;
    if (f.wait > 0) return;
    f.vy -= 30 * dt;
    f.y += f.vy * dt; f.fell -= f.vy * dt;
    f.turnX += f.spinX * dt; f.turnZ += f.spinZ * dt;
    const s = this.ship;
    if (s.tumble <= 0 && Math.hypot(s.x - f.x, s.z - f.z) < f.r * 0.8 + SHIP && Math.abs(s.y - f.y) < f.r * 0.7 + SHIP) {
      const d = Math.hypot(s.x - f.x, s.z - f.z) || 1;
      this.knock({ x: (s.x - f.x) / d, y: 0, z: (s.z - f.z) / d }, 15);
    }
    if (f.fell < 0.8) return;
    const cx = Math.cos(f.turnX), sx = Math.sin(f.turnX), cz = Math.cos(f.turnZ), sz = Math.sin(f.turnZ);
    for (const p of f.feet) {
      // Turned about z, then about x, as it is drawn
      const x = p.x * cz - p.y * sz, y0 = p.x * sz + p.y * cz, y = y0 * cx - p.z * sx, z = y0 * sx + p.z * cx;
      if (!this.ground.solidAt(f.x + x, f.y + y, f.z + z)) continue;
      this.falling.splice(this.falling.indexOf(f), 1);
      this.news.push({ t: 'thud', piece: f });
      return;
    }
  }

  private haul(dt: number, by: Input): void {
    const s = this.ship, g = this.ground, on = by.beam && s.tumble <= 0;
    const d = aim(by.yaw, by.pitch), goal = on ? this.target(by.yaw, by.pitch) : null;
    for (const o of [...this.ores]) {
      const dx = s.x - o.x, dy = s.y - 1.4 - o.y, dz = s.z - o.z, far = Math.hypot(dx, dy, dz);
      let pull = false;
      if (goal && far < BEAM) {
        const ahead = -(dx * d.x + dy * d.y + dz * d.z) / (far || 1);
        pull = o.held > 0 || far < 9 || ahead > 0.86 || Math.hypot(goal.x - o.x, goal.y - o.y, goal.z - o.z) < 11;
      }
      if (pull) {
        if (far < 2.4) {
          this.ores.splice(this.ores.indexOf(o), 1);
          if (o.whole) this.whole++; else this.bits++;
          this.worth += o.worth;
          this.news.push({ t: 'got', whole: o.whole, at: { x: o.x, y: o.y, z: o.z } });
          continue;
        }
        o.held += dt; o.rest = false;
        // Pulled in along a spiral. Heavy pieces answer slowly, so they swing.
        const v = Math.min(1, o.held * 2.5) * (o.whole ? 15 : 24), swirl = Math.min(6, far * 0.6);
        const wx = dx / far * v - dz / far * swirl, wz = dz / far * v + dx / far * swirl, wy = dy / far * v + 1.5;
        const k = 1 - Math.exp(-(o.whole ? 3.2 : 7) * dt), was = far;
        o.vx += (wx - o.vx) * k; o.vy += (wy - o.vy) * k; o.vz += (wz - o.vz) * k;
        if (o.whole) { const t = o.r * 2.6 * dt; s.vx -= dx / far * t; s.vy -= dy / far * t; s.vz -= dz / far * t; }
        this.roll(o, dt, o.stuck > 0.5);
        const now = Math.hypot(s.x - o.x, s.y - 1.4 - o.y, s.z - o.z);
        o.stuck = was - now > 2 * dt ? Math.max(0, o.stuck - dt * 0.3) : o.stuck + dt;
        continue;
      }
      // Dropped inside rock while being pulled through it
      if (o.stuck > 0.5) g.eject(o, o.r);
      o.held = 0; o.stuck = 0;
      if (o.rest && g.solidAt(o.x, o.y - o.r - 0.3, o.z)) continue;
      o.rest = false;
      o.vy -= 26 * dt;
      this.roll(o, dt, false);
    }
  }

  private roll(o: Ore, dt: number, ghost: boolean): void {
    const n = Math.max(1, Math.ceil(Math.hypot(o.vx, o.vy, o.vz) * dt / 0.5));
    for (let i = 0; i < n; i++) {
      o.x += o.vx * dt / n; o.y += o.vy * dt / n; o.z += o.vz * dt / n;
      o.x = Math.min(NX - 5, Math.max(5, o.x)); o.z = Math.min(NZ - 5, Math.max(5, o.z));
      const p = ghost ? null : this.ground.eject(o, o.r);
      if (!p) continue;
      const into = o.vx * p.x + o.vy * p.y + o.vz * p.z;
      if (into < 0) { o.vx -= p.x * into * 1.35; o.vy -= p.y * into * 1.35; o.vz -= p.z * into * 1.35; }
      const drag = Math.exp(-4 * dt / n);
      o.vx *= drag; o.vz *= drag;
      if (o.held === 0 && p.y > 0.5 && Math.hypot(o.vx, o.vy, o.vz) < 0.9) { o.rest = true; o.vx = o.vy = o.vz = 0; }
    }
  }
}

/** Size of the hot core round each charge. Exactly the zone that shatters ore for a single charge. */
export const cores = (charges: readonly Point[]): number[] => charges.map((c) => {
  let near = 0;
  for (const o of charges) near += 1 / (1 + (Math.hypot(c.x - o.x, c.y - o.y, c.z - o.z) / 4) ** 3);
  return CORE * Math.cbrt(near);
});
