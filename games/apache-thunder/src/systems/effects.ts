/**
 * Pooled sprite-sheet effect player (IMPLEMENTATION_PLAN M2).
 *
 * Every effect is a fixed-duration frame walk over a sliced sheet, or a single
 * texture that fades. Slots are pre-allocated and recycled, so combat never
 * churns the heap; when the pool is saturated the oldest slot is stolen rather
 * than growing.
 */

import { Container, Sprite, type Texture } from 'pixi.js';
import { Assets, type SheetId, type TextureId } from '@/core/assets';
import type { WorldLayers } from '@/render/layers';

export type EffectId =
  | 'explosionSmall'
  | 'explosionLarge'
  | 'smokePuff'
  | 'dust'
  | 'splash'
  | 'hitSpark'
  | 'muzzleFlash';

interface EffectSpec {
  /** Sliced sheet to walk, or null for a single-texture fade. */
  sheet: SheetId | null;
  /** Used when `sheet` is null. */
  texture?: TextureId;
  /** Total lifetime in seconds. */
  duration: number;
  /** Emissive effects read better added onto the scene. */
  additive?: boolean;
  /** Fade out over the lifetime (single-texture effects). */
  fade?: boolean;
}

const EFFECTS: Readonly<Record<EffectId, EffectSpec>> = {
  explosionSmall: { sheet: 'fx.explosionSmall', duration: 0.52 },
  explosionLarge: { sheet: 'fx.explosionLarge', duration: 0.95 },
  smokePuff: { sheet: 'fx.smokePuff', duration: 0.75 },
  dust: { sheet: 'fx.dust', duration: 0.6 },
  splash: { sheet: 'fx.splash', duration: 0.5 },
  hitSpark: { sheet: 'fx.hitSpark', duration: 0.17, additive: true },
  muzzleFlash: { sheet: null, texture: 'fx.muzzleFlash', duration: 0.06, additive: true, fade: true },
};

const POOL_SIZE = 96;

interface EffectSlot {
  sprite: Sprite;
  active: boolean;
  elapsed: number;
  duration: number;
  frames: readonly Texture[] | null;
  fade: boolean;
  /** Monotonic stamp used to pick a victim when the pool is full. */
  stamp: number;
}

export class EffectPool {
  private readonly layer = new Container({ label: 'effects' });
  private readonly slots: EffectSlot[] = [];
  private stampCounter = 0;

  constructor(layers: WorldLayers) {
    layers.effects.addChild(this.layer);

    for (let i = 0; i < POOL_SIZE; i++) {
      const sprite = new Sprite();
      sprite.anchor.set(0.5);
      sprite.visible = false;
      this.layer.addChild(sprite);
      this.slots.push({
        sprite,
        active: false,
        elapsed: 0,
        duration: 0,
        frames: null,
        fade: false,
        stamp: 0,
      });
    }
  }

  get activeCount(): number {
    let count = 0;
    for (const slot of this.slots) {
      if (slot.active) count++;
    }
    return count;
  }

  /** Plays an effect once at a world position. `scale` multiplies art size. */
  spawn(id: EffectId, x: number, y: number, options: { scale?: number; rotation?: number } = {}): void {
    const spec = EFFECTS[id];
    const slot = this.acquire();

    slot.active = true;
    slot.elapsed = 0;
    slot.duration = spec.duration;
    slot.fade = spec.fade ?? false;
    slot.stamp = ++this.stampCounter;

    if (spec.sheet) {
      const frames = Assets.frames(spec.sheet);
      slot.frames = frames;
      slot.sprite.texture = frames[0] ?? Assets.tex('fx.muzzleFlash');
    } else {
      slot.frames = null;
      slot.sprite.texture = Assets.tex(spec.texture ?? 'fx.muzzleFlash');
    }

    slot.sprite.visible = true;
    slot.sprite.alpha = 1;
    slot.sprite.blendMode = spec.additive ? 'add' : 'normal';
    slot.sprite.position.set(x, y);
    slot.sprite.rotation = options.rotation ?? 0;
    slot.sprite.scale.set(options.scale ?? 1);
    // Effects sit above ground clutter regardless of world Y.
    slot.sprite.zIndex = y;
  }

  private acquire(): EffectSlot {
    let oldest: EffectSlot | null = null;
    for (const slot of this.slots) {
      if (!slot.active) return slot;
      if (!oldest || slot.stamp < oldest.stamp) oldest = slot;
    }
    // Saturated: steal the longest-running slot instead of allocating.
    return oldest ?? (this.slots[0] as EffectSlot);
  }

  update(dt: number): void {
    for (const slot of this.slots) {
      if (!slot.active) continue;

      slot.elapsed += dt;
      const progress = slot.elapsed / slot.duration;

      if (progress >= 1) {
        slot.active = false;
        slot.sprite.visible = false;
        continue;
      }

      if (slot.frames) {
        const index = Math.min(slot.frames.length - 1, Math.floor(progress * slot.frames.length));
        const frame = slot.frames[index];
        if (frame) slot.sprite.texture = frame;
      }

      if (slot.fade) slot.sprite.alpha = 1 - progress;
    }
  }
}
