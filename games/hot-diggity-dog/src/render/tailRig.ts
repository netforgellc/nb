import { clamp, wrapAngle } from '../core/math';

/**
 * Tail asset contract, measured from `art/src/dog/tail.svg` (48×48).
 *
 * The narrow open edge is the attachment seam. The path leaves that seam, curls toward the
 * upper-right, and rounds over at the authored tip. The sprite is anchored at the seam centre so
 * rotation and wag happen at the dog's body—not around the image centre or tip.
 */
export const TAIL_BASE_ANCHOR = { x: 13 / 48, y: 39 / 48 } as const;
export const TAIL_ART_AXIS = Math.atan2(12 - 39, 38 - 13);

/** Base sits slightly inside the rear circle; visible length is 90% of body girth. */
const BASE_REACH_GIRTH = 0.4;
const VISIBLE_LENGTH_GIRTH = 0.9;
const TAIL_CONTENT_LENGTH = 42;

export interface TailPose {
  baseX: number;
  baseY: number;
  rotation: number;
  scale: number;
  outwardX: number;
  outwardY: number;
}

/**
 * Place the tail from the last two rendered body-segment centres.
 *
 * `towardHead` is the preceding segment; rear - towardHead is therefore the true local outward
 * spine direction even while the dog turns. A collapsed young body falls back to -heading.
 */
export function computeTailPose(
  rearX: number,
  rearY: number,
  towardHeadX: number,
  towardHeadY: number,
  heading: number,
  girth: number,
  wagAngle: number,
): TailPose {
  const dx = rearX - towardHeadX;
  const dy = rearY - towardHeadY;
  const length = Math.hypot(dx, dy);
  const outwardX = length > 1e-4 ? dx / length : -Math.cos(heading);
  const outwardY = length > 1e-4 ? dy / length : -Math.sin(heading);
  const outwardAngle = Math.atan2(outwardY, outwardX);

  return {
    baseX: rearX + outwardX * girth * BASE_REACH_GIRTH,
    baseY: rearY + outwardY * girth * BASE_REACH_GIRTH,
    rotation: wrapAngle(outwardAngle - TAIL_ART_AXIS + wagAngle),
    scale: (girth * VISIBLE_LENGTH_GIRTH) / TAIL_CONTENT_LENGTH,
    outwardX,
    outwardY,
  };
}

export interface TailWagState {
  angle: number;
  velocity: number;
  side: -1 | 1;
  sideElapsed: number;
}

export function createTailWagState(): TailWagState {
  return { angle: 0, velocity: 0, side: 1, sideElapsed: 0 };
}

/**
 * Advance a slow, under-damped tail spring.
 *
 * The target alternates sides every 0.9–1.55 seconds: a full excited wag takes ~1.8 seconds and
 * a calm wag ~3.1 seconds. The spring eases toward each side rather than tracing a mechanical
 * sine wave. Eating increases amplitude/cadence briefly; turning adds only a small amplitude
 * bias and never makes the wag run faster.
 */
export function stepTailWag(
  state: TailWagState,
  dt: number,
  sinceBite: number,
  turnEffort: number,
): number {
  const step = Math.min(Math.max(dt, 0), 0.05);
  const excitement = Math.exp(-Math.max(0, sinceBite) * 1.5);
  const halfPeriod = 1.55 - excitement * 0.65;

  state.sideElapsed += step;
  while (state.sideElapsed >= halfPeriod) {
    state.sideElapsed -= halfPeriod;
    state.side = state.side === 1 ? -1 : 1;
  }

  const turn = Math.min(1, Math.abs(turnEffort));
  const amplitude = 0.12 + excitement * 0.24 + turn * 0.05;
  const target = state.side * amplitude;
  const frequency = 4.2 + excitement * 1.4;
  const dampingRatio = 0.82;
  const acceleration =
    (target - state.angle) * frequency * frequency -
    state.velocity * (2 * dampingRatio * frequency);

  state.velocity += acceleration * step;
  state.angle += state.velocity * step;
  state.angle = clamp(state.angle, -amplitude * 1.15, amplitude * 1.15);
  return state.angle;
}
