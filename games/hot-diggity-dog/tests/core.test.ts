import { describe, expect, it } from 'vitest';
import { PathBuffer } from '../src/core/pathBuffer';
import { SpatialHash } from '../src/core/spatialHash';

/** Walk a straight line along +X, sampling every `sampleDistance`. */
function walkStraight(buffer: PathBuffer, steps: number, stride: number, sampleDistance: number) {
  for (let step = 1; step <= steps; step += 1) {
    buffer.push(step * stride, 0, sampleDistance);
  }
}

describe('PathBuffer', () => {
  it('rejects a capacity too small to interpolate', () => {
    expect(() => new PathBuffer(1)).toThrow();
  });

  it('only stores a point once the head has travelled far enough', () => {
    const buffer = new PathBuffer(64);
    buffer.reset(0, 0);
    expect(buffer.pointCount).toBe(1);
    expect(buffer.push(1, 0, 4)).toBe(false);
    expect(buffer.push(2, 0, 4)).toBe(false);
    expect(buffer.push(4, 0, 4)).toBe(true);
    expect(buffer.pointCount).toBe(2);
  });

  it('spaces segments evenly behind the head on a straight path', () => {
    const buffer = new PathBuffer(256);
    buffer.reset(0, 0);
    walkStraight(buffer, 200, 2, 4);

    const out = new Float32Array(8);
    buffer.sampleSegments(400, 0, 25, 4, out);

    for (let index = 0; index < 4; index += 1) {
      expect(out[index * 2]).toBeCloseTo(400 - 25 * (index + 1), 2);
      expect(out[index * 2 + 1]).toBeCloseTo(0, 4);
    }
  });

  it('pins remaining segments to the oldest point when history is short', () => {
    const buffer = new PathBuffer(16);
    buffer.reset(0, 0);
    buffer.push(10, 0, 4);

    const out = new Float32Array(6);
    buffer.sampleSegments(10, 0, 25, 3, out);

    // Only 10 units of history exist, so every segment collapses onto the tail.
    expect(out[0]).toBeCloseTo(0, 4);
    expect(out[2]).toBeCloseTo(0, 4);
    expect(out[4]).toBeCloseTo(0, 4);
  });

  it('keeps sampling after the ring wraps', () => {
    const capacity = 32;
    const buffer = new PathBuffer(capacity);
    buffer.reset(0, 0);
    walkStraight(buffer, 400, 4, 4);
    expect(buffer.pointCount).toBe(capacity);

    const out = new Float32Array(4);
    buffer.sampleSegments(1600, 0, 20, 2, out);
    expect(out[0]).toBeCloseTo(1580, 2);
    expect(out[2]).toBeCloseTo(1560, 2);
  });

  it('rejects a non-positive spacing', () => {
    const buffer = new PathBuffer(8);
    buffer.reset(0, 0);
    expect(() => buffer.sampleSegments(0, 0, 0, 1, new Float32Array(2))).toThrow();
  });
});

describe('SpatialHash', () => {
  it('requires a power-of-two table', () => {
    expect(() => new SpatialHash(32, 16, 100)).toThrow();
  });

  it('finds items inside the radius and rejects those outside', () => {
    const hash = new SpatialHash(32, 64, 256);
    hash.insert(0, 0, 1, 0);
    hash.insert(10, 0, 1, 1);
    hash.insert(500, 500, 2, 0);

    expect(hash.query(0, 0, 20)).toBe(2);
    expect(hash.query(0, 0, 5)).toBe(1);
    expect(hash.query(-1000, -1000, 10)).toBe(0);
  });

  it('reports owner, tag, and position for each hit', () => {
    const hash = new SpatialHash(32, 64, 256);
    hash.insert(7, -3, 42, 9);

    expect(hash.query(7, -3, 1)).toBe(1);
    const item = hash.results[0] ?? -1;
    expect(hash.owner(item)).toBe(42);
    expect(hash.tag(item)).toBe(9);
    expect(hash.x(item)).toBeCloseTo(7, 4);
    expect(hash.y(item)).toBeCloseTo(-3, 4);
  });

  it('never returns the same item twice for one query', () => {
    const hash = new SpatialHash(16, 4096, 1024);
    for (let index = 0; index < 400; index += 1) {
      hash.insert((index % 20) * 16, Math.floor(index / 20) * 16, 1, index);
    }
    const hits = hash.query(160, 160, 200);
    const seen = new Set<number>();
    for (let hit = 0; hit < hits; hit += 1) {
      const item = hash.results[hit] ?? -1;
      expect(seen.has(item)).toBe(false);
      seen.add(item);
    }
  });

  it('handles negative coordinates across the origin', () => {
    const hash = new SpatialHash(32, 64, 256);
    hash.insert(-40, -40, 1, 0);
    hash.insert(-8, -8, 1, 1);
    expect(hash.query(-24, -24, 40)).toBe(2);
  });

  it('clears without leaking stale items', () => {
    const hash = new SpatialHash(32, 64, 256);
    hash.insert(0, 0, 1, 0);
    hash.clear();
    expect(hash.itemCount).toBe(0);
    expect(hash.query(0, 0, 100)).toBe(0);
  });

  it('refuses inserts past capacity instead of corrupting buckets', () => {
    const hash = new SpatialHash(32, 2, 256);
    expect(hash.insert(0, 0, 1, 0)).toBe(true);
    expect(hash.insert(1, 1, 1, 1)).toBe(true);
    expect(hash.insert(2, 2, 1, 2)).toBe(false);
    expect(hash.itemCount).toBe(2);
  });
});
