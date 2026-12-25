import type { World } from '../core/World';
import { angleDelta, rotateToward, wrapAngle } from '../core/math';

/**
 * Rotates each head toward its target heading, capped by the turn rate.
 *
 * Heading only — position integration belongs to `bodyFollowSystem`, which advances the head
 * and resamples the body in one pass.
 *
 * Coffee and Ice scale the turn budget. Dizzy Bone mirrors the *requested* turn rather than the
 * input device, per SPEC §9: reversing at the sim layer means every control scheme, and every
 * bot, is affected identically.
 */
export function steeringSystem(world: World, dt: number): void {
  for (const dog of world.dogs.values()) {
    if (!dog.alive) continue;

    const maxDelta = world.config.turnRateRad * dog.mods.turnMult * dt;
    const target = dog.mods.controlsReversed
      ? wrapAngle(dog.heading - angleDelta(dog.heading, dog.targetHeading))
      : dog.targetHeading;
    dog.heading = rotateToward(dog.heading, target, maxDelta);
  }
}
