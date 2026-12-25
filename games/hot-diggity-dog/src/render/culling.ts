import type { Dog } from '../entities/Dog';

/**
 * True when any visible part of a dog can intersect the camera rectangle.
 *
 * Collision always considers every body segment. Rendering must use the same extent: culling by
 * head position alone makes a long off-screen rival's body lethal but invisible. Bounds include
 * head radius, paws, and the tail extension beyond the final segment.
 */
export function dogIntersectsView(
  dog: Pick<Dog, 'x' | 'y' | 'headRadius' | 'bodyRadius' | 'segments' | 'segmentCount'>,
  cameraX: number,
  cameraY: number,
  halfWidth: number,
  halfHeight: number,
): boolean {
  let minX = dog.x;
  let maxX = dog.x;
  let minY = dog.y;
  let maxY = dog.y;

  for (let index = 0; index < dog.segmentCount; index += 1) {
    const x = dog.segments[index * 2];
    const y = dog.segments[index * 2 + 1];
    if (x === undefined || y === undefined) continue;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  // Tail base + visible tail reach ≈ 1.45 girths from the last centre. Three body radii gives
  // that extension, while headRadius covers the larger head at upper tiers.
  const padding = Math.max(dog.headRadius, dog.bodyRadius * 3);
  const viewMinX = cameraX - halfWidth;
  const viewMaxX = cameraX + halfWidth;
  const viewMinY = cameraY - halfHeight;
  const viewMaxY = cameraY + halfHeight;

  return (
    maxX + padding >= viewMinX &&
    minX - padding <= viewMaxX &&
    maxY + padding >= viewMinY &&
    minY - padding <= viewMaxY
  );
}
