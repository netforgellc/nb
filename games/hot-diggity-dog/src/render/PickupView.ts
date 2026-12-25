import { Container, Sprite, Texture } from 'pixi.js';
import type { Pickup, PickupKind } from '../entities/Pickup';
import type { Camera } from './Camera';

/** World size per kind, from SPEC §13.2. */
const PICKUP_SIZE: Record<PickupKind, number> = {
  hotdog: 40,
  scatter: 34,
  bigdog: 56,
  golden: 60,
  watermelon: 44,
  pizza: 44,
  bacon: 44,
  star: 46,
  coffee: 42,
  mustard: 42,
  chili: 44,
  ice: 42,
  rotten: 44,
  bone: 44,
  vacuum: 44,
};

/** Atlas frame per kind. `scatter` reuses the hot dog art, tinted by its owner in P3. */
const PICKUP_FRAME: Record<PickupKind, string> = {
  hotdog: 'pickup_hotdog',
  scatter: 'pickup_hotdog',
  bigdog: 'pickup_bigdog',
  golden: 'pickup_golden_dog',
  watermelon: 'pickup_watermelon',
  pizza: 'pickup_pizza',
  bacon: 'pickup_bacon',
  star: 'pickup_star',
  coffee: 'pickup_coffee',
  mustard: 'pickup_mustard',
  chili: 'pickup_chili',
  ice: 'pickup_ice',
  rotten: 'pickup_rotten_dog',
  bone: 'pickup_dizzy_bone',
  vacuum: 'pickup_vacuum',
};

const BOB_AMPLITUDE = 3;
const BOB_SPEED = 2.4;

/**
 * Draws active pickups from a sprite pool.
 *
 * Sprites are recycled by index rather than created per pickup, so a busy arena does not
 * churn the heap. Off-screen pickups keep simulating but are not drawn.
 */
export class PickupView {
  readonly container = new Container();

  private readonly pool: Sprite[] = [];
  /** Frame key currently assigned to each pooled sprite, so swaps only happen on change. */
  private readonly poolFrames: string[] = [];

  /** Returns the number of pickups drawn. */
  update(
    pickups: readonly Pickup[],
    camera: Camera,
    viewportWidth: number,
    viewportHeight: number,
    time: number,
  ): number {
    const marginX = camera.viewHalfWidth(viewportWidth) + 80;
    const marginY = camera.viewHalfHeight(viewportHeight) + 80;
    let used = 0;

    for (const pickup of pickups) {
      if (!pickup.active) continue;
      if (Math.abs(pickup.x - camera.x) > marginX) continue;
      if (Math.abs(pickup.y - camera.y) > marginY) continue;

      const sprite = this.spriteAt(used);
      const frame = PICKUP_FRAME[pickup.kind];
      if (this.poolFrames[used] !== frame) {
        sprite.texture = Texture.from(frame);
        this.poolFrames[used] = frame;
      }
      const size = PICKUP_SIZE[pickup.kind];
      sprite.width = size;
      sprite.height = size;
      sprite.visible = true;
      sprite.x = pickup.x;
      sprite.y = pickup.y + Math.sin(time * BOB_SPEED + pickup.bobPhase) * BOB_AMPLITUDE;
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

    const sprite = new Sprite();
    sprite.anchor.set(0.5);
    this.pool.push(sprite);
    this.container.addChild(sprite);
    return sprite;
  }
}
