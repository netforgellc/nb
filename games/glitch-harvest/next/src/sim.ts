// The rules of a run. No drawing code: the same seed and the same steering always give the same run.
import { HALF_H, HALF_W, PAD_R, clearLine, makeBoard, pushOut, rngFrom, wrapX, wrapY, type Board, type Point, type Rng } from './board';
import { EVERY, TIERS, deal, none, tierFor, worth, type Offer, type Owned, type Tier } from './chips';
import { G, Glitches, RULES, type GlitchEvent, type Rule, type Tear } from './glitch';
import { Trail } from './trail';
import { Visitors, type Mark, type VisitorEvent, type Who } from './visitors';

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
  bugR: 0.6,
  bugSees: 9,
  bugRise: 1,
  stun: 1.6,
  hopperApart: 20,
  iceGrip: 1.1,
  door: 1.2, // this close to the middle of a wrap tear takes you through
  // How fast a full tilt carries things along.
  slideRobot: 3.4,
  slideBug: 2.8,
  slideFruit: 5,
  tearFruit: 7,
  // The fake fruit
  fakeFrom: 60,
  fakeWait: 40, // and up to as long again
  fakeSees: 4.2,
  fakeWakes: 0.8, // harmless while it grows its teeth
  fakeChases: 8,
  fakeQuick: 1.1, // compared to a bug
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
export interface Bug extends Point { id: number; vx: number; vy: number; rise: number; stun: number; hunting: boolean; turn: number; /** A fake fruit: an apple until the robot comes close. */ fake?: 'asleep' | 'awake'; /** Seconds a fake has been in this state. */ since?: number }
export interface Shot extends Point { kind: Kind; vx: number; vy: number; left: number; target: Mark | null }
export interface Feed { hopper: number; items: Fruit[]; bonus: number; next: number; count: number }

export type Event =
  | { is: 'pick'; kind: Kind; n: number }
  | { is: 'throw' }
  | { is: 'empty' }
  | { is: 'smash'; x: number; y: number; fake: boolean }
  | { is: 'fake'; x: number; y: number }
  | { is: 'splat'; x: number; y: number; kind: Kind }
  | { is: 'cut'; x: number; y: number; n: number }
  | { is: 'hit'; n: number }
  | { is: 'deliver'; n: number; points: number; bonus: number; seconds: number; crowns: number }
  | { is: 'feed'; i: number }
  | { is: 'warp'; x: number; y: number }
  | GlitchEvent
  | VisitorEvent
  | { is: 'saved'; x: number; y: number }
  | { is: 'refund' }
  | { is: 'offer' }
  | { is: 'over'; why: 'clock' | 'bug' };

export interface Input { x: number; y: number; throw: boolean }

export const lineBonus = (n: number) => Math.min(5, 1 + Math.max(0, n - 4) * 0.25);
export const secondsPerFruit = (t: number) => T.perFruitSeconds / (1 + t / T.fade);
export const bugsWanted = (t: number) => 4 + t * 0.06;
export const bugSpeed = (t: number) => 3.6 + 4.4 * (1 - 1 / (1 + t / 300));

/** One kind of glitch or visitor to practice, or the fake fruit. */
export type Practice = Rule | Who | 'fake';
const isRule = (p: Practice | null): p is Rule => RULES.includes(p as Rule);

/** Raise this when a change makes old challenge links unfair. */
export const RULES_NO = 1;

export class Sim {
  readonly board: Board;
  private rng: Rng;
  private ids = 0;
  time = 0;
  clock = T.clock;
  score = 0;
  over: 'clock' | 'bug' | null = null;
  robot = { x: 0, y: 0, vx: 0, vy: 0, face: -Math.PI / 2, safe: 0 };
  /** The line. The first fruit is next to the robot, the last one is the tail. */
  line: Fruit[] = [];
  fruit: Fruit[] = [];
  bugs: Bug[] = [];
  shots: Shot[] = [];
  feed: Feed | null = null;
  open = 0;
  target: Mark | null = null;
  visitors: Visitors;
  owned: Owned = none();
  /** Three chips to choose from. The game stands still until one is chosen. */
  offer: Offer[] | null = null;
  /** Fruit brought in since the last chips, and how good that makes the next ones. */
  haul = 0;
  tier: Tier = 0;
  private due = false;
  /** Tough stems: whether the next cut is still free. */
  private stems = false;
  private luck: Rng;
  private lies: Rng;
  private fakeWait = 0;
  deliveries = 0;
  delivered = 0;
  longest = 0;
  smashed = 0;
  /** Times the robot drove over a joined edge. */
  laps = 0;
  events: Event[] = [];
  glitches: Glitches;
  /** True while the edges of the board are joined up. */
  loop = false;
  private trail: Trail;
  private throwWait = 0;
  private held = false;
  private bugWait = 0;
  private fruitWait = 0;

  /** A practice run has one kind of glitch, soon and often. */
  constructor(readonly seed: number, readonly practice: Practice | null = null) {
    this.rng = rngFrom(seed);
    this.board = makeBoard(this.rng);
    // Its own dice, so that glitches don't change what else happens on a seed.
    this.glitches = new Glitches(rngFrom(seed ^ 0x5f3759df), isRule(practice) ? practice : null);
    this.visitors = new Visitors(this, rngFrom(seed ^ 0x1b873593), isRule(practice) || practice === 'fake' ? null : practice);
    this.luck = rngFrom(seed ^ 0x2545f491);
    this.lies = rngFrom(seed ^ 0x6c078965);
    if (practice) this.clock = T.clockMax;
    Object.assign(this.robot, this.board.start);
    this.trail = new Trail(this.robot, 0, 1);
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
  keep(p: Point, r: number): boolean {
    const hit = pushOut(this.board, p, r, !this.loop);
    if (this.loop) [p.x, p.y] = [wrapX(p.x), wrapY(p.y)];
    return hit;
  }

  /** Takes something that reached the middle of a wrap tear out of the other one, still going the same way. */
  through(p: Point & { vx: number; vy: number }): boolean {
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
    return this.trail.behind(d);
  }

  get speed(): number {
    return T.speed * Math.max(T.slowest, 1 - this.line.length * T.perFruit * (1 - 0.25 * this.owned.motor));
  }

  step(input: Input): void {
    if (this.over || this.offer) return;
    const dt = T.step;
    this.time += dt;
    this.glitches.step(dt, this.time, this.board, this.robot, (e) => {
      this.events.push(e);
      if (e.is === 'tear') this.stock(e.tear);
    });
    this.loop = this.glitches.on('wrap');
    this.drive(input, dt);
    this.pull(dt);
    this.moveBugs(dt);
    this.pretend(dt);
    this.visitors.step(dt);
    if (this.over) return;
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

  private end(why: 'clock' | 'bug'): void {
    this.over = why;
    this.events.push({ is: 'over', why });
  }

  private drive(input: Input, dt: number): void {
    const r = this.robot;
    r.safe = Math.max(0, r.safe - dt);
    const len = Math.hypot(input.x, input.y);
    const k = len > 1 ? 1 / len : 1;
    const ease = 1 - Math.exp(-(this.glitches.at('ice', r) ? T.iceGrip * (1 + this.owned.grip * 1.5) : T.grip) * dt);
    const down = this.glitches.downhill(r);
    const slide = T.slideRobot * (1 - 0.5 * this.owned.grip);
    r.vx += (input.x * k * this.speed + down.x * slide - r.vx) * ease;
    r.vy += (input.y * k * this.speed + down.y * slide - r.vy) * ease;
    const from = { x: r.x, y: r.y };
    r.x += r.vx * dt;
    r.y += r.vy * dt;
    if (this.keep(r, T.robotR)) {
      // Stopped by something solid: what is left is the slide along it.
      const went = this.delta(from, r);
      const v = Math.hypot(went.x, went.y) / dt;
      const most = Math.min(1, (T.speed + T.slideRobot) / Math.max(v, 1e-6));
      [r.vx, r.vy] = [(went.x / dt) * most, (went.y / dt) * most];
    }
    if (this.loop && Math.hypot(r.x - from.x, r.y - from.y) > HALF_H) this.laps++;
    const warped = this.through(r);
    if (warped) this.events.push({ is: 'warp', x: r.x, y: r.y });
    if (len > 0.1) {
      const want = Math.atan2(input.y, input.x);
      r.face += Math.atan2(Math.sin(want - r.face), Math.cos(want - r.face)) * (1 - Math.exp(-14 * dt));
    }
    this.trail.go(r, warped || Math.hypot(r.x - from.x, r.y - from.y) > 5);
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
      if (!f.wait && d < T.reach + this.owned.magnet * 0.3) {
        this.line.push(f);
        this.longest = Math.max(this.longest, this.line.length);
        this.events.push({ is: 'pick', kind: f.kind, n: this.line.length });
        return false;
      }
      if (!f.wait && d < T.magnet + this.owned.magnet * 1.1) {
        f.vx = (to.x / d) * 7;
        f.vy = (to.y / d) * 7;
      } else {
        const down = this.glitches.downhill(f);
        const rolling = down.x || down.y;
        const slow = Math.exp(-(rolling ? 2.5 : (f.vx || f.vy) && this.glitches.at('ice', f) ? 1.2 : 5) * dt);
        f.vx = down.x * T.slideFruit + (f.vx - down.x * T.slideFruit) * slow;
        f.vy = down.y * T.slideFruit + (f.vy - down.y * T.slideFruit) * slow;
        if (rolling) this.jostle(f);
        else if (Math.abs(f.vx) + Math.abs(f.vy) < 0.01) f.vx = f.vy = 0;
      }
      if (f.vx || f.vy) {
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        this.keep(f, 0.4);
      }
      return true;
    });
  }

  /** Rolling fruit pushes other fruit aside, so it heaps up instead of sitting in one spot. */
  private jostle(f: Fruit): void {
    for (const o of this.fruit) {
      const [x, y] = [f.x - o.x, f.y - o.y];
      const d = x * x + y * y;
      if (o === f || d > 0.64 || d === 0) continue;
      const k = ((0.8 - Math.sqrt(d)) / Math.sqrt(d)) * 0.25;
      f.x += x * k;
      f.y += y * k;
    }
  }

  private moveBugs(dt: number): void {
    const r = this.robot;
    const top = bugSpeed(this.time);
    for (const s of this.bugs) {
      if (s.fake === 'asleep') continue;
      if (s.rise > 0) {
        s.rise -= dt;
        if (!s.fake) continue;
        // A fake jumps back while it grows its teeth.
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        this.keep(s, T.bugR);
        continue;
      }
      let [wx, wy, ease] = [0, 0, this.glitches.at('ice', s) ? 0.7 : 3];
      const to = this.delta(s, r);
      const d = Math.hypot(to.x, to.y);
      s.hunting = s.stun <= 0 && (!!s.fake || d < T.bugSees * (s.hunting ? 1.35 : 1));
      if (s.stun > 0) {
        s.stun -= dt;
      } else if (s.hunting) {
        const quick = top * (s.fake ? T.fakeQuick : 1);
        wx = (to.x / d) * quick;
        wy = (to.y / d) * quick;
      } else {
        s.turn += (this.rng() - 0.5) * 6 * dt;
        wx = Math.cos(s.turn) * 2;
        wy = Math.sin(s.turn) * 2;
      }
      const down = this.glitches.downhill(s);
      wx += down.x * T.slideBug;
      wy += down.y * T.slideBug;
      s.vx += (wx - s.vx) * (1 - Math.exp(-ease * dt));
      s.vy += (wy - s.vy) * (1 - Math.exp(-ease * dt));
      for (const o of this.bugs) {
        const gap = Math.hypot(o.x - s.x, o.y - s.y);
        if (o !== s && o.fake !== 'asleep' && gap < 1.5 && gap > 0) {
          s.x += ((s.x - o.x) / gap) * dt * 2;
          s.y += ((s.y - o.y) / gap) * dt * 2;
        }
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      this.through(s);
      if (this.keep(s, T.bugR) && !s.hunting) s.turn += 2 * dt;
      this.offPads(s);
    }
  }

  /** Now and then one fruit is a fake. It only wakes for a robot that has something to lose. */
  private pretend(dt: number): void {
    const r = this.robot;
    const f = this.bugs.find((s) => s.fake);
    if (!f) {
      if (this.time < (this.practice === 'fake' ? 2 : T.fakeFrom)) return;
      this.fakeWait -= dt;
      if (this.fakeWait > 0) return;
      const p = this.place(0.8, this.lies);
      const d = this.dist(p, r);
      if (d < 10 || d > 22 || this.board.hoppers.some((h) => Math.hypot(h.x - p.x, h.y - p.y) < PAD_R + 5) || this.fruit.some((o) => this.dist(o, p) < 1)) return;
      this.fakeWait = this.practice === 'fake' ? 3 : T.fakeWait * (1 + this.lies());
      this.bugs.push({ id: this.ids++, ...p, vx: 0, vy: 0, rise: 0, stun: 0, hunting: false, turn: 0, fake: 'asleep', since: 0 });
      return;
    }
    f.since! += dt;
    const to = this.delta(r, f);
    const d = Math.hypot(to.x, to.y) || 1;
    if (f.fake === 'asleep') {
      if (d < T.fakeSees && this.line.length && r.safe <= 0) {
        Object.assign(f, { fake: 'awake', since: 0, rise: T.fakeWakes, vx: (to.x / d) * 6, vy: (to.y / d) * 6 });
        this.events.push({ is: 'fake', x: f.x, y: f.y });
        // Never found: it tries another place.
      } else if (f.since! > 40 && d > 24) this.bugs.splice(this.bugs.indexOf(f), 1);
    } else if (f.since! > T.fakeChases) {
      // Out of breath
      this.bugs.splice(this.bugs.indexOf(f), 1);
      this.events.push({ is: 'splat', x: f.x, y: f.y, kind: 'apple' });
    }
  }

  /** Bugs and visitors can't sit on a pad. */
  offPads(p: Point): void {
    for (const h of this.board.hoppers) {
      const g = Math.hypot(h.x - p.x, h.y - p.y);
      if (g < PAD_R + 0.8 && g > 0) {
        p.x = h.x + ((p.x - h.x) / g) * (PAD_R + 0.8);
        p.y = h.y + ((p.y - h.y) / g) * (PAD_R + 0.8);
      }
    }
  }

  /** Picks the nearest bug within 45 degrees of where the robot is heading, with a clear path to it. */
  private aim(): void {
    const r = this.robot;
    let best = this.range;
    this.target = null;
    const look = (s: Mark, extra: number) => {
      const to = this.delta(r, s);
      const d = Math.hypot(to.x, to.y) + extra;
      const off = Math.atan2(to.y, to.x) - r.face;
      if (d < best && Math.cos(off) > Math.SQRT1_2 && clearLine(this.board, r, { x: r.x + to.x, y: r.y + to.y })) {
        best = d;
        this.target = s;
      }
    };
    // A dazed bug can wait, unless it is the only one. So can visitors, a little: they don't end the run.
    // A sleeping fake is never marked: that would give it away.
    for (const s of this.bugs) if (s.rise <= 0 && s.fake !== 'asleep') look(s, s.stun > 0 ? T.throwRange / 2 : 0);
    for (const v of this.visitors.marks()) look(v, 2);
  }

  private get range(): number {
    return T.throwRange * (1 + 0.25 * this.owned.arm);
  }
  private get throwSpeed(): number {
    return T.throwSpeed * (1 + 0.25 * this.owned.arm);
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
    const v = this.throwSpeed;
    let a = r.face;
    if (s) {
      const to = this.delta(r, s);
      const t = Math.hypot(to.x, to.y) / v;
      a = Math.atan2(to.y + s.vy * t, to.x + s.vx * t);
    }
    const shoot = (a: number, target: Mark | null) => this.shots.push({ kind: f.kind, x: r.x, y: r.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, left: this.range + 2, target });
    shoot(a, s);
    // The second shot goes to one side, and looks for another bug there.
    if (this.owned.double) {
      let [b, other, best] = [a + 0.3, null as Mark | null, this.range];
      for (const o of this.bugs) {
        const to = this.delta(r, o);
        const [d, way] = [Math.hypot(to.x, to.y), Math.atan2(to.y, to.x)];
        if (o !== s && o.rise <= 0 && o.fake !== 'asleep' && d < best && Math.cos(way - r.face) > 0.5) [b, other, best] = [way, o, d];
      }
      shoot(b, other);
    }
    this.events.push({ is: 'throw' });
  }

  private moveShots(dt: number): void {
    this.shots = this.shots.filter((b) => {
      // A gentle curve towards the marked bug, so a fair throw doesn't just miss.
      if (b.target && ((this.bugs as Mark[]).includes(b.target) || this.visitors.marks().includes(b.target))) {
        const a = Math.atan2(b.vy, b.vx);
        const to = this.delta(b, b.target);
        const off = Math.atan2(to.y, to.x) - a;
        const turn = Math.max(-4 * dt, Math.min(4 * dt, Math.atan2(Math.sin(off), Math.cos(off))));
        b.vx = Math.cos(a + turn) * this.throwSpeed;
        b.vy = Math.sin(a + turn) * this.throwSpeed;
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.left -= this.throwSpeed * dt;
      this.through(b);
      const s = this.bugs.find((q) => q.rise <= 0 && this.dist(q, b) < T.bugR + 0.5);
      if (s) {
        this.smash(s);
        this.payBack(b);
        return false;
      }
      if (this.visitors.struck(b)) {
        this.payBack(b);
        return false;
      }
      if (b.left <= 0 || this.keep(b, 0.25)) {
        this.events.push({ is: 'splat', x: b.x, y: b.y, kind: b.kind });
        return false;
      }
      return true;
    });
  }

  /** Refund: some throws that hit give the fruit back, onto the tail. */
  private payBack(b: Shot): void {
    if (this.luck() >= this.owned.refund / 3) return;
    this.line.push({ id: this.ids++, kind: b.kind, x: b.x, y: b.y, vx: 0, vy: 0, age: 1, ttl: Infinity, wait: 0 });
    this.events.push({ is: 'refund' });
  }

  smash(s: Bug): void {
    this.bugs.splice(this.bugs.indexOf(s), 1);
    this.smashed++;
    this.events.push({ is: 'smash', x: s.x, y: s.y, fake: !!s.fake });
    if (s.fake) this.gift(s);
  }

  /** The robot is hit: the whole line scatters, or the run ends if there is none. */
  hurt(): void {
    if (this.robot.safe > 0 || this.over) return;
    if (!this.line.length) return this.end('bug');
    this.robot.safe = T.safe;
    this.events.push({ is: 'hit', n: this.line.length });
    this.scatter(0);
  }

  /** The line is touched at this fruit. */
  cutAt(i: number, p: Point): void {
    if (this.stems) {
      this.stems = false;
      // A moment to get clear, or the next touch would follow at once.
      this.robot.safe = Math.max(this.robot.safe, 0.8);
      this.events.push({ is: 'saved', x: p.x, y: p.y });
      return;
    }
    this.events.push({ is: 'cut', x: p.x, y: p.y, n: this.line.length - i });
    this.scatter(i);
  }

  /** Bugs against the robot and its line. */
  private touch(): void {
    const r = this.robot;
    for (const s of this.bugs) {
      if (r.safe > 0) return;
      if (s.rise > 0 || s.stun > 0 || s.fake === 'asleep') continue;
      if (this.dist(s, r) < T.robotR + T.bugR) {
        this.stop(s, r);
        this.hurt();
        return;
      }
      const i = this.line.findIndex((f) => this.dist(s, f) < T.bugR + 0.35);
      if (i < 0) continue;
      this.stop(s, this.line[i]);
      this.cutAt(i, s);
    }
  }

  /** The bug bounces off and is dazed for a moment. */
  private stop(s: Bug, from: Point): void {
    const to = this.delta(from, s);
    const d = Math.hypot(to.x, to.y) || 1;
    s.vx = (to.x / d) * 9;
    s.vy = (to.y / d) * 9;
    s.stun = T.stun;
    s.hunting = false;
  }

  /** Everything from this place in the line to the tail falls off. */
  private scatter(from: number): void {
    for (const f of this.line.splice(from)) this.spill(f, f);
  }

  /** A crown that stays until it is picked up. */
  gift(at: Point): void {
    this.spill({ id: this.ids++, kind: 'crown', x: 0, y: 0, vx: 0, vy: 0, age: 0, ttl: 0, wait: 0 }, at);
    this.fruit[this.fruit.length - 1].ttl = Infinity;
  }

  /** Throws a fruit onto the board. It lies there for a while. */
  spill(f: Fruit, at: Point): void {
    const a = this.rng() * Math.PI * 2;
    const v = 6 + this.rng() * 12;
    this.fruit.push({ ...f, x: at.x, y: at.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, ttl: T.scatterLife * (1 + 0.6 * this.owned.glue), wait: T.scatterWait });
  }

  private get perFruit(): number {
    return secondsPerFruit(this.time) + 0.25 * this.owned.crystal;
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
      this.haul += n;
      this.due ||= this.deliveries % EVERY === 0;
      this.stems = this.owned.stems > 0;
      const points = Math.round(items.reduce((a, f) => a + FRUIT[f.kind].value, 0) * bonus);
      this.events.push({ is: 'deliver', n, points, bonus, seconds: n * this.perFruit, crowns: items.filter((f) => f.kind === 'crown').length });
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
      // The chips wait until the last fruit is in.
      if (this.due) {
        this.due = false;
        this.tier = tierFor(this.haul);
        this.haul = 0;
        this.offer = deal(this.owned, this.luck, this.tier);
        this.events.push({ is: 'offer' });
      }
      return;
    }
    this.delivered++;
    this.score += FRUIT[f.kind].value * feed.bonus;
    this.clock = Math.min(T.clockMax, this.clock + this.perFruit);
    this.events.push({ is: 'feed', i: feed.count++ });
  }

  /** Takes one of the three chips, and the game goes on. */
  choose(i: number): void {
    const pick = this.offer?.[i];
    if (!pick) return;
    this.offer = null;
    if (pick === 'points') this.score += TIERS[this.tier].points;
    else if (pick === 'seconds') this.clock = Math.min(T.clockMax, this.clock + TIERS[this.tier].seconds);
    else {
      this.owned[pick] += worth(pick, this.tier, this.owned);
      if (pick === 'stems') this.stems = true;
    }
    this.robot.safe = Math.max(this.robot.safe, 1);
  }

  /** Grows new fruit and raises new bugs. */
  private fill(dt: number): void {
    this.fruitWait -= dt;
    if (this.fruitWait <= 0 && this.fruit.length < T.fruitOnBoard) {
      this.grow(6);
      this.fruitWait = 0.22;
    }
    if (!this.deliveries && this.time < 15 && !this.practice) return;
    this.bugWait -= dt;
    if (this.bugWait > 0 || this.bugs.filter((s) => !s.fake).length >= Math.min(60, bugsWanted(this.time + (this.practice ? 60 : 0)))) return;
    this.bugWait = Math.max(0.6, 2.2 - this.time / 200);
    const p = this.place(1);
    const d = this.dist(p, this.robot);
    if (d < 9 || d > 26) return;
    this.raise(p);
  }

  private raise(p: Point): void {
    if (this.dist(p, this.robot) < 7 || this.line.some((f) => this.dist(f, p) < 5)) return;
    this.bugs.push({ id: this.ids++, ...p, vx: 0, vy: 0, rise: T.bugRise, stun: 0, hunting: false, turn: this.rng() * 6.28 });
  }

  /** Fills a new tear with good fruit, and bugs to guard it. Doorways are left empty. */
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
    for (let i = 0; i < 2; i++) this.raise(inside());
  }

  private place(r: number, rng = this.rng): Point {
    const p = { x: 0, y: 0 };
    for (let i = 0; i < 20; i++) {
      p.x = (rng() * 2 - 1) * (HALF_W - r);
      p.y = (rng() * 2 - 1) * (HALF_H - r);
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
