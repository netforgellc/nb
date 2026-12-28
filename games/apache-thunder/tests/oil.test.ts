import { beforeAll, describe, expect, it } from 'vitest';
import { Land, Line } from '../src/land';
import { makeOil } from '../src/oil';
import { Sim } from '../src/sim';
import { flat } from '../src/util';
import type { Zone } from '../src/zone';

const SEEDS = [1, 4, 12];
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
  it('lay pipelines without gaps, that end at a wall, in the ground or in another line', () => {
    for (const z of zones) {
      const land = new Land(z);
      expect(z.pipes!.length).toBe(4);
      expect(z.pipes!.some((p) => p.into)).toBe(true);
      for (const p of z.pipes!) {
        p.nodes.forEach((a, i) => {
          const b = p.nodes[i + 1];
          if (b) expect(flat(a, b)).toBeLessThan(9);
          if (a.up && b?.up) expect(Math.abs(b.y - a.y) / flat(a, b)).toBeLessThan(0.4);
          if (a.up && !(p.into && !b) && !(p.nodes[i - 1]?.up && b?.up)) expect(a.lift, `${p.from} ${i}`).toBeLessThan(2.2);
        });
        if (!p.into) continue;
        const [end, on] = [p.nodes[p.nodes.length - 1], z.pipes![p.into.pipe].nodes[p.into.node]];
        expect(flat(end, on)).toBeLessThan(0.1);
        expect(Math.abs(end.y - on.y)).toBeLessThan(0.1);
      }
      expect(spots(z, 'pipe_y_a').length + spots(z, 'pipe_y_b').length).toBe(z.pipes!.filter((p) => p.into).length);
      for (const n of ['pipeline', 'pipe_span', 'pipe_tower']) expect(z.lean![n].length / 3, n).toBe(spots(z, n).length);
      expect(land.things.things.filter((t) => t.name === 'pipe_span').length).toBeGreaterThan(0);
    }
  });
  it('leave room for a lorry under every pipe that crosses a road', () => {
    for (const z of zones) {
      const land = new Land(z);
      const lines = z.roads.filter((r) => r.kind === 'road').map((r) => new Line(r.points));
      let over = 0;
      for (const p of z.pipes!)
        p.nodes.forEach((a, i) => {
          const b = p.nodes[i + 1];
          if (!a.up || !b?.up) return;
          for (const t of [0, 0.25, 0.5, 0.75]) {
            const q = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
            if (!lines.some((l) => flat(l.place(l.near(q)), q) < 3)) continue;
            over++;
            // The girder hangs 1.5 m below the middle of the pipe
            expect(a.y + (b.y - a.y) * t - 1.5 - land.height(q.x, q.z), `${q.x | 0},${q.z | 0}`).toBeGreaterThan(3.6);
          }
        });
      expect(over).toBeGreaterThan(0);
    }
  });
  it('bring the pipe down with its trestle', () => {
    const s = new Sim(zones[0]);
    const { things } = s.land;
    const t = things.things.find((o) => o.name === 'pipe_tower')!;
    const on = things.near({ x: t.x, y: t.y + 6, z: t.z }, 1.5).map((o) => o.t).filter((o) => /^pipe(line|_span)/.test(o.name));
    expect(on.length).toBeGreaterThan(0);
    (s as unknown as { wreck: (t: unknown, harm: number, mine: boolean) => void }).wreck(t, 1e6, true);
    for (const o of on) expect(things.stands(o.id)).toBe(false);
  });
  it('start without a warship', () => {
    expect(new Sim(zones[0]).ship).toBeNull();
  });
});
