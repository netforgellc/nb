/**
 * Collectible pickups (SPEC §7.1, PLAN M3).
 *
 * Pooled ring buffer with a gentle bob. Collection is a radius test against the
 * player each step; effects are applied through the same interfaces the base pad
 * uses, so there is one path for "restore fuel/ammo/armor".
 *
 * POW cargo (ART §7.5) is deliberately absent: its only source is the POW camp,
 * which arrives with missions in M5. Shipping an uncollectable pickup now would
 * be dead content.
 */

import { Container, Sprite } from 'pixi.js';
import { Assets, type TextureId } from '@/core/assets';
import { vec2, type Vec2 } from '@/core/math';
import type { Rng } from '@/core/rng';
import { DROP, LOOT } from '@/data/prices';
import type { WorldLayers } from '@/render/layers';

export type PickupKind = 'cash' | 'fuel' | 'ammo' | 'armor';

const TEXTURES: Readonly<Record<PickupKind, TextureId>> = {
  cash: 'pickup.cash',
  fuel: 'pickup.fuel',
  ammo: 'pickup.ammo',
  armor: 'pickup.armor',
};

const MAX_PICKUPS = 64;
/** Collection radius around the pickup itself. */
const PICKUP_RADIUS = 30;
/** Bob amplitude and rate, purely visual. */
const BOB_AMPLITUDE = 5;
const BOB_RATE = 3.4;
/** Pickups expire so a long session cannot carpet the map. */
const LIFETIME = 45;

/** What the collector must provide for a pickup to apply its effect. */
export interface PickupSink {
  addFuel(amount: number): void;
  addArmor(amount: number): void;
  addAmmoFraction(fraction: number): void;
  addLoot(base: number): void;
}

interface Pickup {
  active: boolean;
  kind: PickupKind;
  readonly position: Vec2;
  age: number;
  sprite: Sprite;
}

export class PickupField {
  private readonly layer = new Container({ label: 'pickups' });
  private readonly items: Pickup[] = [];
  private elapsed = 0;

  constructor(layers: WorldLayers) {
    // Pickups sit with props so units still draw over them.
    layers.structures.addChild(this.layer);
  }

  get activeCount(): number {
    let count = 0;
    for (const item of this.items) {
      if (item.active) count++;
    }
    return count;
  }

  /** Rolls the drop table for a destroyed unit; may spawn nothing. */
  rollDrop(x: number, y: number, rng: Rng): void {
    if (!rng.chance(DROP.chance)) return;

    const entries = Object.entries(DROP.weights) as [PickupKind, number][];
    const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
    let roll = rng.next() * total;

    for (const [kind, weight] of entries) {
      roll -= weight;
      if (roll <= 0) {
        this.spawn(kind, x + rng.spread(26), y + rng.spread(26));
        return;
      }
    }
  }

  spawn(kind: PickupKind, x: number, y: number): void {
    const slot = this.acquire();

    slot.active = true;
    slot.kind = kind;
    slot.position.x = x;
    slot.position.y = y;
    slot.age = 0;

    slot.sprite.texture = Assets.tex(TEXTURES[kind]);
    slot.sprite.visible = true;
    slot.sprite.alpha = 1;
    slot.sprite.position.set(x, y);
    slot.sprite.zIndex = y;
  }

  private acquire(): Pickup {
    for (const item of this.items) {
      if (!item.active) return item;
    }

    if (this.items.length < MAX_PICKUPS) {
      const sprite = new Sprite();
      sprite.anchor.set(0.5);
      this.layer.addChild(sprite);
      const created: Pickup = { active: false, kind: 'cash', position: vec2(), age: 0, sprite };
      this.items.push(created);
      return created;
    }

    // Saturated: recycle the oldest rather than growing.
    let oldest = this.items[0] as Pickup;
    for (const item of this.items) {
      if (item.age > oldest.age) oldest = item;
    }
    return oldest;
  }

  /**
   * Bobs, expires, and collects. `collector` is null while the player is dead,
   * which leaves pickups in place.
   */
  update(collectorPosition: Vec2 | null, collectorRadius: number, sink: PickupSink, dt: number): void {
    this.elapsed += dt;

    for (const item of this.items) {
      if (!item.active) continue;

      item.age += dt;
      if (item.age >= LIFETIME) {
        this.retire(item);
        continue;
      }

      // Bob is phase-offset per pickup so a cluster does not pulse in unison.
      const phase = this.elapsed * BOB_RATE + item.position.x * 0.01;
      item.sprite.y = item.position.y + Math.sin(phase) * BOB_AMPLITUDE;

      // Fade the last couple of seconds as an expiry tell.
      const remaining = LIFETIME - item.age;
      item.sprite.alpha = remaining < 2 ? remaining / 2 : 1;

      if (!collectorPosition) continue;

      const reach = collectorRadius + PICKUP_RADIUS;
      const dx = item.position.x - collectorPosition.x;
      const dy = item.position.y - collectorPosition.y;
      if (dx * dx + dy * dy <= reach * reach) {
        this.collect(item, sink);
      }
    }
  }

  private collect(item: Pickup, sink: PickupSink): void {
    switch (item.kind) {
      case 'cash':
        sink.addLoot(LOOT.cash);
        break;
      case 'fuel':
        sink.addFuel(LOOT.fuel);
        break;
      case 'ammo':
        sink.addAmmoFraction(LOOT.ammoFraction);
        break;
      case 'armor':
        sink.addArmor(LOOT.armor);
        break;
    }
    this.retire(item);
  }

  private retire(item: Pickup): void {
    item.active = false;
    item.sprite.visible = false;
  }
}
