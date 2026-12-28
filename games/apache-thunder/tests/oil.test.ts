import { beforeAll, describe, expect, it } from 'vitest';
import { Land } from '../src/land';
import { makeOil } from '../src/oil';
import { Sim } from '../src/sim';
import { flat } from '../src/util';
import type { Zone } from '../src/zone';

const SEEDS = [1, 4];
let zones: Zone[];
beforeAll(() => {
  zones = SEEDS.map((s) => makeOil(s));
}, 120000);
const spots = (zone: Zone, name: string) => {
  const at = zone.props[name] ?? new Float32Array();
  return Array.from({ length: at.length / 5 }, (_, i) => ({ x: at[i * 5], y: at[i * 5 + 1], z: at[i * 5 + 2] }));
};

describe('oil fields', () => {
  it('pass every map check, at night', () => {
    for (const z of zones) {
      expect(z.faults).toEqual([]);
      expect(z.night).toBe(true);
    }
  });
  it('have a refinery, three fields, two power stations and platforms', () => {
    for (const z of zones) {
      const n = (kind: string) => z.sites.filter((s) => s.kind === kind).length;
      expect([n('refinery'), n('field'), n('power')]).toEqual([1, 3, 2]);
      expect(n('platform')).toBeGreaterThan(0);
    }
  });
  it('keep platforms in the water and wells and pipelines out of it', () => {
    for (const z of zones) {
      const land = new Land(z);
      for (const p of z.sites.filter((s) => s.kind === 'platform')) expect(land.wet(p.x, p.z), p.name).toBe(true);
      for (const p of [...spots(z, 'wellhead'), ...spots(z, 'pipeline')]) expect(land.wet(p.x, p.z), `${p.x | 0},${p.z | 0}`).toBe(false);
    }
  });
  it('lead a pipeline up to the refinery', () => {
    for (const z of zones) {
      const ref = z.sites.find((s) => s.kind === 'refinery')!;
      expect(Math.min(...spots(z, 'pipeline').map((p) => flat(p, ref)))).toBeLessThan(ref.w + 60);
    }
  });
  it('start without a warship', () => {
    expect(new Sim(zones[0]).last).toBeNull();
  });
});
