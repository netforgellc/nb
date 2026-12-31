// Somebody made of 13 points: how they stand, walk, wave and panic, and how they tumble when sent flying. No drawing here.

/** Hips, shoulders, head, elbows, hands, knees, feet, left before right. The hat comes last and has a life of its own. */
export const HL = 0, HR = 1, SL = 2, SR = 3, HEAD = 4, EL = 5, ER = 6, WL = 7, WR = 8, KL = 9, KR = 10, FL = 11, FR = 12, HAT = 13, POINTS = 14;
const HIP = 0.78, LIMB = 0.26, LEG = 0.36;
export type Posture = 'stand' | 'walk' | 'wave' | 'cheer' | 'panic' | 'gasp' | 'sit';

/** Writes a pose at (x, y, z), facing `a`. `t` is time, or for walking the way covered. */
export function pose(out: Float32Array, how: Posture, x: number, y: number, z: number, a: number, t: number): void {
  const ca = Math.cos(a), sa = Math.sin(a);
  const put = (i: number, f: number, up: number, side: number) => { out[i * 3] = x + ca * f - sa * side; out[i * 3 + 1] = y + up; out[i * 3 + 2] = z + sa * f + ca * side; };
  const run = how === 'panic', swing = Math.sin(t * (how === 'walk' ? 4.5 : 11)), sit = how === 'sit';
  const hip = sit ? 0.16 : HIP - (how === 'walk' ? Math.abs(swing) * 0.03 : 0), lean = sit ? -0.12 + Math.sin(t * 3) * 0.05 : how === 'gasp' ? -0.1 : 0.02, sway = sit ? Math.cos(t * 3) * 0.06 : 0;
  const hop = how === 'cheer' ? Math.abs(Math.sin(t * 7)) * 0.16 : 0;
  for (const s of [-1, 1]) {
    const k = s < 0 ? 0 : 1;
    put(HL + k, 0, hip + hop, s * 0.11);
    put(SL + k, lean, hip + 0.58 + hop, s * 0.24 + sway);
    // Each arm: how far forward, how far out, and the same for the lower half.
    let arm = [0.08, 0.16, 0.25, 0.1];
    if (how === 'walk') arm = [-s * swing * 0.5, 0.14, -s * swing * 0.5 + 0.35, 0.05];
    else if (how === 'wave' && s > 0) arm = [0.2, 2.1, 0.1, 2.9 + Math.sin(t * 9) * 0.5];
    else if (how === 'cheer') arm = [0.1, 2.5, 0, 2.9 + Math.sin(t * 14 + s) * 0.2];
    else if (run) arm = [Math.sin(t * 13 + s) * 0.4, 2.4, Math.sin(t * 13 + s + 1) * 0.6, 2.8 + Math.sin(t * 17 + s) * 0.35];
    else if (how === 'gasp') arm = [0.6, 0.35, 2.5, -0.45];
    else if (sit) arm = [-0.45, 0.3, -0.2, 0.25];
    const [f1, o1, f2, o2] = arm as [number, number, number, number];
    const reach = (from: number, to: number, f: number, o: number, long: number) => {
      const dx = Math.sin(f), dy = -Math.cos(f) * Math.cos(o), dz = s * Math.sin(o), n = long / Math.hypot(dx, dy, dz);
      out[to * 3] = out[from * 3]! + (ca * dx - sa * dz) * n; out[to * 3 + 1] = out[from * 3 + 1]! + dy * n; out[to * 3 + 2] = out[from * 3 + 2]! + (sa * dx + ca * dz) * n;
    };
    reach(SL + k, EL + k, f1, o1, LIMB);
    reach(EL + k, WL + k, f2, o2, LIMB);
    const step = how === 'walk' || run ? s * swing * (run ? 0.8 : 0.45) : 0, bend = how === 'walk' || run ? Math.max(0, -s * Math.cos(t * (run ? 11 : 4.5))) * (run ? 1.3 : 0.7) : 0;
    reach(HL + k, KL + k, sit ? 1.5 : step, sit ? 0.18 : 0.02, LEG);
    reach(KL + k, FL + k, sit ? 1.42 : step - bend, sit ? 0.1 : 0, LEG);
  }
  put(HEAD, lean * 1.6, hip + 0.94 + hop, sway * 1.6);
  put(HAT, lean * 1.8, hip + 1.15 + hop, sway * 1.9);
}

/** Lengths that hold: the trunk is stiff, the limbs only keep their length. */
const STICKS: [number, number][] = [[HL, HR], [SL, SR], [HL, SL], [HR, SR], [HL, SR], [HR, SL], [HEAD, SL], [HEAD, SR], [HEAD, HL], [HEAD, HR], [SL, EL], [EL, WL], [SR, ER], [ER, WR], [HL, KL], [KL, FL], [HR, KR], [KR, FR]];
const LENGTHS = (() => { const p = new Float32Array(POINTS * 3); pose(p, 'stand', 0, 0, 0, 0, 0); return STICKS.map(([a, b]) => Math.hypot(p[a * 3]! - p[b * 3]!, p[a * 3 + 1]! - p[b * 3 + 1]!, p[a * 3 + 2]! - p[b * 3 + 2]!)); })();
/** Never closer than this, or limbs fold into the body. */
const APART: [number, number, number][] = [[KL, KR, 0.16], [FL, FR, 0.16], [WL, HEAD, 0.3], [WR, HEAD, 0.3], [FL, SL, 0.55], [FR, SR, 0.55], [EL, HL, 0.24], [ER, HR, 0.24], [KL, SL, 0.42], [KR, SR, 0.42]];
const FAT = (i: number) => (i === HEAD ? 0.26 : i < 4 ? 0.17 : 0.07);
const TICK = 1 / 120;
const FALL = 13;

export interface Place {
  /** Height of the ground here. */
  floor(x: number, z: number): number;
  /** Pushes a point out of whatever is solid. Returns the corrected spot, or null. */
  solid(x: number, y: number, z: number, r: number): { x: number; z: number } | null;
}

export class Doll {
  readonly was: Float32Array;
  /** Seconds since it last moved much, and in all. */
  still = 0;
  time = 0;
  /** The hardest landing since this was last looked at. */
  thud = 0;
  hatSpin = 0;
  private hat = [0, 0, 0];
  private spare = 0;

  constructor(readonly p: Float32Array) { this.was = p.slice(); }

  /** Sent off with this speed, tumbling round a level axis across it and a little at random. */
  launch(vx: number, vy: number, vz: number, tumble: number, rnd: () => number): void {
    const { x, y, z } = this.middle(), d = Math.hypot(vx, vz) || 1, ax = vz / d, az = -vx / d, up = (rnd() - 0.5) * 5;
    for (let i = 0; i < HAT; i++) {
      const rx = this.p[i * 3]! - x, ry = this.p[i * 3 + 1]! - y, rz = this.p[i * 3 + 2]! - z, loose = i > HEAD ? 1.6 : 0.3;
      const v = [vx + tumble * -az * ry + up * rz + (rnd() - 0.5) * loose, vy + tumble * (az * rx - ax * rz) + (rnd() - 0.5) * loose, vz + tumble * ax * ry - up * rx + (rnd() - 0.5) * loose];
      for (let k = 0; k < 3; k++) this.was[i * 3 + k] = this.p[i * 3 + k]! - v[k]! * TICK;
    }
    this.hat = [vx * 0.6 + (rnd() - 0.5) * 2, vy + 2 + rnd() * 1.5, vz * 0.6 + (rnd() - 0.5) * 2];
    this.hatSpin ||= 0.01;
    this.still = this.time = 0;
  }
  middle(): { x: number; y: number; z: number } {
    const at = [0, 0, 0];
    for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) at[k]! += this.p[i * 3 + k]! / 4;
    return { x: at[0]!, y: at[1]!, z: at[2]! };
  }
  speed(): { x: number; y: number; z: number } {
    const v = [0, 0, 0];
    for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) v[k]! += (this.p[i * 3 + k]! - this.was[i * 3 + k]!) / 4 / TICK;
    return { x: v[0]!, y: v[1]!, z: v[2]! };
  }

  step(dt: number, place: Place): void {
    this.time += dt;
    for (this.spare += dt; this.spare >= TICK - 1e-9; this.spare -= TICK) this.tick(place);
    const v = this.speed();
    this.still = Math.hypot(v.x, v.y, v.z) < 0.6 ? this.still + dt : 0;
  }
  private tick(place: Place): void {
    const { p, was } = this;
    for (let i = 0; i < HAT; i++) for (let k = 0; k < 3; k++) {
      const n = i * 3 + k, v = (p[n]! - was[n]!) * 0.9985;
      was[n] = p[n]!;
      p[n]! += v - (k === 1 ? FALL * TICK * TICK : 0);
    }
    for (let round = 0; round < 7; round++) {
      STICKS.forEach(([a, b], s) => this.join(a, b, LENGTHS[s]!, false));
      for (const [a, b, d] of APART) this.join(a, b, d, true);
    }
    for (let i = 0; i < HAT; i++) {
      const n = i * 3, r = FAT(i), out = place.solid(p[n]!, p[n + 1]!, p[n + 2]!, r);
      if (out) {
        // Off a wall with a small bounce.
        const px = out.x - p[n]!, pz = out.z - p[n + 2]!, d = Math.hypot(px, pz) || 1, nx = px / d, nz = pz / d, vx = p[n]! - was[n]!, vz = p[n + 2]! - was[n + 2]!, into = vx * nx + vz * nz;
        p[n] = out.x; p[n + 2] = out.z;
        const back = into < 0 ? into * 1.35 : 0;
        was[n] = out.x - (vx - nx * back); was[n + 2] = out.z - (vz - nz * back);
      }
      const low = place.floor(p[n]!, p[n + 2]!) + r;
      if (p[n + 1]! < low) {
        const vy = (p[n + 1]! - was[n + 1]!) / TICK;
        if (i <= HEAD) this.thud = Math.max(this.thud, -vy);
        p[n + 1] = low;
        was[n + 1] = low + Math.max(-0.02, vy * TICK * 0.28);
        // It slides, but not for long.
        was[n]! += (p[n]! - was[n]!) * 0.045; was[n + 2]! += (p[n + 2]! - was[n + 2]!) * 0.045;
      }
    }
    // The hat sails on by itself.
    const h = HAT * 3, low = place.floor(p[h]!, p[h + 2]!) + 0.03;
    if (p[h + 1]! <= low && this.hat[1]! <= 0) { p[h + 1] = low; this.hat = [0, 0, 0]; return; }
    this.hat[1] = Math.max(-3.2, this.hat[1]! - FALL * 0.75 * TICK);
    for (let k = 0; k < 3; k++) p[h + k]! += this.hat[k]! * TICK;
    const out = place.solid(p[h]!, p[h + 1]!, p[h + 2]!, 0.3);
    if (out) { p[h] = out.x; p[h + 2] = out.z; this.hat[0] = this.hat[2] = 0; }
    this.hatSpin += 9 * TICK;
  }
  private join(a: number, b: number, long: number, push: boolean): void {
    const { p } = this, i = a * 3, j = b * 3, dx = p[j]! - p[i]!, dy = p[j + 1]! - p[i + 1]!, dz = p[j + 2]! - p[i + 2]!, d = Math.hypot(dx, dy, dz) || 1e-4;
    if (push && d >= long) return;
    const k = ((d - long) / d) * 0.5;
    p[i]! += dx * k; p[i + 1]! += dy * k; p[i + 2]! += dz * k;
    p[j]! -= dx * k; p[j + 1]! -= dy * k; p[j + 2]! -= dz * k;
  }
  /** Moved aside, without gaining speed. */
  shift(x: number, z: number): void { for (let i = 0; i < HAT; i++) { this.p[i * 3]! += x; this.was[i * 3]! += x; this.p[i * 3 + 2]! += z; this.was[i * 3 + 2]! += z; } }
}
