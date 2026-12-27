import { describe as group, expect, it } from 'vitest';
import { forecast } from '../src/launchpad';
import { blank, CLASSICS, clean, describe, recognise, stars, toShell, weigh, type Recipe } from '../src/recipe';

const make = (more: Partial<Recipe>): Recipe => ({ ...blank('t'), ...more });

group('classics', () => {
  // The look the maintainer approved: [outer count, speed, drag, burn, trail, star size, lift]
  const approved: Record<string, number[]> = {
    'c-peony': [260, 54, 1.55, 2.3, 0, 0.95, 60],
    'c-willow': [150, 36, 1.1, 4.6, 2, 0.55, 62],
    'c-chrys': [200, 52, 1.4, 2.3, 0.75, 0.8, 60],
    'c-ring': [72, 58, 1.5, 2.7, 0.4, 1, 60],
    'c-three': [130, 42, 1.4, 1.7, 0.7, 0.7, 63],
  };
  for (const c of CLASSICS)
    it(`${c.name} still looks the way it was approved`, () => {
      const s = toShell(c);
      const l = s.layers[0];
      [l.count, l.speed, l.drag, l.burn, l.trail, l.size, s.lift].forEach((v, i) => {
        const want = approved[c.id][i];
        expect(Math.abs(v - want)).toBeLessThanOrEqual(want * 0.15);
      });
      expect(forecast(s).when).toBe('top');
    });
  it('survive being saved and loaded', () => {
    for (const c of CLASSICS) expect(clean(JSON.parse(JSON.stringify(c)))).toEqual(c);
  });
});

group('building', () => {
  it('needs more lift for a big, full shell', () => {
    const full = { outer: stars(0), middle: stars(1), core: stars(2) };
    expect(weigh(make({ size: 2, ...full }))).toBeGreaterThan(2 * weigh(make({ size: 1 })));
    expect(toShell(make({ size: 2, ...full })).lift).toBeLessThan(toShell(make({ ...full })).lift);
  });
  it('predicts a dunking when the lift is timid', () => {
    expect(forecast(toShell(make({ size: 2, lift: 2, fuse: 5, outer: stars(0) }))).when).toBe('lake');
  });
  it('predicts an early and a late burst', () => {
    expect(forecast(toShell(make({ fuse: 1.2 }))).when).toBe('rising');
    expect(forecast(toShell(make({ fuse: 5 }))).when).toBe('falling');
  });
  it('copes with an empty shell', () => {
    expect(toShell(make({})).layers).toEqual([]);
    expect(recognise(make({}))).toEqual(['salute']);
  });
});

group('naming', () => {
  const first = (more: Partial<Recipe>) => recognise(make(more))[0];
  it('notices effects from the parts alone', () => {
    expect(first({ outer: stars(0) })).toBe('peony');
    expect(first({ outer: stars(0, { trail: 1 }) })).toBe('chrysanthemum');
    expect(first({ burst: 3, outer: stars(7, { trail: 3, burn: 4.5 }) })).toBe('willow');
    expect(first({ burst: 9, outer: stars(7, { trail: 3, burn: 4.5 }) })).toBe('chrysanthemum');
    expect(first({ tail: 'thick', outer: stars(2, { trail: 3, size: 2 }) })).toBe('palm');
    expect(first({ outer: stars(8, { layout: 'heart' }) })).toBe('heart');
    expect(first({ core: stars(8, { kind: 'shells', count: 1 }) })).toBe('multi');
  });
  it('makes names people can read', () => {
    expect(describe(make({ burst: 3, outer: stars(7, { trail: 3, burn: 4.5, effect: 'strobe' }) }))).toBe('Purple Strobe Willow');
    expect(describe(make({ burst: 1 }))).toBe('Expensive Pop');
  });
});

group('clean', () => {
  it('rejects things that are not recipes', () => {
    for (const bad of [null, 5, 'x', undefined]) expect(clean(bad)).toBeNull();
  });
  it('forces every value into range', () => {
    const r = clean({ id: 7, name: 'n'.repeat(500), size: 99, lift: -4, fuse: NaN, burst: Infinity, tail: '<b>', outer: { color: 1e9, count: 1e9, burn: 1e9, kind: 'shells', layout: 'x' } })!;
    expect(r).toMatchObject({ size: 2, lift: 1, fuse: 2.8, burst: 6, tail: 'gold' });
    expect(r.name.length).toBeLessThanOrEqual(32);
    expect(r.outer).toMatchObject({ color: 9, count: 6, burn: 5, layout: 'sphere' });
  });
});
