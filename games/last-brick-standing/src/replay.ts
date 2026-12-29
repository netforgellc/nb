// The last moments of a level, kept while playing and shown again in slow motion.
import type { Ball, Game, Gift, Happened } from './game';

interface Frame {
  t: number;
  blocks: Float64Array; // x, y, turn, hits left, height
  states: Block[];
  chains: ('up' | 'gone')[];
  balls: Ball[];
  gifts: Gift[];
  bat: number;
  list: Happened[];
}
type Block = Game['blocks'][number]['state'];

/** How long before and after the winning hit, and how slowly it runs. */
const BEFORE = 1.2,
  AFTER = 0.6,
  /** When a boss falls, that is what to show, however long its pieces take to settle. */
  FALL = [0.4, 1.8];
export const SLOW = 0.38;

export class Replay {
  on = false;
  private frames: Frame[] = [];
  private now = 0;
  private at = 0;
  private next = 0;
  private end?: Frame;
  private fell?: number;

  clear() {
    this.frames = [];
    this.on = false;
    this.now = 0;
    this.fell = undefined;
  }
  private take(game: Game, list: Happened[]): Frame {
    const blocks = new Float64Array(game.blocks.length * 5);
    game.blocks.forEach((b, i) => blocks.set([b.x, b.y, b.a, b.hp, b.h], i * 5));
    return {
      t: this.now, blocks, list, states: game.blocks.map((b) => b.state), chains: game.chains.map((c) => c.state as 'up' | 'gone'),
      balls: game.balls.map((b) => ({ ...b })), gifts: game.gifts.map((g) => ({ ...g })), bat: game.bat.x,
    };
  }
  record(game: Game, list: Happened[], dt: number) {
    this.now += dt;
    if (list.some((h) => h.t === 'rib' && !h.left)) this.fell = this.now;
    if (this.fell !== undefined && this.now > this.fell + FALL[1]) return;
    this.frames.push(this.take(game, list));
    const from = this.fell === undefined ? this.now - BEFORE - AFTER : this.fell - FALL[0];
    while (this.frames[0].t < from) this.frames.shift();
  }

  /** Start, if there is anything to see: a last lonely block isn't worth it. Returns where to look. */
  start(game: Game): { x: number; y: number } | null {
    let seen: { x: number; y: number }[] = this.frames.flatMap((f) => f.list).filter((h) => h.t === 'break');
    if (this.fell === undefined) {
      if (seen.length < 4) return null;
    } else {
      // Where the boss stood as it began to fall
      const f = this.frames.find((q) => q.t >= this.fell!)!;
      seen = f.states.flatMap((s, i) => (s === 'fall' ? [{ x: f.blocks[i * 5], y: f.blocks[i * 5 + 1] }] : []));
    }
    this.end = this.take(game, []);
    this.on = true;
    this.at = this.frames[0].t;
    this.next = 0;
    game.phase = 'play'; // so that the ball is drawn
    this.show(game, 0);
    return { x: seen.reduce((a, h) => a + h.x, 0) / seen.length, y: Math.max(6, seen.reduce((a, h) => a + h.y, 0) / seen.length) };
  }
  /** 0 at the start, 1 at the end. */
  get done() {
    return (this.at - this.frames[0].t) / (this.frames[this.frames.length - 1].t - this.frames[0].t || 1);
  }
  step(game: Game, dt: number): Happened[] {
    this.at += dt * SLOW;
    const list: Happened[] = [];
    while (this.next < this.frames.length && this.frames[this.next].t <= this.at) list.push(...this.frames[this.next++].list);
    if (this.next >= this.frames.length) {
      this.stop(game);
      return list;
    }
    const a = this.frames[Math.max(0, this.next - 1)],
      b = this.frames[this.next];
    this.show(game, Math.max(0, Math.min(1, (this.at - a.t) / (b.t - a.t || 1))));
    return list;
  }
  /** Put everything where it was, partway between two kept moments. */
  private show(game: Game, k: number) {
    const a = this.frames[Math.max(0, this.next - 1)],
      b = this.frames[Math.min(this.next, this.frames.length - 1)];
    this.put(game, a);
    game.blocks.forEach((q, i) => {
      const go = (j: number) => a.blocks[i * 5 + j] + (b.blocks[i * 5 + j] - a.blocks[i * 5 + j]) * k;
      q.x = go(0);
      q.y = go(1);
      q.a = go(2);
    });
    game.balls.forEach((o, i) => {
      const to = b.balls[i];
      if (!to || Math.hypot(to.x - o.x, to.y - o.y) > 2) return;
      o.x += (to.x - o.x) * k;
      o.y += (to.y - o.y) * k;
    });
    game.bat.x += (b.bat - a.bat) * k;
  }
  private put(game: Game, f: Frame) {
    game.blocks.forEach((q, i) => {
      [q.x, q.y, q.a, q.hp, q.h] = f.blocks.subarray(i * 5, i * 5 + 5);
      q.state = f.states[i];
    });
    game.chains.forEach((c, i) => (c.state = f.chains[i]));
    game.balls = f.balls.map((o) => ({ ...o }));
    game.gifts = f.gifts;
    game.bat.x = f.bat;
  }
  stop(game: Game) {
    if (!this.on) return;
    this.on = false;
    this.put(game, this.end!);
    game.phase = 'won';
  }
}
