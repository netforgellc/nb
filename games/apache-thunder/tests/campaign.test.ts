import { beforeEach, describe, expect, it } from 'vitest';
import { again, renewed, buy, fresh, hangar, LIVES, main, MAIN, none, open, readAll, write, type Save } from '../src/campaign';

const KEY = 'apache-thunder.campaigns';
let kept: Map<string, string>;
let store: { getItem: (k: string) => string | null; setItem: (k: string, v: string) => void };
beforeEach(() => {
  kept = new Map();
  store = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v) };
});
/** As the first release saved it. */
const old = (seed: string, more: Partial<Save>) => {
  const { zone: _, ...s } = { ...fresh(seed), ...more };
  return s;
};

describe('one hangar for everything', () => {
  it('takes money and upgrades to every zone and map', () => {
    const s = open(store, 'coast', '7');
    s.cash = 2500;
    expect(buy(s, 'gun')).toBe(true);
    write(store, s);
    for (const t of [open(store, 'canyon', '7'), open(store, 'coast', '8')]) {
      expect(t.cash).toBe(2000);
      expect(t.ups.gun).toBe(1);
      expect(t.jobs).toEqual([]);
    }
  });
  it('keeps the same map number apart in different zones', () => {
    write(store, { ...open(store, 'coast', '7'), kills: 5 });
    write(store, { ...open(store, 'canyon', '7'), kills: 9 });
    expect(open(store, 'coast', '7').kills).toBe(5);
    expect(open(store, 'canyon', '7').kills).toBe(9);
  });
  it('takes back half of what was earned in the zone you lost, and nothing else', () => {
    write(store, { ...open(store, 'coast', '1'), cash: 1000 });
    write(store, { ...open(store, 'canyon', '1'), cash: 1700 });
    const lost = again(open(store, 'coast', '1'));
    expect(lost.cash).toBe(1200);
    write(store, lost);
    expect(again(open(store, 'canyon', '1')).cash).toBe(850);
    expect(again(open(store, 'canyon', '1')).zone).toBe('canyon');
  });
  it('never takes upgrades, or money already spent', () => {
    const s = { ...open(store, 'coast', '1'), cash: 1200 };
    buy(s, 'armor');
    write(store, s);
    const lost = again(open(store, 'coast', '1'));
    expect(lost.ups.armor).toBe(1);
    expect(s.cash).toBe(700);
    expect(lost.cash).toBe(350);
  });
});

describe('saved games from the first release', () => {
  const two = () => [old('3', { cash: 800, cash0: 300, ups: { ...none(), gun: 2 }, kills: 4 }), old('5', { cash: 200, ups: { ...none(), gun: 1, armor: 3 } })];
  it('start over on the new coast, and so do upgrades and money with the six levels', () => {
    kept.set(KEY, JSON.stringify(two()));
    const s = open(store, 'coast', '3');
    expect(s.kills).toBe(0);
    expect([s.cash, s.cash0]).toEqual([0, 0]);
    expect(s.ups).toEqual(none());
    expect(renewed(store)).toBe(true);
    write(store, { ...s, cash: 900 });
    expect(renewed(store)).toBe(false);
    expect(open(store, 'coast', '5').cash).toBe(900);
  });
  it('are told nothing when there was nothing to lose', () => {
    expect(renewed(store)).toBe(false);
    kept.set(KEY, JSON.stringify([old('3', { kills: 1 })]));
    expect(renewed(store)).toBe(false);
  });
  it('start over from a hangar with three levels too', () => {
    kept.set('apache-thunder.hangar', JSON.stringify({ cash: 5000, ups: { ...none(), armor: 3 }, slots: ['air', 'air', 'fuel', 'cabin'] }));
    expect(hangar(store)).toEqual({ v: 2, cash: 0, ups: none(), slots: ['air', 'air', 'fuel', 'cabin'] });
    expect(renewed(store)).toBe(true);
  });
  it('are only added up once', () => {
    kept.set(KEY, JSON.stringify(two()));
    write(store, { ...open(store, 'coast', '3'), cash: 1000 });
    for (let i = 0; i < 3; i++) for (const seed of ['3', '5']) write(store, open(store, 'coast', seed));
    expect(hangar(store).cash).toBe(1000);
    // Even if the hangar itself is lost
    kept.set('apache-thunder.hangar', '{broken');
    expect(hangar(store).cash).toBe(1000);
  });
});

describe('a zone whose land has changed', () => {
  /** As it was stored before maps knew which land they were played on. */
  const before = (s: Save) => {
    write(store, s);
    kept.set(KEY, JSON.stringify((JSON.parse(kept.get(KEY)!) as Save[]).map(({ land: _, ...q }) => q)));
  };
  it('starts its maps over and keeps all money and upgrades', () => {
    before({ ...open(store, 'coast', '7'), cash: 1500, cash0: 200, kills: 9, dead: [1, 2], jobs: [{ id: 'radar', state: 'done' } as never], lives: 1, felled: 'x', ups: { ...none(), gun: 2 } });
    const s = open(store, 'coast', '7');
    expect([s.kills, s.dead, s.jobs, s.lives, s.felled]).toEqual([0, [], [], LIVES, undefined]);
    expect([s.cash, s.cash0, s.ups.gun]).toEqual([1500, 1500, 2]);
    expect(readAll(store)).toHaveLength(1);
  });
  it('does that once', () => {
    before({ ...open(store, 'coast', '7'), cash: 1500, kills: 9 });
    write(store, { ...open(store, 'coast', '7'), kills: 3, cash: 1800 });
    const s = open(store, 'coast', '7');
    expect([s.kills, s.cash, s.cash0]).toEqual([3, 1800, 1500]);
  });
  it('leaves the other zones alone', () => {
    before({ ...open(store, 'canyon', '7'), kills: 9 });
    write(store, open(store, 'coast', '1'));
    expect(open(store, 'canyon', '7').kills).toBe(9);
  });
});

it('survives nonsense in storage', () => {
  for (const bad of ['', '{', 'null', '[null, 3, {}]', '{"a":1}']) {
    kept.set(KEY, bad);
    kept.set('apache-thunder.hangar', bad);
    expect(readAll(store)).toEqual([]);
    expect(open(store, 'canyon', '1').cash).toBe(0);
  }
});

describe('main and random maps', () => {
  it('never loses a main map to random ones, and keeps the twelve random ones played last', () => {
    write(store, { ...open(store, 'canyon', MAIN.canyon), kills: 9 });
    for (let i = 0; i < 20; i++) write(store, open(store, 'coast', `random ${i}`));
    const all = readAll(store);
    expect(all.find(main)).toMatchObject({ zone: 'canyon', kills: 9 });
    expect(all.filter((s) => !main(s)).map((s) => s.seed)).toEqual(Array.from({ length: 12 }, (_, i) => `random ${19 - i}`));
  });
  it('tells the same number in another zone apart', () => {
    expect(main({ zone: 'coast', seed: MAIN.coast })).toBe(true);
    expect(main({ zone: 'coast', seed: `${MAIN.coast}0` })).toBe(false);
  });
});
