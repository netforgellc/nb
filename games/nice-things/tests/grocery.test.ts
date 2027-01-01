import { describe, expect, it } from 'vitest';
import { CART_R, Market, MESS, SIGNS, SODA } from '../src/grocery';
import { GROCERY } from '../src/room';
import { IDLE, STEP, type Input } from '../src/sim';
import { CLUMSY, play, SHARP } from './bot';

const run = (s: Market, t: number, input: Input = IDLE) => { for (let k = 0; k < t / STEP; k++) s.step(input); };
/** An empty store, with only what a test puts there. */
const empty = () => { const s = new Market(1); s.pieces.length = 0; s.shelves.forEach((q) => (q.down = true)); s.tables.forEach((t) => (t.down = true)); s.shoppers.length = 0; return s; };
const board = (s: Market) => { const c = s.carts[0]!; Object.assign(s.bull, { x: c.x - 1.6, z: c.z, a: 0 }); run(s, 0.5, { ...IDLE, charge: true, aim: { x: 1, z: 0 } }); for (let k = 0; k < 120 && !s.trip; k++) s.step(IDLE); return c; };

describe('the grocery store', () => {
  it('starts with him, the carts and the shoppers clear of everything solid', () => {
    const s = new Market(1), solid = (x: number, z: number, r: number) => GROCERY.counters.some((c) => Math.abs(x - c.x) < c.hw + r && Math.abs(z - c.z) < c.hd + r) || GROCERY.tables.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + r);
    for (const c of s.carts) expect(solid(c.x, c.z, CART_R), `cart at ${c.x} ${c.z}`).toBe(false);
    for (const p of s.shoppers) expect(solid(p.x, p.z, 0.2)).toBe(false);
    expect(solid(s.bull.x, s.bull.z, 0.5)).toBe(false);
  });
  it('lets him ride a cart, and steer it', () => {
    const s = empty(), c = board(s);
    expect(s.trip?.cart).toBe(c);
    const z = s.bull.z;
    run(s, 0.4, { ...IDLE, z: 1 });
    expect(s.bull.z).toBeGreaterThan(z + 0.3);
    expect(c.x).toBeCloseTo(s.bull.x, 3);
  });
  it('always ends a ride, and puts him back on his feet', () => {
    const s = empty();
    board(s);
    run(s, 12);
    expect(s.trip).toBeNull();
    expect(s.flung).toBe(false);
    expect(s.bull.mode).toBe('walk');
    expect(s.bull.y).toBe(0);
    // Up off his belly, too.
    expect(s.bull.flat).toBeLessThanOrEqual(0);
  });
  it('never throws him behind the checkout', () => {
    for (let k = 0; k < 24; k++) {
      const s = empty(), c = s.carts[0]!, [office] = GROCERY.counters;
      Object.assign(c, { x: 8 + (k % 6) * 0.7, z: 0.5 });
      Object.assign(s.bull, { x: c.x, z: c.z + 1.5, a: -Math.PI / 2 });
      run(s, 0.3 + k * 0.03, { ...IDLE, charge: true, aim: { x: 0, z: -1 } });
      run(s, 5);
      expect(s.bull.x > 7.6 && s.bull.z < office!.z, `${k}: ${s.bull.x} ${s.bull.z}`).toBe(false);
    }
  });
  it('gives the star for a cart ridden into the pyramid, once it is ready', () => {
    const s = empty(), c = s.carts[0]!, { tower } = GROCERY;
    Object.assign(c, { x: tower.x - 5, z: tower.z });
    s.ready = true;
    board(s);
    run(s, 2);
    expect(s.tower.state).not.toBe('stand');
    expect(s.feat).toBe(true);
  });
  it('sends the cans of the pyramid rolling all over the store', () => {
    const s = new Market(1), { tower } = GROCERY;
    s.collapse();
    run(s, 6);
    const far = s.pieces.filter((p) => p.tower && p.kind === 'dented').map((p) => Math.hypot(p.x - tower.x, p.z - tower.z)).sort((a, b) => a - b);
    expect(far.length).toBeGreaterThan(100);
    expect(far[far.length >> 1]).toBeGreaterThan(3);
  });
  it('stocks each shelf along the wall with what its sign says', () => {
    const s = new Market(2);
    GROCERY.shelves.map((h, i) => ({ h, i })).filter(({ h }) => !h.free && !h.caged).forEach(({ i }, k) => {
      const on = s.pieces.filter((p) => p.on === i), [words, kind] = SIGNS[k]!;
      expect(on.filter((p) => p.kind === kind).length / on.length, words).toBeGreaterThan(0.6);
    });
  });
  it('only dents cans, and counts each once', () => {
    // One on a shelf along the wall, with him right in front of it.
    const s = new Market(1), p = s.pieces.find((q) => q.kind === 'can' && typeof q.on === 'number' && !s.shelves[q.on]!.free && q.y < 1)!;
    Object.assign(s.bull, { x: p.x, z: p.z + 1, a: -Math.PI / 2 });
    s.step({ ...IDLE, toss: true });
    run(s, 4);
    expect(p.kind).toBe('dented');
    expect(p.state).not.toBe('gone');
    const n = s.broken;
    s.pieces = [p];
    run(s, 2);
    expect(s.broken).toBe(n);
  });
  it('has a spill stretch his slide, and still lets him steer', () => {
    const slide = (wet: boolean) => { const s = empty(); s.carts.length = 0; Object.assign(s.bull, { x: -6, z: 5, a: 0 }); if (wet) for (let x = -7; x < 6; x++) s.spills.push({ x, z: 5, r: 1.2, to: 1.2, tint: 12 }); run(s, 1, { ...IDLE, x: 1 }); const x = s.bull.x; run(s, 1); return s.bull.x - x; };
    expect(slide(true)).toBeGreaterThan(slide(false) * 2);
  });
  it('sets off the geyser with a tossed jar of mints, and not by charging about', () => {
    const s = new Market(1), p = s.pieces.find((q) => q.kind === 'mints')!, d = Math.hypot(SODA.x - p.x, SODA.z - p.z), ux = (SODA.x - p.x) / d, uz = (SODA.z - p.z) / d;
    Object.assign(s.bull, { x: p.x - ux, z: p.z - uz, a: Math.atan2(uz, ux) });
    s.step({ ...IDLE, toss: true });
    run(s, 2);
    expect(s.secret).toBe(true);
    expect(s.geyser.left).toBeGreaterThan(0);
    for (let seed = 1; seed < 5; seed++) { const t = new Market(seed); play(t, { ...SHARP, toss: false }); expect(t.secret, `seed ${seed}`).toBe(false); }
  }, 30000);
  it('splashes him bit by bit, and never changes the color of more than one splash at a time', () => {
    const s = new Market(3);
    let was: number[] = [], most = 0;
    for (let k = 0; k < 90 / STEP && !s.over; k++) {
      // Back and forth through the aisles.
      s.step({ ...IDLE, charge: k % 90 < 45, aim: { x: Math.cos(k * 0.013), z: Math.sin(k * 0.013) } });
      expect(s.mess.filter((t, i) => t !== was[i]).length).toBeLessThanOrEqual(1);
      was = [...s.mess];
      most = Math.max(most, was.length);
    }
    expect(most).toBeGreaterThan(3);
    expect(most).toBeLessThanOrEqual(MESS);
  });
  it('sends shoppers flying, and they get up again', () => {
    const s = empty(), t = new Market(1), p = t.shoppers[0]!;
    s.shoppers.push(p);
    Object.assign(p, { x: 0, z: 4 });
    Object.assign(s.bull, { x: -1, z: 4, a: 0 });
    s.step({ ...IDLE, toss: true });
    expect(p.doll).not.toBeNull();
    expect(s.counts.shopper?.n).toBe(1);
    run(s, 12);
    expect(p.doll).toBeNull();
  });
  it('can be finished by sharp and clumsy players, with nothing out of bounds', () => {
    for (const style of [SHARP, CLUMSY]) for (let seed = 1; seed < 6; seed++) {
      const s = new Market(seed);
      play(s, style);
      expect(s.over, `seed ${seed}`).toBe(true);
      for (const p of s.pieces) expect(Number.isFinite(p.x + p.y + p.z) && Math.abs(p.x) <= 13.01 && Math.abs(p.z) <= 7.51 && p.y > -0.01, `${p.kind} ${p.x} ${p.y} ${p.z}`).toBe(true);
    }
  }, 30000);
});
