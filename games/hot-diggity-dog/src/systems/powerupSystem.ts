import type { World } from '../core/World';
import { clampToArena, spawnSlick } from '../core/World';
import type { Dog } from '../entities/Dog';
import { changeLength } from '../entities/Dog';
import { POWER_UPS } from '../entities/Effect';
import type { ActiveEffect, EffectMods } from '../entities/Effect';
import { isFoodKind } from '../entities/Pickup';
import type { Pickup, PowerUpKind } from '../entities/Pickup';

/**
 * Applies a power-up to a dog, enforcing the SPEC §4 interaction rules.
 *
 * The rules exist so a player can always reason about their own state:
 *  - an instant effect (Rotten Dog) resolves now and leaves nothing behind;
 *  - Star clears every debuff, which is what makes it worth crossing the arena for;
 *  - a positive and a negative on the same axis cancel, so Watermelon really does answer Chili
 *    instead of stacking into an unreadable net multiplier;
 *  - the same pickup twice refreshes rather than stacks, so duration cannot be farmed.
 *
 * Returns what happened, for the HUD and the callout copy.
 */
export type PickupOutcome = 'applied' | 'refreshed' | 'cancelled' | 'instant';

export function applyPowerUp(world: World, dog: Dog, kind: PowerUpKind): PickupOutcome {
  const def = POWER_UPS[kind];

  if (def.axis === 'length') {
    // Rotten Dog: a flat proportion of the body, resolved immediately.
    changeLength(world.config, dog, dog.length * def.magnitude);
    return 'instant';
  }

  if (def.id === 'star') {
    // Sparkler clears every debuff, then applies itself.
    for (let index = dog.effects.length - 1; index >= 0; index -= 1) {
      if (dog.effects[index]?.positive === false) dog.effects.splice(index, 1);
    }
  }

  const opposing = dog.effects.findIndex(
    (effect) => effect.axis === def.axis && effect.positive !== def.positive,
  );
  if (opposing >= 0) {
    dog.effects.splice(opposing, 1);
    return 'cancelled';
  }

  const existing = dog.effects.find((effect) => effect.id === def.id);
  if (existing !== undefined) {
    existing.until = world.time + def.duration;
    return 'refreshed';
  }

  const effect: ActiveEffect = {
    id: def.id,
    axis: def.axis,
    until: world.time + def.duration,
    magnitude: def.magnitude,
    positive: def.positive,
  };
  dog.effects.push(effect);
  return 'applied';
}

/**
 * Expires finished effects, recomputes derived modifiers, lays mustard, and works the magnet.
 *
 * Runs after collision so a power-up grabbed this step is live for the next one.
 */
export function powerupSystem(world: World, dt: number): void {
  for (const dog of world.dogs.values()) {
    if (!dog.alive) {
      if (dog.effects.length > 0) dog.effects.length = 0;
      continue;
    }

    for (let index = dog.effects.length - 1; index >= 0; index -= 1) {
      const effect = dog.effects[index];
      if (effect !== undefined && world.time >= effect.until) dog.effects.splice(index, 1);
    }

    dog.mods = deriveMods(dog.effects);
    if (dog.mods.leavingTrail) layMustard(world, dog, dt);
    if (dog.mods.magnetRadius !== 0) moveFood(world, dog, dt);
    else pullSnacks(world, dog, dt);
  }

  expireSlicks(world);
}

/** Collapse active effects into per-axis modifiers. Cancel rules keep this one-per-axis. */
export function deriveMods(effects: readonly ActiveEffect[]): EffectMods {
  const mods: EffectMods = {
    speedMult: 1,
    turnMult: 1,
    scoreMult: 1,
    magnetRadius: 0,
    phasing: false,
    controlsReversed: false,
    leavingTrail: false,
  };

  for (const effect of effects) {
    switch (effect.axis) {
      case 'speed':
        mods.speedMult *= effect.magnitude;
        break;
      case 'turn':
        mods.turnMult *= effect.magnitude;
        break;
      case 'score':
        mods.scoreMult *= effect.magnitude;
        break;
      case 'magnet':
        mods.magnetRadius += effect.magnitude;
        break;
      case 'invuln':
        mods.phasing = true;
        break;
      case 'control':
        mods.controlsReversed = true;
        break;
      case 'trail':
        mods.leavingTrail = true;
        break;
      case 'length':
        break;
    }
  }
  return mods;
}

/** Drop slicks along the dog's path while Mustard is active. */
function layMustard(world: World, dog: Dog, dt: number): void {
  const { slick } = world.config;
  dog.trailOdometer += dog.speed * dt;
  while (dog.trailOdometer >= slick.dropSpacing) {
    dog.trailOdometer -= slick.dropSpacing;
    const tail = Math.max(0, dog.segmentCount - 1);
    spawnSlick(world, {
      x: dog.segments[tail * 2] ?? dog.x,
      y: dog.segments[tail * 2 + 1] ?? dog.y,
      until: world.time + slick.lifetime,
      ownerId: dog.id,
    });
  }
}

/**
 * Bacon pulls food in; Vacuum pushes it away.
 *
 * Only food moves — a magnet that dragged hazards onto you would make the power-up a trap
 * (SPEC §4.3: the magnet will not pull a Rotten Dog).
 */
function moveFood(world: World, dog: Dog, dt: number): void {
  const radius = Math.abs(dog.mods.magnetRadius);
  const step = (dog.mods.magnetRadius > 0 ? 420 : -420) * dt;
  const hits = world.pickupHash.query(dog.x, dog.y, radius);

  for (let hit = 0; hit < hits; hit += 1) {
    const pickup = hitPickup(world, hit);
    if (pickup !== undefined && isFoodKind(pickup.kind)) movePickup(world, dog, pickup, step);
  }
}

/** Every dog slurps up snacks just out of reach. Hazards stay put. */
function pullSnacks(world: World, dog: Dog, dt: number): void {
  const { margin, pullRange, pullSpeed } = world.config.bite;
  const hits = world.pickupHash.query(dog.x, dog.y, dog.headRadius + margin + pullRange);

  for (let hit = 0; hit < hits; hit += 1) {
    const pickup = hitPickup(world, hit);
    if (pickup === undefined) continue;
    if (!isFoodKind(pickup.kind) && !POWER_UPS[pickup.kind].positive) continue;
    movePickup(world, dog, pickup, pullSpeed * dt);
  }
}

function hitPickup(world: World, hit: number): Pickup | undefined {
  const pickup = world.pickups[world.pickupHash.tag(world.pickupHash.results[hit] ?? 0)];
  return pickup?.active === true ? pickup : undefined;
}

/** Slide a pickup toward the dog, or away for a negative step, without leaving the arena. */
function movePickup(world: World, dog: Dog, pickup: Pickup, step: number): void {
  const dx = dog.x - pickup.x;
  const dy = dog.y - pickup.y;
  const distance = Math.hypot(dx, dy) || 1;
  const travel = Math.min(step, distance);
  pickup.x += (dx / distance) * travel;
  pickup.y += (dy / distance) * travel;
  clampToArena(world, pickup);
}

function expireSlicks(world: World): void {
  for (let index = world.slicks.length - 1; index >= 0; index -= 1) {
    const slick = world.slicks[index];
    if (slick === undefined || world.time >= slick.until) {
      const last = world.slicks.pop();
      if (last !== undefined && index < world.slicks.length) world.slicks[index] = last;
    }
  }
}
