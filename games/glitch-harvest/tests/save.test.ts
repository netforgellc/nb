import { describe, expect, it } from 'vitest';
import { fromHash, toHash } from '../src/challenge';
import { counts, fresh, parse, record } from '../src/save';
import { ITEMS, SLOTS, done, isOpen, next, soFar } from '../src/unlocks';
import { RULES_NO, Sim } from '../src/sim';
import { HALF_W } from '../src/board';

describe('saving', () => {
  it('survives anything that is not a save', () => {
    for (const text of [null, '', 'x', '[]', '3', 'null', '{"best":-4,"runs":"9","fruit":null,"wear":7,"seen":"all"}']) {
      const s = parse(text);
      expect(s.best + s.runs + s.fruit).toBe(0);
      expect(s.wear.robot).toBe('own');
      expect(s.seen).toEqual([]);
    }
  });
  it('comes back as it was, but never wears what is not earned', () => {
    const s = parse(null);
    record(s, { ...counts(), runs: 1, fruit: 60, best: 900 });
    s.wear.paint = 'lime';
    expect(parse(JSON.stringify(s))).toEqual(s);
    s.wear.paint = 'chrome';
    expect(parse(JSON.stringify(s)).wear.paint).toBe('yellow');
  });
  it('adds up totals, keeps the best of the rest and says what is new', () => {
    const s = parse(null);
    const first = record(s, { ...counts(), runs: 1, fruit: 30, line: 9, time: 100.7, best: 500 });
    expect(first).toEqual({ records: [], opened: [] });
    const second = record(s, { ...counts(), runs: 1, fruit: 30, line: 7, time: 120, best: 800 });
    expect(second.records).toEqual(['best', 'time']);
    expect(second.opened.map((i) => i.id)).toEqual(['lime']);
    expect([s.runs, s.fruit, s.line, s.time, s.best]).toEqual([2, 60, 9, 120, 800]);
    expect(fresh(s).map((i) => i.id)).toEqual(['lime']);
    s.seen.push('paint-lime');
    expect(fresh(s)).toEqual([]);
  });
});

describe('the workbench', () => {
  it('has something for every slot from the start, and a way to earn the rest', () => {
    for (const slot of SLOTS) expect(ITEMS.filter((i) => i.slot === slot && !i.need)).toHaveLength(1);
    const all = counts();
    for (const k of Object.keys(all) as (keyof typeof all)[]) all[k] = 1e6;
    expect(ITEMS.every((i) => isOpen(i, all))).toBe(true);
    expect(next(all)).toBeUndefined();
  });
  it('names the one that is closest', () => {
    const c = { ...counts(), fruit: 20, runs: 9 };
    expect(next(c)?.id).toBe('mower');
    expect(done(next(c)!, c)).toBeCloseTo(0.9);
    expect(soFar(next(c)!, c)).toBe('9 of 10');
    expect(soFar(ITEMS.find((i) => i.id === 'toaster')!, { ...c, time: 260 })).toBe('4:20 of 5:00');
  });
  it('counts drives over a joined edge once each', () => {
    const sim = new Sim(4);
    sim.bugs = [];
    sim.board.parts = [];
    sim.glitches.board = [{ rule: 'wrap', warn: 0, left: 30 }];
    sim.robot.x = HALF_W - 1;
    for (let i = 0; i < 60; i++) {
      sim.robot.safe = 1;
      sim.step({ x: 1, y: 0, throw: false });
    }
    expect(sim.laps).toBe(1);
  });
});

describe('challenge links', () => {
  it('come back as they went out', () => {
    for (const c of [{ seed: 3, score: 0 }, { seed: 999999999, score: 60064 }]) expect(fromHash(toHash(c))).toEqual(c);
  });
  it('are rejected when they make no sense', () => {
    for (const h of ['', '#', '#c=1', '#c=1.a', `#c=${RULES_NO}.0.5`, `#c=${RULES_NO}.zzzzzzz.5`, `#c=${RULES_NO}.a.zzzzzz`, `#c=${RULES_NO}.a.5<b>`, '#x=1.a.5']) expect(fromHash(h)).toBeNull();
    expect(fromHash(`#c=${RULES_NO + 1}.a.5`)).toBe('old');
  });
});
