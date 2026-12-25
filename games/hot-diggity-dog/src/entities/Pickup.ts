/**
 * Pickups: food (applied on contact, SPEC §4.1) and power-ups (SPEC §4.2–4.3).
 *
 * Power-up kinds are declared here because they are spec data the atlas and HUD already
 * key off. Their effects are applied by `powerupSystem`, which lands with the spawner in
 * P4; nothing spawns a power-up before then.
 */

export type FoodKind = 'hotdog' | 'bigdog' | 'golden' | 'scatter';

export type PowerUpKind =
  | 'watermelon'
  | 'pizza'
  | 'bacon'
  | 'star'
  | 'coffee'
  | 'mustard'
  | 'chili'
  | 'ice'
  | 'rotten'
  | 'bone'
  | 'vacuum';

export type PickupKind = FoodKind | PowerUpKind;

/** Length granted per food kind. `scatter` is the drop from a dead dog or a boost. */
export const FOOD_LENGTH: Record<FoodKind, number> = {
  hotdog: 1,
  bigdog: 3,
  golden: 8,
  scatter: 1,
};

export function isFoodKind(kind: PickupKind): kind is FoodKind {
  return Object.hasOwn(FOOD_LENGTH, kind);
}

export interface Pickup {
  id: number;
  kind: PickupKind;
  x: number;
  y: number;
  /** Length for food, effect magnitude for power-ups. */
  value: number;
  /** Skin tint of the dog that dropped it, or -1 for a natural spawn. */
  ownerTint: number;
  /** Idle-bob phase offset so a cluster does not pulse in lockstep. */
  bobPhase: number;
  active: boolean;
}
