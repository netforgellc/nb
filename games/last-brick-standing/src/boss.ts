// The rules of the bosses.
//
// The Great Dome, in the Glasshouse. Three iron ribs hold it up, and mirrors swing around it to send the ball back.
import { GRAVITY } from './fall';
import { HITS, type Block, type Kind, type Power } from './structure';

export interface Boss {
  /** How far it is beaten: at 3 it comes down. */
  stage: number;
  step(dt: number, see?: Seen): void;
  /** Its weak spot was hit, or broken. Returns what falls, how many hits are still to go, or null if that did nothing. */
  hurt(b: Block): Block[] | number | null;
  /** Shots it has just fired. */
  fired?: { x: number; y: number }[];
  /** Notes it has just played: which pipe, and where. */
  sung?: { pipe: number; x: number; y: number }[];
  /** Where new ice has just grown. */
  grown?: { x: number; y: number }[];
  /** What has just been smashed by something heavy. */
  slams?: { x: number; y: number }[];
  /** Spouts that have just started to pour. */
  poured?: { x: number; y: number }[];
  /** Where glowing metal comes down on the line of the bat right now. */
  burns?: () => { x: number; half: number }[];
}
/** What a boss can see of the game. */
export interface Seen {
  phase: string;
  balls: { x: number; y: number }[];
  bat: { x: number };
}

export const DOME = { x: 0, y: 8.2, r: 5.5, k: 0.855, mirrors: 11 };
export const RIB_HITS = 9;
export const RIBS = [0.25, 0.5, 0.75].map((q) => q * Math.PI);
/** The stained glass: where each ring starts, how deep it is, and into how many pieces it is cut. */
export const RINGS = [0, 1, 2].map((i) => ({ from: 1.15 + i * 1.2, deep: 1.08, n: 4 + i * 4 }));
const GIFTS: Record<number, Power> = { 6: 'three', 17: 'plough' };

/** Which rib holds up what is at this angle. */
const third = (a: number) => (a < (3 / 8) * Math.PI ? 0 : a < (5 / 8) * Math.PI ? 1 : 2);

export class Dome implements Boss {
  /** How many ribs are gone. */
  stage = 0;
  private clock = 0;
  private parts: Block[] = [];

  constructor(blocks: Block[]) {
    const { x, y, r, k, mirrors } = DOME;
    const put = (part: NonNullable<Block['part']>, kind: Kind, a: number, far: number, w: number, h: number, turn: number, third: number) => {
      const b: Block = {
        id: blocks.length, kind, part, third, order: this.parts.filter((p) => p.part === part).length,
        x: x + Math.cos(a) * far * k, y: y + Math.sin(a) * far * k, w: w * k, h: h * k, a: turn,
        vx: 0, vy: 0, va: 0, hp: HITS[kind], state: 'up', set: true, burn: 0, crack: 0, fell: 0, still: 0, carries: 0, safe: 0,
      };
      blocks.push(b);
      this.parts.push(b);
      return b;
    };
    for (const a of RIBS) put('rib', 'steel', a, (r - 0.7) / 2 + 0.6, r - 1.3, 0.5, a, third(a)).hp = RIB_HITS;
    let i = 0;
    for (const { from, deep, n } of RINGS)
      for (let j = 0; j < n; j++, i++) {
        const a = ((j + 0.5) / n) * Math.PI,
          mid = from + deep / 2;
        put('pane', 'glass', a, mid, ((Math.PI * mid) / n) * 0.9, deep, a - Math.PI / 2, third(a)).gift = GIFTS[i];
      }
    for (let j = 0; j < mirrors; j++) {
      const a = ((j + 0.5) / mirrors) * Math.PI;
      put('mirror', 'ledge', a, r, (Math.PI * r) / mirrors - 0.16, 0.22, a + Math.PI / 2, third(a));
    }
    // The sill, in pieces, so that it can break up in the end
    for (let j = 0; j < 6; j++) {
      const wide = (r * 2 + 1.1) / 6,
        b = put('sill', 'ledge', 0, (j - 2.5) * wide, wide, 0.42, 0, 3);
      b.y -= 0.2 * k;
    }
    this.step(0);
  }

  /** The mirrors open and close in a wave that runs around the dome. It gets quicker as the ribs go. */
  step(dt: number) {
    this.clock += dt * [1, 1.3, 1.65, 0][this.stage];
    for (const m of this.parts) {
      if (m.part !== 'mirror' || m.state !== 'up') continue;
      const open = Math.max(0, Math.min(1, -0.3 + 1.3 * Math.sin(this.clock * 1.15 - m.order! * 0.62)));
      m.a = ((m.order! + 0.5) / DOME.mirrors) * Math.PI + Math.PI / 2 + 1.4 * open * open * (3 - 2 * open);
    }
  }

  /** A rib is gone: its glass bursts and its mirrors drop. With the last rib, everything does. */
  hurt(rib: Block) {
    this.stage++;
    const all = this.stage === 3,
      down: Block[] = [];
    for (const p of this.parts) {
      if (p.state !== 'up' || !(all || p.third === rib.third)) continue;
      if (p.part === 'pane') p.crack = 0.05 + ((p.order! * 7) % 11) * 0.07;
      else if (p.part === 'mirror' || p.part === 'sill') down.push(p);
    }
    return down;
  }
}

// ---------- the Log Crane, in the Timber Mill ----------
// It lifts logs from a shelf and builds them into its tower. Hit the hoist while it carries a load: the logs drop, and
// the crane tips a little further. The third time, it falls over.

export const CRANE = { x: -3.4, foot: 3.2, top: 13.2, reach: 7.05, near: 2.75, shelf: 4.4, rows: 16 };
/** Hits on the hoist that make it drop a load. A new load starts afresh. */
export const GRIP = 3;
/** The three logs, seen from the hook. */
export const LOGS = [[-0.62, -1.65], [0.62, -1.65], [0, -0.6]];
const TALL_LOAD = 2.27,
  SHORT = 0.85,
  LEAN = [0, 0.045, 0.095, 0.095];
const LEG_GIFTS: Record<number, Power> = { 5: 'three', 14: 'blast', 24: 'plough' };

export class Crane implements Boss {
  stage = 0;
  phase: 'rest' | 'lift' | 'carry' | 'build' | 'back' | 'lower' = 'rest';
  /** How far the crane leans over, and how far the drum has turned. */
  lean = 0;
  wound = 0;
  private speed = 0;
  private wait = 1.5;
  private long: number;
  private at = CRANE.reach;
  private spare = 14; // logs it can still build in, so that nobody can play on forever
  private rest: { b: Block; x: number; y: number; a: number }[] = [];
  private legs: Block[] = [];
  private logs: Block[] = [];
  private hoist: Block;

  constructor(private blocks: Block[]) {
    const { foot, top, rows, shelf } = CRANE,
      put = (part: NonNullable<Block['part']>, kind: Kind, x: number, y: number, w: number, h: number, a = 0, fixed = false) => {
        const b: Block = {
          id: blocks.length, kind, part, order: blocks.filter((p) => p.part === part).length, x, y, w, h, a,
          vx: 0, vy: 0, va: 0, hp: HITS[kind], state: 'up', set: true, burn: 0, crack: 0, fell: 0, still: 0, carries: 0, safe: 0,
        };
        blocks.push(b);
        if (!fixed) this.rest.push({ b, x, y, a });
        return b;
      },
      high = top - foot,
      each = high / rows;
    for (let i = 0; i < rows; i++)
      for (const s of [-1, 1]) {
        const b = put('leg', 'wood', s * 1.05, (i + 0.5) * each, 0.5, each);
        b.tint = Math.floor(i / 5.34) % 2 ? '#ffe9c4' : undefined;
        b.gift = LEG_GIFTS[b.order!];
        this.legs.push(b);
      }
    put('mast', 'ledge', 0, high / 2, 0.3, high);
    put('jib', 'ledge', 2.6, high + 0.42, 10, 0.5);
    // The rest of the jib, for the ball: the sloping beam on top and the box of stones
    put('truss', 'ledge', 3.75, high + 1.48, 7.4, 0.24, -0.172);
    put('truss', 'ledge', -1.0, high + 1.35, 2.7, 0.22, 0.6);
    put('truss', 'ledge', -1.75, high - 0.15, 1.05, 0.95);
    put('shelf', 'ledge', -5, foot - 0.2, 3.6, 0.4, 0, true);
    put('shelf', 'ledge', -2.6, foot - 0.2, 1.4, 0.4, 0, true);
    put('shelf', 'ledge', CRANE.x + CRANE.reach, shelf - 0.18, 3, 0.36, 0, true);
    this.hoist = put('hoist', 'steel', 0, 0, 0.26, 1, 0, true);
    for (let i = 0; i < 3; i++) this.logs.push(put('log', 'ledge', 0, 0, 1.18, 1.18, 0, true));
    this.long = this.most;
    this.step(0);
  }

  /** Where the hoist leaves the jib. */
  private get tip(): [number, number] {
    const c = Math.cos(this.lean),
      s = Math.sin(this.lean),
      y = CRANE.top - CRANE.foot + 0.1;
    return [CRANE.x + this.at * c + y * s, CRANE.foot - this.at * s + y * c];
  }
  private get most() {
    return Math.max(SHORT, this.tip[1] - CRANE.shelf - TALL_LOAD);
  }
  get loaded() {
    return this.phase === 'lift' || this.phase === 'carry';
  }

  step(dt: number) {
    if (this.stage === 3) return;
    // A tower with holes in it is slow: more time to hit the hoist
    const gone = this.legs.filter((b) => b.state !== 'up'),
      weak = gone.length / this.legs.length,
      reel = (v: number, to: number) => {
        const was = this.long;
        this.long += Math.max(-v * dt, Math.min(v * dt, to - this.long));
        this.wound += (was - this.long) * 1.4;
        return this.long === to;
      },
      run = (v: number, to: number) => {
        this.at += Math.max(-v * dt, Math.min(v * dt, to - this.at));
        return this.at === to;
      };
    this.wait -= dt;
    if (this.phase === 'rest' && this.wait < 0) {
      this.phase = 'lift';
      this.grip = GRIP;
    } else if (this.phase === 'lift' && reel(0.8 - weak * 0.3, SHORT)) this.phase = 'carry';
    else if (this.phase === 'carry' && run(1.5, CRANE.near)) {
      this.phase = 'build';
      this.wait = 0.5;
      for (const l of this.logs) l.state = 'gone';
    } else if (this.phase === 'build' && this.wait < 0) {
      // The lowest hole first. Three logs make four pieces.
      const next = gone[0];
      if (next && this.spare > 0 && this.built < 4) {
        this.spare--;
        this.built++;
        Object.assign(next, { state: 'up', hp: HITS.wood, burn: 0, crack: 0, gift: undefined, vx: 0, vy: 0, va: 0, fell: 0, still: 0 });
        this.fresh.push(next);
        this.wait = 0.25;
      } else {
        this.built = 0;
        this.phase = 'back';
      }
    } else if (this.phase === 'back' && run(2.4, CRANE.reach)) this.phase = 'lower';
    else if (this.phase === 'lower' && reel(3.2, this.most)) {
      this.phase = 'rest';
      this.wait = 0.9;
      for (const l of this.logs) Object.assign(l, { state: 'up', a: 0, vx: 0, vy: 0, va: 0, fell: 0, still: 0 });
    }

    // It rocks after a drop, and settles further over than before
    this.speed += ((LEAN[this.stage] - this.lean) * 38 - this.speed * 2.6) * dt;
    this.lean += this.speed * dt;
    const c = Math.cos(this.lean),
      s = Math.sin(this.lean);
    for (const { b, x, y, a } of this.rest) {
      if (b.state === 'fall') continue;
      b.x = CRANE.x + x * c + y * s;
      b.y = CRANE.foot - x * s + y * c;
      b.a = a - this.lean;
    }
    const [tx, ty] = this.tip;
    this.hoist.h = this.long;
    this.hoist.x = tx;
    this.hoist.y = ty - this.long / 2;
    this.logs.forEach((l, i) => {
      if (l.state !== 'up') return;
      l.x = tx + LOGS[i][0];
      l.y = ty - this.long + LOGS[i][1];
    });
  }
  private built = 0;
  /** Pieces that were just built in, for the screen. */
  fresh: Block[] = [];

  /** Hits the hoist still takes before it lets this load go. */
  grip = GRIP;
  hurt() {
    if (!this.loaded) return null;
    if (--this.grip > 0) return this.grip;
    this.stage++;
    this.speed += 0.55;
    const down = this.logs.filter((l) => l.state === 'up');
    this.phase = 'back';
    this.built = 0;
    if (this.stage < 3) return down;
    // Over it goes: the jib and the mast as one piece each, the tower in all its parts
    for (const { b } of this.rest) if (b.part === 'truss') b.state = 'gone';
    return [...down, ...this.blocks.filter((b) => b.state === 'up' && (b.part === 'leg' || b.part === 'mast' || b.part === 'jib' || b.part === 'hoist' || b.part === 'shelf'))];
  }
}

// ---------- the Gatehouse, in the Castle ----------
// Two towers with a cannon each, and an iron gate between them. The gate shuts behind a ball that gets in, and that is
// its mistake: now its chains are stretched out next to the ball. Without chains the gate falls, and only the keystone
// of the arch still holds everything up.

export const GATE = { tower: 4.2, r: 1.5, foot: 5, top: 12.6, wide: 5.4, spring: 9.3, rise: 1.6, rows: 15, high: 3, chain: 1.7, port: 8.7 };
export const PULLS = 7;
export const KEY = 8;
const UP = 9.3, // the bottom of the gate
  DOWN = 5.1,
  ARCH = 13,
  SKIN_GIFTS: Record<number, Power> = { 9: 'three', 24: 'blast', 38: 'plough', 51: 'magnet' };

export class Gatehouse implements Boss {
  stage = 0;
  phase: 'open' | 'shut' | 'closed' | 'raise' = 'open';
  /** Hits that each chain and the keystone still take. */
  hold = [PULLS, PULLS, KEY];
  /** 0 to 1: how close each cannon is to firing. */
  aim = [0, 0];
  private y = UP;
  private wait = 6;
  private reload = 3;
  private side = 0;
  gate: Block;
  private pulls: Block[] = [];
  private shots: Block[] = [];
  fired: { x: number; y: number }[] = [];

  constructor(private blocks: Block[]) {
    const { tower, r, foot, top, wide, spring, rise, rows } = GATE,
      put = (part: NonNullable<Block['part']>, kind: Kind, x: number, y: number, w: number, h: number, a = 0) => {
        const b: Block = {
          id: blocks.length, kind, part, order: blocks.filter((p) => p.part === part).length, x, y, w, h, a,
          vx: 0, vy: 0, va: 0, hp: HITS[kind], state: 'up', set: true, burn: 0, crack: 0, fell: 0, still: 0, carries: 0, safe: 0,
        };
        blocks.push(b);
        return b;
      },
      each = (top - foot) / rows;
    for (const s of [-1, 1]) {
      // A core that nothing breaks, and stones on both sides of it that anything does
      for (let i = 0; i < 3; i++) put('tower', 'ledge', s * tower, foot + (i + 0.5) * 5 * each, r, 5 * each);
      put('foot', 'ledge', s * tower, foot - 0.5, 1.9, 1);
      for (let i = 0; i < rows; i++)
        for (const k of [-1, 1]) {
          const b = put('skin', 'stone', s * tower + k * r * 0.75, foot + (i + 0.5) * each, r / 2, each);
          b.gift = SKIN_GIFTS[b.order!];
        }
      for (let i = -1; i < 2; i++) put('merlon', 'stone', s * tower + i * 1.17, top + 0.64, 1.17, 1.27);
    }
    for (let i = 0; i < ARCH; i++) {
      const a = ((i + 0.5) / ARCH) * Math.PI,
        key = i === (ARCH - 1) / 2,
        turn = Math.atan2((Math.sin(a) * wide) / 2, Math.cos(a) * rise) - Math.PI / 2;
      put(key ? 'key' : 'arch', key ? 'steel' : 'stone', Math.cos(a) * (wide / 2 - 0.3), spring + Math.sin(a) * rise, key ? 0.72 : 0.6, key ? 0.95 : 0.6, turn);
    }
    for (let row = 0; row < 2; row++) for (let i = 0; i < 8; i++) put('wall', 'stone', (i - 3.5) * (wide / 8), top - (row + 0.5) * each, wide / 8, each);
    // Smaller ones fill the corners beside the arch
    for (const [row, i] of [[2, 0], [2, 1], [2, 6], [2, 7], [3, 0], [3, 7]]) put('wall', 'stone', (i - 3.5) * (wide / 8), top - (row + 0.5) * each, wide / 8, each);
    for (const i of [-2, -1, 0, 1, 2]) put('merlon', 'stone', i * 0.95, top + 0.28, 0.6, 0.56);
    this.gate = put('gate', 'ledge', 0, 0, wide - 0.16, GATE.high);
    for (const s of [-1, 1]) this.pulls.push(put('pull', 'steel', s * GATE.chain, 0, 0.26, 1));
    for (let i = 0; i < 4; i++) {
      const b = put('shot', 'ledge', 0, -9, 0.62, 0.62);
      b.state = 'gone';
      this.shots.push(b);
    }
    this.step(0);
  }

  /** Is this chain, or the keystone, open to attack? */
  open(i: number) {
    return i < 2 ? this.hold[i] > 0 && this.pulls[i].state === 'up' : this.stage === 2 && this.hold[2] > 0;
  }
  private inside(o: { x: number; y: number }) {
    return Math.abs(o.x) < GATE.wide / 2 && o.y > DOWN + GATE.high + 0.35 && o.y < GATE.spring + GATE.rise;
  }

  step(dt: number, see?: Seen) {
    if (this.stage === 3) return;
    if (this.stage < 2) this.moveGate(dt, see);
    if (see?.phase === 'play') this.shoot(dt, see);
  }
  private moveGate(dt: number, see?: Seen) {
    const go = (v: number, to: number) => {
        this.y += Math.max(-v * dt, Math.min(v * dt, to - this.y));
        return this.y === to;
      },
      g = this.gate;
    this.wait -= dt;
    if (this.phase === 'open' && (this.wait < 0 || see?.balls.some((o) => this.inside(o)))) this.phase = 'shut';
    else if (this.phase === 'shut' && go(13, DOWN)) {
      this.phase = 'closed';
      this.wait = see?.balls.some((o) => this.inside(o)) ? 3.5 : 2.5;
    } else if (this.phase === 'closed' && this.wait < 0) this.phase = 'raise';
    else if (this.phase === 'raise' && go(3, UP)) {
      this.phase = 'open';
      this.wait = 7;
    }
    g.x = 0;
    g.y = this.y + GATE.high / 2;
    // With one chain it hangs crooked
    g.a = this.hold[0] <= 0 ? 0.03 : this.hold[1] <= 0 ? -0.03 : 0;
    // It slides behind the stones, and never shuts on a ball
    const clear = !see?.balls.some((o) => Math.abs(o.x) < g.w / 2 + 0.25 && Math.abs(o.y - g.y) < g.h / 2 + 0.25);
    if (this.phase !== 'closed') g.state = 'gone';
    else if (clear) g.state = 'up';
    const from = this.y + GATE.high + 0.1,
      to = GATE.spring + GATE.rise * Math.sqrt(1 - (GATE.chain / (GATE.wide / 2)) ** 2) - 0.25;
    this.pulls.forEach((p, i) => {
      if (this.hold[i] <= 0) return;
      p.state = to - from > 0.6 ? 'up' : 'gone';
      p.h = Math.max(0.1, to - from);
      p.y = (from + to) / 2;
    });
  }
  private shoot(dt: number, see: Seen) {
    const s = this.side;
    this.reload -= dt;
    this.aim[s] = Math.max(0, 1 - this.reload / 0.9);
    this.aim[1 - s] = 0;
    if (this.reload > 0) return;
    const b = this.shots.find((q) => q.state === 'gone');
    this.reload = [3.8, 3.2, 2.6][this.stage];
    this.side = 1 - s;
    this.aim[s] = 0;
    if (!b) return;
    // Thrown so that it comes down where the bat is now
    const x = (s ? 1 : -1) * GATE.tower,
      y = GATE.port - 0.7,
      down = 3,
      t = (-down + Math.sqrt(down * down + 2 * GRAVITY * (y - 1))) / GRAVITY;
    Object.assign(b, { state: 'fall', x, y, a: 0, hp: 1, vx: (see.bat.x - x) / t, vy: -down, va: s ? 3 : -3, fell: 0, still: 0, safe: 0 });
    this.fired.push({ x, y });
  }

  hurt(b: Block) {
    const i = b.part === 'key' ? 2 : b.order!;
    if (!this.open(i)) return null;
    if (--this.hold[i] > 0) return this.hold[i];
    this.stage++;
    if (this.stage === 1) return [b];
    if (this.stage === 2) return [b, this.gate];
    return this.blocks.filter((q) => q.state === 'up');
  }
}

// ---------- the Frozen Organ, in the Ice Cavern ----------
// Three groups of pipes that take turns to play. A pipe that sounds trembles, so only the group that plays can be
// cracked. With every third note an icicle comes loose under the pipe, and between two tunes new ice grows.

export const ORGAN = { shelf: 6.6, wide: 5.6 };
/** Pipes from left to right: where, how thick, how tall. Three towers with lower rows between them. */
export const PIPES: [x: number, r: number, tall: number][] = [
  [-4.95, 0.29, 4.7], [-4.3, 0.34, 5.6], [-3.65, 0.29, 4.7],
  [-2.95, 0.2, 2.7], [-2.5, 0.2, 3.05], [-2.05, 0.2, 3.4],
  [-1.32, 0.3, 5.2], [-0.68, 0.33, 6], [0, 0.37, 6.7], [0.68, 0.33, 6], [1.32, 0.3, 5.2],
  [2.05, 0.2, 3.4], [2.5, 0.2, 3.05], [2.95, 0.2, 2.7],
  [3.65, 0.29, 4.7], [4.3, 0.34, 5.6], [4.95, 0.29, 4.7],
];
/** The posts of the case: where, how tall, and which group they belong to. */
export const STILES: [x: number, tall: number, group: number][] = [[-5.42, 4.9, 0], [-3.27, 4.9, 0], [-1.72, 5.4, 1], [1.72, 5.4, 1], [3.27, 4.9, 2], [5.42, 4.9, 2]];
export const groupOf = (pipe: number) => (pipe < 6 ? 0 : pipe < 11 ? 1 : 2);
/** Hits that each group of pipes takes. */
export const CRACKS = 8;
/** What each group plays, one pipe after the other. */
const TUNES = [[1, 4, 2, 5, 0, 3, 1, 5], [8, 6, 9, 7, 10, 8, 7, 9], [15, 12, 14, 11, 16, 13, 15, 11]],
  BEAT = 0.72,
  RIME_GIFTS: Record<number, Power> = { 4: 'three', 15: 'magnet', 26: 'plough', 38: 'blast' };

export class Organ implements Boss {
  stage = 0;
  hold = [CRACKS, CRACKS, CRACKS];
  /** The group that plays, or -1 between two tunes. */
  group = -1;
  /** How loud each pipe sounds, 0 to 1. */
  loud = PIPES.map(() => 0);
  sung: { pipe: number; x: number; y: number }[] = [];
  grown: { x: number; y: number }[] = [];
  /** New ice, for the screen. */
  fresh: Block[] = [];
  private next = 0;
  private beat = 0;
  private wait = 1.6;
  private spare = 48; // ice it can still grow, so that nobody can play on forever
  private drops: Block[] = [];
  private pipes: Block[] = [];
  /** Which group the ice grows on. */
  private on = new Map<Block, number>();
  private home = new Map<Block, { x: number; y: number }>();

  constructor(private blocks: Block[]) {
    const { shelf, wide } = ORGAN,
      base = shelf + 0.3,
      put = (part: NonNullable<Block['part']>, kind: Kind, x: number, y: number, w: number, h: number) => {
        const b: Block = {
          id: blocks.length, kind, part, order: blocks.filter((p) => p.part === part).length, x, y, w, h, a: 0,
          vx: 0, vy: 0, va: 0, hp: HITS[kind], state: 'up', set: true, burn: 0, crack: 0, fell: 0, still: 0, carries: 0, safe: 0,
        };
        blocks.push(b);
        return b;
      };
    put('chest', 'ledge', 0, shelf, wide * 2, 0.6);
    // Its underside slopes up to both sides, which sends the ball toward the ways in
    for (const s of [-1, 1]) put('chest', 'ledge', s * 2.75, shelf - 0.36, 5.6, 0.3).a = s * 0.13;
    PIPES.forEach(([x, r, tall]) => this.pipes.push(put('pipe', 'steel', x, base + tall / 2, r * 2, tall)));
    STILES.forEach(([x, tall]) => put('stile', 'ledge', x, base + tall / 2, 0.2, tall));
    const rime = (group: number, x: number, y: number, w = 0.65) => {
      const b = put('rime', 'ice', x, y, w, 0.44);
      b.tint = (Math.round(y / 0.44) + Math.round(x)) % 3 ? undefined : '#5fa8ea';
      b.gift = RIME_GIFTS[b.order!];
      this.on.set(b, group);
      this.home.set(b, { x, y });
    };
    for (const s of [-1, 1]) {
      const side = s < 0 ? 0 : 2;
      // Over the low rows, on the outer towers, and on the middle one. None under the shelf: it would heat the ball up
      // right above the bat.
      for (let row = 0; row < 5; row++) for (const x of [2.18, 2.83]) rime(side, s * x, base + 3.62 + row * 0.44);
      for (let row = 0; row < 4; row++) for (const x of row < 2 ? [3.63, 4.97] : [3.63, 4.3, 4.97]) rime(side, s * x, base + 4.92 + row * 0.44);
      for (let row = 0; row < 2; row++) rime(1, s * 1.37, base + 5.62 + row * 0.44);
    }
    for (let i = 0; i < 4; i++) {
      const b = put('icicle', 'ice', 0, -9, 0.36, 1.1);
      b.state = 'gone';
      this.drops.push(b);
    }
  }

  open(pipe: number) {
    return this.stage < 3 && groupOf(pipe) === this.group && this.hold[this.group] > 0;
  }

  step(dt: number, see?: Seen) {
    this.loud = this.loud.map((v) => Math.max(0, v - dt / 0.9));
    if (this.stage === 3 || see?.phase !== 'play') return;
    this.wait -= dt;
    if (this.wait > 0) return;
    if (this.group < 0) {
      do this.next = (this.next + 1) % 3;
      while (this.hold[this.next] <= 0);
      this.group = this.next;
      this.beat = 0;
    }
    const tune = TUNES[this.group];
    if (this.beat >= tune.length) {
      this.group = -1;
      this.wait = 1.3;
      this.freeze(see);
      return;
    }
    const i = tune[this.beat],
      p = this.pipes[i];
    this.loud[i] = 1;
    this.sung.push({ pipe: i, x: p.x, y: ORGAN.shelf + 1.6 });
    if (this.beat % 3 === 2) this.drop(p.x);
    this.beat++;
    // It plays faster as it falls apart
    this.wait = BEAT * (1 - this.stage * 0.12);
  }
  private drop(x: number) {
    const b = this.drops.find((q) => q.state === 'gone');
    if (!b) return;
    const y = ORGAN.shelf - 1.8;
    Object.assign(b, { state: 'fall', x, y, a: 0, hp: 1, vx: 0, vy: -1, va: 0, fell: 0, still: 0, safe: 0, crack: 0, burn: 0 });
  }
  /** Ice grows back from the bottom up, but never on a ball. */
  private freeze(see: Seen) {
    let n = 8;
    for (const [b, group] of this.on) {
      if (!n || !this.spare) return;
      if (b.state !== 'gone' || this.hold[group] <= 0) continue;
      if (see.balls.some((o) => Math.abs(o.x - b.x) < b.w / 2 + 0.45 && Math.abs(o.y - b.y) < b.h / 2 + 0.45)) continue;
      n--;
      this.spare--;
      Object.assign(b, { state: 'up', hp: HITS.ice, crack: 0, burn: 0, gift: undefined, vx: 0, vy: 0, va: 0, a: 0, fell: 0, still: 0 });
      Object.assign(b, this.home.get(b));
      if (n === 7) this.grown.push({ x: b.x, y: b.y });
      this.fresh.push(b);
    }
  }

  hurt(b: Block) {
    if (!this.open(b.order!)) return null;
    const g = this.group;
    // The crack runs on into the ice around it
    for (const [q, on] of this.on) if (on === g && q.state === 'up' && !q.crack && Math.abs(q.x - b.x) < 1.1) q.crack = 0.09;
    if (--this.hold[g] > 0) return this.hold[g];
    this.stage++;
    this.group = -1;
    this.wait = 1.6;
    if (this.stage === 3) return this.blocks.filter((q) => q.state === 'up');
    return this.blocks.filter(
      (q) =>
        q.state === 'up' &&
        ((q.part === 'pipe' && groupOf(q.order!) === g) || (q.part === 'stile' && STILES[q.order!][2] === g) || this.on.get(q) === g),
    );
  }
}

// ---------- the Blast Furnace, in the Foundry ----------
// It rests on two arms, and over each arm hangs a hammer. Cut the chain, and the hammer smashes the arm: the furnace sags
// to that side. Without arms it hangs by its collar alone. All the while it pours metal from two spouts, in a curtain that
// sweeps outward.

export const FURNACE = { foot: 5.5, top: 12.47, arm: 7.9, reach: 4.45, maul: 11.6, rail: 15.2, row: 0.44, rows: 8, waist: 8.95 };
export const LINKS = 6;
export const COLLAR = 8;
/** The outline of the stack: how wide it is at each height. */
const OUTLINE: [r: number, y: number][] = [[1.55, 5.5], [1.62, 6.9], [2.3, 8.3], [2.36, 8.95], [1.5, 12.2], [1.5, 13]];
export const girth = (y: number) => {
  for (let i = 1; i < OUTLINE.length; i++) {
    const [r0, y0] = OUTLINE[i - 1],
      [r1, y1] = OUTLINE[i];
    if (y <= y1) return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
  }
  return 1.5;
};
/** The slices it is built from: where each starts and ends. */
export const SLICES: [from: number, to: number][] = [
  [5.5, 6.9], [6.9, 7.6], [7.6, 8.95],
  ...Array.from({ length: FURNACE.rows }, (_, i): [number, number] => [FURNACE.waist + i * FURNACE.row, FURNACE.waist + (i + 1) * FURNACE.row]),
];
const JACKET_GIFTS: Record<number, Power> = { 1: 'three', 11: 'magnet', 21: 'three', 31: 'blast' },
  SAG = [0, 0.3, 0.8, 0.8],
  POUR = 2.4, // seconds
  WARN = 1;

export class Furnace implements Boss {
  stage = 0;
  /** Hits that each chain and the collar still take. */
  hold = [LINKS, LINKS, COLLAR];
  /** For each spout: 0 to 1 while it warns, and how far a pour has come, or -1. */
  warn = [0, 0];
  pour = [-1, -1];
  slams: { x: number; y: number }[] = [];
  poured: { x: number; y: number }[] = [];
  lean = 0;
  sag = 0;
  private tilt = 0;
  private sink = 0;
  private wait = 4;
  private side = 1;
  private lost: number[] = [];
  private rest: { b: Block; x: number; y: number; a: number }[] = [];
  private arms: Block[][] = [[], []];
  private mauls: Block[] = [];
  private pulls: Block[] = [];

  constructor(private blocks: Block[]) {
    const { arm, reach, maul, rail, top, row } = FURNACE,
      put = (part: NonNullable<Block['part']>, kind: Kind, x: number, y: number, w: number, h: number, a = 0, moves = true) => {
        const b: Block = {
          id: blocks.length, kind, part, order: blocks.filter((p) => p.part === part).length, x, y, w, h, a,
          vx: 0, vy: 0, va: 0, hp: HITS[kind], state: 'up', set: true, burn: 0, crack: 0, fell: 0, still: 0, carries: 0, safe: 0,
        };
        blocks.push(b);
        if (moves) this.rest.push({ b, x, y, a });
        return b;
      };
    for (const [from, to] of SLICES) put('slice', 'ledge', 0, (from + to) / 2, girth((from + to) / 2) * 2, to - from);
    put('hood', 'ledge', 0, top + 0.17, 3.8, 0.34);
    put('collar', 'steel', 0, top + 0.72, 2.7, 0.76);
    for (const [i, s] of [-1, 1].entries()) {
      put('spout', 'ledge', s * 2.05, 6.22, 1.4, 0.5, -s * 0.42);
      // A jacket of loose fire brick around the upper part
      for (let r = 0; r < FURNACE.rows; r++) {
        const y = SLICES[3 + r][0] + row / 2;
        for (let j = 0; j < (r < 4 ? 3 : 2); j++) {
          const b = put('jacket', 'stone', s * (girth(y) + 0.3 + j * 0.6), y, 0.6, row);
          b.tint = (r + j) % 3 ? '#e8bd8e' : '#a8694f';
          b.gift = JACKET_GIFTS[b.order!];
        }
      }
      this.arms[i].push(put('arm', 'ledge', s * 3.3, arm, 2.2, 0.6, 0, false), put('knee', 'ledge', s * reach, arm, 1.05, 1.05, 0, false));
      this.mauls.push(put('maul', 'ledge', s * reach, maul, 1.64, 1.4, 0, false));
      this.pulls.push(put('pull', 'steel', s * reach, (maul + 0.7 + rail) / 2, 0.3, rail - maul - 0.7, 0, false));
    }
    this.step(0);
  }

  /** Is this chain, or the collar, open to attack? */
  open(i: number) {
    return this.hold[i] > 0 && (i < 2 ? this.stage < 2 : this.stage === 2 && this.arms.flat().every((b) => b.state !== 'up'));
  }
  /** Where a stream leaves its spout, and where it reaches the line of the bat. */
  stream(i: number): { x: number; y: number; to: number } {
    const s = i ? 1 : -1;
    return { x: s * 2.7, y: 5.95 - this.sag, to: s * (3 + Math.max(0, this.pour[i]) * 2.9) };
  }
  burns = () => [0, 1].filter((i) => this.pour[i] > 0.12).map((i) => ({ x: this.stream(i).to, half: 0.12 }));

  step(dt: number, see?: Seen) {
    if (this.stage === 3) return;
    // A hammer on its way down
    for (const i of [0, 1]) {
      const m = this.mauls[i],
        [a, k] = this.arms[i];
      if (m.state === 'up' || a.state !== 'up' || m.y > FURNACE.arm + 1.1) continue;
      this.slams.push({ x: k.x, y: k.y });
      this.lost.push(i);
      for (const b of [a, k]) Object.assign(b, { state: 'fall', vx: (i ? 1 : -1) * 1.2, vy: -3, va: (i ? -1 : 1) * 1.6, fell: 0, still: 0 });
      this.tilt += (i ? -1 : 1) * 0.5;
      this.sink += 1.5;
    }
    const n = this.lost.length,
      to = n === 1 ? (this.lost[0] ? -0.055 : 0.055) : 0;
    this.tilt += ((to - this.lean) * 40 - this.tilt * 3) * dt;
    this.lean += this.tilt * dt;
    this.sink += ((SAG[n] - this.sag) * 60 - this.sink * 6) * dt;
    this.sag += this.sink * dt;
    const c = Math.cos(this.lean),
      s = Math.sin(this.lean),
      py = 9;
    for (const { b, x, y, a } of this.rest) {
      if (b.state === 'fall') continue;
      b.x = x * c - (y - py) * s;
      b.y = py - this.sag + x * s + (y - py) * c;
      b.a = a + this.lean;
    }

    // Pouring. With one arm gone it hurries, and without arms both spouts run.
    if (see?.phase !== 'play') return;
    this.wait -= dt;
    const sides = this.stage === 2 ? [0, 1] : [this.side];
    for (const i of [0, 1]) this.warn[i] = sides.includes(i) && this.wait < WARN && this.pour[i] < 0 ? 1 - Math.max(0, this.wait) / WARN : 0;
    if (this.wait <= 0) {
      for (const i of sides) {
        this.pour[i] = 0;
        const { x, y } = this.stream(i);
        this.poured.push({ x, y });
      }
      this.side = 1 - this.side;
      this.wait = POUR + [5, 4, 4][this.stage];
    }
    for (const i of [0, 1]) if (this.pour[i] >= 0) this.pour[i] = this.pour[i] + dt / POUR >= 1 ? -1 : this.pour[i] + dt / POUR;
  }

  hurt(b: Block) {
    const i = b.part === 'collar' ? 2 : b.order!;
    if (!this.open(i)) return null;
    if (--this.hold[i] > 0) return this.hold[i];
    this.stage++;
    if (this.stage === 3) {
      this.pour = [-1, -1];
      this.warn = [0, 0];
      return this.blocks.filter((q) => q.state === 'up');
    }
    return [b, this.mauls[i]];
  }
}
