// The ski jump: one ramp, one flight, one landing. Like sim.ts, only the rules: no drawing, no sound, no clock.
// `y` is metres downhill from the lip of the ramp, `h` the height above the foot of it.
import { NONE, rotate, STEP, T, toward, turnOf, type Input } from './sim';

/** Numbers to tune by playing. Metres, seconds, radians. */
export const J = {
  /** Weaker than on the mountain, for a long flight that isn't sky-high. */
  gravity: 7.5,
  start: -96,
  /** On the ramp: pull, and drag standing up and tucked. */
  pull: 12,
  drag: [0.0085, 0.0045],
  /** The lip stands this far above the snow. */
  lip: 3.5,
  /** Upward speed from a jump at the wrong moment and at the perfect one, and what dropping off the end costs. */
  pop: [0.4, 4.4],
  dropped: -1.6,
  /** Seconds before the lip: still perfect, worth nothing, and too early to count as trying. */
  timing: [0.07, 0.5, 0.8],
  /** Seconds between the two taps, to stretch out, and to get your feet back under you. */
  twice: 0.35,
  stretch: 0.4,
  gather: 0.7,
  /** Gravity while stretched out flat. */
  glide: 0.68,
  /** How slowly time runs at the highest point, and for how long (as a change in falling speed). */
  slow: 0.4,
  slowFor: 2.2,
};

export type Grab = 'plain' | 'tail' | 'nose' | 'method' | 'japan';
export const GRABS: Record<Grab, string> = { plain: 'Grab', tail: 'Tail grab', nose: 'Nose grab', method: 'Method', japan: 'Japan' };
const KEYS = ['left', 'right', 'tuck', 'brake', 'jump', 'grab'] as const;

const smooth = (v: number, a: number, b: number) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** How steeply the ramp and the landing hill fall, in radians. */
const rampAngle = (y: number) => 0.12 + 0.52 * smooth(y, -98, -80) - 0.74 * smooth(y, -52, -4);
const hillAngle = (y: number) => (y < 0 ? 0.26 * smooth(y, -5, 0) + 0.3 * (1 - smooth(y, -62, -38)) : 0.26 + 0.35 * smooth(y, 0, 30) - 0.61 * smooth(y, 225, 310));

/** Heights along a slope, added up once from its steepness. */
const CUT = 0.25;
const FROM = -140;
const TO = 520;
const heights = (angle: (y: number) => number, zero: number): Float64Array => {
  const out = new Float64Array((TO - FROM) / CUT + 1);
  for (let i = 1; i < out.length; i++) out[i] = out[i - 1] - Math.tan(angle(FROM + (i - 0.5) * CUT)) * CUT;
  const at = out[-FROM / CUT];
  return out.map((v) => v - at + zero);
};
const RAMP = heights(rampAngle, 0);
const HILL = heights(hillAngle, -J.lip);
const read = (table: Float64Array, y: number) => {
  const i = Math.max(0, Math.min(table.length - 1.001, (y - FROM) / CUT));
  const n = Math.floor(i);
  return table[n] + (table[n + 1] - table[n]) * (i - n);
};
export const ramp = (y: number): number => read(RAMP, y);
export const hill = (y: number): number => read(HILL, y);
export const steep = (y: number, on: 'ramp' | 'hill' = 'hill'): number => (on === 'ramp' ? rampAngle(y) : hillAngle(y));
/** The length of a jump: straight from the lip to the snow. */
export const measure = (y: number): number => Math.hypot(y, hill(y));

export type JumpEvent =
  | { type: 'go' | 'stretch' | 'stop' }
  /** Leaving the ramp. `how` is 0 for bad timing to 1 for perfect, or -1 for not jumping at all. */
  | { type: 'off'; how: number }
  /** A whole turn, or a grab held long enough to count. */
  | { type: 'did'; trick: string }
  | { type: 'land' | 'wobble' | 'crash'; metres: number }
  | { type: 'rest'; bounced: number };

export class Jump {
  events: JumpEvent[] = [];
  state: 'gate' | 'run' | 'air' | 'land' | 'down' | 'done' = 'gate';
  time = 0;
  /** Seconds in the current state. */
  since = 0;
  y = J.start;
  h = ramp(J.start);
  vy = 0;
  vz = 0;
  /** Along the snow. */
  speed = 0;
  tucked = false;
  spin = 0;
  flip = 0;
  /** What is being grabbed now, and seconds of holding on. */
  holding: Grab | null = null;
  held = 0;
  /** Stretched out flat: 0 to 1. */
  flat = 0;
  wobbling = 0;
  /** Timing of the jump: 0 to 1, or -1 for none. */
  timing = -1;
  metres = 0;
  bounced = 0;
  /** What was done in the air. */
  tally = { spins: 0, front: 0, back: 0, stretch: 0, grabs: {} as Partial<Record<Grab, number>> };

  private last: Input = NONE;
  private stale: Input = NONE;
  private stretching = false;
  /** Real time, which goes on at the same pace in slow motion: fingers do too. */
  private clock = 0;
  private tapped = -9;
  /** The turning speed that a grab keeps up, and when it was last pushed. */
  private turning = [0, 0];
  private pushed = -9;
  private kept = [0, 0];
  /** How far round since the last whole turn. */
  private round = [0, 0];
  private way = [0, 0];

  /** Metres of air under the skis. */
  get above(): number {
    return this.state === 'air' ? this.h - hill(this.y) : 0;
  }
  /** How fast time should run: slower around the highest point over the snow. */
  get pace(): number {
    if (this.state !== 'air') return 1;
    const rise = this.vz + this.vy * Math.tan(hillAngle(this.y));
    return 1 - (1 - J.slow) * Math.exp(-((rise / J.slowFor) ** 2));
  }

  step(input: Input): void {
    const dt = STEP;
    this.clock += dt / this.pace;
    this.time += dt;
    this.since += dt;
    this.wobbling = Math.max(0, this.wobbling - dt);
    const pressed = input.jump && !this.last.jump;
    if (this.state === 'gate') {
      if (pressed || (input.tuck && !this.last.tuck)) {
        this.become('run');
        this.speed = 3;
        this.events.push({ type: 'go' });
      }
    } else if (this.state === 'run') this.run(input, pressed && this.since > 0.2, dt);
    else if (this.state === 'air') this.air(input, dt);
    else if (this.state !== 'done') this.slide(dt);
    this.last = { ...input };
  }

  private become(state: Jump['state']): void {
    this.state = state;
    this.since = 0;
  }

  private run(input: Input, pressed: boolean, dt: number): void {
    this.tucked = input.tuck;
    const a = rampAngle(this.y);
    this.speed = Math.max(3, this.speed + (J.pull * Math.sin(a) - J.drag[this.tucked ? 1 : 0] * this.speed ** 2) * dt);
    const left = -this.y / this.speed;
    // Only the first press counts, unless it was so early that it can't have been meant.
    if (pressed && this.timing < 0 && left < J.timing[2]) this.timing = Math.max(0, Math.min(1, 1 - (left - J.timing[0]) / (J.timing[1] - J.timing[0])));
    this.y += this.speed * Math.cos(a) * dt;
    this.h = ramp(this.y);
    if (this.y < 0) return;
    this.vy = this.speed * Math.cos(a);
    this.vz = -this.speed * Math.sin(a) + (this.timing < 0 ? J.dropped : J.pop[0] + (J.pop[1] - J.pop[0]) * this.timing);
    this.stale = { ...input };
    this.tucked = false;
    this.become('air');
    this.events.push({ type: 'off', how: this.timing });
  }

  private air(input: Input, dt: number): void {
    // Whatever is still pressed from the ramp does nothing until it is let go.
    const on = { ...NONE };
    const stale = { ...this.stale };
    for (const k of KEYS) {
      if (!input[k]) stale[k] = false;
      on[k] = input[k] && !stale[k];
    }
    this.stale = stale;

    const grip = on.grab || on.jump;
    if (grip && !this.held) {
      if (this.clock - this.tapped < J.twice) {
        this.stretching = true;
        this.events.push({ type: 'stretch' });
      }
      this.tapped = this.clock;
      this.kept = this.clock - this.pushed < 0.25 ? [...this.turning] : [0, 0];
    }
    this.held = grip ? this.held + dt : 0;
    if (!grip) this.stretching = false;
    this.flat = toward(this.flat, this.stretching ? 1 : 0, dt / (this.stretching ? J.stretch : J.gather));
    this.holding = !grip || this.stretching ? null : on.brake ? 'tail' : on.tuck ? 'nose' : on.left ? 'method' : on.right ? 'japan' : 'plain';

    const push = [((on.right ? 1 : 0) - (on.left ? 1 : 0)) * T.spin, ((on.tuck ? 1 : 0) - (on.brake ? 1 : 0)) * T.flip];
    if (!grip && (push[0] || push[1])) {
      this.turning = push;
      this.pushed = this.clock;
    }
    if (this.flat > 0) {
      // Stretching out stops any turn, and brings you round to the nearest way up.
      const level = (v: number) => toward(v, Math.round(v / (2 * Math.PI)) * 2 * Math.PI, 3.4 * dt);
      this.spin = level(this.spin);
      this.flip = level(this.flip);
    } else {
      const rate = grip ? this.kept : push;
      this.spin = rotate(this.spin, rate[0], dt);
      this.flip = rotate(this.flip, rate[1], dt);
      rate.forEach((r, i) => this.count(i, r * dt));
    }
    if (this.holding) {
      const was = this.tally.grabs[this.holding] ?? 0;
      this.tally.grabs[this.holding] = was + dt;
      if (was < 0.3 && was + dt >= 0.3) this.events.push({ type: 'did', trick: GRABS[this.holding] });
    }
    if (this.flat > 0.8) {
      if (!this.tally.stretch) this.events.push({ type: 'did', trick: 'Superman' });
      this.tally.stretch += dt;
    }

    this.y += this.vy * dt;
    this.h += this.vz * dt;
    this.vz -= J.gravity * (1 - (1 - J.glide) * this.flat) * dt;
    if (this.h <= hill(this.y)) this.touch();
  }

  /** Counts whole turns as they are finished. Turning back starts again. */
  private count(i: number, by: number): void {
    if (!by) return;
    if (Math.sign(by) !== this.way[i]) this.round[i] = 0;
    this.way[i] = Math.sign(by);
    this.round[i] += Math.abs(by);
    if (this.round[i] < 2 * Math.PI * 0.9) return;
    this.round[i] -= 2 * Math.PI; // a little below zero: the last tenth of this turn is still to come
    const t = this.tally;
    this.events.push({ type: 'did', trick: i ? (by > 0 ? 'Front flip' : 'Backflip') : '360' });
    if (!i) t.spins++;
    else if (by > 0) t.front++;
    else t.back++;
  }

  private touch(): void {
    const a = hillAngle(this.y);
    this.h = hill(this.y);
    this.metres = Math.round(measure(this.y));
    this.speed = this.vy * Math.cos(a) - this.vz * Math.sin(a);
    const off = Math.max(turnOf(this.spin), turnOf(this.flip));
    const { metres } = this;
    if (off > T.wobble || this.flat > 0.5) {
      this.speed *= 0.85;
      this.become('down');
      this.events.push({ type: 'crash', metres });
    } else {
      const rough = off > T.clean || this.held > 0.2 || this.flat > 0.1;
      if (rough) this.wobbling = 1.2;
      this.become('land');
      this.events.push({ type: rough ? 'wobble' : 'land', metres });
    }
    this.holding = null;
    this.held = 0;
  }

  /** Down the hill and out onto the flat: on your skis, or any other way. */
  private slide(dt: number): void {
    const a = hillAngle(this.y);
    const down = this.state === 'down';
    if (!down) this.spin = rotate(this.spin, 0, dt);
    this.flat = Math.max(0, this.flat - dt * 3);
    const want = down ? 21 : 25;
    this.speed = toward(this.speed, a > 0.3 ? want : 0, (a > 0.3 ? 5 : down ? 8 : 9) * dt);
    this.y += this.speed * Math.cos(a) * dt;
    this.h = hill(this.y);
    if (this.speed > 0.1) return;
    if (down) {
      this.bounced = Math.max(0, Math.round(measure(this.y)) - this.metres);
      this.events.push({ type: 'rest', bounced: this.bounced });
    } else this.events.push({ type: 'stop' });
    this.become('done');
  }

  /** Everything done in the air, in words, and what it is worth before distance. */
  get tricks(): { names: string[]; points: number } {
    const { spins, front, back, stretch, grabs } = this.tally;
    const names: string[] = [];
    let points = spins * 100 + (front + back) * 150;
    const times = (n: number, what: string) => n && names.push((n > 1 ? `${n}× ` : '') + what);
    times(back, 'Backflip');
    times(front, 'Front flip');
    if (spins) names.push(`${spins * 360} spin`);
    for (const [k, t] of Object.entries(grabs) as [Grab, number][])
      if (t >= 0.3) {
        names.push(GRABS[k]);
        points += (k === 'plain' ? 50 : 75) * Math.max(1, Math.floor(t / 0.5));
      }
    if (stretch) {
      names.push('Superman');
      points += 45 * Math.max(1, Math.floor(stretch / 0.5));
    }
    return { names, points: points * (1 + 0.25 * Math.max(0, names.length - 1)) };
  }
  /** Tricks times distance. A crash is only worth its bounces. */
  get score(): number {
    if (this.state === 'down' || this.bounced) return this.bounced;
    return Math.round(((50 + this.tricks.points) * this.metres) / 100);
  }
}
