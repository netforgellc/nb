import { beforeAll, describe, expect, it } from 'vitest';
import { check, DEFENDED, exposure, EXPOSED } from '../src/check';
import { makeCoast } from '../src/coast';
import { Land } from '../src/land';
import { IDLE, Sim } from '../src/sim';
import { seedFrom } from '../src/util';
import type { Zone } from '../src/zone';

let zone: Zone;
beforeAll(() => {
  zone = makeCoast(2);
}, 60000);

describe('a generated coast', () => {
  it('passes its checks', () => {
    expect(zone.faults).toEqual([]);
    expect(zone.sites.filter((s) => DEFENDED.includes(s.kind)).length).toBeGreaterThan(7);
  });
  it('is the same every time for the same seed, and different for another', () => {
    const again = makeCoast(2);
    expect(again.h).toEqual(zone.h);
    expect(again.paint).toEqual(zone.paint);
    expect(again.props).toEqual(zone.props);
    expect(again.units).toEqual(zone.units);
    expect(makeCoast(3).sites).not.toEqual(zone.sites);
  }, 60000);
  it('keeps the helicopter off the ground at full speed, over buildings, masts and cliffs', () => {
    for (let k = 0; k < 16; k++) {
      const s = new Sim(zone);
      s.peace = true;
      const site = zone.sites[k % zone.sites.length];
      s.jump({ x: site.x + 90, z: site.z + 40 });
      const a = Math.atan2(-90, -40) + (k > 7 ? 0.05 : 0);
      let low = 99;
      for (let i = 0; i < 60 * 14; i++) {
        s.step({ ...IDLE, x: Math.sin(a), z: Math.cos(a) });
        low = Math.min(low, s.me.y - s.land.top(s.me.x, s.me.z));
      }
      expect(low, site.name).toBeGreaterThan(1.6);
    }
  }, 60000);
  it('leaves you alone while the guards are off', () => {
    const s = new Sim(zone);
    s.peace = true;
    s.jump(zone.sites.find((q) => q.kind === 'base')!);
    for (let i = 0; i < 600; i++) s.step(IDLE);
    expect(s.score.harm).toEqual({});
    s.peace = false;
    for (let i = 0; i < 600; i++) s.step(IDLE);
    expect(Object.keys(s.score.harm).length).toBeGreaterThan(0);
  });
});

describe('the checks', () => {
  /** A copy with something broken. */
  const broken = (f: (z: Zone) => void): string => {
    const z = structuredClone(zone);
    f(z);
    return check(z).join('; ');
  };
  it('notice a base with no road, a bridge on dry land and a flooded road', () => {
    expect(broken((z) => (z.roads = z.roads.filter((r) => r !== z.roads[4])))).not.toBe('');
    expect(broken((z) => z.bridges.push({ ...z.home, y: 5, yaw: 0, half: 20 }))).toContain('bridge over dry land');
    expect(broken((z) => z.h.fill(-2))).toContain('under water');
  });
  it('notice a base that can be seen from everywhere', () => {
    const land = new Land(zone);
    const base = zone.sites.find((s) => s.kind === 'base')!;
    expect(exposure(land, base)).toBeLessThanOrEqual(EXPOSED);
    expect(broken((z) => z.h.fill(6))).toContain('no hidden way in');
  });
  it('notice too few objectives', () => {
    expect(broken((z) => (z.objectives = z.objectives.slice(0, 3)))).toContain('objectives');
  });
});

it('reads numbers and words as seeds', () => {
  expect(seedFrom(' 42 ')).toBe(42);
  expect(seedFrom('Thunder')).toBe(seedFrom('thunder'));
  expect(seedFrom('thunder')).not.toBe(seedFrom('thunders'));
});
