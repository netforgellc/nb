import { describe, expect, it } from 'vitest';
import { outlook } from '../src/launchpad';
import { BOOK_GIFTS, HIGH, NOTES, Orders, UP, type Show } from '../src/orders';
import { blankCake, READY, recognisePiece, row, stage, STANDS, toShots, type Fountain, type Piece } from '../src/pieces';
import { blank, CLASSICS, KNOWN, PLAIN, stars, WRAPS, type Recipe } from '../src/recipe';

const show = (piece: Piece, more: Partial<Show> = {}): Show => {
  const end = outlook(piece).points;
  return { piece, known: recognisePiece(piece), volley: 1, height: piece.type === 'shell' || piece.type === 'rocket' ? end[end.length - 1][1] : 0, ...more };
};
const shell = (more: Partial<Recipe>): Recipe => ({ ...blank('t'), outer: stars(0), ...more });
/** One thing a player could build for each note. */
const ANSWERS: Record<string, Show> = {
  priya: show(shell({ outer: stars(0, { to: 5 }) })),
  walt: show(shell({ outer: stars(0, { layout: 'heart' }) })),
  gus: show(shell({ size: 2, burst: 10, lift: 10 })),
  baby: show({ ...(STANDS[0] as Fountain), bottom: stage(2) }),
  mabel: show(shell({ burst: 3.5, outer: stars(7, { trail: 3, burn: 4.6 }) })),
  harold: show(shell({ outer: stars(2, { kind: 'shells', count: 5 }) })),
  mayor: show(shell({ outer: stars(9), core: stars(2) })),
  ducks: { woke: true },
  rosa: show({ ...blankCake('t'), rows: [row(8), row(8), null, null, null] }),
  flo: show(shell({ size: 0, lift: 10, fuse: 3.6, outer: stars(4) })),
  nadia: show(shell({ outer: stars(9, { layout: 'ring' }), core: stars(2) })),
  twins: show(CLASSICS[0], { volley: 8 }),
};
const note = (id: string) => NOTES.find((n) => n.id === id)!;

describe('the notes', () => {
  it.each(NOTES.map((n) => n.id))('%s can be done', (id) => expect(note(id).met(ANSWERS[id])).toBe(true));
  it('are not all done by firing what is on the shelf', () => {
    const free = NOTES.filter((n) => READY.some((p) => n.met(show(p)))).map((n) => n.id);
    expect(free).toEqual(['priya', 'baby']); // two gentle ones to start with
  });
  it('mind the small print', () => {
    expect(note('baby').met({ ...ANSWERS.baby, volley: 2 })).toBe(false);
    expect(note('baby').met(show(STANDS[0]))).toBe(false); // crackles
    expect(note('mayor').met(show(shell({ outer: stars(9, { to: 1 }) })))).toBe(false);
    expect(note('rosa').met(show({ ...blankCake('t'), rows: [row(8), row(0), null, null, null] }))).toBe(false);
    expect(note('harold').met(show(shell({ burst: 0, outer: stars(2, { kind: 'shells', count: 6 }) })))).toBe(false);
    expect(note('flo').met({ ...ANSWERS.flo, height: HIGH - 1 })).toBe(false);
    expect(note('walt').met({})).toBe(false);
    expect(toShots(ANSWERS.rosa.piece as never)).toHaveLength(10);
  });
  it('each give a different patterned wrapper', () => {
    const gifts = [...NOTES.map((n) => n.wrap), ...BOOK_GIFTS.map((g) => g.wrap)].sort((a, b) => a - b);
    expect(gifts).toEqual(Array.from({ length: WRAPS.length - PLAIN }, (_, i) => PLAIN + i));
  });
});
describe('the corkboard', () => {
  it('starts with four, and puts up another when you take one', () => {
    const o = new Orders(null);
    expect(o.up).toEqual(NOTES.slice(0, UP).map((n) => n.id));
    expect(o.check(ANSWERS.walt).map((n) => n.id)).toEqual(['walt']);
    expect(o.check(ANSWERS.walt)).toEqual([]);
    expect(o.wraps(0)).toHaveLength(PLAIN);
    o.collect('walt');
    expect(o.up).toEqual(['priya', NOTES[UP].id, 'gus', 'baby']);
    expect(o.wraps(0)).toContain(note('walt').wrap);
  });
  it('ignores notes that are not up yet, and ones you have not done', () => {
    const o = new Orders(null);
    expect(o.check(ANSWERS.twins)).toEqual([]);
    o.collect('priya');
    expect(o.up).toContain('priya');
  });
  it('runs out politely', () => {
    const o = new Orders(null);
    for (let i = 0; i < 50 && o.up.some(Boolean); i++)
      for (const id of [...o.up]) {
        if (!id) continue;
        o.check(ANSWERS[id]);
        o.collect(id);
      }
    expect(o.up).toEqual([null, null, null, null]);
    expect(o.wraps(Object.keys(KNOWN).length)).toHaveLength(WRAPS.length);
  });
  it('survives nonsense in storage', () => {
    for (const raw of [3, 'x', [], { up: 'walt', done: 7 }, { up: ['walt', 'walt', 'nobody'], done: ['twins', 'walt'], kept: ['gus', null] }]) {
      const o = new Orders(raw);
      expect(new Set(o.up).size).toBe(UP);
      expect(o.up).not.toContain(null);
    }
    expect([...new Orders({ up: ['walt'], done: ['twins', 'walt'] }).done]).toEqual(['walt']);
  });
});
