import type { ModeConfig } from '../config/modes';
import type { World } from '../core/World';
import { spawnPickup } from '../core/World';
import { POWER_UP_KINDS, POWER_UPS } from '../entities/Effect';
import type { PickupKind, PowerUpKind } from '../entities/Pickup';

/**
 * Spawn weights for power-ups.
 *
 * Positives are commoner than negatives: hazards are a spice, not the main course, and a field
 * where half the pickups punish you teaches players to stop grabbing things.
 */
const POWER_UP_WEIGHTS: Record<PowerUpKind, number> = {
  watermelon: 14,
  pizza: 12,
  bacon: 10,
  star: 5,
  coffee: 10,
  mustard: 8,
  chili: 9,
  ice: 8,
  rotten: 7,
  bone: 6,
  vacuum: 5,
};

/**
 * Keeps the arena stocked.
 *
 * Food is held near a density target rather than a flat count, so an arena that grows keeps the
 * same feel. Refill is rate-limited so a mass death does not instantly re-carpet the field, and
 * every spawn keeps clear of living heads so nothing materializes into a dog's mouth.
 */
export function spawnSystem(world: World, dt: number, mode: ModeConfig): void {
  refillFood(world, dt, foodTarget(world, mode));
  maybeSpawnPowerUp(world, mode);
}

/**
 * Fill the field to its target immediately.
 *
 * Called once at round start: the per-step refill is deliberately slow so a mass death does not
 * re-carpet the arena, but that same rate would leave a fresh round looking abandoned for
 * minutes. Prefill is the one place a bulk fill is correct.
 */
export function prefillField(world: World, mode: ModeConfig): void {
  const target = foodTarget(world, mode);
  for (let index = 0; index < target; index += 1) {
    spawnFood(world);
  }

  const budget = Math.round(world.config.spawn.powerUpBudget * mode.powerUpMult);
  for (let index = 0; index < budget; index += 1) {
    const kind = pickWeighted(world);
    const point = findSpawnPoint(world, !POWER_UPS[kind].positive);
    if (point !== null) spawnPickup(world, { kind, x: point.x, y: point.y, value: 0 });
  }
}

function foodTarget(world: World, mode: ModeConfig): number {
  const { arenaRadius, spawn } = world.config;
  const area = Math.PI * arenaRadius * arenaRadius;
  return Math.round((spawn.foodDensity * area * mode.foodDensityMult) / 1_000_000);
}

function refillFood(world: World, dt: number, target: number): void {
  const active = activeFoodCount(world);
  if (active >= target) return;

  world.refillCredit += world.config.spawn.refillPerSec * dt;
  const allowance = Math.min(Math.floor(world.refillCredit), target - active);
  if (allowance <= 0) return;
  world.refillCredit -= allowance;

  for (let index = 0; index < allowance; index += 1) {
    spawnFood(world);
  }
}

/** Spawn one weighted food item, or return false when no safe point was found. */
function spawnFood(world: World): boolean {
  const point = findSpawnPoint(world, false);
  if (point === null) return false;

  const roll = world.rng.next();
  const kind: PickupKind =
    roll < world.config.spawn.goldenChance && countGolden(world) < world.config.spawn.goldenMax
      ? 'golden'
      : roll < world.config.spawn.goldenChance + world.config.spawn.bigDogChance
        ? 'bigdog'
        : 'hotdog';
  const pickup = spawnPickup(world, { kind, x: point.x, y: point.y, value: 0 });
  if (kind === 'golden') {
    world.events.emit({ type: 'goldenSpawn', pickupId: pickup.id, x: point.x, y: point.y });
  }
  return true;
}

function maybeSpawnPowerUp(world: World, mode: ModeConfig): void {
  if (world.time < world.nextPowerUpAt) return;

  const { spawn } = world.config;
  // Exponential gaps around the configured mean: a Poisson process, so power-ups feel found
  // rather than scheduled.
  const gap = -Math.log(1 - world.rng.next()) * (spawn.powerUpInterval / mode.powerUpMult);
  world.nextPowerUpAt = world.time + gap;

  const budget = Math.round(spawn.powerUpBudget * mode.powerUpMult);
  if (countPowerUps(world) >= budget) return;

  const kind = pickWeighted(world);
  const point = findSpawnPoint(world, !POWER_UPS[kind].positive);
  if (point === null) return;

  spawnPickup(world, { kind, x: point.x, y: point.y, value: 0 });
}

function pickWeighted(world: World): PowerUpKind {
  let total = 0;
  for (const kind of POWER_UP_KINDS) total += POWER_UP_WEIGHTS[kind];

  let roll = world.rng.next() * total;
  for (const kind of POWER_UP_KINDS) {
    roll -= POWER_UP_WEIGHTS[kind];
    if (roll <= 0) return kind;
  }
  return 'watermelon';
}

function countGolden(world: World): number {
  let count = 0;
  for (const pickup of world.pickups) if (pickup.active && pickup.kind === 'golden') count += 1;
  return count;
}

function countPowerUps(world: World): number {
  let count = 0;
  for (const pickup of world.pickups) {
    if (!pickup.active) continue;
    if (Object.hasOwn(POWER_UPS, pickup.kind)) count += 1;
  }
  return count;
}

function activeFoodCount(world: World): number {
  let count = 0;
  for (const pickup of world.pickups) {
    if (!pickup.active) continue;
    if (!Object.hasOwn(POWER_UPS, pickup.kind)) count += 1;
  }
  return count;
}

/**
 * A point clear of every living head.
 *
 * Debuffs additionally respect the respawn-safe radius, so a dog that just came back cannot be
 * punished before it has moved (SPEC §4).
 */
function findSpawnPoint(world: World, isDebuff: boolean): { x: number; y: number } | null {
  const { spawn, arenaRadius } = world.config;
  const clearance = isDebuff ? spawn.safeRadius : spawn.clearance;

  for (let attempt = 0; attempt < 8; attempt += 1) {
    // Square-root radius keeps density even instead of clumping at the centre.
    const distance = Math.sqrt(world.rng.next()) * arenaRadius * 0.94;
    const angle = world.rng.next() * Math.PI * 2;
    const x = Math.cos(angle) * distance;
    const y = Math.sin(angle) * distance;

    let blocked = false;
    for (const dog of world.dogs.values()) {
      if (!dog.alive) continue;
      if (Math.hypot(dog.x - x, dog.y - y) < clearance) {
        blocked = true;
        break;
      }
    }
    if (!blocked) return { x, y };
  }
  return null;
}
