/**
 * Persistent ground marks (craters, wrecks) as a bounded ring buffer.
 *
 * Battle damage should accumulate, but not without limit: once the ring is full
 * the oldest decal is overwritten in place. Sprite count is therefore constant,
 * which keeps the M1 "no memory growth" guarantee true through long fights.
 */

import { Container, Sprite } from 'pixi.js';
import { Assets, type TextureId } from '@/core/assets';
import type { WorldLayers } from '@/render/layers';

const MAX_DECALS = 128;

export class DecalField {
  private readonly layer = new Container({ label: 'decals' });
  private readonly sprites: Sprite[] = [];
  private next = 0;

  constructor(layers: WorldLayers) {
    layers.decals.addChild(this.layer);
  }

  get count(): number {
    return this.sprites.length;
  }

  /** Stamps a decal, recycling the oldest slot once the ring is full. */
  add(texture: TextureId, x: number, y: number, rotation = 0, alpha = 1): void {
    let sprite: Sprite;

    if (this.sprites.length < MAX_DECALS) {
      sprite = new Sprite();
      sprite.anchor.set(0.5);
      this.layer.addChild(sprite);
      this.sprites.push(sprite);
    } else {
      sprite = this.sprites[this.next] as Sprite;
      this.next = (this.next + 1) % MAX_DECALS;
    }

    sprite.texture = Assets.tex(texture);
    sprite.position.set(x, y);
    sprite.rotation = rotation;
    sprite.alpha = alpha;
    sprite.visible = true;
  }
}
