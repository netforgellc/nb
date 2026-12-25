/**
 * Player base: landing pad, servicing, and automated defence (SPEC §5.1).
 *
 * The base cannot be destroyed, so it is not `Damageable`. Its turrets are pure
 * shooters that defend the pad while the player is vulnerable on the ground.
 *
 * Landing is frictionless by design: hover slow over the pad and you are down;
 * apply thrust and you lift off. There is no discrete land/take-off input.
 */

import { Container, Sprite } from 'pixi.js';
import { Assets } from '@/core/assets';
import { angleTo, fromAngle, rotateToward, vec2, type Vec2 } from '@/core/math';
import type { Damageable } from '@/entities/combatTypes';
import type { ProjectilePool } from '@/entities/projectiles';
import type { EffectPool } from '@/systems/effects';
import type { WorldLayers } from '@/render/layers';
import { ENEMY_WEAPONS } from '@/data/weapons';

/**
 * Painted helipad geometry, measured from `public/assets/structures/base_hq.png`
 * (384x384, drawn 1:1 in world units).
 *
 * Two things the art dictates and a plain radius got wrong:
 *  - the disc is painted *below* the sprite centre, not on it;
 *  - under the 3/4 projection it reads as an ellipse, not a circle.
 *
 * A circle centred on the sprite let the player land ~140 units north of the
 * pad, parking the airframe on the barracks. Harmless while landing had no
 * visual, glaring once the airframe visibly settles. Sized to the concrete
 * apron rather than the inner white ring, keeping the approach forgiving.
 */
export const PAD_OFFSET = { x: -14, y: 22 } as const;
export const PAD_RADIUS = { x: 86, y: 58 } as const;
/** Speed below which contact with the pad counts as landed. */
const LANDING_SPEED = 70;

/** Servicing rates while grounded (SPEC §5.1: free, over time). */
const SERVICE = {
  fuelPerSecond: 22,
  armorPerSecond: 18,
  /** Fraction of each magazine per second. */
  ammoPerSecond: 0.35,
} as const;

/** Turret mounts relative to the base centre. */
const TURRET_OFFSETS: readonly Vec2[] = [
  { x: -132, y: 96 },
  { x: 132, y: 96 },
];

const TURRET_RANGE = 1150;
const TURRET_TURN_RATE = 2.8;
/** Friendly turrets reuse the AA cannon cadence, retuned for defence. */
const TURRET_INTERVAL = 0.28;
const TURRET_DAMAGE = 6;

interface Turret {
  readonly position: Vec2;
  readonly sprite: Sprite;
  angle: number;
  cooldown: number;
}

/** What the base services while the player is grounded. */
export interface Serviceable {
  readonly position: Vec2;
  readonly speed: number;
  addFuel(amount: number): void;
  addArmor(amount: number): void;
}

export class BaseHq {
  readonly position: Vec2;

  private readonly view = new Container({ label: 'baseHq' });
  private readonly turrets: Turret[] = [];
  private readonly aim: Vec2 = vec2();

  constructor(
    x: number,
    y: number,
    layers: WorldLayers,
    private readonly projectiles: ProjectilePool,
    private readonly effects: EffectPool,
  ) {
    this.position = vec2(x, y);

    const pad = new Sprite(Assets.tex('struct.baseHq'));
    pad.anchor.set(0.5);
    this.view.addChild(pad);

    for (const offset of TURRET_OFFSETS) {
      const sprite = new Sprite(Assets.tex('struct.friendlyTurret'));
      sprite.anchor.set(0.5);
      sprite.position.set(offset.x, offset.y);
      this.view.addChild(sprite);

      this.turrets.push({
        position: vec2(x + offset.x, y + offset.y),
        sprite,
        angle: 0,
        cooldown: 0,
      });
    }

    this.view.position.set(x, y);
    this.view.zIndex = y;
    layers.structures.addChild(this.view);
  }

  /** True when the craft is slow and over the painted pad. */
  isLanded(craft: Serviceable): boolean {
    if (craft.speed > LANDING_SPEED) return false;
    const dx = craft.position.x - (this.position.x + PAD_OFFSET.x);
    const dy = craft.position.y - (this.position.y + PAD_OFFSET.y);
    // Normalised ellipse test: inside when the sum of squared ratios <= 1.
    const nx = dx / PAD_RADIUS.x;
    const ny = dy / PAD_RADIUS.y;
    return nx * nx + ny * ny <= 1;
  }

  /**
   * Services the craft if grounded and runs the defence turrets.
   * Returns true while the craft is being serviced.
   */
  update(
    craft: Serviceable | null,
    hostiles: readonly Damageable[],
    rearm: (fraction: number) => void,
    dt: number,
  ): boolean {
    this.updateTurrets(hostiles, dt);

    if (!craft || !this.isLanded(craft)) return false;

    craft.addFuel(SERVICE.fuelPerSecond * dt);
    craft.addArmor(SERVICE.armorPerSecond * dt);
    rearm(SERVICE.ammoPerSecond * dt);
    return true;
  }

  private updateTurrets(hostiles: readonly Damageable[], dt: number): void {
    for (const turret of this.turrets) {
      turret.cooldown -= dt;

      const target = this.nearestHostile(turret.position, hostiles);
      if (!target) {
        turret.sprite.rotation = turret.angle;
        continue;
      }

      const bearing = angleTo(turret.position, target.position);
      turret.angle = rotateToward(turret.angle, bearing, TURRET_TURN_RATE * dt);
      turret.sprite.rotation = turret.angle;

      // Only shoot once actually pointed near the target.
      const aligned = Math.abs(((bearing - turret.angle + Math.PI * 3) % (Math.PI * 2)) - Math.PI) < 0.2;
      if (turret.cooldown > 0 || !aligned) continue;

      this.fire(turret);
      turret.cooldown = TURRET_INTERVAL;
    }
  }

  private nearestHostile(from: Vec2, hostiles: readonly Damageable[]): Damageable | null {
    let best: Damageable | null = null;
    let bestDistanceSq = TURRET_RANGE * TURRET_RANGE;

    for (const candidate of hostiles) {
      if (!candidate.alive || candidate.faction !== 'enemy') continue;
      const dx = candidate.position.x - from.x;
      const dy = candidate.position.y - from.y;
      const distanceSq = dx * dx + dy * dy;
      if (distanceSq <= bestDistanceSq) {
        bestDistanceSq = distanceSq;
        best = candidate;
      }
    }

    return best;
  }

  private fire(turret: Turret): void {
    fromAngle(turret.angle, this.aim);
    const originX = turret.position.x + this.aim.x * 34;
    const originY = turret.position.y + this.aim.y * 34;

    this.effects.spawn('muzzleFlash', originX, originY, { rotation: turret.angle, scale: 0.6 });

    this.projectiles.spawn({
      kind: 'tracer',
      x: originX,
      y: originY,
      angle: turret.angle,
      speed: ENEMY_WEAPONS.jeepMg.projectileSpeed,
      range: TURRET_RANGE,
      damage: TURRET_DAMAGE,
      splashRadius: 0,
      splashDamage: 0,
      turnRate: 0,
      faction: 'player',
      target: null,
    });
  }
}
