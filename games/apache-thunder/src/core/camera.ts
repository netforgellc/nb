/**
 * World-space camera with velocity look-ahead and world-bounds clamping.
 * Owns no Pixi objects; the renderer reads `x`/`y` to position the world root.
 */

import { CAMERA, WORLD_SIZE } from '@/data/tuning';
import { clamp, damp, limit, vec2, type Vec2 } from './math';

export class Camera {
  /** Camera center in world units. */
  readonly position: Vec2 = vec2(WORLD_SIZE / 2, WORLD_SIZE / 2);

  viewWidth = 1;
  viewHeight = 1;

  /** Scratch vector for lead computation; avoids per-frame allocation. */
  private readonly lead: Vec2 = vec2();

  resize(width: number, height: number): void {
    this.viewWidth = width;
    this.viewHeight = height;
  }

  /** Snaps directly to a target with no smoothing (spawn, teleport). */
  snapTo(target: Vec2): void {
    this.position.x = target.x;
    this.position.y = target.y;
    this.clampToWorld();
  }

  /**
   * Eases toward `target` offset by a capped slice of `velocity`, so the view
   * opens up in the direction of travel (SPEC §2).
   */
  follow(target: Vec2, velocity: Vec2, dt: number): void {
    this.lead.x = velocity.x * CAMERA.leadSeconds;
    this.lead.y = velocity.y * CAMERA.leadSeconds;
    limit(this.lead, CAMERA.leadMax);

    const t = damp(CAMERA.followRate, dt);
    this.position.x += (target.x + this.lead.x - this.position.x) * t;
    this.position.y += (target.y + this.lead.y - this.position.y) * t;
    this.clampToWorld();
  }

  /**
   * Keeps the viewport inside the world. When the view is wider than the world
   * the axis is centered instead, so smaller test worlds still render sanely.
   */
  private clampToWorld(): void {
    const halfW = this.viewWidth / 2;
    const halfH = this.viewHeight / 2;

    this.position.x =
      this.viewWidth >= WORLD_SIZE ? WORLD_SIZE / 2 : clamp(this.position.x, halfW, WORLD_SIZE - halfW);
    this.position.y =
      this.viewHeight >= WORLD_SIZE ? WORLD_SIZE / 2 : clamp(this.position.y, halfH, WORLD_SIZE - halfH);
  }

  /** Top-left of the visible region in world units. */
  get originX(): number {
    return this.position.x - this.viewWidth / 2;
  }

  get originY(): number {
    return this.position.y - this.viewHeight / 2;
  }

  worldToScreen(world: Vec2, out: Vec2 = vec2()): Vec2 {
    out.x = world.x - this.originX;
    out.y = world.y - this.originY;
    return out;
  }

  screenToWorld(screenX: number, screenY: number, out: Vec2 = vec2()): Vec2 {
    out.x = screenX + this.originX;
    out.y = screenY + this.originY;
    return out;
  }
}
