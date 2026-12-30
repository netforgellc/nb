// The wreckage. Shards fly, land, lie where they fell and get kicked about. They change nothing in the rules.
import { STUFF } from './room';

export class Shards {
  readonly pos: Float32Array;
  /** Tumble angle, its axis, and size, for each shard. */
  readonly look: Float32Array;
  readonly tint: Int8Array;
  private vel: Float32Array;
  private spin: Float32Array;
  private live: Uint8Array;
  /** Shards on the move, so that thousands lying still cost nothing. */
  private moving: number[] = [];
  /** What lies in each half metre. */
  private cells: Set<number>[];
  used = 0;
  private next = 0;
  /** Where the drawing has to be brought up to date. */
  changed: number[] = [];

  /** w and d: half the width and depth of the room. */
  constructor(readonly max: number, private w = 8, private d = 5.5, private floor: (x: number, z: number) => number = () => 0) {
    this.cells = Array.from({ length: w * 4 * d * 4 }, () => new Set());
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.look = new Float32Array(max * 3);
    this.spin = new Float32Array(max);
    this.tint = new Int8Array(max);
    this.live = new Uint8Array(max);
  }
  get busy(): number { return this.moving.length; }

  private cell(i: number): number {
    const x = Math.floor((this.pos[i * 3]! + this.w) * 2), z = Math.floor((this.pos[i * 3 + 2]! + this.d) * 2);
    return Math.max(0, Math.min(this.w * 4 - 1, x)) * this.d * 4 + Math.max(0, Math.min(this.d * 4 - 1, z));
  }

  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, tint: number, wild: number): void {
    // Full: the oldest shard is used again.
    const i = this.next;
    this.next = (this.next + 1) % this.max;
    if (this.used < this.max) this.used++;
    else if (!this.live[i]) this.cells[this.cell(i)]!.delete(i);
    const r = () => (Math.random() - 0.5) * 2;
    this.pos.set([x + r() * 0.08, y + 0.08 + Math.random() * 0.15, z + r() * 0.08], i * 3);
    this.vel.set([vx + r() * wild, vy + Math.random() * wild, vz + r() * wild], i * 3);
    this.look.set([Math.random() * 6.28, Math.random() * 6.28, size * (0.7 + Math.random() * 0.6)], i * 3);
    this.spin[i] = r() * 14;
    this.tint[i] = tint;
    if (!this.live[i]) this.moving.push(i);
    this.live[i] = 1;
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
          // Leave half of it lying, or he sweeps the floor clean.
          if (Math.random() < 0.75) continue;
          this.cells[i * this.d * 4 + j]!.delete(s);
          const k = v * 0.35;
          this.vel.set([(dx / (d || 1)) * k + vx * 0.3, 0.6 + v * 0.16 * Math.random(), (dz / (d || 1)) * k + vz * 0.3], s * 3);
          this.spin[s] = (Math.random() - 0.5) * 20;
          this.live[s] = 1;
          this.moving.push(s);
          n++;
        }
      }
    return n;
  }

  step(dt: number): void {
    const { pos, vel, look } = this;
    let keep = 0;
    for (const i of this.moving) {
      const a = i * 3;
      vel[a + 1]! -= 9.8 * dt;
      for (let k = 0; k < 3; k++) pos[a + k]! += vel[a + k]! * dt;
      look[a]! += this.spin[i]! * dt;
      if (Math.abs(pos[a]!) > this.w - 0.05) { pos[a] = Math.sign(pos[a]!) * (this.w - 0.06); vel[a]! *= -0.3; }
      if (Math.abs(pos[a + 2]!) > this.d - 0.05) { pos[a + 2] = Math.sign(pos[a + 2]!) * (this.d - 0.06); vel[a + 2]! *= -0.3; }
      this.changed.push(i);
      let rest = false;
      const floor = this.floor(pos[a]!, pos[a + 2]!);
      if (floor && pos[a + 1]! < floor - 0.3) {
        // Against the side of the stage.
        for (const k of [0, 2]) { pos[a + k]! -= vel[a + k]! * dt * 1.5; vel[a + k]! *= -0.3; }
        if (this.floor(pos[a]!, pos[a + 2]!)) pos[a + 1] = floor;
      } else if (pos[a + 1]! < floor + 0.03 && vel[a + 1]! < 0) {
        if (vel[a + 1]! < -1.5) { vel[a + 1]! *= -0.25; vel[a]! *= 0.6; vel[a + 2]! *= 0.6; this.spin[i]! *= 0.5; pos[a + 1] = floor + 0.03; }
        else {
          // It comes to rest on whatever already lies there.
          const c = this.cells[this.cell(i)]!;
          pos[a + 1] = floor + 0.02 + Math.min(0.3, c.size * 0.004) * Math.random();
          look[a] = (Math.random() - 0.5) * 0.7;
          c.add(i);
          this.live[i] = 0;
          rest = true;
        }
      }
      if (!rest) this.moving[keep++] = i;
    }
    this.moving.length = keep;
  }
}
