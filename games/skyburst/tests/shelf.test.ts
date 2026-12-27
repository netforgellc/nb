import { afterEach, describe, expect, it, vi } from 'vitest';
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
  it('takes one down when it is removed from the catalog', () => {
    const s = new Shelf();
    const mine = { ...blank('mine'), outer: stars(0) };
    s.save(mine);
    s.star('mine');
    expect(s.wall).toContain('mine');
    s.remove('mine');
    expect(s.wall).not.toContain('mine');
  });
});
describe('how many you can keep', () => {
  afterEach(() => vi.unstubAllGlobals());
  const storage = (room = Infinity) => {
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem(k: string, v: string) {
        if (v.length > room) throw new Error('full');
        kept.set(k, v);
      },
    });
  };
  it('has no limit, and they are all there next time', () => {
    storage();
    const s = new Shelf();
    for (let i = 0; i < 300; i++) expect(s.save({ ...blank(`m${i}`), outer: stars(i % 10) })).toBe(true);
    const again = new Shelf();
    expect(again.mine).toHaveLength(300);
    expect(again.mine[299].id).toBe('m299');
  });
  it('says so when the browser is full, and still keeps it until the page closes', () => {
    storage(5000);
    const s = new Shelf();
    const saved = Array.from({ length: 40 }, (_, i) => s.save(blank(`m${i}`)));
    expect(saved[0]).toBe(true);
    expect(saved[39]).toBe(false);
    expect(s.get('m39')).toBeDefined();
  });
});
describe('the pictures in the catalog', () => {
  it('can be drawn for anything, even with nothing inside', () => {
    for (const p of [...READY, blank('empty'), { ...blank('dud'), burst: 0 }, { ...STANDS[6], outer: null, core: null } as (typeof STANDS)[number]]) {
      const marks = marksOf(p);
      expect(marks.length, p.name).toBeGreaterThan(0);
      for (const m of marks) for (const q of m.path) expect(q.every(Number.isFinite), p.name).toBe(true);
    }
  });
  it('are always the same for the same firework', () => expect(marksOf(CLASSICS[4])).toEqual(marksOf(CLASSICS[4])));
});
