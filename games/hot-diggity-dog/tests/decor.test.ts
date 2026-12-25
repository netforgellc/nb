import { describe, expect, it } from 'vitest';
import { ATLAS_KEYS } from '../src/generated/atlas-keys';
import { layOutDecor } from '../src/render/decor';

const RADIUS = 4000;

describe('park scenery', () => {
  it('keeps everything that looks solid outside the fence, and the rest inside', () => {
    for (const item of layOutDecor(RADIUS)) {
      const distance = Math.hypot(item.x, item.y);
      if (item.frame === 'env_grill') expect(distance).toBeGreaterThan(RADIUS + 96);
      else expect(distance).toBeLessThan(RADIUS - 200);
    }
  });

  it('is the same every round and only uses art that exists', () => {
    const items = layOutDecor(RADIUS);
    expect(layOutDecor(RADIUS)).toEqual(items);
    const frames = new Set<string>(ATLAS_KEYS);
    for (const item of items) expect(frames.has(item.frame), item.frame).toBe(true);
  });
});
