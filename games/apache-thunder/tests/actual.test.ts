import { beforeAll, describe, expect, it } from 'vitest';
import { ACTUAL, briefing, ORDERS, WORDS, type Order } from '../src/actual';
import { fresh, gear, ZONES, type ZoneId } from '../src/campaign';
import { makeCanyon } from '../src/canyon';
import { makeCoast } from '../src/coast';
import { makeDelta } from '../src/delta';
import { makeOil } from '../src/oil';
import { Radio } from '../src/radio';
import { IDLE, Sim } from '../src/sim';
import type { Zone } from '../src/zone';

const zones = {} as Record<ZoneId, Zone>;
beforeAll(() => {
  Object.assign(zones, { coast: makeCoast(2), canyon: makeCanyon(2), delta: makeDelta(2), oil: makeOil(2) });
}, 120000);
const start = (z: ZoneId) => new Sim(zones[z], gear(fresh('2').slots, fresh('2').ups), fresh('2', z));
const orders = (s: Sim) => s.events.splice(0).flatMap((e) => (e.k === 'orders' ? [e.lines] : []));

describe('the base commander', () => {
  it('has words for every job of every zone, short enough to read, with nothing left blank', () => {
    for (const z of Object.keys(ZONES) as ZoneId[]) {
      const s = start(z);
      for (const j of s.jobs!.jobs) {
        const l = s.jobs!.brief(j);
        expect(l.length, j.name).toBe(2);
        expect(l[0]).toMatch(/^(This is )?November Romeo actual\. [A-Z]/);
        expect(l[1]).toMatch(/Actual out\.$/);
        expect(l.join()).not.toMatch(/[{}]|undefined|none/);
        if (j.kind === 'protect') expect(l.join()).toContain(j.name.slice(7));
      }
    }
    for (const what of Object.keys(ORDERS) as Order[]) for (const z of Object.keys(ZONES) as ZoneId[]) for (const w of briefing(what, z, 5, 'Al Something')) expect(w.length, w).toBeLessThan(150);
    const all = [...Object.values(ORDERS).flat(2), ...Object.values(WORDS).flat()];
    expect(new Set(all).size).toBe(all.length);
  });
  it('briefs a job when you take it, and says so when it is done', () => {
    const s = start('coast');
    const m = s.jobs!;
    expect(m.current).toBeUndefined();
    const j = m.jobs.find((q) => q.kind === 'destroy')!;
    m.accept(j.id);
    m.accept(j.id);
    expect(orders(s)).toEqual([m.brief(j)]);
    for (const f of j.part!.foes) s.strike(f, 1e6);
    for (let i = 0; i < 60; i++) s.step(IDLE);
    expect(j.state).toBe('done');
    // And nothing is picked for you
    expect(m.current).toBeUndefined();
    expect(orders(s)).toEqual([[WORDS.done[0]]]);
  });
  it('gets impatient when you fly about without a job', () => {
    const s = start('coast');
    s.peace = true;
    const said: string[] = [];
    for (let i = 0; i < 60 * 120; i++) {
      Object.assign(s.me, { state: 'flying', x: s.home.x + 20, z: s.home.z, y: 40, vx: 0, vz: 0, fuel: 300 });
      s.step(IDLE);
      said.push(...orders(s).flat());
    }
    expect(said).toEqual(WORDS.nudge.slice(0, 2));
  }, 30000);
});

describe('the radio', () => {
  const run = (r: Radio, sec: number) => {
    const l: string[] = [];
    for (let t = 0; t < sec; t += 0.1) if (r.step(0.1)) l.push(r.now!.words);
    return l;
  };
  it('lets a warning cut into the orders and then carries on with them', () => {
    const r = new Radio();
    r.command(['One.', 'Two.']);
    expect(run(r, 0.5)).toEqual(['One.']);
    expect(r.now!.who).toBe(ACTUAL);
    r.say('Missile!', 2, true);
    expect(run(r, 12)).toEqual(['Missile!', 'One.', 'Two.']);
    expect(r.now).toBeNull();
  });
  it('keeps what is only said once until the orders are over', () => {
    const r = new Radio();
    r.command(['One.', 'Two.']);
    run(r, 0.5);
    r.say('I am new here', 3, false, '', true);
    r.say('Missile!', 2, true);
    const l = run(r, 25);
    expect(l[0]).toBe('Missile!');
    expect(l.slice().sort()).toEqual(['I am new here', 'Missile!', 'One.', 'Two.']);
  });
  it('leaves every line up long enough to read', () => {
    const words = 'x'.repeat(100);
    for (const speak of [(r: Radio) => r.say(words, 3, false), (r: Radio) => r.command([words])]) {
      const r = new Radio();
      speak(r);
      r.step(0.1);
      expect(r.left).toBeGreaterThan(7);
    }
  });
  it('drops old remarks but never orders, and new orders replace old ones', () => {
    const r = new Radio();
    r.say('Long story', 6, false);
    run(r, 0.2);
    r.say('Too late', 2, false);
    r.command(['Old order']);
    r.command(['New order']);
    expect(run(r, 12)).toEqual(['New order']);
  });
});
