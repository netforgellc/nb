import { beforeAll, describe, expect, it } from 'vitest';
import { fresh, gear } from '../src/campaign';
import { makeCoast } from '../src/coast';
import { IDLE, Sim, STEP } from '../src/sim';
import { flat, type Spot } from '../src/util';
import type { Zone } from '../src/zone';

let zone: Zone;
beforeAll(() => {
  zone = makeCoast(2);
}, 60000);
const start = () => new Sim(zone, gear(fresh('2').slots, fresh('2').ups), fresh('2'));
const run = (s: Sim, sec: number, each?: () => void) => {
  for (let i = 0; i < sec / STEP; i++) {
    each?.();
    s.step(IDLE);
  }
};
const put = (s: Sim, p: Spot) => Object.assign(s.me, { x: p.x, z: p.z, y: s.land.top(p.x, p.z) + 14, vx: 0, vy: 0, vz: 0, state: 'flying', hp: 100, fuel: 300 });

describe('your base', () => {
  it('drives a hunter away without hurting it', () => {
    const s = start();
    for (const f of s.foes) s.quiet(f);
    const h = s.foe('hind', s.home.x + 190, s.home.z, 0, { y: 30, vx: 0, vz: 0, mode: 'search', last: { ...s.home }, forget: 30 });
    run(s, 3, () => put(s, s.home));
    expect(h.scared).toBeGreaterThan(s.t);
    run(s, 14, () => put(s, s.home));
    expect(h.hp).toBe(120);
    expect(h.sees).toBe(false);
    expect(h.away || flat(h, s.home) > 240).toBe(true);
  });
  it('has guards who walk their rounds and shoot without harm', () => {
    const s = start();
    const g = s.camp!.guards;
    expect(g.length).toBe(8);
    const from = g.map((q) => ({ x: q.x, z: q.z }));
    run(s, 20);
    expect(g.filter((q, i) => flat(q, from[i]) > 5).length).toBeGreaterThan(2);
    expect(g.filter((q) => !q.beat.length).every((q, i) => flat(q, from[i]) < 0.1)).toBe(true);
    const t = s.foe('pickup', s.home.x + 60, s.home.z);
    run(s, 4);
    expect(s.shots.some((q) => q.show) || s.events.some((e) => e.k === 'fire')).toBe(true);
    expect(t.hp).toBe(new Sim(zone).foes.find((f) => f.kind === 'pickup')!.hp);
  });
});

describe('boats at sea', () => {
  it('wander in deep water, armed ones and fishermen', () => {
    const s = start();
    s.peace = true;
    const { fleet } = s.sea!;
    const count = (k: string) => fleet.filter((f) => f.kind === k).length;
    expect([count('gunboat'), count('junk')]).toEqual([2, 3]);
    expect(count('fisher')).toBeGreaterThan(2);
    for (const f of fleet) if (f.kind !== 'fisher') expect(flat(f, s.home)).toBeGreaterThan(350);
    const from = fleet.map((f) => ({ x: f.x, z: f.z }));
    run(s, 90, () => {
      for (const f of fleet) if (s.land.height(f.x, f.z) > -0.5) throw new Error('aground');
    });
    expect(fleet.filter((f, i) => flat(f, from[i]) > 40).length).toBeGreaterThan(5);
  }, 30000);
});

describe('attackers', () => {
  it('start about 400 m down the road, out of sight, with every garrison gone', () => {
    const s = start();
    for (const p of s.net!.parts) if (p.role !== 'bridge') for (const f of p.foes) s.strike(f, 1e6);
    for (const [i, town] of zone.sites.entries()) {
      if (town.kind !== 'town') continue;
      put(s, town);
      const l = s.net!.raid(['pickup', 'tank'], i, [])!;
      expect(l.foes.length).toBe(2);
      for (const f of l.foes) {
        expect(f.line!.length - f.s).toBeGreaterThan(200);
        expect(f.line!.length - f.s).toBeLessThan(720);
        expect(flat(f, s.me)).toBeGreaterThan(160);
      }
      run(s, 70, () => put(s, { x: s.home.x, z: s.home.z }));
      expect(Math.min(...l.foes.map((f) => flat(f, town)))).toBeLessThan(90);
    }
  }, 60000);
});
