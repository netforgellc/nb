import { beforeAll, describe, expect, it } from 'vitest';
import { fresh, gear, type Save } from '../src/campaign';
import { makeOil } from '../src/oil';
import { IDLE, Sim, STEP, type Happening } from '../src/sim';
import { flat, type Spot } from '../src/util';
import type { Zone } from '../src/zone';

let zone: Zone;
beforeAll(() => {
  zone = makeOil(1);
}, 60000);
const start = (save: Save = fresh('1', 'oil')) => new Sim(zone, gear(save.slots, save.ups), save);
const run = (s: Sim, sec: number, each?: () => void): Happening[] => {
  const l: Happening[] = [];
  for (let i = 0; i < sec / STEP; i++) {
    each?.();
    s.step(IDLE);
    l.push(...s.events.splice(0));
  }
  return l;
};
const put = (s: Sim, p: Spot) => Object.assign(s.me, { x: p.x, z: p.z, y: s.land.top(p.x, p.z) + 14, vx: 0, vy: 0, vz: 0, state: 'flying', hp: 100 });
/** Nobody but him. */
const alone = (s: Sim) => {
  for (const f of s.foes) if (f.kind !== 'viper') s.quiet(f);
  return s;
};
/** Four main jobs done: the duel opens. */
const duel = () => {
  const s = alone(start());
  run(s, 0.1);
  let n = 0;
  for (const j of s.jobs!.jobs) if (j.main && n++ < 4) j.state = 'done';
  (s.jobs as unknown as { open: () => void }).open();
  return s;
};
const said = (l: Happening[]) => l.filter((e) => e.k === 'say' && e.who === 'Viper').length;

describe('Viper on a visit', () => {
  it('comes, talks, and breaks off for a reward when he is hurt, but cannot be killed', () => {
    const s = alone(start());
    // Out of reach of the missiles at home
    const at = { x: s.ace!.x, z: s.ace!.z };
    run(s, 0.1);
    put(s, at);
    s.ace!.visit();
    const f = s.ace!.parts[0];
    expect(f.alive).toBe(true);
    expect(said(run(s, 14, () => put(s, at)))).toBe(1);
    expect(flat(f, at)).toBeLessThan(110);
    const cash = s.jobs!.cash;
    s.strike(f, 1e6);
    expect(f.alive).toBe(true);
    expect(s.ace!.leaving).toBe(true);
    expect(s.jobs!.cash).toBeGreaterThan(cash);
    const again = s.jobs!.cash;
    s.strike(f, 1e6);
    expect(s.jobs!.cash).toBe(again);
    run(s, 25, () => put(s, at));
    expect(f.away).toBe(true);
    expect(s.jobs!.get('final')).toBeUndefined();
  });
  it('gets bored and goes', () => {
    const s = alone(start());
    run(s, 0.1);
    const at = { x: s.ace!.x, z: s.ace!.z };
    put(s, at);
    s.ace!.visit();
    run(s, 125, () => put(s, at));
    expect(s.ace!.out).toBe(false);
  }, 30000);
  it('is seen off by the missiles at your base, without a reward', () => {
    const s = alone(start());
    run(s, 0.1);
    put(s, s.home);
    s.ace!.visit();
    const cash = s.jobs!.cash;
    run(s, 20, () => put(s, s.home));
    expect(s.ace!.leaving || !s.ace!.out).toBe(true);
    expect(s.jobs!.cash).toBe(cash);
  });
});

describe('the duel at the refinery', () => {
  it('opens after four main jobs', () => {
    const s = duel();
    expect(s.last).toBe(s.ace);
    expect(s.jobs!.get('final')!.name).toContain('Viper');
    expect(s.ace!.targets.length).toBe(1);
    expect(s.foes.some((f) => f.rounds && f.alive)).toBe(false);
  });
  it('has him hover by tanks, and a tank that you blow up there hurts him a lot', () => {
    const s = duel();
    const f = s.ace!.parts[0];
    const at = { x: s.ace!.x, z: s.ace!.z + 40 };
    for (let i = 0; i < 60 && !s.ace!.bait; i++) run(s, 1, () => put(s, at));
    const t = s.ace!.bait!;
    expect(t).not.toBeNull();
    const { hp } = f;
    s.wreck(t, 1e6, true);
    expect(hp - f.hp).toBeGreaterThan(150);
    // One that goes up by itself doesn't count
    const o = s.land.things.things.find((q) => q.name === 'oil_tank' && s.land.things.stands(q.id))!;
    [f.x, f.z] = [o.x, o.z];
    const now = f.hp;
    s.wreck(o, 1e6, false);
    expect(f.hp).toBe(now);
  });
  it('burns the refinery down in stages, and is won at home, at dawn', () => {
    const s = duel();
    const f = s.ace!.parts[0];
    const at = { x: s.ace!.x, z: s.ace!.z + 60 };
    const left = () => s.land.things.things.filter((t) => /^(ref_|oil_tank)/.test(t.name) && s.land.things.stands(t.id)).length;
    const l = [left()];
    for (let i = 0; i < 3; i++) {
      s.strike(f, f.full! * 0.26);
      run(s, 6, () => put(s, at));
      l.push(left());
      expect(l[i + 1]).toBeLessThan(l[i]);
    }
    expect(l[3]).toBeGreaterThan(0);
    s.strike(f, 1e6);
    expect(f.alive).toBe(false);
    run(s, 15, () => put(s, at));
    expect(f.down).toBe(true);
    expect(s.jobs!.get('final')!.state).toBe('done');
    expect(left()).toBe(0);
    expect(s.over).toBe('');
    run(s, 40, () => put(s, at));
    expect(s.ace!.dawn).toBe(1);
    Object.assign(s.me, { state: 'parked', x: s.home.x, z: s.home.z });
    run(s, 0.5);
    expect(s.over).toBe('won');
  });
  it('is as hurt as before in a saved game', () => {
    const s = duel();
    const f = s.ace!.parts[0];
    s.strike(f, f.full! * 0.4);
    const t = start(JSON.parse(JSON.stringify(s.jobs!.store())));
    expect(t.ace!.stage).toBe(1);
    expect(t.ace!.s).toBeCloseTo(s.ace!.s, 1);
  });
  it('loses you in smoke', () => {
    const s = duel();
    const f = s.ace!.parts[0];
    const at = { x: s.ace!.x + 25, z: s.ace!.z + 70 };
    s.oil!.burn({ x: at.x - 25, y: 0, z: at.z }, 1, 999);
    run(s, 12, () => put(s, at));
    expect(s.oil!.hides).toBe(true);
    expect(f.mode === 'fight' && flat(f, at) > 26).toBe(false);
  });
});

describe('boats at the platforms', () => {
  it('circle them in deep water, two at the one that burns', () => {
    const s = start();
    s.peace = true;
    const { platform } = s.oil!;
    const fleet = s.sea!.fleet.filter((f) => f.lap);
    expect(fleet.filter((f) => flat(f, platform!) < 70).length).toBe(2);
    const from = fleet.map((f) => ({ x: f.x, z: f.z }));
    let moved = 0;
    run(s, 60, () => {
      for (const f of fleet) {
        if (s.land.height(f.x, f.z) > -0.5) throw new Error('aground');
        moved = Math.max(moved, flat(f, from[fleet.indexOf(f)]));
      }
    });
    expect(moved).toBeGreaterThan(40);
    for (const f of fleet) expect(flat(f, f.lap!)).toBeLessThan(90);
  });
  it('come for you, and stay sunk in a saved game', () => {
    const s = start();
    const { platform } = s.oil!;
    const fleet = s.sea!.fleet.filter((f) => f.lap);
    run(s, 8, () => put(s, { x: platform!.x + 30, z: platform!.z + 30 }));
    expect(fleet[0].mode).toBe('fight');
    s.strike(fleet[0], 1e6);
    const t = start(JSON.parse(JSON.stringify(s.jobs!.store())));
    expect(t.sea!.fleet[0].alive).toBe(false);
    expect(t.sea!.fleet[1].alive).toBe(true);
  });
});
