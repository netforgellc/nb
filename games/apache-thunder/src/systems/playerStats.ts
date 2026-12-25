/**
 * Player stats derived from purchased upgrade tiers (SPEC §7.2).
 *
 * Gameplay reads these instead of the raw tables in `data/tuning.ts` and
 * `data/weapons.ts`, so an upgrade purchase is a single recompute. Baselines
 * come from the catalog's tier-0 values, which are authored to match the
 * unupgraded tuning numbers.
 */

import { PLAYER_WEAPONS } from '@/data/weapons';
import { upgradeDef, valueAtTier, type UpgradeId } from '@/data/upgrades';

export interface WeaponStats {
  fireInterval: number;
  damage: number;
  capacity: number;
  spread: number;
  salvo: number;
  splashRadius: number;
  splashDamage: number;
  lockTime: number;
  projectileSpeed: number;
  range: number;
  turnRate: number;
}

export interface PlayerStats {
  maxArmor: number;
  /** Armor restored per second in flight; 0 until purchased. */
  armorRegen: number;
  maxFuel: number;
  /** Multiplier on fuel burn; below 1 is better. */
  fuelBurnScale: number;
  /** Fraction of collision damage absorbed, 0..1 (SPEC §7.2). */
  collisionResist: number;
  thrust: number;
  maxSpeed: number;
  cargoMultiplier: number;
  /** World-unit radius of the live radar overlay. */
  radarRange: number;
  /** Incoming-missile warning radius; 0 until purchased. */
  warningRange: number;
  /** Flare magazine. */
  flareCapacity: number;
  /** Simultaneous Hellfire locks. */
  missileLocks: number;
  chaingun: WeaponStats;
  rockets: WeaponStats;
  missiles: WeaponStats;
}

export type UpgradeTiers = Partial<Record<UpgradeId, number>>;

/** Reads the effective value for an upgrade at the player's current tier. */
function statFor(tiers: UpgradeTiers, id: UpgradeId, fallback: number): number {
  const def = upgradeDef(id);
  if (!def) return fallback;
  return valueAtTier(def, tiers[id] ?? 0);
}

export function deriveStats(tiers: UpgradeTiers): PlayerStats {
  const gun = PLAYER_WEAPONS.chaingun;
  const rockets = PLAYER_WEAPONS.rockets;
  const missiles = PLAYER_WEAPONS.missiles;

  return {
    maxArmor: statFor(tiers, 'airframe.maxArmor', 140),
    armorRegen: statFor(tiers, 'airframe.armorRegen', 0),
    maxFuel: statFor(tiers, 'engine.fuelCapacity', 100),
    fuelBurnScale: statFor(tiers, 'engine.fuelEfficiency', 1),
    collisionResist: statFor(tiers, 'airframe.collisionResist', 0),
    thrust: statFor(tiers, 'engine.acceleration', 1150),
    maxSpeed: statFor(tiers, 'engine.topSpeed', 640),
    cargoMultiplier: statFor(tiers, 'systems.cargo', 1),
    radarRange: statFor(tiers, 'systems.radarRange', 1800),
    warningRange: statFor(tiers, 'systems.missileWarning', 0),
    flareCapacity: statFor(tiers, 'systems.flares', 0),
    missileLocks: statFor(tiers, 'missiles.dualLock', 1),

    chaingun: {
      fireInterval: statFor(tiers, 'chaingun.fireRate', gun.fireInterval),
      damage: statFor(tiers, 'chaingun.damage', gun.damage),
      capacity: statFor(tiers, 'chaingun.capacity', 1200),
      spread: statFor(tiers, 'chaingun.spread', gun.spread),
      salvo: gun.salvo,
      splashRadius: gun.splashRadius,
      splashDamage: gun.splashDamage,
      lockTime: gun.lockTime,
      projectileSpeed: gun.projectileSpeed,
      range: gun.range,
      turnRate: gun.turnRate,
    },

    rockets: {
      fireInterval: statFor(tiers, 'rockets.reload', rockets.fireInterval),
      damage: rockets.damage,
      capacity: statFor(tiers, 'rockets.capacity', 76),
      spread: rockets.spread,
      salvo: statFor(tiers, 'rockets.salvoSize', rockets.salvo),
      splashRadius: statFor(tiers, 'rockets.splashRadius', rockets.splashRadius),
      splashDamage: rockets.splashDamage,
      lockTime: rockets.lockTime,
      projectileSpeed: rockets.projectileSpeed,
      range: rockets.range,
      turnRate: rockets.turnRate,
    },

    missiles: {
      fireInterval: missiles.fireInterval,
      damage: statFor(tiers, 'missiles.damage', missiles.damage),
      capacity: statFor(tiers, 'missiles.capacity', 12),
      spread: missiles.spread,
      salvo: missiles.salvo,
      splashRadius: missiles.splashRadius,
      splashDamage: missiles.splashDamage,
      lockTime: statFor(tiers, 'missiles.lockSpeed', missiles.lockTime),
      projectileSpeed: missiles.projectileSpeed,
      range: missiles.range,
      turnRate: missiles.turnRate,
    },
  };
}
