// Ball, bat, lives, score, and what happens when things break. No drawing in here.
import { GRAVITY, HALF, hook, meet, stepFalling } from './fall';
import { castle, type Level } from './level';
import { massOf, unsupported, type Block, type Chain, type Kind } from './structure';

export const TOP = 15.6;
export const BAT_Y = 0.9;
export const BAT = { half: 0.95, thick: 0.24 };
export const BALL = 0.21;
export const STEP = 1 / 120;
const WIDEST = (62 * Math.PI) / 180; // how far from straight up the ends of the bat send the ball

export type Happened =
  | { t: 'hit'; kind: Kind | 'chain'; x: number; y: number; nx: number; ny: number; block?: Block }
  | { t: 'break'; block: Block; x: number; y: number; speed: number }
  | { t: 'cut'; chain: Chain; x: number; y: number }
  | { t: 'loose'; count: number; x: number; y: number }
  | { t: 'land'; kind: Kind; x: number; y: number; force: number }
  | { t: 'wall'; x: number; y: number }
  | { t: 'bat'; x: number; off: number }
  | { t: 'stun'; x: number }
  | { t: 'streak'; x: number; y: number; count: number; points: number }
  | { t: 'ended'; count: number; points: number }
  | { t: 'lost' }
  | { t: 'won' }
  | { t: 'over' };

export class Game {
  blocks: Block[];
  chains: Chain[];
  phase: 'ready' | 'play' | 'won' | 'over' = 'ready';
  balls = 3;
  score = 0;
  batHits = 0;
  /** Blocks since the ball last touched the bat, and what they were worth. */
  streak = 0;
  worth = 0;
  best = 0;
  /** 0 is normal, 1 is as fast as it gets. Every block adds some, and it wears off by itself. */
  heat = 0;
  time = 0;
  bat = { x: 0, v: 0, stun: 0, safe: 0 };
  ball = { x: 0, y: BAT_Y + 0.5, vx: 0, vy: 0, curve: 0 };
  happened: Happened[] = [];
  /** Where the player wants the bat. */
  want = 0;
  private quiet = 0;
  /** Seconds since the last block broke. */
  private cold = 9;
  private check = true;
  private due: (Block | Chain)[] = [];
  private stray = 0;

  constructor(level: Level = castle()) {
    this.blocks = level.blocks;
    this.chains = level.chains;
  }

  launch() {
    if (this.phase !== 'ready') return;
    this.phase = 'play';
    const lean = 0.12 + Math.max(-0.4, Math.min(0.4, this.bat.v * 0.04));
    this.ball.vx = Math.sin(lean) * this.speed;
    this.ball.vy = Math.cos(lean) * this.speed;
    this.ball.curve = 0;
    this.quiet = 0;
  }

  get speed() {
    return Math.min(13.5, 11.5 + this.batHits * 0.05) * (1 + 0.85 * this.heat);
  }
  /** Blocks that still have to come down. */
  get left() {
    return this.blocks.filter((b) => b.kind !== 'ledge' && b.state !== 'gone').length;
  }

  step(dt = STEP) {
    if (this.phase === 'over') return;
    this.time += dt;
    this.moveBat(dt);
    if (this.phase === 'ready') {
      this.ball.x = this.bat.x;
      this.ball.y = BAT_Y + BAT.thick + BALL + 0.02;
    } else if (this.phase === 'play') {
      this.cold += dt;
      if (this.cold > 0.7) this.heat = Math.max(0, this.heat - 0.3 * dt);
      this.pace();
      // A fast ball takes smaller steps, so it can never skip past anything
      const parts = Math.ceil((this.speed * dt) / 0.09);
      for (let i = 0; i < parts && (this.phase as string) === 'play'; i++) this.moveBall(dt / parts);
    }
    for (const b of stepFalling(this.blocks, this.chains, dt)) this.bump(b.a, b.b, b.speed, b.x, b.y);
    this.tidy(dt);
    if (this.check) this.settle();
    this.weigh(3);
  }

  private moveBat(dt: number) {
    const b = this.bat,
      top = b.stun > 0 ? 3 : 60,
      edge = HALF - BAT.half,
      to = Math.max(-edge, Math.min(edge, this.want)),
      d = Math.max(-top * dt, Math.min(top * dt, to - b.x));
    b.x += d;
    b.v += (d / dt - b.v) * Math.min(1, dt * 25);
    b.stun = Math.max(0, b.stun - dt);
    b.safe = Math.max(0, b.safe - dt);
  }

  private moveBall(dt: number) {
    const o = this.ball;
    if (o.curve) {
      this.turn(o.curve * dt);
      o.curve *= Math.exp(-2.2 * dt);
      if (Math.abs(o.curve) < 0.02) o.curve = 0;
    }
    o.x += o.vx * dt;
    o.y += o.vy * dt;
    const edge = HALF - BALL;
    if (Math.abs(o.x) > edge && o.x * o.vx > 0) {
      o.vx = -o.vx;
      o.x = Math.sign(o.x) * edge;
      this.after({ t: 'wall', x: Math.sign(o.x) * HALF, y: o.y });
    }
    if (o.y > TOP - BALL && o.vy > 0) {
      o.vy = -o.vy;
      this.after({ t: 'wall', x: o.x, y: TOP });
    }
    if (o.vy < 0 && Math.abs(o.y - BAT_Y) < BAT.thick + BALL && Math.abs(o.x - this.bat.x) < BAT.half + BALL * 0.9) this.hitBat();
    else if (o.y < -1.2) return this.lose();
    this.hitBlocks();
    // Never go round and round without hitting anything
    this.quiet += dt;
    if (this.quiet > 8) {
      this.quiet = 5;
      this.turn(o.vx * o.vy > 0 ? 0.24 : -0.24);
    }
  }

  private turn(by: number) {
    const o = this.ball,
      c = Math.cos(by),
      s = Math.sin(by);
    [o.vx, o.vy] = [o.vx * c - o.vy * s, o.vx * s + o.vy * c];
  }
  private pace() {
    const o = this.ball,
      k = this.speed / (Math.hypot(o.vx, o.vy) || 1);
    o.vx *= k;
    o.vy *= k;
  }
  /** Keep the speed right, and never let the ball fly nearly level. */
  private after(h: Happened) {
    const o = this.ball,
      v = this.speed;
    this.pace();
    const least = v * 0.27;
    if (Math.abs(o.vy) < least) {
      o.vy = (o.vy < 0 ? -1 : 1) * least;
      o.vx = (Math.sign(o.vx) || 1) * Math.sqrt(v * v - least * least);
    }
    this.happened.push(h);
  }

  private hitBat() {
    const o = this.ball,
      off = Math.max(-1, Math.min(1, (o.x - this.bat.x) / BAT.half)),
      angle = off * WIDEST;
    this.batHits++;
    if (this.streak) this.happened.push({ t: 'ended', count: this.streak, points: this.worth });
    this.streak = this.worth = 0;
    o.vx = Math.sin(angle) * this.speed;
    o.vy = Math.cos(angle) * this.speed;
    // Moving the bat as it hits bends the path the same way
    o.curve = Math.max(-1.1, Math.min(1.1, -this.bat.v * 0.06));
    o.y = BAT_Y + BAT.thick + BALL;
    this.after({ t: 'bat', x: o.x, off });
  }

  private hitBlocks() {
    const o = this.ball;
    for (const c of this.chains) {
      if (c.state !== 'up') continue;
      const [x, y] = hook(c),
        dx = c.x - x,
        dy = c.y - y,
        k = Math.max(0, Math.min(1, ((o.x - x) * dx + (o.y - y) * dy) / (dx * dx + dy * dy))),
        px = x + dx * k,
        py = y + dy * k,
        d = Math.hypot(o.x - px, o.y - py);
      if (d > BALL + 0.09 || d === 0) continue;
      const nx = (o.x - px) / d,
        ny = (o.y - py) / d,
        v = o.vx * nx + o.vy * ny;
      if (v >= 0) continue;
      o.vx -= 2 * v * nx;
      o.vy -= 2 * v * ny;
      this.quiet = 0;
      this.after({ t: 'hit', kind: 'chain', x: px, y: py, nx, ny });
      this.cut(c, px, py);
      return;
    }
    for (const b of this.blocks) {
      if (b.state === 'gone') continue;
      const dx = o.x - b.x,
        dy = o.y - b.y,
        reach = (b.w + b.h) / 2 + BALL;
      if (Math.abs(dx) > reach || Math.abs(dy) > reach) continue;
      const c = Math.cos(b.a),
        s = Math.sin(b.a),
        lx = dx * c + dy * s,
        ly = -dx * s + dy * c,
        ex = lx - Math.max(-b.w / 2, Math.min(b.w / 2, lx)),
        ey = ly - Math.max(-b.h / 2, Math.min(b.h / 2, ly)),
        far = Math.hypot(ex, ey);
      if (far >= BALL) continue;
      let ux = 0,
        uy = 0;
      if (far > 1e-6) [ux, uy] = [ex / far, ey / far];
      else if (b.w / 2 - Math.abs(lx) < b.h / 2 - Math.abs(ly)) ux = Math.sign(lx) || 1;
      else uy = Math.sign(ly) || 1;
      const nx = ux * c - uy * s,
        ny = ux * s + uy * c,
        v = o.vx * nx + o.vy * ny;
      if (b.state === 'fall') {
        // Falling pieces are knocked aside. The ball keeps its course.
        if (v < 0 && this.time > b.safe) {
          b.safe = this.time + 0.3;
          b.vx += (o.vx * 0.35) / Math.max(0.6, massOf(b));
          b.vy += (o.vy * 0.35) / Math.max(0.6, massOf(b));
          this.happened.push({ t: 'hit', kind: b.kind, x: o.x, y: o.y, nx, ny, block: b });
          this.quiet = 0;
        }
        continue;
      }
      const out = BALL - far;
      o.x += nx * out;
      o.y += ny * out;
      if (v >= 0) continue;
      o.vx -= 2 * v * nx;
      o.vy -= 2 * v * ny;
      this.after({ t: 'hit', kind: b.kind, x: o.x - nx * BALL, y: o.y - ny * BALL, nx, ny, block: b });
      if (b.kind === 'ledge') return;
      this.quiet = 0;
      b.hp--;
      if (b.hp <= 0) {
        this.count(b);
        this.smash(b, 5);
      }
      return;
    }
  }

  /** Every block in a streak is worth more than the one before, however it came down. */
  private count(b: Block) {
    this.streak++;
    this.best = Math.max(this.best, this.streak);
    const points = 10 * this.streak;
    this.score += points;
    this.worth += points;
    this.heat = Math.min(1, this.heat + 0.065);
    this.cold = 0;
    this.quiet = 0;
    this.happened.push({ t: 'streak', x: b.x, y: b.y, count: this.streak, points: this.worth });
  }
  private smash(b: Block, speed: number) {
    if (b.state === 'gone') return;
    b.state = 'gone';
    this.check = true;
    this.happened.push({ t: 'break', block: b, x: b.x, y: b.y, speed });
    for (const c of this.chains) if ((c.block === b || c.from === b) && c.state === 'up') this.cut(c, ...hook(c));
  }
  private cut(c: Chain, x: number, y: number) {
    c.state = 'gone';
    this.check = true;
    this.happened.push({ t: 'cut', chain: c, x, y });
  }

  /** Find out what has lost its support, and let it go. */
  private settle() {
    this.check = false;
    const down = unsupported(this.blocks, this.chains);
    if (down.length) {
      let x = 0,
        y = 0;
      for (const b of down) {
        b.state = 'fall';
        x += b.x / down.length;
        y += b.y / down.length;
        this.count(b);
      }
      this.happened.push({ t: 'loose', count: down.length, x, y });
    }
    this.due = [
      ...this.blocks.filter((b) => b.state === 'up' && !b.set && b.kind !== 'ledge'),
      ...this.chains.filter((c) => c.state === 'up'),
    ];
  }
  /** Work out a few at a time how much each piece carries. */
  private weigh(count: number) {
    for (let i = 0; i < count && this.due.length; i++) {
      const it = this.due.pop()!;
      if (it.state === 'up') it.carries = unsupported(this.blocks, this.chains, it).length;
    }
  }

  private bump(a: Block, b: Block | null, speed: number, x: number, y: number) {
    if (a.state !== 'fall') return;
    const force = speed * Math.min(2.4, massOf(a));
    if (force > 1.5) this.happened.push({ t: 'land', kind: a.kind, x, y, force });
    if (!b) return;
    if (b.state === 'up' && b.kind !== 'ledge' && this.time > b.safe) {
      const harm = Math.floor(force / 2.2);
      if (harm > 0) {
        b.safe = this.time + 0.2;
        b.hp -= harm;
        if (b.hp <= 0) {
          this.count(b);
          this.smash(b, speed);
        }
      }
    }
    if (b.state === 'fall') return;
    if (this.time > a.safe && speed > 5) {
      a.safe = this.time + 0.2;
      a.hp -= Math.floor(speed / 3);
      if (a.hp <= 0) this.smash(a, speed);
    }
  }

  private tidy(dt: number) {
    for (const b of this.blocks) {
      if (b.state !== 'fall') continue;
      if (b.y < -1.6) {
        b.state = 'gone';
        for (const c of this.chains) if (c.block === b && c.state === 'up') this.cut(c, ...hook(c));
        continue;
      }
      const tall = (Math.abs(Math.sin(b.a)) * b.w + Math.abs(Math.cos(b.a)) * b.h) / 2;
      if (b.y - tall < BAT_Y + BAT.thick && b.y + tall > BAT_Y && b.vy < 0.5) this.strikeBat(b);
      // Nothing may lie around, or swing forever
      const tied = this.chains.some((c) => c.block === b && c.state === 'up');
      if (b.state === 'fall' && (b.still > 0.45 || b.fell > (tied ? 2.6 : 7))) {
        if (tied) for (const c of this.chains) c.block === b && c.state === 'up' && this.cut(c, ...hook(c));
        else this.smash(b, 2);
        b.still = 0;
        b.fell = 0;
      }
    }
    if (this.phase !== 'play') return;
    const left = this.blocks.filter((b) => b.kind !== 'ledge' && b.state !== 'gone');
    if (!left.length) {
      this.phase = 'won';
      this.happened.push({ t: 'won' });
    } else if (left.length <= 10 && this.cold > 3) {
      // The last few strays give up if you can't get at them
      this.stray += dt;
      if (this.stray > 0.4) {
        this.stray = 0;
        this.smash(left[0], 2);
      }
    } else this.stray = 0;
  }

  private strikeBat(b: Block) {
    const plate: Block = { ...b, x: this.bat.x, y: BAT_Y, w: BAT.half * 2, h: BAT.thick * 2, a: 0, state: 'up' };
    if (!meet(b, plate)) return;
    const big = b.w * b.h > 0.3;
    this.smash(b, 6);
    if (!big || this.bat.safe > 0) return;
    this.bat.stun = 0.5;
    this.bat.safe = 2;
    this.happened.push({ t: 'stun', x: b.x });
  }

  private lose() {
    this.balls--;
    if (this.streak) this.happened.push({ t: 'ended', count: this.streak, points: this.worth });
    this.streak = this.worth = this.heat = 0;
    this.happened.push({ t: 'lost' });
    this.phase = this.balls > 0 ? 'ready' : 'over';
    if (this.phase === 'over') this.happened.push({ t: 'over' });
  }

  /** Where big pieces will reach the bat's line: place, width, and seconds until then. */
  landing(): { x: number; w: number; in: number }[] {
    const out = [];
    for (const b of this.blocks) {
      if (b.state !== 'fall' || b.w * b.h <= 0.3 || b.y < BAT_Y) continue;
      const drop = b.y - BAT_Y,
        t = (b.vy + Math.sqrt(Math.max(0, b.vy * b.vy + 2 * GRAVITY * drop))) / GRAVITY;
      const x = b.x + b.vx * t;
      const blocked = this.blocks.some((c) => c.state === 'up' && c.y < b.y && Math.abs(c.x - b.x) < (c.w + b.w) / 2);
      if (!blocked && t < 0.6 && Math.abs(x) < HALF) out.push({ x, w: b.w, in: t });
    }
    return out.sort((p, q) => p.in - q.in);
  }
}
