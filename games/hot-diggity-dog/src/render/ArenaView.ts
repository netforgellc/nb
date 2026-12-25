import { Container, Sprite, TilingSprite } from 'pixi.js';
import type { Texture } from 'pixi.js';
import { clamp } from '../core/math';
import type { Camera } from './Camera';

/** Distance from the wall at which the boundary starts glowing. */
const DANGER_RANGE = 520;
const FENCE_WORLD_WIDTH = 120;
const FENCE_WORLD_HEIGHT = 90;
/** Fence art sits on the boundary with its posts just inside the kill line. */
const FENCE_ANCHOR_Y = 0.78;

/**
 * Arena floor and boundary.
 *
 * The grass is a screen-space tiling sprite whose tile offset tracks the camera, so an
 * arbitrarily large arena costs one draw instead of thousands of floor tiles. The fence is
 * instanced once around the ring and culled per frame.
 */
export class ArenaView {
  readonly floor: TilingSprite;
  readonly fence: Container;

  private readonly posts: Sprite[] = [];
  private readonly glows: Sprite[] = [];

  constructor(arenaRadius: number, grass: Texture, fenceTexture: Texture, glowTexture: Texture) {
    this.floor = new TilingSprite({ texture: grass, width: 1, height: 1 });
    this.fence = new Container();

    const circumference = Math.PI * 2 * arenaRadius;
    const count = Math.max(24, Math.round(circumference / FENCE_WORLD_WIDTH));

    for (let index = 0; index < count; index += 1) {
      const angle = (index / count) * Math.PI * 2;
      const x = Math.cos(angle) * arenaRadius;
      const y = Math.sin(angle) * arenaRadius;
      // Tangent to the ring, so the rail reads as continuous.
      const rotation = angle + Math.PI / 2;

      const glow = new Sprite(glowTexture);
      glow.anchor.set(0.5, FENCE_ANCHOR_Y);
      glow.width = FENCE_WORLD_WIDTH;
      glow.height = FENCE_WORLD_HEIGHT;
      glow.position.set(x, y);
      glow.rotation = rotation;
      glow.alpha = 0;
      this.glows.push(glow);
      this.fence.addChild(glow);

      const post = new Sprite(fenceTexture);
      post.anchor.set(0.5, FENCE_ANCHOR_Y);
      post.width = FENCE_WORLD_WIDTH;
      post.height = FENCE_WORLD_HEIGHT;
      post.position.set(x, y);
      post.rotation = rotation;
      this.posts.push(post);
      this.fence.addChild(post);
    }
  }

  /** Resize the floor to the viewport and slide its tiles opposite the camera. */
  update(camera: Camera, viewportWidth: number, viewportHeight: number): void {
    this.floor.width = viewportWidth;
    this.floor.height = viewportHeight;
    this.floor.tileScale.set(camera.zoom);
    this.floor.tilePosition.set(
      -camera.x * camera.zoom + viewportWidth / 2,
      -camera.y * camera.zoom + viewportHeight / 2,
    );
  }

  /**
   * Hide off-screen fence posts and light the boundary as the player closes on it.
   *
   * The wall is lethal, so it earns an explicit warning read rather than relying on the
   * player noticing the fence art. Glow ramps over the last `DANGER_RANGE` world units.
   */
  cull(
    camera: Camera,
    viewportWidth: number,
    viewportHeight: number,
    playerDistanceFromEdge: number,
  ): number {
    const marginX = camera.viewHalfWidth(viewportWidth) + FENCE_WORLD_WIDTH;
    const marginY = camera.viewHalfHeight(viewportHeight) + FENCE_WORLD_HEIGHT;
    const danger = clamp(1 - playerDistanceFromEdge / DANGER_RANGE, 0, 1);
    let visible = 0;

    for (let index = 0; index < this.posts.length; index += 1) {
      const post = this.posts[index];
      const glow = this.glows[index];
      if (post === undefined) continue;

      const inView =
        Math.abs(post.x - camera.x) <= marginX && Math.abs(post.y - camera.y) <= marginY;
      post.visible = inView;
      if (glow !== undefined) {
        glow.visible = inView && danger > 0;
        glow.alpha = danger;
      }
      if (inView) visible += 1;
    }
    return visible;
  }
}
