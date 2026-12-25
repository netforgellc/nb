/**
 * Airframe collisions (SPEC §4.2 "depletes from enemy fire/collisions").
 *
 * Flying into a unit or structure hurts both sides and shoves the helicopter
 * clear, so ramming is a real cost rather than a free weapon. Damage taken is
 * reduced by the collision-resistance upgrade (SPEC §7.2).
 */

import type { Vec2 } from '@/core/math';
import type { Damageable } from '@/entities/combatTypes';
import type { EffectPool } from '@/systems/effects';

/** Seconds of immunity after a hit, so one impact is not billed every frame. */
const CONTACT_COOLDOWN = 0.6;

/** How hard the heli is pushed out of an overlap, units/s. */
const KNOCKBACK = 260;

/** Fraction of the ram damage the obstacle takes back. */
const RETURN_DAMAGE = 0.55;

export interface CollisionBody {
  readonly position: Vec2;
  readonly velocity: Vec2;
  readonly radius: number;
  readonly alive: boolean;
  applyDamage(amount: number): void;
}

export class CollisionSystem {
  private cooldown = 0;

  constructor(private readonly effects: EffectPool) {}

  /**
   * Resolves player-versus-obstacle contact.
   * `resistance` in [0,1) is the fraction of impact damage absorbed by upgrades.
   */
  update(
    player: CollisionBody | null,
    obstacles: readonly Damageable[],
    ramDamageOf: (obstacle: Damageable) => number,
    resistance: number,
    dt: number,
  ): void {
    if (this.cooldown > 0) this.cooldown -= dt;
    if (!player || !player.alive || this.cooldown > 0) return;

    for (const obstacle of obstacles) {
      if (!obstacle.alive || obstacle.faction === 'player') continue;

      const dx = player.position.x - obstacle.position.x;
      const dy = player.position.y - obstacle.position.y;
      const reach = player.radius + obstacle.radius;
      const distanceSq = dx * dx + dy * dy;
      if (distanceSq > reach * reach) continue;

      const ram = ramDamageOf(obstacle);
      if (ram <= 0) continue;

      const distance = Math.max(1e-3, Math.sqrt(distanceSq));
      const normalX = dx / distance;
      const normalY = dy / distance;

      player.applyDamage(ram * (1 - resistance));
      obstacle.applyDamage(ram * RETURN_DAMAGE);

      // Push the heli out along the contact normal and kill inward velocity.
      player.velocity.x = normalX * KNOCKBACK;
      player.velocity.y = normalY * KNOCKBACK;

      this.effects.spawn('hitSpark', player.position.x - normalX * player.radius, player.position.y - normalY * player.radius);
      this.cooldown = CONTACT_COOLDOWN;
      return;
    }
  }
}
