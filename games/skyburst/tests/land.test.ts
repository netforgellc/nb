import { describe, expect, it } from 'vitest';
import { floorAt, SHED, SOLID } from '../src/land';

const bumps = (x: number, z: number) => SOLID.some(([a, b, r]) => Math.hypot(x - a, z - b) < r + 0.2);

describe('things in the way', () => {
  it('leave the door, the bench and the launch area clear', () => {
    for (let z = SHED.z - 4; z < SHED.z + 1.6; z += 0.1) expect(bumps(SHED.door, z)).toBe(false);
    for (let x = SHED.x - 2; x < SHED.x + 2; x += 0.1) expect(bumps(x, SHED.z + 1.5)).toBe(false);
    for (let x = -5; x < 14; x++) for (let z = 4; z < 18; z++) expect(bumps(x, z)).toBe(false);
  });
  it('do not change the height of the ground', () => {
    expect(floorAt(SHED.x + 2.4, SHED.z - 1.5)).toBe(SHED.floor);
  });
});
