/**
 * Enemy unit statistics (SPEC §6.1).
 *
 * `domain` decides where a unit may travel and how it is drawn: land units
 * refuse water, boats refuse land, air units ignore terrain entirely and carry a
 * rotor overlay plus an offset drop-shadow.
 */

import type { TextureId } from '@/core/assets';
import type { EnemyWeaponId } from './weapons';

export type UnitDomain = 'land' | 'water' | 'air';

/**
 * Declared as a standalone union rather than derived from `UNITS`, because
 * `UnitSpec.deploys` refers back to a unit id — deriving the id from the table
 * would make the table's type reference itself.
 */
export type UnitId =
  | 'infantry'
  | 'jeep'
  | 'apc'
  | 'tank'
  | 'samMobile'
  | 'patrolBoat'
  | 'enemyHeli';

export interface UnitSpec {
  hp: number;
  /** Travel speed, units/s. */
  speed: number;
  /** Distance at which the unit notices the player unaided. */
  sensorRange: number;
  /** Preferred standoff distance; the unit stops closing here. */
  standoff: number;
  /** Collision radius. */
  radius: number;
  /** Bounty on destruction (SPEC §7.1). */
  cash: number;
  weapon: EnemyWeaponId;
  body: TextureId;
  /** Independently-aiming turret, drawn over the hull. */
  turret?: TextureId;
  /** Shadow sprite for flying units; ground units bake their own. */
  shadow?: TextureId;
  /** Rotor disc overlay for flying units. */
  rotor?: TextureId;
  domain: UnitDomain;
  /** Hull turn rate, rad/s. */
  turnRate: number;
  /** Explosion scale on death. */
  deathScale: number;
  /** Damage dealt to the player on collision (SPEC §4.2). */
  ramDamage: number;
  /** Unit released periodically while engaging, e.g. APC troop drops. */
  deploys?: UnitId;
}

export const UNITS: Readonly<Record<UnitId, UnitSpec>> = {
  infantry: {
    hp: 18,
    speed: 58,
    sensorRange: 700,
    standoff: 290,
    radius: 16,
    cash: 40,
    weapon: 'infantryRifle',
    body: 'unit.infantry',
    domain: 'land',
    turnRate: 3.4,
    deathScale: 0.45,
    ramDamage: 0,
  },
  jeep: {
    hp: 45,
    speed: 205,
    sensorRange: 950,
    standoff: 430,
    radius: 34,
    cash: 120,
    weapon: 'jeepMg',
    body: 'unit.jeep',
    domain: 'land',
    turnRate: 2.6,
    deathScale: 0.8,
    ramDamage: 6,
  },
  apc: {
    hp: 125,
    speed: 148,
    sensorRange: 1000,
    standoff: 520,
    radius: 40,
    cash: 260,
    weapon: 'apcCannon',
    body: 'unit.apc',
    domain: 'land',
    turnRate: 1.8,
    deathScale: 1,
    ramDamage: 10,
    deploys: 'infantry',
  },
  tank: {
    hp: 185,
    speed: 92,
    sensorRange: 1050,
    standoff: 700,
    radius: 48,
    cash: 400,
    weapon: 'tankCannon',
    body: 'unit.tankHull',
    turret: 'unit.tankTurret',
    domain: 'land',
    turnRate: 1.1,
    deathScale: 1.25,
    ramDamage: 14,
  },
  samMobile: {
    hp: 140,
    speed: 84,
    sensorRange: 1900,
    standoff: 1350,
    radius: 44,
    cash: 520,
    weapon: 'samMissile',
    body: 'unit.samMobile',
    domain: 'land',
    turnRate: 1.2,
    deathScale: 1.15,
    ramDamage: 10,
  },
  patrolBoat: {
    hp: 95,
    speed: 178,
    sensorRange: 1150,
    standoff: 620,
    radius: 38,
    cash: 300,
    weapon: 'boatGun',
    body: 'unit.patrolBoat',
    domain: 'water',
    turnRate: 1.5,
    deathScale: 1,
    ramDamage: 8,
  },
  enemyHeli: {
    hp: 165,
    speed: 265,
    sensorRange: 1700,
    standoff: 640,
    radius: 46,
    cash: 650,
    weapon: 'heliRockets',
    body: 'unit.enemyHeliBody',
    shadow: 'unit.enemyHeliShadow',
    rotor: 'heli.rotor',
    domain: 'air',
    turnRate: 2.3,
    deathScale: 1.2,
    ramDamage: 18,
  },
};

/** Units that can be placed on dry land. */
export const LAND_UNITS: readonly UnitId[] = ['infantry', 'jeep', 'apc', 'tank', 'samMobile'];
