import type { Dog } from '../entities/Dog';
import { changeLength } from '../entities/Dog';
import type { World } from '../core/World';
import { spawnPickup } from '../core/World';
import { tierStats } from '../config/GameConfig';

/**
 * Resolves boost state and this step's speed.
 *
 * Boosting trades length for pace: drained segments are dropped behind the tail as food, so
 * a chase feeds the arena instead of deleting mass (SPEC §7). A dog at or below
 * `minBoostLength` cannot boost, which stops a small dog from vanishing.
 */
export function boostSystem(world: World, dt: number): void {
  const { config } = world;

  for (const dog of world.dogs.values()) {
    if (!dog.alive) continue;

    dog.boosting = dog.boostHeld && dog.length > config.minBoostLength;
    const speedMult = tierStats(config, dog.tier).speedMult;
    // Effect multipliers stack with tier and boost: Watermelon on a boosting tier-1 dog really
    // is the fastest thing in the arena, and Chili really does make a tier-6 dog a sitting duck.
    dog.speed =
      config.baseSpeed *
      speedMult *
      dog.mods.speedMult *
      slickPenalty(world, dog) *
      (dog.boosting ? config.boostMult : 1);

    // Debt carries across releases. Zeroing it would let a tapped boost drain length that never
    // reappears as food, quietly leaking mass out of the round.
    if (!dog.boosting) continue;

    changeLength(config, dog, -config.boostCostPerSec * dt);
    dog.boostDebt += config.boostCostPerSec * dt;

    while (dog.boostDebt >= 1) {
      dog.boostDebt -= 1;
      const tailIndex = Math.max(0, dog.segmentCount - 1);
      const dropX = dog.segments[tailIndex * 2] ?? dog.x;
      const dropY = dog.segments[tailIndex * 2 + 1] ?? dog.y;
      const pickup = spawnPickup(world, {
        kind: 'scatter',
        x: dropX + world.rng.spread(dog.bodyRadius * 0.5),
        y: dropY + world.rng.spread(dog.bodyRadius * 0.5),
        value: 1,
        ownerTint: dog.id,
      });
      world.events.emit({ type: 'boostDrop', dogId: dog.id, pickupId: pickup.id });
    }
  }
}

/**
 * Speed penalty from crossing someone else's mustard.
 *
 * Contact starts a short lingering slow rather than applying only while a head is inside the
 * decal — the SPEC says dogs that cross it are slowed. The owner is immune, so the trail shapes
 * a chase without trapping the dog that laid it.
 */
function slickPenalty(world: World, dog: Dog): number {
  const { radius, speedMult, duration } = world.config.slick;
  const reach = radius + dog.bodyRadius;

  for (const slick of world.slicks) {
    if (slick.ownerId === dog.id) continue;
    const dx = slick.x - dog.x;
    const dy = slick.y - dog.y;
    if (dx * dx + dy * dy <= reach * reach) {
      dog.slickSlowUntil = Math.max(dog.slickSlowUntil, world.time + duration);
      break;
    }
  }
  return world.time < dog.slickSlowUntil ? speedMult : 1;
}
