/**
 * Arcade AI: state machine, steering, and fire control (SPEC §6.3).
 *
 * The brain holds decisions and timers; the owning entity applies the results to
 * its own movement so terrain rules (land/water/air) stay with the entity.
 *
 * States: idle/patrol -> alerted -> engaging -> fleeing -> dead.
 */

import { vec2, type Vec2 } from '@/core/math';
import type { Rng } from '@/core/rng';

export const AiState = {
  Patrol: 'Patrol',
  Alerted: 'Alerted',
  Engaging: 'Engaging',
  Fleeing: 'Fleeing',
} as const;

export type AiState = (typeof AiState)[keyof typeof AiState];

/** Seconds spent orienting before opening fire. */
const ALERT_DELAY = 0.55;

/** Health fraction below which a unit disengages. */
const FLEE_HEALTH = 0.22;

/** Distance a patrol waypoint is picked within. */
const PATROL_RADIUS = 620;

/** How close counts as reaching a waypoint. */
const WAYPOINT_REACHED = 90;

export interface AiInputs {
  /** Own position. */
  self: Vec2;
  /** Player position, or null when the player is gone. */
  target: Vec2 | null;
  /** Player velocity, for lead computation. */
  targetVelocity: Vec2;
  /** Distance at which this unit notices the player unaided. */
  sensorRange: number;
  /** True when an alarm covers this unit's position. */
  alerted: boolean;
  /** Current health fraction in [0,1]. */
  health: number;
  /** True when the unit is capable of fleeing (infantry hold ground). */
  canFlee: boolean;
}

export interface AiOutput {
  state: AiState;
  /** Direction the unit should move, zero length when holding position. */
  readonly move: Vec2;
  /** Bearing the unit should face/aim, or null to keep current facing. */
  aim: number | null;
  /** True when the unit may pull the trigger this step. */
  mayFire: boolean;
}

export class AiBrain {
  private state: AiState = AiState.Patrol;
  private alertTimer = 0;
  private readonly waypoint: Vec2 = vec2();
  private hasWaypoint = false;

  private readonly output: AiOutput = {
    state: AiState.Patrol,
    move: vec2(),
    aim: null,
    mayFire: false,
  };

  constructor(
    private readonly rng: Rng,
    private readonly home: Vec2,
  ) {}

  get currentState(): AiState {
    return this.state;
  }

  /**
   * Advances the state machine. `standoff` is the preferred engagement range;
   * the unit closes to it and then holds.
   */
  think(inputs: AiInputs, standoff: number, dt: number): AiOutput {
    const out = this.output;
    out.move.x = 0;
    out.move.y = 0;
    out.aim = null;
    out.mayFire = false;

    const distance = inputs.target
      ? Math.hypot(inputs.target.x - inputs.self.x, inputs.target.y - inputs.self.y)
      : Number.POSITIVE_INFINITY;

    const sees = inputs.target !== null && (distance <= inputs.sensorRange || inputs.alerted);

    // Wounded units break contact rather than trading to the death.
    if (inputs.canFlee && inputs.health <= FLEE_HEALTH && sees) {
      this.state = AiState.Fleeing;
    } else if (!sees) {
      this.state = AiState.Patrol;
      this.alertTimer = 0;
    } else if (this.state === AiState.Patrol) {
      this.state = AiState.Alerted;
      this.alertTimer = ALERT_DELAY;
    } else if (this.state === AiState.Alerted) {
      this.alertTimer -= dt;
      if (this.alertTimer <= 0) this.state = AiState.Engaging;
    } else if (this.state === AiState.Fleeing && inputs.health > FLEE_HEALTH) {
      this.state = AiState.Engaging;
    }

    out.state = this.state;

    switch (this.state) {
      case AiState.Patrol:
        this.patrol(inputs.self, out);
        break;

      case AiState.Alerted:
        // Turn toward the threat but hold fire until oriented.
        if (inputs.target) out.aim = bearing(inputs.self, inputs.target);
        break;

      case AiState.Engaging:
        if (inputs.target) {
          out.aim = bearing(inputs.self, inputs.target);
          out.mayFire = true;
          // Close the gap, or back off if uncomfortably close.
          if (distance > standoff * 1.1) {
            direction(inputs.self, inputs.target, out.move);
          } else if (distance < standoff * 0.65) {
            direction(inputs.target, inputs.self, out.move);
          }
        }
        break;

      case AiState.Fleeing:
        if (inputs.target) {
          direction(inputs.target, inputs.self, out.move);
          out.aim = bearing(inputs.self, inputs.target);
        }
        break;
    }

    return out;
  }

  /** Wanders between waypoints near the unit's spawn point. */
  private patrol(self: Vec2, out: AiOutput): void {
    if (!this.hasWaypoint || Math.hypot(this.waypoint.x - self.x, this.waypoint.y - self.y) < WAYPOINT_REACHED) {
      const angle = this.rng.angle();
      const radius = this.rng.range(PATROL_RADIUS * 0.3, PATROL_RADIUS);
      this.waypoint.x = this.home.x + Math.sin(angle) * radius;
      this.waypoint.y = this.home.y - Math.cos(angle) * radius;
      this.hasWaypoint = true;
    }

    direction(self, this.waypoint, out.move);
    out.aim = bearing(self, this.waypoint);
  }

  /** Forces a waypoint reroll, e.g. after being blocked by terrain. */
  repath(): void {
    this.hasWaypoint = false;
  }
}

function bearing(from: Vec2, to: Vec2): number {
  return Math.atan2(to.x - from.x, -(to.y - from.y));
}

/** Writes the unit direction from `from` toward `to` into `out`. */
function direction(from: Vec2, to: Vec2, out: Vec2): void {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  if (length < 1e-4) {
    out.x = 0;
    out.y = 0;
    return;
  }
  out.x = dx / length;
  out.y = dy / length;
}

/**
 * Intercept bearing for a projectile of `speed` against a target moving at
 * `targetVelocity` (SPEC §6.3 "AA/SAM lead the target").
 *
 * Solves the quadratic for time-to-intercept and aims at the predicted point.
 * Falls back to a direct bearing when no positive solution exists.
 */
export function leadBearing(
  from: Vec2,
  target: Vec2,
  targetVelocity: Vec2,
  projectileSpeed: number,
): number {
  const dx = target.x - from.x;
  const dy = target.y - from.y;

  const a = targetVelocity.x * targetVelocity.x + targetVelocity.y * targetVelocity.y - projectileSpeed * projectileSpeed;
  const b = 2 * (dx * targetVelocity.x + dy * targetVelocity.y);
  const c = dx * dx + dy * dy;

  let time = 0;
  if (Math.abs(a) < 1e-6) {
    if (Math.abs(b) > 1e-6) time = -c / b;
  } else {
    const discriminant = b * b - 4 * a * c;
    if (discriminant >= 0) {
      const root = Math.sqrt(discriminant);
      const t1 = (-b + root) / (2 * a);
      const t2 = (-b - root) / (2 * a);
      // Prefer the earliest positive intercept.
      const candidates = [t1, t2].filter((t) => t > 0);
      if (candidates.length > 0) time = Math.min(...candidates);
    }
  }

  if (time <= 0) return Math.atan2(dx, -dy);

  const predictedX = target.x + targetVelocity.x * time;
  const predictedY = target.y + targetVelocity.y * time;
  return Math.atan2(predictedX - from.x, -(predictedY - from.y));
}

/**
 * Separation nudge so a group does not collapse into one sprite.
 * Adds a small push away from each neighbour within `radius`.
 */
export function applySeparation(
  self: Vec2,
  neighbours: readonly { position: Vec2 }[],
  radius: number,
  move: Vec2,
): void {
  let pushX = 0;
  let pushY = 0;

  for (const neighbour of neighbours) {
    if (neighbour.position === self) continue;
    const dx = self.x - neighbour.position.x;
    const dy = self.y - neighbour.position.y;
    const distanceSq = dx * dx + dy * dy;
    if (distanceSq > radius * radius || distanceSq < 1e-6) continue;
    const distance = Math.sqrt(distanceSq);
    const strength = 1 - distance / radius;
    pushX += (dx / distance) * strength;
    pushY += (dy / distance) * strength;
  }

  if (pushX === 0 && pushY === 0) return;

  move.x += pushX * 0.8;
  move.y += pushY * 0.8;
  const length = Math.hypot(move.x, move.y);
  if (length > 1) {
    move.x /= length;
    move.y /= length;
  }
}
