import { describe, expect, it } from 'vitest';
import { addDog, createWorld } from '../src/core/World';
import { dogIntersectsView } from '../src/render/culling';
import { collisionSystem } from '../src/systems/collisionSystem';

function geometry(
  headX: number,
  headY: number,
  points: readonly [number, number][],
  bodyRadius = 14,
) {
  const segments = new Float32Array(points.length * 2);
  points.forEach(([x, y], index) => {
    segments[index * 2] = x;
    segments[index * 2 + 1] = y;
  });
  return {
    x: headX,
    y: headY,
    headRadius: bodyRadius,
    bodyRadius,
    segments,
    segmentCount: points.length,
  };
}

describe('full-body dog culling', () => {
  it('renders a body crossing the screen even when its head is far off-screen', () => {
    const dog = geometry(2200, 0, [
      [1800, 0],
      [900, 0],
      [0, 0],
    ]);

    // This was the old condition: the complete dog vanished because only the head was tested.
    const oldHeadOnlyVisible = Math.abs(dog.x) <= 500 + 400;
    expect(oldHeadOnlyVisible).toBe(false);
    expect(dogIntersectsView(dog, 0, 0, 500, 350)).toBe(true);
  });

  it('culls a dog whose head and complete body are outside the view', () => {
    const dog = geometry(2200, 1800, [
      [2100, 1800],
      [1900, 1700],
    ]);
    expect(dogIntersectsView(dog, 0, 0, 500, 350)).toBe(false);
  });

  it('includes the tail extension when its last segment is just beyond the edge', () => {
    const dog = geometry(1000, 0, [
      [700, 0],
      [540, 0],
    ]);
    expect(dogIntersectsView(dog, 0, 0, 500, 350)).toBe(true);
  });

  it('renders a head inside the view when no body history exists yet', () => {
    const dog = geometry(20, -30, []);
    expect(dogIntersectsView(dog, 0, 0, 500, 350)).toBe(true);
  });

  it('makes every lethal foreign body segment renderable', () => {
    const world = createWorld(7);
    const player = addDog(world, { x: 0, y: 0, heading: 0, isPlayer: true });
    const rival = addDog(world, { x: 2200, y: 0, heading: 0 });
    player.invulnUntil = 0;
    rival.invulnUntil = 0;

    // Rival head is far outside the camera, but one long-body segment crosses the player.
    rival.segmentCount = 3;
    rival.segments[0] = 1800;
    rival.segments[1] = 0;
    rival.segments[2] = 900;
    rival.segments[3] = 0;
    rival.segments[4] = 0;
    rival.segments[5] = 0;

    collisionSystem(world);

    expect(player.alive).toBe(false);
    expect(dogIntersectsView(rival, 0, 0, 500, 350)).toBe(true);
    expect(world.events.events).toContainEqual(
      expect.objectContaining({ type: 'death', dogId: player.id, killerId: rival.id }),
    );
  });
});
