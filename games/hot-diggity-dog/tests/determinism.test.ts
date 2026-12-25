import { describe, expect, it } from 'vitest';
import { addDog, createWorld, spawnPickup } from '../src/core/World';
import type { World } from '../src/core/World';
import { stepWorld } from '../src/core/step';

const SEED = 0xdecafbad;
const STEPS = 600;

/**
 * Scripted input stream. Pure function of tick, so two runs receive identical input without
 * sharing state — the point is to prove the *simulation* is deterministic, not the script.
 */
function driveInputs(world: World, tick: number): void {
  for (const dog of world.dogs.values()) {
    if (!dog.alive) continue;
    const phase = (tick + dog.id * 37) * 0.031;
    dog.targetHeading = Math.sin(phase) * Math.PI;
    dog.boostHeld = (tick + dog.id) % 97 < 18;
  }
}

function buildWorld(): World {
  const world = createWorld(SEED);

  addDog(world, { x: 0, y: 0, heading: 0, isPlayer: true, name: 'Frank', skinId: 'classic' });
  addDog(world, { x: 260, y: -120, heading: Math.PI, name: 'Relish', skinId: 'chicago' });
  addDog(world, { x: -300, y: 180, heading: Math.PI / 2, name: 'Coney', skinId: 'chili' });

  // Deterministic food ring, dense enough that bites, growth, and tier-ups all fire.
  for (let index = 0; index < 240; index += 1) {
    const angle = (index / 240) * Math.PI * 2;
    const radius = 140 + (index % 11) * 55;
    spawnPickup(world, {
      kind: index % 23 === 0 ? 'golden' : index % 7 === 0 ? 'bigdog' : 'hotdog',
      x: Math.cos(angle) * radius,
      y: Math.sin(angle) * radius,
      value: 0,
    });
  }
  return world;
}

/** Full observable state, flattened to a comparable string. */
function snapshot(world: World): string {
  const dogs = [...world.dogs.values()]
    .sort((a, b) => a.id - b.id)
    .map((dog) => {
      const segments: number[] = [];
      for (let index = 0; index < dog.segmentCount * 2; index += 1) {
        segments.push(dog.segments[index] ?? 0);
      }
      return {
        id: dog.id,
        alive: dog.alive,
        x: dog.x,
        y: dog.y,
        heading: dog.heading,
        speed: dog.speed,
        length: dog.length,
        segmentCount: dog.segmentCount,
        totalEaten: dog.totalEaten,
        tier: dog.tier,
        bodyRadius: dog.bodyRadius,
        boosting: dog.boosting,
        boostDebt: dog.boostDebt,
        comboMult: dog.comboMult,
        lastBiteAt: dog.lastBiteAt,
        score: dog.score,
        bestLength: dog.bestLength,
        segments,
      };
    });

  const pickups = world.pickups.map((pickup) => ({
    id: pickup.id,
    kind: pickup.kind,
    x: pickup.x,
    y: pickup.y,
    value: pickup.value,
    active: pickup.active,
  }));

  return JSON.stringify({
    time: world.time,
    tick: world.tick,
    rng: world.rng.state(),
    nextPickupId: world.nextPickupId,
    dogs,
    pickups,
  });
}

function run(steps: number): { world: World; eventCounts: Record<string, number> } {
  const world = buildWorld();
  const eventCounts: Record<string, number> = {};
  for (let tick = 0; tick < steps; tick += 1) {
    driveInputs(world, tick);
    stepWorld(world);
    for (const event of world.events.events) {
      eventCounts[event.type] = (eventCounts[event.type] ?? 0) + 1;
    }
  }
  return { world, eventCounts };
}

describe('deterministic simulation', () => {
  it('produces identical state from the same seed and inputs after 600 steps', () => {
    const first = run(STEPS);
    const second = run(STEPS);

    expect(first.world.tick).toBe(STEPS);
    expect(snapshot(second.world)).toBe(snapshot(first.world));
    expect(second.eventCounts).toEqual(first.eventCounts);
  });

  it('diverges when the seed changes', () => {
    const world = createWorld(SEED + 1);
    addDog(world, { x: 0, y: 0, heading: 0, isPlayer: true });
    for (let index = 0; index < 240; index += 1) {
      const angle = (index / 240) * Math.PI * 2;
      spawnPickup(world, {
        kind: 'hotdog',
        x: Math.cos(angle) * 200,
        y: Math.sin(angle) * 200,
        value: 0,
      });
    }
    for (let tick = 0; tick < STEPS; tick += 1) {
      driveInputs(world, tick);
      stepWorld(world);
    }
    expect(snapshot(world)).not.toBe(snapshot(run(STEPS).world));
  });

  it('exercises the systems it claims to cover', () => {
    const { world, eventCounts } = run(STEPS);
    const dogs = [...world.dogs.values()];

    // A run that never eats, grows, or boosts would make the determinism check vacuous.
    expect(dogs.some((dog) => dog.totalEaten > 0)).toBe(true);
    expect(dogs.some((dog) => dog.tier > 1)).toBe(true);
    expect(eventCounts.bite ?? 0).toBeGreaterThan(0);
    expect(eventCounts.boostDrop ?? 0).toBeGreaterThan(0);
    expect(world.time).toBeCloseTo(STEPS / 60, 9);
  });

  it('never produces a non-finite value', () => {
    const { world } = run(STEPS);
    for (const dog of world.dogs.values()) {
      expect(Number.isFinite(dog.x)).toBe(true);
      expect(Number.isFinite(dog.y)).toBe(true);
      expect(Number.isFinite(dog.heading)).toBe(true);
      expect(Number.isFinite(dog.length)).toBe(true);
      for (let index = 0; index < dog.segmentCount * 2; index += 1) {
        expect(Number.isFinite(dog.segments[index] ?? 0)).toBe(true);
      }
    }
  });
});
