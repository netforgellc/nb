import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../src/config/GameConfig';
import { MODES } from '../src/config/modes';
import { addDog, createWorld, spawnPickup } from '../src/core/World';
import type { World } from '../src/core/World';
import { stepWorld } from '../src/core/step';
import type { Dog } from '../src/entities/Dog';
import { applyTier } from '../src/entities/Dog';
import { POWER_UPS, POWER_UP_KINDS } from '../src/entities/Effect';
import { applyPowerUp, deriveMods, powerupSystem } from '../src/systems/powerupSystem';
import { prefillField, spawnSystem } from '../src/systems/spawnSystem';
import { BOT_NAMES, aiSystem, createBrain, whiskerBlocked } from '../src/systems/aiSystem';

function soloWorld(): { world: World; dog: Dog } {
  const world = createWorld(4242);
  const dog = addDog(world, { x: 0, y: 0, heading: 0, isPlayer: true });
  dog.invulnUntil = 0;
  return { world, dog };
}

function activeFood(world: World): number {
  return world.pickups.filter((pickup) => pickup.active && !Object.hasOwn(POWER_UPS, pickup.kind))
    .length;
}

describe('power-up definitions', () => {
  it('covers every kind the spec lists', () => {
    expect(POWER_UP_KINDS).toHaveLength(11);
    expect(POWER_UP_KINDS.filter((kind) => POWER_UPS[kind].positive)).toHaveLength(6);
    expect(POWER_UP_KINDS.filter((kind) => !POWER_UPS[kind].positive)).toHaveLength(5);
  });

  it('matches the spec durations and magnitudes', () => {
    expect(POWER_UPS.watermelon).toMatchObject({ duration: 6, magnitude: 1.5, axis: 'speed' });
    expect(POWER_UPS.pizza).toMatchObject({ duration: 8, magnitude: 2, axis: 'score' });
    expect(POWER_UPS.bacon).toMatchObject({ duration: 7, magnitude: 260, axis: 'magnet' });
    expect(POWER_UPS.star).toMatchObject({ duration: 4, axis: 'invuln' });
    expect(POWER_UPS.coffee).toMatchObject({ duration: 6, magnitude: 1.4, axis: 'turn' });
    expect(POWER_UPS.mustard).toMatchObject({ duration: 5, axis: 'trail' });
    expect(POWER_UPS.chili).toMatchObject({ duration: 5, magnitude: 0.65, axis: 'speed' });
    expect(POWER_UPS.ice).toMatchObject({ duration: 5, axis: 'turn' });
    expect(POWER_UPS.rotten).toMatchObject({ duration: 0, magnitude: -0.2, axis: 'length' });
    expect(POWER_UPS.bone).toMatchObject({ duration: 4, axis: 'control' });
    expect(POWER_UPS.vacuum).toMatchObject({ duration: 6, axis: 'magnet' });
  });
});

describe('power-up interaction rules', () => {
  it('applies a fresh effect with the right expiry', () => {
    const { world, dog } = soloWorld();
    expect(applyPowerUp(world, dog, 'watermelon')).toBe('applied');
    expect(dog.effects).toHaveLength(1);
    expect(dog.effects[0]?.until).toBeCloseTo(world.time + 6, 6);
  });

  it('refreshes rather than stacking the same pickup', () => {
    const { world, dog } = soloWorld();
    applyPowerUp(world, dog, 'watermelon');
    world.time = 3;
    expect(applyPowerUp(world, dog, 'watermelon')).toBe('refreshed');
    expect(dog.effects).toHaveLength(1);
    expect(dog.effects[0]?.until).toBeCloseTo(9, 6);
  });

  it('cancels an opposing effect on the same axis instead of stacking', () => {
    const { world, dog } = soloWorld();
    applyPowerUp(world, dog, 'chili');
    expect(applyPowerUp(world, dog, 'watermelon')).toBe('cancelled');
    expect(dog.effects).toHaveLength(0);
    expect(deriveMods(dog.effects).speedMult).toBe(1);
  });

  it('cancels in both directions', () => {
    const { world, dog } = soloWorld();
    applyPowerUp(world, dog, 'coffee');
    expect(applyPowerUp(world, dog, 'ice')).toBe('cancelled');
    expect(dog.effects).toHaveLength(0);

    applyPowerUp(world, dog, 'ice');
    expect(applyPowerUp(world, dog, 'coffee')).toBe('cancelled');
    expect(dog.effects).toHaveLength(0);
  });

  it('cancels magnet against vacuum', () => {
    const { world, dog } = soloWorld();
    applyPowerUp(world, dog, 'bacon');
    expect(applyPowerUp(world, dog, 'vacuum')).toBe('cancelled');
    expect(deriveMods(dog.effects).magnetRadius).toBe(0);
  });

  it('lets same-sign effects on different axes coexist', () => {
    const { world, dog } = soloWorld();
    applyPowerUp(world, dog, 'watermelon');
    applyPowerUp(world, dog, 'pizza');
    applyPowerUp(world, dog, 'coffee');
    expect(dog.effects).toHaveLength(3);

    const mods = deriveMods(dog.effects);
    expect(mods.speedMult).toBeCloseTo(1.5, 6);
    expect(mods.scoreMult).toBeCloseTo(2, 6);
    expect(mods.turnMult).toBeCloseTo(1.4, 6);
  });

  it('clears every debuff when the star lands', () => {
    const { world, dog } = soloWorld();
    applyPowerUp(world, dog, 'chili');
    applyPowerUp(world, dog, 'ice');
    applyPowerUp(world, dog, 'bone');
    expect(dog.effects).toHaveLength(3);

    expect(applyPowerUp(world, dog, 'star')).toBe('applied');
    expect(dog.effects.map((effect) => effect.id)).toEqual(['star']);
    const mods = deriveMods(dog.effects);
    expect(mods.phasing).toBe(true);
    expect(mods.controlsReversed).toBe(false);
    expect(mods.speedMult).toBe(1);
  });

  it('keeps positives when the star lands', () => {
    const { world, dog } = soloWorld();
    applyPowerUp(world, dog, 'pizza');
    applyPowerUp(world, dog, 'star');
    expect(dog.effects.map((effect) => effect.id).sort()).toEqual(['pizza', 'star']);
  });

  it('resolves the rotten dog instantly and leaves no effect', () => {
    const { world, dog } = soloWorld();
    dog.length = 50;
    expect(applyPowerUp(world, dog, 'rotten')).toBe('instant');
    expect(dog.length).toBeCloseTo(40, 6);
    expect(dog.effects).toHaveLength(0);
  });

  it('never shrinks a dog below one segment', () => {
    const { world, dog } = soloWorld();
    dog.length = 1;
    applyPowerUp(world, dog, 'rotten');
    expect(dog.length).toBeGreaterThanOrEqual(1);
  });

  it('expires effects once their window passes', () => {
    const { world, dog } = soloWorld();
    applyPowerUp(world, dog, 'watermelon');
    world.time = 5.9;
    powerupSystem(world, 1 / 60);
    expect(dog.effects).toHaveLength(1);

    world.time = 6.01;
    powerupSystem(world, 1 / 60);
    expect(dog.effects).toHaveLength(0);
    expect(dog.mods.speedMult).toBe(1);
  });

  it('drops every effect when a dog dies', () => {
    const { world, dog } = soloWorld();
    applyPowerUp(world, dog, 'watermelon');
    dog.alive = false;
    powerupSystem(world, 1 / 60);
    expect(dog.effects).toHaveLength(0);
  });
});

describe('effect modifiers in the sim', () => {
  it('makes a watermelon dog faster and a chili dog slower', () => {
    const fast = soloWorld();
    applyPowerUp(fast.world, fast.dog, 'watermelon');
    powerupSystem(fast.world, 1 / 60);
    stepWorld(fast.world);

    const slow = soloWorld();
    applyPowerUp(slow.world, slow.dog, 'chili');
    powerupSystem(slow.world, 1 / 60);
    stepWorld(slow.world);

    const plain = soloWorld();
    stepWorld(plain.world);

    expect(fast.dog.speed).toBeGreaterThan(plain.dog.speed);
    expect(slow.dog.speed).toBeLessThan(plain.dog.speed);
    expect(fast.dog.speed / plain.dog.speed).toBeCloseTo(1.5, 3);
    expect(slow.dog.speed / plain.dog.speed).toBeCloseTo(0.65, 3);
  });

  it('reverses steering under the dizzy bone', () => {
    const straight = soloWorld();
    straight.dog.targetHeading = 1;
    stepWorld(straight.world);

    const dizzy = soloWorld();
    dizzy.dog.targetHeading = 1;
    applyPowerUp(dizzy.world, dizzy.dog, 'bone');
    powerupSystem(dizzy.world, 1 / 60);
    stepWorld(dizzy.world);

    expect(straight.dog.heading).toBeGreaterThan(0);
    expect(dizzy.dog.heading).toBeLessThan(0);
  });

  it('multiplies score with pizza without changing growth', () => {
    const plain = soloWorld();
    spawnPickup(plain.world, { kind: 'hotdog', x: 2, y: 0, value: 1 });
    stepWorld(plain.world);

    const boosted = soloWorld();
    applyPowerUp(boosted.world, boosted.dog, 'pizza');
    powerupSystem(boosted.world, 1 / 60);
    spawnPickup(boosted.world, { kind: 'hotdog', x: 2, y: 0, value: 1 });
    stepWorld(boosted.world);

    expect(boosted.dog.score).toBe(plain.dog.score * 2);
    expect(boosted.dog.length).toBeCloseTo(plain.dog.length, 6);
  });

  it('lets a starred dog pass through a body that would kill it', () => {
    const world = createWorld(7);
    const runner = addDog(world, { x: -2000, y: 0, heading: 0, isPlayer: true });
    const blocker = addDog(world, { x: 0, y: 0, heading: Math.PI / 2 });
    runner.invulnUntil = 0;
    blocker.invulnUntil = 0;
    blocker.length = 40;
    for (let step = 0; step < 90; step += 1) stepWorld(world);

    applyPowerUp(world, runner, 'star');
    powerupSystem(world, 1 / 60);
    runner.x = (blocker.segments[40] ?? 0) - 4;
    runner.y = blocker.segments[41] ?? 0;
    stepWorld(world);

    expect(runner.alive).toBe(true);
  });

  it('pulls food in with bacon and pushes it away with vacuum', () => {
    const attract = soloWorld();
    const pulled = spawnPickup(attract.world, { kind: 'hotdog', x: 200, y: 0, value: 1 });
    applyPowerUp(attract.world, attract.dog, 'bacon');
    for (let step = 0; step < 6; step += 1) stepWorld(attract.world);
    expect(pulled.x).toBeLessThan(200);

    const repel = soloWorld();
    const pushed = spawnPickup(repel.world, { kind: 'hotdog', x: 200, y: 0, value: 1 });
    applyPowerUp(repel.world, repel.dog, 'vacuum');
    for (let step = 0; step < 6; step += 1) stepWorld(repel.world);
    expect(pushed.x).toBeGreaterThan(200);
  });

  it('never lets vacuum push food out of reach past the fence', () => {
    const { world, dog } = soloWorld();
    dog.x = DEFAULT_CONFIG.arenaRadius - 200;
    dog.heading = dog.targetHeading = Math.PI / 2;
    const food = spawnPickup(world, { kind: 'golden', x: dog.x + 100, y: 0, value: 0 });
    applyPowerUp(world, dog, 'vacuum');
    for (let step = 0; step < 30; step += 1) stepWorld(world);
    expect(food.x).toBeGreaterThan(dog.x);
    expect(Math.hypot(food.x, food.y)).toBeLessThanOrEqual(DEFAULT_CONFIG.arenaRadius - 60 + 1e-6);
  });

  it('leaves hazards where they are instead of slurping them up', () => {
    const { world, dog } = soloWorld();
    const hazard = spawnPickup(world, { kind: 'chili', x: 0, y: dog.headRadius + 40, value: 0 });
    const treat = spawnPickup(world, { kind: 'pizza', x: 0, y: -dog.headRadius - 40, value: 0 });
    stepWorld(world);
    expect(hazard.y).toBe(dog.headRadius + 40);
    expect(treat.y).toBeGreaterThan(-dog.headRadius - 40);
  });

  it('lays mustard slicks that slow other dogs but not the owner', () => {
    const world = createWorld(11);
    const owner = addDog(world, { x: 0, y: 0, heading: 0, isPlayer: true });
    owner.invulnUntil = 0;
    applyPowerUp(world, owner, 'mustard');
    for (let step = 0; step < 30; step += 1) stepWorld(world);
    expect(world.slicks.length).toBeGreaterThan(0);

    const slick = world.slicks[0];
    if (slick === undefined) throw new Error('expected a slick');
    const victim = addDog(world, { x: slick.x, y: slick.y, heading: 0 });
    victim.invulnUntil = 0;
    stepWorld(world);

    expect(victim.speed).toBeLessThan(DEFAULT_CONFIG.baseSpeed);
    expect(owner.speed).toBeCloseTo(DEFAULT_CONFIG.baseSpeed, 0);

    // Crossing starts a lingering slow; leaving the decal does not clear it immediately.
    victim.x = 1000;
    victim.y = 1000;
    stepWorld(world);
    expect(victim.speed).toBeLessThan(DEFAULT_CONFIG.baseSpeed);

    world.time = victim.slickSlowUntil + 0.1;
    stepWorld(world);
    expect(victim.speed).toBeCloseTo(DEFAULT_CONFIG.baseSpeed, 4);
  });
});

describe('spawnSystem', () => {
  it('prefills a round immediately, including its power-up budget', () => {
    const world = createWorld(2);
    addDog(world, { x: 0, y: 0, heading: 0, isPlayer: true });
    prefillField(world, MODES.solo);

    const area = Math.PI * DEFAULT_CONFIG.arenaRadius ** 2;
    const target = Math.round((DEFAULT_CONFIG.spawn.foodDensity * area) / 1_000_000);
    const powers = world.pickups.filter(
      (pickup) => pickup.active && Object.hasOwn(POWER_UPS, pickup.kind),
    ).length;
    expect(activeFood(world)).toBe(target);
    expect(powers).toBe(DEFAULT_CONFIG.spawn.powerUpBudget);
  });

  it('refills toward the density target without exceeding it', () => {
    const world = createWorld(3);
    addDog(world, { x: 0, y: 0, heading: 0, isPlayer: true });

    for (let step = 0; step < 60 * 400; step += 1) {
      spawnSystem(world, 1 / 60, MODES.solo);
    }
    const area = Math.PI * DEFAULT_CONFIG.arenaRadius ** 2;
    const target = Math.round((DEFAULT_CONFIG.spawn.foodDensity * area) / 1_000_000);

    expect(activeFood(world)).toBeGreaterThan(target * 0.9);
    expect(activeFood(world)).toBeLessThanOrEqual(target);
  });

  it('keeps Golden Dogs rare', () => {
    for (let seed = 0; seed < 5; seed += 1) {
      const world = createWorld(seed);
      addDog(world, { x: 0, y: 0, heading: 0, isPlayer: true });
      prefillField(world, MODES.timeAttack);
      const golden = world.pickups.filter((pickup) => pickup.active && pickup.kind === 'golden');
      expect(golden.length).toBeLessThanOrEqual(DEFAULT_CONFIG.spawn.goldenMax);
    }
  });

  it('rate-limits the refill instead of filling instantly', () => {
    const world = createWorld(3);
    addDog(world, { x: 0, y: 0, heading: 0, isPlayer: true });
    for (let step = 0; step < 60; step += 1) spawnSystem(world, 1 / 60, MODES.solo);
    expect(activeFood(world)).toBeLessThanOrEqual(DEFAULT_CONFIG.spawn.refillPerSec + 1);
  });

  it('keeps power-ups inside their field budget', () => {
    const world = createWorld(9);
    addDog(world, { x: 0, y: 0, heading: 0, isPlayer: true });
    for (let step = 0; step < 60 * 600; step += 1) {
      world.time += 1 / 60;
      spawnSystem(world, 1 / 60, MODES.solo);
    }
    let powerUps = 0;
    for (const pickup of world.pickups) {
      if (pickup.active && Object.hasOwn(POWER_UPS, pickup.kind)) powerUps += 1;
    }
    expect(powerUps).toBeGreaterThan(0);
    expect(powerUps).toBeLessThanOrEqual(DEFAULT_CONFIG.spawn.powerUpBudget);
  });

  it('never spawns on top of a living dog', () => {
    const world = createWorld(5);
    const dog = addDog(world, { x: 0, y: 0, heading: 0, isPlayer: true });
    for (let step = 0; step < 60 * 120; step += 1) spawnSystem(world, 1 / 60, MODES.solo);

    for (const pickup of world.pickups) {
      if (!pickup.active) continue;
      expect(Math.hypot(pickup.x - dog.x, pickup.y - dog.y)).toBeGreaterThanOrEqual(
        DEFAULT_CONFIG.spawn.clearance - 1,
      );
    }
  });

  it('spawns denser food in Time Attack', () => {
    const build = (mode: typeof MODES.solo): number => {
      const world = createWorld(21);
      addDog(world, { x: 0, y: 0, heading: 0, isPlayer: true });
      for (let step = 0; step < 60 * 400; step += 1) spawnSystem(world, 1 / 60, mode);
      return activeFood(world);
    };
    expect(build(MODES.timeAttack)).toBeGreaterThan(build(MODES.solo));
  });
});

describe('bot brains', () => {
  it('supplies a unique pun name per bot in a full lobby', () => {
    expect(new Set(BOT_NAMES).size).toBe(BOT_NAMES.length);
    expect(BOT_NAMES.length).toBeGreaterThanOrEqual(MODES.solo.botCount);
  });

  it('spreads personalities across the roster', () => {
    const rng = createWorld(1).rng;
    const personalities = new Set(
      Array.from({ length: 8 }, (_, index) => createBrain(index, rng).personality),
    );
    expect(personalities.size).toBeGreaterThan(1);
  });

  it('enters FLEE when a much larger dog closes in', () => {
    const world = createWorld(23);
    const bot = addDog(world, {
      x: 0,
      y: 0,
      heading: 0,
      brain: createBrain(2, world.rng),
    });
    const threat = addDog(world, { x: 300, y: 0, heading: Math.PI });
    threat.totalEaten = 80;
    applyTier(world.config, threat);

    aiSystem(world, 1 / 60);
    expect(bot.brain?.state).toBe('FLEE');
  });

  it('enters HUNT and leads a smaller target', () => {
    const world = createWorld(25);
    const hunter = addDog(world, {
      x: 0,
      y: 0,
      heading: 0,
      brain: createBrain(1, world.rng),
    });
    hunter.totalEaten = 40;
    applyTier(world.config, hunter);
    const prey = addDog(world, { x: 350, y: 0, heading: Math.PI / 2 });
    prey.invulnUntil = 0;

    aiSystem(world, 1 / 60);
    expect(hunter.brain?.state).toBe('HUNT');
    expect(hunter.brain?.desiredHeading).not.toBe(hunter.heading);
  });

  it('enters PANIC when a whisker sees a foreign body', () => {
    const world = createWorld(27);
    const bot = addDog(world, {
      x: 0,
      y: 0,
      heading: 0,
      brain: createBrain(0, world.rng),
    });
    const blocker = addDog(world, { x: 44, y: 0, heading: Math.PI / 2 });
    world.segmentHash.insert(blocker.x, blocker.y, blocker.id, 5);

    aiSystem(world, 1 / 60);
    expect(bot.brain?.state).toBe('PANIC');
  });

  it('steers a bot toward nearby food', () => {
    const world = createWorld(31);
    const bot = addDog(world, { x: 0, y: 0, heading: Math.PI, brain: createBrain(0, world.rng) });
    bot.invulnUntil = 0;
    spawnPickup(world, { kind: 'golden', x: 400, y: 0, value: 0 });

    for (let step = 0; step < 90; step += 1) stepWorld(world);
    // It started facing away; a forager should have come about toward the food.
    expect(Math.abs(bot.heading)).toBeLessThan(Math.PI / 2);
  });

  it('turns away from the wall instead of driving into it', () => {
    const world = createWorld(33);
    const bot = addDog(world, {
      x: DEFAULT_CONFIG.arenaRadius - 200,
      y: 0,
      heading: 0,
      brain: createBrain(1, world.rng),
    });
    bot.invulnUntil = 0;

    for (let step = 0; step < 120; step += 1) stepWorld(world);
    expect(bot.alive).toBe(true);
    expect(Math.hypot(bot.x, bot.y)).toBeLessThan(DEFAULT_CONFIG.arenaRadius);
  });

  it('reports a whisker hit only for foreign bodies', () => {
    const world = createWorld(37);
    const bot = addDog(world, { x: 0, y: 0, heading: 0, brain: createBrain(0, world.rng) });
    bot.invulnUntil = 0;
    for (let step = 0; step < 40; step += 1) stepWorld(world);
    expect(whiskerBlocked(world, bot)).toBeNull();

    const wall = addDog(world, { x: bot.x + 120, y: bot.y, heading: Math.PI / 2 });
    wall.invulnUntil = 0;
    wall.length = 30;
    for (let step = 0; step < 30; step += 1) stepWorld(world);
    stepWorld(world);
    expect(world.dogs.size).toBe(2);
  });

  it('brings bots back clear of bodies, away from the player, with a clean slate', () => {
    const world = createWorld(43);
    const player = addDog(world, { x: 0, y: 0, heading: 0, isPlayer: true });
    const bot = addDog(world, { x: 900, y: 0, heading: 0, brain: createBrain(0, world.rng) });
    const blocker = addDog(world, { x: 2000, y: 0, heading: Math.PI / 2 });
    blocker.length = 60;
    for (let step = 0; step < 60; step += 1) stepWorld(world);

    const { respawnClearance, respawnPlayerDistance } = DEFAULT_CONFIG.ai;
    for (let round = 0; round < 40; round += 1) {
      bot.alive = false;
      bot.score = 500;
      bot.respawnAt = 0.001;
      aiSystem(world, 1 / 60);
      expect(bot.alive).toBe(true);
      expect(bot.score).toBe(0);
      expect(Math.hypot(bot.x - player.x, bot.y - player.y)).toBeGreaterThan(respawnPlayerDistance);
      for (let index = 0; index < blocker.segmentCount; index += 1) {
        const x = blocker.segments[index * 2] ?? 0;
        const y = blocker.segments[index * 2 + 1] ?? 0;
        expect(Math.hypot(bot.x - x, bot.y - y)).toBeGreaterThan(respawnClearance);
      }
    }
  });

  it('respawns a dead bot after the configured delay', () => {
    const world = createWorld(41);
    const bot = addDog(world, { x: 0, y: 0, heading: 0, brain: createBrain(0, world.rng) });
    bot.alive = false;
    bot.respawnAt = 0;

    aiSystem(world, 1 / 60);
    expect(bot.respawnAt).toBeGreaterThan(0);

    world.time = bot.respawnAt + 0.1;
    aiSystem(world, 1 / 60);
    expect(bot.alive).toBe(true);
    expect(bot.length).toBe(DEFAULT_CONFIG.startLength);
    expect(world.events.events.some((event) => event.type === 'respawn')).toBe(true);
  });
});
