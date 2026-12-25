import { angleDelta, clamp, wrapAngle } from '../core/math';

export interface CameraTarget {
  x: number;
  y: number;
  /** Heading and speed drive look-ahead, so the view leads where the dog is going. */
  heading: number;
  speed: number;
  bodyRadius: number;
}

export interface CameraSettings {
  /** Seconds of travel the view leads the dog by. */
  leadTime: number;
  /** Critically damped settle time for position, in seconds. */
  positionSmoothing: number;
  /** Settle time for zoom changes — slower, so a tier-up reads as a swell. */
  zoomSmoothing: number;
  /** Visible world height at tier 1, in world units. */
  baseViewHeight: number;
  /** Extra visible height per world unit of body radius above tier 1. */
  viewHeightPerRadius: number;
  minZoom: number;
  maxZoom: number;
  maxShake: number;
  /** Trauma lost per second. */
  shakeDecay: number;
}

export const DEFAULT_CAMERA: CameraSettings = {
  leadTime: 0.22,
  positionSmoothing: 0.16,
  zoomSmoothing: 0.5,
  baseViewHeight: 900,
  viewHeightPerRadius: 26,
  minZoom: 0.35,
  maxZoom: 2.2,
  maxShake: 24,
  shakeDecay: 1.8,
};

/**
 * Critically damped approach (Game Programming Gems / Unity `SmoothDamp`).
 *
 * Stable for any dt, unlike a naive `lerp(current, target, dt * k)` which overshoots on a
 * long frame. Returns the new value and writes the carried velocity back through `velocity`.
 */
function smoothDamp(
  current: number,
  target: number,
  velocity: { value: number },
  smoothTime: number,
  dt: number,
): number {
  const omega = 2 / Math.max(smoothTime, 1e-5);
  const x = omega * dt;
  const decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = current - target;
  const temp = (velocity.value + omega * change) * dt;
  velocity.value = (velocity.value - omega * temp) * decay;
  return target + (change + temp) * decay;
}

/**
 * Follows the player with look-ahead, damped motion, tier-driven zoom, and trauma shake.
 *
 * Zoom is expressed as a visible world height rather than a raw scale, so a bigger dog sees
 * proportionally more arena instead of the view scaling by an opaque constant.
 */
export class Camera {
  x = 0;
  y = 0;
  zoom = 1;
  shakeX = 0;
  shakeY = 0;

  private readonly settings: CameraSettings;
  private readonly velocityX = { value: 0 };
  private readonly velocityY = { value: 0 };
  private readonly zoomVelocity = { value: 0 };
  private trauma = 0;
  private shakeTime = 0;

  constructor(settings: CameraSettings = DEFAULT_CAMERA) {
    this.settings = settings;
  }

  /** Jump straight to a target with no easing — round start, respawn. */
  snapTo(target: CameraTarget, viewportHeight: number): void {
    this.x = target.x;
    this.y = target.y;
    this.zoom = this.desiredZoom(target, viewportHeight);
    this.velocityX.value = 0;
    this.velocityY.value = 0;
    this.zoomVelocity.value = 0;
    this.trauma = 0;
    this.shakeX = 0;
    this.shakeY = 0;
  }

  desiredZoom(target: CameraTarget, viewportHeight: number): number {
    const { baseViewHeight, viewHeightPerRadius, minZoom, maxZoom } = this.settings;
    const growth = Math.max(0, target.bodyRadius - 14);
    const viewHeight = baseViewHeight + growth * viewHeightPerRadius;
    return clamp(viewportHeight / viewHeight, minZoom, maxZoom);
  }

  addTrauma(amount: number): void {
    this.trauma = clamp(this.trauma + amount, 0, 1);
  }

  follow(target: CameraTarget, dt: number, viewportHeight: number): void {
    const { leadTime, positionSmoothing, zoomSmoothing, maxShake, shakeDecay } = this.settings;

    const lead = target.speed * leadTime;
    const goalX = target.x + Math.cos(target.heading) * lead;
    const goalY = target.y + Math.sin(target.heading) * lead;

    this.x = smoothDamp(this.x, goalX, this.velocityX, positionSmoothing, dt);
    this.y = smoothDamp(this.y, goalY, this.velocityY, positionSmoothing, dt);
    this.zoom = smoothDamp(
      this.zoom,
      this.desiredZoom(target, viewportHeight),
      this.zoomVelocity,
      zoomSmoothing,
      dt,
    );

    // Trauma model: offset scales with the square, so small hits barely register and a death
    // is unmistakable. Decays to zero on its own.
    this.shakeTime += dt;
    this.trauma = Math.max(0, this.trauma - shakeDecay * dt);
    const intensity = this.trauma * this.trauma * maxShake;
    this.shakeX = Math.sin(this.shakeTime * 47.3) * intensity;
    this.shakeY = Math.cos(this.shakeTime * 61.7) * intensity;
  }

  /** Half-extents of the visible world area, for culling. */
  viewHalfWidth(viewportWidth: number): number {
    return viewportWidth / 2 / this.zoom;
  }

  viewHalfHeight(viewportHeight: number): number {
    return viewportHeight / 2 / this.zoom;
  }
}

/** Shortest-path angle interpolation, for smoothing a heading between sim steps. */
export function lerpAngle(from: number, to: number, alpha: number): number {
  return wrapAngle(from + angleDelta(from, to) * alpha);
}
