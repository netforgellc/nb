// The grocery store: shopping carts to ride, spills to slide on, fruit that rolls, soda that takes off, and shoppers in between.
import { Doll, pose, HAT, POINTS, type Place, type Posture } from './doll';
import { GROCERY, STUFF, TOUGH, type Kind } from './room';
import { BULL_R, GAP, Sim, turnTo, type Input, type Piece } from './sim';

/** What splashes, and the color of the puddle: a place in TINTS. */
export const WET: Partial<Record<Kind, number>> = { melon: 10, orange: 11, milk1: 12, jam: 13, soda: 14, eggs: 15 };
/** The color of each thing, for its shape and its shards. Boxes come in several. */
const COLOR: Partial<Record<Kind, number[]>> = { melon: [9], orange: [11], milk1: [12], jam: [13], soda: [14], eggs: [12], can: [5, 5, 3], cereal: [0, 4, 6, 8], dented: [5] };
/** Round things roll on. How much they weigh against what is in their way, and the speed at which they burst. */
const ROUND: Partial<Record<Kind, { heavy: number; burst: number }>> = { melon: { heavy: 1, burst: 8.5 }, orange: { heavy: 0.15, burst: 9 }, can: { heavy: 0.2, burst: 99 }, dented: { heavy: 0.2, burst: 99 } };
const G = 9.8;
export const CART_R = 0.55;
/** He jumps in at this speed at least, and hops out below the other one. */
const RIDE = 8.5;
const OUT = 2.6;
const TURNS = 2.3;
/** How many sodas fly at once, and for how long. */
const ROCKETS = 12;
const BURN = 1.1;
/** The geyser: seconds, how far it reaches, and how many things a second it throws up. */
export const SPOUT = 4.5;
const REACH = 5.5;
const THROWS = 16;
export const SODA = { x: -12.2, z: -6.7, r: 0.85, h: 1.9 };
/** Over the shelves along the wall, left to right. */
export const SIGNS: [words: string, kind: Kind][] = [['Cereal', 'cereal'], ['Preserves', 'jam'], ['Dairy', 'milk1'], ['Canned Goods', 'can'], ['Soda Pop', 'soda'], ['Fresh Eggs', 'eggs']];
const SPILLS = 130;
/** How many splashes fit on him. */
export const MESS = 10;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export interface Cart { x: number; z: number; /** Where it points, and its speed. */ a: number; vx: number; vz: number; rest: number; spin: number; hit: number }
export interface Spill { x: number; z: number; r: number; to: number; tint: number }
export interface Shopper { look: string; x: number; z: number; a: number; to: { x: number; z: number }; pace: number; steps: number; how: Posture; points: Float32Array; doll: Doll | null; /** Seconds sitting on the floor. */ sat: number; from: Float32Array | null; rest: number; upset: number }

export class Market extends Sim {
  carts: Cart[] = [];
  trip: { cart: Cart; time: number; hit: number } | null = null;
  /** Thrown out of the cart: on his way through the air. */
  flung = false;
  spills: Spill[] = [];
  shoppers: Shopper[] = [];
  geyser = { left: 0, next: 0 };
  /** What has splashed on him: one color for each place. Once all are taken, the oldest is splashed over. */
  mess: number[] = [];
  private splashed = { n: 0, at: -9 };
  /** How many carts he has wrecked things with, for the measuring. */
  rides = 0;
  private rockets = new Map<Piece, { left: number; a: number }>();
  private soaked = new WeakSet<Piece>();

  constructor(seed = 1) {
    super(seed, GROCERY);
    this.carts = GROCERY.carts!.map(([x, z, a]) => ({ x, z, a, vx: 0, vz: 0, rest: 0, spin: 0, hit: 0 }));
    for (const [k, look] of ['lady', 'gent', 'nana', 'lad', 'lady', 'gent'].entries()) {
      const at = this.somewhere();
      this.shoppers.push({ look, ...at, a: k, to: this.somewhere(), pace: 0.8 + this.rnd() * 0.5, steps: k * 2, how: 'walk', points: new Float32Array(POINTS * 3), doll: null, sat: 0, from: null, rest: 0, upset: 0 });
    }
    this.crowd(0);
  }

  protected override put(...a: Parameters<Sim['put']>): void {
    // Most of what stands on a shelf with a sign is what the sign says.
    const shelf = typeof a[4] === 'number' ? this.room.shelves[a[4]] : undefined;
    if (shelf && !shelf.free && !shelf.caged && this.rnd() < 0.8) a[0] = SIGNS[this.room.shelves.filter((s) => !s.free && !s.caged).indexOf(shelf)]?.[1] ?? a[0];
    super.put(...a);
    // Boxes show their front.
    if (shelf && a[0] === 'cereal') this.pieces.at(-1)!.face = (shelf.free ? 0 : Math.PI / 2) + (this.rnd() - 0.5) * 0.5;
    const p = this.pieces.at(-1)!, l = COLOR[p.kind];
    if (l) p.tint = l[Math.floor(this.rnd() * l.length)]!;
    // A pyramid doesn't lean over in one piece: it slides apart from the top.
    if (p.tower) p.slip = 0.62 - (p.y / this.room.tower.h) * 0.42 + this.rnd() * 0.1;
  }

  // ---------- what breaks, and how ----------
  protected override smash(p: Piece, vx = p.vx, vy = p.vy, vz = p.vz): void {
    if (p.state === 'gone' || TOUGH.has(p.kind)) return;
    if (p.kind === 'can') return this.dent(p, vx, vy, vz);
    // Shaken up, a soda takes off. Hit again, or spent, it bursts.
    if (p.kind === 'soda' && !this.rockets.has(p) && !this.soaked.has(p) && this.rockets.size < ROCKETS && this.rnd() < 0.6) {
      const a = Math.atan2(vz, vx) + (this.rnd() - 0.5) * 1.6;
      this.loosen(p, Math.cos(a) * 9, 2.5, Math.sin(a) * 9, true);
      p.y = Math.max(p.y, 0.3);
      this.rockets.set(p, { left: BURN * (0.6 + this.rnd() * 0.7), a });
      this.soaked.add(p);
      this.events.push({ type: 'fizz', x: p.x, z: p.z, power: 1 });
      return;
    }
    this.rockets.delete(p);
    const wet = WET[p.kind];
    if (wet !== undefined) {
      p.tint = wet;
      this.puddle(p.x, p.z, wet, p.kind === 'melon' || p.kind === 'milk1' ? 0.8 : 0.5);
      // Not each one, or he would be covered after a single shelf.
      if (this.time - this.splashed.at > 0.5 && Math.hypot(p.x - this.bull.x, p.z - this.bull.z) < 1.7) { this.mess[this.splashed.n++ % MESS] = wet; this.splashed.at = this.time; }
    }
    super.smash(p, vx, vy, vz);
  }
  /** A can is not broken, only worthless. It counts once, and is something to kick about from then on. */
  private dent(p: Piece, vx: number, vy: number, vz: number): void {
    const fresh = p.state === 'still';
    if (fresh) this.loosen(p, vx + (this.rnd() - 0.5) * 2, Math.max(1, vy), vz + (this.rnd() - 0.5) * 2, true);
    p.kind = 'dented';
    // Out of the pyramid they roll off all over the store.
    if (p.tower && this.tower.state !== 'stand') { const { tower } = this.room, a = Math.atan2(p.z - tower.z, p.x - tower.x) + (this.rnd() - 0.5) * 1.4, v = 3 + this.rnd() * 6; p.vx += Math.cos(a) * v; p.vz += Math.sin(a) * v; p.vy = Math.max(p.vy, 1.5 + this.rnd() * 1.5); }
    this.broken++;
    this.count('can', STUFF.can.price * (p.worth ?? 1));
    this.events.push({ type: 'dent', x: p.x, z: p.z, power: 1 });
    this.spoil(p);
  }
  private puddle(x: number, z: number, tint: number, r: number): void {
    const s = this.spills.find((q) => Math.hypot(q.x - x, q.z - z) < q.to * 0.7);
    // More of the same makes it wider.
    if (s) { s.to = Math.min(1.3, s.to + r * 0.18); return; }
    const p = { x: clamp(x, 0.3 - this.room.w, this.room.w - 0.3), z: clamp(z, 0.3 - this.room.d, this.room.d - 0.3), r: 0.1, to: r, tint };
    if (this.spills.length < SPILLS) this.spills.push(p);
  }
  slick(x: number, z: number): boolean { return this.spills.some((s) => (s.x - x) ** 2 + (s.z - z) ** 2 < s.r * s.r); }
  /** On a spill he gets going later and stops later, and is a bit quicker. He turns as always. */
  protected override hold(): number { return this.slick(this.bull.x, this.bull.z) ? 0.22 : 1; }
  protected override rub(x: number, z: number): number { return this.slick(x, z) ? 0.985 : 0.86; }

  // ---------- rolling and flying things ----------
  protected override fly(p: Piece): void {
    const rocket = this.rockets.get(p);
    if (rocket) return this.zoom(p, rocket);
    const round = ROUND[p.kind];
    if (!round) return super.fly(p);
    const { r } = STUFF[p.kind], dt = this.dt;
    p.vy -= G * dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    const v = Math.hypot(p.vx, p.vz), { w, d } = this.room;
    const out = (nx: number, nz: number, hard = 0.45) => { const into = p.vx * nx + p.vz * nz; if (into < 0) { p.vx -= nx * into * (1 + hard); p.vz -= nz * into * (1 + hard); } return -into; };
    let hit = 0;
    if (Math.abs(p.x) > w - r) { hit = out(-Math.sign(p.x), 0); p.x = Math.sign(p.x) * (w - r); }
    if (Math.abs(p.z) > d - r) { hit = Math.max(hit, out(0, -Math.sign(p.z))); p.z = Math.sign(p.z) * (d - r); }
    for (const c of this.boxes()) {
      if (p.y > c.h - 0.1) continue;
      const qx = clamp(p.x, c.x - c.hw, c.x + c.hw), qz = clamp(p.z, c.z - c.hd, c.z + c.hd), dx = p.x - qx, dz = p.z - qz, l = Math.hypot(dx, dz);
      if (l > r || l < 0.001) continue;
      hit = Math.max(hit, out(dx / l, dz / l)); p.x = qx + (dx / l) * r; p.z = qz + (dz / l) * r;
    }
    if (p.y < 1.6) this.shelves.forEach((s, i) => {
      if (s.down) return;
      const hw = s.free ? 0.25 : this.half(i), hd = s.free ? 1.2 : 0.25, qx = clamp(p.x, s.x - hw, s.x + hw), qz = clamp(p.z, s.z - hd, s.z + hd), dx = p.x - qx, dz = p.z - qz, l = Math.hypot(dx, dz);
      if (l > r || l < 0.001) return;
      const k = out(dx / l, dz / l);
      p.x = qx + (dx / l) * r; p.z = qz + (dz / l) * r;
      // A melon at full speed shakes a shelf, and can tip it.
      if (k > 3 && round.heavy > 0.5) { this.jolt(i, p.x, p.z, 0.8, p.vx, p.vz); this.shove(s, -Math.sign(dx || 1) * Math.min(1.7, k * 0.2)); hit = Math.max(hit, k); }
    });
    if (v > 2 && p.y < 1.4) for (const q of this.near(p.x, p.z, r + 0.14)) {
      if (q === p || p.y > q.y + STUFF[q.kind].h * q.size || p.y + r * 2 < q.y) continue;
      if (q.on === 'tower') { if (round.heavy > 0.5 && p.thrown) this.strike(p.vx, p.vz, 0.4); out((p.x - this.room.tower.x) || 1, 0, 0); continue; }
      // One sets the next one off.
      if (ROUND[q.kind]) { this.loosen(q, p.vx * 0.8, 1, p.vz * 0.8, p.thrown); p.vx *= 0.9; p.vz *= 0.9; }
      else if (!TOUGH.has(q.kind) && (round.heavy > 0.5 || v > 5)) { this.smash(q, p.vx * 0.4, 1.5, p.vz * 0.4); p.vx *= 0.95; p.vz *= 0.95; }
    }
    if (p.thrown && v > 3.5 && this.strikes(p, r)) { p.vx *= 0.7; p.vz *= 0.7; }
    if (p.kind === 'can' && (hit > 2.5 || (p.y <= 0 && p.vy < -2.5))) this.dent(p, p.vx, p.vy, p.vz);
    if (Math.max(hit, p.y <= 0 ? -p.vy : 0) > round.burst) return this.smash(p, p.vx * 0.3, 1.5, p.vz * 0.3);
    if (p.y > 0) return;
    p.y = 0;
    p.vy = p.vy < -1.5 ? -p.vy * 0.35 : 0;
    // It rolls far, and further still where it is wet.
    const slow = Math.exp(-(this.slick(p.x, p.z) ? 0.1 : p.kind === 'melon' ? 0.45 : p.tower ? 0.5 : 0.9) * dt);
    p.vx *= slow; p.vz *= slow;
    if (v > 0.35 || p.vy) return;
    Object.assign(p, { state: 'still', vx: 0, vy: 0, vz: 0, spin: 0, turn: 0, thrown: false, flung: false, back: false, home: { x: p.x, y: 0, z: p.z } });
    this.enter(p);
  }
  /** A soda on its way: it swerves, bounces off whatever is solid, and breaks the rest. */
  private zoom(p: Piece, f: { left: number; a: number }): void {
    const dt = this.dt, { w, d } = this.room;
    f.left -= dt;
    f.a += Math.sin(this.time * 9 + p.slip * 40) * 2.6 * dt;
    p.x += Math.cos(f.a) * 10.5 * dt; p.z += Math.sin(f.a) * 10.5 * dt;
    p.y = clamp(p.y + Math.sin(this.time * 5 + p.slip * 60) * 1.8 * dt, 0.25, 2);
    p.turn += 14 * dt;
    p.vx = Math.cos(f.a) * 10; p.vz = Math.sin(f.a) * 10;
    if (Math.abs(p.x) > w - 0.2) { f.a = Math.PI - f.a; p.x = Math.sign(p.x) * (w - 0.2); }
    if (Math.abs(p.z) > d - 0.2) { f.a = -f.a; p.z = Math.sign(p.z) * (d - 0.2); }
    for (const q of this.near(p.x, p.z, 0.32)) {
      if (q === p || q.y > p.y + 0.35 || q.y + STUFF[q.kind].h * q.size < p.y - 0.1) continue;
      if (q.on === 'tower') { this.strike(p.vx, p.vz, 0.3); f.left = 0; }
      else if (ROUND[q.kind]) this.loosen(q, p.vx * 0.4, 2, p.vz * 0.4, true);
      else this.smash(q, p.vx * 0.4, 1.5, p.vz * 0.4);
    }
    this.shelves.forEach((s) => { if (s.free && !s.down && p.y < 2 && Math.abs(p.x - s.x) < 0.3 && Math.abs(p.z - s.z) < 1.2) { this.shove(s, Math.sign(p.vx) * 0.9); f.a = Math.PI - f.a + (this.rnd() - 0.5); p.x = s.x + Math.sign(p.x - s.x || 1) * 0.32; } });
    this.strikes(p, 0.2);
    if (f.left <= 0) this.smash(p, p.vx * 0.3, 2, p.vz * 0.3);
  }

  // ---------- carts ----------
  protected override moveBull(input: Input): void {
    const b = this.bull;
    if (this.trip) return this.steer(input);
    if (this.flung) {
      b.vy -= G * 1.3 * this.dt;
      b.y += b.vy * this.dt;
      b.x = clamp(b.x + b.vx * this.dt, BULL_R - this.room.w, this.room.w - BULL_R);
      b.z = clamp(b.z + b.vz * this.dt, BULL_R - this.room.d, this.room.d - BULL_R);
      // Never over the checkout: behind it he would be locked in.
      for (const c of this.boxes()) if (Math.abs(b.x - c.x) < c.hw + BULL_R && Math.abs(b.z - c.z) < c.hd + BULL_R) { b.x -= b.vx * this.dt; b.z -= b.vz * this.dt; b.vx *= -0.3; b.vz *= -0.3; }
      if (b.y > 0 || b.vy > 0) return;
      this.flung = false;
      b.y = b.vy = 0;
      this.flop();
      return;
    }
    super.moveBull(input);
  }
  private board(c: Cart): void {
    const b = this.bull, v = Math.max(RIDE, Math.hypot(b.vx, b.vz));
    Object.assign(c, { a: b.a, hit: 0 });
    this.trip = { cart: c, time: 0, hit: 0 };
    this.rides++;
    Object.assign(b, { x: c.x, z: c.z, mode: 'run', vx: Math.cos(b.a) * v, vz: Math.sin(b.a) * v, wind: 0, run: 1 });
    if (this.combo) this.gap = GAP;
    this.events.push({ type: 'ride', x: c.x, z: c.z, power: v });
  }
  private steer(input: Input): void {
    const b = this.bull, { cart: c } = this.trip!, dt = this.dt, push = Math.min(1, Math.hypot(input.x, input.z)), wet = this.slick(b.x, b.z);
    this.trip!.time += dt;
    let v = Math.hypot(b.vx, b.vz);
    v = Math.max(0, v - (wet ? -2.5 : 1.3) * dt);
    v = Math.min(v, 13);
    if (push > 0.1) { const to = Math.atan2(input.z, input.x), off = Math.atan2(Math.sin(to - b.a), Math.cos(to - b.a)); if (!input.aim || Math.abs(off) < 1.9) b.a = turnTo(b.a, to, TURNS * push * (wet ? 0.7 : 1) * dt); }
    const ux = Math.cos(b.a), uz = Math.sin(b.a);
    b.vx = ux * v; b.vz = uz * v;
    b.x += b.vx * dt; b.z += b.vz * dt;
    b.mode = 'run'; b.y = 0.42; b.power = 0.7;
    Object.assign(c, { x: b.x, z: b.z, a: b.a, vx: b.vx, vz: b.vz });
    // A press of any move: out he hops, and the cart goes on without him.
    if ((input.toss || input.kick) && this.trip!.time > 0.25) return this.hopOut(2.6, 0.45, 0.9);
    const end = this.plow(c, v, true);
    if (end) return this.hopOut(end === 'hard' ? 4.6 : 3.4, end === 'hard' ? 0.35 : 0.75, end === 'hard' ? -0.35 : 0.5);
    if (v < OUT) { this.trip = null; b.y = 0; b.mode = 'walk'; c.vx = b.vx; c.vz = b.vz; c.rest = 0.8; b.x -= ux * (CART_R + BULL_R); b.z -= uz * (CART_R + BULL_R); }
  }
  /** Out of the cart: this high, with this share of its speed, and the cart keeps that much. */
  private hopOut(up: number, share: number, cart: number): void {
    const b = this.bull, c = this.trip!.cart;
    this.trip = null;
    this.flung = true;
    Object.assign(c, { vx: b.vx * cart, vz: b.vz * cart, rest: 0.9, spin: (this.rnd() - 0.5) * 7 });
    b.vx *= share; b.vz *= share; b.vy = up;
    b.leap = false;
    if (this.combo) this.gap = GAP;
    // Softer when he hops out by himself.
    this.events.push({ type: 'ram', x: b.x, z: b.z, power: cart > 0.6 ? 1 : up * 1.5 });
  }
  /** What a moving cart does to the store. Says whether something stopped it, and how hard. */
  private plow(c: Cart, v: number, ridden: boolean): '' | 'soft' | 'hard' {
    const r = CART_R + 0.15, ux = c.vx / (v || 1), uz = c.vz / (v || 1), x = c.x + ux * 0.35, z = c.z + uz * 0.35;
    let end: '' | 'soft' | 'hard' = '';
    for (const p of this.near(x, z, r + 0.3)) {
      if (p.on === 'tower' || p.y > 1.5 || Math.hypot(p.x - x, p.z - z) > r + STUFF[p.kind].r) continue;
      if (TOUGH.has(p.kind) || ROUND[p.kind]) { this.loosen(p, c.vx * 1.05 + (this.rnd() - 0.5) * 3, 1.5 + this.rnd() * 2, c.vz * 1.05 + (this.rnd() - 0.5) * 3, true); if (p.kind === 'can') this.dent(p, p.vx, p.vy, p.vz); }
      else if (v > 2) this.smash(p, c.vx * 0.6, 2, c.vz * 0.6);
    }
    this.tables.forEach((t, i) => { if (!t.down && t.y < 1 && Math.hypot(t.x - x, t.z - z) < t.r + r) this.overturn(i, c.vx * 0.9, c.vz * 0.9); });
    for (const s of this.shoppers) if (this.within(s, x, z, r + 0.2) && v > 2.5) this.send(s, c.vx * 0.9, 4.5 + v * 0.15, c.vz * 0.9);
    for (const o of this.carts) if (o !== c && o.rest <= 0 && Math.hypot(o.x - x, o.z - z) < CART_R + r - 0.1) Object.assign(o, { vx: c.vx * 1.05, vz: c.vz * 1.05, rest: 0.4, spin: (this.rnd() - 0.5) * 5 });
    this.shelves.forEach((s, i) => {
      if (s.down) return;
      const hw = s.free ? 0.25 : this.half(i), hd = s.free ? 1.2 : 0.25;
      if (Math.hypot(x - clamp(x, s.x - hw, s.x + hw), z - clamp(z, s.z - hd, s.z + hd)) > r) return;
      const side = s.free && Math.abs(ux) > 0.4, bit = 2 ** i;
      if (!(Math.floor(c.hit / bit) % 2)) { c.hit += bit; this.jolt(i, x, z, 1.4, c.vx, c.vz); if (side) this.shove(s, Math.sign(ux) * (1.2 + v * 0.15)); }
      // Broadside it goes over, and the cart rolls on through. A narrow end or a wall shelf stops it.
      if (!side) { end ||= 'soft'; const out = s.z > z ? -1 : 1; c.z = clamp(c.z, -99, 99) + out * 0.05; }
    });
    const { tower } = this.room, d = Math.hypot(c.x - tower.x, c.z - tower.z);
    if (this.tower.state !== 'down' && d < tower.r + CART_R + 0.1) {
      const stood = this.tower.state === 'stand';
      this.strike(c.vx, c.vz, 1);
      if (ridden && stood && this.tower.state === 'fall') this.feat = true;
      const by = tower.r + CART_R + 0.12 - d;
      c.x += ((c.x - tower.x) / (d || 1)) * by; c.z += ((c.z - tower.z) / (d || 1)) * by;
      end = 'hard';
    }
    const lx = this.room.w - CART_R, lz = this.room.d - CART_R;
    if (Math.abs(c.x) > lx || Math.abs(c.z) > lz) {
      // Along a wall it scrapes on, unless it came at it head on.
      const into = Math.max(Math.abs(c.x) > lx ? Math.sign(c.x) * ux : 0, Math.abs(c.z) > lz ? Math.sign(c.z) * uz : 0);
      c.x = clamp(c.x, -lx, lx); c.z = clamp(c.z, -lz, lz);
      if (into > 0.5) end = 'hard';
      else if (ridden) this.bull.a = turnTo(this.bull.a, Math.abs(ux) > Math.abs(uz) ? (ux > 0 ? 0 : Math.PI) : Math.sign(uz) * Math.PI / 2, 0.12);
    }
    for (const k of this.boxes()) {
      const qx = clamp(c.x, k.x - k.hw, k.x + k.hw), qz = clamp(c.z, k.z - k.hd, k.z + k.hd), dx = c.x - qx, dz = c.z - qz, l = Math.hypot(dx, dz) || 1;
      if (l >= CART_R) continue;
      c.x = qx + (dx / l) * CART_R; c.z = qz + (dz / l) * CART_R;
      end = 'hard';
    }
    if (ridden) { this.bull.x = c.x; this.bull.z = c.z; }
    return end;
  }
  private moveCarts(): void {
    for (const c of this.carts) {
      c.rest -= this.dt;
      if (this.trip?.cart === c) continue;
      const v = Math.hypot(c.vx, c.vz);
      if (v < 0.15) { c.vx = c.vz = 0; c.hit = 0; continue; }
      c.x += c.vx * this.dt; c.z += c.vz * this.dt;
      c.a += c.spin * this.dt;
      c.spin *= Math.exp(-1.5 * this.dt);
      const end = this.plow(c, v, false), slow = end ? -0.35 : Math.exp(-(this.slick(c.x, c.z) ? 0.15 : 0.8) * this.dt);
      if (end && v > 2) this.events.push({ type: 'ram', x: c.x, z: c.z, power: v * 0.6 });
      c.vx *= slow; c.vz *= slow;
    }
  }
  protected override meet(fast: boolean, v: number): void {
    const b = this.bull;
    for (const c of this.carts) {
      const dx = b.x - c.x, dz = b.z - c.z, d = Math.hypot(dx, dz) || 1, by = BULL_R + CART_R - 0.1 - d;
      if (by <= 0) continue;
      if (fast && v > 4 && c.rest <= 0) return this.board(c);
      // Gently, he pushes it along.
      this.moveOut({ x: dx / d, z: dz / d, by });
      if (c.rest <= 0 && v > 0.5) { c.vx += (-dx / d) * 6 * this.dt; c.vz += (-dz / d) * 6 * this.dt; }
    }
    if (fast && v > 4) for (const s of this.shoppers) if (this.within(s, b.x, b.z, BULL_R + 0.4)) { this.send(s, b.vx * 0.95, 4.6 + v * 0.22, b.vz * 0.95); this.events.push({ type: 'bump', x: s.x, z: s.z, power: v }); }
  }
  protected override swat(reached: (x: number, z: number, wide: number) => boolean, ux: number, uz: number, kick: boolean): void {
    for (const c of this.carts) if (c.rest <= 0 && reached(c.x, c.z, 0.3)) { Object.assign(c, { vx: ux * (kick ? 11 : 6.5), vz: uz * (kick ? 11 : 6.5), a: Math.atan2(uz, ux), rest: 0.5, hit: 0, spin: 0 }); this.events.push({ type: 'ride', x: c.x, z: c.z, power: 4 }); }
    for (const s of this.shoppers) {
      if (s.rest > 0 || (s.doll && s.doll.middle().y > 3) || !reached(s.x, s.z, 0.35)) continue;
      if (kick) this.send(s, ux * 12, 5.6 + this.rnd(), uz * 12); else this.send(s, ux * 4, 9 + this.rnd(), uz * 4);
    }
  }

  // ---------- the secret: mints in the soda ----------
  /** With a jar of mints in front of him and the display ahead, the throw goes there. */
  protected override goals(x: number, z: number, ux: number, uz: number, kick: boolean): { x: number; y: number; z: number }[] {
    const dx = SODA.x - x, dz = SODA.z - z, d = Math.hypot(dx, dz), load = !kick && !this.secret && d > 1.2 && d < 8 && dx * ux + dz * uz > d * 0.9 && this.near(x, z, 2.1).some((p) => p.kind === 'mints' && (p.x - x) * ux + (p.z - z) * uz > 0);
    return load ? [{ x: SODA.x, y: SODA.h - 0.1, z: SODA.z }] : super.goals(x, z, ux, uz, kick);
  }
  protected override strikes(o: { x: number; y: number; z: number; vx: number; vz: number; vy?: number }, r: number): boolean {
    const p = o as Piece;
    if (p.kind === 'mints' && p.flung && !this.secret && Math.hypot(o.x - SODA.x, o.z - SODA.z) < SODA.r + 0.45 && o.y < SODA.h + 0.7 && o.y > 0.8 && (o.vy ?? 0) < 1) {
      this.secret = true;
      this.geyser.left = SPOUT;
      this.events.push({ type: 'geyser', x: SODA.x, z: SODA.z, power: 1 });
      return true;
    }
    if (Math.hypot(o.vx, o.vz) < 3.2 || o.y > 1.9) return false;
    const s = this.shoppers.find((q) => !q.doll && this.within(q, o.x, o.z, 0.3 + r));
    if (!s) return false;
    this.send(s, o.vx * 0.6, 4, o.vz * 0.6);
    return true;
  }
  private spout(): void {
    const g = this.geyser;
    if (g.left <= 0) return;
    g.left -= this.dt;
    if (this.combo) this.gap = Math.max(this.gap, GAP * 0.6);
    for (g.next += THROWS * this.dt; g.next >= 1; g.next--) {
      const a = this.rnd() * 6.283, far = 1 + this.rnd() * REACH;
      this.puddle(SODA.x + Math.cos(a) * far, SODA.z + Math.sin(a) * far, 14, 0.7);
      // Nearest first, in an ever wider ring.
      const l = this.near(SODA.x, SODA.z, 2.5 + (1 - g.left / SPOUT) * REACH).filter((p) => p.state === 'still' && p.on !== 'tower'), p = l[Math.floor(this.rnd() * l.length)];
      if (!p) continue;
      const d = Math.atan2(p.z - SODA.z, p.x - SODA.x) + (this.rnd() - 0.5), v = 3 + this.rnd() * 6;
      this.loosen(p, Math.cos(d) * v, 6 + this.rnd() * 4, Math.sin(d) * v, true);
    }
    for (const c of this.carts) { const d = Math.hypot(c.x - SODA.x, c.z - SODA.z); if (d < 4 && c.rest <= 0 && this.trip?.cart !== c) Object.assign(c, { vx: ((c.x - SODA.x) / d) * 8, vz: ((c.z - SODA.z) / d) * 8, rest: 1, spin: 3 }); }
    for (const s of this.shoppers) { const d = Math.hypot(s.x - SODA.x, s.z - SODA.z); if (d < 4.5 && !s.doll) this.send(s, ((s.x - SODA.x) / (d || 1)) * 5, 9, ((s.z - SODA.z) / (d || 1)) * 5); }
    this.tables.forEach((t, i) => { const dx = t.x - SODA.x, dz = t.z - SODA.z, d = Math.hypot(dx, dz) || 1; if (!t.down && !t.air && d < 4.5) this.overturn(i, (dx / d) * 5, (dz / d) * 5, 5.5); });
  }

  // ---------- shoppers ----------
  private within(s: Shopper, x: number, z: number, r: number): boolean { return s.rest <= 0 && Math.hypot(s.x - x, s.z - z) < r && (!s.doll || s.doll.middle().y < 2.4); }
  private somewhere(): { x: number; z: number } {
    for (let k = 0; k < 60; k++) {
      const p = { x: (this.rnd() * 2 - 1) * (this.room.w - 1), z: (this.rnd() * 2 - 1) * (this.room.d - 1) };
      if (!this.inside(p.x, p.z, 0.5) && Math.hypot(p.x - this.bull.x, p.z - this.bull.z) > 3.5) return p;
    }
    return { x: -9, z: 3 };
  }
  /** Is this spot in something solid? */
  private inside(x: number, z: number, r: number): boolean {
    const { tower } = this.room;
    return Math.hypot(x - tower.x, z - tower.z) < tower.r + r || this.boxes().some((c) => Math.abs(x - c.x) < c.hw + r && Math.abs(z - c.z) < c.hd + r) || (x > 7.4 && z < -3.4) || this.tables.some((t) => !t.down && Math.hypot(x - t.x, z - t.z) < t.r + r) || this.shelves.some((s, i) => !s.down && Math.abs(x - s.x) < (s.free ? 0.25 : this.half(i)) + r && Math.abs(z - s.z) < (s.free ? 1.2 : 0.25) + r);
  }
  /** Off somebody goes. Each one keeps the combo going, and has a line on the bill. */
  private send(s: Shopper, vx: number, vy: number, vz: number): void {
    if (!s.doll || s.sat) { s.doll = new Doll(s.points); s.sat = 0; s.from = null; this.count('shopper', 0); }
    else if (this.combo) this.gap = GAP;
    s.doll.launch(vx, vy, vz, 3 + this.rnd() * 5, () => this.rnd());
    s.rest = 0.35;
  }
  private readonly place: Place = {
    floor: () => 0,
    solid: (x, y, z, r) => {
      const w = this.room.w - r, d = this.room.d - r;
      if (Math.abs(x) > w || Math.abs(z) > d) return { x: clamp(x, -w, w), z: clamp(z, -d, d) };
      for (const c of this.boxes()) if (y < c.h && Math.abs(x - c.x) < c.hw + r && Math.abs(z - c.z) < c.hd + r) { const px = c.hw + r - Math.abs(x - c.x), pz = c.hd + r - Math.abs(z - c.z); return px < pz ? { x: c.x + Math.sign(x - c.x || 1) * (c.hw + r), z } : { x, z: c.z + Math.sign(z - c.z || 1) * (c.hd + r) }; }
      return null;
    },
  };
  private crowd(dt: number): void {
    const b = this.bull;
    for (const s of this.shoppers) {
      s.rest -= dt; s.upset -= dt;
      if (s.doll) {
        const d = s.doll;
        if (!s.sat) {
          d.step(dt, this.place);
          const at = d.middle(), v = d.speed();
          s.x = at.x; s.z = at.z;
          if (d.thud > 4) this.events.push({ type: 'land', x: at.x, z: at.z, power: Math.min(1, d.thud / 14) });
          d.thud = 0;
          if (Math.hypot(v.x, v.z) > 3.5 && at.y < 1.8) {
            for (const o of this.near(at.x, at.z, 0.5)) if (o.on !== 'tower' && Math.abs(o.y + 0.2 - at.y) < 0.8) { if (TOUGH.has(o.kind)) this.loosen(o, v.x * 0.5, 2, v.z * 0.5, true); else this.smash(o, v.x * 0.5, 2, v.z * 0.5); }
            this.shelves.forEach((h) => { if (h.free && !h.down && Math.abs(at.x - h.x) < 0.5 && Math.abs(at.z - h.z) < 1.2) this.shove(h, Math.sign(v.x) * 1.8); });
          }
          if (d.still < 0.5 && d.time < 6) continue;
          s.sat = 0.001; s.from = s.points.slice(); s.a = Math.atan2(b.z - s.z, b.x - s.x);
        }
        s.sat += dt;
        const k = Math.min(1, s.sat / 0.45), up = s.sat > 1.5;
        pose(s.points, up ? 'stand' : 'sit', s.x, 0, s.z, s.a, this.time);
        const e = up ? Math.min(1, (s.sat - 1.5) / 0.6) : k;
        for (let i = 0; i < HAT * 3; i++) s.points[i] = s.from![i]! + (s.points[i]! - s.from![i]!) * e;
        if (!up && s.sat + dt > 1.5) s.from = s.points.slice();
        if (s.sat > 2.1) Object.assign(s, { doll: null, sat: 0, from: null, upset: 4, to: this.somewhere() });
        continue;
      }
      const dx = s.x - b.x, dz = s.z - b.z, d = Math.hypot(dx, dz) || 1, scared = this.broken > 3 && (d < 3.6 || s.upset > 0);
      if (d < 4 && b.mode === 'wind' && !scared) { s.a = turnTo(s.a, Math.atan2(-dz, -dx), 8 * dt); s.how = 'gasp'; }
      else {
        // Away from him, or on to the next shelf on the list.
        const gx = s.to.x - s.x, gz = s.to.z - s.z, g = Math.hypot(gx, gz) || 1;
        if (g < 0.5 || (this.rnd() < dt * 0.06)) s.to = this.somewhere();
        let mx = gx / g, mz = gz / g;
        if (scared && d < 3.6) { mx = mx * 0.4 + dx / d; mz = mz * 0.4 + dz / d; }
        const n = Math.hypot(mx, mz) || 1, v = scared ? 2.6 : s.pace, go = (x: number, z: number) => { if (this.inside(s.x + x, s.z + z, 0.22) || Math.abs(s.x + x) > this.room.w - 0.4 || Math.abs(s.z + z) > this.room.d - 0.4) return false; s.x += x; s.z += z; return true; };
        mx *= (v * dt) / n; mz *= (v * dt) / n;
        if (!go(mx, mz) && !go(mx, 0) && !go(0, mz)) s.to = this.somewhere();
        s.steps += v * dt;
        s.a = turnTo(s.a, Math.atan2(mz, mx), 8 * dt);
        s.how = scared ? 'panic' : 'walk';
      }
      // He nudges them aside on his stroll.
      if (d < 0.9 && !this.trip && !this.flung) { s.x += (dx / d) * (0.9 - d) * 0.5; s.z += (dz / d) * (0.9 - d) * 0.5; }
      pose(s.points, s.how, s.x, 0, s.z, s.a, s.how === 'walk' ? s.steps : this.time + s.pace * 9);
    }
  }

  protected override more(): void {
    for (const s of this.spills) s.r += (s.to - s.r) * Math.min(1, 7 * this.dt);
    this.moveCarts();
    this.spout();
    this.crowd(this.dt);
  }
  protected override busy(): boolean { return !!this.trip || this.flung || this.geyser.left > 0; }
}
