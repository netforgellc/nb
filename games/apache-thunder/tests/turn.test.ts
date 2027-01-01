import { expect, it } from 'vitest';
import { proof } from '../src/proof';
import { IDLE, Sim, STEP } from '../src/sim';

const degree = Math.PI / 180;
function flight() {
  const s = new Sim(proof());
  s.peace = true;
  s.jump({ x: 0, z: 0 });
  s.me.yaw = 0;
  return s;
}

it.each(['overhead', 'cockpit'])('accelerates and brakes through a 1.4 s desktop reversal in %s', mode => {
  const s = flight();
  const rates: number[] = [];
  let arrived = 0;
  for (let i = 1; i <= 100; i++) {
    const before = s.me.yaw;
    // Keep swiping left until the sight reaches the opposite bearing, then release.
    if (mode === 'cockpit') {
      const yaw = Math.max(-Math.PI, before - 24 * degree);
      s.step({ ...IDLE, wide: true, sight: { yaw, pitch: 0 } });
      expect(s.me.yaw).toBeGreaterThanOrEqual(yaw);
    } else {
      s.step({ ...IDLE, wide: true, at: { x: 0, y: 0, z: -70 } });
      expect(s.me.yaw).toBeLessThanOrEqual(Math.PI);
    }
    const progress = Math.abs(s.me.yaw);
    expect(progress).toBeGreaterThanOrEqual(Math.abs(before));
    rates.push((progress - Math.abs(before)) / STEP);
    if (!arrived && progress >= Math.PI - 1e-9) arrived = i;
  }
  expect(arrived * STEP).toBeGreaterThanOrEqual(1.32);
  expect(arrived * STEP).toBeLessThanOrEqual(1.48);
  expect(rates[0]).toBeGreaterThan(0);
  expect(rates[0]).toBeLessThan(rates[5] / 2);
  expect(rates[arrived - 1]).toBeLessThan(rates[arrived - 6] / 2);
  expect(rates[99]).toBe(0);
});

it('keeps turning across the heading seam while swiping, then holds the released sight', () => {
  const s = flight();
  let yaw = 0;
  let crossed = 0;
  for (let i = 1; i <= 90; i++) {
    yaw = s.me.yaw + 24 * degree;
    if (yaw > Math.PI) yaw -= 2 * Math.PI;
    s.step({ ...IDLE, wide: true, sight: { yaw, pitch: 0 } });
    if (!crossed && s.me.yaw >= Math.PI) crossed = i;
  }
  expect(crossed * STEP).toBeGreaterThan(1.25);
  expect(crossed * STEP).toBeLessThan(1.45);
  const stop = yaw + 2 * Math.PI;
  for (let i = 0; i < 30; i++) {
    s.step({ ...IDLE, wide: true, sight: { yaw, pitch: 0 } });
    expect(s.me.yaw).toBeLessThanOrEqual(stop + 1e-10);
  }
  expect(s.me.yaw).toBeCloseTo(stop, 10);
});

it('keeps the original thumb and legacy mouse turn speed', () => {
  const s = flight();
  s.step({ ...IDLE, way: Math.PI / 2 });
  expect(s.me.yaw).toBeCloseTo(4.4 * STEP, 10);
  s.step({ ...IDLE, at: { x: -70, y: 0, z: 0 } });
  expect(s.me.yaw).toBeCloseTo(0, 10);
});
