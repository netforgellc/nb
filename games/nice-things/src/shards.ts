// The wreckage. Shards fly, land, lie where they fell, get kicked about and swept up. They change nothing in the rules.
import { DEEP, type Heaps } from './heaps';
import { STUFF } from './room';

/** Seconds a shard takes to sink out of sight, how full it gets before the oldest ones do, and how far from him. */
const SINK = 1.6;
const FULL = 0.85;
const FAR = 4.5;
/** So many lie on top of a heap in half a metre square. The rest is under them. */
const CROWD = 9, CROWD_PHONE = 6;
const REST = 0, FLY = 1, SLIDE = 2;

export class Shards {
  readonly pos: Float32Array;
  /** Tumble angle, its axis, and size, for each shard. */
  readonly look: Float32Array;
  readonly tint: Int8Array;
  private vel: Float32Array;
  private spin: Float32Array;
  /** Resting, flying, or sliding along in front of the broom. */
  private live: Uint8Array;
  /** Where the broom sends it. */
  private goal: Float32Array;
  /** Sinking shards, and how much of each is still to be seen, from 1 to 0. */
  private sinking = new Map<number, number>();
  private spare: number[] = [];
  /** The next one to look at when room is needed: the oldest come first. */
  private oldest = 0;
  /** Shards on the move, so that thousands lying still cost nothing. */
  private moving: number[] = [];
  /** What lies in each half metre. */
  private cells: Set<number>[];
  used = 0;
  /** Where the drawing has to be brought up to date. */
  changed: number[] = [];

  /** w and d: half the width and depth of the room. */
  constructor(readonly max: number, private w = 8, private d = 5.5, private ground: (x: number, z: number) => number = () => 0, readonly heaps: Heaps | null = null) {
    this.cells = Array.from({ length: w * 4 * d * 4 }, () => new Set());
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.look = new Float32Array(max * 3);
    this.spin = new Float32Array(max);
    this.tint = new Int8Array(max);
    this.live = new Uint8Array(max);
    this.goal = new Float32Array(max * 2);
  }
  private floor(x: number, z: number): number { return this.ground(x, z) + (this.heaps?.height(x, z) ?? 0); }
  /** How many are to be seen. */
  get lying(): number { return this.used - this.spare.length; }
  get busy(): number { return this.moving.length; }

  private cell(i: number): number {
    const x = Math.floor((this.pos[i * 3]! + this.w) * 2), z = Math.floor((this.pos[i * 3 + 2]! + this.d) * 2);
    return Math.max(0, Math.min(this.w * 4 - 1, x)) * this.d * 4 + Math.max(0, Math.min(this.d * 4 - 1, z));
  }

  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, tint: number, wild: number): void {
    // None is ever taken away to make room for this one. It would vanish before your eyes.
    const i = this.used < this.max ? this.used++ : this.spare.pop();
    if (i === undefined) return;
    const r = () => (Math.random() - 0.5) * 2;
    this.pos.set([x + r() * 0.08, y + 0.08 + Math.random() * 0.15, z + r() * 0.08], i * 3);
    this.vel.set([vx + r() * wild, vy + Math.random() * wild, vz + r() * wild], i * 3);
    this.look.set([Math.random() * 6.28, Math.random() * 6.28, size * (0.7 + Math.random() * 0.6)], i * 3);
    this.spin[i] = r() * 14;
    this.tint[i] = tint;
    this.live[i] = FLY;
    this.moving.push(i);
  }

  burst(e: { kind: keyof typeof STUFF; tint: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; bits: number }, share: number): void {
    const n = Math.max(2, Math.round(e.bits * share));
    // Fewer shards are drawn larger, so the heap looks as big.
    for (let k = 0; k < n; k++) this.add(e.x, e.y, e.z, e.vx, e.vy, e.vz, Math.min(0.16, STUFF[e.kind].r * (0.6 + Math.random() * 0.4)) / Math.sqrt(share), e.tint, e.bits > 8 ? 2.8 : 1.8);
  }

  /** The bull wades through: push the shards near him out of the way. */
  scatter(x: number, z: number, vx: number, vz: number, reach: number): number {
    const v = Math.hypot(vx, vz);
    if (v < 0.8) return 0;
    let n = 0;
    for (let i = Math.floor((x - reach + this.w) * 2); i <= Math.floor((x + reach + this.w) * 2); i++)
      for (let j = Math.floor((z - reach + this.d) * 2); j <= Math.floor((z + reach + this.d) * 2); j++) {
        if (i < 0 || j < 0 || i >= this.w * 4 || j >= this.d * 4) continue;
        for (const s of this.cells[i * this.d * 4 + j]!) {
          const dx = this.pos[s * 3]! - x, dz = this.pos[s * 3 + 2]! - z, d = Math.hypot(dx, dz);
          if (d > reach || this.pos[s * 3 + 1]! - this.floor(x, z) > 0.5) continue;
          if (this.sinking.has(s)) continue;
          // Leave half of it lying, or he sweeps the floor clean.
          if (Math.random() < 0.75) continue;
          this.cells[i * this.d * 4 + j]!.delete(s);
          const k = v * 0.35;
          this.vel.set([(dx / (d || 1)) * k + vx * 0.3, 0.6 + v * 0.16 * Math.random(), (dz / (d || 1)) * k + vz * 0.3], s * 3);
          this.spin[s] = (Math.random() - 0.5) * 20;
          this.live[s] = FLY;
          this.moving.push(s);
          n++;
        }
      }
    return n;
  }

  /** The broom, wide across the way it goes (ux, uz). What lies there is sent to the walls. Returns how many. */
  sweep(x: number, z: number, ux: number, uz: number, half: number): number {
    const { heaps } = this, reach = half + 0.3;
    if (!heaps) return 0;
    let n = 0;
    for (let i = Math.max(0, Math.floor((x - reach + this.w) * 2)); i <= Math.min(this.w * 4 - 1, Math.floor((x + reach + this.w) * 2)); i++)
      for (let j = Math.max(0, Math.floor((z - reach + this.d) * 2)); j <= Math.min(this.d * 4 - 1, Math.floor((z + reach + this.d) * 2)); j++)
        for (const s of this.cells[i * this.d * 4 + j]!) {
          const px = this.pos[s * 3]!, pz = this.pos[s * 3 + 2]!, dx = px - x, dz = pz - z;
          if (Math.abs(dx * ux + dz * uz) > 0.5 || Math.abs(dx * uz - dz * ux) > half || this.sinking.has(s)) continue;
          // What is at a wall already stays there. And a broom always leaves a few.
          if (Math.min(this.w - Math.abs(px), this.d - Math.abs(pz)) < DEEP || Math.random() < 0.06) continue;
          this.cells[i * this.d * 4 + j]!.delete(s);
          const to = heaps.spot(px, pz);
          this.goal.set([to.x, to.z], s * 2);
          this.live[s] = SLIDE;
          this.spin[s] = 4 + Math.random() * 9;
          this.moving.push(s);
          n++;
        }
    return n;
  }

  /** Getting full: the oldest that lie still, away from (x, z), sink into the ground bit by bit. */
  thin(x: number, z: number, dt: number): void {
    const over = this.lying - this.sinking.size - this.max * FULL;
    if (over > 0)
      for (let n = Math.ceil(Math.min(12, over * dt * 2)), tries = 0; n > 0 && tries < 200; tries++) {
        const i = this.oldest;
        this.oldest = (this.oldest + 1) % this.max;
        if (this.live[i] !== REST || !this.look[i * 3 + 2] || this.sinking.has(i) || Math.hypot(this.pos[i * 3]! - x, this.pos[i * 3 + 2]! - z) < FAR) continue;
        this.sinking.set(i, 1);
        n--;
      }
    for (const [i, was] of this.sinking) {
      const now = Math.max(0, was - dt / SINK), a = i * 3;
      this.pos[a + 1]! -= (dt / SINK) * 0.12;
      this.look[a + 2]! *= now / was;
      this.changed.push(i);
      if (now) { this.sinking.set(i, now); continue; }
      this.look[a + 2] = 0;
      this.sinking.delete(i);
      this.cells[this.cell(i)]!.delete(i);
      this.spare.push(i);
    }
  }

  private land(i: number): void {
    const a = i * 3, x = this.pos[a]!, z = this.pos[a + 2]!, c = this.cells[this.cell(i)]!, edge = Math.min(this.w - Math.abs(x), this.d - Math.abs(z)) < DEEP;
    if (this.heaps && edge) {
      this.heaps.add(x, z);
      // The one at the bottom is covered by now.
      if (c.size >= (this.max > 6000 ? CROWD : CROWD_PHONE)) for (const old of c) if (!this.sinking.has(old)) { this.sinking.set(old, 1); break; }
    }
    // It comes to rest on whatever already lies there.
    this.pos[a + 1] = this.floor(x, z) + 0.02 + Math.min(0.3, c.size * 0.004) * Math.random();
    this.look[a] = (Math.random() - 0.5) * 0.7;
    c.add(i);
    this.live[i] = REST;
  }

  step(dt: number): void {
    const { pos, vel, look } = this;
    let keep = 0;
    for (const i of this.moving) {
      const a = i * 3;
      if (this.live[i] === SLIDE) {
        // Skittering over the cobbles, slower as it gets there.
        const dx = this.goal[i * 2]! - pos[a]!, dz = this.goal[i * 2 + 1]! - pos[a + 2]!, d = Math.hypot(dx, dz), by = Math.min(d, Math.max(1.5, Math.min(5 + this.spin[i]! * 0.35, d * 3.2)) * dt);
        pos[a]! += (dx / (d || 1)) * by;
        pos[a + 2]! += (dz / (d || 1)) * by;
        look[a]! += this.spin[i]! * dt;
        pos[a + 1] = this.floor(pos[a]!, pos[a + 2]!) + 0.03 + Math.abs(Math.sin(look[a]!)) * 0.07;
        this.changed.push(i);
        if (d - by < 0.03) this.land(i); else this.moving[keep++] = i;
        continue;
      }
      vel[a + 1]! -= 9.8 * dt;
      for (let k = 0; k < 3; k++) pos[a + k]! += vel[a + k]! * dt;
      look[a]! += this.spin[i]! * dt;
      if (Math.abs(pos[a]!) > this.w - 0.05) { pos[a] = Math.sign(pos[a]!) * (this.w - 0.06); vel[a]! *= -0.3; }
      if (Math.abs(pos[a + 2]!) > this.d - 0.05) { pos[a + 2] = Math.sign(pos[a + 2]!) * (this.d - 0.06); vel[a + 2]! *= -0.3; }
      this.changed.push(i);
      let rest = false;
      const base = this.ground(pos[a]!, pos[a + 2]!), floor = this.floor(pos[a]!, pos[a + 2]!);
      if (base && pos[a + 1]! < base - 0.3) {
        // Against the side of the stage.
        for (const k of [0, 2]) { pos[a + k]! -= vel[a + k]! * dt * 1.5; vel[a + k]! *= -0.3; }
        if (this.ground(pos[a]!, pos[a + 2]!)) pos[a + 1] = floor;
      } else if (pos[a + 1]! < floor + 0.03 && vel[a + 1]! < 0) {
        if (vel[a + 1]! < -1.5) { vel[a + 1]! *= -0.25; vel[a]! *= 0.6; vel[a + 2]! *= 0.6; this.spin[i]! *= 0.5; pos[a + 1] = floor + 0.03; }
        else {
          this.land(i);
          rest = true;
        }
      }
      if (!rest) this.moving[keep++] = i;
    }
    this.moving.length = keep;
  }
}
