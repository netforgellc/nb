import { describe, expect, it } from 'vitest';
import { Corner, HIGH, PLAZA, POST, RAIL } from '../src/bandstand';
import { IDLE, STEP, type Input } from '../src/sim';
import { clean, opened } from '../src/stars';
import { before, facing, MID, RING, route, type Door } from '../src/street';

const { houses, fixed, middle } = PLAZA;
const go = (s: Corner, x: number, z: number, more: Partial<Input> = {}) => { s.events.length = 0; s.step({ ...IDLE, x, z, ...more }); };
const walk = (s: Corner, to: { x: number; z: number }, near = 0.7, most = 20): number => {
  for (let t = 0; t < most; t += STEP) {
    if (s.entered || Math.hypot(to.x - s.bull.x, to.z - s.bull.z) < near) return t;
    const g = route(s.bull, to, PLAZA), dx = g.x - s.bull.x, dz = g.z - s.bull.z, d = Math.hypot(dx, dz) || 1;
    go(s, dx / d, dz / d);
  }
  return Infinity;
};
/** A full charge from here towards there. Returns everything that happened. */
const charge = (s: Corner, x: number, z: number, tx = 0, tz = 0) => {
  const a = Math.atan2(tz - z, tx - x), all: string[] = [];
  Object.assign(s.bull, { x, z, a, vx: 0, vz: 0, mode: 'walk' });
  for (let k = 0; k < 60; k++) go(s, 0, 0, { charge: true, aim: { x: Math.cos(a), z: Math.sin(a) } });
  Object.assign(s.bull, { x, z, a, vx: 0, vz: 0 });
  for (let k = 0; k < 90; k++) { go(s, 0, 0); all.push(...s.events.map((e) => e.type)); }
  return all;
};
const left = (l: boolean[]) => l.filter(Boolean).length;

describe('the square round the corner', () => {
  it('opens with the first bill, and the places still being built stay closed', () => {
    expect(opened(clean(null), 'square')).toBe(false);
    const s = clean({ no: 3, front: { stars: [], combo: 1, bill: 5 } });
    expect((['square', 'crescent', 'grocery'] as Door[]).map((id) => opened(s, id))).toEqual([true, true, true]);
    const all = { stars: [true, true, true], combo: 9, bill: 9 }, done = clean({ no: 3, front: all, tea: all, store: all, hall: all, grocery: all });
    expect((['museum', 'garden', 'lab'] as Door[]).some((id) => opened(done, id))).toBe(false);
  });
  it('lets him walk from every front to every other', () => {
    for (const from of houses) for (const to of houses) {
      if (from === to) continue;
      const s = new Corner(3, from.id);
      expect(walk(s, to.spot), `${from.id} to ${to.id}`).toBeLessThan(12);
      for (let k = 0; k < 5; k++) go(s, 0, 0);
      expect(s.at?.id).toBe(to.id);
    }
  });
  it('leads into the store and back through the archway, and nowhere else', () => {
    for (const from of houses) for (const to of houses) {
      const s = new Corner(3, from.id);
      s.unlocked = new Set<Door>(['grocery', 'crescent']);
      walk(s, before(to.a, to.door, -0.7), 0.3, 10);
      expect(s.entered?.id, `${from.id} to ${to.id}`).toBe(to.boards ? undefined : to.id);
    }
  });
  it('he comes out of the archway looking where he is going', () => {
    const s = new Corner(1, 'crescent'), { x, z, a } = s.bull;
    expect(Math.hypot(x + Math.cos(a) - MID.x, z + Math.sin(a) - MID.z)).toBeLessThan(Math.hypot(x - MID.x, z - MID.z));
  });
  it('has nothing standing in a doorway or inside something else', () => {
    const s = new Corner(1, 'crescent'), low = s.pieces.filter((p) => p.y < 0.1);
    for (const h of houses) for (const t of [...low.map((p) => ({ ...p, r: 0.25, model: p.kind as string })), ...fixed]) expect(Math.hypot(t.x - h.spot.x, t.z - h.spot.z), `${t.model} at ${h.id}`).toBeGreaterThan(t.r + 0.6);
    for (const p of low) for (const f of [middle, ...fixed]) expect(Math.hypot(p.x - f.x, p.z - f.z), p.kind).toBeGreaterThan(f.r + 0.15);
  });
  it('keeps him out of the fronts and behind no boards, also when he charges', () => {
    for (let seed = 1; seed < 30; seed++) {
      const s = new Corner(seed, houses[seed % 5]!.id, 1);
      for (let k = 0; k < 900; k++) {
        const a = Math.floor(k / 70) * 2.4 + seed;
        go(s, Math.cos(a), Math.sin(a), { charge: k % 90 < 50, kick: k % 131 === 0, toss: k % 97 === 0 });
        const b = s.bull;
        expect(Number.isFinite(b.x + b.z + b.y)).toBe(true);
        expect(Math.hypot(b.x - MID.x, b.z - MID.z)).toBeLessThan(RING - 1.4);
        for (const h of houses) if (h.boards) { const p = facing(h, b); if (Math.abs(p.along + h.door - h.boards.x) < h.boards.half) expect(p.out, h.id).toBeGreaterThan(h.boards.out + 0.5); }
      }
    }
  });
});

describe('the bandstand', () => {
  it('he walks up the steps and down again, and breaks nothing', () => {
    const s = new Corner(3, 'museum');
    expect(walk(s, { x: 0, z: 0.2 }, 0.3)).toBeLessThan(12);
    expect(s.bull.y).toBeCloseTo(HIGH, 2);
    expect(walk(s, houses[1]!.spot)).toBeLessThan(12);
    expect(s.bull.y).toBe(0);
    expect([left(s.rails as boolean[]), left(s.posts as boolean[])]).toEqual([7, 8]);
  });
  it('on foot nobody gets through the railings, from either side', () => {
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * 6.283;
      if (Math.abs(a - Math.PI / 2) < 0.5) continue;
      const s = new Corner(2, 'crescent');
      for (const p of s.people) p.rest = 1e9;
      Object.assign(s.bull, { x: Math.cos(a) * 3.2, z: Math.sin(a) * 3.2 });
      for (let t = 0; t < 120; t++) {
        go(s, -Math.cos(a), -Math.sin(a));
        // Sliding along it he may find the steps.
        const { x, z } = s.bull;
        if (z > Math.abs(x) * 2) break;
        expect(Math.hypot(x, z), `from ${k}`).toBeGreaterThan(RAIL + 0.3);
      }
      Object.assign(s.bull, { x: 0, z: 0 });
      for (let t = 0; t < 120; t++) { go(s, Math.cos(a), Math.sin(a)); expect(Math.hypot(s.bull.x, s.bull.z), `to ${k}`).toBeLessThan(RAIL); }
      expect(left(s.rails as boolean[])).toBe(7);
    }
  });
  it('a charge goes through a railing and takes a post along', () => {
    const s = new Corner(2, 'crescent'), all = charge(s, -5, 0);
    expect(all).toContain('wood');
    expect(left(s.rails as boolean[])).toBeLessThan(7);
    expect(left(s.posts as boolean[])).toBeLessThan(8);
    // Now that way is open, on foot too.
    Object.assign(s.bull, { x: -3.3, z: 0, mode: 'walk' });
    for (let t = 0; t < 120; t++) go(s, 1, 0);
    expect(s.bull.x).toBeGreaterThan(-1);
  });
  it('a few charges bring the roof down, and then all of it is gone', () => {
    const s = new Corner(2, 'crescent'), all: string[] = [];
    let n = 0;
    while (s.roof.state !== 'gone' && n < 8) { const a = n * 2.2 + 3.14; all.push(...charge(s, Math.cos(a) * 5, Math.sin(a) * 5)); n++; }
    expect(n).toBeGreaterThan(1);
    expect(n).toBeLessThan(5);
    expect(all.filter((e) => e === 'creak')).toHaveLength(1);
    expect(all.filter((e) => e === 'collapse')).toHaveLength(1);
    expect(left(s.posts as boolean[]) + left(s.rails as boolean[])).toBe(0);
  });
  it('a kick breaks it too, and the tuba flies like anything else', () => {
    const s = new Corner(2, 'crescent');
    Object.assign(s.bull, { x: -2.75, z: 0, a: Math.PI });
    go(s, 0, 0, { kick: true });
    for (let k = 0; k < 20; k++) go(s, 0, 0);
    expect(left(s.rails as boolean[])).toBeLessThan(7);
    const t = new Corner(2, 'crescent'), tuba = t.pieces.find((p) => p.kind === 'tuba')!;
    expect(tuba.y).toBe(HIGH);
    Object.assign(t.bull, { x: 0.2, z: -0.3, y: HIGH, a: Math.atan2(tuba.z + 0.3, tuba.x - 0.2) });
    go(t, 0, 0, { toss: true });
    let top = 0;
    for (let k = 0; k < 60; k++) { go(t, 0, 0); top = Math.max(top, tuba.y); }
    expect(top).toBeGreaterThan(2);
  });
  it('a bench in his way goes flying and does not stop him', () => {
    const s = new Corner(2, 'crescent'), bench = s.pieces.find((p) => p.kind === 'bench' && p.x < 0)!, from = { ...bench.home };
    expect(charge(s, from.x * 1.6, from.z * 1.6)).toContain('knock');
    expect(Math.hypot(bench.x - from.x, bench.z - from.z)).toBeGreaterThan(1);
    expect(left(s.rails as boolean[])).toBeLessThan(7);
  });
  it('people land on it, get up and walk away from it', () => {
    for (let seed = 1; seed < 12; seed++) {
      const s = new Corner(seed, 'crescent'), p = s.people[0]!;
      Object.assign(p, { x: 0.5, z: 5, rest: 0 });
      go(s, 0, 0);
      s.send(p, 0, 8, -5 - seed * 0.3);
      for (let k = 0; k < 900; k++) go(s, 0, 0);
      expect(p.doll).toBeNull();
      expect(Math.hypot(p.x, p.z)).toBeGreaterThan(middle.r + 0.2);
    }
  });
  it('is whole again the next time', () => {
    const s = new Corner(5, 'grocery');
    expect([left(s.posts as boolean[]), s.roof.state]).toEqual([8, 'up']);
    expect(POST).toBeGreaterThan(RAIL);
  });
});
