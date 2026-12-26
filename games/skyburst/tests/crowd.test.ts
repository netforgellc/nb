import { describe, expect, it } from 'vitest';
import { Mood } from '../src/crowd';
import { floorAt, SHED, SOLID } from '../src/land';

const bumps = (x: number, z: number) => SOLID.some(([a, b, r]) => Math.hypot(x - a, z - b) < r + 0.2);

const wait = (m: Mood, seconds: number) => {
  const heard = [];
  for (let t = 0; t < seconds; t += 0.05) {
    const n = m.update(0.05);
    if (n) heard.push(n, m.settle());
  }
  return heard.filter(Boolean);
};
describe('the crowd', () => {
  it('says ooh at the first shell, then claps once when it is over', () => {
    const m = new Mood();
    expect(m.burst(1)).toBe('ooh');
    expect(wait(m, 30)).toEqual(['applause']);
  });
  it('cheers when a lot goes off together, but not all the time', () => {
    const m = new Mood();
    const heard = Array.from({ length: 10 }, () => m.burst(1));
    expect(heard.filter((n) => n === 'cheer')).toHaveLength(1);
  });
  it('does not clap for one small star', () => {
    const m = new Mood();
    expect(m.burst(0.15)).toBeNull();
    expect(wait(m, 20)).toEqual([]);
  });
  it('calms down again', () => {
    const m = new Mood();
    for (let i = 0; i < 10; i++) m.burst(1);
    wait(m, 40);
    expect(m.thrill).toBeLessThan(0.1);
  });
});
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
