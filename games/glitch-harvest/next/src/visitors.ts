// Visitors from other cartridges. One at a time: the yeti, the helicopter, the fireworks and the hot dog snake.
import { HALF_H, HALF_W, PAD_R, pushOut, wrapX, wrapY, type Point, type Rng } from './board';
import { FRUIT, T, type Fruit, type Sim } from './sim';
import { Trail } from './trail';

export type Who = 'yeti' | 'heli' | 'fireworks' | 'snake';
export const WHO: Who[] = ['yeti', 'heli', 'fireworks', 'snake'];

export const V = {
  from: 75, // the first visitor
  wait: 22,
  waitLeast: 12,
  rise: 1.2, // harmless while arriving
  yetiSpeed: 6.2,
  yetiStays: 28,
  yetiChews: 1.8, // after a fruit from the line
  yetiEats: 2.4, // after a thrown one
  yetiFull: 3,
  heliPasses: 3,
  heliAim: 1.7,
  heliSpeed: 22,
  heliReach: 17, // half the length of a pass
  heliWide: 1,
  heliTurn: 1.6,
  shells: 12,
  shellEvery: 1.6,
  shellFalls: 2,
  shellR: 2.7,
  snakeSpeed: 6.2,
  snakeStays: 25,
  snakeLong: 7,
  snakeMost: 14,
  snakeGap: 0.75,
  snakeR: 0.5,
};

/** Something a throw can be aimed at. */
export interface Mark extends Point { vx: number; vy: number }
export interface Yeti extends Mark { kind: 'yeti'; age: number; fed: number; chew: number; /** Sitting down, full or bored. Counts down to leaving. */ sit: number; full: boolean }
export interface Heli extends Mark { kind: 'heli'; age: number; passes: number; phase: 'aim' | 'run' | 'turn'; wait: number; line: Point & { dx: number; dy: number }; /** How far along the line the shots land. */ at: number }
export interface Fireworks extends Point { kind: 'fireworks'; age: number; shells: number; wait: number; marks: (Point & { left: number })[] }
export interface Snake extends Mark { kind: 'snake'; age: number; face: number; segs: Mark[]; trail: Trail; carried: Fruit[]; goal: Fruit | null; goalAge: number; daze: number; sink: number }
export type Visitor = Yeti | Heli | Fireworks | Snake;

export type VisitorEvent =
  | { is: 'visitor'; who: Who }
  | { is: 'bye'; who: Who }
  | { is: 'munch'; x: number; y: number }
  | { is: 'full' }
  | { is: 'strafe' }
  | { is: 'burst'; x: number; y: number }
  | { is: 'drop'; x: number; y: number; n: number };

export class Visitors {
  now: Visitor | null = null;
  private wait = 0;
  private bag: Who[] = [];

  constructor(private sim: Sim, private rng: Rng, private practice: Who | null) {}

  step(dt: number): void {
    const { sim } = this;
    if (!this.now) {
      if (sim.time < (this.practice ? 3 : V.from)) return;
      // They come in between whole-board glitches, but may stay into one.
      if (!sim.glitches.board.length) this.wait -= dt;
      if (this.wait > 0) return;
      this.arrive();
      return;
    }
    const v = this.now;
    v.age += dt;
    const stays = v.kind === 'yeti' ? this.yeti(v, dt) : v.kind === 'heli' ? this.heli(v, dt) : v.kind === 'fireworks' ? this.fireworks(v, dt) : this.snake(v, dt);
    if (stays) return;
    this.now = null;
    this.wait = this.practice ? 4 : Math.max(V.waitLeast, V.wait - (sim.time - V.from) / 30);
    sim.events.push({ is: 'bye', who: v.kind });
  }

  private arrive(): void {
    if (!this.bag.length) this.bag = [...WHO];
    const who = this.practice ?? this.bag.splice(Math.floor(this.rng() * this.bag.length), 1)[0];
    const at = this.spot(14, 22);
    if (who === 'yeti') this.now = { kind: who, ...at, vx: 0, vy: 0, age: 0, fed: 0, chew: 0, sit: 0, full: false };
    else if (who === 'heli') {
      this.now = { kind: who, ...at, vx: 0, vy: 0, age: 0, passes: V.heliPasses, phase: 'turn', wait: 0.8, line: { x: 0, y: 0, dx: 1, dy: 0 }, at: 0 };
    } else if (who === 'fireworks') this.now = { kind: who, ...at, age: 0, shells: V.shells, wait: 0.5, marks: [] };
    else {
      this.now = { kind: who, ...at, vx: 0, vy: 0, age: 0, face: 0, segs: [], trail: new Trail(at, 0, 0), carried: [], goal: null, goalAge: 0, daze: 0, sink: 0 };
      this.now.segs = Array.from({ length: V.snakeLong }, () => ({ ...at, vx: 0, vy: 0 }));
    }
    this.sim.events.push({ is: 'visitor', who });
  }

  /** A free place this far from the robot. */
  private spot(least: number, most: number): Point {
    const { sim } = this;
    let best = { x: 0, y: 0 };
    let off = Infinity;
    for (let i = 0; i < 60; i++) {
      const p = { x: (this.rng() * 2 - 1) * (HALF_W - 1.5), y: (this.rng() * 2 - 1) * (HALF_H - 1.5) };
      if (pushOut(sim.board, { ...p }, 1.2) || sim.board.hoppers.some((h) => Math.hypot(h.x - p.x, h.y - p.y) < PAD_R + 2)) continue;
      const d = sim.dist(p, sim.robot);
      const miss = Math.max(least - d, d - most, 0);
      if (miss < off) [best, off] = [p, miss];
      if (!miss) break;
    }
    return best;
  }

  /** What a throw may be aimed at. */
  marks(): Mark[] {
    const v = this.now;
    if (v?.kind === 'yeti' && v.age > V.rise && !v.sit) return [v];
    if (v?.kind === 'snake' && v.carried.length && !v.sink) return v.segs;
    return [];
  }

  /** A shot got here. True if it hit the visitor. */
  struck(p: Point): boolean {
    const { sim } = this;
    const v = this.now;
    if (v?.kind === 'yeti') {
      if (v.age < V.rise || v.sit || sim.dist(v, p) > 1.5) return false;
      v.fed++;
      v.chew = V.yetiEats;
      sim.events.push({ is: 'munch', x: v.x, y: v.y });
      if (v.fed >= V.yetiFull) {
        v.sit = 2.5;
        v.full = true;
        // His thanks.
        sim.gift({ x: v.x, y: v.y });
        sim.events.push({ is: 'full' });
      }
      return true;
    }
    if (v?.kind === 'snake') {
      if (v.sink || !v.segs.some((s) => sim.dist(s, p) < V.snakeR + 0.5)) return false;
      const n = v.carried.length;
      v.daze = 1.2;
      v.goal = null;
      sim.events.push({ is: 'drop', x: p.x, y: p.y, n });
      v.carried.forEach((f, i) => sim.spill(f, v.segs[Math.min(v.segs.length - 1, V.snakeLong + i)]));
      v.carried = [];
      return true;
    }
    return false;
  }

  /** Walks something along, with ice, slopes, edges, wrap tears and pads. */
  private walk(v: Mark, wx: number, wy: number, r: number, dt: number): void {
    const { sim } = this;
    const down = sim.glitches.downhill(v);
    const k = 1 - Math.exp(-(sim.glitches.at('ice', v) ? 0.9 : 5) * dt);
    v.vx += (wx + down.x * T.slideSkull - v.vx) * k;
    v.vy += (wy + down.y * T.slideSkull - v.vy) * k;
    v.x += v.vx * dt;
    v.y += v.vy * dt;
    sim.through(v);
    sim.keep(v, r);
    sim.offPads(v);
  }

  private yeti(v: Yeti, dt: number): boolean {
    const { sim } = this;
    if (v.age < V.rise) return true;
    if (v.sit) {
      v.sit -= dt;
      this.walk(v, 0, 0, 1, dt);
      return v.sit > 0;
    }
    if (v.age > V.yetiStays) {
      v.sit = 1.2;
      return true;
    }
    if (v.chew > 0) {
      v.chew -= dt;
      this.walk(v, 0, 0, 1, dt);
      return true;
    }
    const tail = sim.line[sim.line.length - 1];
    const to = sim.delta(v, tail ?? sim.robot);
    const d = Math.hypot(to.x, to.y) || 1;
    if (tail && d < 1.5) {
      if (sim.robot.safe <= 0) {
        sim.line.pop();
        v.chew = V.yetiChews;
        sim.events.push({ is: 'munch', x: tail.x, y: tail.y });
      }
      return true;
    }
    // With nothing to steal he only follows, at a distance.
    const speed = tail ? V.yetiSpeed + Math.min(1, sim.time / 600) : d > 4 ? 4 : 0;
    this.walk(v, (to.x / d) * speed, (to.y / d) * speed, 1, dt);
    return true;
  }

  private heli(v: Heli, dt: number): boolean {
    const { sim } = this;
    v.wait -= dt;
    const l = v.line;
    if (v.phase === 'turn') {
      v.x += v.vx * dt;
      v.y += v.vy * dt;
      if (v.wait > 0) return true;
      if (!v.passes) return false;
      const r = sim.robot;
      // Roughly across the way the robot is going. Straight along it, a long line could never get clear.
      const a = r.face + (this.rng() < 0.5 ? 1 : -1) * (Math.PI / 2 + (this.rng() - 0.5) * 1.4);
      Object.assign(l, { x: r.x + r.vx * 0.7, y: r.y + r.vy * 0.7, dx: Math.cos(a), dy: Math.sin(a) });
      [v.phase, v.wait, v.at] = ['aim', V.heliAim, -V.heliReach];
      v.passes--;
      return true;
    }
    if (v.phase === 'aim') {
      // Swings round to the start of the line.
      const k = 1 - Math.exp(-4 * dt);
      v.x += (l.x - l.dx * (V.heliReach + 5) - v.x) * k;
      v.y += (l.y - l.dy * (V.heliReach + 5) - v.y) * k;
      if (v.wait > 0) return true;
      v.phase = 'run';
      [v.vx, v.vy] = [l.dx * V.heliSpeed, l.dy * V.heliSpeed];
      sim.events.push({ is: 'strafe' });
      return true;
    }
    v.at += V.heliSpeed * dt;
    v.x += v.vx * dt;
    v.y += v.vy * dt;
    if (v.at > V.heliReach) {
      [v.phase, v.wait] = ['turn', V.heliTurn];
      return true;
    }
    let p = { x: l.x + l.dx * v.at, y: l.y + l.dy * v.at };
    if (sim.loop) p = { x: wrapX(p.x), y: wrapY(p.y) };
    this.blast(p, V.heliWide);
    return true;
  }

  private fireworks(v: Fireworks, dt: number): boolean {
    const { sim } = this;
    v.wait -= dt;
    if (v.wait <= 0 && v.shells > 0) {
      v.wait = V.shellEvery;
      v.shells--;
      const r = sim.robot;
      const near = this.rng() < 0.6;
      const a = this.rng() * Math.PI * 2;
      const d = near ? this.rng() * 2.5 : 5 + this.rng() * 8;
      const x = r.x + r.vx * 0.9 + Math.cos(a) * d;
      const y = r.y + r.vy * 0.9 + Math.sin(a) * d;
      v.marks.push({ x: sim.loop ? wrapX(x) : Math.max(-HALF_W, Math.min(HALF_W, x)), y: sim.loop ? wrapY(y) : Math.max(-HALF_H, Math.min(HALF_H, y)), left: V.shellFalls });
    }
    for (const m of v.marks) m.left -= dt;
    for (const m of v.marks.filter((m) => m.left <= 0)) {
      sim.events.push({ is: 'burst', x: m.x, y: m.y });
      this.blast(m, V.shellR);
      for (const f of sim.fruit) {
        const to = sim.delta(m, f);
        const d = Math.hypot(to.x, to.y);
        if (d < V.shellR + 1 && d > 0 && f.wait < 0.1) [f.vx, f.vy] = [(to.x / d) * 14, (to.y / d) * 14];
      }
    }
    v.marks = v.marks.filter((m) => m.left > 0);
    return v.shells > 0 || v.marks.length > 0;
  }

  /** Smashes skulls, hits the robot or cuts its line. */
  private blast(p: Point, r: number): void {
    const { sim } = this;
    for (const s of sim.skulls.filter((s) => s.rise <= 0 && sim.dist(s, p) < r + T.skullR)) sim.smash(s);
    if (sim.robot.safe > 0) return;
    if (sim.dist(sim.robot, p) < r + T.robotR * 0.6) {
      sim.hurt();
      return;
    }
    const i = sim.line.findIndex((f) => sim.dist(f, p) < r + 0.2);
    if (i >= 0) sim.cutAt(i, p);
  }

  private snake(v: Snake, dt: number): boolean {
    const { sim } = this;
    const far = v.age > V.snakeStays;
    if (far || v.sink) {
      v.sink += dt;
      return v.sink < 1.2;
    }
    if (v.age < V.rise) return true;
    v.daze = Math.max(0, v.daze - dt);
    v.goalAge += dt;
    if (!v.goal || !sim.fruit.includes(v.goal) || v.goalAge > 5) {
      // Usually the best fruit close by. If it can't get there, any other.
      const lost = v.goalAge > 5;
      let best = 0;
      const old = v.goal;
      v.goal = null;
      for (const f of sim.fruit) {
        if (f === old || sim.board.hoppers.some((h) => sim.dist(h, f) < PAD_R + 1)) continue;
        const score = lost ? this.rng() : (30 + FRUIT[f.kind].value) / (sim.dist(v, f) + 3);
        if (score > best) [best, v.goal] = [score, f];
      }
      v.goalAge = 0;
    }
    let speed = 0;
    if (v.goal && !v.daze) {
      const to = sim.delta(v, v.goal);
      const off = Math.atan2(to.y, to.x) - v.face;
      const turn = Math.atan2(Math.sin(off), Math.cos(off));
      v.face += Math.max(-5 * dt, Math.min(5 * dt, turn));
      // Slows down in tight turns, or it would circle round the fruit for ever.
      speed = V.snakeSpeed * (Math.abs(turn) > 0.8 ? 0.45 : 1);
      if (Math.hypot(to.x, to.y) < 1 && v.carried.length < V.snakeMost) {
        sim.fruit.splice(sim.fruit.indexOf(v.goal), 1);
        v.carried.push(v.goal);
        v.goal = null;
      } else if (v.carried.length >= V.snakeMost) v.sink = dt;
    }
    const from = { x: v.x, y: v.y };
    this.walk(v, Math.cos(v.face) * speed, Math.sin(v.face) * speed, 0.6, dt);
    v.trail.go(v, Math.hypot(v.x - from.x, v.y - from.y) > 1);
    const n = V.snakeLong + v.carried.length;
    while (v.segs.length < n) v.segs.push({ ...v.segs[v.segs.length - 1] });
    v.segs.length = n;
    v.segs.forEach((s, i) => {
      const at = i ? v.trail.behind(i * V.snakeGap) : v;
      const went = sim.delta(s, at);
      const quick = Math.hypot(went.x, went.y) < 1;
      [s.vx, s.vy] = quick ? [went.x / dt, went.y / dt] : [0, 0];
      [s.x, s.y] = [at.x, at.y];
    });
    // Its body is solid. The robot has to go round.
    const r = sim.robot;
    for (const s of v.segs) {
      const to = sim.delta(s, r);
      const d = Math.hypot(to.x, to.y);
      const reach = T.robotR + V.snakeR;
      if (d >= reach || d === 0) continue;
      r.x += (to.x / d) * (reach - d);
      r.y += (to.y / d) * (reach - d);
      sim.keep(r, T.robotR);
    }
    return true;
  }
}
