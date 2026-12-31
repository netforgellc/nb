import { describe, expect, it } from 'vitest';
import { money } from '../src/receipt';
import { STUFF, TOUGH } from '../src/room';
import { IDLE, STEP, type Event } from '../src/sim';
import { clean, open, visited } from '../src/stars';
import { ALOFT, LEAVE, PIANO_HITS, ROLLER_HITS, worthOf, Yard, type Show } from '../src/yard';
import { CLUMSY, play, SHARP } from './bot';

const wait = (s: Yard, t: number, input = IDLE) => { const out: Event[] = []; for (let k = 0; k < t / STEP; k++) { s.step(input); out.push(...s.events); s.events.length = 0; } return out; };
const ready = (seed = 1) => { const s = new Yard(seed); wait(s, 9); return s; };
/** Breaks standing china until the next delivery is on its way. */
const wreck = (s: Yard) => { const n = s.deliveries; for (const p of [...s.pieces]) { if (s.deliveries > n) break; if (p.state === 'still' && !TOUGH.has(p.kind)) { (s as unknown as { smash(p: unknown): void }).smash(p); if (s.whole() < 100) wait(s, STEP); } } return wait(s, 9); };
const clear = (s: Yard) => { s.pieces.length = 0; s.shelves.forEach((q) => (q.down = true)); s.tables.forEach((t) => (t.down = true)); s.plates.length = 0; s.shows.length = 0; (s as unknown as { grid: Map<number, unknown> }).grid.clear(); (s as unknown as { size: number }).size = 1e9; };
const show = (s: Yard, type: Show['type'], hits: number): Show => { const o: Show = { type, x: 0, z: 0, a: 0, r: 0.9, h: 2, hits, rest: 0, worth: 1, vx: 0, vz: 0, swing: 0, way: 1, arm: 0, jolt: 0 }; s.shows.push(o); return o; };
const charge = (s: Yard, x: number, z: number, a: number) => { Object.assign(s.bull, { x, z, a, vx: 0, vz: 0, mode: 'walk' }); return [...wait(s, 0.9, { ...IDLE, charge: true }), ...wait(s, 1)]; };

describe('deliveries', () => {
  it('start by themselves and stand clear of each other', () => {
    for (let seed = 1; seed < 13; seed++) {
      const s = ready(seed);
      expect(s.deliveries).toBe(1);
      expect(s.whole()).toBeGreaterThan(120);
      for (const p of s.pieces) expect([Math.abs(p.x) < 12, Math.abs(p.z) < 7.5, p.state]).toEqual([true, true, 'still']);
      const solid = [...s.tables.filter((t) => !t.down), ...s.shelves.filter((q) => !q.down).map((q) => ({ x: q.x, z: q.z, r: 0.4 }))];
      solid.forEach((a, i) => solid.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(a.r + b.r)));
    }
  });
  it('come again once two thirds are broken, and cost more each time', () => {
    const s = ready();
    wreck(s);
    expect(s.deliveries).toBe(2);
    expect(worthOf(2)).toBeGreaterThan(worthOf(1));
    expect(s.pieces.some((p) => p.worth === worthOf(2))).toBe(true);
  });
  it('bring all four showpieces before any comes twice, in an order that differs', () => {
    const orders = new Set<string>();
    for (let seed = 1; seed < 9; seed++) {
      const s = ready(seed), seen: string[] = [];
      for (let k = 0; k < 4; k++) { wreck(s); seen.push(s.title); s.shows.length = s.plates.length = 0; }
      expect(new Set(seen).size).toBe(4);
      orders.add(seen.join());
    }
    expect(orders.size).toBeGreaterThan(3);
  });
  it('tip their racks over from the narrow end too', () => {
    const s = ready();
    const i = s.shelves.findIndex((q) => !q.down), q = s.shelves[i]!;
    for (const o of s.shelves) if (o !== q) o.down = true;
    s.tables.forEach((t) => (t.down = true));
    charge(s, q.x + 0.05, q.z + 3.4 * (q.z > 0 ? -1 : 1), q.z > 0 ? Math.PI / 2 : -Math.PI / 2);
    wait(s, 2);
    expect(q.down).toBe(true);
  });
  it('can be called with the bell, until the yard is full', () => {
    const s = ready();
    const hit = charge(s, 3, -4, -Math.PI / 2);
    expect(hit.some((e) => e.type === 'bell')).toBe(true);
    expect(s.deliveries).toBe(2);
    let full = false;
    for (let k = 0; k < 12 && !full; k++) { wait(s, 9); clearWay(s); full = charge(s, 3, -4, -Math.PI / 2).some((e) => e.type === 'full'); }
    expect(full).toBe(true);
    expect(s.whole()).toBeLessThan(900);
  });
  it('hang crates on balloons that only a toss reaches, for ten times the price', () => {
    const s = ready();
    clear(s);
    const call = s as unknown as { place(...a: unknown[]): (typeof s.pieces)[number] };
    const c = call.place('crate', 4, ALOFT, 0, null), cup = call.place('stool', 0.9, 0, 0, null);
    c.worth = 10;
    charge(s, -1, 0, 0);
    expect(c.state).toBe('still');
    Object.assign(cup, { x: 0.9, z: 0, y: 0, state: 'still', home: { x: 0.9, y: 0, z: 0 } });
    (s as unknown as { enter(p: unknown): void }).enter(cup);
    Object.assign(s.bull, { x: 0, z: 0, a: 0, vx: 0, vz: 0, mode: 'walk' });
    wait(s, STEP, { ...IDLE, toss: true });
    wait(s, 2);
    expect(c.state).toBe('gone');
    expect(s.counts.crate!.cost).toBeGreaterThanOrEqual(STUFF.crate.price * 10);
  });
});
const clearWay = (s: Yard) => { for (const p of s.pieces) if (p.x > 1 && p.x < 5 && p.z < -2 && p.y < 2 && p.state === 'still') { p.z += 5; } for (const t of s.tables) if (t.x > 1 && t.x < 5 && t.z < -2) t.down = true; for (const q of s.shelves) if (q.x > 1 && q.x < 5 && q.z < -1) q.down = true; s.shows = s.shows.filter((o) => !(o.x > 1 && o.x < 5 && o.z < -2)); s.plates.length = 0; };

describe('showpieces', () => {
  it('the piano pours out cups at each hit and bursts at the last', () => {
    const s = ready();
    clear(s);
    const p = show(s, 'piano', PIANO_HITS);
    for (let k = 0; k < PIANO_HITS; k++) { const e = charge(s, p.x - 3, p.z, 0); expect(e.filter((x) => x.type === 'notes').length).toBe(1); wait(s, 1); if (p.x > 5) p.x = 0; }
    expect(s.shows.length).toBe(0);
    expect(s.counts.piano!.n).toBe(1);
    expect(s.counts.teaset!.n).toBeGreaterThan(40);
  });
  it('the chandelier swings round, breaks what stands around it, and drops', () => {
    const s = ready();
    clear(s);
    show(s, 'chandelier', 1).r = 0.5;
    const call = s as unknown as { place(...a: unknown[]): (typeof s.pieces)[number] };
    for (let k = 0; k < 12; k++) call.place('vase', Math.cos(k / 2) * 2.4, 0.8, Math.sin(k / 2) * 2.4, null);
    charge(s, -3.5, 0, 0);
    wait(s, 4);
    expect(s.shows.length).toBe(0);
    expect(s.counts.chandelier!.n).toBe(1);
    expect(s.counts.vase!.n).toBeGreaterThan(9);
  });
  it('the elephant rolls where it is charged, and stays inside the walls', () => {
    const s = ready();
    clear(s);
    const e = show(s, 'roller', ROLLER_HITS);
    charge(s, -3, 0, 0);
    expect(e.x).toBeGreaterThan(3);
    for (const a of [0.4, 2, -1]) {
      Object.assign(e, { x: 0, z: 0, vx: 0, vz: 0 });
      expect(s.counts.roller).toBeUndefined();
      charge(s, -3 * Math.cos(a), -3 * Math.sin(a), a);
      wait(s, 3);
      expect(Math.abs(e.x)).toBeLessThan(12);
      expect(Math.abs(e.z)).toBeLessThan(7.5);
    }
    expect(s.counts.roller!.n).toBe(1);
  });
  it('one giant plate takes the whole row along', () => {
    let rows = 0;
    for (let seed = 1; seed < 30 && rows < 5; seed++) {
      const s = ready(seed);
      wreck(s);
      if (!s.title.includes('giant plates')) continue;
      rows++;
      const n = s.plates.length;
      expect(n).toBeGreaterThan(11);
      (s as unknown as { size: number }).size = 1e9;
      const first = s.plates[0]!;
      Object.assign(s.bull, { x: 0, z: 2, mode: 'walk' });
      (s as unknown as { tip(p: unknown, x: number, z: number): void }).tip(first, Math.cos(first.a), Math.sin(first.a));
      wait(s, 12);
      expect(s.counts.giantplate!.n).toBeGreaterThan(n - 3);
    }
    expect(rows).toBeGreaterThan(2);
  });
});

describe('a visit', () => {
  it('ends when he walks into the gate, and not when he charges at it', () => {
    const s = ready();
    clear(s);
    charge(s, 0, -3, -Math.PI / 2);
    expect(s.over).toBe(false);
    const e = wait(s, 3, { ...IDLE, z: -1 });
    expect(s.over).toBe(true);
    expect(e.at(-1)!.type).toBe('done');
    expect(LEAVE).toBeGreaterThan(0.5);
  });
  it('never fills up or runs dry, for a good and a clumsy player', () => {
    for (const style of [SHARP, CLUMSY]) for (let seed = 1; seed < 4; seed++) {
      const s = ready(seed);
      play(s, style, 200);
      expect(s.deliveries).toBeGreaterThan(6);
      expect(s.whole()).toBeLessThan(520);
      expect(s.pieces.length).toBeLessThan(1600);
      expect(s.over).toBe(false);
    }
  }, 30000);
  it('keeps its records, and opens with the first bill from the front shop', () => {
    let saved = clean(null);
    expect(open(saved, 'yard')).toBe(false);
    expect(open(clean({ front: { bill: 10 } }), 'yard')).toBe(true);
    saved = visited(visited(saved, { best: 50, bill: 900.5, deliveries: 3 }), { best: 20, bill: 1000, deliveries: 2 });
    expect(clean(JSON.parse(JSON.stringify(saved))).yard).toEqual({ bill: 1000, combo: 50, deliveries: 3 });
  });
  it('shortens a bill of billions', () => { expect(money(1234567890)).toBe('$1.234 billion'); expect(money(999999999)).toBe('$999,999,999'); });
});
