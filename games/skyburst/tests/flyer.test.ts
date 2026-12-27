import { describe, expect, it } from 'vitest';
import { Flyer, lowest, PAD, REACH } from '../src/flyer';
import { floorAt, groundAt, inShed, SHED, SOLID } from '../src/land';
import { blocked, cleanYard, freshYard, STACK } from '../src/launchpad';
import { random, type Vec } from '../src/sim';

const run = (f: Flyer, want: Vec, seconds: number, dt = 1 / 60) => {
  for (let t = 0; t < seconds; t += dt) f.step(dt, want);
};
describe('flying the drone', () => {
  it('goes where it is told, and hovers when you let go', () => {
    const f = new Flyer();
    run(f, [0, 6, 0], 3);
    run(f, [0, 0, -9], 3);
    expect(f.pos[2]).toBeLessThan(PAD.z - 15);
    run(f, [0, 0, 0], 4);
    const at = [...f.pos];
    run(f, [0, 0, 0], 3);
    expect(Math.hypot(...f.pos.map((p, i) => p - at[i]))).toBeLessThan(0.05);
  });
  it('stays in the world and out of the ground, the lake, the trees and the shed', () => {
    const rnd = random(5);
    for (let n = 0; n < 30; n++) {
      const f = new Flyer();
      for (let i = 0; i < 60; i++) {
        run(f, [(rnd() - 0.5) * 40, (rnd() - 0.6) * 30, (rnd() - 0.5) * 40], 0.5);
        if (rnd() < 0.1) f.knock([f.pos[0] + rnd(), f.pos[1] + rnd(), f.pos[2]], 13);
        const [x, y, z] = f.pos;
        expect(f.pos.every(Number.isFinite)).toBe(true);
        expect(Math.abs(x)).toBeLessThanOrEqual(REACH.side);
        expect(z).toBeGreaterThanOrEqual(REACH.far);
        expect(z).toBeLessThanOrEqual(REACH.near);
        expect(y).toBeLessThanOrEqual(REACH.top);
        expect(y).toBeGreaterThan(Math.max(0, groundAt(x, z)) + 0.3);
        if (inShed(x, z)) expect(y).toBeGreaterThan(SHED.floor + 3.5);
      }
    }
  });
  it('slides along the shed instead of going in', () => {
    const f = new Flyer();
    f.pos = [SHED.x, 3, SHED.z - 8];
    run(f, [0, 0, 9], 3);
    expect(inShed(f.pos[0], f.pos[2])).toBe(false);
  });
  it('can go over the shed and the highest bursts', () => {
    expect(REACH.top).toBeGreaterThan(110);
    expect(lowest(SHED.x, SHED.z)).toBeGreaterThan(SHED.floor + 4);
  });
  it('flies the same at any frame rate', () => {
    const [a, b] = [new Flyer(), new Flyer()];
    run(a, [3, 5, -8], 4, 1 / 120);
    run(b, [3, 5, -8], 4, 1 / 24);
    expect(Math.hypot(...a.pos.map((p, i) => p - b.pos[i]))).toBeLessThan(1);
  });
});
describe('a firework near the drone', () => {
  it('throws it away from the burst, then it steadies itself', () => {
    const f = new Flyer();
    f.pos = [0, 60, -30];
    expect(f.knock([-4, 60, -30], 13)).toBeGreaterThan(0.5);
    run(f, [0, 0, 0], 0.5);
    expect(f.pos[0]).toBeGreaterThan(1.5);
    expect(f.wobble.some((w) => Math.abs(w) > 0.005)).toBe(true);
    run(f, [0, 0, 0], 6);
    expect(f.shock).toBe(0);
    expect(Math.hypot(...f.vel)).toBeLessThan(0.05);
  });
  it('is not felt from far away', () => {
    const f = new Flyer();
    f.pos = [0, 60, -30];
    expect(f.knock([20, 60, -30], 13)).toBe(0);
    expect(f.vel).toEqual([0, 0, 0]);
  });
  it('copes with one going off exactly where it is', () => {
    const f = new Flyer();
    f.knock([...f.pos], 13);
    run(f, [0, 0, 0], 1);
    expect(f.pos.every(Number.isFinite)).toBe(true);
  });
});
describe('the landing pad', () => {
  it('stands on dry ground, clear of everything else', () => {
    expect(floorAt(PAD.x, PAD.z)).not.toBe(null);
    const yard = freshYard();
    for (const [x, z] of [[STACK.x, STACK.z], [yard.barrow.x, yard.barrow.z], ...yard.tubes.map((t) => [t.x, t.z]), ...SOLID]) expect(Math.hypot(x - PAD.x, z - PAD.z)).toBeGreaterThan(1.5);
    expect(blocked(PAD.x + 0.5, PAD.z, yard)).toMatch(/landing pad/);
  });
  it('moves things off it in older saves', () => {
    const yard = cleanYard({ barrow: { x: PAD.x, z: PAD.z, yaw: 0, load: [] }, tubes: [{ x: PAD.x + 0.4, z: PAD.z, yaw: 0, lean: 2, shell: null, spent: false, slot: 3 }] });
    for (const o of [yard.barrow, ...yard.tubes]) expect(Math.hypot(o.x - PAD.x, o.z - PAD.z)).toBeGreaterThanOrEqual(1.299);
    expect(yard.tubes[0].slot).toBe(3);
  });
});
