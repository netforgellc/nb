/**
 * Weapon tuning (SPEC §4.3, §6). Single source of truth for combat numbers;
 * systems read these and never inline damage or cadence.
 *
 * Upgrade tiers (M3) modify the player side at runtime via `PlayerStats`, so
 * nothing here is baked into a system.
 */

export type ProjectileKind = 'tracer' | 'rocket' | 'missile' | 'aaMissile';

export interface WeaponSpec {
  /** Seconds between shots (or salvos). */
  fireInterval: number;
  /** Direct-hit damage. */
  damage: number;
  /** Projectile travel speed, units/s. */
  projectileSpeed: number;
  /** Max effective distance; projectile lifetime derives from this. */
  range: number;
  /** Random aim deviation in radians, applied per projectile. */
  spread: number;
  kind: ProjectileKind;
  /** Projectiles per trigger pull. */
  salvo: number;
  /** Area damage radius on impact; 0 means direct hit only. */
  splashRadius: number;
  /** Area damage at the centre of the splash, falling off to 0 at the edge. */
  splashDamage: number;
  /** Homing turn rate in rad/s; 0 means unguided. */
  turnRate: number;
  /** Seconds of continuous tracking before a launch is permitted. */
  lockTime: number;
}

const NO_HOMING = { turnRate: 0, lockTime: 0 } as const;
const DIRECT_ONLY = { splashRadius: 0, splashDamage: 0 } as const;

/** Player armament. Capacities live in `PLAYER_AMMO`. */
export const PLAYER_WEAPONS = {
  chaingun: {
    fireInterval: 0.085,
    damage: 7,
    projectileSpeed: 1900,
    range: 900,
    spread: 0.05,
    kind: 'tracer',
    salvo: 1,
    ...DIRECT_ONLY,
    ...NO_HOMING,
  },
  rockets: {
    fireInterval: 0.55,
    damage: 45,
    projectileSpeed: 900,
    range: 1150,
    spread: 0.07,
    kind: 'rocket',
    salvo: 2,
    splashRadius: 115,
    splashDamage: 30,
    ...NO_HOMING,
  },
  missiles: {
    fireInterval: 1.1,
    damage: 220,
    projectileSpeed: 1050,
    range: 1700,
    spread: 0,
    kind: 'missile',
    salvo: 1,
    splashRadius: 70,
    splashDamage: 40,
    turnRate: 3.2,
    lockTime: 0.55,
  },
} as const satisfies Record<string, WeaponSpec>;

export type PlayerWeaponId = keyof typeof PLAYER_WEAPONS;

/** Starting/maximum ammunition (SPEC §4.2). */
export const PLAYER_AMMO: Readonly<Record<PlayerWeaponId, number>> = {
  chaingun: 1200,
  rockets: 76,
  missiles: 12,
};

/**
 * Enemy armament, referenced by unit and structure definitions.
 *
 * `LEADING_WEAPONS` marks the fire-control that aims ahead of a moving target
 * (SPEC §6.3 "AA/SAM lead the target"). Light automatic weapons deliberately do
 * not lead, which is what makes them survivable at speed.
 */
export const ENEMY_WEAPONS = {
  infantryRifle: {
    fireInterval: 0.75,
    damage: 1.6,
    projectileSpeed: 1400,
    range: 470,
    spread: 0.1,
    kind: 'tracer',
    salvo: 1,
    ...DIRECT_ONLY,
    ...NO_HOMING,
  },
  jeepMg: {
    fireInterval: 0.22,
    damage: 3.5,
    projectileSpeed: 1500,
    range: 640,
    spread: 0.07,
    kind: 'tracer',
    salvo: 1,
    ...DIRECT_ONLY,
    ...NO_HOMING,
  },
  apcCannon: {
    fireInterval: 0.9,
    damage: 9,
    projectileSpeed: 1350,
    range: 780,
    spread: 0.045,
    kind: 'tracer',
    salvo: 2,
    splashRadius: 40,
    splashDamage: 4,
    ...NO_HOMING,
  },
  boatGun: {
    fireInterval: 0.3,
    damage: 4.5,
    projectileSpeed: 1450,
    range: 700,
    spread: 0.06,
    kind: 'tracer',
    salvo: 1,
    ...DIRECT_ONLY,
    ...NO_HOMING,
  },
  tankCannon: {
    fireInterval: 2.1,
    damage: 14,
    projectileSpeed: 1300,
    range: 950,
    spread: 0.025,
    kind: 'tracer',
    salvo: 1,
    splashRadius: 60,
    splashDamage: 6,
    ...NO_HOMING,
  },
  heliRockets: {
    fireInterval: 1.35,
    damage: 14,
    projectileSpeed: 980,
    range: 1000,
    spread: 0.06,
    kind: 'rocket',
    salvo: 2,
    splashRadius: 70,
    splashDamage: 7,
    ...NO_HOMING,
  },
  aaCannon: {
    fireInterval: 0.5,
    damage: 4,
    projectileSpeed: 1550,
    range: 1150,
    spread: 0.035,
    kind: 'tracer',
    salvo: 2,
    ...DIRECT_ONLY,
    ...NO_HOMING,
  },
  samMissile: {
    fireInterval: 3.4,
    damage: 18,
    projectileSpeed: 620,
    range: 1800,
    spread: 0,
    kind: 'aaMissile',
    salvo: 1,
    splashRadius: 90,
    splashDamage: 8,
    // Slow and loose enough to break with flares or hard manoeuvring.
    turnRate: 1.7,
    lockTime: 0,
  },
} as const satisfies Record<string, WeaponSpec>;

export type EnemyWeaponId = keyof typeof ENEMY_WEAPONS;

/** Fire-control that aims ahead of a moving target (SPEC §6.3). */
export const LEADING_WEAPONS: Readonly<Record<EnemyWeaponId, boolean>> = {
  infantryRifle: false,
  jeepMg: false,
  apcCannon: true,
  boatGun: false,
  tankCannon: true,
  heliRockets: true,
  aaCannon: true,
  samMissile: true,
};
