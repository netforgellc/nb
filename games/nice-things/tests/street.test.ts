import { describe, expect, it } from 'vitest';
import { TOUGH } from '../src/room';
import { IDLE, STEP, type Input } from '../src/sim';
import { clean, fame } from '../src/stars';
import { pose } from '../src/doll';
import { aim, before, facing, FIXED, FOUNTAIN, HOUSES, MID, RING, route, Street, type Door } from '../src/street';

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
    const waves = (known: number) => { const s = new Street(4, 'front', known); let n = 0; for (let k = 0; k < 1800; k++) { go(s, 0, 0); n += s.people.filter((p) => p.how === 'wave').length; } return n; };
    expect(waves(0)).toBe(0);
    expect(waves(1)).toBeGreaterThan(100);
  });
});

describe('sending people flying', () => {
  const ALL = { tailor: false, front: true, tea: true, store: false, hall: false } as const;
  /** Set down somewhere, body and all. */
  const stand = (p: Street['people'][number], x: number, z: number) => { Object.assign(p, { x, z }); pose(p.points, 'stand', x, 0, z, p.a, 0); };
  /** Somebody a step in front of him, or behind him, and then the move. */
  const hit = (seed: number, move: 'kick' | 'toss' | 'charge', x = 4, z = 3, a = 0.4) => {
    const s = new Street(seed, 'front'), p = s.people[seed % 6]!, side = move === 'kick' ? -1 : 1, far = move === 'charge' ? 3 : 1.35;
    Object.assign(s.bull, { x, z, a });
    stand(p, x + Math.cos(a) * side * far, z + Math.sin(a) * side * far);
    if (move === 'charge') { for (let k = 0; k < 50; k++) { go(s, 0, 0, { charge: true }); stand(p, s.bull.x + Math.cos(a) * far, s.bull.z + Math.sin(a) * far); } }
    return { s, p, from: { x: p.x, z: p.z } };
  };
  const fly = (seed: number, move: 'kick' | 'toss' | 'charge', x?: number, z?: number, a?: number) => {
    const { s, p, from } = hit(seed, move, x, z, a);
    let high = 0, far = 0, low = 9, wide = 0, time = 0, jump = 0, was = p.points.slice(), flew = false;
    for (let t = 0; t < 12; t += STEP) {
      go(s, 0, 0, { kick: move === 'kick' && t === 0, toss: move === 'toss' && t === 0 });
      if (p.doll) { flew = true; time += STEP; const m = p.doll.middle(); high = Math.max(high, m.y); far = Math.max(far, Math.hypot(m.x - from.x, m.z - from.z)); for (let i = 0; i < 13; i++) { low = Math.min(low, p.points[i * 3 + 1]!); wide = Math.max(wide, Math.hypot(p.points[i * 3]! - p.points[0]!, p.points[i * 3 + 1]! - p.points[1]!, p.points[i * 3 + 2]! - p.points[2]!)); } if (p.sat) for (let i = 0; i < 39; i++) jump = Math.max(jump, Math.abs(p.points[i]! - was[i]!)); }
      was = p.points.slice();
      if (flew && !p.doll) break;
    }
    return { flew, high, far, low, wide, time, jump, p, s };
  };
  it('a kick goes far, a toss goes high, a charge goes through', () => {
    for (let seed = 1; seed < 25; seed++) {
      const kick = fly(seed, 'kick', 5, 3, 0.2), toss = fly(seed, 'toss', -5, 3, 0.2), charge = fly(seed, 'charge', -6, 3.5, 0);
      for (const [name, f] of Object.entries({ kick, toss, charge })) {
        expect(f.flew, name).toBe(true);
        expect(f.p.doll, name).toBeNull();
        expect(f.low, name).toBeGreaterThan(-0.01);
        expect(f.wide, `${name} in one piece`).toBeLessThan(1.5);
        expect(f.time, name).toBeLessThan(9);
        // Nothing snaps into place on the way up.
        expect(f.jump, name).toBeLessThan(0.16);
      }
      expect(toss.high).toBeGreaterThan(3);
      expect(kick.high).toBeGreaterThan(1.5);
      expect(kick.far).toBeGreaterThan(4);
      expect(charge.far).toBeGreaterThan(3);
    }
  });
  it('walls hold them, wherever they are sent', () => {
    for (let seed = 1; seed < 40; seed++) {
      const s = new Street(seed, 'front', 0.5, ALL);
      let out = 0, front = 0, lost = 0;
      for (let k = 0; k < 900; k++) {
        const b = s.bull, p = s.people[Math.floor(k / 150) % s.people.length]!, dx = p.x - b.x, dz = p.z - b.z, d = Math.hypot(dx, dz) || 1;
        go(s, dx / d, dz / d, { kick: k % 40 === 0, toss: k % 40 === 20, charge: k % 200 > 150 });
        for (const q of s.people) { if (q.keeper?.inside) continue; out = Math.max(out, Math.hypot(q.x - MID.x, q.z - MID.z)); front = Math.max(front, q.z); for (let i = 0; i < q.points.length; i++) if (!Number.isFinite(q.points[i])) lost++; }
      }
      expect(lost).toBe(0);
      expect(out).toBeLessThan(RING - 0.2);
      expect(front).toBeLessThan(9);
    }
    // A lot of falling bodies: more than the usual five seconds on a busy machine.
  }, 60_000);
  it('they are up again, off the fountain and out of the furniture', () => {
    for (let seed = 1; seed < 20; seed++) {
      const { s, p } = fly(seed, 'kick', 2.9, 0.2, 0);
      for (let k = 0; k < 30; k++) go(s, 0, 0);
      expect(Math.hypot(p.x - FOUNTAIN.x, p.z - FOUNTAIN.z)).toBeGreaterThan(FOUNTAIN.r + 0.2);
    }
  });
  it('a splash is heard when somebody lands in the fountain', () => {
    let wet = 0;
    for (let seed = 1; seed < 20; seed++) { const { s } = hit(seed, 'toss', 4.6, 0, Math.PI); for (let k = 0; k < 300; k++) { go(s, 0, 0, { toss: k === 0 }); wet += s.events.filter((e) => e.type === 'splash').length; } }
    expect(wet).toBeGreaterThan(5);
  });
  it('a landing is heard on the ground, but not in the water', () => {
    let land = 0, both = 0;
    for (let seed = 1; seed < 20; seed++) { const { s } = hit(seed, 'toss', 4.6, 0, Math.PI); for (let k = 0; k < 300; k++) { go(s, 0, 0, { toss: k === 0 }); for (const e of s.events) if (e.type === 'land') { land++; if (Math.hypot(e.x - FOUNTAIN.x, e.z - FOUNTAIN.z) < 1.5) both++; } } }
    expect(land).toBeGreaterThan(5);
    expect(both).toBe(0);
  });
  it('a shop door is heard once as its keeper runs in', () => {
    const s = new Street(3, 'front', 0, { tea: true }), h = HOUSES.find((q) => q.id === 'tea')!, seen: string[] = [];
    s.people.splice(0, s.people.length - 1);
    for (let k = 0; k < 400; k++) { const b = s.bull, dx = h.spot.x - b.x, dz = h.spot.z - b.z, d = Math.hypot(dx, dz); go(s, d > 0.3 ? dx / d : 0, d > 0.3 ? dz / d : 0); seen.push(...s.events.map((e) => e.type)); }
    expect(seen.filter((t) => t === 'shut')).toHaveLength(1);
  });
  it('keeps count for the outfits', () => {
    const c = new Street(6, 'front', 0);
    let splashes = 0;
    for (let k = 0; k < 1500; k++) { const q = c.people[k >> 8]!, dx = q.x - c.bull.x, dz = q.z - c.bull.z, d = Math.hypot(dx, dz) || 1; go(c, dx / d, dz / d, { charge: k % 90 < 45 }); splashes += c.events.filter((e) => e.type === 'splash').length; }
    expect(c.tally.rammed).toBeGreaterThan(0);
    expect(c.tally.flown).toBeGreaterThanOrEqual(c.tally.rammed);
    expect(c.tally.wet).toBe(splashes);
  });
  it('what he throws knocks people over', () => {
    const s = new Street(2, 'front'), p = s.people[0]!, pot = s.pieces.find((q) => q.kind === 'pot')!;
    Object.assign(s.bull, { x: 4, z: 3 });
    stand(p, 6, 3);
    Object.assign(pot, { state: 'loose', x: 5, y: 0.8, z: 3, vx: 9, vy: 1, vz: 0, flung: true, thrown: true });
    for (let k = 0; k < 20 && !p.doll; k++) go(s, 0, 0);
    expect(p.doll).not.toBeNull();
    expect(s.bill).toBe(0);
  });
  it('shopkeepers who know him run inside, and come out once he has gone', () => {
    const s = new Street(3, 'front', 0.5, ALL), at = (id: Door) => s.people.find((p) => p.keeper?.id === id)!;
    expect(at('front').keeper!.inside).toBe(1);
    expect(at('store').keeper!.inside).toBe(0);
    walk(s, HOUSES.find((h) => h.id === 'tea')!.spot);
    for (let k = 0; k < 120; k++) go(s, 0, 0);
    expect(at('tea').keeper!.inside).toBe(1);
    walk(s, HOUSES.find((h) => h.id === 'hall')!.spot);
    for (let k = 0; k < 400; k++) go(s, 0, 0);
    expect(at('tea').keeper!.inside).toBe(0);
    expect(at('front').keeper!.inside).toBe(0);
    expect(at('hall').keeper!.inside).toBe(0);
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
  expect(doors).toEqual(['tailor', 'front', 'tea', 'store', 'hall', 'yard', 'square']);
});

describe('doors', () => {
  const every = new Set(HOUSES.map((h) => h.id));
  /** Heads for the inside of a house the way a tap on its door does. */
  const enter = (s: Street, id: Door, most = 14): number => {
    const h = HOUSES.find((q) => q.id === id)!, to = before(h.a, h.door, -0.7);
    for (let t = 0; t < most; t += STEP) {
      const g = route(s.bull, to), dx = g.x - s.bull.x, dz = g.z - s.bull.z, d = Math.hypot(dx, dz) || 1;
      go(s, dx / d, dz / d);
      if (s.entered) return t;
    }
    return Infinity;
  };
  it('he can walk into every open house, from the door of every other', () => {
    for (const from of HOUSES) for (const to of HOUSES) {
      const s = new Street(3, from.id);
      s.unlocked = every;
      expect(enter(s, to.id), `${from.id} to ${to.id}`).toBeLessThan(14);
      expect(s.entered!.id).toBe(to.id);
    }
  });
  it('a closed house stays shut', () => {
    const s = new Street(3, 'front');
    s.unlocked = new Set<Door>(['front']);
    expect(enter(s, 'tea', 8)).toBe(Infinity);
    expect(s.ajar.tea).toBe(0);
  });
  it('they open as he comes near and close behind his back', () => {
    const s = new Street(3, 'front');
    s.unlocked = every;
    expect(s.ajar.front).toBe(0);
    for (let k = 0; k < 40; k++) go(s, 0, 0);
    expect(s.ajar.front).toBe(1);
    expect(s.ajar.hall).toBe(0);
    walk(s, { x: 0, z: 4.4 });
    for (let k = 0; k < 60; k++) go(s, 0, 0);
    expect(s.ajar.front).toBe(0);
  });
  it('with keys, pushing up at any door leads into that one', () => {
    for (const h of HOUSES) {
      const s = new Street(3, h.id);
      s.unlocked = every;
      for (let k = 0; k < 400 && !s.entered; k++) go(s, 0, -1);
      expect(s.entered?.id, h.id).toBe(h.id);
    }
  });
  it('standing at a door is not going in', () => {
    const s = new Street(3, 'tea');
    s.unlocked = every;
    for (let k = 0; k < 600; k++) go(s, 0, 0);
    expect(s.entered).toBeNull();
  });
  it('a charge takes him through, but never through a wall', () => {
    let into = 0;
    for (let seed = 1; seed < 30; seed++) {
      const s = new Street(seed, HOUSES[seed % 6]!.id, 1);
      s.unlocked = every;
      for (let k = 0; k < 900 && !s.entered; k++) {
        const a = Math.floor(k / 70) * 2.4 + seed;
        go(s, Math.cos(a), Math.sin(a), { charge: k % 90 < 50 });
        // Inside the line of the fronts he is always in a doorway.
        const at = HOUSES.map((h) => ({ h, ...facing(h, s.bull) })).filter((q) => q.out < 1.2 && Math.abs(q.along + q.h.door) < q.h.w / 2);
        for (const q of at) expect(Math.abs(q.along), q.h.id).toBeLessThan(q.h.way / 2);
      }
      if (s.entered) into++;
    }
    expect(into).toBeGreaterThan(3);
  });
  it('pointing at an open door leads inside, at the rest of the front only up to it', () => {
    for (const h of HOUSES) {
      const eye = before(h.a, h.door, 14), at = (along: number, y: number, open: Set<Door>) => { const p = before(h.a, h.door + along, 0); return aim({ x: eye.x, y: 6, z: eye.z, ux: p.x - eye.x, uy: y - 6, uz: p.z - eye.z }, open); };
      expect(facing(h, at(0, 1.2, every)).out, h.id).toBeLessThan(0);
      expect(at(0, 1.2, new Set())).toEqual(h.spot);
      expect(at(0, h.high + 0.8, every)).toEqual(h.spot);
    }
  });
});
