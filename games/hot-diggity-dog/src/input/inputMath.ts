/**
 * Pure input geometry, shared by every adapter.
 *
 * Kept free of DOM types so the mapping is unit-testable — touch and gamepad paths get the
 * same coverage as mouse without a browser.
 */

export interface StickVector {
  x: number;
  y: number;
  /** 0 inside the deadzone, ramping to 1 at `maxRadius`. */
  magnitude: number;
}

/** Heading from a screen-space offset. Screen Y grows downward, matching world Y. */
export function headingFromOffset(dx: number, dy: number): number | null {
  if (dx === 0 && dy === 0) return null;
  return Math.atan2(dy, dx);
}

/**
 * Normalized stick from a drag, with a deadzone.
 *
 * The deadzone is subtracted rather than clipped, so magnitude ramps from 0 at the edge of
 * the deadzone instead of jumping straight to a usable value.
 */
export function stickFromDrag(
  originX: number,
  originY: number,
  currentX: number,
  currentY: number,
  deadzone: number,
  maxRadius: number,
): StickVector {
  const dx = currentX - originX;
  const dy = currentY - originY;
  const length = Math.hypot(dx, dy);
  if (length <= deadzone || length === 0) return { x: 0, y: 0, magnitude: 0 };

  const usable = Math.max(maxRadius - deadzone, 1e-6);
  const magnitude = Math.min(1, (length - deadzone) / usable);
  return { x: dx / length, y: dy / length, magnitude };
}

export interface DirectionKeys {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
}

/** Heading from held direction keys, or null when they cancel out. */
export function headingFromKeys(keys: DirectionKeys): number | null {
  const x = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  const y = (keys.down ? 1 : 0) - (keys.up ? 1 : 0);
  return headingFromOffset(x, y);
}
