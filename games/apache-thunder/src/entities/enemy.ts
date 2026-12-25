/**
 * Enemy unit: land, water, or air (SPEC §6.1).
 *
 * Decisions live in `AiBrain`; this class owns presentation and the movement
 * rules that depend on domain — land units refuse water, boats refuse land, air
 * units ignore terrain and carry a rotor overlay plus an offset shadow.
 */

import { Container, Sprite } from 'pixi.js';
import { Assets } from '@/core/assets';
import { angleOf, angleTo, fromAngle, rotateToward, vec2, type Vec2 } from '@/core/math';
import type { Rng } from '@/core/rng';
import type { Damageable, Faction } from '@/entities/combatTypes';
import type { ProjectilePool } from '@/entities/projectiles';
import { AiBrain, AiState, applySeparation, leadBearing } from '@/systems/ai';
import type { AlarmNetwork } from '@/systems/alarm';
import type { DecalField } from '@/systems/decals';
import type { EffectPool } from '@/systems/effects';
import type { WorldLayers } from '@/render/layers';
import { ENEMY_WEAPONS, LEADING_WEAPONS } from '@/data/weapons';
import { UNITS, type UnitId, type UnitSpec } from '@/data/units';
import { HELI } from '@/data/tuning';
import { Biome, biomeAt } from '@/world/biomes';
import type { WorldNoise } from '@/world/noise';

/** Separation radius multiplier, relative to unit radius. */
const SEPARATION_SCALE = 2.6;

/** Interval between APC-style troop deployments while engaging. */
const DEPLOY_INTERVAL = 9;

/** How close a unit must get to call a mission destination reached. */
const DESTINATION_REACHED = 140;

export interface EnemyDeps {
  layers: WorldLayers;
  projectiles: ProjectilePool;
  effects: EffectPool;
  decals: DecalField;
  alarms: AlarmNetwork;
  noise: WorldNoise;
  /** Economy hook for bounties. */
  onDestroyed: (unit: UnitId, cash: number, x: number, y: number) => void;
  /** Requests a unit spawn, used by APC troop drops. */
  onDeploy: (unit: UnitId, x: number, y: number) => void;
}

export class EnemyUnit implements Damageable {
  readonly faction: Faction = 'enemy';
  readonly position: Vec2;
  readonly radius: number;
  readonly spec: UnitSpec;

  private hp: number;
  private isAlive = true;
  private heading: number;
  private turretAngle: number;
  private cooldown: number;
  private deployTimer = DEPLOY_INTERVAL;
  private destination: Vec2 | null = null;
  private arrived = false;

  private readonly brain: AiBrain;
  private readonly view = new Container();
  private readonly hull: Sprite;
  private readonly turret: Sprite | null;
  private readonly rotor: Sprite | null;
  private readonly shadow: Sprite | null;
  private readonly step: Vec2 = vec2();
  private rotorAngle = 0;

  constructor(
    readonly unitId: UnitId,
    x: number,
    y: number,
    private readonly rng: Rng,
    private readonly deps: EnemyDeps,
  ) {
    const spec: UnitSpec = UNITS[unitId];
    this.spec = spec;
    this.position = vec2(x, y);
    this.radius = spec.radius;
    this.hp = spec.hp;
    this.heading = rng.angle();
    this.turretAngle = this.heading;
    this.cooldown = rng.range(0, ENEMY_WEAPONS[spec.weapon].fireInterval);
    this.brain = new AiBrain(rng, vec2(x, y));

    this.hull = new Sprite(Assets.tex(spec.body));
    this.hull.anchor.set(0.5);
    this.hull.rotation = this.heading;
    this.view.addChild(this.hull);

    this.turret = spec.turret ? new Sprite(Assets.tex(spec.turret)) : null;
    if (this.turret) {
      this.turret.anchor.set(0.5);
      this.view.addChild(this.turret);
    }

    // Flying units get a spinning disc and a ground shadow, like the player.
    this.rotor = spec.rotor ? new Sprite(Assets.tex(spec.rotor)) : null;
    if (this.rotor) {
      this.rotor.anchor.set(0.5);
      this.rotor.alpha = HELI.rotorAlpha;
      this.view.addChild(this.rotor);
    }

    this.shadow = spec.shadow ? new Sprite(Assets.tex(spec.shadow)) : null;
    if (this.shadow) {
      this.shadow.anchor.set(0.5);
      this.shadow.alpha = HELI.shadowAlpha;
      deps.layers.groundShadows.addChild(this.shadow);
    }

    this.view.position.set(x, y);
    this.view.zIndex = y;
    deps.layers.units.addChild(this.view);
  }

  get alive(): boolean {
    return this.isAlive;
  }

  get state(): AiState {
    return this.brain.currentState;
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

  /**
   * Mission travel goal (convoy destination, commander escape point). While set
   * the unit drives toward it instead of patrolling.
   */
  setDestination(x: number, y: number): void {
    this.destination = vec2(x, y);
    this.arrived = false;
  }

  /** True once a unit with a destination has reached it. */
  get reachedDestination(): boolean {
    return this.arrived;
  }

  private destroy(): void {
    this.isAlive = false;

    this.deps.effects.spawn('explosionSmall', this.position.x, this.position.y, {
      scale: this.spec.deathScale,
    });

    // Air units leave nothing on the ground; everything else leaves a hull.
    if (this.spec.domain !== 'air') {
      this.deps.decals.add('fx.decalCrater', this.position.x, this.position.y, this.heading, 0.75);
      if (this.spec.domain === 'land') {
        this.deps.decals.add('prop.wreck', this.position.x, this.position.y, this.heading);
      }
    }

    this.view.destroy({ children: true });
    this.shadow?.destroy();
    this.deps.onDestroyed(this.unitId, this.spec.cash, this.position.x, this.position.y);
  }

  /**
   * One simulation step. `neighbours` is used only for separation, so passing a
   * short local list is fine.
   */
  update(
    playerPosition: Vec2 | null,
    playerVelocity: Vec2,
    playerTarget: Damageable | null,
    neighbours: readonly Damageable[],
    dt: number,
  ): void {
    if (!this.isAlive) return;

    const spec = this.spec;
    const weapon = ENEMY_WEAPONS[spec.weapon];
    this.cooldown -= dt;

    const decision = this.brain.think(
      {
        self: this.position,
        target: playerPosition,
        targetVelocity: playerVelocity,
        sensorRange: spec.sensorRange,
        alerted: this.deps.alarms.isAlerted(this.position.x, this.position.y),
        health: this.hp / spec.hp,
        // Infantry hold ground; vehicles withdraw when badly hurt.
        canFlee: spec.domain !== 'air' && this.unitId !== 'infantry',
      },
      spec.standoff,
      dt,
    );

    applySeparation(this.position, neighbours, this.radius * SEPARATION_SCALE, decision.move);

    if (decision.aim !== null) {
      const turnRate = this.turret ? spec.turnRate * 2.2 : spec.turnRate;
      this.turretAngle = rotateToward(this.turretAngle, decision.aim, turnRate * 2.2 * dt);
      this.heading = rotateToward(this.heading, decision.aim, spec.turnRate * dt);
    }

    // A mission destination (convoy run, commander escape) overrides wandering:
    // the unit still aims and shoots, but it is going somewhere.
    if (this.destination) {
      const dx = this.destination.x - this.position.x;
      const dy = this.destination.y - this.position.y;
      const remaining = Math.hypot(dx, dy);
      if (remaining <= DESTINATION_REACHED) {
        this.arrived = true;
      } else {
        decision.move.x = dx / remaining;
        decision.move.y = dy / remaining;
        this.heading = rotateToward(this.heading, angleOf(decision.move), spec.turnRate * dt);
      }
    }

    if (decision.move.x !== 0 || decision.move.y !== 0) {
      this.advance(decision.move, spec.speed * dt);
    }

    if (decision.mayFire && this.cooldown <= 0 && playerPosition) {
      const distance = Math.hypot(
        playerPosition.x - this.position.x,
        playerPosition.y - this.position.y,
      );
      if (distance <= weapon.range) {
        this.fire(playerPosition, playerVelocity, playerTarget);
        this.cooldown = weapon.fireInterval;
      }
    }

    if (spec.deploys && decision.state === AiState.Engaging) {
      this.deployTimer -= dt;
      if (this.deployTimer <= 0) {
        this.deployTimer = DEPLOY_INTERVAL;
        this.deps.onDeploy(spec.deploys, this.position.x + this.rng.spread(60), this.position.y + this.rng.spread(60));
      }
    }

    this.rotorAngle = (this.rotorAngle + HELI.rotorSpin * dt) % (Math.PI * 2);
    this.syncView();
  }

  /**
   * Moves along `direction`, honouring the unit's domain. Blocked movement
   * triggers a patrol repath so units do not grind against a shoreline.
   */
  private advance(direction: Vec2, step: number): void {
    const nextX = this.position.x + direction.x * step;
    const nextY = this.position.y + direction.y * step;

    if (this.spec.domain !== 'air') {
      const isWater = biomeAt(this.deps.noise, nextX, nextY) === Biome.Water;
      const blocked = this.spec.domain === 'water' ? !isWater : isWater;
      if (blocked) {
        this.brain.repath();
        return;
      }
    }

    this.position.x = nextX;
    this.position.y = nextY;
  }

  private fire(playerPosition: Vec2, playerVelocity: Vec2, playerTarget: Damageable | null): void {
    const spec = this.spec;
    const weapon = ENEMY_WEAPONS[spec.weapon];

    // Heavy and anti-air fire control aims at an intercept, not at the target.
    const aim = LEADING_WEAPONS[spec.weapon]
      ? leadBearing(this.position, playerPosition, playerVelocity, weapon.projectileSpeed)
      : angleTo(this.position, playerPosition);

    fromAngle(aim, this.step);
    const originX = this.position.x + this.step.x * this.radius;
    const originY = this.position.y + this.step.y * this.radius;

    this.deps.effects.spawn('muzzleFlash', originX, originY, { rotation: aim, scale: 0.7 });

    // Radar cover tightens the shot group (SPEC §6.2).
    const spread = weapon.spread * this.deps.alarms.accuracyScale(this.position.x, this.position.y);

    for (let shot = 0; shot < weapon.salvo; shot++) {
      this.deps.projectiles.spawn({
        kind: weapon.kind,
        x: originX,
        y: originY,
        angle: aim + this.rng.spread(spread),
        speed: weapon.projectileSpeed,
        range: weapon.range,
        damage: weapon.damage,
        splashRadius: weapon.splashRadius,
        splashDamage: weapon.splashDamage,
        turnRate: weapon.turnRate,
        faction: 'enemy',
        target: weapon.turnRate > 0 ? playerTarget : null,
      });
    }
  }

  /**
   * Removes the unit without the death spectacle or a bounty. Used when a POI
   * streams out: the unit is not killed, it simply stops existing until the
   * player returns.
   */
  dispose(): void {
    if (!this.isAlive) return;
    this.isAlive = false;
    this.view.destroy({ children: true });
    this.shadow?.destroy();
  }

  private syncView(): void {
    this.view.position.set(this.position.x, this.position.y);
    this.view.zIndex = this.position.y;
    this.hull.rotation = this.heading;

    if (this.turret) this.turret.rotation = this.turretAngle;
    if (this.rotor) this.rotor.rotation = this.rotorAngle;

    if (this.shadow) {
      this.shadow.x = this.position.x + HELI.shadowOffset.x;
      this.shadow.y = this.position.y + HELI.shadowOffset.y;
      this.shadow.rotation = this.heading;
    }
  }
}
