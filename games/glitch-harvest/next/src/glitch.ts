// When glitches come and go: tears in the board, and glitches that take over all of it.
import { HALF_H, HALF_W, pushOut, type Board, type Point, type Rng } from './board';

export type Rule = 'ice' | 'wrap' | 'dark' | 'tilt';
export const RULES: Rule[] = ['ice', 'wrap', 'dark', 'tilt'];

export const G = {
  tearFrom: 20, // the first tear
  tearsTwoFrom: 90,
  tearLife: 25,
  tearOpens: 1.5, // harmless while it opens
  tearR: 6,
  doorR: 3, // wrap tears are smaller and come as a linked pair
  tearWait: 7,
  boardFrom: 120, // the first whole-board glitch
  boardWarn: 3,
  boardLife: 20,
  boardWait: 25,
  boardWaitLeast: 14,
  twoFrom: 420, // two at once
  tipEvery: 5, // the board tips another way this often
  tipEase: 3.5, // and takes about a second to do it
};

export interface Tear extends Point { id: number; rule: Rule; r: number; age: number; left: number; /** The other end of a wrap tear. */ mate: Tear | null }
export interface Glitch { rule: Rule; /** Seconds until it starts. */ warn: number; left: number }
export type GlitchEvent = { is: 'tear'; tear: Tear } | { is: 'warn'; rule: Rule } | { is: 'glitch'; rule: Rule } | { is: 'calm'; rule: Rule } | { is: 'tip' };

export class Glitches {
  tears: Tear[] = [];
  board: Glitch[] = [];
  /** Which way is downhill on the whole board, and how steep: 0 is level and 1 is full tilt. */
  slope: Point = { x: 0, y: 0 };
  private tip = { x: 0, y: 0, way: 0, wait: 0 };
  private tearWait = 0;
  private boardWait = 0;
  private bags: Record<'tear' | 'board', Rule[]> = { tear: [], board: [] };
  private ids = 0;

  constructor(private rng: Rng, private practice: Rule | null) {}

  /** Every rule comes once, in a shuffled order, before any comes again. */
  private next(from: 'tear' | 'board'): Rule {
    if (this.practice) return this.practice;
    if (!this.bags[from].length) this.bags[from] = [...RULES];
    const bag = this.bags[from];
    return bag.splice(Math.floor(this.rng() * bag.length), 1)[0];
  }

  /** Is this rule in force on the whole board? */
  on(rule: Rule): boolean {
    return this.board.some((g) => g.rule === rule && g.warn <= 0);
  }

  /** Is this rule in force here, from the board or from a tear? */
  at(rule: Rule, p: Point): boolean {
    return this.on(rule) || this.tears.some((t) => t.rule === rule && t.age > G.tearOpens && Math.hypot(t.x - p.x, t.y - p.y) < t.r);
  }

  /** Downhill here. A tilt tear is a pit: everything in it slides to the middle. */
  downhill(p: Point): Point {
    let { x, y } = this.slope;
    for (const t of this.tears) {
      if (t.rule !== 'tilt' || t.age < G.tearOpens) continue;
      const d = Math.hypot(t.x - p.x, t.y - p.y);
      if (d >= t.r || d < 1e-6) continue;
      // Level at the very bottom, so things come to rest there.
      const k = Math.min(1, d / 1.5) / d;
      x += (t.x - p.x) * k;
      y += (t.y - p.y) * k;
    }
    return { x, y };
  }

  private lean(dt: number, tell: (e: GlitchEvent) => void): void {
    const t = this.tip;
    if (this.on('tilt')) {
      t.wait -= dt;
      if (t.wait <= 0) {
        // Eight ways, and always at least a quarter turn from the last.
        t.way = (t.way + 2 + Math.floor(this.rng() * 5)) % 8;
        [t.x, t.y] = [Math.cos((t.way * Math.PI) / 4), Math.sin((t.way * Math.PI) / 4)];
        t.wait = G.tipEvery;
        tell({ is: 'tip' });
      }
    } else t.x = t.y = t.wait = 0;
    const k = 1 - Math.exp(-G.tipEase * dt);
    this.slope.x += (t.x - this.slope.x) * k;
    this.slope.y += (t.y - this.slope.y) * k;
    if (Math.hypot(this.slope.x, this.slope.y) < 0.01 && !t.x && !t.y) this.slope.x = this.slope.y = 0;
  }

  step(dt: number, time: number, board: Board, robot: Point, tell: (e: GlitchEvent) => void): void {
    for (const t of this.tears) {
      t.age += dt;
      t.left -= dt;
    }
    if (this.tears.some((t) => t.left <= 0)) this.tears = this.tears.filter((t) => t.left > 0);

    for (const g of this.board) {
      if (g.warn > 0) {
        g.warn -= dt;
        if (g.warn <= 0) tell({ is: 'glitch', rule: g.rule });
      } else g.left -= dt;
    }
    for (const g of this.board.filter((g) => g.left <= 0)) tell({ is: 'calm', rule: g.rule });
    this.lean(dt, tell);
    const busy = this.board.length > 0;
    this.board = this.board.filter((g) => g.left > 0);

    if (time >= (this.practice ? 3 : G.boardFrom) && !this.board.length) {
      if (busy) this.boardWait = this.practice ? 6 : Math.max(G.boardWaitLeast, G.boardWait - (time - G.boardFrom) / 30);
      this.boardWait -= dt;
      if (this.boardWait <= 0) {
        for (let n = time >= G.twoFrom && !this.practice ? 2 : 1; n > 0; n--) {
          const rule = this.next('board');
          if (this.board.some((g) => g.rule === rule)) continue;
          this.board.push({ rule, warn: G.boardWarn, left: G.boardLife });
          tell({ is: 'warn', rule });
        }
      }
    }

    // New tears stay away while the whole board is glitching.
    if (time < G.tearFrom || this.board.length) return;
    const open = this.tears.filter((t) => !t.mate || t.id < t.mate.id).length;
    if (open >= (time >= G.tearsTwoFrom ? 2 : 1)) return;
    this.tearWait -= dt;
    if (this.tearWait > 0) return;
    this.tearWait = G.tearWait;
    const rule = this.next('tear');
    if (rule !== 'wrap') {
      const t = this.place(rule, G.tearR, board, robot, 12, 28);
      if (t) this.add(t, tell);
      return;
    }
    const a = this.place(rule, G.doorR, board, robot, 6, 18);
    const b = a && this.place(rule, G.doorR, board, a, 24, 99);
    if (!a || !b) return;
    [a.mate, b.mate] = [b, a];
    this.add(a, tell);
    this.add(b, tell);
  }

  private add(t: Tear, tell: (e: GlitchEvent) => void): void {
    this.tears.push(t);
    tell({ is: 'tear', tear: t });
  }

  /** Somewhere between `least` and `most` away from a point, clear of pads and other tears. */
  private place(rule: Rule, r: number, board: Board, from: Point, least: number, most: number): Tear | null {
    for (let i = 0; i < 80; i++) {
      const x = (this.rng() * 2 - 1) * (HALF_W - r - 0.5);
      const y = (this.rng() * 2 - 1) * (HALF_H - r - 0.5);
      const d = Math.hypot(x - from.x, y - from.y);
      if (d < least || d > most) continue;
      if (board.hoppers.some((h) => Math.hypot(h.x - x, h.y - y) < r + 4)) continue;
      if (this.tears.some((t) => Math.hypot(t.x - x, t.y - y) < r + t.r + 3)) continue;
      // Nothing solid may stand in a doorway, on either side.
      if (rule === 'wrap' && pushOut(board, { x, y }, r)) continue;
      return { id: this.ids++, rule, x, y, r, age: 0, left: G.tearLife, mate: null };
    }
    return null;
  }
}
