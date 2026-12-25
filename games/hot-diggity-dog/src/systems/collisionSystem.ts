import type { World } from '../core/World';
import { despawnPickup } from '../core/World';
import type { Dog } from '../entities/Dog';
import { changeLength, growthFrom, isProtected } from '../entities/Dog';
import { FOOD_LENGTH, isFoodKind } from '../entities/Pickup';
import { circlesOverlap, distanceSquared } from '../core/math';
import { killDog } from './deathSystem';
import { awardKill, biteScore, registerBite } from './scoreSystem';
import { applyPowerUp } from './powerupSystem';

/**
 * Head-driven collision. Only heads run queries; bodies are passive occupancy.
 *
 * Order matters: pickups resolve before lethal checks so the last bite of a dog that dies
 * this step still counts. Self-collision is off by design (SPEC §3), so body queries skip
 * segments owned by the querying dog.
 */
export function collisionSystem(world: World): void {
  rebuildHashes(world);

  for (const dog of world.dogs.values()) {
    if (!dog.alive) continue;
    // Protection blocks dying, never eating: food sliding through your mouth reads as a bug.
    const untouchable = isProtected(world, dog);

    collectPickups(world, dog);
    if (!untouchable && resolveHeadContact(world, dog)) continue;
    if (!untouchable && resolveBodyContact(world, dog)) continue;
    resolveWall(world, dog, untouchable);
  }
}

function rebuildHashes(world: World): void {
  const { segmentHash, pickupHash } = world;
  segmentHash.clear();
  pickupHash.clear();

  for (const dog of world.dogs.values()) {
    if (!dog.alive) continue;
    for (let index = 0; index < dog.segmentCount; index += 1) {
      const x = dog.segments[index * 2];
      const y = dog.segments[index * 2 + 1];
      if (x === undefined || y === undefined) break;
      segmentHash.insert(x, y, dog.id, index);
    }
  }

  for (let index = 0; index < world.pickups.length; index += 1) {
    const pickup = world.pickups[index];
    if (pickup === undefined || !pickup.active) continue;
    pickupHash.insert(pickup.x, pickup.y, -1, index);
  }
}

/** Eats every pickup touching the head this step. */
function collectPickups(world: World, dog: Dog): void {
  const reach = dog.headRadius + world.config.bite.margin;
  const hits = world.pickupHash.query(dog.x, dog.y, reach);

  for (let hit = 0; hit < hits; hit += 1) {
    const index = world.pickupHash.tag(world.pickupHash.results[hit] ?? 0);
    const pickup = world.pickups[index];
    if (pickup === undefined || !pickup.active) continue;

    if (isFoodKind(pickup.kind)) {
      const gained = pickup.value > 0 ? pickup.value : FOOD_LENGTH[pickup.kind];
      const comboMult = registerBite(world, dog);
      changeLength(world.config, dog, growthFrom(world.config, dog.length, gained));
      dog.totalEaten += gained;
      // Pizza multiplies the score, not the length: the dog grows the same, it just banks more.
      const scored = biteScore(gained, dog.tier, comboMult * dog.mods.scoreMult);
      dog.score += scored;
      world.events.emit({
        type: 'bite',
        dogId: dog.id,
        kind: pickup.kind,
        lengthGained: gained,
        scored,
        comboMult,
      });
    } else {
      const outcome = applyPowerUp(world, dog, pickup.kind);
      world.events.emit({ type: 'powerUp', dogId: dog.id, kind: pickup.kind, outcome });
    }

    despawnPickup(world, index);
  }
}

/**
 * Head circles overlapping — a joust. Returns true when this dog died.
 *
 * Resolved before body contact and independently of the spatial hash, because a dog's neck
 * segments sit under its own head: at spawn, or any time segments bunch, the hash can surface
 * a body segment before the neck and a genuine head-on would resolve as head-into-body by
 * bucket order. Comparing heads directly makes the outcome depend on size, not iteration.
 * O(dogs²) with a 64-dog cap — a few hundred distance checks per step.
 */
function resolveHeadContact(world: World, dog: Dog): boolean {
  for (const other of world.dogs.values()) {
    if (other.id === dog.id || !other.alive) continue;
    if (isProtected(world, other)) continue;
    if (!circlesOverlap(dog.x, dog.y, dog.headRadius, other.x, other.y, other.headRadius)) {
      continue;
    }

    const loser = joustLoser(world, dog, other);
    if (loser === null) {
      killDog(world, dog, 'head', other.id);
      killDog(world, other, 'head', dog.id);
      return true;
    }
    const winner = loser.id === dog.id ? other : dog;
    killDog(world, loser, 'head', winner.id);
    awardKill(world, winner, loser);
    if (loser.id === dog.id) return true;
  }
  return false;
}

/** Head against a foreign body. Returns true when this dog died. */
function resolveBodyContact(world: World, dog: Dog): boolean {
  const { segmentHash } = world;
  const hits = segmentHash.query(dog.x, dog.y, dog.headRadius + largestBodyRadius(world));

  for (let hit = 0; hit < hits; hit += 1) {
    const item = segmentHash.results[hit] ?? 0;
    const ownerId = segmentHash.owner(item);
    // Self-collision is off by design (SPEC §3): you cannot die on your own body.
    if (ownerId === dog.id) continue;

    const other = world.dogs.get(ownerId);
    if (other === undefined || !other.alive) continue;
    if (world.time < other.invulnUntil) continue;

    const reach = dog.headRadius + other.bodyRadius;
    if (distanceSquared(dog.x, dog.y, segmentHash.x(item), segmentHash.y(item)) > reach * reach) {
      continue;
    }

    killDog(world, dog, 'body', other.id);
    awardKill(world, other, dog);
    return true;
  }
  return false;
}

/** The dog that loses a head-on hit, or null when both die. */
function joustLoser(world: World, a: Dog, b: Dog): Dog | null {
  if (a.tier !== b.tier) return a.tier < b.tier ? a : b;
  if (a.speed !== b.speed) return a.speed < b.speed ? a : b;
  const flip = world.rng.next();
  if (flip < 0.45) return a;
  if (flip < 0.9) return b;
  return null;
}

function largestBodyRadius(world: World): number {
  const tiers = world.config.tiers;
  const widest = tiers[tiers.length - 1];
  return widest?.bodyRadius ?? 0;
}

function resolveWall(world: World, dog: Dog, untouchable: boolean): void {
  const { arenaRadius, wallMode } = world.config;
  const limit = arenaRadius - dog.bodyRadius;
  const distanceFromCentre = Math.sqrt(dog.x * dog.x + dog.y * dog.y);
  if (distanceFromCentre <= limit) return;

  // A protected dog bounces: an "invincible" dog dying on the fence is a broken promise.
  if (wallMode === 'DEATH' && !untouchable) {
    killDog(world, dog, 'wall', dog.id);
    return;
  }

  // BOUNCE: reflect the heading about the inward normal and pull back inside the ring.
  const normalX = dog.x / distanceFromCentre;
  const normalY = dog.y / distanceFromCentre;
  const dirX = Math.cos(dog.heading);
  const dirY = Math.sin(dog.heading);
  const projection = dirX * normalX + dirY * normalY;
  const reflectedX = dirX - 2 * projection * normalX;
  const reflectedY = dirY - 2 * projection * normalY;

  dog.heading = Math.atan2(reflectedY, reflectedX);
  dog.targetHeading = dog.heading;
  dog.x = normalX * limit;
  dog.y = normalY * limit;
  world.events.emit({ type: 'wallBounce', dogId: dog.id });
}
