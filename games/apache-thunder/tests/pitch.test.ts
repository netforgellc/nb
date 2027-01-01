import { expect, it } from 'vitest';
import { Pitch } from '../src/pitch';
const d = Math.PI / 180;
const advance = (p: Pitch, seconds: number, busy = false, hold = false) => {
  for (let i = 0; i < 60 * seconds; i++) p.step(1 / 60, 0, 0, busy, hold, false);
};
it('caps sight lead and nose travel separately, without a queued flip', () => {
  const p = new Pitch();
  p.reset(0);
  p.move(-50, false);
  expect(p.sight / d).toBeCloseTo(-8);
  expect(p.nose).toBe(0);
  for (let i = 0; i < 120; i++) {
    p.move(-1, false);
    p.step(1 / 60, 50, 40, false, false, false);
    expect(p.nose / d).toBeGreaterThanOrEqual(-22.001);
  }
  expect(p.nose / d).toBeCloseTo(-22);
  p.move(50, false);
  expect((p.sight - p.nose) / d).toBeCloseTo(10);
  for (let i = 0; i < 120; i++) {
    p.move(1, false);
    p.step(1 / 60, 20, -40, false, false, false);
  }
  expect(p.nose / d).toBeCloseTo(15);
});
it('waits out target and sensor holds, then returns over seconds four to six', () => {
  const p = new Pitch();
  p.reset(15 * d);
  advance(p, 8, true);
  p.enter();
  p.move(-10, true);
  advance(p, 8, false, true);
  expect(p.sensor / d).toBeCloseTo(-85);
  expect(p.nose / d).toBeCloseTo(15);
  p.move(10, true);
  expect(p.sensor / d).toBeCloseTo(25);
  advance(p, 4);
  expect(p.nose / d).toBeCloseTo(15);
  advance(p, 1);
  expect(p.nose / d).toBeGreaterThan(4);
  expect(p.nose / d).toBeLessThan(8);
  advance(p, 1.5);
  expect(p.nose / d).toBeCloseTo(-5);
});
it('keeps the sight above the hood on a diagonal banked swipe', () => {
  const p = new Pitch();
  p.reset(-22 * d);
  p.move(-1, false);
  for (const y of [-0.42, 0.42])
    for (const b of [-0.31, 0.31]) {
      const a = p.throughGlass(y, b);
      const up = Math.sin(a) * Math.cos(p.nose) - Math.cos(a) * Math.cos(y) * Math.sin(p.nose);
      const forward = Math.sin(a) * Math.sin(p.nose) + Math.cos(a) * Math.cos(y) * Math.cos(p.nose);
      expect(Math.atan2(up * Math.cos(b) + Math.cos(a) * Math.sin(y) * Math.sin(b), forward) / d).toBeGreaterThanOrEqual(-8.001);
    }
});
