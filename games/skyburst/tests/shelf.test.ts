import { describe, expect, it } from 'vitest';
import { READY, STANDS, TYPES } from '../src/pieces';
import { marksOf } from '../src/portrait';
import { blank, CLASSICS, stars } from '../src/recipe';
import { Shelf, WALL } from '../src/shelf';

describe('the wall over the bench', () => {
  it('starts with some of every type, and room for more', () => {
    const s = new Shelf();
    expect(new Set(s.wall.flatMap((id) => (id ? [s.get(id)!.type] : []))).size).toBe(TYPES.length);
    expect(s.wall).toHaveLength(WALL);
    expect(s.wall).toContain(null);
  });
  it('keeps every favourite in its place, and says when it is full', () => {
    const s = new Shelf();
    const [first, second] = s.wall;
    s.star(first!);
    expect(s.wall[0]).toBe(null);
    expect(s.wall[1]).toBe(second);
    for (const p of READY) if (!s.wall.includes(p.id)) s.star(p.id);
    expect(s.wall).not.toContain(null);
    const left = READY.find((p) => !s.wall.includes(p.id))!;
    expect(s.star(left.id)).toBe(false);
  });
  it('takes one down when it is removed from the catalogue', () => {
    const s = new Shelf();
    const mine = { ...blank('mine'), outer: stars(0) };
    s.save(mine);
    s.star('mine');
    expect(s.wall).toContain('mine');
    s.remove('mine');
    expect(s.wall).not.toContain('mine');
  });
});
describe('the pictures in the catalogue', () => {
  it('can be drawn for anything, even with nothing inside', () => {
    for (const p of [...READY, blank('empty'), { ...blank('dud'), burst: 0 }, { ...STANDS[6], outer: null, core: null } as (typeof STANDS)[number]]) {
      const marks = marksOf(p);
      expect(marks.length, p.name).toBeGreaterThan(0);
      for (const m of marks) for (const q of m.path) expect(q.every(Number.isFinite), p.name).toBe(true);
    }
  });
  it('are always the same for the same firework', () => expect(marksOf(CLASSICS[4])).toEqual(marksOf(CLASSICS[4])));
});
