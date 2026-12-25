/**
 * Arcade flight/ground integrator (SPEC §4.1, IMPLEMENTATION_PLAN M0).
 *
 * Momentum is the point: thrust accelerates, drag bleeds speed, and because
 * thrust is re-vectored instantly while velocity is not, hard reversals produce
 * visible drift. All constants come from `data/tuning.ts`.
 */

import { limit, type Vec2 } from '@/core/math';
import { BORDER, WORLD_SIZE } from '@/data/tuning';
import { BORDER_WIDTH } from '@/world/biomes';

export interface Body {
  position: Vec2;
  velocity: Vec2;
}

export interface ThrustProfile {
  /** Acceleration at full input, units/s^2. */
  thrust: number;
  /** Velocity fraction retained per second; applied as drag^dt. */
  drag: number;
  /** Speed ceiling, units/s. */
  maxSpeed: number;
}

/**
 * Integrates one fixed step. `direction` is expected pre-normalized; its
 * magnitude (0..1) scales thrust so partial analog input works unchanged.
 */
export function integrate(body: Body, direction: Vec2, profile: ThrustProfile, dt: number): void {
  body.velocity.x += direction.x * profile.thrust * dt;
  body.velocity.y += direction.y * profile.thrust * dt;

  // Exponential drag keeps deceleration frame-rate independent.
  const retained = Math.pow(profile.drag, dt);
  body.velocity.x *= retained;
  body.velocity.y *= retained;

  limit(body.velocity, profile.maxSpeed);

  body.position.x += body.velocity.x * dt;
  body.position.y += body.velocity.y * dt;
}

/**
 * Keeps a body inside the world square, killing inward velocity on contact so
 * it settles against the edge instead of grinding. M1 replaces the visual side
 * of this with the impassable border ring and "return to combat area" nudge.
 */
export function clampToWorld(body: Body, radius: number): void {
  const min = radius;
  const max = WORLD_SIZE - radius;

  if (body.position.x < min) {
    body.position.x = min;
    if (body.velocity.x < 0) body.velocity.x = 0;
  } else if (body.position.x > max) {
    body.position.x = max;
    if (body.velocity.x > 0) body.velocity.x = 0;
  }

  if (body.position.y < min) {
    body.position.y = min;
    if (body.velocity.y < 0) body.velocity.y = 0;
  } else if (body.position.y > max) {
    body.position.y = max;
    if (body.velocity.y > 0) body.velocity.y = 0;
  }
}


/**
 * Soft "return to combat area" push (SPEC §5). Inside the nudge band the body
 * is accelerated back toward the playfield, ramping up with depth so the edge
 * feels like a current rather than a wall. Returns true while nudging, so the
 * HUD can warn.
 */
export function applyBorderNudge(body: Body, dt: number): boolean {
  const band = BORDER_WIDTH + BORDER.nudgeMargin;
  let nudging = false;

  const push = (depth: number): number => {
    // depth is 0 at the band edge, 1 at the ocean ring.
    const ramp = Math.min(1, Math.max(0, depth / BORDER.nudgeMargin));
    return BORDER.nudgeAccel * ramp * dt;
  };

  if (body.position.x < band) {
    body.velocity.x += push(band - body.position.x);
    nudging = true;
  } else if (body.position.x > WORLD_SIZE - band) {
    body.velocity.x -= push(body.position.x - (WORLD_SIZE - band));
    nudging = true;
  }

  if (body.position.y < band) {
    body.velocity.y += push(band - body.position.y);
    nudging = true;
  } else if (body.position.y > WORLD_SIZE - band) {
    body.velocity.y -= push(body.position.y - (WORLD_SIZE - band));
    nudging = true;
  }

  return nudging;
}