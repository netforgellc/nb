import { beforeAll, describe, expect, it } from 'vitest';
import { fresh, gear, type Save } from '../src/campaign';
import { makeCanyon } from '../src/canyon';
import { NEED } from '../src/missions';
import { IDLE, Sim } from '../src/sim';
import { GAP } from '../src/train';
import { flat } from '../src/util';
import type { Zone } from '../src/zone';

let zone: Zone;
beforeAll(() => {
  zone = makeCanyon(6);
}, 60000);
const start = (save: Save = fresh('6', 'canyon')) => new Sim(zone, gear(save.slots, save.ups), save);
/** Only the train is left to fight. */
const alone = () => {
  const s = start();
  for (const f of s.foes) if (f.car === undefined && f.kind !== 'bridge') f.alive = false;
  s.peace = true;
  s.me.fuel = Infinity;
  return s;
};
const run = (s: Sim, seconds: number, each?: () => void) => {
  for (let i = 0; i < seconds * 60 && !s.over; i++) {
    each?.();
    s.step(IDLE);
  }
};
const open = (s: Sim) => {
  const m = s.jobs as unknown as { end: (j: unknown, w: boolean) => void };
  for (const j of s.jobs!.jobs.filter((q) => q.main).slice(0, NEED)) m.end(j, true);
};
const halt = (s: Sim, ahead = 95) => {
  s.train!.hit(s.train!.on(s.train!.s + ahead));
  run(s, 16);
};

describe('the armored train', () => {
  it('goes round and round without a jump, all cars on the rails', () => {
    const s = alone();
    const t = s.train!;
    let most = 0;
    let off = 0;
    let at = { ...t.cars[0] };
    const from = t.s;
    let half = false;
    let laps = 0;
    run(s, (t.length / 13) * 1.1, () => {
      most = Math.max(most, flat(at, t.cars[0]));
      at = { ...t.cars[0] };
      for (const c of t.cars) off = Math.max(off, flat(c, t.on(t.near(c))));
      const done = (t.s - from + t.length) % t.length;
      if (done > t.length / 2) half = true;
      if (half && done < 50) [half, laps] = [false, laps + 1];
    });
    expect(laps).toBe(1);
    expect(most).toBeLessThan(0.3);
    expect(off).toBeLessThan(3);
    for (let i = 1; i < t.cars.length; i++) expect(Math.abs(flat(t.cars[i], t.cars[i - 1]) - GAP)).toBeLessThan(1);
  }, 60000);
  it('shrugs everything off until its turn, and its track holds', () => {
    const s = alone();
    const t = s.train!;
    for (const f of t.parts) s.strike(f, 1e6);
    t.hit(t.on(t.s + 95));
    run(s, 12);
    expect(t.left().length).toBe(t.parts.length);
    expect(t.cuts.length).toBe(0);
    expect(t.halted).toBe(false);
  });
  it('shoots at you all along', () => {
    const s = start();
    for (const f of s.foes) if (f.car === undefined) f.alive = false;
    s.me.fuel = Infinity;
    let shots = 0;
    run(s, 20, () => {
      const c = s.train!.cars[2];
      s.jump({ x: c.x + 12, z: c.z + 30 });
      s.me.hp = 100;
      shots += s.events.filter((e) => e.k === 'fire' && !e.mine).length;
      s.events.length = 0;
    });
    expect(shots).toBeGreaterThan(20);
  });
  it('stops short of a cut, opens up, and can be wrecked car by car', () => {
    const s = alone();
    open(s);
    const t = s.train!;
    expect(t.stage).toBe(1);
    s.strike(t.parts[3], 1e6);
    expect(t.parts[3].alive).toBe(true);
    halt(s);
    expect(t.halted).toBe(true);
    const gap = (t.cuts[0].s - t.s + t.length) % t.length;
    expect(gap).toBeGreaterThan(12);
    expect(gap).toBeLessThan(34);
    for (const f of [...t.parts].reverse()) {
      s.strike(f, 1e6);
      expect(f.alive).toBe(false);
    }
    run(s, 12);
    expect(s.over).toBe('won');
    expect(s.jobs!.get('final')!.state).toBe('done');
  });
  it('is mended by soldiers, then shuts its armor and rolls on', () => {
    const s = alone();
    open(s);
    const t = s.train!;
    halt(s);
    expect(t.crew.length).toBe(4);
    let time = 0;
    run(s, 120, () => (time += t.halted ? 1 / 60 : 0));
    expect(time).toBeGreaterThan(35);
    expect(time).toBeLessThan(90);
    expect(t.cuts.length).toBe(0);
    expect(t.v).toBeGreaterThan(10);
    s.strike(t.parts[0], 1e6);
    expect(t.parts[0].alive).toBe(true);
  });
  it('stays where it is while its repair crews are shot, and for good without its coach', () => {
    const s = alone();
    open(s);
    const t = s.train!;
    halt(s);
    s.strike(t.parts.find((f) => f.kind === 'coach')!, 1e6);
    for (const f of t.crew) s.strike(f, 1e6);
    run(s, 180);
    expect(t.halted).toBe(true);
    expect(t.cuts.length).toBe(1);
  });
  it('is stopped by a fallen bridge too, which also gets mended', () => {
    const s = alone();
    open(s);
    const t = s.train!;
    const b = s.foes.find((f) => f.kind === 'bridge' && s.land.bridges.some((q) => q.rail && flat(q, f) < 1))!;
    const i = s.land.bridges.findIndex((q) => flat(q, b) < 1);
    t.s = (t.near(b) - 160 + t.length) % t.length;
    s.strike(b, 1e6);
    run(s, 20);
    expect(s.land.bridges[i].down).toBe(true);
    expect(t.halted).toBe(true);
    expect(flat(t.cars[0], b)).toBeGreaterThan(s.land.bridges[i].half + 6);
    run(s, 150);
    expect(s.land.bridges[i].down).toBe(false);
    expect(t.halted).toBe(false);
  });
  it('can not be cut in two: a hit beside or under it does nothing to the line', () => {
    const s = alone();
    open(s);
    const t = s.train!;
    t.hit(t.on(t.s - 40));
    const p = t.on(t.s + 95);
    t.hit({ x: p.x + Math.cos(p.yaw) * 8, z: p.z - Math.sin(p.yaw) * 8 });
    expect(t.cuts.length).toBe(0);
  });
  it('keeps its losses in the saved game', () => {
    const s = alone();
    open(s);
    halt(s);
    for (const i of [1, 5]) s.strike(s.train!.parts[i], 1e6);
    const u = start(JSON.parse(JSON.stringify(s.jobs!.store())) as Save);
    expect(u.train!.stage).toBe(1);
    expect(u.train!.parts.map((f) => f.alive)).toEqual(s.train!.parts.map((f) => f.alive));
    expect(flat(u.train!, s.train!)).toBeLessThan(2);
  });
});

it('the secret weapon waits in the slot canyon', () => {
  const s = start();
  const j = s.jobs!.jobs.find((q) => q.name === 'Steal the secret weapon')!;
  expect(j.main).toBe(false);
  expect(flat(j.cargo!, zone.sites.find((q) => q.name === 'Slot canyon')!)).toBeLessThan(1);
});
