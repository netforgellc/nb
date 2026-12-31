import { describe, expect, it } from 'vitest';
import { TOUGH } from '../src/room';
import { IDLE, STEP, type Input } from '../src/sim';
import { clean, fame } from '../src/stars';
import { aim, before, FIXED, FOUNTAIN, HOUSES, MID, RING, route, Street, type Door } from '../src/street';

const go = (s: Street, x: number, z: number, more: Partial<Input> = {}) => { s.events.length = 0; s.step({ ...IDLE, x, z, ...more }); };
/** Walks there the way a tap does. Returns the seconds it took. */
const walk = (s: Street, to: { x: number; z: number }, most = 20): number => {
  for (let t = 0; t < most; t += STEP) {
    const g = route(s.bull, to), dx = g.x - s.bull.x, dz = g.z - s.bull.z, d = Math.hypot(dx, dz);
    if (Math.hypot(to.x - s.bull.x, to.z - s.bull.z) < 0.7) return t;
    go(s, dx / d, dz / d);
  }
  return Infinity;
};

describe('the street', () => {
  it('lets him walk from every door to every other', () => {
    for (const from of HOUSES) for (const to of HOUSES) {
      if (from === to) continue;
      const s = new Street(3, from.id);
      expect(s.at?.id).toBe(from.id);
      expect(walk(s, to.spot), `${from.id} to ${to.id}`).toBeLessThan(12);
      for (let k = 0; k < 5; k++) go(s, 0, 0);
      expect(s.at?.id).toBe(to.id);
    }
  });
  it('knows no door in the middle of the square', () => {
    const s = new Street(1, 'front');
    walk(s, { x: 0, z: 4 });
    expect(s.at).toBeNull();
  });
  it('keeps him out of the fronts, the fountain and the furniture, also when he charges', () => {
    let far = 0, low = -9, wet = 9, out = 0;
    for (let seed = 1; seed < 40; seed++) {
      const s = new Street(seed, HOUSES[seed % 6]!.id, 1);
      for (let k = 0; k < 900; k++) {
        const a = Math.floor(k / 70) * 2.4 + seed;
        go(s, Math.cos(a), Math.sin(a), { charge: k % 90 < 50, kick: k % 131 === 0, toss: k % 97 === 0 });
        const b = s.bull;
        far = Math.max(far, Math.hypot(b.x - MID.x, b.z - MID.z));
        low = Math.max(low, b.z);
        wet = Math.min(wet, Math.hypot(b.x - FOUNTAIN.x, b.z - FOUNTAIN.z));
        for (const p of s.pieces) if (p.state !== 'gone' && p.tint >= 0) out = Math.max(out, Math.hypot(p.x - MID.x, p.z - MID.z));
      }
    }
    expect(far).toBeLessThan(RING - 1.4);
    expect(low).toBeLessThan(6);
    expect(wet).toBeGreaterThan(FOUNTAIN.r + 0.3);
    expect(out).toBeLessThan(RING + 0.2);
  });
  it('charges nothing for flowerpots', () => {
    const s = new Street(5, 'front');
    let broken = 0;
    for (let k = 0; k < 2400; k++) { const a = Math.floor(k / 60) * 1.9; s.step({ ...IDLE, x: Math.cos(a), z: Math.sin(a), charge: k % 80 < 45 }); broken += s.events.filter((e) => e.type === 'break').length; expect(s.events.some((e) => e.type === 'ready')).toBe(false); s.events.length = 0; }
    expect(broken).toBeGreaterThan(0);
    expect(s.bill).toBe(0);
    expect(s.counts).toEqual({});
  });
  it('has nothing standing in a doorway or inside something else', () => {
    const s = new Street(1, 'front'), things = s.pieces.filter((p) => p.y < 0.1).map((p) => ({ x: p.x, z: p.z, r: 0.25, name: p.kind as string }));
    for (const h of HOUSES) for (const t of [...things, ...FIXED.map((f) => ({ ...f, name: f.model })), ...s.tables.map((q) => ({ ...q, name: 'table' }))]) expect(Math.hypot(t.x - h.spot.x, t.z - h.spot.z), `${t.name} at ${h.id}`).toBeGreaterThan(t.r + 0.6);
    for (const t of things) for (const f of [FOUNTAIN, ...FIXED]) expect(Math.hypot(t.x - f.x, t.z - f.z), t.name).toBeGreaterThan(f.r + 0.15);
    expect(TOUGH.has('pot')).toBe(false);
  });
});

describe('passersby', () => {
  it('get out of his way and are never run over', () => {
    for (let seed = 1; seed < 12; seed++) {
      const s = new Street(seed, 'front');
      let least = 9, out = 0;
      for (let k = 0; k < 1800; k++) {
        const p = s.people[Math.floor(k / 360) % 5]!, dx = p.x - s.bull.x, dz = p.z - s.bull.z, d = Math.hypot(dx, dz) || 1;
        go(s, dx / d, dz / d);
        for (const q of s.people) { least = Math.min(least, Math.hypot(q.x - s.bull.x, q.z - s.bull.z)); out = Math.max(out, Math.hypot(q.x - MID.x, q.z - MID.z)); }
      }
      expect(least).toBeGreaterThan(0.6);
      expect(out).toBeLessThan(RING - 1.5);
    }
  });
  it('wave once they know him', () => {
    const waves = (known: number) => { const s = new Street(4, 'front', known); let n = 0; for (let k = 0; k < 1800; k++) { go(s, 0, 0); n += s.people.filter((p) => p.waving).length; } return n; };
    expect(waves(0)).toBe(0);
    expect(waves(1)).toBeGreaterThan(100);
  });
});

describe('tapping', () => {
  /** A look from the game's camera at a spot. */
  const look = (x: number, y: number, z: number) => { const eye = { x: 0, y: 14, z: 24 }; return aim({ ...eye, ux: x - eye.x, uy: y - eye.y, uz: z - eye.z }); };
  it('a front anywhere sends him to its door', () => {
    for (const h of HOUSES) for (const up of [1, 3, 5]) for (const along of [-0.35, 0, 0.35]) { const p = before(h.a, along * h.w, 0); expect(look(p.x, up, p.z), h.id).toBe(h.spot); }
  });
  it('the ground sends him to that spot, and never into something solid', () => {
    const p = look(5, 0.6, 3);
    expect(p.x).toBeCloseTo(5, 1);
    expect(p.z).toBeCloseTo(3, 1);
    expect(look(3, 0.6, 12).z).toBeLessThan(6);
  });
  it('the way leads round the fountain on the shorter side', () => {
    const p = route({ x: 0, z: 5 }, { x: 1.5, z: -6 });
    expect(p.x).toBeGreaterThan(1.5);
    expect(route({ x: 5, z: 5 }, { x: 5, z: -5 })).toEqual({ x: 5, z: -5 });
  });
});

it('evening comes when every room has a star', () => {
  const star = { stars: [true, false, false], combo: 1, bill: 1 };
  expect(fame(clean({ front: star, tea: star, store: star })).evening).toBe(false);
  const all = fame(clean({ no: 3, front: star, tea: star, store: star, hall: star }));
  expect(all).toEqual({ known: 4 / 12, evening: true });
  const doors: Door[] = HOUSES.map((h) => h.id);
  expect(doors).toEqual(['tailor', 'front', 'tea', 'store', 'hall', 'yard']);
});
