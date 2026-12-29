import { describe, expect, it } from 'vitest';
import { Owner } from '../src/owner';
import { ROOMS, STUFF, TEA } from '../src/room';
import { IDLE, Sim, STEP, TOW, type Input } from '../src/sim';
import { earned } from '../src/stars';
import { CLUMSY, play, SHARP } from './bot';

const run = (s: Sim, seconds: number, input: Input = IDLE) => { for (let t = 0; t < seconds; t += STEP) s.step(input); };
const place = (s: Sim, x: number, z: number, a: number) => Object.assign(s.bull, { x, z, a, vx: 0, vz: 0, mode: 'walk' });
const charge = (s: Sim, seconds = 1) => { run(s, seconds, { ...IDLE, charge: true }); run(s, 0.5); };
const tea = (seed = 1) => new Sim(seed, TEA);

describe('every room', () => {
  it('has nothing standing inside something else', () => {
    for (const r of Object.values(ROOMS)) {
      const boxes = [...r.counters, ...r.shelves.map((s) => ({ x: s.x, z: s.z, hw: s.free ? 0.25 : s.caged ? 0.75 : 1.2, hd: s.free ? 1.2 : 0.25 }))];
      const round = [...r.tables, { ...r.tower }, ...r.floor.map(([k, x, z]) => ({ x, z, r: STUFF[k].r })), ...r.sturdy.map(([k, x, z]) => ({ x, z, r: STUFF[k].r }))];
      round.forEach((a, i) => {
        expect([r.id, a.x, a.z, Math.abs(a.x) + a.r <= r.w + 0.01 && Math.abs(a.z) + a.r <= r.d + 0.01]).toEqual([r.id, a.x, a.z, true]);
        for (const b of round.slice(i + 1)) expect([r.id, a, b, Math.hypot(a.x - b.x, a.z - b.z) > a.r + b.r - 0.02]).toEqual([r.id, a, b, true]);
        for (const b of boxes) expect([r.id, a, b, Math.hypot(Math.max(0, Math.abs(a.x - b.x) - b.hw), Math.max(0, Math.abs(a.z - b.z) - b.hd)) > a.r - 0.06]).toEqual([r.id, a, b, true]);
      });
    }
  });
});

describe('the tea room', () => {
  it('stands still until touched, and keeps everything inside', () => {
    const s = tea();
    run(s, 5);
    expect(s.broken).toBe(0);
    for (let k = 1; k < 7; k++) {
      const q = tea(k);
      play(q, k % 2 ? SHARP : CLUMSY, 90);
      for (const p of [...q.pieces, ...q.tables, q.bull]) { expect(Math.abs(p.x)).toBeLessThanOrEqual(12); expect(Math.abs(p.z)).toBeLessThanOrEqual(7); expect(Number.isFinite(p.x + p.z)).toBe(true); }
    }
  });
  it('can be finished by scripted players on most tries, and a clumsy one mostly gets a star', () => {
    let done = 0, star = 0;
    for (let k = 1; k <= 16; k++) { const s = tea(k); play(s, k % 2 ? SHARP : CLUMSY); if (s.over) done++; if (k % 2 === 0 && earned(s).some(Boolean)) star++; }
    expect(done).toBeGreaterThan(12);
    expect(star).toBeGreaterThan(4);
  });
});

describe('tablecloths', () => {
  it('the first charge catches one, and the table comes along', () => {
    const s = tea(), t = s.tables[0]!, from = t.x;
    charge(s, 0.9);
    expect(s.cloths[0]!.state).toBe('tow');
    expect(s.tow?.table).toBe(0);
    expect(t.x).toBeGreaterThan(from + 1);
    // Behind him, not pushed along in front.
    expect(t.x).toBeLessThan(s.bull.x);
    expect(s.pieces.filter((p) => p.on === 't0')).toHaveLength(0);
  });
  it('walking up to a table leaves the cloth alone', () => {
    const s = tea();
    run(s, 4, { ...IDLE, x: 1 });
    expect(s.cloths[0]!.state).toBe('on');
  });
  it('the table stays on its rope, and lets go in the end', () => {
    const s = tea(), t = s.tables[0]!;
    charge(s, 0.9);
    for (let k = 0; k < TOW * 60 + 60 && s.tow; k++) {
      s.step({ ...IDLE, x: Math.cos(k / 20), z: Math.sin(k / 20) });
      if (s.tow) expect(Math.hypot(t.x - s.bull.x, t.z - s.bull.z)).toBeLessThan(2.9);
    }
    expect(s.tow).toBe(null);
    run(s, 4);
    expect(s.cloths[0]!.state).toBe('floor');
    expect(t.air).toBe(false);
  });
  it('a kick or a toss lets the table fly', () => {
    for (const move of ['kick', 'toss'] as const) {
      const s = tea();
      charge(s, 0.9);
      expect(s.tow).not.toBe(null);
      run(s, 0.5);
      s.step({ ...IDLE, [move]: true });
      expect([move, s.tow]).toEqual([move, null]);
    }
  });
  it('pulling a table into the tower is the challenge, and charging it is not', () => {
    for (const pull of [true, false]) {
      const s = tea(), { tower } = TEA, t = s.tables[0]!;
      s.ready = true;
      for (const q of s.tables) if (q !== t) q.down = true;
      for (const p of s.pieces) if (!p.tower) p.state = 'gone';
      const g = (s as unknown as { grid: Map<number, { state: string }[]> }).grid;
      for (const [k, l] of g) g.set(k, l.filter((q) => q.state !== 'gone'));
      if (pull) {
        // Past the tower, with the table swinging wide behind him.
        Object.assign(t, { x: tower.x - 5, z: tower.z + 1.7 });
        place(s, tower.x - 7.4, tower.z + 1.7, 0);
        charge(s, 1);
        for (let k = 0; k < 300 && s.tow && s.tower.state === 'stand'; k++) { const a = Math.atan2(s.bull.z - tower.z, s.bull.x - tower.x) + 0.8; s.step({ ...IDLE, x: tower.x + Math.cos(a) * 2 - s.bull.x, z: tower.z + Math.sin(a) * 2 - s.bull.z }); }
      } else { t.down = true; place(s, tower.x - 3.4, tower.z, 0); charge(s, 0.6); }
      expect([pull, s.tower.state === 'stand', s.feat]).toEqual([pull, false, pull]);
    }
  });
});

describe('the ceiling fan', () => {
  const toss = (s: Sim, x: number, z: number, a: number) => { place(s, x, z, a); s.step({ ...IDLE, toss: true }); run(s, 1.2); };
  const near = TEA.tables[6]!, fan = TEA.fan!;
  it('catches a cloth tossed towards it, and hurls the china about', () => {
    const s = tea();
    toss(s, near.x + 1.7, near.z, Math.PI);
    expect(s.secret).toBe(true);
    const n = s.broken;
    run(s, 7);
    expect(s.broken).toBeGreaterThan(n + 30);
    expect(s.fan.left).toBeLessThanOrEqual(0);
  });
  it('is not set off by a toss away from it, a charge, or a cloth from further off', () => {
    const away = tea(); toss(away, near.x - 1.7, near.z, 0);
    const far = tea(), t = TEA.tables[3]!; toss(far, t.x + 1.7, t.z, Math.PI);
    const ran = tea(); place(ran, near.x + 3, near.z, Math.PI); charge(ran, 0.5); run(ran, 2);
    expect([away.secret, far.secret, ran.secret]).toEqual([false, false, false]);
  });
  it('worries the owner', () => {
    const s = tea(), o = new Owner();
    place(s, fan.x + 0.4, fan.z, 0);
    o.step(s, STEP);
    expect(o.mood).toBe('eyes');
  });
});
