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
      const { stage } = r, on = (t: { x: number; z: number }) => !!stage && Math.abs(t.x - stage.x) < stage.hw && Math.abs(t.z - stage.z) < stage.hd;
      if (r.belt) boxes.push({ x: r.belt.x - r.belt.len / 2, z: r.belt.z, hw: r.belt.len / 2, hd: 0.45 });
      if (r.stage) boxes.push({ x: r.stage.x, z: r.stage.z, hw: r.stage.hw + r.stage.ramp, hd: r.stage.hd });
      const lift = r.lift ? [{ x: r.lift.x, z: r.lift.z, r: 0.75 }, { x: r.lift.x + 1.15, z: r.lift.z, r: 0.5 }] : [], stacks = (r.stacks ?? []).map(([x, z]) => ({ x, z, r: 0.42 }));
      const round = [...stacks, ...r.tables.filter((t) => !on(t)), { ...r.tower }, ...r.floor.map(([k, x, z]) => ({ x, z, r: STUFF[k].r })), ...r.sturdy.map(([k, x, z]) => ({ x, z, r: STUFF[k].r }))];
      round.forEach((a, i) => {
        expect([r.id, a.x, a.z, Math.abs(a.x) + a.r <= r.w + 0.01 && Math.abs(a.z) + a.r <= r.d + 0.01]).toEqual([r.id, a.x, a.z, true]);
        for (const b of round.slice(i + 1)) expect([r.id, a, b, Math.hypot(a.x - b.x, a.z - b.z) > a.r + b.r - 0.02]).toEqual([r.id, a, b, true]);
        for (const b of lift) expect([r.id, a, b, Math.hypot(a.x - b.x, a.z - b.z) > a.r + b.r]).toEqual([r.id, a, b, true]);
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
    run(s, 0.9, { ...IDLE, charge: true });
    for (let k = 0; k < 60 && !s.tow; k++) s.step(IDLE);
    run(s, 0.35);
    expect(s.cloths[0]!.state).toBe('tow');
    expect(s.tow?.table).toBe(0);
    expect(t.x).toBeGreaterThan(from + 0.2);
    // Behind him, not pushed along in front.
    expect(t.x).toBeLessThan(s.bull.x);
    expect(s.pieces.filter((p) => p.on === 't0')).toHaveLength(0);
  });
  it('walking up to a table leaves the cloth alone', () => {
    const s = tea();
    run(s, 4, { ...IDLE, x: 1 });
    expect(s.cloths[0]!.state).toBe('on');
  });
  it('holds for a second or so, then slings the table on past him the way he faces', () => {
    for (const wind of [0.4, 1]) for (const turn of [-1, 0]) {
      const s = tea(), t = s.tables[0]!;
      place(s, t.x - 2.6, t.z, 0);
      run(s, wind, { ...IDLE, charge: true });
      let held = 0, v = 0;
      for (let k = 0; k < 400; k++) {
        const was = s.tow;
        s.step({ ...IDLE, x: turn ? 0 : 1, z: turn });
        if (s.tow) { held += STEP; expect(Math.hypot(t.x - s.bull.x, t.z - s.bull.z)).toBeLessThan(2.9); }
        if (was && !s.tow) { v = Math.hypot(t.vx, t.vz); expect(t.vx * Math.cos(s.bull.a) + t.vz * Math.sin(s.bull.a)).toBeGreaterThan(3); }
      }
      expect(held).toBeGreaterThan(1.3);
      expect(held).toBeLessThanOrEqual(TOW + 0.02);
      expect(v).toBeGreaterThan(wind > 0.5 ? 6 : 4);
      expect(s.tow).toBe(null);
      expect(s.cloths[0]!.state).toBe('floor');
    }
  });
  it('a kick or a toss lets the table fly', () => {
    for (const move of ['kick', 'toss'] as const) {
      const s = tea();
      run(s, 0.9, { ...IDLE, charge: true });
      for (let k = 0; k < 60 && !s.tow; k++) s.step(IDLE);
      expect(s.tow).not.toBe(null);
      Object.assign(s.bull, { mode: 'walk' });
      s.step({ ...IDLE, [move]: true });
      expect([move, s.tow]).toEqual([move, null]);
    }
  });
  it('slinging a table into the tower is the challenge, and charging it is not', () => {
    // Half a charge from behind the table, through it, towards the tower. With a full one he gets there first himself.
    let good = 0;
    for (const n of [2, 6, 7, 9, 10]) for (const wind of [0.3, 0.4, 0.5]) {
      const s = tea(), { tower } = TEA, t = s.tables[n]!, a = Math.atan2(tower.z - t.z, tower.x - t.x);
      s.ready = true;
      place(s, t.x - Math.cos(a) * 2.2, t.z - Math.sin(a) * 2.2, a);
      run(s, wind, { ...IDLE, charge: true });
      run(s, 2.5);
      if (s.feat) good++;
    }
    expect(good).toBeGreaterThanOrEqual(5);
    const s = tea(), { tower } = TEA;
    s.ready = true;
    s.tables.forEach((q) => (q.down = true));
    place(s, tower.x - 3.4, tower.z, 0);
    charge(s, 0.6);
    expect([s.tower.state === 'stand', s.feat]).toEqual([false, false]);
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
