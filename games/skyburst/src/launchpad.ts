// Where the mortar stands and where it points. The bench uses this to predict a flight.
import { pathAt, SHELL_DRAG, fly, type ShellDesign, type Vec } from './sim';
import { groundAt } from './land';

const TILT = 0.5;
export const AIM: Vec = [0, Math.cos(TILT), -Math.sin(TILT)];
export const SPOT: Vec = [2.5, groundAt(2.5, 8), 8];
export const MOUTH: Vec = [SPOT[0], SPOT[1] + 0.12 + 0.92 * AIM[1], SPOT[2] + 0.92 * AIM[2]];
export { TILT };

export interface Forecast {
  /** [distance out over the lake, height], in metres. */
  path: [number, number][];
  height: number;
  when: 'rising' | 'top' | 'falling' | 'lake' | 'ground';
}
export function forecast(design: ShellDesign): Forecast {
  const f = fly(design, MOUTH, AIM, 1, groundAt);
  const last = f.lands?.time ?? f.fuse;
  const path: [number, number][] = [];
  for (let i = 0; i <= 40; i++) {
    const p = pathAt(f.start, f.velocity, SHELL_DRAG, (last * i) / 40);
    path.push([MOUTH[2] - p[2], p[1]]);
  }
  const height = path[40][1];
  if (f.lands) return { path, height, when: f.lands.wet ? 'lake' : 'ground' };
  const climb = (pathAt(f.start, f.velocity, SHELL_DRAG, last)[1] - pathAt(f.start, f.velocity, SHELL_DRAG, last - 0.1)[1]) / 0.1;
  return { path, height, when: climb > 9 ? 'rising' : climb < -9 ? 'falling' : 'top' };
}
