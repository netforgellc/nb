import type { GameConfig } from '../config/GameConfig';
import { DEFAULT_CONFIG } from '../config/GameConfig';
import type { Dog, DogSpawn } from '../entities/Dog';
import { createDog } from '../entities/Dog';
import type { Pickup, PickupKind } from '../entities/Pickup';
import type { Slick } from '../entities/Slick';
import { EventBus } from './events';
import type { Rng } from './rng';
import { createRng } from './rng';
import { SpatialHash } from './spatialHash';

export interface World {
  /** Simulated seconds. Advances by exactly one fixed step at a time. */
  time: number;
  tick: number;
  seed: number;
  rng: Rng;
  config: GameConfig;
  dogs: Map<number, Dog>;
  /** Dense store; inactive entries are reused via `freePickups`. */
  pickups: Pickup[];
  freePickups: number[];
  segmentHash: SpatialHash;
  pickupHash: SpatialHash;
  events: EventBus;
  nextDogId: number;
  nextPickupId: number;
  /** Mustard slicks; expired entries are swap-removed. */
  slicks: Slick[];
  /** Fractional food-refill credit carried between steps. */
  refillCredit: number;
  /** Sim time of the next power-up spawn attempt. */
  nextPowerUpAt: number;
}

export interface PickupSpawn {
  kind: PickupKind;
  x: number;
  y: number;
  value: number;
  ownerTint?: number;
}

const MAX_DOGS = 64;
/** Field cap for mustard slicks, so a long trail cannot grow without bound. */
const MAX_SLICKS = 240;

export function createWorld(seed: number, config: GameConfig = DEFAULT_CONFIG): World {
  const segmentCapacity = MAX_DOGS * config.maxLength;
  return {
    time: 0,
    tick: 0,
    seed,
    rng: createRng(seed),
    config,
    dogs: new Map(),
    pickups: [],
    freePickups: [],
    segmentHash: new SpatialHash(
      config.hash.segmentCellSize,
      segmentCapacity,
      config.hash.tableSize,
    ),
    pickupHash: new SpatialHash(config.hash.pickupCellSize, 8192, config.hash.tableSize),
    events: new EventBus(),
    nextDogId: 1,
    nextPickupId: 1,
    slicks: [],
    refillCredit: 0,
    nextPowerUpAt: 0,
  };
}

/** Lay a mustard slick. Oldest slicks are dropped once the field is saturated. */
export function spawnSlick(world: World, slick: Slick): void {
  if (world.slicks.length >= MAX_SLICKS) world.slicks.shift();
  world.slicks.push(slick);
}

export function addDog(world: World, spawn: Omit<DogSpawn, 'id'> & { id?: number }): Dog {
  const id = spawn.id ?? world.nextDogId;
  world.nextDogId = Math.max(world.nextDogId, id + 1);
  const dog = createDog(world.config, { ...spawn, id });
  world.dogs.set(id, dog);
  return dog;
}

/** Gap between the fence and the outermost spot food may rest, so every pickup can be eaten. */
const FENCE_MARGIN = 60;

/** Pull a pickup position back inside the fence. */
export function clampToArena(world: World, position: { x: number; y: number }): void {
  const limit = world.config.arenaRadius - FENCE_MARGIN;
  const distance = Math.hypot(position.x, position.y);
  if (distance <= limit) return;
  position.x *= limit / distance;
  position.y *= limit / distance;
}

/** Take a pooled pickup slot, or push a new one. */
export function spawnPickup(world: World, spawn: PickupSpawn): Pickup {
  const id = world.nextPickupId;
  world.nextPickupId += 1;
  const bobPhase = world.rng.next() * Math.PI * 2;
  const recycled = world.freePickups.pop();

  if (recycled !== undefined) {
    const pickup = world.pickups[recycled];
    if (pickup !== undefined) {
      pickup.id = id;
      pickup.kind = spawn.kind;
      pickup.x = spawn.x;
      pickup.y = spawn.y;
      pickup.value = spawn.value;
      pickup.ownerTint = spawn.ownerTint ?? -1;
      pickup.bobPhase = bobPhase;
      pickup.active = true;
      return pickup;
    }
  }

  const created: Pickup = {
    id,
    kind: spawn.kind,
    x: spawn.x,
    y: spawn.y,
    value: spawn.value,
    ownerTint: spawn.ownerTint ?? -1,
    bobPhase,
    active: true,
  };
  world.pickups.push(created);
  return created;
}

export function despawnPickup(world: World, index: number): void {
  const pickup = world.pickups[index];
  if (pickup === undefined || !pickup.active) return;
  pickup.active = false;
  world.freePickups.push(index);
}

export function activePickupCount(world: World): number {
  let count = 0;
  for (const pickup of world.pickups) if (pickup.active) count += 1;
  return count;
}

/** Live dogs ranked by score, highest first. Ties break by id so ordering is stable. */
export function leaderboard(world: World, limit = 10): Dog[] {
  const ranked = [...world.dogs.values()].filter((dog) => dog.alive);
  ranked.sort((a, b) => (b.score - a.score !== 0 ? b.score - a.score : a.id - b.id));
  return ranked.slice(0, limit);
}
