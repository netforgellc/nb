import { describe, expect, it } from 'vitest';
import { DEEP, Heaps } from '../src/heaps';
import { YARD } from '../src/room';
import { IDLE, STEP } from '../src/sim';
import { Shards, stretches } from '../src/shards';
import { BROOM, Yard } from '../src/yard';
import { play, SHARP } from './bot';

const litter = (max: number) => new Shards(max, YARD.w, YARD.d, () => 0, new Heaps(YARD));
const middle = (s: Shards) => { let n = 0; for (let i = 0; i < s.used; i++) if (s.look[i * 3 + 2]! > 0.02 && Math.min(12 - Math.abs(s.pos[i * 3]!), 7.5 - Math.abs(s.pos[i * 3 + 2]!)) > DEEP) n++; return n; };
/** The camera follows him and shows part of the yard. */
const onScreen = (y: Yard, x: number) => Math.abs(x - y.bull.x) < 8;
/** What view.ts does with the wreckage each frame. */
const tidy = (y: Yard, s: Shards) => {
  const c = y.sweeper;
  if (c) s.sweep(c.x + Math.cos(c.a) * 0.85, c.z + Math.sin(c.a) * 0.85, Math.cos(c.a), Math.sin(c.a), BROOM);
  for (const e of y.events) if (e.type === 'break') s.burst(e, 1);
  s.step(STEP);
  s.thin((x) => onScreen(y, x));
  s.changed.length = 0;
};

describe('the wreckage in the yard', () => {
  it.each([1500, 5000, 9000])('never vanishes or jumps in view, however much there is (%i)', (max) => {
    const y = new Yard(4), s = litter(max), step = y.step.bind(y), was = new Float32Array(max * 4);
    let jumps = 0, seen = 0;
    y.step = (input, dt) => {
      for (let i = 0; i < s.used; i++) was.set([s.pos[i * 3]!, s.pos[i * 3 + 1]!, s.pos[i * 3 + 2]!, s.look[i * 3 + 2]!], i * 4);
      const n = s.used;
      step(input, dt);
      tidy(y, s);
      for (let i = 0; i < n; i++) {
        const size = was[i * 4 + 3]!, far = Math.hypot(s.pos[i * 3]! - was[i * 4]!, s.pos[i * 3 + 1]! - was[i * 4 + 1]!, s.pos[i * 3 + 2]! - was[i * 4 + 2]!);
        if (size <= 0.02 || !onScreen(y, was[i * 4]!) || !onScreen(y, s.pos[i * 3]!)) continue;
        seen++;
        // Any loss of size counts, unless the heap is over it.
        const a = i * 3, top = s.pos[a + 1]! + size * 0.6;
        if (far > 0.8 || (s.look[i * 3 + 2]! < size && top > s.heaps!.height(s.pos[a]!, s.pos[a + 2]!) - 0.03)) jumps++;
      }
    };
    for (let k = 0; k < 90; k++) y.step(IDLE);
    play(y, SHARP, 240);
    expect(y.deliveries).toBeGreaterThan(8);
    expect(seen).toBeGreaterThan(1e6);
    expect(jumps).toBe(0);
  }, 60000);
  it('is about halved in the middle by the sweeper, and ends up at the walls', () => {
    const y = new Yard(2), s = litter(9000);
    for (let k = 0; k < 540; k++) y.step(IDLE);
    y.events.length = 0;
    for (let k = 0; k < 3000; k++) s.add(Math.random() * 20 - 10, 0.5, Math.random() * 11 - 5.5, 0, 0, 0, 0.1, 1, 0.5);
    for (let k = 0; k < 120; k++) { s.step(STEP); s.changed.length = 0; }
    const before = middle(s);
    (y as unknown as { deliver(): void }).deliver();
    expect(y.sweeper).not.toBeNull();
    let t = 0;
    while (y.sweeper && t < 12) { y.events.length = 0; y.step(IDLE); t += STEP; tidy(y, s); }
    expect(t).toBeLessThan(6);
    for (let k = 0; k < 240; k++) { s.step(STEP); s.changed.length = 0; }
    expect(middle(s) / before).toBeGreaterThan(0.35);
    expect(middle(s) / before).toBeLessThan(0.65);
    expect(s.heaps!.total).toBeGreaterThan(before * 0.35);
  });
  it('leaves the gateway free', () => {
    const h = new Heaps(YARD);
    for (let k = 0; k < 40000; k++) { const p = h.spot(Math.random() * 20 - 10, Math.random() * 12 - 6); expect(Math.abs(p.x)).toBeLessThan(12); expect(Math.abs(p.z)).toBeLessThan(7.5); h.add(p.x, p.z); }
    for (let x = -1.9; x < 3.2; x += 0.2) expect(h.height(x, -7.4)).toBe(0);
    expect(h.height(-8, -7.4)).toBeGreaterThan(0.4);
    expect(h.height(0, 0)).toBe(0);
  });
});
describe('the sweeper', () => {
  it('goes to pieces when he charges into it, and that costs something', () => {
    const y = new Yard(2);
    for (let k = 0; k < 540; k++) y.step(IDLE);
    (y as unknown as { deliver(): void }).deliver();
    const s = y.sweeper!;
    Object.assign(s, { x: 0, z: 0, way: [{ x: 0, z: 5 }] });
    Object.assign(y.bull, { x: -0.9, z: 0.1, a: 0, vx: 11, vz: 0, mode: 'run', run: 0.3, power: 1 });
    for (let k = 0; k < 20; k++) y.step(IDLE);
    expect(y.sweeper).toBeNull();
    expect(y.counts.broom!.n).toBe(1);
  });
});
describe('what goes to the graphics card', () => {
  it.each([5000, 9000])('covers every change and never runs past the end (%i)', (max) => {
    for (const changed of [[max - 1], [0], [3, 130, 131, 700, max - 2], Array.from({ length: max }, (_, i) => i)]) {
      const out = stretches(changed, max);
      for (const i of changed) expect(out.some(([at, n]) => i >= at && i < at + n)).toBe(true);
      for (const [at, n] of out) expect(at + n).toBeLessThanOrEqual(max);
    }
  });
});
