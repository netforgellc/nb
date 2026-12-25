/**
 * Combat: player weapons, lock-on, and projectile resolution (SPEC §4.3).
 *
 * Owns the player's firing state and resolves every active projectile against
 * the target registry each simulation step. Ballistics live in
 * `entities/projectiles.ts`; this module decides what a hit means.
 *
 * All weapon numbers come from `PlayerStats`, so purchased upgrades take effect
 * by handing over a new stats object (SPEC §7.2).
 */

import { Action, Input } from '@/core/input';
import { angleTo, fromAngle, vec2, type Vec2 } from '@/core/math';
import type { Rng } from '@/core/rng';
import type { Damageable } from '@/entities/combatTypes';
import { isHostile } from '@/entities/combatTypes';
import type { Projectile, ProjectilePool } from '@/entities/projectiles';
import type { EffectPool } from '@/systems/effects';
import type { PlayerStats, WeaponStats } from '@/systems/playerStats';
import type { SpatialHash } from '@/systems/spatialHash';
import type { PlayerWeaponId } from '@/data/weapons';

/** Muzzle offset from the heli centre, along the nose. */
const MUZZLE_OFFSET = 58;

/** Radius used for the broad-phase query around a projectile. */
const IMPACT_QUERY_RADIUS = 64;

/** Trigger binding per weapon (SPEC §4.4). */
const TRIGGERS: Readonly<Record<PlayerWeaponId, Action>> = {
  chaingun: Action.ChainGun,
  rockets: Action.Rockets,
  missiles: Action.Missiles,
};

const WEAPON_IDS: readonly PlayerWeaponId[] = ['chaingun', 'rockets', 'missiles'];

export interface PlayerShooter {
  readonly position: Vec2;
  /** Nose direction; weapons fire along this. */
  readonly noseAngle: number;
}

export class CombatSystem {
  /** Remaining rounds per weapon. */
  readonly ammo: Record<PlayerWeaponId, number>;

  private stats: PlayerStats;

  private readonly cooldowns: Record<PlayerWeaponId, number> = {
    chaingun: 0,
    rockets: 0,
    missiles: 0,
  };

  /** Currently tracked missile targets, nearest first. */
  private readonly lockTargets: Damageable[] = [];
  private lockProgress = 0;
  flares = 0;
  /** Seconds remaining of spoofed incoming missiles after a flare pop. */
  flareSpoof = 0;
  onGunFire: (() => void) | null = null;
  onRocketFire: (() => void) | null = null;
  onMissileFire: (() => void) | null = null;
  onFlare: (() => void) | null = null;

  private readonly candidates: Damageable[] = [];
  private readonly inRange: Damageable[] = [];
  private readonly muzzle: Vec2 = vec2();

  constructor(
    private readonly projectiles: ProjectilePool,
    private readonly effects: EffectPool,
    private readonly hash: SpatialHash,
    private readonly rng: Rng,
    stats: PlayerStats,
  ) {
    this.stats = stats;
    this.ammo = {
      chaingun: stats.chaingun.capacity,
      rockets: stats.rockets.capacity,
      missiles: stats.missiles.capacity,
    };
  }

  private weapon(id: PlayerWeaponId): WeaponStats {
    return this.stats[id];
  }

  /** Magazine ceiling for the HUD. */
  capacity(id: PlayerWeaponId): number {
    return this.weapon(id).capacity;
  }

  get lockedTarget(): Damageable | null {
    return this.lockTargets[0] ?? null;
  }

  get lockedTargets(): readonly Damageable[] {
    return this.lockTargets;
  }

  /** True once the missile seeker has held the target long enough to fire. */
  get lockReady(): boolean {
    return this.lockTargets.length > 0 && this.lockProgress >= this.stats.missiles.lockTime;
  }

  get lockFraction(): number {
    if (this.lockTargets.length === 0) return 0;
    return Math.min(1, this.lockProgress / this.stats.missiles.lockTime);
  }

  /** Applies purchased upgrades, re-clamping magazines to the new ceilings. */
  applyStats(stats: PlayerStats): void {
    this.stats = stats;
    for (const id of WEAPON_IDS) {
      this.ammo[id] = Math.min(this.ammo[id], this.weapon(id).capacity);
    }
    this.flares = Math.min(this.flares, stats.flareCapacity);
  }

  /** Refills every magazine (base pad rearm, SPEC §5.1). */
  rearm(): void {
    for (const id of WEAPON_IDS) {
      this.ammo[id] = this.weapon(id).capacity;
    }
    this.flares = this.stats.flareCapacity;
  }

  /** Partial rearm, used by the pad over time and by ammo pickups. */
  addAmmoFraction(fraction: number): void {
    for (const id of WEAPON_IDS) {
      const cap = this.weapon(id).capacity;
      this.ammo[id] = Math.min(cap, this.ammo[id] + cap * fraction);
    }
    this.flares = Math.min(this.stats.flareCapacity, this.flares + this.stats.flareCapacity * fraction);
  }

  /**
   * One simulation step: advance cooldowns, maintain lock, fire held triggers,
   * then resolve projectile impacts.
   */
  update(shooter: PlayerShooter | null, targets: readonly Damageable[], dt: number): void {
    this.hash.rebuild(targets);

    for (const id of WEAPON_IDS) {
      if (this.cooldowns[id] > 0) this.cooldowns[id] -= dt;
    }

    if (this.flareSpoof > 0) this.flareSpoof = Math.max(0, this.flareSpoof - dt);

    if (shooter) {
      this.updateLock(shooter, targets, dt);
      if (Input.pressed(Action.Flares)) this.popFlares();
      for (const id of WEAPON_IDS) {
        if (Input.isDown(TRIGGERS[id])) this.tryFire(id, shooter);
      }
    } else {
      this.lockTargets.length = 0;
      this.lockProgress = 0;
    }

    this.projectiles.update(dt);
    this.resolveImpacts(targets);
  }

  /**
   * Keeps the seeker on the nearest hostile in range. `Tab` steps to the next
   * candidate by distance, wrapping around (SPEC §4.4 cycle target).
   */
  private updateLock(shooter: PlayerShooter, targets: readonly Damageable[], dt: number): void {
    const range = this.stats.missiles.range;
    const list = this.inRange;
    list.length = 0;

    for (const target of targets) {
      if (!target.alive || !isHostile('player', target.faction)) continue;
      const dx = target.position.x - shooter.position.x;
      const dy = target.position.y - shooter.position.y;
      if (dx * dx + dy * dy <= range * range) list.push(target);
    }

    if (list.length === 0) {
      this.lockTargets.length = 0;
      this.lockProgress = 0;
      return;
    }

    list.sort(
      (a, b) =>
        Math.hypot(a.position.x - shooter.position.x, a.position.y - shooter.position.y) -
        Math.hypot(b.position.x - shooter.position.x, b.position.y - shooter.position.y),
    );

    const lockCount = Math.max(1, Math.round(this.stats.missileLocks));
    const next = list.slice(0, lockCount);

    if (Input.pressed(Action.CycleTarget) && list.length > 0) {
      const current = this.lockTargets[0] ? list.indexOf(this.lockTargets[0]) : -1;
      const start = (current + 1) % list.length;
      this.lockTargets.length = 0;
      for (let i = 0; i < lockCount && i < list.length; i++) {
        const candidate = list[(start + i) % list.length];
        if (candidate) this.lockTargets.push(candidate);
      }
      this.lockProgress = 0;
      return;
    }

    const same =
      next.length === this.lockTargets.length &&
      next.every((target, index) => this.lockTargets[index] === target);
    if (!same) {
      this.lockTargets.length = 0;
      this.lockTargets.push(...next);
      this.lockProgress = 0;
      return;
    }

    this.lockProgress += dt;
  }

  private tryFire(id: PlayerWeaponId, shooter: PlayerShooter): void {
    const spec = this.weapon(id);
    if (this.cooldowns[id] > 0) return;
    if (this.ammo[id] <= 0) return;

    // Hellfires need a finished lock before they will leave the rail.
    if (id === 'missiles' && !this.lockReady) return;

    this.cooldowns[id] = spec.fireInterval;
    this.ammo[id] = Math.max(0, this.ammo[id] - spec.salvo);

    fromAngle(shooter.noseAngle, this.muzzle);
    const originX = shooter.position.x + this.muzzle.x * MUZZLE_OFFSET;
    const originY = shooter.position.y + this.muzzle.y * MUZZLE_OFFSET;

    this.effects.spawn('muzzleFlash', originX, originY, {
      rotation: shooter.noseAngle,
      scale: id === 'chaingun' ? 0.8 : 1.1,
    });

    if (id === 'missiles') {
      this.onMissileFire?.();
      const ready = this.lockTargets.filter((target) => target.alive).slice(0, Math.max(1, spec.salvo));
      for (const target of ready) {
        this.projectiles.spawn({
          kind: 'missile',
          x: originX,
          y: originY,
          angle: angleTo(shooter.position, target.position),
          speed: spec.projectileSpeed,
          range: spec.range,
          damage: spec.damage,
          splashRadius: spec.splashRadius,
          splashDamage: spec.splashDamage,
          turnRate: spec.turnRate,
          faction: 'player',
          target,
        });
      }
      return;
    }

    if (id === 'chaingun') this.onGunFire?.();
    else this.onRocketFire?.();

    const aim = shooter.noseAngle;
    for (let shot = 0; shot < spec.salvo; shot++) {
      this.projectiles.spawn({
        kind: id === 'chaingun' ? 'tracer' : 'rocket',
        x: originX,
        y: originY,
        angle: aim + this.rng.spread(spec.spread),
        speed: spec.projectileSpeed,
        range: spec.range,
        damage: spec.damage,
        splashRadius: spec.splashRadius,
        splashDamage: spec.splashDamage,
        turnRate: spec.turnRate,
        faction: 'player',
        target: null,
      });
    }
  }

  /** Pops one flare and spoofs incoming missiles for a short window. */
  private popFlares(): void {
    if (this.flares < 1 || this.flareSpoof > 0) return;
    this.flares -= 1;
    this.flareSpoof = 2.4;
    this.onFlare?.();
  }

  /** Tests every live projectile against nearby hostiles. */
  private resolveImpacts(targets: readonly Damageable[]): void {
    for (const projectile of this.projectiles.all) {
      if (!projectile.active) continue;

      const hit = this.findHit(projectile);
      if (!hit) continue;

      hit.applyDamage(projectile.damage);

      if (projectile.splashRadius > 0) {
        this.applySplash(projectile, hit, targets);
        this.effects.spawn('explosionSmall', projectile.position.x, projectile.position.y, {
          scale: 0.7,
        });
      }

      this.projectiles.retire(projectile);
    }
  }

  private findHit(projectile: Projectile): Damageable | null {
    const candidates = this.hash.queryCircle(
      projectile.position.x,
      projectile.position.y,
      IMPACT_QUERY_RADIUS,
      this.candidates,
    );

    for (const candidate of candidates) {
      if (!candidate.alive) continue;
      if (!isHostile(projectile.faction, candidate.faction)) continue;

      const dx = candidate.position.x - projectile.position.x;
      const dy = candidate.position.y - projectile.position.y;
      if (dx * dx + dy * dy <= candidate.radius * candidate.radius) return candidate;
    }

    return null;
  }

  /** Area damage falling off linearly to zero at the splash edge. */
  private applySplash(
    projectile: Projectile,
    directHit: Damageable,
    targets: readonly Damageable[],
  ): void {
    for (const target of targets) {
      if (target === directHit || !target.alive) continue;
      if (!isHostile(projectile.faction, target.faction)) continue;

      const distance = Math.hypot(
        target.position.x - projectile.position.x,
        target.position.y - projectile.position.y,
      );
      if (distance > projectile.splashRadius) continue;

      const falloff = 1 - distance / projectile.splashRadius;
      target.applyDamage(projectile.splashDamage * falloff);
    }
  }
}
