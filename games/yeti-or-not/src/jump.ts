// The ski jump: one ramp, one flight, one landing. Like sim.ts, only the rules: no drawing, no sound, no clock.
// `y` is metres downhill from the lip of the ramp, `h` the height above the foot of it.
import { rng } from './mountain';
import { NONE, rotate, STEP, T, toward, turnOf, type Input } from './sim';

/** Numbers to tune by playing. Metres, seconds, radians. */
export const J = {
  /** Weaker than on the mountain, for a long flight that isn't sky-high. */
  gravity: 7.5,
  start: -118,
  /** Where the straight run turns into the curve, and the curve into the flat table. */
  curve: -50,
  table: -8,
  /** On the ramp: pull, and drag standing up and tucked. */
  pull: 8.05,
  drag: [0.0055, 0.0025],
  /** The lip stands this far above the snow. */
  lip: 3,
  /** Upward speed from the worst spring and the best. The table points down, so all the height comes from this. */
  pop: [1, 13.6],
  /** Seconds of holding: until the legs are fully loaded, until they start to shake, and until they are spent. */
  load: [0.8, 1.9, 3.2],
  /** Letting go, in seconds before the edge: still perfect, worth nothing, and too soon to count as trying. */
  timing: [0.2, 0.55, 0.9],
  /** Letting go this long after the edge still gives some of the spring. */
  grace: 0.12,
  /** Leaning this far still counts as steady. 1 is as far as it goes. */
  steady: 0.2,
  /** Seconds between the two taps, to stretch out, and to get your feet back under you. */
  twice: 0.35,
  stretch: 0.4,
  gather: 0.7,
  /** Gravity while stretched out flat. */
  glide: 0.68,
  /** What a wind of 1 does to your speed over the ground, each second. The strongest is 3, either way. */
  wind: 0.22,
  gale: 3,
};

export type Grab = 'plain' | 'tail' | 'nose' | 'method' | 'japan';
export const GRABS: Record<Grab, string> = { plain: 'Grab', tail: 'Tail grab', nose: 'Nose grab', method: 'Method', japan: 'Japan' };
/** Leaning less than this in the air is nothing to worry about. */
const TIPPING = 0.2;
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const KEYS = ['left', 'right', 'tuck', 'brake', 'jump', 'grab'] as const;

const smooth = (v: number, a: number, b: number) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** How steeply the ramp and the landing hill fall, in radians. */
/*
 * The ramp follows Letalnica in Planica: 35 degrees, a curve that tightens all the way (radius about 100 m at the
 * end), and an 8 m table that still points down by 11.25 degrees. Real jumpers have a quarter of a second on it.
 */
const [STRAIGHT, TABLE] = [0.611, 0.196];
const rampAngle = (y: number) => {
  if (y < J.curve) return 0.15 + (STRAIGHT - 0.15) * smooth(y, J.start - 2, J.start + 8);
  return STRAIGHT - (STRAIGHT - TABLE) * Math.min(1, (y - J.curve) / (J.table - J.curve)) ** 1.5;
};
const hillAngle = (y: number) => (y < 0 ? 0.26 * smooth(y, -5, 0) + 0.3 * (1 - smooth(y, -62, -38)) : 0.26 + 0.3 * smooth(y, 0, 30) - 0.56 * smooth(y, 290, 380));

/** Heights along a slope, added up once from its steepness. */
const CUT = 0.25;
const FROM = -140;
const TO = 600;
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
  /** `curve` and `table`: about to need your legs, and time to let go. */
  | { type: 'go' | 'curve' | 'table' | 'stretch' | 'stop' }
  /** Leaving the ramp. `how` is 0 to 1, and `why` names whatever cost the most. */
  | { type: 'off'; how: number; why: Why }
  /** Tipping over in the air: push the other way. -1 left, 1 right. And upright again. */
  | { type: 'tip'; turn: number }
  | { type: 'steady' }
  /** A whole turn, or a grab held long enough to count. */
  | { type: 'did'; trick: string }
  | { type: 'land' | 'wobble' | 'crash'; metres: number }
  | { type: 'rest'; bounced: number };

export type Why = 'perfect' | 'good' | 'none' | 'late' | 'early' | 'weak' | 'tired' | 'lean';

export class Jump {
  /** `sway` decides how the track pulls at your skis: the same number, the same pull. */
  constructor(readonly wind = 0, sway = 1) {
    const random = rng(sway);
    this.pull = [random() * 6.28, random() * 6.28];
  }
  private pull: number[];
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
  /** Came down badly, but stayed up. */
  rough = false;
  /** On the ramp: how far you lean, -1 to 1 (right), how hard the curve presses, and how loaded your legs are. */
  lean = 0;
  private leaning = 0;
  pressure = 0;
  load = 0;
  loading = false;
  private loadedFor = 0;
  /** When you let go: 0 to 1, or -1 for not at all. Then the whole take-off, 0 to 1. */
  timing = -1;
  power = 0;
  why: Why = 'none';
  private late = false;
  /** Legs that have been bent too long. */
  get weary(): boolean {
    return this.loadedFor > J.load[1];
  }
  /** How far you tip in the air, in radians. No tricks until you are steady. */
  tip = 0;
  metres = 0;
  /** Metres flown stretched out. */
  glided = 0;
  bounced = 0;
  /** What was done in the air. */
  tally = { spins: 0, front: 0, back: 0, stretch: 0, grabs: {} as Partial<Record<Grab, number>> };

  private last: Input = NONE;
  private stale: Input = NONE;
  private stretching = false;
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

  step(input: Input): void {
    const dt = STEP;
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
    const a = rampAngle(this.y);
    this.tucked = input.tuck || this.loading;
    this.speed = Math.max(3, this.speed + (J.pull * Math.sin(a) - J.drag[this.tucked ? 1 : 0] * this.speed ** 2) * dt);
    this.balance(input, dt);
    const left = -this.y / this.speed;
    if (pressed && this.timing < 0) {
      this.loading = true;
      this.loadedFor = 0;
    }
    if (this.loading) {
      const t = (this.loadedFor += dt);
      const [full, shaky, spent] = J.load;
      this.load = t < shaky ? Math.min(1, t / full) : Math.max(0.3, 1 - (0.7 * (t - shaky)) / (spent - shaky));
      if (!input.jump) {
        this.loading = false;
        // Letting go long before the edge only stands you up again.
        if (left < J.timing[2]) this.timing = clamp(1 - (left - J.timing[0]) / (J.timing[1] - J.timing[0]));
        else this.load = 0;
      }
    }
    const was = this.y;
    this.y += this.speed * Math.cos(a) * dt;
    this.h = ramp(this.y);
    for (const [type, at] of [['curve', J.curve], ['table', J.table]] as const) if (was < at && this.y >= at) this.events.push({ type });
    if (this.y < 0) return;
    this.vy = this.speed * Math.cos(a);
    this.vz = -this.speed * Math.sin(a);
    this.stale = { ...input };
    this.tucked = false;
    this.become('air');
    this.late = this.loading;
    if (!this.late) this.spring();
  }

  /** The track pulls your skis about, and the harder the curve presses, the more a lean wants to grow. */
  private balance(input: Input, dt: number): void {
    const bend = (rampAngle(this.y - 0.5) - rampAngle(this.y + 0.5)) * this.speed ** 2;
    this.pressure = clamp(bend / 6.5);
    const go = clamp((this.speed - 6) / 14);
    const push = input.aim !== undefined ? Math.max(-1, Math.min(1, input.aim * 1.5)) : (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const pull = (Math.sin(this.time * 1.7 + this.pull[0]) + 0.6 * Math.sin(this.time * 3.1 + this.pull[1])) * (0.35 + 0.8 * this.pressure) * go;
    this.leaning += ((1.1 + 3 * this.pressure) * this.lean * go + pull + push * 3.4 - 1.9 * this.leaning) * dt;
    this.lean += this.leaning * dt;
    if (Math.abs(this.lean) < 1) return;
    this.lean = Math.sign(this.lean);
    this.leaning = 0;
  }

  /** Off the edge, with as much height as your legs, your timing and your balance give you. */
  private spring(): void {
    const level = clamp(1 - (Math.abs(this.lean) - J.steady) / (1 - J.steady));
    const timing = Math.max(0, this.timing);
    this.power = timing * this.load * (0.5 + 0.5 * level);
    if (this.timing >= 0) this.vz += J.pop[0] + (J.pop[1] - J.pop[0]) * this.power;
    const costs: [number, Why][] = [[timing, this.late ? 'late' : 'early'], [this.load, this.weary ? 'tired' : 'weak'], [0.5 + 0.5 * level, 'lean']];
    const [least, worst] = costs.sort((a, b) => a[0] - b[0])[0];
    const why: Why = this.timing < 0 ? (this.late ? 'late' : 'none') : least > 0.97 ? 'perfect' : least > 0.8 ? 'good' : worst;
    this.why = why;
    this.events.push({ type: 'off', how: this.power, why });
    // Leaving the edge badly tips you over
    const side = Math.sign(this.lean) || 1;
    const tip = Math.max((1 - level) * 1.1, (1 - timing * this.load) * 1.05);
    if (tip < TIPPING) return;
    this.tip = side * tip;
    this.events.push({ type: 'tip', turn: side });
  }

  private air(input: Input, dt: number): void {
    if (this.late && (!input.jump || this.since > J.grace)) {
      // Let go just after the edge: there is little left to push against.
      this.timing = input.jump ? -1 : 0.55 * (1 - this.since / J.grace);
      this.spring();
      this.late = false;
    }
    // Whatever is still pressed from the ramp does nothing until it is let go.
    const on = { ...NONE };
    const stale = { ...this.stale };
    for (const k of KEYS) {
      if (!input[k]) stale[k] = false;
      on[k] = input[k] && !stale[k];
    }
    this.stale = stale;
    if (this.tip) {
      // Push against it. Do nothing, and you come round slowly by yourself.
      const against = this.tip > 0 ? on.left : on.right;
      this.tip = toward(this.tip, 0, (against ? 1.9 : 0.12) * dt);
      if (Math.abs(this.tip) < TIPPING) {
        this.tip = 0;
        this.stale = { ...input }; // the push that saved you is not also a trick
        this.events.push({ type: 'steady' });
      }
      for (const k of KEYS) on[k] = false;
    }

    const grip = on.grab || on.jump;
    if (grip && !this.held) {
      if (this.time - this.tapped < J.twice) {
        this.stretching = true;
        this.events.push({ type: 'stretch' });
      }
      this.tapped = this.time;
      this.kept = this.time - this.pushed < 0.25 ? [...this.turning] : [0, 0];
    }
    this.held = grip ? this.held + dt : 0;
    if (!grip) this.stretching = false;
    this.flat = toward(this.flat, this.stretching ? 1 : 0, dt / (this.stretching ? J.stretch : J.gather));
    this.holding = !grip || this.stretching ? null : on.brake ? 'tail' : on.tuck ? 'nose' : on.left ? 'method' : on.right ? 'japan' : 'plain';

    const push = [((on.right ? 1 : 0) - (on.left ? 1 : 0)) * T.spin, ((on.tuck ? 1 : 0) - (on.brake ? 1 : 0)) * T.flip];
    if (!grip && (push[0] || push[1])) {
      this.turning = push;
      this.pushed = this.time;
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
      this.glided += this.vy * dt;
    }

    this.vy += this.wind * J.wind * dt;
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
    if (off > T.wobble || this.flat > 0.5 || Math.abs(this.tip) > 0.65) {
      this.speed *= 0.85;
      this.become('down');
      this.events.push({ type: 'crash', metres });
    } else {
      const rough = off > T.clean || this.held > 0.2 || this.flat > 0.1 || this.tip !== 0;
      this.tip = 0;
      this.rough = rough;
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
    const want = down ? 25 : 32;
    this.speed = toward(this.speed, a > 0.3 ? want : 0, (a > 0.3 ? 5 : down ? 9 : 11) * dt);
    this.y += this.speed * Math.cos(a) * dt;
    this.h = hill(this.y);
    if (this.speed > 0.1) return;
    if (down) {
      this.bounced = Math.max(0, Math.round(measure(this.y)) - this.metres);
      this.events.push({ type: 'rest', bounced: this.bounced });
    } else this.events.push({ type: 'stop' });
    this.become('done');
  }

  /** Skips to the end, for anyone who has seen enough. */
  finish(): void {
    while (this.state === 'land' || this.state === 'down') this.step(NONE);
  }

  /** Everything done in the air, in words, and what it is worth before distance. */
  get tricks(): { names: string[]; points: number; repeats: number } {
    const { spins, front, back, stretch, grabs } = this.tally;
    const names: string[] = [];
    let points = 0;
    let repeats = 0;
    // After the second of the same kind, each is worth half.
    const turns = (n: number, each: number, name: string) => {
      if (!n) return;
      names.push(name);
      points += each * (Math.min(2, n) + Math.max(0, n - 2) / 2);
      repeats += Math.max(0, n - 2);
    };
    const times = (n: number) => (n > 1 ? `${n}× ` : '');
    turns(back, 150, times(back) + 'Backflip');
    turns(front, 150, times(front) + 'Front flip');
    turns(spins, 100, `${spins * 360} spin`);
    // Holding on for longer pays, but not for ever.
    const held = (t: number, each: number, most: number) => each * Math.max(1, Math.floor(Math.min(t, most) / 0.5));
    for (const [k, t] of Object.entries(grabs) as [Grab, number][])
      if (t >= 0.3) {
        names.push(GRABS[k]);
        points += held(t, k === 'plain' ? 50 : 75, 1.5);
      }
    if (stretch) {
      names.push('Superman');
      points += held(stretch, 60, 2.5);
    }
    return { names, repeats, points: points * (1 + 0.25 * Math.max(0, names.length - 1)) };
  }
  /** Tricks times distance, before the judges. A crash is only worth a few points for its bounces. */
  get base(): number {
    if (this.state === 'down' || this.bounced) return Math.round(this.bounced / 4);
    return Math.round(((50 + this.tricks.points) * this.metres) / 100);
  }
}

export interface Marks {
  /** Out of 10: two judges who know their job, then the yeti. */
  cards: [number, number, number];
  bonus: number;
  /** The one kind of jump that moves him to tears. */
  perfect: boolean;
}
/** Style: variety, a clean landing and no repeats, within the jump or from `before` in the same round. */
export function judge(j: Jump, before: string[] = []): Marks {
  if (j.state === 'down' || j.bounced) return { cards: [0, 0, 0], bonus: 0, perfect: false };
  const { names, repeats } = j.tricks;
  const again = names.length > 0 && before.includes(names.join());
  const style = !names.length ? (j.rough ? 1 : 3) : Math.max(1, Math.min(10, 2 + Math.min(5, names.length) + (j.rough ? 0 : 3) - repeats - (again ? 2 : 0)));
  const perfect = style === 10 && j.power > 0.95;
  // The second judge cares more about the landing, the first about the show.
  const second = Math.max(1, Math.min(10, style + (j.rough ? -1 : names.length && style < 9 ? 1 : 0)));
  const cards: Marks['cards'] = [style, second, perfect ? 10 : Math.min(5, 2 + Math.floor((style * 3) / 10))];
  return { cards, perfect, bonus: Math.round((j.base * (cards[0] + cards[1] + cards[2])) / 60) };
}

export const JUMPS = 3;
/** Three jumps, of which the best one counts. The same seed brings the same winds. */
export class Round {
  readonly winds: number[];
  private sways: number[];
  readonly done: { score: number; metres: number; names: string[]; crashed: boolean; bounced: number }[] = [];
  jump: Jump;
  constructor(readonly seed: number) {
    const random = rng(seed);
    this.winds = Array.from({ length: JUMPS }, () => Math.round((random() * 2 - 1) * J.gale));
    this.sways = this.winds.map(() => Math.floor(random() * 1e9));
    this.jump = new Jump(this.winds[0], this.sways[0]);
  }
  get best(): number {
    return Math.max(0, ...this.done.map((d) => d.score));
  }
  /** Marks the jump. It counts from here on. */
  mark(): Marks {
    const j = this.jump;
    const marks = judge(j, this.done.map((d) => d.names.join()));
    this.done.push({ score: j.base + marks.bonus, metres: j.metres, names: j.tricks.names, crashed: j.bounced > 0 || j.state === 'down', bounced: j.bounced });
    return marks;
  }
  /** The next jump, or false when all have been made. */
  next(): boolean {
    if (this.done.length >= JUMPS) return false;
    this.jump = new Jump(this.winds[this.done.length], this.sways[this.done.length]);
    return true;
  }
}
