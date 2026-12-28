import { beforeAll, describe, expect, it } from 'vitest';
import { fresh, gear } from '../src/campaign';
import { DROWNED } from '../src/dam';
import { makeDelta } from '../src/delta';
import { NEED } from '../src/missions';
import { IDLE, Sim, STEP, type Command, type Foe } from '../src/sim';
import { flat, type Spot } from '../src/util';
import type { Zone } from '../src/zone';

let zone: Zone;
beforeAll(() => {
  zone = makeDelta(1);
}, 60000);

const start = (save = fresh('1', 'delta')) => new Sim(zone, gear(save.slots, save.ups), save);
/** Runs for some seconds with a helicopter that can't be hurt. */
const run = (s: Sim, sec: number, how: (s: Sim) => Partial<Command> = () => ({}), done: () => boolean = () => false) => {
  for (let i = 0; i < sec / STEP && !done(); i++) {
    s.me.hp = 100;
    s.me.fuel = 200;
    s.step({ ...IDLE, ...how(s) });
  }
};
const over = (s: Sim, p: Spot) => {
  s.jump({ x: p.x, z: p.z });
  run(s, 0.5);
};
const to = (p: () => Spot) => (s: Sim): Partial<Command> => {
  const d = flat(p(), s.me);
  const k = Math.min(1, d / 40) / (d || 1);
  return d < 3 ? {} : { x: (p().x - s.me.x) * k, z: (p().z - s.me.z) * k };
};
/** Opens the last target at once. */
const finale = () => {
  const s = start();
  s.peace = true;
  const m = s.jobs as unknown as { end: (j: unknown, won: boolean) => void };
  for (const j of s.jobs!.jobs.filter((q) => q.main).slice(0, NEED)) m.end(j, true);
  run(s, 1);
  return s;
};
const sink = (s: Sim, l: Foe[]) => l.forEach((f) => s.strike(f, 1e5, true));

describe('the water', () => {
  it('has a use for every part of it', () => {
    expect(new Set(zone.canals!.map((c) => c.part))).toEqual(new Set(['patrol', 'mixed', 'ambush']));
    expect(zone.units.filter((u) => u.hidden).length).toBeGreaterThan(4);
    expect(zone.moored).toBeTruthy();
  });
  it('keeps every boat afloat', () => {
    const s = start();
    s.peace = true;
    for (let k = 0; k < 6; k++) {
      run(s, 15);
      for (const f of s.boats!.all) expect(s.land.height(f.x, f.z), `${f.kind} at ${f.x | 0},${f.z | 0}`).toBeLessThan(0);
      for (const f of s.dam!.parts.slice(0, 3)) expect(s.land.height(f.x, f.z)).toBeLessThan(15.5);
    }
  });
  it('never points out what is hidden', () => {
    const s = start();
    const f = s.foes.find((q) => q.hidden)!;
    over(s, { x: f.x + 60, z: f.z });
    f.hidden = true;
    s.step({ ...IDLE, at: { x: f.x, y: f.y + 1, z: f.z } });
    expect(s.target).not.toBe(f);
    s.strike(f, 1, true);
    expect(f.hidden).toBe(false);
  });
  it('is shut off by a fallen bridge', () => {
    const s = start();
    const { net } = s.boats!;
    const spot = zone.bridges.findIndex((b) => net.spots.some((p) => flat(p, b) < 9));
    expect(spot).toBeGreaterThanOrEqual(0);
    s.land.bridges[spot].down = true;
    s.peace = true;
    // Boats may start close by, but none goes under it
    const b = zone.bridges[spot];
    const was = s.boats!.all.filter((f) => flat(f, b) < 30);
    run(s, 60);
    for (const f of s.boats!.all) if (!was.includes(f)) expect(flat(f, b), f.kind).toBeGreaterThan(4);
  });
  it('fines you for a fisherman', () => {
    const s = start();
    s.jobs!.cash = 1000;
    sink(s, [s.foes.find((f) => f.kind === 'fisher')!]);
    run(s, 0.1);
    expect(s.jobs!.cash).toBeLessThan(1000);
  });
});

describe('the special jobs', () => {
  it('lets you carry the patrol boat home', () => {
    const s = start();
    s.peace = true;
    const j = s.jobs!.jobs.find((q) => q.id === 'cache')!;
    s.jobs!.track(j.id);
    over(s, j.cargo!);
    run(s, 12, to(() => j.cargo!), () => j.cargo!.state === 'slung');
    expect(j.cargo!.state).toBe('slung');
    run(s, 120, to(() => s.home), () => j.state !== 'open');
    expect(j.state).toBe('done');
  }, 30000);
  const escort = (guard: boolean) => {
    const s = start();
    const j = s.jobs!.jobs.find((q) => q.kind === 'escort')!;
    s.jobs!.track(j.id);
    over(s, j.spot);
    let most = 0;
    for (let i = 0; i < 400 && j.state === 'open'; i++) {
      run(s, 1, to(() => j.spot));
      most = Math.max(most, j.foes.length);
      if (guard) sink(s, s.boats!.all.filter((f) => f.alive && f.kind !== 'fisher' && flat(f, j.spot) < 90));
    }
    expect(most).toBeGreaterThan(0);
    return j;
  };
  it('brings the hospital boat to the sea if you guard it, and not if you only watch', () => {
    expect(escort(true).state).toBe('done');
    expect(escort(false).state).toBe('failed');
  }, 60000);
});

describe('the dam', () => {
  it('goes boats first, then the flood gate, then its own gates, and the town stays dry', () => {
    const s = finale();
    const d = s.dam!;
    expect(d.stage).toBe(1);
    expect(d.targets.every((f) => f.kind === 'gunboat')).toBe(true);
    // Its gates are safe behind the boats
    s.strike(d.sluices[0], 1e5, true);
    expect(d.sluices.length).toBe(3);
    sink(s, d.targets);
    run(s, 0.2);
    over(s, d.brake!);
    run(s, 15, to(() => zone.floodgate!), () => d.shut);
    expect(d.shut).toBe(true);
    const cash = s.jobs!.cash;
    sink(s, d.sluices);
    run(s, 0.2);
    expect(d.stage).toBe(4);
    expect(s.land.town).toBeNull();
    expect(s.jobs!.cash).toBeGreaterThanOrEqual(cash);
    run(s, 40);
    // Their main base goes under. Home and the towns don't
    const base = zone.sites.find((q) => q.kind === 'base')!;
    expect(s.land.water(base.x, base.z)).toBeGreaterThan(s.land.height(base.x, base.z));
    expect(s.foes.some((f) => f.alive && f.kind === 'command' && flat(f, base) < 80)).toBe(false);
    for (const q of zone.sites) if (q.kind === 'home' || q.kind === 'town') expect(s.land.water(q.x, q.z), q.name).toBeLessThan(s.land.height(q.x, q.z));
    expect(s.over).toBeFalsy();
    run(s, 200, to(() => s.home), () => !!s.over);
    expect(s.over).toBe('won');
  }, 60000);
  it('drowns the town for a heavy fine when its gate is open, and can still be won', () => {
    const s = finale();
    const d = s.dam!;
    sink(s, d.targets);
    run(s, 0.2);
    s.jobs!.cash = 5000;
    sink(s, d.sluices);
    const paid: number[] = [];
    for (let i = 0; i < 40; i++) {
      s.step(IDLE);
      for (const e of s.events.splice(0)) if (e.k === 'cash') paid.push(e.n);
    }
    expect(paid).toContain(-DROWNED);
    run(s, 40);
    const { town } = zone.floodgate!;
    expect(s.land.water(town.x, town.z)).toBeGreaterThan(s.land.height(town.x, town.z));
    run(s, 200, to(() => s.home), () => !!s.over);
    expect(s.over).toBe('won');
  }, 60000);
  it('is as you left it when a saved game is opened', () => {
    const s = finale();
    sink(s, s.dam!.targets);
    s.quiet(s.dam!.parts[6]);
    const again = start(JSON.parse(JSON.stringify(s.jobs!.store())));
    expect(again.dam!.stage).toBe(1);
    expect(again.dam!.shut).toBe(true);
    expect(again.dam!.targets.map((f) => f.kind)).toEqual(['sluice', 'sluice', 'sluice']);
  });
});
