/**
 * Shared combat contracts.
 *
 * Kept in its own module so `systems/*` and `entities/*` can both depend on the
 * shape without importing each other, which would cycle.
 */

import type { Vec2 } from '@/core/math';

export type Faction = 'player' | 'enemy' | 'neutral';

/** Anything a projectile or splash can hit. */
export interface Damageable {
  readonly position: Vec2;
  /** Collision radius in world units. */
  readonly radius: number;
  readonly faction: Faction;
  /** False once destroyed; the owner removes it on the next sweep. */
  readonly alive: boolean;
  /** Applies damage and handles death internally. */
  applyDamage(amount: number): void;
}

/** True when `attacker` is allowed to damage `victim`. */
export function isHostile(attacker: Faction, victim: Faction): boolean {
  if (attacker === victim) return false;
  // Neutrals are damageable by anyone but never initiate (SPEC §6.2 villages).
  return attacker !== 'neutral';
}
