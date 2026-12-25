/**
 * Static structures (SPEC §6.2). One class, behaviour switched by `role`:
 *
 *  turret   - engages the player, leading the shot where fire control allows
 *  factory  - produces units until destroyed, capped so it cannot flood
 *  spotter  - raises an area alarm that wakes units with no line of sight
 *  radar    - spotter that also tightens nearby enemy aim
 *  volatile - detonates and damages everything nearby
 *  cache    - showers loot pickups when destroyed
 *  civilian - non-combatant; destroying it costs reputation
 *  passive  - inert damage sponge
 */

import { Container, Sprite } from 'pixi.js';
import { Assets } from '@/core/assets';
import { angleTo, fromAngle, rotateToward, vec2, type Vec2 } from '@/core/math';
import type { Rng } from '@/core/rng';
import type { Damageable, Faction } from '@/entities/combatTypes';
import type { ProjectilePool } from '@/entities/projectiles';
import { leadBearing } from '@/systems/ai';
import type { AlarmNetwork } from '@/systems/alarm';
import type { DecalField } from '@/systems/decals';
import type { EffectPool } from '@/systems/effects';
import type { WorldLayers } from '@/render/layers';
import { ENEMY_WEAPONS, LEADING_WEAPONS } from '@/data/weapons';
import { STRUCTURES, type StructureId, type StructureSpec } from '@/data/structures';
import type { UnitId } from '@/data/units';

export interface StructureDeps {
  layers: WorldLayers;
  projectiles: ProjectilePool;
  effects: EffectPool;
  decals: DecalField;
  alarms: AlarmNetwork;
  onDestroyed: (id: StructureId, cash: number, x: number, y: number) => void;
  /**
   * Factory output request. `onGone` MUST be invoked when the produced unit
   * dies or is despawned, or the factory's cap fills permanently and it stops
   * producing for the rest of the session.
   */
  onProduce: (unit: UnitId, x: number, y: number, onGone: () => void) => void;
  /** Cache loot request. */
  onLoot: (x: number, y: number, drops: number) => void;
  /** Civilian casualty, for the reputation penalty (SPEC §7.1). */
  onCivilianLoss: () => void;
  /** Area damage from a volatile detonation. */
  onBlast: (x: number, y: number, radius: number, damage: number) => void;
}

export class Structure implements Damageable {
  readonly position: Vec2;
  readonly radius: number;
  readonly spec: StructureSpec;
  readonly faction: Faction;

  private hp: number;
  private isAlive = true;
  private cooldown: number;
  private produceTimer: number;
  private liveProduced = 0;
  private turretAngle = 0;

  private readonly view = new Container();
  private readonly body: Sprite;
  private readonly aim: Vec2 = vec2();

  constructor(
    readonly structureId: StructureId,
    x: number,
    y: number,
    private readonly rng: Rng,
    private readonly deps: StructureDeps,
  ) {
    const spec: StructureSpec = STRUCTURES[structureId];
    this.spec = spec;
    this.position = vec2(x, y);
    this.radius = spec.radius;
    this.hp = spec.hp;
    // Villages are neutral: shooting them is possible but penalised.
    this.faction = spec.role === 'civilian' ? 'neutral' : 'enemy';

    this.cooldown = spec.weapon ? rng.range(0, ENEMY_WEAPONS[spec.weapon].fireInterval) : 0;
    this.produceTimer = spec.produceInterval ?? 0;

    this.body = new Sprite(Assets.tex(spec.body));
    this.body.anchor.set(0.5);
    this.view.addChild(this.body);
    this.view.position.set(x, y);
    // Structures are large; anchor depth at their base so units in front overlap.
    this.view.zIndex = y;
    deps.layers.structures.addChild(this.view);
  }

  get alive(): boolean {
    return this.isAlive;
  }

  /** Lets a factory know one of its children died, freeing a slot. */
  releaseProduced(): void {
    if (this.liveProduced > 0) this.liveProduced--;
  }

  applyDamage(amount: number): void {
    if (!this.isAlive) return;

    this.hp -= amount;
    if (this.hp > 0) {
      this.deps.effects.spawn('hitSpark', this.position.x, this.position.y);
      return;
    }

    this.destroy();
  }

  private destroy(): void {
    this.isAlive = false;
    const spec = this.spec;

    const big = spec.deathScale >= 1.5;
    this.deps.effects.spawn(
      big ? 'explosionLarge' : 'explosionSmall',
      this.position.x,
      this.position.y,
      { scale: big ? spec.deathScale / 1.5 : spec.deathScale },
    );

    if (spec.wreck) {
      this.deps.decals.add(spec.wreck, this.position.x, this.position.y, 0, 0.95);
    }

    switch (spec.role) {
      case 'volatile':
        // Chain reaction: hurt everything in the blast, including neighbours.
        this.deps.onBlast(
          this.position.x,
          this.position.y,
          spec.blastRadius ?? 200,
          spec.blastDamage ?? 80,
        );
        this.deps.effects.spawn('explosionLarge', this.position.x, this.position.y, { scale: 1.6 });
        break;

      case 'cache':
        this.deps.onLoot(this.position.x, this.position.y, spec.lootDrops ?? 2);
        break;

      case 'civilian':
        this.deps.onCivilianLoss();
        break;

      default:
        break;
    }

    this.view.destroy({ children: true });
    this.deps.onDestroyed(this.structureId, spec.cash, this.position.x, this.position.y);
  }

  update(playerPosition: Vec2 | null, playerVelocity: Vec2, playerTarget: Damageable | null, dt: number): void {
    if (!this.isAlive) return;

    const spec = this.spec;

    if (spec.role === 'factory') this.updateFactory(dt);

    if (!playerPosition) return;

    const distance = Math.hypot(
      playerPosition.x - this.position.x,
      playerPosition.y - this.position.y,
    );

    // Spotters and radar wake the neighbourhood instead of shooting.
    if ((spec.role === 'spotter' || spec.role === 'radar') && distance <= (spec.range ?? 0)) {
      this.deps.alarms.raise(
        this.position.x,
        this.position.y,
        spec.alarmRadius ?? 1200,
        spec.role === 'radar',
      );
      return;
    }

    if (spec.role !== 'turret' || !spec.weapon) return;

    const weapon = ENEMY_WEAPONS[spec.weapon];
    this.cooldown -= dt;

    if (distance > (spec.range ?? weapon.range)) return;

    const bearing = LEADING_WEAPONS[spec.weapon]
      ? leadBearing(this.position, playerPosition, playerVelocity, weapon.projectileSpeed)
      : angleTo(this.position, playerPosition);

    this.turretAngle = rotateToward(this.turretAngle, bearing, 2.4 * dt);

    if (this.cooldown > 0) return;
    this.cooldown = weapon.fireInterval;
    this.fire(bearing, weapon.kind === 'aaMissile' ? playerTarget : null, spec.weapon);
  }

  /**
   * Removes the structure without the death spectacle, bounty, or role payload
   * (no blast, no loot). Used when a POI streams out; the structure is intact
   * and will be rebuilt identically on the player's return.
   */
  dispose(): void {
    if (!this.isAlive) return;
    this.isAlive = false;
    this.view.destroy({ children: true });
  }

  private updateFactory(dt: number): void {
    const spec = this.spec;
    if (!spec.produces || !spec.produceInterval) return;
    if (this.liveProduced >= (spec.produceCap ?? 2)) return;

    this.produceTimer -= dt;
    if (this.produceTimer > 0) return;

    this.produceTimer = spec.produceInterval;
    this.liveProduced++;
    const angle = this.rng.angle();
    const distance = this.radius + 40;
    this.deps.onProduce(
      spec.produces,
      this.position.x + Math.sin(angle) * distance,
      this.position.y - Math.cos(angle) * distance,
      () => this.releaseProduced(),
    );
  }

  private fire(bearing: number, homingTarget: Damageable | null, weaponId: keyof typeof ENEMY_WEAPONS): void {
    const weapon = ENEMY_WEAPONS[weaponId];

    fromAngle(bearing, this.aim);
    const originX = this.position.x + this.aim.x * this.radius * 0.6;
    const originY = this.position.y + this.aim.y * this.radius * 0.6;

    this.deps.effects.spawn('muzzleFlash', originX, originY, { rotation: bearing, scale: 0.8 });

    const spread = weapon.spread * this.deps.alarms.accuracyScale(this.position.x, this.position.y);

    for (let shot = 0; shot < weapon.salvo; shot++) {
      this.deps.projectiles.spawn({
        kind: weapon.kind,
        x: originX,
        y: originY,
        angle: bearing + this.rng.spread(spread),
        speed: weapon.projectileSpeed,
        range: weapon.range,
        damage: weapon.damage,
        splashRadius: weapon.splashRadius,
        splashDamage: weapon.splashDamage,
        turnRate: weapon.turnRate,
        faction: 'enemy',
        target: weapon.turnRate > 0 ? homingTarget : null,
      });
    }
  }
}
