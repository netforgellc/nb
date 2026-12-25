import type { GameConfig } from '../config/GameConfig';
import { tierForEaten, tierStats } from '../config/GameConfig';
import type { ActiveEffect, EffectMods } from './Effect';
import { NEUTRAL_MODS } from './Effect';
import { PathBuffer } from '../core/pathBuffer';

export interface Dog {
  id: number;
  isPlayer: boolean;
  alive: boolean;
  name: string;
  skinId: string;

  x: number;
  y: number;
  heading: number;
  targetHeading: number;
  /** Effective speed for this step, resolved by `boostSystem`. */
  speed: number;
  boostHeld: boolean;
  boosting: boolean;
  /** Fractional segment owed to the arena from boost drain. */
  boostDebt: number;

  path: PathBuffer;
  /** Fractional body length in segments. */
  length: number;
  /** Sampled body positions, xy interleaved, `segmentCount` pairs valid. */
  segments: Float32Array;
  segmentCount: number;

  totalEaten: number;
  tier: number;
  bodyRadius: number;
  headRadius: number;

  invulnUntil: number;
  comboMult: number;
  lastBiteAt: number;
  score: number;
  bestLength: number;

  /** Active power-ups. At most one per axis — opposites cancel on pickup (SPEC §4). */
  effects: ActiveEffect[];
  /** Derived from `effects` every step by `powerupSystem`. */
  mods: EffectMods;
  /** World distance travelled, for spacing mustard drops. */
  trailOdometer: number;
  /** Lingering slow after crossing a mustard slick. */
  slickSlowUntil: number;

  /** Bot brain state. Absent on the player. */
  brain?: BotBrain;
  /** Sim time a dead bot may respawn. */
  respawnAt: number;
}

export type BotState = 'FORAGE' | 'HUNT' | 'FLEE' | 'PANIC';

export type BotPersonality = 'greedy' | 'aggro' | 'cowardly' | 'trickster';

export interface BotBrain {
  personality: BotPersonality;
  state: BotState;
  /** Sim time of the next re-plan. */
  nextThinkAt: number;
  /** Heading the brain settled on, held between re-plans. */
  desiredHeading: number;
  boost: boolean;
  /** Wander phase, so bots do not all drift in lockstep. */
  wanderPhase: number;
  targetDogId: number;
}

export interface DogSpawn {
  id: number;
  x: number;
  y: number;
  heading: number;
  isPlayer?: boolean;
  name?: string;
  skinId?: string;
  brain?: BotBrain;
}

/** Path capacity needed to trail a maximum-length body at maximum girth. */
function pathCapacityFor(config: GameConfig): number {
  const widest = tierStats(config, config.tiers.length).bodyRadius;
  const arc = config.maxLength * config.segmentSpacingRatio * widest;
  return Math.ceil(arc / config.pathSampleDistance) + 8;
}

export function createDog(config: GameConfig, spawn: DogSpawn): Dog {
  const dog: Dog = {
    id: spawn.id,
    isPlayer: spawn.isPlayer ?? false,
    alive: true,
    name: spawn.name ?? `Dog ${spawn.id}`,
    skinId: spawn.skinId ?? 'classic',

    x: spawn.x,
    y: spawn.y,
    heading: spawn.heading,
    targetHeading: spawn.heading,
    speed: config.baseSpeed,
    boostHeld: false,
    boosting: false,
    boostDebt: 0,

    path: new PathBuffer(pathCapacityFor(config)),
    length: config.startLength,
    segments: new Float32Array(config.maxLength * 2),
    segmentCount: 0,

    totalEaten: 0,
    tier: 1,
    bodyRadius: tierStats(config, 1).bodyRadius,
    headRadius: tierStats(config, 1).bodyRadius,

    invulnUntil: config.respawnInvuln,
    comboMult: 1,
    lastBiteAt: Number.NEGATIVE_INFINITY,
    score: 0,
    bestLength: config.startLength,

    effects: [],
    mods: { ...NEUTRAL_MODS },
    trailOdometer: 0,
    slickSlowUntil: 0,
    respawnAt: 0,
  };

  if (spawn.brain !== undefined) dog.brain = spawn.brain;

  dog.path.reset(spawn.x, spawn.y);
  applyTier(config, dog);
  return dog;
}

/** True while nothing can kill this dog: just spawned, or holding a Star. */
export function isProtected(world: { time: number }, dog: Dog): boolean {
  return world.time < dog.invulnUntil || dog.mods.phasing;
}

/** Recompute girth and head size from lifetime food count. Returns the new tier. */
export function applyTier(config: GameConfig, dog: Dog): number {
  dog.tier = tierForEaten(config, dog.totalEaten);
  const stats = tierStats(config, dog.tier);
  dog.bodyRadius = stats.bodyRadius;
  dog.headRadius = stats.bodyRadius * stats.headScale;
  return dog.tier;
}

export function segmentSpacing(config: GameConfig, dog: Dog): number {
  return config.segmentSpacingRatio * dog.bodyRadius;
}

/**
 * Length actually gained from food.
 *
 * Long dogs grow ever more slowly instead of hitting a wall and stopping, which also keeps a
 * leader from filling the arena. Score and tier still count every bite in full.
 */
export function growthFrom(config: GameConfig, length: number, food: number): number {
  const ratio = config.fullGrowthLength / Math.max(length, config.fullGrowthLength);
  return food * ratio * ratio;
}

/** Grow or shrink, clamped to [1, maxLength]. Tracks the best length reached. */
export function changeLength(config: GameConfig, dog: Dog, delta: number): void {
  dog.length = Math.min(config.maxLength, Math.max(1, dog.length + delta));
  if (dog.length > dog.bestLength) dog.bestLength = dog.length;
}

/**
 * Return a dead dog to play at a new spot.
 *
 * Everything resets, score included: your run ends when you die, so a rival's does too. The path
 * is re-anchored so the old body does not snap across the arena.
 */
export function respawnDog(
  config: GameConfig,
  dog: Dog,
  x: number,
  y: number,
  heading: number,
  now: number,
): void {
  dog.alive = true;
  dog.x = x;
  dog.y = y;
  dog.heading = heading;
  dog.targetHeading = heading;
  dog.speed = config.baseSpeed;
  dog.boostHeld = false;
  dog.boosting = false;
  dog.boostDebt = 0;
  dog.length = config.startLength;
  dog.segmentCount = 0;
  dog.totalEaten = 0;
  dog.score = 0;
  dog.bestLength = config.startLength;
  dog.comboMult = 1;
  dog.lastBiteAt = Number.NEGATIVE_INFINITY;
  dog.invulnUntil = now + config.respawnInvuln;
  dog.effects.length = 0;
  dog.mods = { ...NEUTRAL_MODS };
  dog.trailOdometer = 0;
  dog.slickSlowUntil = 0;
  dog.respawnAt = 0;
  dog.path.reset(x, y);
  applyTier(config, dog);
}
