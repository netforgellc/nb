import { describe, expect, it } from 'vitest';
import { STORE } from '../src/room';
import { FUEL, IDLE, Sim, STEP, type Input } from '../src/sim';
import { earned } from '../src/stars';
import { CLUMSY, play, SHARP } from './bot';

const run = (s: Sim, seconds: number, input: Input = IDLE) => { for (let t = 0; t < seconds; t += STEP) s.step(input); };
const place = (s: Sim, x: number, z: number, a: number) => Object.assign(s.bull, { x, z, a, vx: 0, vz: 0, mode: 'walk' });
const charge = (s: Sim, seconds = 1) => { run(s, seconds, { ...IDLE, charge: true }); run(s, 0.5); };
const store = (seed = 1) => new Sim(seed, STORE);
const top = (s: Sim, i: number) => s.pieces.filter((p) => p.on === `s${i}`);
/** Nothing left but the tower and the forklift. */
const empty = (s: Sim) => {
  s.shelves.forEach((q) => (q.down = true)); s.tables.forEach((q) => (q.down = true));
  for (const p of s.pieces) if (!p.tower) p.state = 'gone';
  const g = (s as unknown as { grid: Map<number, { state: string }[]> }).grid;
  for (const [k, l] of g) g.set(k, l.filter((q) => q.state !== 'gone'));
};

describe('the warehouse', () => {
  it('stands still until touched, and keeps everything inside', () => {
    const s = store();
    run(s, 5);
    expect(s.broken).toBe(0);
    for (let k = 1; k < 7; k++) {
      const q = store(k);
      play(q, k % 2 ? SHARP : CLUMSY, 90);
      for (const p of [...q.pieces, ...q.tables, q.bull, q.lift!]) { expect(Math.abs(p.x)).toBeLessThanOrEqual(13); expect(Math.abs(p.z)).toBeLessThanOrEqual(7.5); expect(Number.isFinite(p.x + p.z)).toBe(true); }
      // Nothing is left hanging where a stack used to be.
      for (const p of q.pieces) if (p.kind === 'crate' && p.state === 'still' && typeof p.on === 'string' && p.on[0] === 's' && p.y > 0.1) expect(q.pieces.some((o) => o.on === p.on && o.state === 'still' && o.y < p.y - 0.5)).toBe(true);
    }
  });
  it('can be finished by scripted players on most tries, and a clumsy one mostly gets a star', () => {
    let done = 0, star = 0;
    for (let k = 1; k <= 24; k++) { const s = store(k); play(s, k % 2 ? SHARP : CLUMSY); if (s.over) done++; if (k % 2 === 0 && earned(s).some(Boolean)) star++; }
    expect(done).toBeGreaterThan(18);
    expect(star).toBeGreaterThan(6);
  }, 30_000);
});

describe('crates', () => {
  it('a charge brings the whole stack down, and what was packed in it', () => {
    const s = store(), n = top(s, 7).length, [x, z] = STORE.stacks![7]!;
    place(s, x - 2.4, z, 0);
    const before = s.pieces.length;
    charge(s, 0.5);
    run(s, 2);
    expect(top(s, 7)).toHaveLength(0);
    expect(s.counts.crate!.n).toBeGreaterThanOrEqual(n);
    expect(s.pieces.length).toBeGreaterThan(before + n * 3);
  });
  it('walking into one does nothing', () => {
    const s = store(), [x, z] = STORE.stacks![7]!, n = top(s, 7).length;
    place(s, x - 2, z, 0);
    run(s, 2, { ...IDLE, x: 1 });
    expect(top(s, 7)).toHaveLength(n);
    expect(Math.hypot(s.bull.x - x, s.bull.z - z)).toBeGreaterThan(0.8);
  });
  it('what falls out does not bring the tower closer', () => {
    const s = store(), n = s.stock;
    play(s, SHARP, 60);
    expect(s.spoiled).toBeLessThanOrEqual(n);
  });
});

describe('the forklift', () => {
  it('the first charge sends it into the racks', () => {
    const s = store(), from = s.lift!.x;
    charge(s);
    run(s, 3);
    expect(s.lift!.x).toBeGreaterThan(from + 4);
    expect(s.shelves.slice(0, 6).filter((q) => q.down).length).toBeGreaterThan(3);
  });
  it('goes the way it is shoved, further for a longer charge, and stops at walls', () => {
    const go = (wind: number, a: number) => { const s = store(); empty(s); Object.assign(s.lift!, { x: -6, z: 0, a: 0 }); place(s, -6 - Math.cos(a) * 2.6, -Math.sin(a) * 2.6, a); charge(s, wind); run(s, 3); return s.lift!; };
    expect(go(0.2, 0).x + 6).toBeGreaterThan(1.5);
    expect(go(0.6, 0).x).toBeGreaterThan(go(0.2, 0).x + 1);
    const l = go(1, Math.PI / 2);
    expect(l.z).toBeGreaterThan(3);
    expect(l.v).toBe(0);
  });
  it('a kick moves it too, walking does not, and it runs out of fuel', () => {
    const s = store(), l = s.lift!, from = l.x;
    run(s, 2, { ...IDLE, x: 1 });
    expect(l.x).toBe(from);
    empty(s);
    for (let k = 0; k < FUEL + 2; k++) { Object.assign(l, { x: -6, z: 4, a: 0, to: 0, v: 0, rest: 0 }); place(s, -7.4, 4, Math.PI); s.step({ ...IDLE, kick: true }); run(s, 1); expect([k, l.x > -5]).toEqual([k, k < FUEL]); }
  });
  it('bringing the tower down with it is the challenge, and charging the tower is not', () => {
    for (const lift of [true, false]) {
      const s = store(), { tower } = STORE;
      empty(s);
      s.ready = true;
      Object.assign(s.lift!, { x: lift ? tower.x - 4.5 : -10, z: lift ? tower.z : 5, a: 0 });
      place(s, tower.x - (lift ? 7.2 : 3.4), tower.z, 0);
      charge(s, 0.7);
      run(s, 1);
      expect([lift, s.tower.state === 'stand', s.feat]).toEqual([lift, false, lift]);
    }
  });
});

describe('the conveyor belt', () => {
  const { lever } = STORE.belt!;
  it('shoots crates across the room when its lever is kicked', () => {
    const s = store();
    place(s, lever.x + 0.2, lever.z + 1.2, Math.PI / 2);
    s.step({ ...IDLE, kick: true });
    expect(s.secret).toBe(true);
    run(s, 8);
    expect(s.counts.crate!.n).toBeGreaterThan(9);
    expect(s.broken).toBeGreaterThan(50);
    expect(s.belt.left).toBeLessThanOrEqual(0);
  });
  it('stays off for a toss or a charge', () => {
    for (const move of ['toss', 'charge'] as const) {
      const s = store();
      place(s, lever.x + 0.2, lever.z + 1.4, -Math.PI / 2);
      if (move === 'toss') s.step({ ...IDLE, toss: true }); else charge(s, 0.4);
      run(s, 1);
      expect([move, s.secret]).toEqual([move, false]);
    }
  });
});
