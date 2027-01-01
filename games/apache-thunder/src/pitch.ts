import { clamp, ease, mix, smooth } from './util';

const deg = Math.PI / 180;
const low = -22 * deg,
  high = 15 * deg;
const trim = -5 * deg;

/** Angles are relative to the horizon. Only the optics can look beneath the nose. */
export class Pitch {
  private body = trim;
  private demand = trim;
  private motion = 0;
  private idle = 0;
  private release = trim;
  private optic = trim;

  reset(angle: number) {
    this.body = this.demand = this.optic = angle;
    this.motion = this.idle = 0;
  }
  get nose() {
    return clamp(this.body + this.motion, low, high);
  }
  get sight() {
    return clamp(this.demand + this.motion, this.nose - 8 * deg, this.nose + 10 * deg);
  }
  get sensor() {
    return this.optic;
  }
  enter() {
    this.optic = this.sight;
    this.idle = 0;
  }
  kick(rad: number) {
    this.idle = 0;
    this.demand = clamp(this.demand + rad, low, high);
    this.optic = clamp(this.optic + rad * 0.35, -85 * deg, 25 * deg);
  }
  move(delta: number, zoom: boolean) {
    this.idle = 0;
    if (zoom) this.optic = clamp(this.optic + delta, -85 * deg, 25 * deg);
    else if (delta) this.demand = clamp(this.sight + delta, this.nose - 8 * deg, this.nose + 10 * deg) - this.motion;
  }
  step(dt: number, speed: number, acceleration: number, busy: boolean, hold: boolean, reduced: boolean) {
    if (busy || hold) this.idle = 0;
    else this.idle += dt;
    if (this.idle <= 4) this.release = this.demand;
    else this.demand = mix(this.release, trim, smooth(4, 6, this.idle));
    if (hold) return;
    const dip = clamp(-0.09 * speed - 0.32 * acceleration, -9, 6) * deg;
    this.motion = mix(this.motion, reduced ? dip * 0.35 : dip, ease(7, dt));
    this.body = mix(this.body, clamp(this.demand, low, high), ease(13, dt));
  }

  // A bank tilts the sight's travel across the glass. Keep the shot and reticle together above the hood.
  throughGlass(yawDelta: number, roll: number) {
    const sn = Math.sin(this.nose),
      cs = Math.cos(this.nose);
    const c = Math.cos(yawDelta),
      side = Math.sin(yawDelta) * Math.tan(roll);
    const edge = (a: number) => {
      const k = Math.tan(a * deg) / Math.cos(roll);
      return Math.atan2(c * (sn + k * cs) - side, cs - k * sn);
    };
    return clamp(this.sight, edge(-8), edge(16));
  }
}
