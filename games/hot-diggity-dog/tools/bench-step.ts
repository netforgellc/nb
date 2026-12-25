/**
 * Step-cost harness for the SPEC §17 budget (sim step < 3 ms).
 *
 * Builds the real Solo Romp lobby — 25 bot brains, spawner-fed food, power-ups, mustard — lets
 * it settle, then times the steady state. Run with `npm run bench`.
 */

import { activePickupCount, addDog, createWorld, spawnSlick } from '../src/core/World';
import type { World } from '../src/core/World';
import { applyTier } from '../src/entities/Dog';
import { DEFAULT_CONFIG } from '../src/config/GameConfig';
import { MODES } from '../src/config/modes';
import { FIXED_STEP, stepWorld } from '../src/core/step';
import { BOT_NAMES, createBrain } from '../src/systems/aiSystem';

/**
 * Long enough for the spawner to reach its density target before timing starts.
 *
 * Measuring during the fill charges the sim for one-off array growth as `pickups` doubles its
 * way to ~2400 entries, which is a startup cost, not the steady state a round actually runs in.
 */
const WARMUP_STEPS = 12_000;
const MEASURED_STEPS = 3600;
const PLAYER_LENGTH = 260;

/** SPEC §17: the simulation step must fit in 3 ms. */
const SIM_BUDGET_MS = 3;

function buildArena(): World {
  const world = createWorld(0xbeef);
  const mode = MODES.solo;
  const spawnRadius = DEFAULT_CONFIG.arenaRadius * 0.6;

  const player = addDog(world, { x: 0, y: 0, heading: 0, isPlayer: true, name: 'You' });
  // Worst case for the body systems: a maximum-girth, maximum-length player.
  player.totalEaten = PLAYER_LENGTH;
  player.length = PLAYER_LENGTH;
  player.invulnUntil = Number.POSITIVE_INFINITY;
  applyTier(world.config, player);

  for (let index = 0; index < mode.botCount; index += 1) {
    const angle = (index / mode.botCount) * Math.PI * 2;
    const bot = addDog(world, {
      x: Math.cos(angle) * spawnRadius,
      y: Math.sin(angle) * spawnRadius,
      heading: angle + Math.PI / 2,
      name: BOT_NAMES[index % BOT_NAMES.length] ?? `Dog ${index}`,
      brain: createBrain(index, world.rng),
    });
    // Give the bots real bodies so segment hashing and whiskers are stressed.
    bot.totalEaten = 90;
    bot.length = 90;
    applyTier(world.config, bot);
  }
  return world;
}

function seedSlickCap(world: World): void {
  world.slicks.length = 0;
  for (let index = 0; index < 240; index += 1) {
    const angle = (index / 240) * Math.PI * 2 * 9;
    const radius = 300 + (index % 31) * 110;
    spawnSlick(world, {
      x: Math.cos(angle) * radius,
      y: Math.sin(angle) * radius,
      until: Number.POSITIVE_INFINITY,
      ownerId: (index % MODES.solo.botCount) + 2,
    });
  }
}

/** Gentle continuous turn for the player; bots drive themselves. */
function drivePlayer(world: World, tick: number): void {
  const player = world.dogs.get(1);
  if (player === undefined || !player.alive) return;
  player.targetHeading = player.heading + Math.sin(tick * 0.02) * 0.6;
  player.boostHeld = tick % 120 < 30;
}

const world = buildArena();

for (let tick = 0; tick < WARMUP_STEPS; tick += 1) {
  drivePlayer(world, tick);
  stepWorld(world, MODES.solo);
}

// Freeze the field shape for measurement: no new power-up may displace a seeded slick.
world.nextPowerUpAt = Number.POSITIVE_INFINITY;
for (const dog of world.dogs.values()) {
  dog.effects.length = 0;
  dog.mods.leavingTrail = false;
}
for (const pickup of world.pickups) {
  if (
    pickup.kind !== 'hotdog' &&
    pickup.kind !== 'bigdog' &&
    pickup.kind !== 'golden' &&
    pickup.kind !== 'scatter'
  ) {
    pickup.active = false;
  }
}
seedSlickCap(world);

const samples = new Float64Array(MEASURED_STEPS);
for (let tick = 0; tick < MEASURED_STEPS; tick += 1) {
  drivePlayer(world, WARMUP_STEPS + tick);
  const started = performance.now();
  stepWorld(world, MODES.solo);
  samples[tick] = performance.now() - started;
}

const sorted = Array.from(samples).sort((a, b) => a - b);
const total = sorted.reduce((sum, value) => sum + value, 0);
const percentile = (fraction: number): number =>
  sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * fraction))] ?? 0;

let segments = 0;
let living = 0;
for (const dog of world.dogs.values()) {
  segments += dog.segmentCount;
  if (dog.alive) living += 1;
}

const mean = total / sorted.length;

console.info('step cost — SPEC §17 budgets: sim step < 3 ms, frame < 16.67 ms');
console.table({
  'simulated seconds': { value: Math.round(world.time) },
  dogs: { value: world.dogs.size },
  'dogs alive': { value: living },
  segments: { value: segments },
  pickups: { value: activePickupCount(world) },
  slicks: { value: world.slicks.length },
  'mean ms': { value: Number(mean.toFixed(3)) },
  'p50 ms': { value: Number(percentile(0.5).toFixed(3)) },
  'p99 ms': { value: Number(percentile(0.99).toFixed(3)) },
  'max ms': { value: Number((sorted[sorted.length - 1] ?? 0).toFixed(3)) },
  '% of 3ms sim budget': { value: Number(((mean / SIM_BUDGET_MS) * 100).toFixed(1)) },
  '% of frame': { value: Number(((mean / (FIXED_STEP * 1000)) * 100).toFixed(1)) },
});
