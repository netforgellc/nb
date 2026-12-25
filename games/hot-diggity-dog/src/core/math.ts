/** Allocation-free scalar math for the simulation. No `Math.random`, no wall-clock. */

export const TAU = Math.PI * 2;

export interface Vec2 {
  x: number;
  y: number;
}

export function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Normalize to (-PI, PI]. */
export function wrapAngle(angle: number): number {
  let wrapped = angle % TAU;
  if (wrapped <= -Math.PI) wrapped += TAU;
  else if (wrapped > Math.PI) wrapped -= TAU;
  return wrapped;
}

/** Shortest signed rotation from `from` to `to`, in (-PI, PI]. */
export function angleDelta(from: number, to: number): number {
  return wrapAngle(to - from);
}

/** Rotate `current` toward `target` by at most `maxDelta` radians. */
export function rotateToward(current: number, target: number, maxDelta: number): number {
  const delta = angleDelta(current, target);
  if (delta > maxDelta) return wrapAngle(current + maxDelta);
  if (delta < -maxDelta) return wrapAngle(current - maxDelta);
  return wrapAngle(target);
}

export function distanceSquared(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

/** True when two circles overlap. Squared compare keeps sqrt off the collision path. */
export function circlesOverlap(
  ax: number,
  ay: number,
  ar: number,
  bx: number,
  by: number,
  br: number,
): boolean {
  const reach = ar + br;
  return distanceSquared(ax, ay, bx, by) <= reach * reach;
}
