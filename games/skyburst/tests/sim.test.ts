import { describe, expect, it } from 'vitest';
import { fly, pathAt, type Vec } from '../src/sim';
import { CLASSICS, toShell } from '../src/recipe';

const SHELLS = CLASSICS.map(toShell);
const START: Vec = [0, 0, 0];
const UP: Vec = [0, 1, 0];

describe('pathAt', () => {
  it('starts where it is told to', () => {
    expect(pathAt([1, 2, 3], [9, 9, 9], 1, 0)).toEqual([1, 2, 3]);
  });
  it('matches stepping the physics in tiny slices', () => {
    const p = [0, 0];
    const v = [30, 50];
    const dt = 0.0005;
    for (let t = 0; t < 3; t += dt) {
      p[0] += v[0] * dt;
      p[1] += v[1] * dt;
      v[0] -= v[0] * 0.5 * dt;
      v[1] -= (v[1] * 0.5 + 9.81) * dt;
    }
    const [x, y] = pathAt(START, [30, 50, 0], 0.5, 3);
    expect(x).toBeCloseTo(p[0], 1);
    expect(y).toBeCloseTo(p[1], 1);
  });
});

describe('fly', () => {
  const shell = SHELLS[0];
  it('gives the same burst for the same seed, and a different one otherwise', () => {
    expect(fly(shell, START, UP, 7)).toEqual(fly(shell, START, UP, 7));
    expect(fly(shell, START, UP, 7)).not.toEqual(fly(shell, START, UP, 8));
  });
  it('goes higher with more lift', () => {
    const high = fly({ ...shell, lift: 80 }, START, UP, 1).bursts[0].at[1];
    expect(high).toBeGreaterThan(fly(shell, START, UP, 1).bursts[0].at[1]);
  });
  it('bursts on the way down when the fuse is too long', () => {
    const late = fly({ ...shell, fuse: 6 }, START, UP, 1).bursts[0].at[1];
    expect(late).toBeLessThan(fly(shell, START, UP, 1).bursts[0].at[1]);
  });
  it('bursts every insert after the main shell', () => {
    const multi = SHELLS.find((s) => s.inserts.length)!;
    const f = fly(multi, START, UP, 1);
    expect(f.bursts).toHaveLength(1 + multi.inserts[0].count);
    for (const b of f.bursts.slice(1)) expect(b.time).toBeGreaterThan(f.fuse);
  });
  it('fizzles in the lake, but still bursts after landing on the shore', () => {
    const slow = { ...shell, lift: 20, fuse: 6 };
    const lake = fly(slow, START, UP, 1, () => -1);
    expect(lake.lands?.wet).toBe(true);
    expect(lake.bursts).toHaveLength(0);
    const shore = fly(slow, START, UP, 1, () => 0.5);
    expect(shore.lands?.wet).toBe(false);
    expect(shore.bursts[0].at[1]).toBeLessThan(2);
  });
  it('keeps every ready-made shell well above the water', () => {
    for (const s of SHELLS) expect(fly(s, START, [0, 0.87, -0.5], 1).bursts[0].at[1]).toBeGreaterThan(45);
  });
});
