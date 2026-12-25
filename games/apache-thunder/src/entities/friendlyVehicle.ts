/**
 * Friendly ground vehicle for escort contracts (SPEC §8.5).
 *
 * Faction `player`, so enemy fire and splash damage it and player fire does not.
 * It drives to a destination and does not shoot: keeping it alive is the
 * player's job, which is the whole point of the mission.
 *
 * Tinted teal to read as friendly against the red-accented enemy jeep art
 * (ART_REQUEST §0 colour language).
 */

import { Container, Sprite } from 'pixi.js';
import { Assets } from '@/core/assets';
import { angleOf, rotateToward, vec2, type Vec2 } from '@/core/math';
import type { Damageable, Faction } from '@/entities/combatTypes';
import type { EffectPool } from '@/systems/effects';
import type { DecalField } from '@/systems/decals';
import type { WorldLayers } from '@/render/layers';
import { Biome, biomeAt } from '@/world/biomes';
import type { WorldNoise } from '@/world/noise';

const FRIENDLY_TINT = 0x8fd8e0;
const SPEED = 150;
const TURN_RATE = 1.9;
const HP = 150;
const RADIUS = 34;
/** How close counts as arrived. */
const ARRIVE_DISTANCE = 160;

export interface FriendlyVehicleDeps {
  layers: WorldLayers;
  effects: EffectPool;
  decals: DecalField;
  noise: WorldNoise;
}

export class FriendlyVehicle implements Damageable {
  readonly faction: Faction = 'player';
  readonly radius = RADIUS;
  readonly position: Vec2;

  private hp = HP;
  private isAlive = true;
  private heading = 0;
  private arrivedAtGoal = false;
  private blockedFor = 0;

  private readonly view = new Container({ label: 'friendlyVehicle' });
  private readonly body: Sprite;
  private readonly destination: Vec2;
  private readonly step: Vec2 = vec2();

  constructor(
    x: number,
    y: number,
    destinationX: number,
    destinationY: number,
    private readonly deps: FriendlyVehicleDeps,
  ) {
    this.position = vec2(x, y);
    this.destination = vec2(destinationX, destinationY);

    this.body = new Sprite(Assets.tex('unit.jeep'));
    this.body.anchor.set(0.5);
    this.body.tint = FRIENDLY_TINT;
    this.view.addChild(this.body);
    this.view.position.set(x, y);
    this.view.zIndex = y;
    deps.layers.units.addChild(this.view);
  }

  get alive(): boolean {
    return this.isAlive;
  }

  get arrived(): boolean {
    return this.arrivedAtGoal;
  }

  get healthFraction(): number {
    return Math.max(0, this.hp / HP);
  }

  applyDamage(amount: number): void {
    if (!this.isAlive) return;

    this.hp -= amount;
    if (this.hp > 0) {
      this.deps.effects.spawn('hitSpark', this.position.x, this.position.y);
      return;
    }

    this.isAlive = false;
    this.deps.effects.spawn('explosionSmall', this.position.x, this.position.y, { scale: 0.9 });
    this.deps.decals.add('prop.wreck', this.position.x, this.position.y, this.heading);
    this.view.destroy({ children: true });
  }

  /** Removes the vehicle without a death, for mission teardown. */
  dispose(): void {
    if (!this.isAlive) return;
    this.isAlive = false;
    this.view.destroy({ children: true });
  }

  update(dt: number): void {
    if (!this.isAlive || this.arrivedAtGoal) return;

    const dx = this.destination.x - this.position.x;
    const dy = this.destination.y - this.position.y;
    const remaining = Math.hypot(dx, dy);

    if (remaining <= ARRIVE_DISTANCE) {
      this.arrivedAtGoal = true;
      return;
    }

    this.step.x = dx / remaining;
    this.step.y = dy / remaining;
    this.heading = rotateToward(this.heading, angleOf(this.step), TURN_RATE * dt);

    const nextX = this.position.x + this.step.x * SPEED * dt;
    const nextY = this.position.y + this.step.y * SPEED * dt;

    if (biomeAt(this.deps.noise, nextX, nextY) === Biome.Water) {
      // Shoreline in the way: sidestep along it rather than stalling forever.
      this.blockedFor += dt;
      const detour = this.heading + (this.blockedFor > 1.5 ? -Math.PI / 2 : Math.PI / 2);
      const detourX = this.position.x + Math.sin(detour) * SPEED * dt;
      const detourY = this.position.y - Math.cos(detour) * SPEED * dt;
      if (biomeAt(this.deps.noise, detourX, detourY) !== Biome.Water) {
        this.position.x = detourX;
        this.position.y = detourY;
      }
    } else {
      this.blockedFor = 0;
      this.position.x = nextX;
      this.position.y = nextY;
    }

    this.view.position.set(this.position.x, this.position.y);
    this.view.zIndex = this.position.y;
    this.body.rotation = this.heading;
  }
}
