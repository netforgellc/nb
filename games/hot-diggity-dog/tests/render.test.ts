import { describe, expect, it } from 'vitest';
import { Camera, DEFAULT_CAMERA, lerpAngle } from '../src/render/Camera';
import type { CameraTarget } from '../src/render/Camera';
import { headingFromKeys, headingFromOffset, stickFromDrag } from '../src/input/inputMath';

const target = (overrides: Partial<CameraTarget> = {}): CameraTarget => ({
  x: 0,
  y: 0,
  heading: 0,
  speed: 220,
  bodyRadius: 14,
  ...overrides,
});

describe('headingFromOffset', () => {
  it('maps screen offsets onto world headings', () => {
    expect(headingFromOffset(1, 0)).toBeCloseTo(0, 12);
    expect(headingFromOffset(0, 1)).toBeCloseTo(Math.PI / 2, 12);
    expect(headingFromOffset(-1, 0)).toBeCloseTo(Math.PI, 12);
    expect(headingFromOffset(0, -1)).toBeCloseTo(-Math.PI / 2, 12);
  });

  it('returns null with no offset, so a centred cursor holds heading', () => {
    expect(headingFromOffset(0, 0)).toBeNull();
  });
});

describe('headingFromKeys', () => {
  it('resolves cardinals and diagonals', () => {
    expect(headingFromKeys({ up: false, down: false, left: false, right: true })).toBeCloseTo(
      0,
      12,
    );
    expect(headingFromKeys({ up: true, down: false, left: false, right: false })).toBeCloseTo(
      -Math.PI / 2,
      12,
    );
    expect(headingFromKeys({ up: false, down: true, left: false, right: true })).toBeCloseTo(
      Math.PI / 4,
      12,
    );
  });

  it('returns null when nothing is held or keys cancel', () => {
    expect(headingFromKeys({ up: false, down: false, left: false, right: false })).toBeNull();
    expect(headingFromKeys({ up: true, down: true, left: true, right: true })).toBeNull();
  });
});

describe('stickFromDrag', () => {
  it('stays neutral inside the deadzone', () => {
    expect(stickFromDrag(0, 0, 5, 0, 12, 72).magnitude).toBe(0);
    expect(stickFromDrag(0, 0, 0, 0, 12, 72).magnitude).toBe(0);
  });

  it('ramps from the deadzone edge to full deflection', () => {
    const half = stickFromDrag(0, 0, 42, 0, 12, 72);
    expect(half.magnitude).toBeCloseTo(0.5, 6);
    expect(half.x).toBeCloseTo(1, 6);

    const full = stickFromDrag(0, 0, 200, 0, 12, 72);
    expect(full.magnitude).toBe(1);
  });

  it('normalizes direction independent of drag distance', () => {
    const stick = stickFromDrag(10, 10, 10, 90, 12, 72);
    expect(stick.x).toBeCloseTo(0, 6);
    expect(stick.y).toBeCloseTo(1, 6);
  });
});

describe('lerpAngle', () => {
  it('interpolates the short way across the wrap seam', () => {
    const from = (350 * Math.PI) / 180;
    const to = (10 * Math.PI) / 180;
    expect(lerpAngle(from, to, 0.5)).toBeCloseTo(0, 6);
  });

  it('returns the endpoints exactly', () => {
    expect(lerpAngle(0.4, 1.2, 0)).toBeCloseTo(0.4, 12);
    expect(lerpAngle(0.4, 1.2, 1)).toBeCloseTo(1.2, 12);
  });
});

describe('Camera', () => {
  it('zooms out as the dog gets thicker', () => {
    const camera = new Camera();
    const small = camera.desiredZoom(target({ bodyRadius: 14 }), 1000);
    const large = camera.desiredZoom(target({ bodyRadius: 44 }), 1000);
    expect(large).toBeLessThan(small);
  });

  it('clamps zoom to its configured range', () => {
    const camera = new Camera();
    expect(camera.desiredZoom(target({ bodyRadius: 14 }), 100_000)).toBe(DEFAULT_CAMERA.maxZoom);
    expect(camera.desiredZoom(target({ bodyRadius: 4000 }), 10)).toBe(DEFAULT_CAMERA.minZoom);
  });

  it('leads the dog in its direction of travel', () => {
    const camera = new Camera();
    camera.snapTo(target(), 1000);
    for (let step = 0; step < 240; step += 1) camera.follow(target(), 1 / 60, 1000);
    // Target sits at the origin heading +X, so a settled camera rests ahead of it.
    expect(camera.x).toBeGreaterThan(0);
    expect(camera.y).toBeCloseTo(0, 6);
  });

  it('converges on a moved target without overshooting on a long frame', () => {
    const camera = new Camera();
    camera.snapTo(target(), 1000);
    const moved = target({ x: 500, y: -300, speed: 0 });
    for (let step = 0; step < 20; step += 1) camera.follow(moved, 0.25, 1000);
    expect(camera.x).toBeCloseTo(500, 1);
    expect(camera.y).toBeCloseTo(-300, 1);
  });

  it('decays shake back to rest', () => {
    const camera = new Camera();
    camera.snapTo(target(), 1000);
    camera.addTrauma(1);
    camera.follow(target(), 1 / 60, 1000);
    const initial = Math.hypot(camera.shakeX, camera.shakeY);
    expect(initial).toBeGreaterThan(0);

    for (let step = 0; step < 120; step += 1) camera.follow(target(), 1 / 60, 1000);
    expect(Math.hypot(camera.shakeX, camera.shakeY)).toBeCloseTo(0, 6);
  });

  it('caps trauma so stacked hits cannot exceed the shake budget', () => {
    const camera = new Camera();
    camera.snapTo(target(), 1000);
    for (let hit = 0; hit < 10; hit += 1) camera.addTrauma(1);
    camera.follow(target(), 1 / 600, 1000);
    expect(Math.abs(camera.shakeX)).toBeLessThanOrEqual(DEFAULT_CAMERA.maxShake);
    expect(Math.abs(camera.shakeY)).toBeLessThanOrEqual(DEFAULT_CAMERA.maxShake);
  });
});
