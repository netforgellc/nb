// The rules of the game, stepped at a fixed rate. No drawing, no sound, no clock.
import { Mountain, RAMP, type Obstacle } from './mountain';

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
  firstHunt: 500,
  huntEvery: 600,
  warn: 140,
  /** His speed in the first hunt, and the most he ever reaches. */
  yeti: 22,
  yetiMax: 23.6,
  huntGap: 24,
  escapeGap: 40,
};

export interface Input {
  left: boolean;
  right: boolean;
  tuck: boolean;
  brake: boolean;
  jump: boolean;
  /** Mouse steering: the direction to ski in (0 is straight downhill), instead of left and right. */
  aim?: number;
}
export const NONE: Input = { left: false, right: false, tuck: false, brake: false, jump: false };
const KEYS = ['left', 'right', 'tuck', 'brake', 'jump'] as const;

export type Event =
  | { type: 'jump' | 'ramp' | 'wobble' | 'crash' | 'up' | 'warn' | 'hunt' | 'escape' | 'caught' | 'stagger' }
  | { type: 'land'; trick: string; points: number };

const turnOf = (a: number) => Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
const toward = (v: number, to: number, by: number) => (v < to ? Math.min(to, v + by) : Math.max(to, v - by));

export class Sim {
  readonly mountain: Mountain;
  events: Event[] = [];
  time = 0;
  points = 0;
  escapes = 0;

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
  /** Seconds left of a wobble, of lying in the snow, and of not being able to hit things. */
  wobbling = 0;
  downFor = 0;
  safe = 0;

  yeti = { state: 'away' as 'away' | 'near' | 'hunt' | 'sulk', x: 0, y: 0, speed: 0, stagger: 0, cool: 0, time: 0, ahead: 0 };
  nextHunt: number;

  private last: Input = NONE;
  /** Keys held since before take-off do nothing in the air until pressed again. */
  private stale: Input = NONE;

  constructor(seed: number, start = 0) {
    this.mountain = new Mountain(seed);
    this.y = start;
    this.x = start ? this.mountain.route(start) : 0;
    this.nextHunt = T.firstHunt;
  }

  get score(): number {
    return Math.floor(Math.max(0, this.y)) + this.points;
  }

  /** Metres between you and him. */
  get gap(): number {
    return Math.hypot(this.x - this.yeti.x, this.y - this.yeti.y);
  }

  get huntLength(): number {
    return Math.min(45, 26 + this.escapes * 3);
  }

  get yetiSpeed(): number {
    return Math.min(T.yetiMax, T.yeti + this.escapes * 0.3);
  }

  step(input: Input): void {
    const dt = STEP;
    this.time += dt;
    const pressed = KEYS.some((k) => input[k] && !this.last[k]);
    if (this.state !== 'caught') {
      this.wobbling = Math.max(0, this.wobbling - dt);
      this.safe = Math.max(0, this.safe - dt);
      this.boost = Math.max(0, this.boost - dt * 2);
      if (this.state === 'ski') this.ski(input, dt);
      else if (this.state === 'air') this.air(input, dt);
      else this.lie(pressed, dt);
      this.move(dt);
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
    this.going += (this.heading - this.going) * Math.min(1, 8 * dt);

    const hard = Math.abs(this.heading) > 0.75;
    const gain = input.brake ? -0.7 : hard ? -0.15 : this.tucked ? 1 / T.build : this.flow > 0.4 ? -0.05 : 0.05;
    this.flow = Math.max(0, Math.min(1, this.flow + gain * dt));
    const [low, high] = this.tucked ? T.tuck : T.cruise;
    const steep = Math.cos(this.heading) ** 0.7;
    const want = input.brake ? T.brake : (low + (high - low) * this.flow) * steep * (this.wobbling ? 0.75 : 1) + this.boost;
    this.speed = toward(this.speed, want, (this.speed < want ? T.push * (this.boost ? 2 : 1) : input.brake ? 15 : 5) * dt);

    const jump = input.jump && !this.last.jump;
    const row = Math.floor(this.y / 40);
    const ramp = this.mountain.ramp(row);
    const on = ramp && Math.abs(this.x - ramp.x) < RAMP.half && this.y > ramp.y - 0.4 && this.y < ramp.y + 0.6;
    if (on) {
      this.speed += 1.5;
      this.leave(Math.min(11, 2.2 + this.speed * 0.42) + (input.jump ? 1.3 : 0), input);
      this.events.push({ type: 'ramp' });
    } else if (jump) {
      this.leave(T.hop + this.speed * 0.08, input);
      this.events.push({ type: 'jump' });
    }
  }

  private leave(vz: number, input: Input): void {
    this.state = 'air';
    this.vz = vz;
    this.spin = this.flip = 0;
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
    this.z += this.vz * dt;
    this.vz -= T.gravity * dt;
    if (this.z <= 0 && this.vz < 0) this.land();
  }

  /** Turn while held. Let go close to upright and the skier straightens up by themselves. */
  private rotate(a: number, rate: number, dt: number): number {
    if (rate) return a + rate * dt;
    const up = Math.round(a / (2 * Math.PI)) * 2 * Math.PI;
    return Math.abs(a - up) < 1.2 ? toward(a, up, 2.6 * dt) : a;
  }

  private land(): void {
    this.z = this.vz = 0;
    const off = Math.max(turnOf(this.spin), turnOf(this.flip));
    const spins = Math.round(Math.abs(this.spin) / (2 * Math.PI));
    const flips = Math.round(Math.abs(this.flip) / (2 * Math.PI));
    if (off > T.wobble) return this.crash();
    this.state = 'ski';
    const names = [];
    if (flips) names.push((flips > 1 ? flips + '× ' : '') + (this.flip > 0 ? 'Front flip' : 'Backflip'));
    if (spins) names.push(spins * 360 + ' spin');
    const points = Math.round((spins * 100 + flips * 150) * (spins && flips ? 1.5 : 1));
    this.points += points;
    if (off > T.clean) {
      this.wobbling = 0.8;
      this.flow *= 0.6;
      this.speed *= 0.8;
      this.events.push({ type: 'wobble' });
    } else {
      if (points) {
        this.boost = Math.min(9, T.boost + (spins + flips - 1) * 1.5);
        this.flow = Math.min(1, this.flow + 0.25);
      }
      this.events.push({ type: 'land', trick: names.join(' + '), points });
    }
    this.spin = this.flip = 0;
  }

  private lie(pressed: boolean, dt: number): void {
    this.speed = toward(this.speed, 0, 14 * dt);
    this.z = Math.max(0, this.z + this.vz * dt);
    this.vz -= T.gravity * dt;
    this.downFor -= dt + (pressed ? T.mash : 0);
    this.downTime += dt;
    if (this.downFor <= 0 && this.downTime >= T.downMin) {
      this.state = 'ski';
      this.heading = this.going = this.z = this.vz = 0;
      this.speed = 8;
      this.safe = 0.9;
      this.events.push({ type: 'up' });
    }
  }
  private downTime = 0;

  private crash(): void {
    this.state = 'down';
    this.downFor = T.down;
    this.downTime = 0;
    this.speed *= 0.45;
    this.boost = this.wobbling = 0;
    this.flow *= 0.35;
    this.vz = 3;
    this.spin = this.flip = 0;
    this.tucked = false;
    this.events.push({ type: 'crash' });
  }

  private move(dt: number): void {
    this.x += Math.sin(this.going) * this.speed * dt;
    this.y += Math.cos(this.going) * this.speed * dt;
    if (this.state === 'down' || this.safe) return;
    let hit: Obstacle | null = null;
    this.mountain.around(this.x, this.y, 2, (o) => {
      if (this.z < o.h && Math.hypot(o.x - this.x, o.y - this.y) < o.r + 0.3) hit = o;
    });
    if (hit) this.crash();
  }

  private hunt(dt: number): void {
    const b = this.yeti;
    if (this.state === 'caught') return;
    if (b.state === 'away' || b.state === 'sulk') {
      if (b.state === 'sulk' && this.y - b.y > 90) b.state = 'away';
      if (this.y > this.nextHunt - T.warn) {
        b.state = 'near';
        this.events.push({ type: 'warn' });
      }
      return;
    }
    if (b.state === 'near') {
      if (this.y > this.nextHunt) {
        Object.assign(b, { state: 'hunt', x: this.x - 3, y: this.y - T.huntGap, speed: 14, stagger: 0, cool: 1, time: 0, ahead: 0 });
        this.events.push({ type: 'hunt' });
      }
      return;
    }
    b.time += dt;
    b.cool = Math.max(0, b.cool - dt);
    b.stagger = Math.max(0, b.stagger - dt);
    const gap = this.gap;
    // While you are lying in the snow he slows down to enjoy the moment.
    let want = this.state === 'down' ? 8 : this.yetiSpeed;
    if (gap < 7) want -= 0.5;
    if (b.stagger) want = 6;
    b.speed = toward(b.speed, want, (b.speed > want ? 60 : 14) * dt);
    const reach = Math.min(1, (b.speed * dt) / Math.max(gap, 0.01));
    b.x += (this.x - b.x) * reach;
    b.y += (this.y - b.y) * reach;
    if (!b.cool)
      this.mountain.around(b.x, b.y, 2, (o) => {
        if (b.cool || o.kind === 'sapling' || Math.hypot(o.x - b.x, o.y - b.y) > o.r + 0.6) return;
        b.stagger = 0.5;
        b.cool = 4;
        this.events.push({ type: 'stagger' });
      });
    if (this.gap < 1.5 && this.z < 2.2) {
      this.state = 'caught';
      this.speed = 0;
      this.events.push({ type: 'caught' });
      return;
    }
    b.ahead = gap > T.escapeGap ? b.ahead + dt : 0;
    if (b.ahead > 3 || b.time > this.huntLength) {
      b.state = 'sulk';
      this.escapes++;
      this.points += 1000 * this.escapes;
      this.nextHunt = this.y + T.huntEvery;
      this.events.push({ type: 'escape' });
    }
  }
}
