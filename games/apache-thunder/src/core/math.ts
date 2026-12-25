/**
 * Pure math helpers. No engine or Pixi imports — safe to use anywhere.
 *
 * Angle convention (matches art authoring, see ART_REQUEST.md §0):
 * 0 rad points UP / north. Positive rotation is clockwise (screen-space, Y down).
 */

export const TAU = Math.PI * 2;

export interface Vec2 {
  x: number;
  y: number;
}

export function vec2(x = 0, y = 0): Vec2 {
  return { x, y };
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Frame-rate independent exponential smoothing factor. */
export function damp(rate: number, dt: number): number {
  return 1 - Math.exp(-rate * dt);
}

export function distanceSq(a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return dx * dx + dy * dy;
}

/** Normalizes in place. Zero-length vectors are left untouched. */
export function normalize(v: Vec2): Vec2 {
  const len = Math.hypot(v.x, v.y);
  if (len > 1e-6) {
    v.x /= len;
    v.y /= len;
  }
  return v;
}

/** Clamps magnitude in place. */
export function limit(v: Vec2, max: number): Vec2 {
  const lenSq = v.x * v.x + v.y * v.y;
  if (lenSq > max * max && lenSq > 1e-12) {
    const scale = max / Math.sqrt(lenSq);
    v.x *= scale;
    v.y *= scale;
  }
  return v;
}

/**
 * Angle of a direction vector in the game's convention (0 = up, CW positive).
 * Note the deliberate `atan2(x, -y)` argument order.
 */
export function angleOf(v: Vec2): number {
  return Math.atan2(v.x, -v.y);
}

/** Unit vector for an angle in the game's convention. */
export function fromAngle(angle: number, out: Vec2 = vec2()): Vec2 {
  out.x = Math.sin(angle);
  out.y = -Math.cos(angle);
  return out;
}

export function angleTo(from: Vec2, to: Vec2): number {
  return Math.atan2(to.x - from.x, -(to.y - from.y));
}

/** Wraps an angle to (-PI, PI]. */
export function wrapAngle(a: number): number {
  let r = (a + Math.PI) % TAU;
  if (r <= 0) r += TAU;
  return r - Math.PI;
}

/** Rotates `current` toward `target` by at most `maxStep` radians. */
export function rotateToward(current: number, target: number, maxStep: number): number {
  const delta = wrapAngle(target - current);
  if (Math.abs(delta) <= maxStep) return wrapAngle(target);
  return wrapAngle(current + Math.sign(delta) * maxStep);
}

export interface Aabb {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function aabbOverlap(a: Aabb, b: Aabb): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function circleOverlap(a: Vec2, ar: number, b: Vec2, br: number): boolean {
  const r = ar + br;
  return distanceSq(a, b) <= r * r;
}
