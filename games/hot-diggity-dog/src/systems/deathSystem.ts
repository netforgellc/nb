import type { DeathCause } from '../core/events';
import type { World } from '../core/World';
import { clampToArena, spawnPickup } from '../core/World';
import type { Dog } from '../entities/Dog';

/**
 * Kills a dog and scatters its mass back into the arena.
 *
 * `foodDropRatio` of its length returns as pickups spread along the body path, so a kill
 * leaves a harvestable trail rather than deleting the length from the round. Bot respawn
 * scheduling lands with the spawner in P4; here the dog simply stops being alive.
 */
export function killDog(world: World, dog: Dog, cause: DeathCause, killerId: number): number {
  if (!dog.alive) return 0;
  dog.alive = false;
  dog.boosting = false;
  dog.boostHeld = false;

  const drops = Math.floor(dog.length * world.config.foodDropRatio);
  const spread = dog.bodyRadius * 0.6;

  for (let index = 0; index < drops; index += 1) {
    // Spread the drops evenly along the body rather than piling them on the corpse.
    const segment = dog.segmentCount > 0 ? Math.floor((index / drops) * dog.segmentCount) : 0;
    const baseX = dog.segments[segment * 2] ?? dog.x;
    const baseY = dog.segments[segment * 2 + 1] ?? dog.y;
    const pickup = spawnPickup(world, {
      kind: 'scatter',
      x: baseX + world.rng.spread(spread),
      y: baseY + world.rng.spread(spread),
      value: 1,
      ownerTint: dog.id,
    });
    clampToArena(world, pickup);
  }

  world.events.emit({ type: 'death', dogId: dog.id, killerId, cause, scattered: drops });
  return drops;
}
