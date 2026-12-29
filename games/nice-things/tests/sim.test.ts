import { describe, expect, it } from 'vitest';
import { HIGH_Y, TOWER } from '../src/room';
import { Shards } from '../src/shards';
import { GAP, IDLE, multiplier, Sim, STEP, type Input } from '../src/sim';
import { CLUMSY, play, SHARP } from './bot';

const run = (s: Sim, seconds: number, input: Input = IDLE) => { for (let t = 0; t < seconds; t += STEP) s.step(input); };
const place = (s: Sim, x: number, z: number, a: number) => Object.assign(s.bull, { x, z, a, vx: 0, vz: 0, mode: 'walk' });
const charge = (s: Sim, seconds = 1) => { run(s, seconds, { ...IDLE, charge: true }); run(s, 1.2); };
const makeReady = (s: Sim) => { s.ready = true; };

describe('the room', () => {
  it('stands still until touched', () => {
    const s = new Sim(1);
    run(s, 5);
    expect(s.broken).toBe(0);
    expect(s.pieces.every((p) => p.state === 'still')).toBe(true);
  });
  it('is the same for the same seed', () => {
    const a = new Sim(5), b = new Sim(5);
    play(a, SHARP, 20); play(b, SHARP, 20);
    expect([a.bill, a.best, a.broken]).toEqual([b.bill, b.best, b.broken]);
  });
  it('never lets the bull or a piece out, or numbers go wrong', () => {
    for (let k = 1; k < 9; k++) {
      const s = new Sim(k);
      play(s, k % 2 ? SHARP : CLUMSY, 90);
      expect(Math.abs(s.bull.x)).toBeLessThan(8);
      expect(Math.abs(s.bull.z)).toBeLessThan(5.5);
      for (const p of s.pieces) { expect(Math.abs(p.x)).toBeLessThanOrEqual(8); expect(p.y).toBeGreaterThanOrEqual(0); expect(Number.isFinite(p.x + p.y + p.z)).toBe(true); }
    }
  });
});

describe('charging', () => {
  it('goes further the longer it is held', () => {
    const go = (t: number) => { const s = new Sim(1); s.shelves.forEach((q) => (q.down = true)); s.pieces.length = 0; place(s, -6, 3, 0); charge(s, t); return s.bull.x + 6; };
    expect(go(0.1)).toBeGreaterThan(1);
    expect(go(1)).toBeGreaterThan(go(0.1) * 2);
  });
  it('sets off the whole row of shelves from the start position', () => {
    const s = new Sim(1);
    charge(s);
    run(s, 3);
    expect(s.shelves.slice(0, 5).every((q) => q.down)).toBe(true);
    expect(s.best).toBeGreaterThan(60);
  });
  it('does not happen by walking: shelves only wobble', () => {
    const s = new Sim(1);
    run(s, 6, { ...IDLE, x: 1 });
    expect(s.bull.x).toBeGreaterThan(-0.5);
    expect(s.shelves[0]!.down).toBe(false);
    expect(s.broken).toBeLessThan(3);
  });
  it('turns to the aim while winding up', () => {
    const s = new Sim(1);
    run(s, 0.6, { ...IDLE, charge: true, aim: { x: 0, z: -1 } });
    expect(s.bull.a).toBeCloseTo(-Math.PI / 2, 1);
  });
});

describe('kick and toss', () => {
  it('kick sends a stool behind him across the room', () => {
    const s = new Sim(1), p = s.pieces.find((q) => q.kind === 'stool')!;
    place(s, p.x + 1, p.z, 0);
    const from = p.x;
    s.step({ ...IDLE, kick: true });
    expect(p.vx).toBeLessThan(-6);
    let least = from;
    for (let k = 0; k < 60; k++) { s.step(IDLE); least = Math.min(least, p.x); }
    // Out to the wall, and back off it.
    expect(least).toBeLessThan(from - 2.5);
  });
  it('toss breaks something on the high shelf', () => {
    const s = new Sim(1), p = s.pieces.find((q) => q.kind === 'stool' && q.x < -1 && q.z < -3)!;
    place(s, p.x, p.z + 1, -Math.PI / 2);
    s.step({ ...IDLE, toss: true });
    run(s, 2);
    expect(s.pieces.some((q) => q.home.y >= HIGH_Y && q.state === 'gone')).toBe(true);
  });
  it('happens once per press', () => {
    const s = new Sim(1);
    run(s, 2, { ...IDLE, kick: true });
    expect(s.events.filter((e) => e.type === 'kick')).toHaveLength(1);
  });
  it('throws wreckage when nothing whole is in reach', () => {
    const s = new Sim(1);
    place(s, 1.5, 1, 0);
    s.tables.forEach((t) => (t.down = true));
    s.rubble.fill(5);
    s.pieces.filter((p) => Math.hypot(p.x - 1.5, p.z - 1) < 2.6 && p.on !== 'tower').forEach((p) => { p.state = 'gone'; });
    (s as unknown as { grid: Map<number, unknown[]> }).grid.clear();
    s.step({ ...IDLE, toss: true });
    expect(s.events.some((e) => e.type === 'clump')).toBe(true);
  });
});

describe('combo', () => {
  it('climbs one step for every four pieces, up to 100', () => {
    expect([0, 3, 4, 8, 396, 5000].map(multiplier)).toEqual([1, 1, 2, 3, 100, 100]);
  });
  it('ends after the gap', () => {
    const s = new Sim(1);
    charge(s);
    expect(s.combo).toBeGreaterThan(0);
    run(s, 6 + GAP);
    expect(s.combo).toBe(0);
  });
});

describe('the tower', () => {
  const hit = (s: Sim) => { place(s, TOWER.x - 3, TOWER.z, 0); charge(s, 0.5); };
  it('only wobbles and sheds until it is ready', () => {
    const s = new Sim(1);
    for (let k = 0; k < 9; k++) hit(s);
    expect(s.tower.state).toBe('stand');
    const left = s.pieces.filter((p) => p.on === 'tower').length, all = s.pieces.filter((p) => p.tower).length;
    expect(all - left).toBeLessThanOrEqual(15);
    expect(all - left).toBeGreaterThan(5);
  });
  it('falls away from the hit once ready, and that ends the go', () => {
    const s = new Sim(1);
    makeReady(s);
    hit(s);
    run(s, 8);
    expect(s.tower.dx).toBeGreaterThan(0.9);
    expect(s.over).toBe(true);
    expect(s.pieces.filter((p) => p.tower && p.state !== 'gone')).toHaveLength(0);
  });
  it('can be reached by scripted players on most tries', () => {
    let done = 0;
    for (let k = 1; k <= 20; k++) { const s = new Sim(k); play(s, k % 2 ? SHARP : CLUMSY); if (s.over) done++; }
    expect(done).toBeGreaterThan(16);
  });
});

describe('wreckage', () => {
  it('comes to rest, stays in the room, and never outgrows its limit', () => {
    const w = new Shards(200);
    for (let k = 0; k < 100; k++) w.burst({ kind: 'vase', tint: 1, x: 7.8, y: 1, z: 5.3, vx: 5, vy: 2, vz: 5, bits: 7 }, 1);
    for (let k = 0; k < 600; k++) w.step(STEP);
    expect(w.used).toBe(200);
    expect(w.busy).toBe(0);
    for (let i = 0; i < 200; i++) { expect(w.pos[i * 3]!).toBeLessThanOrEqual(8); expect(w.pos[i * 3 + 1]!).toBeLessThan(0.5); }
  });
  it('is pushed about by the bull', () => {
    const w = new Shards(200);
    for (let k = 0; k < 20; k++) w.burst({ kind: 'vase', tint: 1, x: 0, y: 0.2, z: 0, vx: 0, vy: 0, vz: 0, bits: 7 }, 1);
    for (let k = 0; k < 300; k++) w.step(STEP);
    expect(w.scatter(0, 0, 8, 0, 0.8)).toBeGreaterThan(5);
  });
});
