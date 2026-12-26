import { describe, expect, it } from 'vitest';
import { BOOK_GIFTS, allColors } from '../src/orders';
import { cleanPiece, colorsOf, describePiece, recognisePiece, type Piece } from '../src/pieces';
import { blank, clean, COLORS, describe as nameOf, recognise, stars, toShell, type Recipe } from '../src/recipe';
import { pack, unpack } from '../src/sharecode';
import { fly, pathAt, random } from '../src/sim';
import { cleanSpots, GAP, inks, line, MID, MOST_SPOTS, near, put, reflect, take, type Spot } from '../src/spots';

const shell = (spots: Spot[], more: Partial<Recipe> = {}): Recipe => ({ ...blank('x'), outer: stars(inks(spots)[0] ?? 0, { layout: 'hand', spots }), ...more });

describe('the tray', () => {
  it('puts a star down, recolors it, and takes it away', () => {
    let s = put([], 20, 40, 3, false);
    expect(s).toEqual([[20, 40, 3]]);
    s = put(s, 20, 40, 5, false);
    expect(s).toEqual([[20, 40, 5]]);
    expect(take(s, near(s, 21, 41), false)).toEqual([]);
    expect(near(s, 30, 40)).toBe(-1);
  });
  it('never changes the picture it was given, so undo works', () => {
    const s: Spot[] = [[20, 40, 3]];
    put(s, 20, 40, 5, true);
    line(s, [20, 40], [40, 20], 1, true);
    reflect(s);
    expect(s).toEqual([[20, 40, 3]]);
  });
  it('draws a line of evenly spaced stars', () => {
    const s = line(put([], 10, MID, 1, false), [10, MID], [52, MID], 1, false);
    expect(s.length).toBe(15);
    expect(s.every((a, i) => !i || a[0] - s[i - 1][0] === GAP)).toBe(true);
  });
  it('mirrors, with one star on the fold', () => {
    expect(put([], 11, 40, 2, true)).toEqual([[11, 40, 2], [51, 40, 2]]);
    expect(put([], MID + 1, 40, 2, true)).toEqual([[MID, 40, 2]]);
    expect(take(put([], 11, 40, 2, true), 0, true)).toEqual([]);
    const s = reflect([[11, 40, 2], [MID, 10, 4], [50, 20, 1]]);
    expect(s).toEqual([[11, 40, 2], [MID, 10, 4], [50, 20, 1], [51, 40, 2]]);
  });
  it('keeps every star on the tray, and stops when it is full', () => {
    const rnd = random(3);
    let s: Spot[] = [];
    for (let i = 0; i < 900; i++) {
      s = put(s, rnd() * 80 - 9, rnd() * 80 - 9, i % 10, i % 2 === 0);
      expect(s.length).toBeLessThanOrEqual(MOST_SPOTS);
    }
    expect(s.length).toBe(MOST_SPOTS);
    expect(cleanSpots(s, COLORS.length)).toEqual(s);
  });
});

describe('a picture in the sky', () => {
  it('is the right way up and the right way round from the shore', () => {
    // From the shore you look towards -z, so right is +x
    const b = fly(toShell(shell([[51, MID, 0], [MID, 51, 4]])), [0, 0, 0], [0, 1, 0], 9).bursts[0];
    const [right, up] = b.layers[0].velocities;
    expect(right[0]).toBeGreaterThan(10);
    expect(Math.abs(right[1])).toBeLessThan(1);
    expect(up[1]).toBeGreaterThan(10);
    expect(Math.abs(up[0])).toBeLessThan(1);
  });
  it('keeps its shape until the stars go out', () => {
    let s: Spot[] = [];
    for (let i = 0; i < 40; i++) s = put(s, MID + 25 * Math.cos(i / 6.4), MID + 25 * Math.sin(i / 6.4), 2, false);
    for (let seed = 0; seed < 20; seed++) {
      const { at, layers } = fly(toShell(shell(s)), [0, 0, 0], [0, 1, 0], seed).bursts[0];
      const { layer, velocities } = layers[0];
      const mid = pathAt(at, [0, 0, 0], layer.drag, 2);
      const far = velocities.map((v) => pathAt(at, v, layer.drag, 2)).map((p) => Math.hypot(p[0] - mid[0], p[1] - mid[1]));
      const wide = Math.max(...far);
      expect(Math.min(...far) / wide).toBeGreaterThan(0.9);
    }
  });
  it('gives each star its own color', () => {
    const d = toShell(shell([[10, MID, 0], [50, MID, 4], [MID, 50, 4]]));
    expect(d.layers[0].spots!.map((s) => s[2])).toEqual([0, 4, 4].map((c) => COLORS[c].hex));
    expect(d.layers[0].count).toBe(3);
  });
  it('has a name, an effect and all its colors', () => {
    const p = shell([[10, MID, 0], [50, MID, 4], [MID, 50, 4]]);
    expect(recognise(p)).toEqual(['hand']);
    expect(nameOf(p)).toBe('Colorful Picture');
    expect(nameOf(shell([[10, MID, 4]]))).toBe('Green Picture');
    expect(colorsOf(p)).toEqual([4, 0]);
    expect([...allColors(p)].sort()).toEqual([0, 4]);
  });
  it('counts as nothing while the tray is empty', () => {
    const p = shell([]);
    expect(toShell(p).layers).toEqual([]);
    expect(colorsOf(p)).toEqual([]);
    expect(recognise(p)).toEqual(recognise({ ...p, outer: null }));
    expect(() => fly(toShell(p), [0, 0, 0], [0, 1, 0], 1)).not.toThrow();
  });
  it('fits in rockets and cakes too', () => {
    const p = shell([[10, MID, 0], [50, MID, 4]]);
    const rocket = cleanPiece({ type: 'rocket', id: 'r', outer: p.outer, burst: 6 })!;
    expect(recognisePiece(rocket)).toContain('hand');
    expect(describePiece(rocket)).toBe('Colorful Picture Rocket');
    const cake = cleanPiece({ type: 'cake', id: 'c', rows: [{ kind: 'shell', color: 0, shell: p }] })!;
    expect(recognisePiece(cake)).toContain('hand');
  });
});

describe('a picture that was saved or sent', () => {
  const rnd = random(8);
  const wild = (n: number) => {
    let s: Spot[] = [];
    for (let i = 0; i < 4000 && s.length < n; i++) s = put(s, rnd() * 62, rnd() * 62, Math.floor(rnd() * 10), false);
    return s;
  };
  it('comes out of a link exactly as it went in', () => {
    for (const n of [0, 1, 7, MOST_SPOTS]) {
      const p = clean(shell(wild(n), { core: stars(3, { layout: 'hand', spots: wild(n) }) }))!;
      expect(p.outer!.spots).toHaveLength(n);
      expect(unpack(pack(p), 'x')).toEqual(p);
    }
  });
  it('still fits in a link when every layer is full', () => {
    const full = () => stars(0, { layout: 'hand', spots: wild(MOST_SPOTS) });
    const p = clean({ ...blank('x'), outer: full(), middle: full(), core: full() })!;
    expect(pack(p).length).toBeLessThan(1100);
    const cake = cleanPiece({ type: 'cake', id: 'x', rows: Array.from({ length: 5 }, () => ({ kind: 'shell', color: 0, shell: p })) }) as Piece;
    expect(unpack(pack(cake), 'x')).not.toBe(null);
  });
  it('still opens links made before there were pictures', () => {
    const p = unpack('AQAWRnJvbSBSb29rLCBXaXRoIFNwYXJrcwEMAAEMHAwBAQAGCAIXAgABAwABAAIAABcBAAEDNw', 'x');
    expect(p?.name).toBe('From Rook, With Sparks');
  });
  it('drops stars that make no sense', () => {
    const bad = [[31, 31, 2], [31, 31, 3], [0, 0, 1], [31, 99, 1], [31, 20, 10], [31.5, 20, 1], ['a', 2, 3], null, [1, 2], [31, 20, 0]];
    expect(cleanSpots(bad, 10)).toEqual([[31, 31, 2], [31, 20, 0]]);
    expect(cleanSpots('nope', 10)).toEqual([]);
  });
  it('never takes the last wrapper back, now that there are more effects', () => expect(BOOK_GIFTS.map((g) => g.at)).toEqual([7, 14, 21]));
});
