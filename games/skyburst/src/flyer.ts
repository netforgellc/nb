// How the drone flies: where it can go, how it drifts to a stop, and what a firework does to it. No drawing in here.
import { groundAt, inShed, SHED } from './land';
import type { Vec } from './sim';

/** Where it stands when nobody is flying it. */
export const PAD = { x: -2.6, z: 11.6 };
/** The edge of the world, for a drone. */
export const REACH = { side: 95, near: 48, far: -175, top: 140 };
const ROOF = SHED.floor + 4.6;
const smooth = (x: number, a: number, b: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
/** As low as it can go here: over the lake, the grass, the shed roof or the treetops. */
export function lowest(x: number, z: number): number {
  if (inShed(x, z, 0.7)) return ROOF;
  const trees = Math.max(smooth(Math.abs(x), 34, 42), smooth(z, 32, 39));
  return Math.max(0, groundAt(x, z)) + 0.6 + trees * 15;
}

export class Flyer {
  pos: Vec = [PAD.x, groundAt(PAD.x, PAD.z) + 0.6, PAD.z];
  vel: Vec = [0, 0, 0];
  /** 1 just after a knock, fading to 0 as it steadies itself. */
  shock = 0;
  private clock = 0;

  /** `want` is the speed asked for, in metres per second. With none, it slows down and hovers. */
  step(dt: number, want: Vec): void {
    this.clock += dt;
    this.shock *= Math.exp(-dt * 1.3);
    if (this.shock < 0.01) this.shock = 0;
    // A shaken drone is slow to do as it is told
    const ease = 1 - Math.exp(-dt * (2.4 - 1.6 * this.shock));
    const { pos, vel } = this;
    for (let i = 0; i < 3; i++) vel[i] += (want[i] - vel[i]) * ease;
    // Each direction on its own, so it slides along the shed instead of sticking to it
    for (const i of [0, 2]) {
      const to: Vec = [...pos];
      const [lo, hi] = i ? [REACH.far, REACH.near] : [-REACH.side, REACH.side];
      to[i] = Math.min(hi, Math.max(lo, pos[i] + vel[i] * dt));
      const wall = inShed(to[0], to[2], 0.7) && pos[1] < ROOF - 0.7 && !inShed(pos[0], pos[2], 0.7);
      if (wall || to[i] === lo || to[i] === hi) vel[i] = 0;
      if (!wall) pos[i] = to[i];
    }
    pos[1] = Math.min(REACH.top, pos[1] + vel[1] * dt);
    if (pos[1] === REACH.top) vel[1] = Math.min(0, vel[1]);
    const low = lowest(pos[0], pos[2]);
    if (pos[1] >= low) return;
    // Lifted over what is below it, quickly but not in one jump
    vel[1] = Math.max(0, vel[1]);
    pos[1] = Math.max(Math.max(0, groundAt(pos[0], pos[2])) + 0.35, pos[1] + (low - pos[1]) * (1 - Math.exp(-dt * 7)));
  }
  /** Something went off at `at`, and was felt up to `reach` metres away. Returns how hard it hit, 0 to 1. */
  knock(at: Vec, reach: number): number {
    const d = this.pos.map((p, i) => p - at[i]);
    const far = Math.hypot(...d);
    if (far >= reach) return 0;
    const hard = 0.35 + 0.65 * (1 - far / reach);
    for (let i = 0; i < 3; i++) this.vel[i] += ((far > 0.01 ? d[i] / far : i === 1 ? 1 : 0) + (i === 1 ? 0.2 : 0)) * hard * 15;
    this.shock = Math.min(1, this.shock + hard);
    return hard;
  }
  /** How far the picture is thrown about, in radians: nod and tilt. */
  get wobble(): [number, number] {
    const { clock: t, shock: k } = this;
    return [Math.sin(t * 15.1) * 0.16 * k + Math.sin(t * 8.3) * 0.1 * k, Math.sin(t * 12.7 + 1) * 0.34 * k];
  }
}
