import { beforeAll, describe, expect, it } from 'vitest';
import { fresh } from '../src/campaign';
import { makeCoast } from '../src/coast';
import { makeOil } from '../src/oil';
import { IDLE, Sim, STEP, type Foe } from '../src/sim';
import { flat, type Spot } from '../src/util';
import type { Zone } from '../src/zone';

let zone: Zone;
beforeAll(() => {
  zone = makeOil(1);
}, 60000);
const run = (s: Sim, sec: number, each?: () => void) => {
  for (let i = 0; i < sec / STEP; i++) {
    each?.();
    s.step(IDLE);
  }
};
/** Holds the helicopter in the air at a spot. */
const hover = (s: Sim, p: Spot) => Object.assign(s.me, { x: p.x, z: p.z, y: s.land.top(p.x, p.z) + 14, vx: 0, vy: 0, vz: 0, state: 'flying', hp: 100 });
const lamps = (s: Sim) => s.foes.filter((f) => f.kind === 'light');
/** Alone with one searchlight. */
const alone = (): { s: Sim; f: Foe; at: Spot } => {
  const s = new Sim(zone);
  const f = lamps(s)[0];
  for (const o of s.foes) if (o !== f && o.kind !== 'power') s.quiet(o);
  // Somewhere it can see
  for (let a = 0; a < 6.28; a += 0.3) {
    const at = { x: f.x + Math.sin(a) * 45, z: f.z + Math.cos(a) * 45 };
    if (s.land.clear({ x: f.x, y: f.y + 4.85, z: f.z }, { ...at, y: s.land.top(at.x, at.z) + 14 })) return { s, f, at };
  }
  throw new Error('no view');
};

describe('searchlights', () => {
  it('stand in every base of the oil fields and nowhere by day', () => {
    const s = new Sim(zone);
    for (const k of ['base', 'refinery', 'field', 'power', 'depot']) zone.sites.forEach((q, i) => q.kind === k && expect(lamps(s).filter((f) => f.site === i).length, q.name).toBeGreaterThan(0));
    expect(new Sim(makeCoast(2)).lights).toBeNull();
  }, 30000);
  it('find you, raise the alarm, and lose you when the lamp is shot', () => {
    const { s, f, at } = alone();
    s.lights!.beams.find((b) => b.f === f)!.spot = { ...at };
    run(s, 1.5, () => hover(s, at));
    expect(s.lights!.holder?.f).toBe(f);
    expect(s.lights!.lit).toBeGreaterThan(0.9);
    expect(s.net!.watch[f.site].on).toBe(true);
    s.strike(f, 999);
    run(s, 2, () => hover(s, at));
    expect(s.lights!.holder).toBeNull();
    expect(s.lights!.lit).toBeLessThan(0.05);
  });
  it('lose you when you fly off fast enough', () => {
    const { s, f, at } = alone();
    s.lights!.beams.find((b) => b.f === f)!.spot = { ...at };
    run(s, 1, () => hover(s, at));
    expect(s.lights!.holder).not.toBeNull();
    let d = 45;
    const a = Math.atan2(at.x - f.x, at.z - f.z);
    run(s, 4, () => {
      d += 38 * STEP;
      hover(s, { x: f.x + Math.sin(a) * d, z: f.z + Math.cos(a) * d });
    });
    expect(s.lights!.holder).toBeNull();
  });
  it('go out with their own power station and not with the other', () => {
    const s = new Sim(zone);
    const plants = s.net!.parts.filter((p) => p.role === 'power');
    expect(plants.length).toBe(2);
    const count = () => {
      run(s, 0.05);
      return lamps(s).filter((f) => s.net!.powered(f.site)).length;
    };
    const all = count();
    s.strike(plants[0].foes[0], 1e6);
    const half = count();
    expect(half).toBeLessThan(all);
    expect(half).toBeGreaterThan(0);
    expect(s.net!.power).toBe(true);
    s.strike(plants[1].foes[0], 1e6);
    expect(count()).toBe(0);
    expect(s.net!.power).toBe(false);
  });
});

describe('patrol helicopters', () => {
  it('fly their rounds and keep going', () => {
    const s = new Sim(zone);
    const l = s.foes.filter((f) => f.rounds);
    expect(l.length).toBe(2);
    const from = l.map((f) => ({ x: f.x, z: f.z }));
    s.peace = true;
    run(s, 40);
    l.forEach((f, i) => {
      expect(f.alive).toBe(true);
      expect(flat(f, from[i])).toBeGreaterThan(150);
      expect(f.y).toBeGreaterThan(s.land.top(f.x, f.z) + 2);
      // The light stays under it
      expect(flat(s.lights!.beams.find((b) => b.f === f)!.spot, f)).toBeLessThan(45);
    });
  });
  it('come after you when they see you', () => {
    const s = new Sim(zone, undefined, fresh('x', 'oil'));
    const f = s.foes.find((q) => q.rounds)!;
    for (const o of s.foes) if (!o.rounds && o.kind !== 'command') s.quiet(o);
    const at = { x: f.x + 40, z: f.z };
    run(s, 4, () => hover(s, at));
    expect(f.mode).toBe('fight');
  });
  it('go home for good once no command post is left', () => {
    const s = new Sim(zone);
    s.peace = true;
    for (const p of s.net!.parts) if (p.role === 'command') for (const f of p.foes) s.strike(f, 1e6);
    run(s, 120);
    expect(s.foes.some((f) => f.rounds && f.alive)).toBe(false);
  }, 30000);
});
