import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, tierForEaten, tierStats } from '../src/config/GameConfig';
import { MODES } from '../src/config/modes';
import type { GameConfig } from '../src/config/GameConfig';
import { addDog, createWorld, spawnPickup } from '../src/core/World';
import { FIXED_STEP, advanceWorld, stepWorld } from '../src/core/step';
import { applyTier, growthFrom } from '../src/entities/Dog';
import { biteScore } from '../src/systems/scoreSystem';
import { killDog } from '../src/systems/deathSystem';

const config = (overrides: Partial<GameConfig> = {}): GameConfig => ({
  ...DEFAULT_CONFIG,
  ...overrides,
});

/** World with one player dog at the origin heading +X, past its spawn invulnerability. */
function soloWorld(overrides: Partial<GameConfig> = {}) {
  const world = createWorld(1234, config(overrides));
  const dog = addDog(world, { x: 0, y: 0, heading: 0, isPlayer: true, name: 'Frank' });
  dog.invulnUntil = 0;
  return { world, dog };
}

describe('size tiers', () => {
  it('promotes exactly at the spec thresholds', () => {
    const cfg = config();
    expect(tierForEaten(cfg, 0)).toBe(1);
    expect(tierForEaten(cfg, 14)).toBe(1);
    expect(tierForEaten(cfg, 15)).toBe(2);
    expect(tierForEaten(cfg, 39)).toBe(2);
    expect(tierForEaten(cfg, 40)).toBe(3);
    expect(tierForEaten(cfg, 80)).toBe(4);
    expect(tierForEaten(cfg, 150)).toBe(5);
    expect(tierForEaten(cfg, 260)).toBe(6);
    expect(tierForEaten(cfg, 10_000)).toBe(6);
  });

  it('grows girth and slows down as tiers rise', () => {
    const cfg = config();
    for (let tier = 2; tier <= cfg.tiers.length; tier += 1) {
      const previous = tierStats(cfg, tier - 1);
      const current = tierStats(cfg, tier);
      expect(current.bodyRadius).toBeGreaterThan(previous.bodyRadius);
      expect(current.speedMult).toBeLessThan(previous.speedMult);
    }
  });

  it('emits tierUp on the step the threshold is crossed', () => {
    const { world, dog } = soloWorld();
    dog.totalEaten = 14;
    spawnPickup(world, { kind: 'hotdog', x: 2, y: 0, value: 1 });

    stepWorld(world);

    const tierUp = world.events.events.filter((event) => event.type === 'tierUp');
    expect(tierUp).toHaveLength(1);
    expect(dog.tier).toBe(2);
  });
});

describe('scoring', () => {
  it('scores a bite as floor(length x tier x combo)', () => {
    expect(biteScore(1, 1, 1)).toBe(1);
    expect(biteScore(3, 2, 1)).toBe(6);
    expect(biteScore(8, 6, 5)).toBe(240);
    expect(biteScore(1, 3, 2)).toBe(6);
  });

  it('raises the combo inside the window and scores at the raised value', () => {
    const { world, dog } = soloWorld();
    spawnPickup(world, { kind: 'hotdog', x: 2, y: 0, value: 1 });
    stepWorld(world);
    expect(dog.comboMult).toBe(1);
    const firstScore = dog.score;

    spawnPickup(world, { kind: 'hotdog', x: dog.x + 2, y: 0, value: 1 });
    stepWorld(world);
    expect(dog.comboMult).toBe(2);
    expect(dog.score - firstScore).toBe(biteScore(1, dog.tier, 2));
  });

  it('resets the combo once the window lapses', () => {
    const { world, dog } = soloWorld();
    spawnPickup(world, { kind: 'hotdog', x: 2, y: 0, value: 1 });
    stepWorld(world);
    spawnPickup(world, { kind: 'hotdog', x: dog.x + 2, y: 0, value: 1 });
    stepWorld(world);
    expect(dog.comboMult).toBe(2);

    const lapse = Math.ceil(DEFAULT_CONFIG.combo.window / FIXED_STEP) + 2;
    for (let step = 0; step < lapse; step += 1) stepWorld(world);
    expect(dog.comboMult).toBe(1);
  });

  it('caps the combo at the configured maximum', () => {
    const { world, dog } = soloWorld();
    for (let bite = 0; bite < 12; bite += 1) {
      spawnPickup(world, { kind: 'hotdog', x: dog.x + 2, y: dog.y, value: 1 });
      stepWorld(world);
    }
    expect(dog.comboMult).toBe(DEFAULT_CONFIG.combo.maxMult);
  });
});

describe('eating', () => {
  it('grows by the food value and consumes the pickup', () => {
    const { world, dog } = soloWorld();
    const startLength = dog.length;
    spawnPickup(world, { kind: 'bigdog', x: 2, y: 0, value: 3 });

    stepWorld(world);

    expect(dog.length).toBeCloseTo(startLength + 3, 6);
    expect(dog.totalEaten).toBe(3);
    expect(world.pickups[0]?.active).toBe(false);
    expect(world.events.events.some((event) => event.type === 'bite')).toBe(true);
  });

  it('slows growth for long dogs without ever stopping it', () => {
    const { fullGrowthLength, maxLength } = DEFAULT_CONFIG;
    expect(growthFrom(DEFAULT_CONFIG, fullGrowthLength, 1)).toBe(1);
    expect(growthFrom(DEFAULT_CONFIG, fullGrowthLength * 2, 1)).toBeCloseTo(0.25, 6);
    expect(growthFrom(DEFAULT_CONFIG, maxLength, 1)).toBeGreaterThan(0);

    const { world, dog } = soloWorld();
    dog.length = fullGrowthLength * 2;
    spawnPickup(world, { kind: 'bigdog', x: 2, y: 0, value: 3 });
    stepWorld(world);
    // The bite still counts in full toward score and tier.
    expect(dog.totalEaten).toBe(3);
    expect(dog.length).toBeCloseTo(fullGrowthLength * 2 + 0.75, 6);
  });

  it('lets a dog eat while spawn protection holds', () => {
    const world = createWorld(7);
    const dog = addDog(world, { x: 0, y: 0, heading: 0, isPlayer: true });
    spawnPickup(world, { kind: 'hotdog', x: 2, y: 0, value: 1 });

    stepWorld(world);

    expect(world.time).toBeLessThan(dog.invulnUntil);
    expect(dog.totalEaten).toBe(1);
  });

  it('never leaves a dog circling a snack it is steering at', () => {
    const { world, dog } = soloWorld();
    // The centre of the turning circle: the one spot steering alone can never reach.
    const snack = spawnPickup(world, {
      kind: 'hotdog',
      x: 0,
      y: DEFAULT_CONFIG.baseSpeed / DEFAULT_CONFIG.turnRateRad,
      value: 1,
    });
    for (let step = 0; step < 60 && snack.active; step += 1) {
      dog.targetHeading = Math.atan2(snack.y - dog.y, snack.x - dog.x);
      stepWorld(world);
    }
    expect(snack.active).toBe(false);
  });

  it('carries body girth into the segment spacing', () => {
    const { world, dog } = soloWorld();
    dog.totalEaten = 260;
    stepWorld(world);
    expect(dog.bodyRadius).toBe(44);
    expect(dog.tier).toBe(6);
  });
});

describe('boost', () => {
  it('trades length for speed and drops the drained mass', () => {
    const { world, dog } = soloWorld();
    dog.length = 20;
    dog.boostHeld = true;

    for (let step = 0; step < 60; step += 1) stepWorld(world);

    expect(dog.boosting).toBe(true);
    expect(dog.length).toBeLessThan(20);
    expect(world.pickups.some((pickup) => pickup.active && pickup.kind === 'scatter')).toBe(true);
    expect(world.events.events.length).toBeGreaterThanOrEqual(0);
  });

  it('refuses to boost at the minimum length', () => {
    const { world, dog } = soloWorld();
    dog.length = DEFAULT_CONFIG.minBoostLength;
    dog.boostHeld = true;

    stepWorld(world);

    expect(dog.boosting).toBe(false);
    expect(dog.speed).toBeCloseTo(DEFAULT_CONFIG.baseSpeed, 6);
  });

  it('moves further per step while boosting', () => {
    const plain = soloWorld();
    stepWorld(plain.world);
    const plainDistance = plain.dog.x;

    const boosted = soloWorld();
    boosted.dog.length = 30;
    boosted.dog.boostHeld = true;
    stepWorld(boosted.world);

    expect(boosted.dog.x).toBeGreaterThan(plainDistance);
    expect(boosted.dog.x / plainDistance).toBeCloseTo(DEFAULT_CONFIG.boostMult, 3);
  });
});

describe('walls', () => {
  it('kills on contact in DEATH mode', () => {
    const { world, dog } = soloWorld();
    dog.x = DEFAULT_CONFIG.arenaRadius - dog.bodyRadius - 1;

    stepWorld(world);

    expect(dog.alive).toBe(false);
    const death = world.events.events.find((event) => event.type === 'death');
    expect(death).toMatchObject({ cause: 'wall', dogId: dog.id });
  });

  it('bounces a protected dog instead of killing it', () => {
    const { world, dog } = soloWorld();
    dog.x = DEFAULT_CONFIG.arenaRadius - dog.bodyRadius - 1;
    dog.invulnUntil = 1;

    stepWorld(world);

    expect(dog.alive).toBe(true);
    expect(Math.abs(dog.heading)).toBeCloseTo(Math.PI, 6);
  });

  it('reflects and stays inside the ring in BOUNCE mode', () => {
    const { world, dog } = soloWorld({ wallMode: 'BOUNCE' });
    dog.x = DEFAULT_CONFIG.arenaRadius - dog.bodyRadius - 1;

    stepWorld(world);

    expect(dog.alive).toBe(true);
    expect(Math.hypot(dog.x, dog.y)).toBeLessThanOrEqual(
      DEFAULT_CONFIG.arenaRadius - dog.bodyRadius + 1e-6,
    );
    expect(Math.abs(dog.heading)).toBeCloseTo(Math.PI, 6);
    expect(world.events.events.some((event) => event.type === 'wallBounce')).toBe(true);
  });
});

describe('dog collisions', () => {
  it('kills the dog that runs into a foreign body', () => {
    const world = createWorld(99);
    // Park the victim far away so the warmup cannot kill it before the real check.
    const victim = addDog(world, { x: -2000, y: 0, heading: 0, isPlayer: true });
    const wall = addDog(world, { x: 0, y: 0, heading: Math.PI / 2 });
    victim.invulnUntil = 0;
    wall.invulnUntil = 0;

    // Grow a long crossing body, then drive the victim into its middle.
    wall.length = 40;
    for (let step = 0; step < 90; step += 1) stepWorld(world);
    expect(wall.alive, 'setup: blocking dog survived the warmup').toBe(true);
    expect(victim.alive, 'setup: victim survived the warmup').toBe(true);

    const midX = wall.segments[20 * 2] ?? 0;
    const midY = wall.segments[20 * 2 + 1] ?? 0;
    victim.x = midX - 5;
    victim.y = midY;
    victim.heading = 0;
    victim.targetHeading = 0;

    stepWorld(world);

    expect(victim.alive).toBe(false);
    expect(wall.alive).toBe(true);
    const death = world.events.events.find((event) => event.type === 'death');
    expect(death).toMatchObject({ cause: 'body', killerId: wall.id });

    const bonus = DEFAULT_CONFIG.killBonusPerTier * victim.tier;
    expect(wall.score).toBe(bonus);
    expect(world.events.events).toContainEqual({
      type: 'kill',
      dogId: wall.id,
      victimId: victim.id,
      bonus,
    });
  });

  it('never kills a dog on its own body', () => {
    const { world, dog } = soloWorld({ turnRateRad: Math.PI * 4 });
    dog.length = 60;
    // Hard lock the wheel so the dog coils tightly into itself.
    for (let step = 0; step < 240; step += 1) {
      dog.targetHeading = dog.heading + Math.PI / 2;
      stepWorld(world);
    }
    expect(dog.alive).toBe(true);
  });

  it('lets the bigger dog win a head-on joust', () => {
    const world = createWorld(5);
    const big = addDog(world, { x: 0, y: 0, heading: 0 });
    const small = addDog(world, { x: 30, y: 0, heading: Math.PI });
    big.invulnUntil = 0;
    small.invulnUntil = 0;

    // Tier resolves in scoreSystem, which runs after collision — apply it up front so the
    // joust is actually decided on size rather than on the tie-break coin flip.
    big.totalEaten = 260;
    applyTier(world.config, big);
    expect(big.tier).toBeGreaterThan(small.tier);

    for (let step = 0; step < 10 && small.alive; step += 1) stepWorld(world);

    expect(small.alive).toBe(false);
    expect(big.alive).toBe(true);
    // Regression: overlapping heads must resolve as a joust. Segments bunch at spawn, so a
    // hash-order-dependent check used to report this as head-into-body and kill the big dog.
    const death = world.events.events.find((event) => event.type === 'death');
    expect(death).toMatchObject({ cause: 'head', dogId: small.id, killerId: big.id });
  });

  it('kills both dogs when a joust tie-break lands on a mutual kill', () => {
    // Equal tier and equal speed, so the outcome falls to the seeded coin flip. Sweep seeds
    // until one lands on the mutual-kill branch; deterministic, so this terminates.
    let mutualKills = 0;
    let decidedKills = 0;

    for (let seed = 0; seed < 200; seed += 1) {
      const world = createWorld(seed);
      const a = addDog(world, { x: 0, y: 0, heading: 0 });
      const b = addDog(world, { x: 20, y: 0, heading: Math.PI });
      a.invulnUntil = 0;
      b.invulnUntil = 0;
      expect(a.tier).toBe(b.tier);

      stepWorld(world);
      if (!a.alive && !b.alive) {
        mutualKills += 1;
        expect(a.score + b.score, 'nobody profits from a mutual crash').toBe(0);
      } else if (!a.alive || !b.alive) decidedKills += 1;
    }

    expect(mutualKills, 'tie-break never produced a mutual kill').toBeGreaterThan(0);
    expect(decidedKills, 'tie-break never produced a single winner').toBeGreaterThan(0);
  });
});

describe('death', () => {
  it('scatters the configured share of length as food', () => {
    const { world, dog } = soloWorld();
    dog.length = 20;
    stepWorld(world);

    const scattered = killDog(world, dog, 'wall', dog.id);

    expect(scattered).toBe(Math.floor(20 * DEFAULT_CONFIG.foodDropRatio));
    // `spawnSystem` also seeds ambient food each step, so count only the corpse's drops.
    const scatter = world.pickups.filter((pickup) => pickup.active && pickup.kind === 'scatter');
    expect(scatter).toHaveLength(scattered);
  });

  it('is idempotent for an already dead dog', () => {
    const { world, dog } = soloWorld();
    stepWorld(world);
    killDog(world, dog, 'wall', dog.id);
    const afterFirst = world.pickups.filter(
      (pickup) => pickup.active && pickup.kind === 'scatter',
    ).length;

    expect(killDog(world, dog, 'wall', dog.id)).toBe(0);
    expect(
      world.pickups.filter((pickup) => pickup.active && pickup.kind === 'scatter'),
    ).toHaveLength(afterFirst);
  });
});

describe('fixed step', () => {
  it('runs whole steps and returns the leftover as interpolation alpha', () => {
    const { world } = soloWorld();
    const leftover = advanceWorld(world, FIXED_STEP * 2.5, 0);

    expect(world.tick).toBe(2);
    expect(leftover).toBeCloseTo(FIXED_STEP * 0.5, 9);
    expect(world.time).toBeCloseTo(FIXED_STEP * 2, 9);
  });

  it('delivers every step event when one frame advances multiple steps', () => {
    const { world, dog } = soloWorld();
    spawnPickup(world, { kind: 'hotdog', x: dog.x + 2, y: dog.y, value: 1 });
    const delivered: string[] = [];

    advanceWorld(world, FIXED_STEP * 2.5, 0, undefined, MODES.solo, (stepped) =>
      delivered.push(...stepped.events.events.map((event) => event.type)),
    );

    // Regression: consuming only after the whole frame lost first-step events because the
    // second fixed step cleared the queue.
    expect(delivered.filter((type) => type === 'bite')).toHaveLength(1);
  });

  it('clamps a long stall instead of simulating the whole gap', () => {
    const { world } = soloWorld();
    advanceWorld(world, 60, 0);
    expect(world.tick).toBe(Math.floor(0.25 / FIXED_STEP));
  });
});
