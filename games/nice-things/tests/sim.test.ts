import { describe, expect, it } from 'vitest';
import { Owner } from '../src/owner';
import { FRONT, HIGH_Y, TEA } from '../src/room';
import { add, clean, earned, open } from '../src/stars';
import { Shards } from '../src/shards';
import { BIG_HITS, GAP, IDLE, LOW, multiplier, Sim, STEP, type Input } from '../src/sim';
import { CLUMSY, play, SHARP } from './bot';

const TOWER = FRONT.tower, LADDER = FRONT.ladder!;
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
      expect(Math.abs(s.bull.x)).toBeLessThan(FRONT.w);
      expect(Math.abs(s.bull.z)).toBeLessThan(FRONT.d);
      for (const p of s.pieces) { expect(Math.abs(p.x)).toBeLessThanOrEqual(FRONT.w); expect(p.y).toBeGreaterThanOrEqual(0); expect(Number.isFinite(p.x + p.y + p.z)).toBe(true); }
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
    // Right up to the first shelf.
    expect(s.bull.x).toBeGreaterThan(FRONT.shelves[0]!.x - 0.9);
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
  it('waits for the end of a skid instead of being lost', () => {
    const s = new Sim(1);
    run(s, 0.4, { ...IDLE, charge: true });
    run(s, 0.55);
    expect(s.bull.mode).not.toBe('walk');
    s.step({ ...IDLE, kick: true });
    expect(s.events.some((e) => e.type === 'kick')).toBe(false);
    run(s, 0.45);
    expect(s.events.filter((e) => e.type === 'kick')).toHaveLength(1);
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
    // No sneeze to start a new one.
    s.sneezed = true;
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

describe('the ladder', () => {
  const atLadder = (s: Sim) => place(s, LADDER.x, LADDER.z + 2.2, -Math.PI / 2);
  it('rolls away when charged and sweeps both high shelves', () => {
    const s = new Sim(1);
    atLadder(s);
    charge(s, 0.5);
    run(s, 2);
    expect(s.secret).toBe(true);
    const high = s.pieces.filter((p) => p.home.y >= HIGH_Y && p.home.z < -5);
    expect(high.filter((p) => p.state === 'gone').length / high.length).toBeGreaterThan(0.95);
  });
  it('can be reached from the start by walking and one charge', () => {
    // Round the front of the tower and up beside the counter.
    const s = new Sim(1);
    const go = (x: number, z: number) => { for (let k = 0; k < 900 && Math.hypot(s.bull.x - x, s.bull.z - z) > 0.3; k++) { const d = Math.hypot(x - s.bull.x, z - s.bull.z); s.step({ ...IDLE, x: (x - s.bull.x) / d, z: (z - s.bull.z) / d }); } };
    for (const [x, z] of [[-0.4, 2.3], [1.5, 0.6], [1.95, -1.4], [3.05, -2]] as const) go(x, z);
    run(s, 0.8, { ...IDLE, charge: true, aim: { x: LADDER.x - s.bull.x, z: LADDER.z - s.bull.z } });
    run(s, 1);
    expect(s.secret).toBe(true);
  });
  it('stays put when only walked into', () => {
    const s = new Sim(1);
    atLadder(s);
    run(s, 2, { ...IDLE, z: -1 });
    expect(s.secret).toBe(false);
  });
});

describe('left alone', () => {
  it('he sneezes a shelf over, once, and only after the first crash', () => {
    const s = new Sim(1);
    run(s, 12);
    expect(s.sneezed).toBe(false);
    place(s, -3.4, 2.9, -Math.PI / 2);
    charge(s, 0.3);
    run(s, 6);
    const down = s.shelves.filter((q) => q.down).length;
    run(s, 8);
    expect(s.sneezed).toBe(true);
    expect(s.shelves.filter((q) => q.down).length).toBeGreaterThan(down);
    const n = s.events.filter((e) => e.type === 'sneeze').length;
    run(s, 15);
    expect(s.events.filter((e) => e.type === 'sneeze')).toHaveLength(n);
  });
});

describe('slow motion', () => {
  it('ends the fall the same way', () => {
    const fall = (dt: number) => { const s = new Sim(1); s.ready = true; place(s, TOWER.x - 3, TOWER.z, 0); charge(s, 0.5); for (let k = 0; k < 4000 && !s.over; k++) s.step(IDLE, dt); return s; };
    const a = fall(STEP), b = fall(STEP * 0.4);
    expect(b.over).toBe(true);
    expect(Math.abs(a.broken - b.broken) / a.broken).toBeLessThan(0.15);
  });
});

describe('stars', () => {
  it('add up over several goes, each room on its own', () => {
    let saved = clean(null);
    saved = add(saved, { room: FRONT, best: FRONT.combo, bill: 10, feat: false, secret: false });
    saved = add(saved, { room: FRONT, best: 5, bill: 99, feat: false, secret: true });
    saved = add(saved, { room: TEA, best: 5, bill: 7, feat: true, secret: false });
    expect(saved).toEqual({ no: 3, yard: { bill: 0, combo: 0, deliveries: 0 }, hall: { stars: [false, false, false], combo: 0, bill: 0 }, grocery: { stars: [false, false, false], combo: 0, bill: 0 }, store: { stars: [false, false, false], combo: 0, bill: 0 }, front: { stars: [true, false, true], combo: FRONT.combo, bill: 99 }, tea: { stars: [false, true, false], combo: 5, bill: 7 } });
    expect(clean(JSON.parse(JSON.stringify(saved)))).toEqual(saved);
  });
  it('from before the tea room go to the front shop, and the old bill star does not count for the challenge', () => {
    expect(clean({ stars: [true, true, true], bill: 5 }).front).toEqual({ stars: [true, false, true], combo: 0, bill: 5 });
    expect(clean({ no: 2, stars: [true, true, true] }).front.stars).toEqual([true, true, true]);
  });
  it('one star in the front shop opens the tea room', () => {
    expect([open(clean(null), 'front'), open(clean(null), 'tea'), open(clean({ no: 2, stars: [false, false, true] }), 'tea')]).toEqual([true, false, true]);
  });
  it('the challenge needs a stool from a distance, by toss or by kick', () => {
    for (const move of ['toss', 'kick'] as const) for (const far of [3, 5]) {
      const s = new Sim(1), p = s.pieces.find((q) => q.kind === 'stool')!;
      // A nearly empty shop, as it is by then.
      s.tables.forEach((t) => (t.down = true)); s.shelves.forEach((q) => (q.down = true));
      for (const q of s.pieces) if (!q.tower && q !== p) q.state = 'gone';
      const g = (s as unknown as { grid: Map<number, unknown[]> }).grid;
      for (const [k, l] of g) g.set(k, l.filter((q) => (q as { state: string }).state !== 'gone'));
      s.ready = true;
      place(s, TOWER.x - far, TOWER.z, move === 'toss' ? 0 : Math.PI);
      (s as unknown as { loosen: (...a: unknown[]) => void }).loosen(p, 0, 0, 0);
      Object.assign(p, { x: s.bull.x + 0.9, y: 0, z: TOWER.z }); run(s, 0.3);
      run(s, 0.1, { ...IDLE, [move]: true });
      run(s, 2);
      expect([move, far, s.feat]).toEqual([move, far, true]);
    }
  });
  it('charging the tower is not the challenge', () => {
    const s = new Sim(1); s.ready = true; place(s, TOWER.x - 3, TOWER.z, 0); charge(s, 0.5); run(s, 4);
    expect(s.feat).toBe(false);
  });
  it('survive nonsense in storage', () => {
    for (const x of [null, 7, 'x', [], { stars: 'yes', bill: -4 }, { stars: [1, 'true', {}], combo: NaN }]) { const none = { stars: [false, false, false], combo: 0, bill: 0 }; expect(clean(x)).toEqual({ no: 3, front: none, tea: none, store: none, hall: none, grocery: none, yard: { bill: 0, combo: 0, deliveries: 0 } }); }
  });
  it('a clumsy player gets at least one in most goes', () => {
    let some = 0;
    for (let k = 1; k <= 20; k++) { const s = new Sim(k); play(s, CLUMSY); if (earned(s).some(Boolean)) some++; }
    expect(some).toBeGreaterThan(12);
  });
});

describe('the owner', () => {
  it('covers his eyes near the ladder, until it is no secret any more', () => {
    const s = new Sim(1), o = new Owner();
    o.step(s, STEP);
    expect(o.mood).toBe('calm');
    place(s, LADDER.x, LADDER.z + 1.6, 0);
    o.step(s, STEP);
    expect(o.mood).toBe('eyes');
    s.secret = true;
    for (let k = 0; k < 60; k++) o.step(s, STEP);
    expect(o.mood).toBe('calm');
  });
  it('gasps at a crash and faints at the end', () => {
    const s = new Sim(1), o = new Owner();
    charge(s);
    for (const e of s.events) o.hear(e, s);
    expect(['gasp', 'hair']).toContain(o.mood);
    s.over = true;
    o.step(s, STEP);
    expect(o.mood).toBe('faint');
  });
});

describe('moving while busy', () => {
  it('he walks while he tosses, kicks and winds up, and can wind up from a walk', () => {
    for (const move of ['toss', 'kick', 'charge'] as const) {
      const s = new Sim(1);
      s.tables.forEach((t) => (t.down = true));
      place(s, -4, 3.2, 0);
      run(s, 0.3, { ...IDLE, x: 1 });
      const from = s.bull.x;
      run(s, 0.25, { ...IDLE, x: 1, [move]: true });
      expect([move, s.bull.mode]).toEqual([move, move === 'charge' ? 'wind' : 'act']);
      expect(s.bull.x - from).toBeGreaterThan(0.4);
    }
  });
  /** An empty floor, so that nothing gets in his way. */
  const bare = () => { const s = new Sim(1); s.shelves.forEach((q) => (q.down = true)); s.tables.forEach((q) => (q.down = true)); s.pieces.length = 0; place(s, -6, 3, 0); return s; };
  it('he turns while he tosses and kicks', () => {
    for (const move of ['toss', 'kick'] as const) {
      const s = bare();
      s.step({ ...IDLE, [move]: true });
      run(s, 0.2, { ...IDLE, z: -1 });
      expect([move, s.bull.mode]).toEqual([move, 'act']);
      expect(Math.cos(s.bull.a)).toBeLessThan(0.1);
      expect(s.bull.vz).toBeLessThan(-2);
    }
  });
  it('a charge can be steered, but slowly', () => {
    const end = (turn: number, aim?: Input['aim']) => { const s = bare(); run(s, 0.6, { ...IDLE, charge: true }); let k = 0; while (s.bull.mode !== 'walk' || !k) { s.step({ ...IDLE, x: turn < 0 ? -1 : 0, z: turn > 0 ? -1 : 0, aim }); k++; } return { ...s.bull, k }; };
    const a = end(1);
    expect(-a.a).toBeGreaterThan(0.5);
    expect(-a.a).toBeLessThan(2.8 * a.k * STEP);
    expect(a.z).toBeLessThan(2);
    // The pointer, once he is past it, doesn't turn him round.
    expect(end(-1, { x: -1, z: 0 }).a).toBeCloseTo(0);
  });
  it('after a bump he walks off again at once', () => {
    const s = bare();
    place(s, 7, 3, 0);
    run(s, 0.5, { ...IDLE, charge: true });
    for (let k = 0; k < 90 && s.bull.mode !== 'daze'; k++) s.step(IDLE);
    expect(s.bull.mode).toBe('daze');
    run(s, 0.3, { ...IDLE, x: -1 });
    expect(s.bull.vx).toBeLessThan(-1.5);
  });
});

describe('juggling', () => {
  /** Lobs a stool at the back shelves and hits it again whenever it is within reach. */
  const juggle = (seed: number, hits: number) => {
    const s = new Sim(seed), p = s.pieces.find((q) => q.kind === 'stool' && q.x < -1 && q.z < -3)!;
    place(s, p.x, p.z + 1, -Math.PI / 2);
    s.step({ ...IDLE, toss: true });
    let n = 0, last = false;
    for (let k = 0; k < 1500 && n < hits; k++) {
      const up = s.pieces.find((q) => q.back), near = !!up && Math.hypot(up.x - s.bull.x, up.z - s.bull.z) < 1.3 && up.y < LOW - 0.2 && up.vy < 0;
      const d = up ? Math.hypot(up.land.x - s.bull.x, up.land.z - s.bull.z) : 0;
      s.step({ ...IDLE, x: up && d > 0.4 ? (up.land.x - s.bull.x) / d : 0, z: up && d > 0.4 ? (up.land.z - s.bull.z) / d : 0, toss: near && !last });
      last = near;
      n = s.juggle;
    }
    return { s, n };
  };
  it('a stool comes back after it hits, and can be kept going', () => {
    let good = 0;
    for (let k = 1; k <= 10; k++) if (juggle(k, 5).n >= 5) good++;
    expect(good).toBeGreaterThan(6);
  });
  it('works with tables and stands, which burst on the last hit', () => {
    let most = 0, burst = 0;
    for (let k = 1; k <= 12; k++) {
      const s = new Sim(k), i = k % 2 ? 0 : 7, t = s.tables[i]!;
      place(s, t.x, t.z + t.r + 0.8, -Math.PI / 2);
      s.step({ ...IDLE, toss: true });
      let last = false;
      for (let n = 0; n < 1500 && !t.down; n++) {
        const d = Math.hypot(t.land.x - s.bull.x, t.land.z - s.bull.z), near = t.back && t.y < LOW - 0.2 && t.vy < 0 && Math.hypot(t.x - s.bull.x, t.z - s.bull.z) < 1.4;
        s.step({ ...IDLE, x: t.back && d > 0.3 ? (t.land.x - s.bull.x) / d : 0, z: t.back && d > 0.3 ? (t.land.z - s.bull.z) / d : 0, toss: near && !last });
        last = near;
      }
      most = Math.max(most, s.juggle);
      if (t.down && s.juggle > 1) burst++;
    }
    expect(most).toBeGreaterThanOrEqual(3);
    expect(burst).toBeGreaterThan(5);
  });
  it('is over when it touches the floor', () => {
    const { s } = juggle(1, 2);
    s.sneezed = true;
    run(s, 6);
    expect(s.pieces.some((p) => p.back || p.jug > 0)).toBe(false);
  });
  it('a press a moment too early still hits', () => {
    const s = new Sim(1), p = s.pieces.find((q) => q.kind === 'stool')!;
    place(s, -4, 3.2, 0);
    Object.assign(p, { state: 'loose', back: true, x: -4, z: 3.2, y: 2.5, vx: 0, vz: 0, vy: -4 });
    run(s, 0.3, { ...IDLE, toss: true });
    expect(s.juggle).toBe(1);
  });
});

describe('tables', () => {
  it('take several hits, fly in between, and never come to rest inside something', () => {
    for (let k = 1; k <= 8; k++) {
      const s = new Sim(k), t = s.tables[0]!, rnd = () => ((k * 7919 + s.time * 1e4) % 97) / 97;
      s.shelves.forEach((q) => (q.down = true));
      let hits = 0;
      while (!t.down && hits < 12) {
        const a = rnd() * 6.283;
        (s as unknown as { overturn: (i: number, x: number, z: number) => void }).overturn(0, Math.cos(a) * 8, Math.sin(a) * 8);
        hits++;
        if (!t.down) expect(t.air).toBe(true);
        run(s, 3);
        if (t.down) break;
        expect(t.air).toBe(false);
        expect(Math.hypot(t.x - TOWER.x, t.z - TOWER.z)).toBeGreaterThan(TOWER.r);
        expect(Math.abs(t.x)).toBeLessThan(FRONT.w);
      }
      expect(hits).toBe(BIG_HITS);
      expect(s.counts.table!.n).toBeGreaterThanOrEqual(1);
    }
  });
});
