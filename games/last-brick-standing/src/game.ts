// Balls, bat, power-ups, score, and what happens when things break. No drawing in here.
import type { Boss } from './boss';
import { GRAVITY, HALF, hook, meet, stepFalling } from './fall';
import { build, type Level } from './level';
import { massOf, unsupported, type Block, type Chain, type Kind, type Power } from './structure';

export const TOP = 15.6;
export const BAT_Y = 0.9;
export const BAT = { half: 1.42, thick: 0.24 };
export const BALL = 0.21;
export const STEP = 1 / 120;
const WIDEST = (62 * Math.PI) / 180; // how far from straight up the ends of the bat send the ball
/** How much of the extra speed is left when a ball comes back out of the wall. See `npm run catch`. */
const RETURN = 0.32;
/** In the tower: seconds for a wall to come down, walls for each extra ball, and the most balls you can have. */
export const LOWER = 1.3;
const EXTRA = 3;
export const MOST = 5;
export const LASTS: Record<Power, number> = { plough: 8, fire: 10, three: 0, blast: 3, magnet: 3 };

export interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  curve: number;
  /** Blocks since it last touched the bat, and what they were worth. */
  streak: number;
  worth: number;
  /** 0 is normal, 1 is as fast as it gets. Every block adds some, and it wears off by itself. */
  heat: number;
  /** Seconds since its last block. */
  cold: number;
  /** Seconds without hitting anything that matters. */
  quiet: number;
  /** Held by the magnet, this far from the middle of the bat. */
  held: boolean;
}
const isWeak = (b: Block) => b.part === 'hoist' || b.part === 'pull' || b.part === 'key' || b.part === 'pipe' || b.part === 'collar';
const newBall = (more: Partial<Ball> = {}): Ball => ({
  x: 0, y: BAT_Y + 0.5, vx: 0, vy: 0, curve: 0, streak: 0, worth: 0, heat: 0, cold: 9, quiet: 0, held: false, ...more,
});
/** A power-up on its way down. */
export interface Gift {
  power: Power;
  x: number;
  y: number;
}

export type Happened =
  | { t: 'hit'; kind: Kind | 'chain'; x: number; y: number; nx: number; ny: number; block?: Block }
  | { t: 'break'; block: Block; x: number; y: number; speed: number; burnt?: boolean }
  | { t: 'cut'; chain: Chain; x: number; y: number }
  | { t: 'loose'; count: number; x: number; y: number }
  | { t: 'land'; block: Block; kind: Kind; x: number; y: number; force: number }
  | { t: 'wall'; x: number; y: number }
  | { t: 'bat'; x: number; off: number }
  | { t: 'stun'; x: number; hot: boolean }
  | { t: 'streak'; x: number; y: number; count: number; points: number }
  | { t: 'ended'; count: number; points: number }
  | { t: 'burn'; block: Block }
  | { t: 'crack'; part: Block['part']; x: number; y: number; left: number }
  | { t: 'rib'; x: number; y: number; left: number }
  | { t: 'shot'; x: number; y: number }
  | { t: 'slam'; x: number; y: number }
  | { t: 'pour'; x: number; y: number }
  | { t: 'freeze'; x: number; y: number }
  | { t: 'note'; pipe: number; x: number; y: number }
  | { t: 'blast'; x: number; y: number }
  | { t: 'gift'; gift: Gift }
  | { t: 'power'; power: Power; x: number }
  | { t: 'held' }
  | { t: 'lost' }
  | { t: 'climb'; floor: number; extra: boolean }
  | { t: 'won' }
  | { t: 'over' };

export class Game {
  blocks: Block[];
  chains: Chain[];
  phase: 'ready' | 'play' | 'won' | 'over' = 'ready';
  lives = 3;
  score = 0;
  batHits = 0;
  best = 0;
  time = 0;
  bat = { x: 0, v: 0, stun: 0, safe: 0 };
  balls: Ball[] = [newBall()];
  gifts: Gift[] = [];
  /** What is left of each power-up: seconds, hits or catches. */
  power: Record<Power, number> = { plough: 0, fire: 0, three: 0, blast: 0, magnet: 0 };
  /** Which way a held ball will go, from straight up. */
  aim = 0;
  happened: Happened[] = [];
  /** Where the player wants the bat. */
  want = 0;
  boss?: Boss;
  /** The bottom of the wall. */
  private bottom = 0;
  private holding = 0;
  private check = true;
  private due: (Block | Chain)[] = [];
  private stray = 0;
  /** The ball that last broke something. Collapses and fires count for its streak. */
  private busy: Ball = this.balls[0];

  /** In the endless tower: which wall this is, counted from 1, and how to get the next one. */
  floor?: number;
  /** Relaxed speed makes this 0.75. */
  calm = 1;
  /** Seconds until a new wall has come down and the ball can be launched. */
  lowering = 0;
  /** Bat hits since this wall began. They make the ball a little faster. */
  private hits = 0;

  constructor(
    level: Level = build(),
    private above?: (floor: number) => Level,
  ) {
    if (above) this.floor = 1;
    this.blocks = level.blocks;
    this.chains = level.chains;
    this.boss = level.boss;
    this.measure();
  }

  // ---------- what the screen and the tests ask ----------
  /** The ball that matters most right now: the lowest one coming down, or else the one doing best. */
  get ball() {
    const down = this.balls.filter((b) => b.vy < 0 && !b.held);
    return down.length ? down.reduce((a, b) => (b.y < a.y ? b : a)) : this.balls.reduce((a, b) => (b.streak > a.streak ? b : a));
  }
  get streak() {
    return Math.max(...this.balls.map((b) => b.streak));
  }
  get isHeld() {
    return this.balls.some((b) => b.held);
  }
  speedOf(b: Ball) {
    // The tower gets faster as it goes up
    const climb = 1 + Math.min(0.2, ((this.floor ?? 1) - 1) * 0.01);
    return this.calm * Math.min(13.5, 11.5 + this.hits * 0.05) * climb * (1 + 0.85 * b.heat);
  }
  /** Blocks that still have to come down. */
  get left() {
    return this.blocks.filter((b) => b.kind !== 'ledge' && b.state !== 'gone').length;
  }

  // ---------- the player ----------
  /** Launch the ball, or let go of the one the magnet holds. */
  launch() {
    if (this.phase === 'play') return this.release();
    if (this.phase !== 'ready' || this.lowering > 0) return;
    this.phase = 'play';
    const lean = 0.12 + Math.max(-0.4, Math.min(0.4, this.bat.v * 0.04)),
      o = this.balls[0];
    o.vx = Math.sin(lean) * this.speedOf(o);
    o.vy = Math.cos(lean) * this.speedOf(o);
    o.curve = o.quiet = o.cold = 0;
  }
  private release() {
    for (const o of this.balls) {
      if (!o.held) continue;
      o.held = false;
      o.vx = Math.sin(this.aim) * this.speedOf(o);
      o.vy = Math.cos(this.aim) * this.speedOf(o);
      this.after(o, { t: 'bat', x: o.x, off: this.aim / WIDEST });
    }
    this.want = this.bat.x;
  }
  turnAim(to: number) {
    this.aim = Math.max(-WIDEST, Math.min(WIDEST, to));
  }

  step(dt = STEP) {
    if (this.phase === 'over') return;
    this.time += dt;
    this.lowering = Math.max(0, this.lowering - dt);
    this.moveBat(dt);
    this.boss?.step(dt, this);
    for (const f of this.boss?.fired?.splice(0) ?? []) this.happened.push({ t: 'shot', ...f });
    for (const s of this.boss?.sung?.splice(0) ?? []) this.happened.push({ t: 'note', ...s });
    for (const s of this.boss?.grown?.splice(0) ?? []) this.happened.push({ t: 'freeze', ...s });
    for (const s of this.boss?.slams?.splice(0) ?? []) this.happened.push({ t: 'slam', ...s });
    for (const s of this.boss?.poured?.splice(0) ?? []) this.happened.push({ t: 'pour', ...s });
    // Glowing metal does to the bat what a falling chunk does
    if (this.bat.safe <= 0 && this.boss?.burns?.().some((q) => Math.abs(q.x - this.bat.x) < BAT.half + q.half)) this.stun(this.bat.x, true);
    if (this.phase === 'ready') {
      const o = this.balls[0];
      o.x = this.bat.x;
      o.y = BAT_Y + BAT.thick + BALL + 0.02;
    } else if (this.phase === 'play') {
      this.power.plough = Math.max(0, this.power.plough - dt);
      this.power.fire = Math.max(0, this.power.fire - dt);
      if (this.isHeld) {
        this.holding += dt;
        if (this.holding > 6) this.release();
      }
      for (const o of [...this.balls]) this.fly(o, dt);
      const flying = this.balls.filter((o) => o.y > -1.2);
      if (flying.length) this.balls = flying;
      else this.lose();
      this.dropGifts(dt);
    }
    this.spread(dt);
    for (const b of stepFalling(this.blocks, this.chains, dt)) this.bump(b.a, b.b, b.speed, b.x, b.y);
    this.tidy(dt);
    if (this.check) this.settle();
    this.weigh(3);
  }

  private moveBat(dt: number) {
    const b = this.bat,
      top = b.stun > 0 ? 3 : this.isHeld ? 0 : 60,
      edge = HALF - BAT.half,
      to = Math.max(-edge, Math.min(edge, this.want)),
      d = Math.max(-top * dt, Math.min(top * dt, to - b.x));
    b.x += d;
    b.v += (d / dt - b.v) * Math.min(1, dt * 25);
    b.stun = Math.max(0, b.stun - dt);
    b.safe = Math.max(0, b.safe - dt);
  }

  // ---------- balls ----------
  private fly(o: Ball, dt: number) {
    if (o.held) {
      o.y = BAT_Y + BAT.thick + BALL;
      return;
    }
    o.cold += dt;
    if (o.cold > 0.7) o.heat = Math.max(0, o.heat - 0.3 * dt);
    // Out of the wall and on its way back: ease off, so it can be caught
    if (o.vy < 0 && o.y < this.bottom && o.heat > RETURN) o.heat += (RETURN - o.heat) * Math.min(1, dt * 11);
    this.pace(o);
    // A fast ball takes smaller steps, so it can never skip past anything
    const parts = Math.ceil((this.speedOf(o) * dt) / 0.09);
    for (let i = 0; i < parts && !o.held && o.y > -1.2; i++) this.moveBall(o, dt / parts);
  }

  private moveBall(o: Ball, dt: number) {
    if (o.curve) {
      this.turn(o, o.curve * dt);
      o.curve *= Math.exp(-2.2 * dt);
      if (Math.abs(o.curve) < 0.02) o.curve = 0;
    }
    o.x += o.vx * dt;
    o.y += o.vy * dt;
    const edge = HALF - BALL;
    if (Math.abs(o.x) > edge && o.x * o.vx > 0) {
      o.vx = -o.vx;
      o.x = Math.sign(o.x) * edge;
      this.after(o, { t: 'wall', x: Math.sign(o.x) * HALF, y: o.y });
    }
    if (o.y > TOP - BALL && o.vy > 0) {
      o.vy = -o.vy;
      this.after(o, { t: 'wall', x: o.x, y: TOP });
    }
    if (o.vy < 0 && Math.abs(o.y - BAT_Y) < BAT.thick + BALL && Math.abs(o.x - this.bat.x) < BAT.half + BALL * 0.9) this.hitBat(o);
    this.hitBlocks(o);
    // Never go round and round without hitting anything
    o.quiet += dt;
    if (o.quiet > 8) {
      o.quiet = 5;
      this.turn(o, o.vx * o.vy > 0 ? 0.24 : -0.24);
    }
  }

  private turn(o: Ball, by: number) {
    const c = Math.cos(by),
      s = Math.sin(by);
    [o.vx, o.vy] = [o.vx * c - o.vy * s, o.vx * s + o.vy * c];
  }
  private pace(o: Ball) {
    const k = this.speedOf(o) / (Math.hypot(o.vx, o.vy) || 1);
    o.vx *= k;
    o.vy *= k;
  }
  /** Keep the speed right, and never let the ball fly nearly level. */
  private after(o: Ball, h: Happened) {
    this.pace(o);
    const v = this.speedOf(o),
      least = v * 0.27;
    if (Math.abs(o.vy) < least) {
      o.vy = (o.vy < 0 ? -1 : 1) * least;
      o.vx = (Math.sign(o.vx) || 1) * Math.sqrt(v * v - least * least);
    }
    this.happened.push(h);
  }

  private hitBat(o: Ball) {
    const off = Math.max(-1, Math.min(1, (o.x - this.bat.x) / BAT.half)),
      angle = off * WIDEST;
    this.batHits++;
    this.hits++;
    this.endStreak(o);
    o.y = BAT_Y + BAT.thick + BALL;
    if (this.power.magnet > 0 && !this.isHeld) {
      this.power.magnet--;
      o.held = true;
      o.vx = o.curve = 0;
      o.vy = 0.001;
      this.holding = 0;
      this.aim = angle;
      this.happened.push({ t: 'held' });
      return;
    }
    o.vx = Math.sin(angle) * this.speedOf(o);
    o.vy = Math.cos(angle) * this.speedOf(o);
    // Moving the bat as it hits bends the path the same way
    o.curve = Math.max(-1.1, Math.min(1.1, -this.bat.v * 0.06));
    this.after(o, { t: 'bat', x: o.x, off });
  }
  private endStreak(o: Ball) {
    if (o.streak) this.happened.push({ t: 'ended', count: o.streak, points: o.worth });
    o.streak = o.worth = 0;
  }

  private hitBlocks(o: Ball) {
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
      this.busy = o;
      o.quiet = 0;
      if (!this.power.plough) {
        o.vx -= 2 * v * nx;
        o.vy -= 2 * v * ny;
      }
      this.after(o, { t: 'hit', kind: 'chain', x: px, y: py, nx, ny });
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
          o.quiet = 0;
        }
        continue;
      }
      // Glass never stops a ball, and a wrecking ball is only stopped by steel
      const through = b.kind === 'glass' || (this.power.plough > 0 && b.kind !== 'steel' && b.kind !== 'ledge');
      if (!through) {
        o.x += nx * (BALL - far);
        o.y += ny * (BALL - far);
      }
      if (v >= 0 && !through) continue;
      if (!through) {
        o.vx -= 2 * v * nx;
        o.vy -= 2 * v * ny;
      }
      this.after(o, { t: 'hit', kind: b.kind, x: o.x - nx * BALL, y: o.y - ny * BALL, nx, ny, block: b });
      if (b.kind === 'ledge') return;
      o.quiet = 0;
      this.busy = o;
      if (this.power.blast > 0) {
        this.power.blast--;
        this.explode(b);
      } else {
        this.wound(b, through ? b.hp : 1, 5);
        if (this.power.fire > 0) this.light(b);
      }
      if (!through) return;
    }
  }

  // ---------- breaking ----------
  /** Every block in a streak is worth more than the one before, however it came down. */
  private count(b: Block) {
    const o = this.balls.includes(this.busy) ? this.busy : this.ball;
    o.streak++;
    this.best = Math.max(this.best, o.streak);
    const points = 10 * o.streak;
    this.score += points;
    o.worth += points;
    o.heat = Math.min(1, o.heat + 0.065);
    o.cold = o.quiet = 0;
    this.happened.push({ t: 'streak', x: b.x, y: b.y, count: o.streak, points: o.worth });
  }
  /** A standing block is broken: count it and break it. */
  private down(b: Block, speed: number, burnt = false) {
    if (b.state !== 'up') return;
    this.count(b);
    this.smash(b, speed, burnt);
    if (b.part === 'rib') this.hurtBoss(b);
    // Cracks jump from ice to the ice next to it
    if (b.kind === 'ice') for (const n of this.next(b)) if (n.kind === 'ice' && !n.crack) n.crack = 0.09;
  }
  /** One hit, or more. The weak spots of some bosses don't break like blocks: the boss decides. */
  private wound(b: Block, hits: number, speed: number) {
    if (isWeak(b)) return this.hurtBoss(b);
    b.hp -= hits;
    if (b.hp <= 0) this.down(b, speed);
  }
  private hurtBoss(weak: Block) {
    const down = this.boss!.hurt(weak);
    if (down === null) return;
    if (typeof down === 'number') return void this.happened.push({ t: 'crack', part: weak.part, x: this.busy.x, y: this.busy.y, left: down });
    this.happened.push({ t: 'rib', x: weak.x, y: weak.y, left: 3 - this.boss!.stage });
    for (const b of down) {
      b.state = 'fall';
      b.vx = (b.x - weak.x) * (b.part === 'log' ? 0.9 : 0.5);
      b.va = (b.x < weak.x ? 1 : -1) * (b.w > 5 || b.h > 5 ? 0.25 : 0.8);
      b.fell = b.still = 0;
      this.count(b);
    }
    this.check = true;
    if (down.length) this.happened.push({ t: 'loose', count: down.length, x: weak.x, y: weak.y });
  }
  private smash(b: Block, speed: number, burnt = false) {
    if (b.state === 'gone') return;
    b.state = 'gone';
    this.check = true;
    this.happened.push({ t: 'break', block: b, x: b.x, y: b.y, speed, burnt });
    for (const c of this.chains) if ((c.block === b || c.from === b) && c.state === 'up') this.cut(c, ...hook(c));
    if (b.gift) {
      const gift = { power: b.gift, x: b.x, y: b.y };
      this.gifts.push(gift);
      this.happened.push({ t: 'gift', gift });
    }
  }
  private cut(c: Chain, x: number, y: number) {
    c.state = 'gone';
    this.check = true;
    this.happened.push({ t: 'cut', chain: c, x, y });
  }
  /** The standing blocks that touch this one, not counting corners. */
  private next(b: Block) {
    return this.blocks.filter((n) => {
      if (n === b || n.state !== 'up' || n.kind === 'ledge') return false;
      const x = Math.abs(n.x - b.x) - (n.w + b.w) / 2,
        y = Math.abs(n.y - b.y) - (n.h + b.h) / 2;
      return x < 0.06 && y < 0.06 && Math.min(x, y) < -0.1;
    });
  }
  private explode(b: Block) {
    this.happened.push({ t: 'blast', x: b.x, y: b.y });
    // An explosion counts as one hit on a rib
    const hurt = (n: Block) => {
      this.wound(n, n.part === 'rib' ? 1 : n.hp, 7);
    };
    hurt(b);
    for (const n of [...this.blocks]) if (n.state === 'up' && n.kind !== 'ledge' && n !== b && Math.hypot(n.x - b.x, (n.y - b.y) * 1.3) < 1.35) hurt(n);
  }
  /** Set fire to a block's neighbors, and to the block itself if it still stands. */
  private light(b: Block) {
    for (const n of [b, ...this.next(b)]) this.ignite(n);
  }
  private ignite(b: Block) {
    if (b.state !== 'up' || b.burn || b.kind === 'steel' || b.kind === 'ledge') return;
    b.burn = b.kind === 'wood' || b.kind === 'post' || b.kind === 'ice' ? 0.45 : 0.8;
    this.happened.push({ t: 'burn', block: b });
  }
  /** Fire and cracks move on. Only wood passes fire to its neighbors. */
  private spread(dt: number) {
    for (const b of this.blocks) {
      if (b.state !== 'up' || !(b.burn || b.crack)) continue;
      if (b.crack) b.crack -= dt;
      if (b.burn) b.burn -= dt;
      const burnt = b.burn < 0;
      if (b.crack >= 0 && !burnt) continue;
      b.crack = b.burn = 0;
      const wood = b.kind === 'wood' || b.kind === 'post' || b.kind === 'beam',
        near = burnt && wood ? this.next(b) : [];
      this.down(b, 2, burnt);
      for (const n of near) if (n.kind === 'wood' || n.kind === 'post' || n.kind === 'beam' || n.kind === 'ice') this.ignite(n);
    }
  }

  // ---------- power-ups ----------
  private dropGifts(dt: number) {
    this.gifts = this.gifts.filter((g) => {
      g.y -= 3.6 * dt;
      if (Math.abs(g.y - BAT_Y) < 0.45 && Math.abs(g.x - this.bat.x) < BAT.half + 0.3) {
        this.give(g.power);
        return false;
      }
      return g.y > -1.5;
    });
  }
  give(p: Power) {
    this.happened.push({ t: 'power', power: p, x: this.bat.x });
    if (p === 'three') {
      const all: Ball[] = [];
      for (const o of this.balls) {
        all.push(o);
        if (o.held) continue;
        for (const by of [-0.35, 0.35]) {
          const n = newBall({ x: o.x, y: o.y, vx: o.vx, vy: o.vy, heat: o.heat * 0.5 });
          this.turn(n, by);
          if (Math.abs(n.vy) < 2) n.vy = 2 * (Math.sign(n.vy) || 1);
          all.push(n);
        }
      }
      this.balls = all.slice(0, 9);
      return;
    }
    // One kind of ball at a time. The magnet goes with all of them.
    if (p !== 'magnet') this.power.plough = this.power.fire = this.power.blast = 0;
    this.power[p] = LASTS[p];
  }

  // ---------- falling ----------
  private measure() {
    const up = this.blocks.filter((b) => b.state === 'up');
    this.bottom = up.length ? Math.max(5.5, Math.min(...up.map((b) => b.y - b.h / 2))) : TOP;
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
        b.burn = b.crack = 0;
        x += b.x / down.length;
        y += b.y / down.length;
        this.count(b);
      }
      this.happened.push({ t: 'loose', count: down.length, x, y });
    }
    this.measure();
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
    if (force > 1.5) this.happened.push({ t: 'land', block: a, kind: a.kind, x, y, force });
    if (!b) return;
    if (b.state === 'up' && b.kind !== 'ledge' && b.part !== 'rib' && !isWeak(b) && this.time > b.safe) {
      const harm = a.part === 'hammer' ? b.hp : Math.floor(force / 2.2);
      if (harm > 0) {
        b.safe = this.time + 0.2;
        b.hp -= harm;
        if (b.hp <= 0) this.down(b, speed);
      }
    }
    if (b.state === 'fall') return;
    if (this.time > a.safe && speed > 5 && a.part !== 'hammer') {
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
    if (!left.length && !(this.boss && this.boss.stage < 3)) {
      for (const o of this.balls) this.endStreak(o);
      if (this.above) return this.climb();
      this.phase = 'won';
      this.happened.push({ t: 'won' });
    } else if (left.length <= (this.above ? 18 : 10) && !(this.boss && this.boss.stage < 3) && !this.isHeld && this.balls.every((o) => o.cold > (this.above ? 1 : 3))) {
      // The last few strays give up if you can't get at them
      this.stray += dt;
      if (this.stray > 0.4) {
        this.stray = 0;
        this.smash(left[0], 2);
      }
    } else this.stray = 0;
  }

  /** The wall is down: the ball goes back to the bat, and the next wall comes. */
  private climb() {
    const floor = ++this.floor!,
      extra = (floor - 1) % EXTRA === 0 && this.lives < MOST;
    if (extra) this.lives++;
    const { blocks, chains } = this.above!(floor);
    this.blocks = blocks;
    this.chains = chains;
    this.balls = [newBall({ x: this.bat.x })];
    this.busy = this.balls[0];
    this.gifts = [];
    this.phase = 'ready';
    this.lowering = LOWER;
    this.hits = 0;
    this.check = true;
    this.measure();
    this.happened.push({ t: 'climb', floor, extra });
  }

  private strikeBat(b: Block) {
    const plate: Block = { ...b, x: this.bat.x, y: BAT_Y, w: BAT.half * 2, h: BAT.thick * 2, a: 0, state: 'up' };
    if (!meet(b, plate)) return;
    const big = b.w * b.h > 0.3;
    this.smash(b, 6);
    if (!big || this.bat.safe > 0) return;
    this.stun(b.x);
  }
  private stun(x: number, hot = false) {
    this.bat.stun = 0.5;
    this.bat.safe = 2;
    this.happened.push({ t: 'stun', x, hot });
  }

  private lose() {
    this.lives--;
    this.endStreak(this.balls[0]);
    this.balls = [newBall()];
    this.gifts = [];
    this.power = { plough: 0, fire: 0, three: 0, blast: 0, magnet: 0 };
    this.happened.push({ t: 'lost' });
    this.phase = this.lives > 0 ? 'ready' : 'over';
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
