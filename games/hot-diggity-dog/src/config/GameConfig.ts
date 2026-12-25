/** Every tunable from SPEC.md §3. Systems read config; they never hardcode numbers. */

export type WallMode = 'DEATH' | 'BOUNCE';

export interface SizeTier {
  /** Total hot dogs eaten required to reach this tier. */
  minEaten: number;
  bodyRadius: number;
  headScale: number;
  speedMult: number;
}

export interface GameConfig {
  arenaRadius: number;
  wallMode: WallMode;
  baseSpeed: number;
  turnRateRad: number;
  boostMult: number;
  /** Segments drained per second while boosting (SPEC §3: 1 segment / 0.6 s). */
  boostCostPerSec: number;
  minBoostLength: number;
  /** Segment spacing as a fraction of body radius. */
  segmentSpacingRatio: number;
  startLength: number;
  /** Hard ceiling, sized for the buffers. Growth slows long before it. */
  maxLength: number;
  /** Up to this length every bite counts in full; past it, each one adds less and less. */
  fullGrowthLength: number;
  tiers: readonly SizeTier[];
  respawnInvuln: number;
  foodDropRatio: number;
  combo: { window: number; maxMult: number };
  /** Score for cutting off a rival, multiplied by the victim's tier (and by Pizza). */
  killBonusPerTier: number;
  bite: BiteConfig;
  /** Head travel between stored path points. */
  pathSampleDistance: number;
  hash: { segmentCellSize: number; pickupCellSize: number; tableSize: number };
  spawn: SpawnConfig;
  ai: AiConfig;
  /** Mustard slick geometry and bite. */
  slick: {
    radius: number;
    lifetime: number;
    dropSpacing: number;
    speedMult: number;
    duration: number;
  };
}

export interface BiteConfig {
  /** A pickup is eaten when its centre is within head radius + this. */
  margin: number;
  /**
   * Snacks this much further out drift into the mouth. Without it a small dog can circle a hot
   * dog forever: its turning circle (48) is wider than its bite (34).
   */
  pullRange: number;
  /** Drift speed in world units per second. */
  pullSpeed: number;
}

export interface SpawnConfig {
  /** Target food per million square world units. */
  foodDensity: number;
  /** Food items the refill may add per second, so the field fills organically. */
  refillPerSec: number;
  /** Power-ups allowed on the field at once. */
  powerUpBudget: number;
  /** Mean seconds between power-up spawn attempts. */
  powerUpInterval: number;
  /** Chance a food spawn is upgraded, checked in order. */
  goldenChance: number;
  /** Golden Dogs allowed on the field at once, so spotting one stays an event. */
  goldenMax: number;
  bigDogChance: number;
  /** No spawn lands closer than this to a living head. */
  clearance: number;
  /** Debuffs never spawn within this radius of a respawning dog (SPEC §4). */
  safeRadius: number;
}

export interface AiConfig {
  /** Brain re-plan rate. Cheap enough at 20 Hz that 25 bots stay inside budget. */
  updateHz: number;
  /** Whisker length as a multiple of body radius. */
  whiskerReach: number;
  whiskerSpread: number;
  /** A bot flees anything at least this many tiers above it. */
  fleeTierGap: number;
  /** Distance at which a bot considers hunting a smaller dog. */
  huntRange: number;
  wanderStrength: number;
  respawnDelay: number;
  /** Bots try to come back at least this far from any body. */
  respawnClearance: number;
  /** ...and this far from the player's head, so none appears on screen. */
  respawnPlayerDistance: number;
}

export const SIZE_TIERS: readonly SizeTier[] = [
  { minEaten: 0, bodyRadius: 14, headScale: 1.0, speedMult: 1.0 },
  { minEaten: 15, bodyRadius: 18, headScale: 1.1, speedMult: 0.97 },
  { minEaten: 40, bodyRadius: 23, headScale: 1.2, speedMult: 0.94 },
  { minEaten: 80, bodyRadius: 29, headScale: 1.32, speedMult: 0.91 },
  { minEaten: 150, bodyRadius: 36, headScale: 1.45, speedMult: 0.88 },
  { minEaten: 260, bodyRadius: 44, headScale: 1.6, speedMult: 0.85 },
];

export const DEFAULT_CONFIG: GameConfig = {
  arenaRadius: 4000,
  wallMode: 'DEATH',
  baseSpeed: 220,
  turnRateRad: (260 * Math.PI) / 180,
  boostMult: 1.9,
  boostCostPerSec: 1 / 0.6,
  minBoostLength: 5,
  segmentSpacingRatio: 0.55,
  startLength: 6,
  maxLength: 512,
  fullGrowthLength: 120,
  tiers: SIZE_TIERS,
  respawnInvuln: 2,
  foodDropRatio: 0.6,
  combo: { window: 1.2, maxMult: 5 },
  killBonusPerTier: 50,
  bite: { margin: 20, pullRange: 40, pullSpeed: 160 },
  pathSampleDistance: 4,
  hash: { segmentCellSize: 96, pickupCellSize: 128, tableSize: 16384 },
  spawn: {
    // ~48 food per million wu²: a 4000-radius arena settles near 2400 items, which reads as a
    // field you can always see something in without turning the ground orange.
    foodDensity: 48,
    refillPerSec: 14,
    powerUpBudget: 26,
    powerUpInterval: 2.2,
    goldenChance: 0.004,
    goldenMax: 4,
    bigDogChance: 0.08,
    clearance: 180,
    safeRadius: 420,
  },
  ai: {
    updateHz: 20,
    whiskerReach: 9,
    whiskerSpread: 0.42,
    fleeTierGap: 2,
    huntRange: 900,
    wanderStrength: 0.55,
    respawnDelay: 3,
    respawnClearance: 450,
    respawnPlayerDistance: 1500,
  },
  slick: { radius: 46, lifetime: 6, dropSpacing: 34, speedMult: 0.7, duration: 1.4 },
};

/** 1-based tier for a lifetime food count. */
export function tierForEaten(config: GameConfig, totalEaten: number): number {
  let tier = 1;
  for (let index = 0; index < config.tiers.length; index += 1) {
    const threshold = config.tiers[index];
    if (threshold !== undefined && totalEaten >= threshold.minEaten) tier = index + 1;
  }
  return tier;
}

export function tierStats(config: GameConfig, tier: number): SizeTier {
  const clamped = Math.min(Math.max(tier, 1), config.tiers.length);
  const stats = config.tiers[clamped - 1];
  if (stats === undefined) throw new Error(`No tier stats for tier ${tier}`);
  return stats;
}
