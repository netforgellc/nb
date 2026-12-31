// Endless deliveries: a yard with no tower and no end. Whatever comes through the gate is there to be broken.
import { BOARDS, STUFF, TABLE_H, TOUGH, YARD, type Kind } from './room';
import { BIG_HITS, BULL_R, GAP, Sim, SMALL_HITS, turnTo, type Input, type Piece, type Showpiece } from './sim';

/** The next delivery comes when this much of the last one is left. */
const LEFT = 1 / 3;
/** The bell brings nothing while this many pieces still stand. */
const FULL = 480;
/** Loads roll in this fast, in metres a second, and one after the other. */
const PACE = 7.5;
const EVERY = 0.13;
/** How long he has to keep walking into the gate before he is out, in seconds. */
export const LEAVE = 0.9;
export const PIANO_HITS = 5;
export const ROLLER_HITS = 4;
/** Crates that come on balloons hang this high, out of reach of everything but a toss, and what is in them costs this many times more. */
export const ALOFT = 2.4;
export const RARE = 10;
/** The arm of the chandelier, how long one hit keeps it swinging, and the most that is ever left. */
export const ARM = 2.3;
const SWING = 2.4;
/** Giant plates: height, how far apart, how many. */
export const PLATE_H = 1.25;
const APART = 0.66;
const PLATES = 30;
const PRICE = { piano: 4000, chandelier: 3500, roller: 3000, plate: 150, broom: 90 };
const TITLES: Record<Showpiece, string> = { piano: 'a grand piano, full of teacups', chandelier: 'a chandelier on a trolley', roller: 'an elephant on wheels', dominoes: 'giant plates, all in a row' };
/** Cheap and sturdy first, priceless later. */
const STOCK: { mix: [Kind, number][]; middle: Kind[]; grand: Kind[] }[] = [
  { mix: [['cup', 0.28], ['plate', 0.52], ['bowl', 0.72], ['jug', 0.86], ['teapot', 1]], middle: ['cakestand', 'tureen'], grand: ['floorvase', 'poodle'] },
  { mix: [['teaset', 0.25], ['plate', 0.42], ['gnome', 0.56], ['teapot', 0.72], ['caddy', 0.86], ['piggy', 1]], middle: ['bust', 'cake', 'urn'], grand: ['flamingo', 'throne', 'poodle'] },
  { mix: [['vase', 0.25], ['swan', 0.45], ['caddy', 0.6], ['teapot', 0.8], ['teaset', 1]], middle: ['samovar', 'clock', 'lion', 'cake'], grand: ['bath', 'flamingo', 'elephant'] },
  { mix: [['swan', 0.4], ['vase', 0.75], ['caddy', 1]], middle: ['egg', 'lion', 'clock', 'likeness'], grand: ['elephant', 'bath', 'flamingo'] },
];
/** What everything in the nth delivery costs, times its usual price. */
export const worthOf = (n: number) => 1 + (n - 1) * 0.5;

/** The sweeper that goes ahead of a delivery: its speed, how fast it turns, how far to each side it clears (the broom is 1.6 to
 * a side and flicks things a little further), and its own size. */
const DRIVE = 8.2;
const WHEEL = 5;
export const BROOM = 2.3;
const CART = 0.55;
export interface Sweeper { x: number; z: number; a: number; way: { x: number; z: number }[]; /** How far it has come. */ run: number; next: number }
export interface Show {
  type: Exclude<Showpiece, 'dominoes'>; x: number; z: number; a: number; r: number; h: number;
  hits: number; rest: number; worth: number;
  /** Pushed away, or rolling. */
  vx: number; vz: number;
  /** The chandelier: seconds of swinging left, which way, and where its arm points. */
  swing: number; way: number; arm: number;
  /** How hard it was just hit. Fades, and is only for the drawing. */
  jolt: number;
}
export interface Plate { x: number; z: number; /** Along the row. */ a: number; lean: number; v: number; way: number; tint: number; worth: number; row: number; state: 'roll' | 'stand' | 'fall' | 'gone'; spun: number }
/** Something on its way from the gate to its place. `at` says where it is, `alive` whether nobody has hit it yet. */
interface Load { x: number; z: number; wait: number; make: () => { at: { x: number; z: number }; move: (dx: number, dz: number) => void; alive: () => boolean; there?: () => void } | null; run?: ReturnType<Load['make']> }
interface Spot { x: number; z: number; r: number }
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export class Yard extends Sim {
  /** How many deliveries have come, and what is in the last one. */
  deliveries = 0;
  title = '';
  shows: Show[] = [];
  plates: Plate[] = [];
  /** 0 to 1: how far the doors are open. Rises when something comes, or he wants to go. */
  gate = 0;
  leaving = 0;
  bell = { swing: 0, rest: 0 };
  sweeper: Sweeper | null = null;
  private loads: Load[] = [];
  /** Crates that hang on balloons. */
  private hung: Piece[] = [];
  private size = 1;
  private bag: Showpiece[] = [];
  private goods = STOCK[0]!;
  private worth = 1;
  private stacks = 0;
  private soon = 0.7;

  constructor(seed = 1) { super(seed, YARD); }

  // ---------- what comes ----------
  protected override fill(): void {
    for (const s of this.shelves) s.down = true;
    for (const t of this.tables) t.down = true;
  }
  protected override any(): Kind { const r = this.rnd(); return this.goods.mix.find(([, upTo]) => r < upTo)![0]; }
  private one<T>(l: T[]): T { return l[Math.floor(this.rnd() * l.length)]!; }

  /** Whole pieces that count, wherever they stand. */
  whole(): number { let n = 0; for (const p of this.pieces) if (p.state === 'still' && !TOUGH.has(p.kind)) n++; return n; }
  /** 0 to 1: how close the next delivery is. */
  progress(): number { return this.loads.length ? 0 : clamp((this.size - this.whole()) / (this.size * (1 - LEFT)), 0, 1); }

  private deliver(): void {
    const n = ++this.deliveries, tier = Math.min(STOCK.length - 1, Math.floor((n - 1) / 3));
    // What is broken is gone for good, or the list would grow for ever.
    this.pieces = this.pieces.filter((p) => p.state !== 'gone');
    this.plates = this.plates.filter((p) => p.state !== 'gone');
    this.goods = STOCK[tier]!;
    this.worth = worthOf(n);
    this.tidy();
    const taken: Spot[] = [], names: string[] = [];
    const show = n > 1 ? this.pick() : null, second = n > 6 ? this.pick(show) : null;
    for (const s of [show, second].sort((a) => (a === 'dominoes' ? -1 : 1))) if (s && this.bring(s, taken)) names.push(TITLES[s]);
    const more = Math.min(1, n / 8);
    // Racks come in rows, close enough to knock each other over.
    for (let k = 0; k < (n > 2 ? 2 : 1); k++) this.row(k ? 2 + Math.round(more) : 3 + Math.round(more), taken);
    for (let k = 0; k < 2 + Math.round(more); k++) this.table(true, taken);
    for (let k = 0; k < 4 + Math.round(more * 3); k++) this.table(false, taken);
    for (let k = 0; k < 1 + Math.round(more * 2); k++) this.stand(this.one(this.goods.grand), taken);
    if (n > 2) for (let k = 0; k < Math.ceil(more * 3); k++) this.crates(2 + Math.floor(this.rnd() * 2), taken);
    if (n > 1) for (let k = 0; k < 2 + Math.round(more * 2) && this.aloft() + k < 6; k++) this.balloon();
    const tough = this.pieces.filter((p) => TOUGH.has(p.kind)).length;
    for (let k = tough; k < 8; k++) this.stand(this.one<Kind>(['stool', 'stool', 'barrel']), taken);
    if (n > 1 && !this.sweeper) this.sendBroom();
    this.loads.forEach((l, i) => (l.wait = 0.45 + i * EVERY));
    this.title = names.length ? names.join(' and ') : 'a few nice things';
    // A running combo waits for it.
    if (this.combo) this.gap = Math.max(this.gap, GAP * 1.75);
    this.size = -1;
    this.events.push({ type: 'delivery', x: this.room.yard!.gate.x, z: -this.room.d, power: n });
  }

  /** Down one side of the middle, back up the other and out again, where the least is in the way. */
  private sendBroom(): void {
    const { d } = this.room, gate = this.room.yard!.gate.x, solid = [...this.tables.filter((t) => !t.down), ...this.shelves.filter((s) => !s.down).flatMap((s) => [-0.8, 0, 0.8].map((e) => ({ x: s.x, z: s.z + e, r: 0.4 }))), ...this.shows, ...this.loads.map((l) => ({ x: l.x, z: l.z, r: 0.5 }))];
    const lane = (side: number) => {
      let best = side * 2.4, least = 1e9;
      for (let x = 1.6; x <= 3.7; x += 0.3) { const n = solid.filter((o) => Math.abs(o.x - gate - side * x) < o.r + CART).length + Math.abs(x - 2.4) * 0.4; if (n < least) { least = n; best = side * x; } }
      return gate + best;
    };
    const first = this.bull.x > gate ? -1 : 1, [x0, x1] = [lane(first), lane(-first)];
    this.sweeper = { x: gate, z: -d - 1.9, a: Math.PI / 2, run: 0, next: 0, way: [{ x: gate, z: 0.8 - d }, { x: x0, z: 3.4 - d }, { x: x0, z: d - 3 }, { x: (x0 + x1) / 2, z: d - 1.9 }, { x: x1, z: d - 3.4 }, { x: x1, z: 3.6 - d }, { x: gate, z: 1 - d }, { x: gate, z: -d - 2.4 }] };
  }
  private driveBroom(): void {
    const s = this.sweeper;
    if (!s) return;
    const to = s.way[0]!, by = DRIVE * this.dt;
    s.a = turnTo(s.a, Math.atan2(to.z - s.z, to.x - s.x), WHEEL * this.dt);
    s.x += Math.cos(s.a) * by;
    s.z += Math.sin(s.a) * by;
    s.run += by;
    if (Math.hypot(to.x - s.x, to.z - s.z) < 0.9) s.way.shift();
    if ((s.next -= this.dt) <= 0) { s.next = 0.14; this.events.push({ type: 'sweep', x: s.x, z: s.z, power: 1 }); }
    if (!s.way.length || s.run > 60) this.sweeper = null;
  }
  /** It was only trying to help. */
  private wreckBroom(vx: number, vz: number): void {
    const s = this.sweeper;
    if (!s) return;
    this.sweeper = null;
    this.count('broom', PRICE.broom * this.worth);
    this.events.push({ type: 'wood', x: s.x, y: 0.4, z: s.z, w: 1.6, d: 1.6, vx: vx * 0.5, vz: vz * 0.5 }, { type: 'swept', x: s.x, z: s.z, power: 1 });
  }

  /** All four in a random order, then again. Not one that still stands. */
  private pick(but?: Showpiece | null): Showpiece | null {
    if (!this.bag.length) { this.bag = ['piano', 'chandelier', 'roller', 'dominoes']; for (let i = 3; i > 0; i--) { const j = Math.floor(this.rnd() * (i + 1)); [this.bag[i], this.bag[j]] = [this.bag[j]!, this.bag[i]!]; } }
    const i = this.bag.findIndex((s) => s !== but && (s === 'dominoes' ? this.plates.length < 8 : !this.shows.some((q) => q.type === s)));
    return i < 0 ? null : this.bag.splice(i, 1)[0]!;
  }

  /** Empty tables and racks are cleared away when their places are needed. */
  private tidy(): void {
    const used = new Set(this.pieces.filter((p) => p.state === 'still').map((p) => p.on));
    this.shelves.forEach((s, i) => {
      if (s.down || used.has(i) || Math.abs(s.lean) > 0.05) return;
      s.down = true;
      this.events.push({ type: 'wood', x: s.x, y: 0.9, z: s.z, w: 1.2, d: 2, vx: 0, vz: 0 });
    });
    for (const big of [true, false]) {
      const mine = this.tables.map((t, i) => ({ t, i })).filter(({ t }) => t.r > 0.5 === big), need = big ? 3 : 6;
      let free = mine.filter(({ t }) => t.down).length;
      for (const { t, i } of mine) {
        if (free >= need) break;
        if (t.down || t.air || used.has(`t${i}`)) continue;
        t.down = true;
        free++;
        this.events.push({ type: 'wood', x: t.x, y: 0.5, z: t.z, w: t.r * 1.6, d: t.r * 1.6, vx: 0, vz: 0 });
      }
    }
  }

  /** A free place for something r wide, not on top of him and not in the way of the gate. */
  private spot(r: number, taken: Spot[], tries = 70): Spot | null {
    const b = this.bull, { gate, bell } = this.room.yard!, full: Spot[] = [...taken, { ...bell, r: 0.9 }, { x: b.x, z: b.z, r: 1.5 }];
    for (const s of this.shelves) if (!s.down) for (const e of [-0.8, 0, 0.8]) full.push({ x: s.x, z: s.z + e, r: 0.5 });
    for (const t of this.tables) if (!t.down) full.push(t);
    for (const s of this.shows) full.push(s);
    for (const p of this.plates) if (p.state !== 'gone') full.push({ x: p.x, z: p.z, r: 0.45 });
    for (const p of this.pieces) if (p.state === 'still' && p.on !== null && p.kind === 'crate' && p.y < 0.1) full.push({ x: p.x, z: p.z, r: 0.45 });
    else if (p.state === 'still' && p.on === null && p.y < 0.1) full.push({ x: p.x, z: p.z, r: STUFF[p.kind].r });
    let best: Spot | null = null, most = 0.22;
    for (let k = 0; k < tries; k++) {
      const x = (this.rnd() * 2 - 1) * (this.room.w - r - 1), z = (this.rnd() * 2 - 1) * (this.room.d - r - 1);
      if (Math.abs(x - gate.x) < gate.hw + r && z < 2.6 - this.room.d + r) continue;
      let room = 0.75;
      for (const f of full) room = Math.min(room, Math.hypot(f.x - x, f.z - z) - f.r - r);
      if (room > most) { most = room; best = { x, z, r }; if (room >= 0.75) break; }
    }
    if (best) taken.push(best);
    return best;
  }
  private send(x: number, z: number, make: Load['make']): void { this.loads.push({ x, z, wait: 0, make }); }
  /** Where loads appear: just outside the gate. */
  private get door(): { x: number; z: number } { return { x: this.room.yard!.gate.x + (this.rnd() - 0.5) * 1.2, z: -this.room.d - 1.7 }; }

  /** Moves a standing piece without knocking it over. */
  private carry(p: Piece, dx: number, dz: number): void {
    const l = this.grid.get(this.cell(p.home.x, p.home.z)), i = l ? l.indexOf(p) : -1;
    if (i >= 0) l!.splice(i, 1);
    p.x += dx; p.z += dz; p.home.x += dx; p.home.z += dz;
    this.enter(p);
  }
  private place(kind: Kind, x: number, y: number, z: number, on: Piece['on'], size = 1): Piece {
    this.put(kind, x, y, z, on, undefined, size);
    const p = this.pieces.at(-1)!;
    p.worth = this.worth;
    if (!TOUGH.has(kind)) this.stock++;
    return p;
  }

  private row(n: number, taken: Spot[]): void {
    const at = this.spot(0.75 * n + 0.35, taken) ?? this.spot(1.2, taken);
    if (!at) return;
    const many = at.r < 1.3 ? 1 : n;
    for (let k = 0; k < many; k++) this.send(at.x + (k - (many - 1) / 2) * 1.5, at.z, () => {
      const i = this.shelves.findIndex((s) => s.down && !this.pieces.some((p) => p.on === this.shelves.indexOf(s) && p.state === 'still')), s = this.shelves[i];
      if (!s) return null;
      const d = this.door, mine: Piece[] = [];
      Object.assign(s, { x: d.x, z: d.z, lean: 0, v: 0, down: false, rubbed: 0 });
      for (const y of BOARDS) for (let q = 0; q < 8; q++) { const kind = this.any(); mine.push(this.place(kind === 'vase' && y === BOARDS.at(-1) ? 'teapot' : kind, s.x + (q % 2 ? 0.09 : -0.09), y, s.z + ((q + 0.5) / 8 - 0.5) * 2.3, i, 0.9 + this.rnd() * 0.18)); }
      return { at: s, alive: () => !s.down && Math.abs(s.lean) < 0.05, move: (dx, dz) => { s.x += dx; s.z += dz; for (const p of mine) if (p.state === 'still') this.carry(p, dx, dz); } };
    });
  }

  private table(big: boolean, taken: Spot[]): void {
    const r = big ? 0.9 : 0.36, at = this.spot(r, taken);
    if (!at) return;
    this.send(at.x, at.z, () => {
      const i = this.tables.findIndex((t) => t.down && t.r === r), t = this.tables[i];
      if (!t) return null;
      const d = this.door, mine: Piece[] = [], [outer, all] = big ? [11, 16] : [5, 6];
      Object.assign(t, { ...d, y: 0, vx: 0, vy: 0, vz: 0, turn: 0, spin: 0, hits: big ? BIG_HITS : SMALL_HITS, air: false, down: false, rest: 0, hit: 0, flung: false, thrown: false, struck: 0, back: false, jug: 0 });
      for (let k = 0; k < all; k++) {
        const a = (k / (k < outer ? outer : Math.max(1, all - outer - 1))) * 6.283, off = k < outer ? r - (big ? 0.16 : 0.08) : k < all - 1 ? r * 0.5 : 0;
        mine.push(this.place(k === all - 1 ? this.one(this.goods.middle) : this.any(), t.x + Math.cos(a) * off, TABLE_H, t.z + Math.sin(a) * off, `t${i}`));
      }
      return { at: t, alive: () => !t.down && !t.air, move: (dx, dz) => { t.x += dx; t.z += dz; for (const p of mine) if (p.state === 'still') this.carry(p, dx, dz); } };
    });
  }

  private stand(kind: Kind, taken: Spot[]): void {
    const at = this.spot(STUFF[kind].r, taken);
    if (at) this.send(at.x, at.z, () => { const d = this.door, p = this.place(kind, d.x, 0, d.z, null); return { at: p, alive: () => p.state === 'still', move: (dx, dz) => this.carry(p, dx, dz) }; });
  }
  private aloft(): number { return this.pieces.filter((p) => p.state === 'still' && p.on === null && p.y > 2).length; }
  private balloon(): void {
    const x = (this.rnd() * 2 - 1) * (this.room.w - 1.5), z = -2.6 + this.rnd() * 6.4;
    this.send(x, z, () => { const d = this.door, p = this.place('crate', d.x, ALOFT, d.z, null, 0.9); p.worth = this.worth * RARE; this.hung.push(p); return { at: p, alive: () => p.state === 'still', move: (dx, dz) => this.carry(p, dx, dz) }; });
  }
  private crates(n: number, taken: Spot[]): void {
    const at = this.spot(0.5, taken);
    if (at) this.send(at.x, at.z, () => {
      const d = this.door, on = `s${this.stacks++}` as const, mine = Array.from({ length: n }, (_, k) => this.place('crate', d.x, k * STUFF.crate.h, d.z, on));
      return { at: mine[0]!, alive: () => mine.every((p) => p.state === 'still'), move: (dx, dz) => mine.forEach((p) => this.carry(p, dx, dz)) };
    });
  }

  private bring(type: Showpiece, taken: Spot[]): boolean {
    if (type === 'dominoes') return this.lineUp(taken);
    const [r, h] = { piano: [1, 1.3], chandelier: [0.5, 2.7], roller: [0.8, 1.9] }[type] as [number, number], at = this.spot(type === 'chandelier' ? 1 : r, taken, 160);
    if (!at) return false;
    const worth = this.worth;
    this.send(at.x, at.z, () => {
      const d = this.door, s: Show = { type, ...d, a: type === 'roller' ? Math.atan2(at.z - d.z, at.x - d.x) : this.rnd() * 1.2 - 0.6, r, h, hits: type === 'piano' ? PIANO_HITS : type === 'roller' ? ROLLER_HITS : 1, rest: 0, worth, vx: 0, vz: 0, swing: 0, way: 1, arm: this.rnd() * 6.283, jolt: 0 };
      this.shows.push(s);
      return { at: s, alive: () => s.jolt === 0 && this.shows.includes(s), move: (dx, dz) => { s.x += dx; s.z += dz; } };
    });
    return true;
  }

  /** A long bow of plates across the yard, each on its edge. They roll in one by one. */
  private lineUp(taken: Spot[]): boolean {
    const row = this.deliveries, worth = this.worth, busy = [...this.shelves.filter((s) => !s.down).map((s) => ({ x: s.x, z: s.z, r: 1.1 })), ...this.tables.filter((t) => !t.down), ...this.shows, { x: this.bull.x, z: this.bull.z, r: 0.8 }];
    let ok: { x: number; z: number; a: number }[] = [];
    // What still stands leaves gaps, and the falling would stop there. The longest unbroken row of several tries is used.
    for (let k = 0; k < 8 && ok.length < PLATES; k++) {
      const wide = 7 + this.rnd() * 2.2, deep = 3 + this.rnd() * 1.5, from = this.rnd() * 6.283, side = this.rnd() < 0.5 ? 1 : -1;
      let run: typeof ok = [];
      for (let a = from; a < from + 6 && run.length < PLATES; ) {
        const x = Math.cos(a) * wide * side, z = Math.sin(a) * deep + 1.3, tx = -Math.sin(a) * wide * side, tz = Math.cos(a) * deep;
        if (busy.some((b) => Math.hypot(b.x - x, b.z - z) < b.r + 0.35)) run = []; else run.push({ x, z, a: Math.atan2(tz, tx) });
        if (run.length > ok.length) ok = [...run];
        a += APART / Math.hypot(tx, tz);
      }
    }
    if (ok.length < 12) return false;
    for (const p of ok) {
      taken.push({ x: p.x, z: p.z, r: 0.45 });
      this.send(p.x, p.z, () => {
        const q: Plate = { ...this.door, a: p.a, lean: 0, v: 0, way: 1, tint: Math.floor(this.rnd() * 9), worth, row, state: 'roll', spun: 0 };
        this.plates.push(q);
        return { at: q, alive: () => q.state === 'roll', move: (dx, dz) => { q.x += dx; q.z += dz; q.spun += Math.hypot(dx, dz) / (PLATE_H / 2); }, there: () => { q.state = 'stand'; } };
      });
    }
    return true;
  }

  // ---------- each step ----------
  protected override more(input: Input): void {
    const { yard, d } = this.room, b = this.bull, dt = this.dt;
    this.bell.rest -= dt;
    this.bell.swing *= Math.exp(-1.6 * dt);
    if (this.soon > 0 && (this.soon -= dt) <= 0) this.deliver();
    this.arrive();
    this.driveBroom();
    if (!this.loads.length && this.size < 0) this.size = Math.max(1, this.whole());
    if (!this.loads.length && this.deliveries && this.size > 0 && this.size < 1e9 && this.whole() <= this.size * LEFT) this.deliver();
    this.hung = this.hung.filter((p) => { if (p.state !== 'still') this.events.push({ type: 'pop', x: p.x, z: p.z, power: p.tint }); return p.state === 'still'; });
    this.moveShows();
    this.movePlates();
    // Walking into the gate, not charging at it, takes him home.
    const out = b.mode === 'walk' && !input.charge && Math.abs(b.x - yard!.gate.x) < yard!.gate.hw && b.z < BULL_R - d + 0.12 && input.z < -0.35 && !this.loads.length && !this.sweeper;
    this.leaving = out ? this.leaving + dt : Math.max(0, this.leaving - dt * 2);
    const open = this.loads.length || this.sweeper || this.leaving > 0.05 ? 1 : 0;
    this.gate += clamp(open - this.gate, -1.6 * dt, 4 * dt);
    if (this.leaving >= LEAVE) this.walkOut();
  }
  /** Enough for today: the bill, please. */
  walkOut(): void { if (this.over) return; this.over = true; this.events.push({ type: 'done', x: 0, z: 0, power: 1 }); }

  /** What is rolling in right now, and which way. The wreckage makes way for it. */
  rolling(): { x: number; z: number; vx: number; vz: number }[] {
    return this.loads.flatMap((l) => { if (!l.run) return []; const { x, z } = l.run.at, d = Math.hypot(l.x - x, l.z - z) || 1; return [{ x, z, vx: ((l.x - x) / d) * PACE, vz: ((l.z - z) / d) * PACE }]; });
  }
  /** For the speed test: two deliveries at once, and all of it comes down. */
  override collapse(): void {
    if (!this.deliveries) this.deliver();
    this.deliveries = 7;
    this.deliver();
    for (const l of this.loads) l.wait = 0;
    for (let k = 0; k < 240 && this.loads.length; k++) this.arrive();
    this.soon = 0;
    this.size = 1e9;
    this.sweeper = null;
    super.collapse();
    for (const s of [...this.shows]) this.hit(s, 9, 2);
    for (const p of this.plates.filter((_, i) => i % 6 === 0)) this.tip(p, 1, 0);
    for (const p of this.pieces.filter((q) => q.y > 2 && q.state === 'still')) this.smash(p, 1, 1, 1);
  }

  private arrive(): void {
    this.loads = this.loads.filter((l) => {
      if ((l.wait -= this.dt) > 0) return true;
      l.run ??= l.make();
      if (!l.run || !l.run.alive()) return false;
      const { at } = l.run, dx = l.x - at.x, dz = l.z - at.z, d = Math.hypot(dx, dz), by = Math.min(d, Math.max(1.2, Math.min(PACE, d * 4)) * this.dt);
      if (d > 0.01) l.run.move((dx / d) * by, (dz / d) * by);
      if (d - by > 0.01) return true;
      l.run.there?.();
      return false;
    });
  }

  private ring(): void {
    if (this.bell.rest > 0) return;
    this.bell = { swing: 1, rest: 0.7 };
    const { x, z } = this.room.yard!.bell;
    this.events.push({ type: 'bell', x, z, power: 1 });
    if (this.loads.length || this.soon > 0) return;
    if (this.whole() > FULL) this.events.push({ type: 'full', x, z, power: 1 });
    else this.deliver();
  }

  // ---------- the showpieces ----------
  /** Everything that can be hit here, met by something r wide at (x, z). */
  private hitAll(x: number, y: number, z: number, r: number, vx: number, vz: number, by?: Show): boolean {
    let any = false;
    const c = this.sweeper;
    if (c && y < 1.1 && Math.hypot(c.x - x, c.z - z) < CART + r) { this.wreckBroom(vx, vz); any = true; }
    for (const s of [...this.shows]) if (s !== by && y < s.h && Math.hypot(s.x - x, s.z - z) < s.r + r) { this.hit(s, vx, vz); any = true; }
    for (const p of this.plates) if (p.state === 'stand' && y < PLATE_H && Math.hypot(p.x - x, p.z - z) < 0.3 + r) { this.tip(p, vx, vz); any = true; }
    return any;
  }
  protected override strikes(o: { x: number; y: number; z: number; vx: number; vz: number }, r: number): boolean {
    if (Math.hypot(o.vx, o.vz) < 1.5) return false;
    const { bell } = this.room.yard!;
    if (o.y < 2.4 && Math.hypot(o.x - bell.x, o.z - bell.z) < 0.4 + r) { this.ring(); return true; }
    return this.hitAll(o.x, o.y, o.z, r, o.vx, o.vz);
  }
  protected override swat(reached: (x: number, z: number, wide: number) => boolean, ux: number, uz: number, kick: boolean): void {
    const { bell } = this.room.yard!, v = kick ? 9 : 6;
    if (reached(bell.x, bell.z, 0.2)) this.ring();
    for (const s of [...this.shows]) if (reached(s.x, s.z, s.r * 0.7)) this.hit(s, ux * v, uz * v);
    if (this.sweeper && reached(this.sweeper.x, this.sweeper.z, 0.4)) this.wreckBroom(ux * v, uz * v);
    const p = this.plates.filter((q) => q.state === 'stand' && reached(q.x, q.z, 0)).sort((a, c) => Math.hypot(a.x - this.bull.x, a.z - this.bull.z) - Math.hypot(c.x - this.bull.x, c.z - this.bull.z))[0];
    if (p) this.tip(p, ux * v, uz * v);
  }
  protected override meet(fast: boolean, v: number): void {
    const b = this.bull, { bell } = this.room.yard!, hard = fast && v > 4;
    const out = (x: number, z: number, r: number) => { const dx = b.x - x, dz = b.z - z, d = Math.hypot(dx, dz) || 1; return d < BULL_R + r ? { x: dx / d, z: dz / d, by: BULL_R + r - d } : null; };
    const n = out(bell.x, bell.z, 0.18);
    if (n) { if (hard) this.ring(); this.moveOut(n); }
    const c = this.sweeper, o = c && out(c.x, c.z, CART);
    if (o) { if (hard) this.wreckBroom(b.vx, b.vz); else this.moveOut(o); }
    for (const s of [...this.shows]) {
      const m = out(s.x, s.z, s.r);
      if (!m) continue;
      if (hard) { this.hit(s, b.vx, b.vz); b.mode = 'skid'; b.vx *= 0.55; b.vz *= 0.55; }
      this.moveOut(m);
    }
    for (const p of this.plates) {
      if (p.state !== 'stand') continue;
      const m = out(p.x, p.z, 0.2);
      if (!m) continue;
      if (hard) this.tip(p, b.vx, b.vz); else this.moveOut(m);
    }
  }

  private hit(s: Show, vx: number, vz: number): void {
    if (s.rest > 0) return;
    const v = Math.hypot(vx, vz) || 1, ux = vx / v, uz = vz / v;
    s.rest = 0.4;
    s.jolt = 1;
    s.hits--;
    if (this.combo) this.gap = GAP;
    if (s.type === 'chandelier') {
      // The first hit sets it going. Each one after that gives it another push, until it drops.
      s.swing = Math.min(SWING * 1.5, s.swing + SWING);
      s.way = Math.sign(ux * (s.z - this.bull.z) - uz * (s.x - this.bull.x)) || s.way;
      s.vx = ux * 1.6; s.vz = uz * 1.6;
      this.events.push({ type: 'swing', x: s.x, z: s.z, power: 1 });
      return;
    }
    if (s.type === 'roller') {
      const go = clamp(v * 1.05, 6, 11.5);
      s.vx = ux * go; s.vz = uz * go;
      this.events.push({ type: 'roll', x: s.x, z: s.z, power: go });
    } else {
      s.vx = ux * 3.4; s.vz = uz * 3.4;
      this.events.push({ type: 'notes', x: s.x, z: s.z, power: PIANO_HITS - s.hits });
    }
    if (s.hits <= 0) return this.shatter(s);
    if (s.type === 'piano') this.pour(s, 8, 2.5);
  }

  /** Out of the lid they fly. */
  private pour(s: Show, n: number, wild: number): void {
    for (let k = 0; k < n; k++) {
      const a = this.rnd() * 6.283, p = this.place('teaset', clamp(s.x + Math.cos(a) * 0.5, 0.3 - this.room.w, this.room.w - 0.3), 1.2, clamp(s.z + Math.sin(a) * 0.5, 0.3 - this.room.d, this.room.d - 0.3), null);
      p.extra = true;
      p.worth = s.worth;
      this.loosen(p, Math.cos(a) * (1 + this.rnd() * wild) + s.vx * 0.3, 3.5 + this.rnd() * 3, Math.sin(a) * (1 + this.rnd() * wild) + s.vz * 0.3);
    }
  }

  private shatter(s: Show): void {
    this.shows = this.shows.filter((q) => q !== s);
    const paid = this.count(s.type, PRICE[s.type] * s.worth);
    if (s.type === 'piano') this.pour(s, 22, 5);
    for (const p of this.near(s.x, s.z, 2)) if (!TOUGH.has(p.kind) && p.state === 'still') this.smash(p, (p.x - s.x) * 3, 3, (p.z - s.z) * 3);
    this.events.push({ type: 'crash', x: s.x, z: s.z, power: { piano: 1, chandelier: 2, roller: 3 }[s.type], paid });
    if (s.type === 'piano') this.events.push({ type: 'wood', x: s.x, y: 0.8, z: s.z, w: 2, d: 2, vx: s.vx, vz: s.vz, quiet: true });
  }

  private moveShows(): void {
    const dt = this.dt;
    for (const s of [...this.shows]) {
      s.rest -= dt;
      if (s.jolt > 0.02) s.jolt *= Math.exp(-5 * dt); else if (s.jolt) s.jolt = 0.01;
      const v = Math.hypot(s.vx, s.vz);
      if (v > 0.05) {
        const slow = Math.max(0, v - (s.type === 'roller' ? 5 : 7) * dt) / v;
        s.vx *= slow; s.vz *= slow;
        s.x += s.vx * dt; s.z += s.vz * dt;
        for (const [k, w] of [['x', this.room.w], ['z', this.room.d]] as const) if (Math.abs(s[k]) > w - s.r) {
          s[k] = Math.sign(s[k]) * (w - s.r);
          const was = k === 'x' ? s.vx : s.vz;
          if (Math.abs(was) > 3) this.events.push({ type: 'ram', x: s.x, z: s.z, power: Math.abs(was) });
          if (k === 'x') s.vx *= -0.75; else s.vz *= -0.75;
        }
        if (s.type === 'roller') s.a = turnTo(s.a, Math.atan2(s.vz, s.vx), 9 * dt);
        if (v > 1.2) this.plough(s.x, 0, s.z, s.r, s.vx, s.vz, 1.9, s);
      }
      if (s.type !== 'chandelier' || s.swing <= 0) continue;
      s.swing -= dt;
      const fast = 3 + 4.5 * Math.min(1, s.swing / 1.2);
      s.arm += s.way * fast * dt;
      const [cx, cz] = [Math.cos(s.arm), Math.sin(s.arm)];
      // The heavy end does the damage, and the crystals trailing from the arm.
      for (const [far, r] of [[ARM, 0.62], [ARM * 0.55, 0.35]] as const) this.plough(s.x + cx * far, 0.5, s.z + cz * far, r, -cz * s.way * fast * 1.2, cx * s.way * fast * 1.2, 2.3, s);
      if (s.swing <= 0) this.shatter(s);
    }
  }

  /** Something big comes through: china breaks, furniture goes over, stools fly. */
  private plough(x: number, low: number, z: number, r: number, vx: number, vz: number, high: number, by: Show): void {
    for (const p of this.near(x, z, r + 0.3)) {
      if (p.y > high || p.y + STUFF[p.kind].h < low || Math.hypot(p.x - x, p.z - z) > r + STUFF[p.kind].r * 0.8) continue;
      if (!TOUGH.has(p.kind)) this.smash(p, vx * 0.6, 2, vz * 0.6);
      else { this.loosen(p, vx + this.rnd() - 0.5, 2.5 + this.rnd() * 2, vz + this.rnd() - 0.5, true); this.events.push({ type: 'knock', x: p.x, z: p.z, power: 0, kind: p.kind }); }
    }
    this.tables.forEach((t, i) => { if (!t.down && t.y < 1 && Math.hypot(t.x - x, t.z - z) < t.r + r) this.overturn(i, vx, vz); });
    for (const s of this.shelves) if (!s.down && Math.hypot(x - s.x, z - clamp(z, s.z - 1.2, s.z + 1.2)) < r + 0.25) this.shove(s, (Math.sign(Math.abs(vx) > 1 ? vx : s.x - x) || 1) * 2.4);
    this.hitAll(x, low, z, r, vx, vz, by);
  }

  // ---------- giant plates ----------
  private tip(p: Plate, vx: number, vz: number): void {
    if (p.state !== 'stand') return;
    p.state = 'fall';
    p.way = Math.sign(Math.cos(p.a) * vx + Math.sin(p.a) * vz) || 1;
    p.v = 1.3;
  }
  private movePlates(): void {
    this.plates.forEach((p) => {
      if (p.state !== 'fall') return;
      p.v += 8.5 * Math.sin(p.lean + 0.08) * this.dt;
      p.lean += p.v * this.dt;
      const ux = Math.cos(p.a) * p.way, uz = Math.sin(p.a) * p.way, far = PLATE_H * Math.sin(Math.min(1.5, p.lean));
      for (const q of this.plates) if (q.state === 'stand' && q.row === p.row) {
        const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
        if (d < far + 0.08 && dx * ux + dz * uz > d * 0.6) this.tip(q, dx, dz);
      }
      if (p.lean < 1.4) return;
      p.state = 'gone';
      const x = clamp(p.x + ux * 0.6, -this.room.w, this.room.w), z = clamp(p.z + uz * 0.6, -this.room.d, this.room.d);
      this.broken++;
      this.count('giantplate', PRICE.plate * p.worth);
      this.events.push({ type: 'break', kind: 'platter', tint: p.tint, x, y: 0.15, z, vx: ux * 2, vy: 1.5, vz: uz * 2, bits: 12, giant: true });
      for (const q of this.near(x, z, 0.75)) if (!TOUGH.has(q.kind) && q.y < 1) this.smash(q, ux * 3, 2, uz * 3);
    });
  }
}
