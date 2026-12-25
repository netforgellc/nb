/**
 * Loot, drop, and reputation values (SPEC §7.1).
 *
 * Unit bounties live on the unit itself in `data/units.ts` (they are a property
 * of the target, not of the economy); this table covers everything the player
 * picks up or earns indirectly.
 */

/** What each pickup grants when collected. */
export const LOOT = {
  /** Cash value before the cargo multiplier. */
  cash: 110,
  /** Fuel units restored. */
  fuel: 38,
  /** Fraction of each magazine restored. */
  ammoFraction: 0.28,
  /** Armor points restored. */
  armor: 32,
} as const;

/**
 * Chance a destroyed unit leaves a pickup, and the split between kinds.
 * Weights are relative, not probabilities.
 */
export const DROP = {
  /** Probability that a kill drops anything at all. */
  chance: 0.55,
  weights: {
    cash: 5,
    ammo: 3,
    fuel: 2,
    armor: 2,
  },
} as const;

/** Reputation deltas (SPEC §7.1). Consumers arrive with M4/M5 content. */
export const REPUTATION = {
  powRescued: 5,
  civilianKilled: -8,
  missionComplete: 3,
} as const;
