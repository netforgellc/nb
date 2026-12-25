import { describe, expect, it } from 'vitest';
import { TAU, angleDelta, circlesOverlap, rotateToward, wrapAngle } from '../src/core/math';
import { createRng } from '../src/core/rng';

describe('wrapAngle', () => {
  it('maps any angle into (-PI, PI]', () => {
    expect(wrapAngle(0)).toBe(0);
    expect(wrapAngle(Math.PI)).toBeCloseTo(Math.PI, 12);
    expect(wrapAngle(-Math.PI)).toBeCloseTo(Math.PI, 12);
    expect(wrapAngle(TAU + 0.5)).toBeCloseTo(0.5, 12);
    expect(wrapAngle(-TAU - 0.5)).toBeCloseTo(-0.5, 12);
  });

  it('keeps results in range across many turns', () => {
    for (let turns = -8; turns <= 8; turns += 1) {
      const wrapped = wrapAngle(turns * TAU + 1.25);
      expect(wrapped).toBeGreaterThan(-Math.PI);
      expect(wrapped).toBeLessThanOrEqual(Math.PI);
    }
  });
});

describe('angleDelta', () => {
  it('takes the short way around', () => {
    expect(angleDelta(0.1, -0.1)).toBeCloseTo(-0.2, 12);
    // 350° to 10° is +20°, not -340°.
    expect(angleDelta((350 * Math.PI) / 180, (10 * Math.PI) / 180)).toBeCloseTo(
      (20 * Math.PI) / 180,
      12,
    );
  });
});

describe('rotateToward', () => {
  it('clamps rotation to the step budget', () => {
    expect(rotateToward(0, 1, 0.25)).toBeCloseTo(0.25, 12);
    expect(rotateToward(0, -1, 0.25)).toBeCloseTo(-0.25, 12);
  });

  it('snaps once the target is inside the budget', () => {
    expect(rotateToward(0, 0.1, 0.25)).toBeCloseTo(0.1, 12);
  });

  it('turns the short way across the wrap seam', () => {
    const from = (350 * Math.PI) / 180;
    const to = (10 * Math.PI) / 180;
    const stepped = rotateToward(from, to, (5 * Math.PI) / 180);
    // Crossing 360° means the result wraps just past PI's negative side.
    expect(angleDelta(from, stepped)).toBeCloseTo((5 * Math.PI) / 180, 12);
  });
});

describe('circlesOverlap', () => {
  it('detects touching and separated circles', () => {
    expect(circlesOverlap(0, 0, 5, 9, 0, 5)).toBe(true);
    expect(circlesOverlap(0, 0, 5, 10, 0, 5)).toBe(true);
    expect(circlesOverlap(0, 0, 5, 10.5, 0, 5)).toBe(false);
  });
});

describe('createRng', () => {
  it('reproduces a stream from the same seed', () => {
    const a = createRng(1234);
    const b = createRng(1234);
    const drawsA = Array.from({ length: 32 }, () => a.next());
    const drawsB = Array.from({ length: 32 }, () => b.next());
    expect(drawsA).toEqual(drawsB);
  });

  it('diverges for different seeds', () => {
    const a = createRng(1);
    const b = createRng(2);
    expect(a.next()).not.toBe(b.next());
  });

  it('stays inside [0, 1)', () => {
    const rng = createRng(99);
    for (let draw = 0; draw < 500; draw += 1) {
      const value = rng.next();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it('resumes an captured state exactly', () => {
    const rng = createRng(7);
    rng.next();
    const snapshot = rng.state();
    const expected = [rng.next(), rng.next()];
    rng.restore(snapshot);
    expect([rng.next(), rng.next()]).toEqual(expected);
  });

  it('keeps spread symmetric around zero', () => {
    const rng = createRng(5);
    for (let draw = 0; draw < 200; draw += 1) {
      const value = rng.spread(10);
      expect(value).toBeGreaterThanOrEqual(-10);
      expect(value).toBeLessThan(10);
    }
  });
});
