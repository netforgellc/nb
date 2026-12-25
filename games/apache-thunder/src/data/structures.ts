/**
 * Enemy and neutral structure definitions (SPEC §6.2).
 *
 * `role` drives behaviour; everything else is presentation and balance. Roles
 * are handled in `entities/structure.ts`, so adding a structure is a data edit.
 */

import type { TextureId } from '@/core/assets';
import type { EnemyWeaponId } from './weapons';
import type { UnitId } from './units';

export type StructureRole =
  /** Inert damage sponge. */
  | 'passive'
  /** Shoots at the player. */
  | 'turret'
  /** Periodically produces units until destroyed. */
  | 'factory'
  /** Widens the alert radius for nearby units. */
  | 'spotter'
  /** Spotter that also tightens nearby enemy aim. */
  | 'radar'
  /** Detonates violently and damages neighbours. */
  | 'volatile'
  /** Drops loot pickups when destroyed. */
  | 'cache'
  /** Non-combatant; damaging it costs reputation. */
  | 'civilian';

export interface StructureSpec {
  hp: number;
  /** Collision + hit radius. */
  radius: number;
  cash: number;
  body: TextureId;
  role: StructureRole;
  /** Explosion scale on death. */
  deathScale: number;
  /** Rubble decal left behind; omitted for civilian huts. */
  wreck?: TextureId;
  /** Turret armament. */
  weapon?: EnemyWeaponId;
  /** Engagement range for turrets and spotters. */
  range?: number;
  /** Unit produced by a factory, and the interval in seconds. */
  produces?: UnitId;
  produceInterval?: number;
  /** Cap on simultaneously live produced units. */
  produceCap?: number;
  /** Radius of the alarm a spotter raises. */
  alarmRadius?: number;
  /** Blast radius and damage for volatile structures. */
  blastRadius?: number;
  blastDamage?: number;
  /** Number of loot pickups dropped by a cache. */
  lootDrops?: number;
}

export type StructureId =
  | 'enemyHq'
  | 'aaTurret'
  | 'samSite'
  | 'bunker'
  | 'radarTower'
  | 'watchtower'
  | 'fuelDepot'
  | 'barracks'
  | 'warehouse'
  | 'villageHouse'
  | 'powCamp'
  | 'bridge';

export const STRUCTURES: Readonly<Record<StructureId, StructureSpec>> = {
  enemyHq: {
    hp: 900,
    radius: 150,
    cash: 2200,
    body: 'struct.enemyHq',
    role: 'factory',
    deathScale: 2.4,
    wreck: 'struct.rubble',
    produces: 'jeep',
    produceInterval: 14,
    produceCap: 3,
  },
  aaTurret: {
    hp: 110,
    radius: 40,
    cash: 320,
    body: 'struct.aaTurret',
    role: 'turret',
    deathScale: 0.9,
    wreck: 'struct.rubble',
    weapon: 'aaCannon',
    range: 1150,
  },
  samSite: {
    hp: 160,
    radius: 52,
    cash: 640,
    body: 'struct.samSite',
    role: 'turret',
    deathScale: 1.2,
    wreck: 'struct.rubble',
    weapon: 'samMissile',
    range: 2100,
  },
  bunker: {
    hp: 340,
    radius: 54,
    cash: 380,
    body: 'struct.bunker',
    role: 'passive',
    deathScale: 1.3,
    wreck: 'struct.rubble',
  },
  radarTower: {
    hp: 140,
    radius: 48,
    cash: 560,
    body: 'struct.radarTower',
    role: 'radar',
    deathScale: 1.1,
    wreck: 'struct.rubble',
    alarmRadius: 2600,
    range: 2600,
  },
  watchtower: {
    hp: 70,
    radius: 32,
    cash: 180,
    body: 'struct.watchtower',
    role: 'spotter',
    deathScale: 0.7,
    wreck: 'struct.rubble',
    alarmRadius: 1500,
    range: 1500,
  },
  fuelDepot: {
    hp: 190,
    radius: 66,
    cash: 900,
    body: 'struct.fuelDepot',
    role: 'volatile',
    deathScale: 2.1,
    wreck: 'struct.rubble',
    blastRadius: 320,
    blastDamage: 120,
  },
  barracks: {
    hp: 260,
    radius: 68,
    cash: 480,
    body: 'struct.barracks',
    role: 'factory',
    deathScale: 1.5,
    wreck: 'struct.rubble',
    produces: 'infantry',
    produceInterval: 7,
    produceCap: 4,
  },
  warehouse: {
    hp: 300,
    radius: 82,
    cash: 700,
    body: 'struct.warehouse',
    role: 'cache',
    deathScale: 1.7,
    wreck: 'struct.rubble',
    lootDrops: 4,
  },
  villageHouse: {
    hp: 120,
    radius: 52,
    cash: 0,
    body: 'struct.villageHouse',
    role: 'civilian',
    deathScale: 1.1,
    wreck: 'struct.rubble',
  },
  powCamp: {
    hp: 220,
    radius: 70,
    cash: 260,
    body: 'struct.powCamp',
    role: 'passive',
    deathScale: 1.4,
    wreck: 'struct.rubble',
  },
  bridge: {
    hp: 280,
    radius: 96,
    cash: 340,
    body: 'struct.bridge',
    role: 'passive',
    deathScale: 1.6,
    // Dropping the span leaves the wrecked deck, not generic rubble.
    wreck: 'struct.bridgeDestroyed',
  },
};
