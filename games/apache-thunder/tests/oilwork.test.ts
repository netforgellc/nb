import { beforeAll, describe, expect, it } from 'vitest';
import { fresh, gear, type Save } from '../src/campaign';
import type { Job } from '../src/missions';
import { makeOil } from '../src/oil';
import { IDLE, Sim, STEP, type Command } from '../src/sim';
import { flat, type Spot } from '../src/util';
import type { Zone } from '../src/zone';

let zone: Zone;
beforeAll(() => {
  zone = makeOil(1);
}, 60000);
const start = (save: Save = fresh('1', 'oil')) => new Sim(zone, gear(save.slots, save.ups), save);
const job = (s: Sim, id: string): Job => s.jobs!.get(id)!;
const run = (s: Sim, sec: number, c: Partial<Command> = {}, each?: () => void) => {
  for (let i = 0; i < sec / STEP; i++) {
    each?.();
    s.step({ ...IDLE, ...c });
  }
};
const put = (s: Sim, p: Spot) => Object.assign(s.me, { x: p.x, z: p.z, y: s.land.top(p.x, p.z) + 14, vx: 0, vy: 0, vz: 0, state: 'flying', hp: 100 });
/** Everybody who shoots is gone, so that only the job is tested. */
const calm = (s: Sim) => {
  s.peace = true;
  return s;
};
/** Winches up the load of a job. */
const hook = (s: Sim, j: Job) => {
  put(s, j.cargo!);
  run(s, 6);
  expect(j.cargo!.state).toBe('slung');
};

describe('smoke', () => {
  it('hides you, turns missiles away and slowly wears you down', () => {
    const s = start();
    const w = s.oil!.wells[0];
    const at = { x: w.x + 25, z: w.z };
    expect(s.oil!.smoke(at)).toBeGreaterThan(0.9);
    expect(s.oil!.smoke({ x: w.x - 25, z: w.z })).toBe(0);
    for (const f of s.foes) s.quiet(f);
    const f = s.foe('flak', at.x, at.z + 70);
    run(s, 2, {}, () => put(s, at));
    expect(f.sees).toBe(false);
    s.shots.push({ x: at.x + 50, y: 20, z: at.z, kind: 'sam', mine: false, vx: 0, vy: 0, vz: 0, life: 5, harm: 40, age: 0, from: 'sam' });
    run(s, 0.1, {}, () => put(s, at));
    expect(s.shots.filter((q) => q.kind === 'sam').every((q) => q.fooled)).toBe(true);
    put(s, at);
    run(s, 5);
    expect(s.me.hp).toBeLessThan(96);
    expect(s.me.hp).toBeGreaterThan(80);
  });
  it('comes from a tank you burn, and goes again', () => {
    const s = calm(start());
    const t = s.land.things.things.find((q) => q.name === 'oil_tank')!;
    const at = { x: t.x + 24, z: t.z };
    const before = s.oil!.banks.length;
    s.wreck(t, 1e6, true);
    run(s, 0.1);
    expect(s.oil!.banks.length).toBeGreaterThan(before);
    expect(s.oil!.smoke(at)).toBeGreaterThan(0.5);
    run(s, 200);
    expect(s.oil!.banks.length).toBe(before);
  }, 30000);
});

describe('the four jobs of the oil fields', () => {
  it('are all there, on several maps', () => {
    for (const z of [zone, makeOil(4), makeOil(12)]) {
      const s = new Sim(z, gear(fresh('1').slots, fresh('1').ups), fresh('1', 'oil'));
      expect(s.jobs!.jobs.filter((j) => j.kind === 'special').map((j) => j.id)).toEqual(['well', 'platform', 'tanker', 'spy']);
    }
  }, 60000);

  it('blow out a well with the charge, and it stays out in a saved game', () => {
    const s = calm(start());
    const j = job(s, 'well');
    run(s, 0.5);
    hook(s, j);
    // Not taken off the hook at home
    run(s, 2, {}, () => put(s, s.home));
    expect(j.cargo!.state).toBe('slung');
    put(s, j.spot);
    Object.assign(j.cargo!, { x: s.me.x, y: s.me.y - 9, z: s.me.z, vx: 0, vy: 0, vz: 0 });
    run(s, STEP * 2, { drop: true });
    run(s, 4);
    expect(j.state).toBe('done');
    expect(s.oil!.smoke({ x: j.spot.x + 25, z: j.spot.z })).toBe(0);
    const again = start(JSON.parse(JSON.stringify(s.jobs!.store())));
    expect(again.oil!.blown).toBe(s.oil!.blown);
    expect(job(again, 'well').state).toBe('done');
  });
  it('bring another charge after a miss', () => {
    const s = calm(start());
    const j = job(s, 'well');
    run(s, 0.5);
    hook(s, j);
    put(s, { x: j.spot.x - 45, z: j.spot.z });
    Object.assign(j.cargo!, { x: s.me.x, y: s.me.y - 9, z: s.me.z, vx: 0, vy: 0, vz: 0 });
    run(s, STEP * 2, { drop: true });
    run(s, 8);
    expect(j.state).toBe('open');
    expect(j.cargo!.state).toBe('ground');
    expect(flat(j.cargo!, s.home)).toBeLessThan(60);
  });

  it('lift four workers off the platform in one go, before it folds', () => {
    const s = calm(start());
    const j = job(s, 'platform');
    s.jobs!.track('platform');
    const pad = j.people[0].deck!;
    expect(s.land.wet(pad.x, pad.z)).toBe(true);
    put(s, pad);
    run(s, 70);
    expect(j.people.map((a) => a.state)).toEqual(['aboard', 'aboard', 'aboard', 'aboard']);
    put(s, s.home);
    run(s, 12);
    expect(j.state).toBe('done');
    expect(s.land.things.stands(s.oil!.platform!.id)).toBe(false);
  });
  it('lose whoever is still there when it folds', () => {
    const s = calm(start());
    const j = job(s, 'platform');
    s.jobs!.track('platform');
    const pad = j.people[0].deck!;
    run(s, 200, {}, () => put(s, { x: pad.x + 60, z: pad.z }));
    expect(j.state).toBe('failed');
  }, 30000);

  it('carry the tanker home, or lose it to a few hits', () => {
    const s = calm(start());
    const j = job(s, 'tanker');
    hook(s, j);
    put(s, s.home);
    Object.assign(j.cargo!, { x: s.me.x, y: s.me.y - 9, z: s.me.z, vx: 0, vy: 0, vz: 0 });
    run(s, 2);
    expect(j.state).toBe('done');

    const t = calm(start());
    const k = job(t, 'tanker');
    hook(t, k);
    const hit = () => t.shots.push({ x: k.cargo!.x, y: k.cargo!.y + 1.5, z: k.cargo!.z, kind: 'shell', mine: false, vx: 0, vy: 0, vz: 0, life: 1, harm: 26, age: 0, from: 'tank' });
    hit();
    run(t, 0.2);
    expect(k.cargo!.state).toBe('slung');
    hit();
    run(t, 1);
    expect(k.state).toBe('failed');
  });

  it('bring the spy home in the dark', () => {
    const s = calm(start());
    const j = job(s, 'spy');
    put(s, j.spot);
    run(s, 12);
    expect(j.people[0].state).toBe('aboard');
    expect(j.on).toBe(true);
    put(s, s.home);
    run(s, 8);
    expect(j.state).toBe('done');
  });
  it('fail with the spy once a searchlight has you, and he hides from the light before', () => {
    const s = calm(start());
    const j = job(s, 'spy');
    s.lights!.caught++;
    put(s, j.spot);
    run(s, 5);
    expect(j.people[0].state).toBe('held');
    run(s, 25);
    expect(j.people[0].state).toBe('aboard');
    s.lights!.caught++;
    run(s, 0.5);
    expect(j.state).toBe('failed');
  });
});
