// The rules. Runs without a screen, in steps of 1/60 second, and always the same way for the same inputs.
// It never touches the drawing: it lists what happened in `events`, and the picture and sound react to that.
import { BRIDGE, CRASH, EDGE, FORT, HOME, Land, RADAR, road, track, type Block } from './land';
import { clamp, ease, flat, mix, rng, towards, turn, type Point, type Spot } from './util';

export const STEP = 1 / 60;
export const TOP_SPEED = 40;
const CRUISE = 13;
export const GUN_ROUNDS = 700;
export const ROCKETS = 38;

/** What the player wants, this step. */
export interface Command {
  /** Direction to fly, up to length 1. */
  x: number;
  z: number;
  /** Where the crosshair is on the ground (mouse). */
  at: Point | null;
  /** Which way the thumb points (touch), as a heading. */
  way: number | null;
  /** Buttons only: the helicopter picks targets in front of it. */
  auto: boolean;
  gun: boolean;
  rocket: boolean;
}
export const IDLE: Command = { x: 0, z: 0, at: null, way: null, auto: false, gun: false, rocket: false };

export type Kind = 'tank' | 'pickup' | 'trooper' | 'flak' | 'sam' | 'radar' | 'command' | 'barracks' | 'fuel' | 'tower' | 'tent' | 'lorry';
export type Mode = 'calm' | 'fight' | 'search';

interface Spec {
  hp: number;
  /** Hit radius and height. */
  r: number;
  tall: number;
  /** How much of a gun round gets through the armor. */
  soft: number;
  /** How far it sees, and how far it shoots. */
  sees: number;
  range: number;
  eye: number;
  speed: number;
  boom: number;
}
const thing = (hp: number, r: number, tall: number, soft: number, boom: number): Spec => ({ hp, r, tall, soft, sees: 0, range: 0, eye: 0, speed: 0, boom });
export const SPECS: Record<Kind, Spec> = {
  tank: { hp: 150, r: 3.4, tall: 2.6, soft: 0.3, sees: 130, range: 115, eye: 2.6, speed: 7, boom: 1.5 },
  pickup: { hp: 34, r: 2.7, tall: 2.3, soft: 1, sees: 115, range: 95, eye: 2.4, speed: 14, boom: 1 },
  trooper: { hp: 5, r: 1.1, tall: 2, soft: 1, sees: 85, range: 70, eye: 1.8, speed: 4, boom: 0 },
  flak: { hp: 60, r: 2.2, tall: 2.2, soft: 0.8, sees: 150, range: 135, eye: 2, speed: 0, boom: 1 },
  sam: { hp: 75, r: 3.4, tall: 4, soft: 0.6, sees: 190, range: 185, eye: 4, speed: 0, boom: 1.6 },
  radar: thing(130, 4.6, 10, 0.5, 2),
  command: thing(420, 8, 7.5, 0.35, 2.8),
  barracks: thing(130, 6.5, 4, 0.5, 1.8),
  fuel: thing(45, 3.2, 5, 0.9, 2.6),
  tower: thing(26, 1.8, 7.5, 1, 0.7),
  tent: thing(16, 3, 2.7, 1, 0.5),
  lorry: thing(40, 3.2, 3, 1, 1.2),
};

export interface Foe extends Point {
  id: number;
  kind: Kind;
  yaw: number;
  /** Where its gun points: heading and tilt. */
  aim: number;
  tilt: number;
  hp: number;
  alive: boolean;
  /** Seconds since it was destroyed. */
  gone: number;
  mode: Mode;
  /** 0 to 1: how sure it is that it sees you. */
  sure: number;
  sees: boolean;
  last: Spot;
  forget: number;
  wait: number;
  burst: number;
  /** The SAM's grip on you, 0 to 1. */
  lock: number;
  moving: number;
  home: Spot;
  /** Vehicles: the line they follow, how far along they are, and the stretch they patrol. */
  line?: Line;
  s: number;
  lane: number;
  beat: [number, number];
  dir: number;
  block?: Block;
  /** Seconds since you last hurt it, for its marker. */
  hurt: number;
}
export type ShotKind = 'gun' | 'mg' | 'shell' | 'rocket' | 'sam';
export interface Shot extends Point {
  kind: ShotKind;
  mine: boolean;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  harm: number;
  age: number;
  from: Kind | 'me';
}
export type Airman = Point & { state: 'wait' | 'run' | 'lift' | 'aboard' | 'home' | 'lost'; t: number; yaw: number; moving: number };
export type Happening =
  | { k: 'boom'; x: number; y: number; z: number; size: number; what?: Kind | 'me' | 'rocket' | 'shell' | 'sam' }
  | { k: 'spark'; x: number; y: number; z: number; mine: boolean; hard: boolean }
  | { k: 'puff'; x: number; y: number; z: number; wet: boolean }
  | { k: 'fire'; x: number; y: number; z: number; yaw: number; what: ShotKind; mine: boolean }
  | { k: 'ouch'; harm: number; x: number; z: number }
  | { k: 'say'; words: string; keep: number; now: boolean }
  | { k: 'lock' | 'launch' | 'aboard' | 'home' | 'landed' | 'lift' | 'fall' | 'fresh' | 'empty' | 'end' };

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
    const t = (d - this.at[lo]) / (this.at[hi] - this.at[lo]);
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

export class Sim {
  readonly land = new Land();
  private r = rng(7);
  t = 0;
  me = {
    x: HOME.x, y: 7.2, z: HOME.z, vx: 0, vy: 0, vz: 0, yaw: 0.9, hp: 100,
    /** How it leans, from the way it speeds up. */
    ax: 0, az: 0,
    state: 'parked' as 'parked' | 'flying' | 'falling' | 'gone',
    clock: 0, spin: 0, gun: GUN_ROUNDS, rockets: ROCKETS, lives: 3, wait: 0, reload: 0, side: 1, cable: 0, calm: 9, storm: 0,
  };
  foes: Foe[] = [];
  shots: Shot[] = [];
  crew: Airman[] = [];
  events: Happening[] = [];
  /** What the guns are on now, for the marker. */
  target: Foe | null = null;
  aimAt: Point = { x: 0, y: 0, z: 0 };
  /** How things stand. A goal that fails still lets the mission end. */
  goals = { radar: 'open', command: 'open', crew: 'open' } as Record<'radar' | 'command' | 'crew', 'open' | 'done' | 'lost'>;
  over: '' | 'won' | 'lost' = '';
  score = { kills: 0, hits: 0, shots: 0, harm: {} as Record<string, number>, deaths: [] as string[] };
  private roadLine = new Line(road);
  private trackLine = new Line(track);
  private said = new Set<string>();
  private lastHarm: string = '';
  private dry = -99;

  constructor() {
    this.place();
  }

  // ---------- the hand-made layout ----------
  private foe(kind: Kind, x: number, z: number, yaw = 0, more: Partial<Foe> = {}): Foe {
    const f: Foe = {
      id: this.foes.length, kind, x, z, y: this.land.floor(x, z), yaw, aim: yaw, tilt: 0, hp: SPECS[kind].hp, alive: true, gone: 0, mode: 'calm', sure: 0, sees: false, last: { x, z }, forget: 0,
      wait: this.r() * 2, burst: 0, lock: 0, moving: 0, home: { x, z }, s: 0, lane: 0, beat: [0, 0], dir: 1, hurt: 99, ...more,
    };
    this.foes.push(f);
    return f;
  }
  private solid(f: Foe, w: number, d: number, tall: number): void {
    f.block = { x: f.x, z: f.z, w, d, yaw: f.yaw, top: f.y + tall };
    this.land.blocks.push(f.block);
  }
  private place(): void {
    const Q = Math.PI / 2;
    this.solid(this.foe('radar', RADAR.x, RADAR.z), 3.6, 3.1, 6.5);
    this.foe('flak', RADAR.x + 13, RADAR.z + 8, 0.6);
    this.solid(this.foe('command', FORT.x + 22, FORT.z - 21), 7.1, 4.6, 7.4);
    this.solid(this.foe('barracks', FORT.x - 12, FORT.z - 24), 6.1, 2.9, 3.6);
    this.solid(this.foe('barracks', FORT.x - 30, FORT.z - 22, Q), 6.1, 2.9, 3.6);
    this.foe('sam', FORT.x + 8, FORT.z + 24, -2);
    this.foe('flak', FORT.x - 26, FORT.z + 15, -1.2);
    for (const [x, z] of [[33, 14], [33, 23], [25, 27]]) this.solid(this.foe('fuel', FORT.x + x, FORT.z + z), 2.7, 2.7, 4.6);
    this.foe('tower', FORT.x - 40, FORT.z - 30);
    this.foe('tower', FORT.x + 40, FORT.z + 31);
    for (const [x, z] of [[-10, 22], [-18, 27]]) this.foe('tent', FORT.x + x, FORT.z + z, 0.2);
    this.foe('lorry', FORT.x - 4, FORT.z + 13, 1.2);
    this.foe('lorry', FORT.x + 12, FORT.z + 11, 1.5);
    const east = this.roadLine.near({ x: 100, z: 6 });
    const drive = (kind: Kind, line: Line, from: number, to: number, s: number) => this.foe(kind, 0, 0, 0, { line, beat: [from, to], s });
    drive('tank', this.roadLine, this.roadLine.near({ x: 20, z: 60 }), east, east - 20);
    drive('tank', this.roadLine, this.roadLine.near({ x: 150, z: 0 }), this.roadLine.near({ x: 250, z: -10 }), this.roadLine.near({ x: 160, z: 0 }));
    drive('pickup', this.roadLine, this.roadLine.near({ x: -110, z: 88 }), this.roadLine.near({ x: 60, z: 30 }), this.roadLine.near({ x: -20, z: 68 }));
    drive('pickup', this.trackLine, 4, this.trackLine.length - 4, 90);
    const squad = (x: number, z: number, n: number, wide: number) => {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.28 + this.r();
        this.foe('trooper', x + Math.sin(a) * wide * (0.5 + this.r() * 0.6), z + Math.cos(a) * wide * (0.5 + this.r() * 0.6), a);
      }
    };
    squad(FORT.x - 6, FORT.z + 6, 5, 12);
    squad(RADAR.x + 5, RADAR.z + 9, 3, 5);
    squad(CRASH.x - 22, CRASH.z + 14, 3, 6);
    squad(CRASH.x + 20, CRASH.z + 22, 3, 6);
    this.foe('pickup', CRASH.x - 6, CRASH.z + 34, 2.6);
    this.foes.forEach((f) => f.line && this.seat(f));
    for (const [x, z] of [[-7, 4], [-9, 1]]) this.crew.push({ x: CRASH.x + x, z: CRASH.z + z, y: this.land.floor(CRASH.x + x, CRASH.z + z), state: 'wait', t: 0, yaw: 0.6, moving: 0 });
  }
  /** Puts a vehicle on its road, on the right-hand side. */
  private seat(f: Foe): void {
    const p = f.line!.place(f.s);
    [f.x, f.z] = [p.x - Math.cos(p.yaw) * f.lane, p.z + Math.sin(p.yaw) * f.lane];
    f.y = this.land.floor(f.x, f.z);
  }

  private say(words: string, keep = 3.5, once = true, now = false): void {
    if (once && this.said.has(words)) return;
    this.said.add(words);
    this.events.push({ k: 'say', words, keep, now });
  }

  // ---------- one step ----------
  step(c: Command): void {
    const dt = STEP;
    this.t += dt;
    this.fly(c, dt);
    if (this.me.state === 'flying') this.shoot(c, dt);
    this.winch(c, dt);
    for (const f of this.foes) this.think(f, dt);
    this.move(dt);
    this.judge();
  }

  private fly(c: Command, dt: number): void {
    const me = this.me;
    const land = this.land;
    me.clock += dt;
    me.calm += dt;
    const push = Math.hypot(c.x, c.z);
    if (me.state === 'gone') {
      if (me.clock > 2.6 && !this.over) this.fresh();
      return;
    }
    if (me.state === 'falling') {
      me.vy -= 9 * dt;
      me.yaw += me.spin * dt;
      me.vx *= 1 - 0.5 * dt;
      me.vz *= 1 - 0.5 * dt;
      me.x += me.vx * dt;
      me.y += me.vy * dt;
      me.z += me.vz * dt;
      if (me.y < land.top(me.x, me.z) + 1.2) {
        me.state = 'gone';
        me.clock = 0;
        this.boom(me.x, me.y, me.z, 2.2, 'me');
        this.splash(me.x, me.y, me.z, 9, 40);
        if (!me.lives) this.finish('lost');
      }
      return;
    }
    const home = flat(me, HOME) < 10;
    if (me.state === 'parked') {
      me.vx = me.vz = 0;
      me.y = mix(me.y, land.floor(me.x, me.z) + 1.6, ease(5, dt));
      if (push > 0.2) {
        me.state = 'flying';
        this.events.push({ k: 'lift' });
      } else {
        me.hp = Math.min(100, me.hp + 22 * dt);
        me.gun = Math.min(GUN_ROUNDS, me.gun + 260 * dt);
        me.rockets = Math.min(ROCKETS, me.rockets + 12 * dt);
        for (const a of this.crew)
          if (a.state === 'aboard') {
            Object.assign(a, { state: 'home', x: me.x + 2.5, z: me.z + 1, t: 0 });
            this.events.push({ k: 'home' });
          }
        return;
      }
    }
    // Weight: speed is gained and lost at a limited rate, so it drifts through turns
    const k = push > 1 ? 1 / push : 1;
    let [wx, wz] = [c.x * k * TOP_SPEED, c.z * k * TOP_SPEED];
    // The storm at the edge
    const out = Math.max(Math.abs(me.x), Math.abs(me.z)) - EDGE;
    me.storm = clamp((out + 25) / 45);
    if (out > 0) {
      const s = clamp(out / 30) * 60;
      if (Math.abs(me.x) > EDGE) wx -= Math.sign(me.x) * s;
      if (Math.abs(me.z) > EDGE) wz -= Math.sign(me.z) * s;
      this.say("Nothing but sand out there. Turning us round.", 3);
    }
    const lifting = this.crew.find((a) => a.state === 'run' || a.state === 'lift');
    if (push < 0.1) {
      // Hands off: it settles into a hover, over the person it is winching if there is one
      const pull = lifting ?? (home ? HOME : null);
      if (pull && flat(me, pull) < 13) {
        wx = clamp((pull.x - me.x) * 1.2, -5, 5);
        wz = clamp((pull.z - me.z) * 1.2, -5, 5);
      }
    }
    const [dx, dz] = [wx - me.vx, wz - me.vz];
    const need = Math.hypot(dx, dz);
    const most = push < 0.1 ? 15 : 27;
    const a = Math.min(need * 2.6, most) / (need || 1);
    const [ax, az] = [dx * a, dz * a];
    me.vx += ax * dt;
    me.vz += az * dt;
    me.x += me.vx * dt;
    me.z += me.vz * dt;
    me.ax = mix(me.ax, ax + me.vx * 0.22, ease(5, dt));
    me.az = mix(me.az, az + me.vz * 0.22, ease(5, dt));
    // Height looks after itself: it climbs only as early as it has to, so it stays low behind cover
    const speed = Math.hypot(me.vx, me.vz);
    const clear = lifting ? 9.5 : CRUISE;
    let want = land.top(me.x, me.z) + clear;
    for (let i = 1; i <= 8; i++) {
      const s = i * 0.24;
      want = Math.max(want, land.top(me.x + me.vx * s, me.z + me.vz * s) + clear - Math.max(0, s - 0.35) * 17);
    }
    for (let i = 0; i < 4; i++) want = Math.max(want, land.top(me.x + [6, -6, 0, 0][i], me.z + [0, 0, 6, -6][i]) + 7);
    const landing = home && push < 0.1 && speed < 7 && flat(me, HOME) < 8;
    if (landing) want = land.floor(me.x, me.z) + 1.5;
    const rise = clamp((want - me.y) * 2.6, landing ? -5 : -11, 24);
    me.vy = mix(me.vy, rise, ease(7, dt));
    me.y = Math.max(me.y + me.vy * dt, land.top(me.x, me.z) + 1.5);
    if (landing && me.y < land.floor(me.x, me.z) + 1.9 && flat(me, HOME) < 3) {
      me.state = 'parked';
      me.vy = 0;
      this.events.push({ k: 'landed' });
    }
    // The nose follows the crosshair or the thumb. With buttons only, it follows the way you fly, or the target
    let face = me.yaw;
    if (c.at && flat(c.at, me) > 4) face = Math.atan2(c.at.x - me.x, c.at.z - me.z);
    else if (c.way !== null) face = c.way;
    else if (c.auto && this.target && (c.gun || c.rocket)) face = Math.atan2(this.target.x - me.x, this.target.z - me.z);
    else if (push > 0.1) face = Math.atan2(c.x, c.z);
    me.yaw = towards(me.yaw, face, 4.4 * dt);
  }

  private fresh(): void {
    const me = this.me;
    Object.assign(me, { x: HOME.x, y: this.land.floor(HOME.x, HOME.z) + 1.6, z: HOME.z, vx: 0, vy: 0, vz: 0, ax: 0, az: 0, hp: 100, yaw: 0.9, state: 'parked', clock: 0, gun: GUN_ROUNDS, rockets: ROCKETS, cable: 0, calm: 9 });
    for (const f of this.foes) [f.mode, f.sure, f.lock] = ['calm', 0, 0];
    this.events.push({ k: 'fresh' });
    this.say(me.lives === 2 ? 'New helicopter. Try to bring this one back.' : 'Last one. The army is asking about the other two.', 4);
  }

  // ---------- your weapons ----------
  /** Light aim assist: which target the crosshair, thumb or nose is close enough to. */
  private pick(c: Command): Foe | null {
    const me = this.me;
    let [best, found]: [number, Foe | null] = [1, null];
    for (const f of this.foes) {
      if (!f.alive) continue;
      const far = flat(f, me);
      if (far > 135) continue;
      let miss: number;
      if (c.at) miss = Math.max(0, flat(f, c.at) - SPECS[f.kind].r) / 4.5;
      else {
        const off = Math.abs(turn(c.way ?? me.yaw, Math.atan2(f.x - me.x, f.z - me.z)));
        miss = off / (c.way !== null ? 0.3 : 0.95) + far / 400;
        if (c.way !== null || c.auto) miss *= SPECS[f.kind].range ? 0.8 : 1;
        if (far > 115) continue;
      }
      if (f === this.target) miss *= 0.75;
      if (miss < best && this.land.clear(me, { x: f.x, y: f.y + SPECS[f.kind].tall * 0.7, z: f.z })) [best, found] = [miss, f];
    }
    return found;
  }

  private shoot(c: Command, dt: number): void {
    const me = this.me;
    if (((this.t * 60) | 0) % 6 === 0 || !this.target?.alive) this.target = this.pick(c);
    const f = this.target;
    if (f) this.aimAt = { x: f.x, y: f.y + Math.min(1.4, SPECS[f.kind].tall * 0.5), z: f.z };
    else if (c.at) this.aimAt = { ...c.at };
    else {
      const w = c.way ?? me.yaw;
      const [x, z] = [me.x + Math.sin(w) * 55, me.z + Math.cos(w) * 55];
      this.aimAt = { x, z, y: this.land.top(x, z) };
    }
    me.wait -= dt;
    me.reload -= dt;
    const at = this.aimAt;
    const fire = (kind: 'gun' | 'rocket', fast: number, side: number, fwd: number, spread: number, harm: number) => {
      const [s, k] = [Math.sin(me.yaw), Math.cos(me.yaw)];
      const o = { x: me.x + s * fwd + k * side, y: me.y - 0.9, z: me.z + k * fwd - s * side };
      let far = Math.hypot(at.x - o.x, at.y - o.y, at.z - o.z) || 1;
      // Moving targets are led for you
      const t = far / fast;
      const lead = f && f.moving ? f.moving * SPECS[f.kind].speed * t : 0;
      const [tx, tz] = [at.x + Math.sin(f?.yaw ?? 0) * lead, at.z + Math.cos(f?.yaw ?? 0) * lead];
      far = Math.hypot(tx - o.x, at.y - o.y, tz - o.z) || 1;
      const j = () => (this.r() - 0.5) * 2 * spread;
      const [x, y, z] = [(tx - o.x) / far + j(), (at.y - o.y) / far + j() * 0.6, (tz - o.z) / far + j()];
      this.shots.push({ ...o, kind, mine: true, vx: x * fast, vy: y * fast, vz: z * fast, life: kind === 'gun' ? 0.75 : 2, harm, age: 0, from: 'me' });
      this.events.push({ k: 'fire', ...o, yaw: me.yaw, what: kind, mine: true });
    };
    // Nothing leaves until the nose has come most of the way round
    const lined = Math.abs(turn(me.yaw, Math.atan2(at.x - me.x, at.z - me.z))) < 0.6;
    if (c.gun && lined && me.wait <= 0) {
      if (me.gun >= 1) {
        me.gun--;
        me.wait = 0.075;
        this.score.shots++;
        fire('gun', 230, 0, 5.6, 0.013, 5);
      } else {
        me.wait = 0.4;
        this.events.push({ k: 'empty' });
      }
    }
    if (c.rocket && lined && me.reload <= 0) {
      if (me.rockets >= 1) {
        me.rockets--;
        me.side = -me.side;
        me.reload = 0.21;
        fire('rocket', 95, me.side * 1.6, 1.5, 0.014, 34);
      } else {
        me.reload = 0.5;
        this.events.push({ k: 'empty' });
        if (this.t - this.dry > 25) this.say('Out of rockets. Home is that way.', 3, false);
        this.dry = this.t;
      }
    }
  }

  // ---------- the winch ----------
  private winch(c: Command, dt: number): void {
    const me = this.me;
    const speed = Math.hypot(me.vx, me.vz);
    let busy = this.crew.some((a) => a.state === 'run' || a.state === 'lift');
    const flying = me.state === 'flying';
    let down = false;
    for (const a of this.crew) {
      a.moving = 0;
      a.t += dt;
      const ground = this.land.floor(a.x, a.z);
      if (a.state === 'home') {
        const to = { x: HOME.x + 18, z: HOME.z - 14 };
        if (flat(a, to) > 2) this.walk(a, to, 3.5, dt);
        a.y = this.land.floor(a.x, a.z);
        continue;
      }
      if (a.state === 'aboard' && !flying && me.state !== 'parked') {
        a.state = 'lost';
        this.say('We lost them. I have no joke for that.', 4);
      }
      if (a.state === 'wait') {
        a.y = Math.max(ground, a.y - 12 * dt);
        // One at a time
        if (flying && !busy && speed < 9 && flat(a, me) < 15) [a.state, busy] = ['run', true];
      }
      if (a.state !== 'run' && a.state !== 'lift') continue;
      if (!flying || speed > 11 || flat(a, me) > 20 || (me.calm < 0.05 && a.state === 'lift')) {
        a.state = 'wait';
        a.t = 0;
        continue;
      }
      down = true;
      const under = { x: me.x, z: me.z };
      if (a.state === 'run') {
        a.y = ground;
        if (flat(a, under) > 1.3) this.walk(a, under, 5.5, dt);
        else if (me.cable > 0.97) [a.state, a.t] = ['lift', 0];
      } else {
        a.x = mix(a.x, me.x, ease(6, dt));
        a.z = mix(a.z, me.z, ease(6, dt));
        a.y = mix(ground, me.y - 1.6, clamp(a.t / 1.6));
        if (a.t >= 1.6) {
          a.state = 'aboard';
          this.events.push({ k: 'aboard' });
          const left = this.crew.filter((q) => q.state === 'wait').length;
          this.say(left ? "That's one. Hold her steady." : "That's both. Take us home.", 3.5);
        }
      }
    }
    const lifting = this.crew.some((a) => a.state === 'lift');
    me.cable = clamp(me.cable + (down ? (lifting ? 0 : dt / 0.9) : -dt / 0.6));
    void c;
  }
  private walk(a: Spot & { yaw: number; moving: number }, to: Spot, speed: number, dt: number): boolean {
    const w = Math.atan2(to.x - a.x, to.z - a.z);
    a.yaw = towards(a.yaw, w, 8 * dt);
    const [x, z] = [a.x + Math.sin(a.yaw) * speed * dt, a.z + Math.cos(a.yaw) * speed * dt];
    const land = this.land;
    const [ax, az] = [a.x + Math.sin(a.yaw) * 1.5, a.z + Math.cos(a.yaw) * 1.5];
    if (land.height(ax, az) < 0.6 || Math.abs(land.top(ax, az) - land.floor(a.x, a.z)) > 1.7) return false;
    [a.x, a.z, a.moving] = [x, z, 1];
    return true;
  }

  // ---------- the enemy ----------
  private think(f: Foe, dt: number): void {
    f.hurt += dt;
    if (!f.alive) {
      f.gone += dt;
      return;
    }
    const spec = SPECS[f.kind];
    f.moving = 0;
    if (!spec.range) return;
    const me = this.me;
    const radar = this.goals.radar === 'open';
    // Without the radar, the missile site only sees what flies right up to it
    const blind = f.kind === 'sam' && !radar;
    const far = flat(f, me);
    if (((this.t * 60) | 0) % 9 === f.id % 9) {
      const sight = blind ? 70 : spec.sees;
      f.sees = me.state === 'flying' && far < sight && this.land.clear({ x: f.x, y: f.y + spec.eye, z: f.z }, me);
      if (f.sees) {
        f.last = { x: me.x, z: me.z };
        f.forget = 9;
        // Shouts to the others
        if (f.sure >= 1) for (const o of this.foes) if (o.alive && o.mode === 'calm' && flat(o, f) < 60) [o.mode, o.last, o.forget] = ['search', { ...f.last }, 9];
      }
    }
    f.sure = clamp(f.sure + (f.sees ? dt / 0.6 : -dt / 1.6));
    f.forget -= dt;
    f.mode = f.sees && f.sure >= 1 ? 'fight' : f.forget > 0 ? 'search' : 'calm';
    if (f.mode === 'fight') this.say('They see us. Put a hill between us and them.', 3.5, true, true);
    const want = f.mode === 'calm' ? (f.line || f.kind === 'trooper' ? f.yaw : f.home === f ? f.yaw : f.aim + 0.25 * dt) : Math.atan2(f.last.x - f.x, f.last.z - f.z);
    f.aim = towards(f.aim, want, (f.kind === 'tank' ? 1.3 : 2.4) * dt);
    f.tilt = mix(f.tilt, f.mode === 'fight' ? Math.atan2(me.y - f.y - 2, Math.max(8, far)) : f.kind === 'sam' ? 0.5 : 0.05, ease(4, dt));
    if (f.line) this.drive(f, far, dt);
    else if (f.kind === 'trooper') this.march(f, far, dt);
    this.attack(f, far, blind, dt);
  }

  private drive(f: Foe, far: number, dt: number): void {
    const line = f.line!;
    const spec = SPECS[f.kind];
    let goal: number | null = null;
    if (f.mode === 'calm') {
      if (f.s >= f.beat[1] - 1) f.dir = -1;
      if (f.s <= f.beat[0] + 1) f.dir = 1;
      goal = f.dir > 0 ? f.beat[1] : f.beat[0];
    } else if (f.mode === 'search' || far > spec.range * 0.75) goal = clamp(line.near(f.last), f.beat[0] - 60, f.beat[1] + 60);
    let speed = 0;
    if (goal !== null && Math.abs(goal - f.s) > 4) {
      f.dir = Math.sign(goal - f.s);
      speed = spec.speed * (f.mode === 'calm' ? 0.6 : 1);
    }
    const p = line.place(f.s);
    const ahead = f.dir > 0 ? p.yaw : p.yaw + Math.PI;
    let lane = 1.9 * f.dir;
    for (const o of this.foes) {
      if (o === f || !(o.line || o.kind === 'lorry') || flat(o, f) > 13) continue;
      if (Math.abs(turn(ahead, Math.atan2(o.x - f.x, o.z - f.z))) > 0.9) continue;
      if (!o.alive) lane = -2.6 * f.dir;
      else if (o.dir === f.dir) speed = 0;
    }
    f.lane = mix(f.lane, lane, ease(1.2, dt));
    f.yaw = towards(f.yaw, ahead, 1.6 * dt);
    if (Math.abs(turn(f.yaw, ahead)) > 0.7) speed = 0;
    f.s += f.dir * speed * dt;
    f.moving = speed / spec.speed;
    this.seat(f);
  }

  private march(f: Foe, far: number, dt: number): void {
    if (f.mode === 'calm') {
      if (flat(f, f.home) > 6) this.walk(f, f.home, 2, dt);
      else if (((this.t + f.id * 1.7) % 9) < 3) this.walk(f, { x: f.home.x + Math.sin(f.id * 2 + Math.floor(this.t / 9)) * 9, z: f.home.z + Math.cos(f.id * 3 + Math.floor(this.t / 9)) * 9 }, 1.6, dt);
    } else if (flat(f, f.home) < 34 && (f.mode === 'search' ? flat(f, f.last) > 10 : far > 42)) this.walk(f, f.last, 4.2, dt);
    else f.yaw = towards(f.yaw, f.aim, 6 * dt);
    f.y = this.land.floor(f.x, f.z);
  }

  private attack(f: Foe, far: number, blind: boolean, dt: number): void {
    const me = this.me;
    f.wait -= dt;
    const spec = SPECS[f.kind];
    if (f.kind === 'sam') {
      // You hear the lock build, and hiding breaks it
      const on = f.mode === 'fight' && far < (blind ? 70 : spec.range) && f.wait <= 0;
      if (on && f.lock === 0) this.events.push({ k: 'lock' });
      f.lock = clamp(f.lock + (on ? dt / (blind ? 3 : 1.9) : -dt * 1.5));
      if (f.lock >= 1) {
        [f.lock, f.wait] = [0, 7];
        const [s, k] = [Math.sin(f.aim), Math.cos(f.aim)];
        this.shots.push({ x: f.x + s * 2, y: f.y + 4, z: f.z + k * 2, kind: 'sam', mine: false, vx: s * 22, vy: 17, vz: k * 22, life: 7, harm: 42, age: 0, from: 'sam' });
        this.events.push({ k: 'launch' }, { k: 'fire', x: f.x, y: f.y + 3, z: f.z, yaw: f.aim, what: 'sam', mine: false });
        this.say('Missile! Get behind something solid!', 2.5, false, true);
      }
      return;
    }
    const lined = Math.abs(turn(f.aim, Math.atan2(me.x - f.x, me.z - f.z))) < 0.14;
    if (f.mode !== 'fight' || far > spec.range || !lined || f.wait > 0) return;
    const gun = {
      tank: { kind: 'shell', fast: 85, harm: 26, off: 0.045, high: 1.9, fwd: 4.5, many: 1, gap: 0, rest: 3.4 },
      pickup: { kind: 'mg', fast: 105, harm: 3, off: 0.055, high: 2, fwd: 1, many: 6, gap: 0.1, rest: 1.7 },
      flak: { kind: 'mg', fast: 135, harm: 4, off: 0.05, high: 1.5, fwd: 2.4, many: 9, gap: 0.075, rest: 1.5 },
      trooper: { kind: 'mg', fast: 110, harm: 1.3, off: 0.075, high: 1.3, fwd: 0.7, many: 2, gap: 0.13, rest: 1.5 },
    }[f.kind as 'tank' | 'pickup' | 'flak' | 'trooper'];
    const o = { x: f.x + Math.sin(f.aim) * gun.fwd, y: f.y + gun.high, z: f.z + Math.cos(f.aim) * gun.fwd };
    const t = far / gun.fast;
    // They lead you, but not perfectly: speed and turns make them miss
    const lead = 0.7 + this.r() * 0.35;
    const [dx, dy, dz] = [me.x + me.vx * t * lead - o.x, me.y + me.vy * t * 0.5 - o.y, me.z + me.vz * t * lead - o.z];
    const d = Math.hypot(dx, dy, dz);
    const j = () => (this.r() - 0.5) * 2 * gun.off;
    this.shots.push({ ...o, kind: gun.kind as ShotKind, mine: false, vx: (dx / d + j()) * gun.fast, vy: (dy / d + j()) * gun.fast, vz: (dz / d + j()) * gun.fast, life: (spec.range * 1.25) / gun.fast, harm: gun.harm, age: 0, from: f.kind });
    this.events.push({ k: 'fire', ...o, yaw: f.aim, what: gun.kind as ShotKind, mine: false });
    f.burst++;
    f.wait = f.burst % gun.many ? gun.gap : gun.rest * (0.8 + this.r() * 0.5);
  }

  // ---------- shots and damage ----------
  private move(dt: number): void {
    const me = this.me;
    for (const s of this.shots) {
      s.age += dt;
      s.life -= dt;
      if (s.kind === 'sam') {
        // It turns only so fast: a sharp turn or a hill beats it
        const fast = Math.min(62, 28 + s.age * 26);
        const [dx, dy, dz] = [me.x - s.x, me.y - s.y, me.z - s.z];
        const d = Math.hypot(dx, dy, dz) || 1;
        const v = Math.hypot(s.vx, s.vy, s.vz);
        const k = me.state === 'flying' && s.age > 0.35 ? ease(2.1, dt) : 0;
        const [nx, ny, nz] = [mix(s.vx / v, dx / d, k), mix(s.vy / v, dy / d, k), mix(s.vz / v, dz / d, k)];
        const n = Math.hypot(nx, ny, nz);
        [s.vx, s.vy, s.vz] = [(nx / n) * fast, (ny / n) * fast, (nz / n) * fast];
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      const big = s.kind === 'rocket' || s.kind === 'shell' || s.kind === 'sam';
      if (!s.mine) {
        const reach = s.kind === 'sam' ? 4 : 2.6;
        if (me.state === 'flying' && Math.hypot(s.x - me.x, (s.y - me.y) * 1.2, s.z - me.z) < reach) {
          s.life = 0;
          this.hurt(s.harm, s);
          if (big) this.boom(s.x, s.y, s.z, s.kind === 'sam' ? 1 : 0.6, s.kind as 'sam' | 'shell');
          else this.events.push({ k: 'spark', x: s.x, y: s.y, z: s.z, mine: false, hard: true });
          continue;
        }
      } else {
        const f = this.foes.find((q) => q.alive && this.inside(q, s));
        if (f) {
          s.life = 0;
          this.score.hits++;
          if (s.kind === 'rocket') {
            this.boom(s.x, s.y, s.z, 0.75, 'rocket');
            this.strike(f, s.harm);
            this.splash(s.x, s.y, s.z, 7.5, 24, f);
          } else {
            this.events.push({ k: 'spark', x: s.x, y: s.y, z: s.z, mine: true, hard: SPECS[f.kind].soft < 0.7 });
            this.strike(f, s.harm * SPECS[f.kind].soft);
          }
          continue;
        }
      }
      const floor = this.land.top(s.x, s.z);
      if (s.y <= floor && s.age > 0.04) {
        s.life = 0;
        const wet = floor <= 0.01;
        if (big) {
          this.boom(s.x, floor + 0.3, s.z, s.kind === 'sam' ? 1 : 0.7, s.kind as 'rocket');
          if (s.mine) this.splash(s.x, floor, s.z, 7.5, 24);
        } else this.events.push({ k: 'puff', x: s.x, y: floor, z: s.z, wet });
      } else if (s.life <= 0 && s.kind === 'sam') this.boom(s.x, s.y, s.z, 0.6, 'sam');
    }
    this.shots = this.shots.filter((s) => s.life > 0);
  }
  private inside(f: Foe, s: Point): boolean {
    if (s.y > f.y + SPECS[f.kind].tall + 0.8 || s.y < f.y - 2) return false;
    if (f.block) {
      const b = f.block;
      const [dx, dz] = [s.x - b.x, s.z - b.z];
      const [c, n] = [Math.cos(b.yaw), Math.sin(b.yaw)];
      return Math.abs(dx * c - dz * n) < b.w + 0.5 && Math.abs(dx * n + dz * c) < b.d + 0.5;
    }
    return flat(f, s) < SPECS[f.kind].r;
  }
  private boom(x: number, y: number, z: number, size: number, what: Extract<Happening, { k: 'boom' }>['what']): void {
    this.events.push({ k: 'boom', x, y, z, size, what });
  }
  private splash(x: number, y: number, z: number, wide: number, harm: number, not?: Foe): void {
    for (const f of this.foes) {
      if (!f.alive || f === not) continue;
      const d = Math.max(0, flat(f, { x, z }) - SPECS[f.kind].r * 0.7);
      if (d < wide && Math.abs(f.y - y) < 9) this.strike(f, harm * (1 - d / wide));
    }
  }
  /** Hurts an enemy. Public so that tests can use it. */
  strike(f: Foe, harm: number): void {
    if (!f.alive) return;
    f.hp -= harm;
    f.hurt = 0;
    if (f.mode === 'calm') [f.mode, f.last, f.forget] = ['search', { x: this.me.x, z: this.me.z }, 9];
    if (f.hp > 0) return;
    f.alive = false;
    this.score.kills++;
    const spec = SPECS[f.kind];
    if (f.block) f.block.top = f.y + 1.4;
    if (spec.boom) this.boom(f.x, f.y + 1.2, f.z, spec.boom, f.kind);
    if (f.kind === 'fuel') this.splash(f.x, f.y, f.z, 17, 75);
    else if (spec.boom > 1) this.splash(f.x, f.y, f.z, 6, 18);
    if (f.kind === 'radar') {
      this.goals.radar = 'done';
      this.say("Radar's down. Their missiles just went half blind.", 4.5);
    }
    if (f.kind === 'command') {
      this.goals.command = 'done';
      this.say('Command post is gone. Somebody is having a bad Monday.', 4.5);
    }
    if (f.kind === 'sam') this.say('SAM site down. I can breathe again.', 3.5);
    if (f.kind === 'fuel') this.say('Fuel. Always shoot the fuel.', 3);
    if (f.kind === 'tank') this.say('Scratch one tank.', 2.5);
  }
  private hurt(harm: number, from: Shot): void {
    const me = this.me;
    me.hp -= harm;
    if (harm >= 10) {
      me.calm = 0;
      [me.vx, me.vz] = [me.vx + from.vx * 0.12, me.vz + from.vz * 0.12];
    }
    this.lastHarm = from.from;
    this.score.harm[from.from] = (this.score.harm[from.from] ?? 0) + harm;
    this.events.push({ k: 'ouch', harm, x: from.x - from.vx, z: from.z - from.vz });
    if (me.hp < 35) this.say('We are more hole than helicopter. Get us home.', 4, true, true);
    if (me.hp > 0) return;
    me.hp = 0;
    me.lives--;
    me.state = 'falling';
    me.clock = 0;
    me.spin = (this.r() < 0.5 ? -1 : 1) * (4 + this.r() * 2);
    me.vy = 3;
    this.score.deaths.push(this.lastHarm);
    this.events.push({ k: 'fall' });
  }

  private judge(): void {
    const g = this.goals;
    if (g.crew === 'open' && this.crew.every((a) => a.state === 'home' || a.state === 'lost')) g.crew = this.crew.some((a) => a.state === 'home') ? 'done' : 'lost';
    if (!this.over && g.command === 'done' && g.crew !== 'open' && this.me.state !== 'falling') this.finish('won');
    if (this.t > 1.5) this.say('Two of ours went down north-east. The base in the middle has to go too. Your call.', 6);
    if (flat(this.me, CRASH) < 60 && this.me.state === 'flying') this.say('I see them. Hover over them and I will drop the winch.', 4);
  }
  private finish(how: 'won' | 'lost'): void {
    if (this.over) return;
    this.over = how;
    this.events.push({ k: 'end' });
  }
}
export { BRIDGE, CRASH, FORT, HOME, RADAR };
