// The rules of the game, stepped at a fixed rate. No drawing, no sound, no clock.
import { Crowd, type Person } from './crowd';
import { force, HEAD_ON, knock, LIGHT, offCentre, thrown, trips, wide, type How, type Knock } from './knock';
import { apart, CELL, ice, KINDS, level, Mountain, ZONE, type Obstacle } from './mountain';

export const STEP = 1 / 120;

/** Numbers to tune by playing. Metres, seconds, radians. */
export const T = {
  /** Speeds without and with full momentum. */
  cruise: [13, 15],
  tuck: [17, 22],
  /** Seconds of clean tucking to build full momentum. */
  build: 13,
  brake: 3,
  push: 7, // speeding up, m/s per second
  turn: 2.7,
  turnTuck: 1.7,
  maxHeading: 1.35,
  scrub: 0.1,
  gravity: 13,
  hop: 4.2,
  spin: 7,
  flip: 6.3,
  clean: (35 * Math.PI) / 180,
  wobble: (75 * Math.PI) / 180,
  boost: 5,
  down: 2,
  downMin: 1,
  mash: 0.17,
  /** A clip spins you round. Seconds you have to save it, and how long you must steer against it: light, middling, hardest. */
  twirl: [1, 0.8, 0.6],
  save: [0.35, 0.25],
  /** Seconds a combo lasts without a new trick or near miss, and its limit. */
  combo: 6,
  comboMax: 10,
  /** How close to an obstacle counts as a near miss, in metres of daylight. */
  close: 0.8,
  /** Length of the first hunt in metres, what each later one adds, and the longest. All end at the gate. */
  hunt: [530, 30, 760],
  warn: 140,
  /** His speed in the first hunt, and the most he ever reaches. */
  yeti: 21.6,
  yetiMax: 23,
  huntGap: 24,
  escapeGap: 40,
};

export interface Input {
  left: boolean;
  right: boolean;
  tuck: boolean;
  brake: boolean;
  jump: boolean;
  grab: boolean;
  /** Mouse steering: the direction to ski in (0 is straight downhill), instead of left and right. */
  aim?: number;
}
export const NONE: Input = { left: false, right: false, tuck: false, brake: false, jump: false, grab: false };
const KEYS = ['left', 'right', 'tuck', 'brake', 'jump', 'grab'] as const;

export type Event =
  | { type: 'jump' | 'ramp' | 'up' | 'warn' | 'hunt' | 'escape' | 'caught' | 'saved' }
  /** Without a knock it was a bad landing, or running into somebody. */
  | { type: 'crash'; knock?: Knock }
  /** A clip. `turn` is the way it spins you: -1 left, 1 right. `hard` goes from 0 to 1, and `time` is how long you have. */
  | { type: 'twirl'; hit: Obstacle; turn: number; hard: number; time: number }
  | { type: 'flew'; metres: number; points: number }
  /** Somebody else ran into something. */
  | { type: 'smack'; knock: Knock }
  | { type: 'stagger'; knock: Knock }
  | { type: 'land' | 'wobble'; trick: string; points: number }
  | { type: 'near'; points: number }
  | { type: 'drop' | 'bowled' }
  | { type: 'gate'; level: number }
  | { type: 'bump'; who: Person['who'] }
  | { type: 'clip'; hit: Obstacle };

const turnOf = (a: number) => Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
const toward = (v: number, to: number, by: number) => (v < to ? Math.min(to, v + by) : Math.max(to, v - by));

export class Sim {
  readonly mountain: Mountain;
  readonly crowd: Crowd;
  events: Event[] = [];
  time = 0;
  /** Where the score came from. */
  won = { tricks: 0, near: 0, yeti: 0, falls: 0 };
  escapes = 0;
  /** The next trick's points are multiplied by this. */
  combo = 1;
  comboLeft = 0;
  bestCombo = 1;

  x = 0;
  y = 0;
  /** Height above the snow. */
  z = 0;
  vz = 0;
  /** Where the skis point: 0 is straight downhill, positive is right. */
  heading = 0;
  /** Where you are really moving. It trails the skis a little, which is what makes a carve. */
  going = 0;
  speed = 0;
  boost = 0;
  /** Momentum, 0 to 1. Builds in a tuck and with clean tricks; hard turns, braking and crashes spend it. */
  flow = 0;
  state: 'ski' | 'air' | 'down' | 'caught' = 'ski';
  tucked = false;
  spin = 0;
  flip = 0;
  /** Seconds of grabbing in this jump, and in the current hold. */
  grabbed = 0;
  grabbing = 0;
  /** Seconds left of a wobble, of lying in the snow, and of not being able to hit things. */
  wobbling = 0;
  downFor = 0;
  safe = 0;
  /** What you ran into, while lying down because of it. */
  fall: Knock | null = null;
  /** Spinning after a clip: the way it turns you, how far round you are, how long you have fought it, and what hit you how hard. */
  twirl: { turn: number; angle: number; time: number; limit: number; fought: number; saved: boolean; hit: Obstacle; hard: number; power: number } | null = null;

  yeti = { state: 'away' as 'away' | 'near' | 'hunt' | 'sulk', x: 0, y: 0, speed: 0, stagger: 0, cool: 0, time: 0, ahead: 0, side: 0, how: 'splat' as How };
  nextHunt: number;
  /** Zones finished before this one, from the top of the mountain. */
  level: number;
  /** On a roof, having skied or dropped onto it. */
  private riding = false;

  private last: Input = NONE;
  private lastTrick = '';
  /** Jump was pressed just before landing: hop again at once. */
  private again = false;
  private passed = new Set<string>();
  /** Keys held since before take-off do nothing in the air until pressed again. */
  private stale: Input = NONE;

  constructor(seed: number, start = 0) {
    this.mountain = new Mountain(seed);
    this.y = start;
    this.x = start ? this.mountain.route(start) : 0;
    this.level = level(start);
    this.nextHunt = this.huntAt(this.level);
    this.crowd = new Crowd(this.mountain, start);
  }

  get score(): number {
    return Math.floor(Math.max(0, this.y)) + this.won.tricks + this.won.near + this.won.yeti + this.won.falls;
  }

  /** Metres between you and him. */
  get gap(): number {
    return Math.hypot(this.x - this.yeti.x, this.y - this.yeti.y);
  }

  private huntAt(n: number): number {
    return (n + 1) * ZONE - Math.min(T.hunt[2], T.hunt[0] + n * T.hunt[1]);
  }

  get yetiSpeed(): number {
    return Math.min(T.yetiMax, T.yeti + this.level * 0.2);
  }

  step(input: Input): void {
    const dt = STEP;
    this.time += dt;
    const pressed = KEYS.some((k) => input[k] && !this.last[k]);
    if (this.state !== 'caught') {
      this.wobbling = Math.max(0, this.wobbling - dt);
      this.safe = Math.max(0, this.safe - dt);
      this.boost = Math.max(0, this.boost - dt * 2);
      if (this.state === 'ski' && (this.comboLeft -= dt) <= 0) this.combo = 1;
      if (this.state === 'ski' && this.twirl) this.spun(input, dt);
      else if (this.state === 'ski') this.ski(input, dt);
      else if (this.state === 'air') this.air(input, dt);
      else this.lie(pressed, dt);
      this.move(dt);
      this.crowd.step(this, dt);
      this.meet();
    }
    this.hunt(dt);
    this.last = { ...input };
  }

  private ski(input: Input, dt: number): void {
    let dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    this.tucked = input.tuck && !input.brake;
    const rate = (this.tucked ? T.turnTuck : T.turn) * (this.wobbling ? 0.5 : 1);
    if (input.aim !== undefined && !dir) {
      const off = Math.max(-T.maxHeading, Math.min(T.maxHeading, input.aim)) - this.heading;
      if (Math.abs(off) > rate * dt) dir = Math.sign(off);
    }
    if (dir) {
      this.heading = Math.max(-T.maxHeading, Math.min(T.maxHeading, this.heading + dir * rate * dt));
      this.speed -= this.speed * T.scrub * dt * (this.tucked ? 1 : 1.6);
    } else if (input.aim === undefined) this.heading = toward(this.heading, 0, 0.5 * dt);
    this.going += (this.heading - this.going) * Math.min(1, (8 - 5.6 * ice(this.y)) * dt);

    const hard = Math.abs(this.heading) > 0.75;
    const gain = input.brake ? -0.7 : hard ? -0.15 : this.tucked ? 1 / T.build : this.flow > 0.4 ? -0.05 : 0.05;
    this.flow = Math.max(0, Math.min(1, this.flow + gain * dt));
    const [low, high] = this.tucked ? T.tuck : T.cruise;
    const steep = Math.cos(this.heading) ** 0.7;
    const want = input.brake ? T.brake : (low + (high - low) * this.flow) * steep * (this.wobbling ? 0.75 : 1) + this.boost;
    this.speed = toward(this.speed, want, (this.speed < want ? T.push * (this.boost ? 2 : 1) : input.brake ? 15 - 10 * ice(this.y) : 5) * dt);

    const jump = (input.jump && !this.last.jump) || this.again;
    this.again = false;
    const ramp = this.mountain.ramp(Math.floor(this.y / CELL));
    const on = ramp && ramp.kind !== 'drop' && Math.abs(this.x - ramp.x) < ramp.half && this.y > ramp.y - 0.4 && this.y < ramp.y + 0.6;
    if (on) {
      this.speed += 1.5;
      this.leave(Math.min(11, 2.2 + this.speed * 0.42) + (ramp.kind === 'roof' ? 1.4 : 0) + (input.jump ? 1.3 : 0), input);
      this.events.push({ type: 'ramp' });
    } else if (jump) {
      this.leave(T.hop + this.speed * 0.08, input);
      this.events.push({ type: 'jump' });
    }
  }

  /** Spinning after a clip. Steer against it in time, or go down. */
  private spun(input: Input, dt: number): void {
    const t = this.twirl!;
    this.tucked = false;
    this.speed = toward(this.speed, 9, 3 * dt);
    t.time += dt;
    t.angle += t.turn * (t.saved ? 11 : 8 + 5 * t.hard) * dt;
    if (t.saved) {
      // Come all the way round before skiing on.
      if (Math.cos(t.angle) > 0.97) this.twirl = null;
      return;
    }
    let dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    if (!dir && input.aim !== undefined && Math.abs(input.aim - this.going) > 0.25) dir = Math.sign(input.aim - this.going);
    if (dir === -t.turn) t.fought += dt;
    if (t.fought >= T.save[t.hard ? 1 : 0]) {
      t.saved = true;
      this.wobbling = 0.8;
      this.events.push({ type: 'saved' });
    } else if (t.time >= t.limit) this.crash({ ...thrown(t.hit, -t.turn, this.going, t.power, t.hard), late: true });
  }

  private leave(vz: number, input: Input): void {
    this.twirl = null;
    this.state = 'air';
    this.vz = vz;
    this.spin = this.flip = this.grabbed = this.grabbing = 0;
    this.stale = { ...input };
    this.tucked = false;
  }

  private air(input: Input, dt: number): void {
    const held = { ...NONE };
    const stale = { ...this.stale };
    for (const k of KEYS) {
      if (!input[k]) stale[k] = false;
      held[k] = input[k] && !stale[k];
    }
    this.stale = stale;
    const s = (held.right ? 1 : 0) - (held.left ? 1 : 0);
    const f = (held.tuck ? 1 : 0) - (held.brake ? 1 : 0);
    this.spin = this.rotate(this.spin, s * T.spin, dt);
    this.flip = this.rotate(this.flip, f * T.flip, dt);
    // Jump has nothing else to do in the air, so holding it grabs too.
    this.grabbing = held.grab || held.jump ? this.grabbing + dt : 0;
    if (this.grabbing) this.grabbed += dt;
    this.z += this.vz * dt;
    this.vz -= T.gravity * dt;
    if (this.z <= 0 && this.vz < 0) this.land(held.jump);
  }

  /** Turn while held. Let go close to upright and the skier straightens up by themselves. */
  private rotate(a: number, rate: number, dt: number): number {
    if (rate) return a + rate * dt;
    const up = Math.round(a / (2 * Math.PI)) * 2 * Math.PI;
    return Math.abs(a - up) < 1.2 ? toward(a, up, 2.6 * dt) : a;
  }

  private land(jumpHeld: boolean): void {
    this.z = this.vz = 0;
    const off = Math.max(turnOf(this.spin), turnOf(this.flip));
    if (off > T.wobble) return this.crash();
    this.state = 'ski';
    const late = this.grabbing > 0.2; // still holding the skis at touchdown
    if (jumpHeld && !late) this.again = true;
    const { trick, points } = this.trick();
    this.spin = this.flip = this.grabbed = this.grabbing = 0;
    const repeat = trick === this.lastTrick;
    const got = Math.round((points * this.combo) / (repeat ? 2 : 1));
    this.won.tricks += got;
    if (trick) this.lastTrick = trick;
    if (off > T.clean || late) {
      this.wobbling = 0.8;
      this.flow *= 0.6;
      this.speed *= 0.8;
      this.combo = 1;
      this.events.push({ type: 'wobble', trick, points: got });
      return;
    }
    if (points) {
      this.boost = Math.min(9, T.boost + points / 100 - 1);
      this.flow = Math.min(1, this.flow + 0.25);
      this.comboLeft = T.combo;
      if (!repeat) this.combo = Math.min(T.comboMax, this.combo + 1);
      this.bestCombo = Math.max(this.bestCombo, this.combo);
    }
    this.events.push({ type: 'land', trick, points: got });
  }

  /** Names and prices the jump just made. */
  private trick(): { trick: string; points: number } {
    const spins = Math.round(Math.abs(this.spin) / (2 * Math.PI));
    const flips = Math.round(Math.abs(this.flip) / (2 * Math.PI));
    const grab = this.grabbed >= 0.3 ? Math.max(50, Math.floor(this.grabbed / 0.5) * 50) : 0;
    const names = [];
    if (flips) names.push((flips > 1 ? ['', '', 'Double ', 'Triple '][flips] ?? flips + '× ' : '') + (this.flip > 0 ? 'Front flip' : 'Backflip'));
    if (spins) names.push(spins * 360 + ' spin');
    if (grab) names.push('Grab');
    return { trick: names.join(' + '), points: (spins * 100 + flips * 150 + grab) * (names.length > 1 ? 1.5 : 1) };
  }

  private lie(pressed: boolean, dt: number): void {
    this.downFor -= dt + (pressed ? T.mash : 0);
    this.downTime += dt;
    if (this.stuck > 0) {
      if ((this.stuck -= dt) <= 0) this.launch();
      return;
    }
    const flying = this.z > 0 || this.vz > 0;
    this.z = Math.max(0, this.z + this.vz * dt);
    this.vz = this.z ? this.vz - T.gravity * dt : 0;
    this.peak = Math.max(this.peak, this.z);
    if (!this.fall || !flying) this.speed = toward(this.speed, 0, 8 * dt);
    if (this.z) return;
    if (this.fall && flying) this.touchdown();
    this.rested += dt;
    if (this.downFor <= 0 && this.downTime >= T.downMin && (!this.fall || this.rested > 0.25)) {
      this.state = 'ski';
      this.fall = null;
      this.heading = this.going = this.aside * 0.7;
      this.z = this.vz = 0;
      this.speed = 8;
      this.safe = 0.9;
      this.events.push({ type: 'up' });
    }
  }
  private downTime = 0;
  /** Which side of the thing you hit you ended up on: -1, 1, or 0 for a fall in the open. */
  private aside = 0;
  /** Seconds left of being stuck to something, and seconds back on the snow. */
  private stuck = 0;
  private rested = 0;
  /** Where the flight began, and its highest point. */
  private start = [0, 0];
  private peak = 0;

  /** Leaving whatever you hit. */
  private launch(): void {
    const f = this.fall!;
    this.stuck = 0;
    this.speed = f.speed;
    this.going = f.going;
    this.vz = f.up;
    this.start = [this.x, this.y];
    this.peak = this.z;
  }

  /** Back on the snow after being thrown. A good flight is worth a few points, for style. */
  private touchdown(): void {
    this.speed *= 0.55;
    const metres = Math.round(Math.hypot(this.x - this.start[0], this.y - this.start[1]));
    if (metres < 6 || this.rested) return;
    const points = metres * 2 + Math.round(this.peak * 5);
    this.won.falls += points;
    this.events.push({ type: 'flew', metres, points });
  }

  private crash(k?: Knock): void {
    this.state = 'down';
    this.downFor = T.down;
    this.downTime = this.rested = this.stuck = 0;
    this.fall = k ?? null;
    this.twirl = null;
    this.boost = this.wobbling = 0;
    this.flow *= 0.35;
    this.combo = 1;
    this.spin = this.flip = 0;
    this.tucked = false;
    this.aside = 0;
    if (!k) {
      // Out in the open the fall carries on downhill.
      this.speed *= 0.72;
      this.vz = 3;
    } else {
      if (k.how === 'splat' || k.how === 'bounce') this.aside = k.side;
      this.stuck = k.hold;
      if (k.hold) this.speed = this.vz = 0;
      else this.launch();
    }
    this.events.push({ type: 'crash', knock: k });
  }

  private move(dt: number): void {
    const from = this.y;
    this.x += Math.sin(this.going) * this.speed * dt;
    this.y += Math.cos(this.going) * this.speed * dt;
    const ramp = this.mountain.ramp(Math.floor(from / CELL));
    if (ramp?.kind === 'drop' && from <= ramp.y && this.y > ramp.y) {
      // The ground falls away: whatever you were doing, you are now that much higher.
      if (this.state === 'ski') {
        this.leave(3.4, this.last);
        this.events.push({ type: 'drop' });
      }
      this.z += ramp.rise;
    }
    if (this.y > (this.level + 1) * ZONE) this.gate();
    const roof = this.mountain.onRamp(this.x, this.y);
    const onto = this.riding;
    this.riding = roof?.ramp.kind === 'roof' && (onto || roof.up < 0.7 || this.z > roof.up * 0.6);
    if (this.state === 'down') return this.blocked();
    if (this.safe) return;
    this.brush();
    if (roof?.ramp.kind === 'roof' && !this.riding && this.state === 'ski') return this.crash(); // into its side wall
    let hit: Obstacle | null = null as Obstacle | null;
    this.mountain.around(this.x, this.y, 3, (o) => {
      if (this.z < o.h && apart(o, this.x, this.y) < o.r + 0.3 && !this.clipped.has(o.id)) hit = o;
    });
    if (!hit) return;
    if (!KINDS[hit.kind].soft) {
      const full = () => this.crash(knock(hit!, this.x, this.y, this.going, this.speed));
      if (this.state !== 'ski' || trips(hit)) return full();
      const { off, side } = offCentre(hit, this.x, this.y, this.going);
      if (off < HEAD_ON || (off < LIGHT && (hit.kind === 'lamp' || wide(hit)))) return full();
      if (this.passed.has(hit.id)) return; // already spinning because of this one
      this.passed.add(hit.id);
      const hard = force(off);
      const limit = hard ? T.twirl[1] + (T.twirl[2] - T.twirl[1]) * hard : T.twirl[0];
      const power = this.speed;
      this.speed *= hard ? 0.7 - 0.15 * hard : 0.8;
      this.going += side * (0.15 + 0.15 * hard);
      this.heading = this.going;
      this.twirl = { turn: -side, angle: 0, time: 0, limit, fought: 0, saved: false, hit, hard, power };
      this.events.push({ type: 'twirl', hit, turn: -side, hard, time: limit });
      return;
    }
    this.clipped.add(hit.id);
    if (hit.kind === 'sapling') {
      // Small trees snap: straight through, only slower.
      this.speed *= 0.8;
      this.wobbling = 0.3;
      this.events.push({ type: 'clip', hit });
      return;
    }
    this.combo = 1;
    this.wobbling = 0.7;
    this.speed *= 0.85;
    this.events.push({ type: 'clip', hit });
  }
  /** Flags, snowmen and small trees already knocked over. */
  readonly clipped = new Set<string>();

  /** Lying down, you slide round things and never through them. */
  private blocked(): void {
    this.mountain.around(this.x, this.y, 4, (o) => {
      if (KINDS[o.kind].soft || this.z > o.h || (this.fall?.how === 'trip' && this.fall.into === o)) return;
      const from = o.x + Math.max(-o.half, Math.min(o.half, this.x - o.x));
      const [dx, dy] = [this.x - from, this.y - o.y];
      const [far, need] = [Math.hypot(dx, dy) || 0.01, o.r + 0.45];
      if (far >= need) return;
      this.x = from + (dx / far) * need;
      this.y = o.y + (dy / far) * need;
    });
  }

  private gate(): void {
    this.level++;
    const chased = this.yeti.state === 'hunt';
    if (chased) this.escape();
    this.nextHunt = this.huntAt(this.level);
    this.events.push({ type: 'gate', level: this.level });
  }

  /** Bumping into people, or just missing them. */
  private meet(): void {
    if (this.state === 'down' || this.state === 'caught') return;
    for (const p of this.crowd.people) {
      const d = Math.hypot(p.x - this.x, p.y - this.y);
      if (d > 2.4 || p.mood === 'down') continue;
      const dog = p.who === 'dog';
      const high = Math.abs(this.z - p.z) > (dog ? 0.9 : 1.6);
      if (d < (dog ? 0.75 : 0.95) && !high && !this.safe && p.mood !== 'chase') {
        if (dog) p.time = 0;
        else this.crowd.topple(p, Math.sin(this.going) * this.speed, Math.cos(this.going) * this.speed);
        this.crash();
        this.events.push({ type: 'bump', who: p.who });
        return;
      }
      if (p.y < this.y && p.y > this.y - 0.7 && this.speed > 12 && p.mood === 'calm' && d < 1.9) this.close(p.id);
    }
  }

  /** Skimming past something, or just over it, at speed. */
  private brush(): void {
    if (this.speed < 12) return;
    this.mountain.around(this.x, this.y, 4, (o) => {
      if (o.y > this.y || o.y < this.y - 0.5 || this.passed.has(o.id)) return;
      const gap = Math.abs(o.x - this.x) - o.half - o.r - 0.3;
      if (gap > T.close || this.z > o.h + T.close || this.clipped.has(o.id)) return;
      this.close(o.id);
    });
  }

  private close(id: string): void {
    if (this.passed.has(id)) return;
    if (this.passed.size > 200) this.passed.clear();
    this.passed.add(id);
    this.won.near += 25;
    if (this.combo > 1) this.comboLeft = T.combo;
    this.events.push({ type: 'near', points: 25 });
  }

  private hunt(dt: number): void {
    const b = this.yeti;
    if (this.state === 'caught') return;
    if (b.state === 'away' || b.state === 'sulk') {
      if (b.state === 'sulk' && this.y - b.y > 90) b.state = 'away';
      if (this.y > this.nextHunt - T.warn && this.y < this.nextHunt) {
        b.state = 'near';
        this.events.push({ type: 'warn' });
      }
      return;
    }
    if (b.state === 'near') {
      if (this.y > this.nextHunt) {
        Object.assign(b, { state: 'hunt', x: this.x - 3, y: this.y - T.huntGap, speed: 14, stagger: 0, cool: 1, time: 0, ahead: 0, side: 0 });
        this.events.push({ type: 'hunt' });
      }
      return;
    }
    b.time += dt;
    b.cool = Math.max(0, b.cool - dt);
    b.stagger = Math.max(0, b.stagger - dt);
    const gap = this.gap;
    // While you are lying in the snow he slows down to enjoy the moment.
    // If you were thrown he gains just as fast, so a long flight is never a way out.
    const thrown = this.fall ? Math.max(0, Math.cos(this.going) * this.speed) - 0.5 : 0;
    let want = this.state === 'down' ? 9 + thrown : this.yetiSpeed;
    if (gap < 7) want -= 0.5;
    if (b.stagger) want = 6;
    b.speed = toward(b.speed, want, (b.speed > want || this.fall ? 60 : 14) * dt);
    const reach = Math.min(1, (b.speed * dt) / Math.max(gap, 0.01));
    // On ice he can't turn quickly either: his sideways speed takes a while to change.
    const [dx, dy] = [(this.x - b.x) * reach, (this.y - b.y) * reach];
    const hold = Math.min(1, dt * (30 - 26 * ice(b.y)));
    b.side += (dx / dt - b.side) * hold;
    b.x += b.side * dt;
    b.y += dy;
    // Anyone in his way goes flying.
    for (const p of this.crowd.people)
      if (p.who !== 'dog' && p.mood !== 'down' && Math.hypot(p.x - b.x, p.y - b.y) < 1.8) {
        this.crowd.topple(p, b.side * 0.5 + (p.x < b.x ? -6 : 6), b.speed);
        this.events.push({ type: 'bowled' });
      }
    if (!b.cool)
      this.mountain.around(b.x, b.y, 4, (o) => {
        if (b.cool || KINDS[o.kind].soft || o.h < 0.7 || o.kind === 'sapling' || apart(o, b.x, b.y) > o.r + 0.6) return;
        const k = knock(o, b.x, b.y, Math.atan2(this.x - b.x, this.y - b.y), b.speed);
        b.how = k.how;
        b.stagger = 0.6;
        b.cool = 4;
        this.events.push({ type: 'stagger', knock: k });
      });
    if (this.gap < 1.5 && this.z < 2.2) {
      this.state = 'caught';
      this.speed = 0;
      this.events.push({ type: 'caught' });
      return;
    }
    b.ahead = gap > T.escapeGap ? b.ahead + dt : 0;
    if (b.ahead > 3) this.escape();
  }

  private escape(): void {
    this.yeti.state = 'sulk';
    this.escapes++;
    this.won.yeti += 1000 * this.escapes;
    this.nextHunt = this.huntAt(this.level + 1);
    this.events.push({ type: 'escape' });
  }
}
