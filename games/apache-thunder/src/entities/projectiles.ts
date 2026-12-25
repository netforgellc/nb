/**
 * Pooled projectiles (IMPLEMENTATION_PLAN M2).
 *
 * The pool owns motion, homing, and lifetime. Collision resolution lives in
 * `systems/combat.ts`, which walks the active list — keeping ballistics and
 * damage rules separable.
 *
 * Art is authored nose-up (ART_REQUEST §0), so sprite rotation is the velocity
 * angle with no offset.
 */

import { Container, Sprite } from 'pixi.js';
import { Assets, type TextureId } from '@/core/assets';
import { angleOf, fromAngle, rotateToward, vec2, type Vec2 } from '@/core/math';
import type { Damageable, Faction } from '@/entities/combatTypes';
import type { WorldLayers } from '@/render/layers';
import type { ProjectileKind } from '@/data/weapons';

const POOL_SIZE = 320;

const KIND_TEXTURE: Readonly<Record<ProjectileKind, TextureId>> = {
  tracer: 'fx.tracer',
  rocket: 'fx.rocket',
  missile: 'fx.missile',
  aaMissile: 'fx.aaMissile',
};

/** Emissive rounds read better added onto the scene. */
const ADDITIVE_KINDS: Readonly<Record<ProjectileKind, boolean>> = {
  tracer: true,
  rocket: false,
  missile: false,
  aaMissile: false,
};

export interface Projectile {
  active: boolean;
  kind: ProjectileKind;
  readonly position: Vec2;
  readonly velocity: Vec2;
  /** Remaining lifetime in seconds; derived from weapon range / speed. */
  ttl: number;
  damage: number;
  splashRadius: number;
  splashDamage: number;
  /** Homing rate in rad/s; 0 for unguided. */
  turnRate: number;
  faction: Faction;
  /** Homing target; cleared when it dies. */
  target: Damageable | null;
  sprite: Sprite;
}

export interface SpawnProjectile {
  kind: ProjectileKind;
  x: number;
  y: number;
  /** Launch direction in radians (0 = north). */
  angle: number;
  speed: number;
  range: number;
  damage: number;
  splashRadius: number;
  splashDamage: number;
  turnRate: number;
  faction: Faction;
  target?: Damageable | null;
}

export class ProjectilePool {
  private readonly layer = new Container({ label: 'projectiles' });
  private readonly items: Projectile[] = [];
  private readonly heading: Vec2 = vec2();

  constructor(layers: WorldLayers) {
    layers.projectiles.addChild(this.layer);

    for (let i = 0; i < POOL_SIZE; i++) {
      const sprite = new Sprite();
      sprite.anchor.set(0.5);
      sprite.visible = false;
      this.layer.addChild(sprite);

      this.items.push({
        active: false,
        kind: 'tracer',
        position: vec2(),
        velocity: vec2(),
        ttl: 0,
        damage: 0,
        splashRadius: 0,
        splashDamage: 0,
        turnRate: 0,
        faction: 'enemy',
        target: null,
        sprite,
      });
    }
  }

  get activeCount(): number {
    let count = 0;
    for (const item of this.items) {
      if (item.active) count++;
    }
    return count;
  }

  /** All slots, active or not. Callers must check `active`. */
  get all(): readonly Projectile[] {
    return this.items;
  }

  /** Fires a projectile. Silently drops the shot if the pool is saturated. */
  spawn(config: SpawnProjectile): void {
    const slot = this.items.find((item) => !item.active);
    if (!slot) return;

    fromAngle(config.angle, this.heading);

    slot.active = true;
    slot.kind = config.kind;
    slot.position.x = config.x;
    slot.position.y = config.y;
    slot.velocity.x = this.heading.x * config.speed;
    slot.velocity.y = this.heading.y * config.speed;
    slot.ttl = config.range / config.speed;
    slot.damage = config.damage;
    slot.splashRadius = config.splashRadius;
    slot.splashDamage = config.splashDamage;
    slot.turnRate = config.turnRate;
    slot.faction = config.faction;
    slot.target = config.target ?? null;

    slot.sprite.texture = Assets.tex(KIND_TEXTURE[config.kind]);
    slot.sprite.blendMode = ADDITIVE_KINDS[config.kind] ? 'add' : 'normal';
    slot.sprite.visible = true;
    slot.sprite.rotation = config.angle;
    slot.sprite.position.set(config.x, config.y);
  }

  /** Retires a projectile (impact or expiry). */
  retire(projectile: Projectile): void {
    projectile.active = false;
    projectile.target = null;
    projectile.sprite.visible = false;
  }

  /**
   * Breaks the lock of every enemy homing round (flare countermeasure,
   * SPEC §7.2 systems.flares). The rounds keep flying, they just stop tracking.
   */
  spoofEnemyHoming(): number {
    let spoofed = 0;
    for (const item of this.items) {
      if (!item.active || item.faction !== 'enemy' || item.turnRate <= 0) continue;
      if (!item.target) continue;
      item.target = null;
      spoofed++;
    }
    return spoofed;
  }

  /**
   * Nearest live enemy homing round still tracking `target`, for the
   * missile-warning receiver. Returns null when nothing is inbound.
   */
  nearestIncoming(target: Damageable, range: number): Projectile | null {
    let best: Projectile | null = null;
    let bestDistanceSq = range * range;

    for (const item of this.items) {
      if (!item.active || item.faction !== 'enemy' || item.turnRate <= 0) continue;
      if (item.target !== target) continue;
      const dx = item.position.x - target.position.x;
      const dy = item.position.y - target.position.y;
      const distanceSq = dx * dx + dy * dy;
      if (distanceSq > bestDistanceSq) continue;
      bestDistanceSq = distanceSq;
      best = item;
    }

    return best;
  }

  /** Integrates motion and homing, retiring anything that times out. */
  update(dt: number): void {
    for (const item of this.items) {
      if (!item.active) continue;

      item.ttl -= dt;
      if (item.ttl <= 0) {
        this.retire(item);
        continue;
      }

      if (item.turnRate > 0) {
        if (item.target && !item.target.alive) item.target = null;
        if (item.target) this.steer(item, dt);
      }

      item.position.x += item.velocity.x * dt;
      item.position.y += item.velocity.y * dt;

      item.sprite.position.set(item.position.x, item.position.y);
      item.sprite.rotation = angleOf(item.velocity);
    }
  }

  /** Rotates velocity toward the target without changing speed. */
  private steer(item: Projectile, dt: number): void {
    const target = item.target;
    if (!target) return;

    const speed = Math.hypot(item.velocity.x, item.velocity.y);
    const desired = Math.atan2(
      target.position.x - item.position.x,
      -(target.position.y - item.position.y),
    );
    const next = rotateToward(angleOf(item.velocity), desired, item.turnRate * dt);

    fromAngle(next, this.heading);
    item.velocity.x = this.heading.x * speed;
    item.velocity.y = this.heading.y * speed;
  }
}
