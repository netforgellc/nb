/**
 * Visible POW figures waiting at a rescue camp (SPEC §8.3).
 *
 * Mission logic owns the count; this class is presentation only. Figures are
 * pooled and hidden as each prisoner boards, then cleared on mission resolution.
 */

import { Container, Sprite } from 'pixi.js';
import { Assets } from '@/core/assets';
import type { WorldLayers } from '@/render/layers';

const MAX_POWS = 6;

export class PowMarkers {
  private readonly layer = new Container({ label: 'powMarkers' });
  private readonly sprites: Sprite[] = [];
  private waiting = 0;

  constructor(layers: WorldLayers) {
    layers.structures.addChild(this.layer);
    for (let i = 0; i < MAX_POWS; i++) {
      const sprite = new Sprite(Assets.tex('pickup.pow'));
      sprite.anchor.set(0.5);
      sprite.visible = false;
      this.layer.addChild(sprite);
      this.sprites.push(sprite);
    }
  }

  show(x: number, y: number, count: number): void {
    this.clear();
    this.waiting = Math.min(count, MAX_POWS);

    for (let i = 0; i < this.waiting; i++) {
      const sprite = this.sprites[i];
      if (!sprite) continue;
      const angle = (i / Math.max(1, this.waiting)) * Math.PI * 2;
      sprite.position.set(x + Math.sin(angle) * 70, y - Math.cos(angle) * 70);
      sprite.zIndex = sprite.y;
      sprite.visible = true;
    }
  }

  boardOne(): void {
    if (this.waiting <= 0) return;
    this.waiting--;
    const sprite = this.sprites[this.waiting];
    if (sprite) sprite.visible = false;
  }

  clear(): void {
    this.waiting = 0;
    for (const sprite of this.sprites) sprite.visible = false;
  }
}
