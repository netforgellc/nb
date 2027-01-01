import { beforeAll, describe, expect, it } from 'vitest';
import { fresh, gear } from '../src/campaign';
import { makeCoast } from '../src/coast';
import { Land, Line } from '../src/land';
import { CAMEL, FINE } from '../src/missions';
import { civil, IDLE, Sim } from '../src/sim';
import { flat } from '../src/util';
import type { Zone } from '../src/zone';

let zone: Zone;
beforeAll(() => {
  zone = makeCoast(2);
}, 60000);
const play = (peace = true) => {
  const save = { ...fresh('2'), cash: 2000 };
  const s = new Sim(zone, gear(save.slots, save.ups), save);
  s.peace = peace;
  return s;
};
const run = (s: Sim, sec: number) => {
  for (let i = 0; i < sec * 60; i++) s.step(IDLE);
};

describe('the desert', () => {
  it('has dunes that hide you and wadis with a flat floor', () => {
    const land = new Land(zone);
    let [dune, wadi] = [0, 0];
    for (let x = -1000; x <= 1000; x += 8)
      for (let z = -1000; z <= 1000; z += 8) {
        const around = [[50, 0], [-50, 0], [0, 50], [0, -50]].map(([a, b]) => land.height(x + a, z + b));
        const sand = land.paint(x, z, 0, true);
        if (sand > 0.05 && sand < 0.15) dune = Math.max(dune, land.height(x, z) - Math.min(...around));
        if (land.paint(x, z, 1, true) > 0.9) wadi = Math.max(wadi, Math.max(...around) - land.height(x, z));
      }
    expect(dune).toBeGreaterThan(12);
    expect(wadi).toBeGreaterThan(10);
  });
  it('has oases with water in the middle, and dry camps, all clear of the storm', () => {
    const land = new Land(zone);
    const l = zone.settled!;
    expect(l.filter((p) => p.kind === 'oasis').length).toBeGreaterThan(0);
    expect(l.filter((p) => p.kind === 'camp').length).toBeGreaterThan(1);
    for (const p of l) {
      if (p.kind === 'oasis') expect(land.height(p.x, p.z)).toBeLessThan(-1);
      for (const q of [...p.men, ...p.camels]) expect(land.floor(q.x, q.z), p.kind).toBeGreaterThan(0.2);
      expect(Math.max(Math.abs(p.x), Math.abs(p.z))).toBeLessThan(zone.edge - 50);
    }
  });
  it('leads the caravan over dry land, clear of enemy bases', () => {
    const land = new Land(zone);
    const line = new Line(zone.trail!);
    expect(line.length).toBeGreaterThan(150);
    for (let d = 0; d < line.length; d += 4) {
      const p = line.place(d);
      expect(land.floor(p.x, p.z)).toBeGreaterThan(0.5);
      for (const s of zone.sites) if (!['landmark', 'town', 'checkpoint'].includes(s.kind)) expect(flat(p, s), s.name).toBeGreaterThan(Math.max(s.w, s.d));
    }
  });
});

describe('its people', () => {
  it('wave when you come by', () => {
    const s = play();
    const camp = zone.settled!.find((p) => p.kind === 'camp')!;
    s.jump({ x: camp.x + 25, z: camp.z + 25 });
    run(s, 2);
    expect(s.nomads!.souls.filter((q) => q.f.folk!.wave > 0.9).length).toBeGreaterThan(1);
  });
  it('run when one of them is hit, which costs you, and a camel costs less', () => {
    const s = play();
    const camp = zone.settled!.find((p) => p.kind === 'camp')!;
    s.jump({ x: camp.x + 40, z: camp.z });
    run(s, 0.5);
    const here = s.nomads!.souls.filter((q) => q.place === camp);
    const man = here.find((q) => q.f.kind === 'nomad')!.f;
    const other = here.find((q) => q.f.kind === 'nomad' && q.f !== man)!.f;
    const was = { x: other.x, z: other.z };
    const cash = s.jobs!.cash;
    s.strike(man, 99);
    expect(s.jobs!.cash).toBe(cash - FINE);
    run(s, 2);
    expect(flat(other, was)).toBeGreaterThan(3);
    s.strike(here.find((q) => q.f.kind === 'camel')!.f, 99);
    expect(s.jobs!.cash).toBe(cash - FINE - CAMEL);
    expect(s.score.civilians).toBe(2);
    expect(s.score.kills).toBe(0);
  });
  it('are never aimed at or counted as enemies', () => {
    for (const q of play().foes) if (q.folk) expect(civil(q)).toBe(true);
  });
  it('walk with their camels in a row, and turn round at the end', () => {
    const s = play();
    const { caravan } = s.nomads!;
    expect(caravan.length).toBeGreaterThan(3);
    const a = { x: caravan[1].x, z: caravan[1].z };
    s.jump({ x: a.x + 60, z: a.z });
    run(s, 40);
    expect(flat(caravan[1], a)).toBeGreaterThan(5);
    for (let i = 1; i < caravan.length; i++) expect(flat(caravan[i], caravan[i - 1])).toBeLessThan(8);
    for (let i = 0; i < 60 * 60 * 20; i++) s.nomads!.step(1 / 60);
    for (const f of caravan) expect(Math.min(...zone.trail!.map((p) => flat(p, f)))).toBeLessThan(14);
  }, 60000);
});
