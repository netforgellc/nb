import { Container, Sprite, Texture } from 'pixi.js';
import type { World } from '../core/World';
import type { Camera } from './Camera';

/**
 * Ground decals — currently mustard slicks.
 *
 * Pooled like every other repeated sprite, and faded over the slick's remaining life so the
 * hazard visibly stops being a hazard rather than blinking out from under a dog.
 */
export class DecalView {
  readonly container = new Container();

  private readonly pool: Sprite[] = [];

  /** Returns the number of decals drawn. */
  update(world: World, camera: Camera, viewportWidth: number, viewportHeight: number): number {
    const marginX = camera.viewHalfWidth(viewportWidth) + 120;
    const marginY = camera.viewHalfHeight(viewportHeight) + 120;
    const { radius, lifetime } = world.config.slick;
    let used = 0;

    for (const slick of world.slicks) {
      if (Math.abs(slick.x - camera.x) > marginX) continue;
      if (Math.abs(slick.y - camera.y) > marginY) continue;

      const sprite = this.spriteAt(used);
      const remaining = Math.max(0, slick.until - world.time);
      sprite.visible = true;
      sprite.position.set(slick.x, slick.y);
      sprite.width = radius * 2.6;
      sprite.height = radius * 1.5;
      // Fade over the last third of the lifetime.
      sprite.alpha = Math.min(1, remaining / (lifetime * 0.34)) * 0.85;
      used += 1;
    }

    for (let index = used; index < this.pool.length; index += 1) {
      const sprite = this.pool[index];
      if (sprite !== undefined) sprite.visible = false;
    }
    return used;
  }

  private spriteAt(index: number): Sprite {
    const existing = this.pool[index];
    if (existing !== undefined) return existing;

    const sprite = new Sprite(Texture.from('env_mustard_slick'));
    sprite.anchor.set(0.5);
    this.pool.push(sprite);
    this.container.addChild(sprite);
    return sprite;
  }
}
