import type { World } from '../core/World';
import { segmentSpacing } from '../entities/Dog';

/**
 * Advances each head along its heading, records the path, and resamples the body.
 *
 * Segment count follows fractional length: a dog mid-growth carries `ceil(length)` segments
 * and the tail one interpolates along the path, so growth and boost drain read as smooth
 * rather than as a popping segment.
 */
export function bodyFollowSystem(world: World, dt: number): void {
  const { config } = world;

  for (const dog of world.dogs.values()) {
    if (!dog.alive) continue;

    dog.x += Math.cos(dog.heading) * dog.speed * dt;
    dog.y += Math.sin(dog.heading) * dog.speed * dt;
    dog.path.push(dog.x, dog.y, config.pathSampleDistance);

    const spacing = segmentSpacing(config, dog);
    const count = Math.min(config.maxLength, Math.max(1, Math.ceil(dog.length)));
    dog.segmentCount = count;
    dog.path.sampleSegments(dog.x, dog.y, spacing, count, dog.segments);
  }
}
