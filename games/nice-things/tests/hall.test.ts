import { describe, expect, it } from 'vitest';
import { HALL, STUFF } from '../src/room';
import { IDLE, LOT, Sim, STEP, type Input } from '../src/sim';
import { earned } from '../src/stars';
import { CLUMSY, play, SHARP } from './bot';

const run = (s: Sim, seconds: number, input: Input = IDLE) => { for (let t = 0; t < seconds; t += STEP) s.step(input); };
const place = (s: Sim, x: number, z: number, a: number) => Object.assign(s.bull, { x, z, a, y: s.ground(x, z), vx: 0, vz: 0, mode: 'walk' });
const hall = (seed = 1) => new Sim(seed, HALL);
const S = HALL.stage!, G = HALL.gong!, T = HALL.tower;
const wind = (s: Sim, seconds: number) => run(s, seconds, { ...IDLE, charge: true });
/** Off the front of the stage, towards the camera. Stops when he lies on the floor. */
const dive = (s: Sim, seconds: number, x = S.x) => { place(s, x, S.z + 1, Math.PI / 2); wind(s, seconds); for (let k = 0; k < 200 && s.bull.flat <= 0; k++) s.step(IDLE); };

describe('the auction hall', () => {
  it('stands still until touched, and keeps everything inside', () => {
    const s = hall();
    run(s, 5);
    expect(s.broken).toBe(0);
    for (let k = 1; k < 7; k++) {
      const q = hall(k);
      play(q, k % 2 ? SHARP : CLUMSY, 90);
      for (const p of [...q.pieces, ...q.tables, q.bull]) {
        expect(Math.abs(p.x)).toBeLessThanOrEqual(14); expect(Math.abs(p.z)).toBeLessThanOrEqual(8); expect(Number.isFinite(p.x + p.y + p.z)).toBe(true);
        // Nothing sinks into the stage.
        if (!('state' in p) || p.state === 'still') expect(p.y).toBeGreaterThan(q.ground(p.x, p.z) - 0.31);
      }
    }
  });
  it('can be finished by scripted players on most tries, and a clumsy one mostly gets a star', () => {
    let done = 0, star = 0;
    for (let k = 1; k <= 24; k++) { const s = hall(k); play(s, k % 2 ? SHARP : CLUMSY); if (s.over) done++; if (k % 2 === 0 && earned(s).some(Boolean)) star++; }
    expect(done).toBeGreaterThan(18);
    expect(star).toBeGreaterThan(6);
  }, 30_000);
});

describe('the stage', () => {
  it('he walks up the ramp at either end, and only there', () => {
    for (const side of [-1, 1]) {
      const s = hall(), far = S.hw + S.ramp + 0.5;
      place(s, S.x + side * far, S.z, side < 0 ? 0 : Math.PI);
      run(s, 1.6, { ...IDLE, x: -side });
      expect(s.bull.y).toBeCloseTo(S.h);
    }
    const s = hall();
    place(s, S.x + 0.5, S.z + S.hd + 1.2, -Math.PI / 2);
    run(s, 1.5, { ...IDLE, z: -1 });
    expect(s.bull.y).toBe(0);
    expect(s.bull.z).toBeGreaterThan(S.z + S.hd);
  });
  it('he slides along the side of a ramp and bumps into it, but never sticks to it', () => {
    for (const x of [S.x - S.hw - 1, S.x + S.hw + 1, S.x]) {
      const s = hall(), front = S.z + S.hd;
      s.tables.forEach((t) => (t.down = true));
      s.pieces.length = 0;
      place(s, x, front + 1, -Math.PI / 2);
      run(s, 1, { ...IDLE, z: -1 });
      expect(s.bull.z).toBeGreaterThan(front + 0.35);
      run(s, 0.5, { ...IDLE, x: 0.7, z: -0.7 });
      expect(Math.abs(s.bull.x - x)).toBeGreaterThan(0.5);
      place(s, x, front + 1.5, -Math.PI / 2);
      wind(s, 0.3);
      for (let k = 0; k < 40 && s.bull.mode !== 'daze'; k++) s.step(IDLE);
      expect([x, s.bull.mode]).toEqual([x, 'daze']);
    }
  });
  it('walking off the edge is only a hop', () => {
    const s = hall();
    place(s, S.x, S.z + 1, Math.PI / 2);
    const n = s.broken;
    run(s, 1.2, { ...IDLE, z: 1 });
    expect(s.bull.y).toBe(0);
    expect(s.bull.z).toBeGreaterThan(S.z + S.hd + 0.5);
    expect(s.broken).toBe(n);
    expect(s.events.some((e) => e.type === 'flop')).toBe(false);
  });
  it('charging off it is a belly flop, further for a longer charge, and he gets up at once', () => {
    const far = [0.1, 0.4, 0.9].map((t) => { const s = hall(); s.pieces.length = 0; s.shelves.forEach((q) => (q.down = true)); s.tables.forEach((q) => (q.down = true)); dive(s, t, S.x + 3.9); expect(s.bull.y).toBe(0); return s.bull.z; });
    expect(far[1]).toBeGreaterThan(far[0]! + 1);
    expect(far[2]).toBeGreaterThan(far[1]! + 1);
    expect(far[2]).toBeLessThan(HALL.d - 0.5);
    const s = hall();
    dive(s, 0.3, S.x + 4);
    run(s, 0.4, { ...IDLE, x: 1 });
    expect(s.bull.vx).toBeGreaterThan(2);
  });
  it('every charge off the stage ends in a flop, even one that reaches the far wall', () => {
    for (const x of [S.x - 3, S.x + 2, S.x + 3.5]) for (const t of [0.1, 0.3, 0.6, 1]) {
      const s = hall();
      dive(s, t, x);
      expect([x, t, s.events.filter((e) => e.type === 'flop').length]).toEqual([x, t, 1]);
    }
  });
  it('sends flying what is around the spot', () => {
    const s = hall();
    dive(s, 0.1, S.x + 4.4);
    expect(s.events.some((e) => e.type === 'flop')).toBe(true);
    expect(s.pieces.filter((p) => p.kind === 'chair' && p.state === 'loose').length).toBeGreaterThan(3);
  });
  it('landing on the tower is the challenge, and charging it from the floor is not', () => {
    let ok = 0;
    for (const t of [0.1, 0.2, 0.3, 0.4, 0.5, 0.7, 0.9]) { const s = hall(); s.ready = true; dive(s, t); if (s.feat) ok++; }
    expect(ok).toBeGreaterThan(4);
    const s = hall();
    s.ready = true;
    place(s, T.x + 3, T.z, Math.PI);
    wind(s, 0.5);
    run(s, 1);
    expect([s.tower.state === 'stand', s.feat]).toEqual([false, false]);
  });
});

describe('the lot in the spotlight', () => {
  it('sells for a multiple of its price, and the light moves on', () => {
    const s = hall(), lot = s.lot!, was = s.bill;
    expect(lot).toBeTruthy();
    (s as unknown as { smash(p: unknown): void }).smash(lot);
    expect(s.bill - was).toBe(STUFF[lot.kind].price * LOT);
    expect(s.sold).toBe(1);
    expect(s.lot).not.toBe(lot);
    expect(s.lot!.state).toBe('still');
  });
  it('is only in this room, and ends when nothing is left', () => {
    expect(new Sim(1).lot).toBeNull();
    const s = hall();
    for (let k = 0; k < 99 && s.lot; k++) (s as unknown as { smash(p: unknown): void }).smash(s.lot);
    expect(s.lot).toBeNull();
    expect(s.sold).toBeGreaterThan(20);
  });
});

describe('the gong', () => {
  const plinths = (s: Sim) => s.pieces.filter((p) => p.state === 'still' && typeof p.on === 'string' && p.on !== 'tower' && s.tables[+p.on.slice(1)]!.r < 0.5).length;
  /** Throws a stool at it from the middle of the stage. */
  const hit = (move: 'toss' | 'kick') => {
    const s = hall(), p = s.pieces.find((q) => q.kind === 'stool')!;
    const a = Math.PI / 2 + (move === 'toss' ? Math.PI : 0);
    place(s, G.x, G.z + 2.4, a);
    Object.assign(p, { state: 'gone' });
    s.pieces.push({ ...p, state: 'still', x: G.x, y: S.h, z: G.z + 1.4, home: { x: G.x, y: S.h, z: G.z + 1.4 } });
    (s as unknown as { enter(p: unknown): void }).enter(s.pieces.at(-1));
    s.step({ ...IDLE, [move]: true });
    return s;
  };
  it('rings when something thrown hits it, and every treasure hops off its plinth', () => {
    for (const move of ['toss', 'kick'] as const) {
      const s = hit(move);
      expect(plinths(s)).toBeGreaterThan(20);
      run(s, 5);
      expect([move, s.secret]).toEqual([move, true]);
      expect(plinths(s)).toBeLessThan(3);
      expect(s.wave).toBe(0);
    }
  });
  it('stays quiet when he only bumps into it', () => {
    const s = hall();
    place(s, G.x, G.z + 2.4, -Math.PI / 2);
    wind(s, 0.2);
    run(s, 1);
    expect(s.secret).toBe(false);
  });
});
