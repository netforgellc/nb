// The rules of a run. No drawing code: the same seed and the same steering always give the same run.
import { HALF_H, HALF_W, PAD_R, clearLine, makeBoard, pushOut, rngFrom, wrapX, wrapY, type Board, type Point, type Rng } from './board';
import { G, Glitches, type GlitchEvent, type Rule, type Tear } from './glitch';

/** Everything worth tuning is here. Distances are in robot-sized units, times in seconds. */
export const T = {
  step: 1 / 120,
  speed: 8.5,
  perFruit: 0.015, // slower for each fruit
  slowest: 0.65,
  grip: 9, // how quickly the robot reaches the speed and direction asked for
  robotR: 0.7,
  spacing: 0.85,
  reach: 1.3, // fruit joins the line
  magnet: 2.8, // fruit starts to roll towards you
  clock: 60,
  clockMax: 90,
  perFruitSeconds: 2,
  fade: 320, // after this many seconds a fruit is worth half the time
  safe: 1.5,
  scatterLife: 5,
  scatterWait: 0.45,
  throwSpeed: 22,
  throwRange: 13,
  throwWait: 0.2,
  fruitOnBoard: 75,
  skullR: 0.6,
  skullSees: 9,
  skullRise: 1,
  stun: 1.6,
  hopperApart: 20,
  iceGrip: 1.1,
  door: 1.2, // this close to the middle of a wrap tear takes you through
  tape: 80, // how many places a skull remembers, ten a second
  tapeSpeed: 1.5,
  tapeTurn: 2.5, // a rewind of the whole board goes back and on again in turns this long
  tearFruit: 7,
};

export type Kind = 'cherry' | 'strawberry' | 'lemon' | 'orange' | 'apple' | 'grapes' | 'pineapple' | 'melon' | 'crown';
/** Value, how common it is, and how far from the open hopper it starts to grow. */
export const FRUIT: Record<Kind, { value: number; often: number; from: number }> = {
  cherry: { value: 10, often: 4, from: 0 },
  strawberry: { value: 20, often: 2, from: 0 },
  lemon: { value: 20, often: 2, from: 0 },
  orange: { value: 30, often: 1.4, from: 0 },
  apple: { value: 30, often: 1.4, from: 0 },
  grapes: { value: 50, often: 2, from: 15 },
  pineapple: { value: 80, often: 1.2, from: 25 },
  melon: { value: 80, often: 1.2, from: 25 },
  crown: { value: 250, often: 0.15, from: 12 },
};
export const KINDS = Object.keys(FRUIT) as Kind[];

export interface Fruit extends Point { id: number; kind: Kind; vx: number; vy: number; age: number; /** Seconds left, for scattered fruit. */ ttl: number; /** Seconds until it can be picked up. */ wait: number }
export interface Skull extends Point { id: number; vx: number; vy: number; rise: number; stun: number; hunting: boolean; turn: number; /** Where it has been, newest last. */ past: Point[]; tape: number; /** Seconds of running backwards left. */ back: number }
export interface Shot extends Point { kind: Kind; vx: number; vy: number; left: number; target: Skull | null }
export interface Feed { hopper: number; items: Fruit[]; bonus: number; next: number; count: number }

export type Event =
  | { is: 'pick'; kind: Kind; n: number }
  | { is: 'throw' }
  | { is: 'empty' }
  | { is: 'smash'; x: number; y: number }
  | { is: 'splat'; x: number; y: number; kind: Kind }
  | { is: 'cut'; x: number; y: number; n: number }
  | { is: 'hit'; n: number }
  | { is: 'deliver'; n: number; points: number; bonus: number; seconds: number }
  | { is: 'feed'; i: number }
  | { is: 'warp'; x: number; y: number }
  | GlitchEvent
  | { is: 'over'; why: 'clock' | 'skull' };

export interface Input { x: number; y: number; throw: boolean }

export const lineBonus = (n: number) => Math.min(5, 1 + Math.max(0, n - 4) * 0.25);
export const secondsPerFruit = (t: number) => T.perFruitSeconds / (1 + t / T.fade);
export const skullsWanted = (t: number) => 4 + t * 0.06;
export const skullSpeed = (t: number) => 3.6 + 4.4 * (1 - 1 / (1 + t / 300));

/** A point on the robot's path. `jump` if it got here from somewhere else at once. */
type Crumb = Point & { jump?: boolean };

export class Sim {
  readonly board: Board;
  private rng: Rng;
  private ids = 0;
  time = 0;
  clock = T.clock;
  score = 0;
  over: 'clock' | 'skull' | null = null;
  robot = { x: 0, y: 0, vx: 0, vy: 0, face: -Math.PI / 2, safe: 0 };
  /** The line. The first fruit is next to the robot, the last one is the tail. */
  line: Fruit[] = [];
  fruit: Fruit[] = [];
  skulls: Skull[] = [];
  shots: Shot[] = [];
  feed: Feed | null = null;
  open = 0;
  target: Skull | null = null;
  deliveries = 0;
  delivered = 0;
  longest = 0;
  smashed = 0;
  events: Event[] = [];
  glitches: Glitches;
  /** True while the edges of the board are joined up. */
  loop = false;
  /** Where the robot has been, oldest first, one point every CRUMB. */
  private trail: Crumb[] = [];
  private throwWait = 0;
  private held = false;
  private skullWait = 0;
  private fruitWait = 0;

  /** A practice run has one kind of glitch, soon and often. */
  constructor(readonly seed: number, readonly practice: Rule | null = null) {
    this.rng = rngFrom(seed);
    this.board = makeBoard(this.rng);
    // Its own dice, so that glitches don't change what else happens on a seed.
    this.glitches = new Glitches(rngFrom(seed ^ 0x5f3759df), practice);
    if (practice) this.clock = T.clockMax;
    Object.assign(this.robot, this.board.start);
    for (let i = 1200; i >= 0; i--) this.trail.push({ x: this.robot.x, y: this.robot.y + i * CRUMB });
    for (let i = 0; i < T.fruitOnBoard; i++) this.grow(3.5);
    for (const f of this.fruit) f.age = 1;
  }

  /** The way from one place to another: across an edge if the edges are joined and that is shorter. */
  delta(a: Point, b: Point): Point {
    const [x, y] = [b.x - a.x, b.y - a.y];
    return this.loop ? { x: wrapX(x), y: wrapY(y) } : { x, y };
  }
  dist(a: Point, b: Point): number {
    const d = this.delta(a, b);
    return Math.hypot(d.x, d.y);
  }

  /** Keeps something on the board. True if it touched something solid. */
  private keep(p: Point, r: number): boolean {
    const hit = pushOut(this.board, p, r, !this.loop);
    if (this.loop) [p.x, p.y] = [wrapX(p.x), wrapY(p.y)];
    return hit;
  }

  /** Takes something that reached the middle of a wrap tear out of the other one, still going the same way. */
  private through(p: Point & { vx: number; vy: number }): boolean {
    for (const t of this.glitches.tears) {
      if (!t.mate || t.age < G.tearOpens || Math.hypot(t.x - p.x, t.y - p.y) > T.door) continue;
      const v = Math.hypot(p.vx, p.vy);
      const [dx, dy] = v > 0.1 ? [p.vx / v, p.vy / v] : [0, 1];
      p.x = t.mate.x + dx * (T.door + 0.15);
      p.y = t.mate.y + dy * (T.door + 0.15);
      return true;
    }
    return false;
  }

  /** The place on the robot's own path this far behind it. */
  behind(d: number): Point {
    const at = this.trail.length - 1 - d / CRUMB;
    const i = Math.max(0, Math.floor(at));
    const a = this.trail[i];
    const b = this.trail[Math.min(this.trail.length - 1, i + 1)];
    const k = Math.max(0, at) - i;
    if ('jump' in b) return k < 0.5 ? { x: a.x, y: a.y } : { x: b.x, y: b.y };
    return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
  }

  get speed(): number {
    return T.speed * Math.max(T.slowest, 1 - this.line.length * T.perFruit);
  }

  step(input: Input): void {
    if (this.over) return;
    const dt = T.step;
    this.time += dt;
    this.glitches.step(dt, this.time, this.board, this.robot, (e) => {
      this.events.push(e);
      if (e.is === 'tear') this.stock(e.tear);
    });
    this.loop = this.glitches.on('wrap');
    this.drive(input, dt);
    this.pull(dt);
    this.moveSkulls(dt);
    this.aim();
    this.throwWait -= dt;
    if (input.throw && !this.held && this.throwWait <= 0) this.toss();
    this.held = input.throw;
    this.moveShots(dt);
    this.touch();
    this.deliver(dt);
    this.fill(dt);
    this.clock -= dt;
    if (this.clock <= 0) {
      this.clock = 0;
      if (!this.feed && !this.over) this.end('clock');
    }
  }

  private end(why: 'clock' | 'skull'): void {
    this.over = why;
    this.events.push({ is: 'over', why });
  }

  private drive(input: Input, dt: number): void {
    const r = this.robot;
    r.safe = Math.max(0, r.safe - dt);
    const len = Math.hypot(input.x, input.y);
    const k = len > 1 ? 1 / len : 1;
    const ease = 1 - Math.exp(-(this.glitches.at('ice', r) ? T.iceGrip : T.grip) * dt);
    r.vx += (input.x * k * this.speed - r.vx) * ease;
    r.vy += (input.y * k * this.speed - r.vy) * ease;
    const from = { x: r.x, y: r.y };
    r.x += r.vx * dt;
    r.y += r.vy * dt;
    if (this.keep(r, T.robotR)) {
      // Stopped by something solid: what is left is the slide along it.
      const went = this.delta(from, r);
      const v = Math.hypot(went.x, went.y) / dt;
      const most = Math.min(1, T.speed / Math.max(v, 1e-6));
      [r.vx, r.vy] = [(went.x / dt) * most, (went.y / dt) * most];
    }
    const warped = this.through(r);
    if (warped) this.events.push({ is: 'warp', x: r.x, y: r.y });
    if (warped || Math.hypot(r.x - from.x, r.y - from.y) > 5) this.trail.push({ x: r.x, y: r.y, jump: true });
    if (len > 0.1) {
      const want = Math.atan2(input.y, input.x);
      r.face += Math.atan2(Math.sin(want - r.face), Math.cos(want - r.face)) * (1 - Math.exp(-14 * dt));
    }
    for (;;) {
      const last = this.trail[this.trail.length - 1];
      const d = Math.hypot(r.x - last.x, r.y - last.y);
      if (d < CRUMB) break;
      this.trail.push({ x: last.x + ((r.x - last.x) / d) * CRUMB, y: last.y + ((r.y - last.y) / d) * CRUMB });
    }
    if (this.trail.length > 3000) this.trail.splice(0, 1500);
    // Fruit that just joined hurries to its place, then follows the path exactly.
    this.line.forEach((f, i) => {
      f.age += dt;
      const to = this.behind(1.1 + i * T.spacing);
      const d = this.delta(f, to);
      const go = f.wait > 0 ? 1 : Math.min(1, (22 * dt) / Math.max(Math.hypot(d.x, d.y), 1e-6));
      f.x = go === 1 ? to.x : f.x + d.x * go;
      f.y = go === 1 ? to.y : f.y + d.y * go;
      if (go === 1) f.wait = 1;
    });
  }

  /** Loose fruit rolls, gets pulled in, and joins the tail. */
  private pull(dt: number): void {
    const r = this.robot;
    this.fruit = this.fruit.filter((f) => {
      f.age += dt;
      f.wait = Math.max(0, f.wait - dt);
      f.ttl -= dt;
      if (f.ttl <= 0) return false;
      const to = this.delta(f, r);
      const d = Math.hypot(to.x, to.y);
      if (!f.wait && d < T.reach) {
        this.line.push(f);
        this.longest = Math.max(this.longest, this.line.length);
        this.events.push({ is: 'pick', kind: f.kind, n: this.line.length });
        return false;
      }
      if (!f.wait && d < T.magnet) {
        f.vx = (to.x / d) * 7;
        f.vy = (to.y / d) * 7;
      } else {
        const slow = Math.exp(-((f.vx || f.vy) && this.glitches.at('ice', f) ? 1.2 : 5) * dt);
        f.vx *= slow;
        f.vy *= slow;
      }
      if (f.vx || f.vy) {
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        this.keep(f, 0.4);
      }
      return true;
    });
  }

  private moveSkulls(dt: number): void {
    const r = this.robot;
    const top = skullSpeed(this.time);
    for (const s of this.skulls) {
      if (s.rise > 0) {
        s.rise -= dt;
        continue;
      }
      if (this.rewind(s, dt)) continue;
      let [wx, wy, ease] = [0, 0, this.glitches.at('ice', s) ? 0.7 : 3];
      const to = this.delta(s, r);
      const d = Math.hypot(to.x, to.y);
      s.hunting = s.stun <= 0 && d < T.skullSees * (s.hunting ? 1.35 : 1);
      if (s.stun > 0) {
        s.stun -= dt;
      } else if (s.hunting) {
        wx = (to.x / d) * top;
        wy = (to.y / d) * top;
      } else {
        s.turn += (this.rng() - 0.5) * 6 * dt;
        wx = Math.cos(s.turn) * 2;
        wy = Math.sin(s.turn) * 2;
      }
      s.vx += (wx - s.vx) * (1 - Math.exp(-ease * dt));
      s.vy += (wy - s.vy) * (1 - Math.exp(-ease * dt));
      for (const o of this.skulls) {
        const gap = Math.hypot(o.x - s.x, o.y - s.y);
        if (o !== s && gap < 1.5 && gap > 0) {
          s.x += ((s.x - o.x) / gap) * dt * 2;
          s.y += ((s.y - o.y) / gap) * dt * 2;
        }
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      this.through(s);
      if (this.keep(s, T.skullR) && !s.hunting) s.turn += 2 * dt;
      // Skulls can't sit on a pad.
      for (const h of this.board.hoppers) {
        const g = Math.hypot(h.x - s.x, h.y - s.y);
        if (g < PAD_R + 0.8 && g > 0) {
          s.x = h.x + ((s.x - h.x) / g) * (PAD_R + 0.8);
          s.y = h.y + ((s.y - h.y) / g) * (PAD_R + 0.8);
        }
      }
    }
  }

  /** Remembers where a skull goes, and runs it back along that path during a rewind. True while it does. */
  private rewind(s: Skull, dt: number): boolean {
    const whole = this.glitches.board.find((g) => g.rule === 'rewind' && g.warn <= 0);
    const back = whole ? Math.floor((G.boardLife - whole.left) / T.tapeTurn) % 2 === 0 : s.back <= 0 && this.glitches.at('rewind', s);
    if (whole) s.back = back ? dt : 0;
    else if (back) s.back = T.tapeTurn;
    if (s.back <= 0) {
      s.tape += dt * 10;
      if (s.tape >= 1) {
        s.tape = 0;
        s.past.push({ x: s.x, y: s.y });
        if (s.past.length > T.tape) s.past.shift();
      }
      return false;
    }
    s.back -= dt;
    s.hunting = false;
    if (s.stun > 0) s.stun -= dt;
    const from = { x: s.x, y: s.y };
    for (let go = dt * 10 * T.tapeSpeed; go > 0 && s.past.length; ) {
      // `tape` counts down here: how much of the way to the last place is still to go.
      const to = s.past[s.past.length - 1];
      const d = this.delta(s, to);
      const far = Math.hypot(d.x, d.y) > 2.5;
      const left = Math.max(s.tape, 1e-3);
      const k = far ? 1 : Math.min(1, go / left);
      s.x = wrapX(s.x + d.x * k);
      s.y = wrapY(s.y + d.y * k);
      go -= left;
      s.tape = left - Math.min(left, go + left);
      if (k === 1) {
        s.past.pop();
        s.tape = 1;
      }
    }
    const went = this.delta(from, s);
    const v = Math.max(1, Math.hypot(went.x, went.y) / dt / 12);
    [s.vx, s.vy] = [went.x / dt / v, went.y / dt / v];
    return true;
  }

  /** Picks the nearest skull within 45 degrees of where the robot is heading, with a clear path to it. */
  private aim(): void {
    const r = this.robot;
    let best = T.throwRange;
    this.target = null;
    for (const s of this.skulls) {
      if (s.rise > 0) continue;
      // A dazed skull can wait, unless it is the only one.
      const to = this.delta(r, s);
      const d = Math.hypot(to.x, to.y) + (s.stun > 0 ? T.throwRange / 2 : 0);
      const off = Math.atan2(to.y, to.x) - r.face;
      if (d < best && Math.cos(off) > Math.SQRT1_2 && clearLine(this.board, r, { x: r.x + to.x, y: r.y + to.y })) {
        best = d;
        this.target = s;
      }
    }
  }

  private toss(): void {
    this.throwWait = T.throwWait;
    const f = this.line.pop();
    if (!f) {
      this.events.push({ is: 'empty' });
      return;
    }
    const r = this.robot;
    const s = this.target;
    let a = r.face;
    if (s) {
      const to = this.delta(r, s);
      const t = Math.hypot(to.x, to.y) / T.throwSpeed;
      a = Math.atan2(to.y + s.vy * t, to.x + s.vx * t);
    }
    this.shots.push({ kind: f.kind, x: r.x, y: r.y, vx: Math.cos(a) * T.throwSpeed, vy: Math.sin(a) * T.throwSpeed, left: T.throwRange + 2, target: s });
    this.events.push({ is: 'throw' });
  }

  private moveShots(dt: number): void {
    this.shots = this.shots.filter((b) => {
      // A gentle curve towards the marked skull, so a fair throw doesn't just miss.
      if (b.target && this.skulls.includes(b.target)) {
        const a = Math.atan2(b.vy, b.vx);
        const to = this.delta(b, b.target);
        const off = Math.atan2(to.y, to.x) - a;
        const turn = Math.max(-4 * dt, Math.min(4 * dt, Math.atan2(Math.sin(off), Math.cos(off))));
        b.vx = Math.cos(a + turn) * T.throwSpeed;
        b.vy = Math.sin(a + turn) * T.throwSpeed;
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.left -= T.throwSpeed * dt;
      this.through(b);
      const s = this.skulls.find((q) => q.rise <= 0 && this.dist(q, b) < T.skullR + 0.5);
      if (s) {
        this.skulls.splice(this.skulls.indexOf(s), 1);
        this.smashed++;
        this.events.push({ is: 'smash', x: s.x, y: s.y });
        return false;
      }
      if (b.left <= 0 || this.keep(b, 0.25)) {
        this.events.push({ is: 'splat', x: b.x, y: b.y, kind: b.kind });
        return false;
      }
      return true;
    });
  }

  /** Skulls against the robot and its line. */
  private touch(): void {
    const r = this.robot;
    for (const s of this.skulls) {
      if (r.safe > 0) return;
      if (s.rise > 0 || s.stun > 0) continue;
      if (this.dist(s, r) < T.robotR + T.skullR) {
        this.stop(s, r);
        if (!this.line.length) return this.end('skull');
        r.safe = T.safe;
        this.events.push({ is: 'hit', n: this.line.length });
        this.scatter(0);
        return;
      }
      const i = this.line.findIndex((f) => this.dist(s, f) < T.skullR + 0.35);
      if (i < 0) continue;
      this.stop(s, this.line[i]);
      this.events.push({ is: 'cut', x: s.x, y: s.y, n: this.line.length - i });
      this.scatter(i);
    }
  }

  /** The skull bounces off and is dazed for a moment. */
  private stop(s: Skull, from: Point): void {
    const to = this.delta(from, s);
    const d = Math.hypot(to.x, to.y) || 1;
    s.vx = (to.x / d) * 9;
    s.vy = (to.y / d) * 9;
    s.stun = T.stun;
    s.hunting = false;
  }

  /** Everything from this place in the line to the tail falls off. */
  private scatter(from: number): void {
    for (const f of this.line.splice(from)) {
      const a = this.rng() * Math.PI * 2;
      const v = 6 + this.rng() * 12;
      this.fruit.push({ ...f, vx: Math.cos(a) * v, vy: Math.sin(a) * v, ttl: T.scatterLife, wait: T.scatterWait });
    }
  }

  private deliver(dt: number): void {
    const h = this.board.hoppers[this.open];
    if (!this.feed && this.line.length && this.dist(this.robot, h) < PAD_R) {
      const items = this.line.splice(0);
      const n = items.length;
      const bonus = lineBonus(n);
      this.feed = { hopper: this.open, items, bonus, next: 0, count: 0 };
      this.robot.safe = Math.max(this.robot.safe, 1.2);
      this.deliveries++;
      const points = Math.round(items.reduce((a, f) => a + FRUIT[f.kind].value, 0) * bonus);
      this.events.push({ is: 'deliver', n, points, bonus, seconds: n * secondsPerFruit(this.time) });
      const far = this.board.hoppers.map((_, i) => i).filter((i) => i !== this.open && Math.hypot(this.board.hoppers[i].x - h.x, this.board.hoppers[i].y - h.y) >= T.hopperApart);
      this.open = far[Math.floor(this.rng() * far.length)];
    }
    const feed = this.feed;
    if (!feed) return;
    const body = this.board.hoppers[feed.hopper].body;
    feed.next -= dt;
    // The queue slides along towards the hopper.
    feed.items.forEach((f, i) => {
      const k = 1 - Math.exp(-(i < 2 ? 16 : 7) * dt);
      f.x += (body.x - f.x) * k;
      f.y += (body.y - f.y) * k;
    });
    if (feed.next > 0) return;
    feed.next = 0.07;
    const f = feed.items.shift();
    if (!f) {
      this.feed = null;
      return;
    }
    this.delivered++;
    this.score += FRUIT[f.kind].value * feed.bonus;
    this.clock = Math.min(T.clockMax, this.clock + secondsPerFruit(this.time));
    this.events.push({ is: 'feed', i: feed.count++ });
  }

  /** Grows new fruit and raises new skulls. */
  private fill(dt: number): void {
    this.fruitWait -= dt;
    if (this.fruitWait <= 0 && this.fruit.length < T.fruitOnBoard) {
      this.grow(6);
      this.fruitWait = 0.22;
    }
    if (!this.deliveries && this.time < 15 && !this.practice) return;
    this.skullWait -= dt;
    if (this.skullWait > 0 || this.skulls.length >= Math.min(60, skullsWanted(this.time + (this.practice ? 60 : 0)))) return;
    this.skullWait = Math.max(0.6, 2.2 - this.time / 200);
    const p = this.place(1);
    const d = this.dist(p, this.robot);
    if (d < 9 || d > 26) return;
    this.raise(p);
  }

  private raise(p: Point): void {
    if (this.dist(p, this.robot) < 7 || this.line.some((f) => this.dist(f, p) < 5) || this.glitches.tears.some((t) => t.rule === 'rewind' && Math.hypot(t.x - p.x, t.y - p.y) < t.r + 1)) return;
    this.skulls.push({ id: this.ids++, ...p, vx: 0, vy: 0, rise: T.skullRise, stun: 0, hunting: false, turn: this.rng() * 6.28, past: [], tape: 0, back: 0 });
  }

  /** Fills a new tear with good fruit, and skulls to guard it. Doorways are left empty. */
  private stock(t: Tear): void {
    if (t.mate) return;
    const inside = () => {
      const a = this.rng() * Math.PI * 2;
      const d = Math.sqrt(this.rng()) * (t.r - 1);
      const p = { x: t.x + Math.cos(a) * d, y: t.y + Math.sin(a) * d };
      pushOut(this.board, p, 0.8);
      return p;
    };
    for (let i = 0; i < T.tearFruit; i++) {
      const roll = this.rng();
      const kind: Kind = i === 0 && roll < 0.4 ? 'crown' : roll < 0.5 ? 'grapes' : roll < 0.75 ? 'pineapple' : 'melon';
      this.fruit.push({ id: this.ids++, kind, ...inside(), vx: 0, vy: 0, age: 0, ttl: Infinity, wait: G.tearOpens });
    }
    if (t.rule === 'rewind') return;
    for (let i = 0; i < 2; i++) this.raise(inside());
  }

  private place(r: number): Point {
    const p = { x: 0, y: 0 };
    for (let i = 0; i < 20; i++) {
      p.x = (this.rng() * 2 - 1) * (HALF_W - r);
      p.y = (this.rng() * 2 - 1) * (HALF_H - r);
      if (!pushOut(this.board, { ...p }, r)) break;
    }
    pushOut(this.board, p, r);
    return p;
  }

  private grow(away: number): void {
    const p = this.place(0.8);
    const flat = (b: Point) => Math.hypot(b.x - p.x, b.y - p.y);
    if (this.dist(p, this.robot) < away || this.board.hoppers.some((h) => flat(h) < PAD_R + 1)) return;
    const far = flat(this.board.hoppers[this.open]);
    const can = KINDS.filter((k) => far >= FRUIT[k].from);
    let roll = this.rng() * can.reduce((a, k) => a + FRUIT[k].often, 0);
    const kind = can.find((k) => (roll -= FRUIT[k].often) <= 0) ?? 'cherry';
    this.fruit.push({ id: this.ids++, kind, ...p, vx: 0, vy: 0, age: 0, ttl: Infinity, wait: 0 });
  }
}

const CRUMB = 0.1;
