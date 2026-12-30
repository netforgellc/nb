// Bringing people home: they get out one by one and find a place of their own.
import { describe, expect, it } from 'vitest';
import { EXPLORE } from '../src/campaign';
import { makeCanyon } from '../src/canyon';
import { makeCoast } from '../src/coast';
import { makeDelta } from '../src/delta';
import { makeOil } from '../src/oil';
import { IDLE, Sim, STAY, STEP, type Airman } from '../src/sim';
import { flat } from '../src/util';

const seen = (a: Airman) => a.state === 'home' && a.t >= 0 && a.t <= STAY;
function run(s: Sim, sec: number, each = () => {}): void {
  for (let t = 0; t < sec; t += STEP) {
    s.step(IDLE);
    s.events.length = 0;
    each();
  }
}
/** Lands with this many aboard, on top of whoever was brought before. */
function bring(s: Sim, n: number): void {
  for (let i = 0; i < n; i++) s.crew.push({ x: 0, y: 0, z: 0, state: 'aboard', t: 0, yaw: 0, moving: 0 });
  Object.assign(s.me, { x: s.home.x, z: s.home.z, y: s.land.floor(s.home.x, s.home.z) + 1.6, vx: 0, vz: 0, vy: 0, state: 'parked' });
}

describe('unloading at the base', () => {
  for (const [name, make] of [['coast', makeCoast], ['canyon', makeCanyon], ['delta', makeDelta], ['oil', makeOil]] as const)
    it(`${name}: nobody stands in anybody else, on the way or afterwards`, () => {
      const s = new Sim(make(2), EXPLORE);
      s.peace = true;
      s.crew.length = 0;
      let close = 99;
      const measure = () => {
        const l = s.crew.filter(seen);
        l.forEach((a, i) => l.slice(i + 1).forEach((b) => (close = Math.min(close, flat(a, b)))));
      };
      bring(s, 6);
      run(s, 13, measure);
      expect(s.crew.filter(seen).length).toBe(6);
      // They wait while you are there, so the next load needs places of its own
      bring(s, 4);
      run(s, 19, measure);
      expect(s.crew.filter(seen).length).toBe(10);
      // Twice as far apart as a man is wide
      expect(close).toBeGreaterThan(1);
      // All of them got there, and nobody is still under the rotor
      expect(s.crew.every((a) => a.moving === 0 && flat(a, s.home) > 12)).toBe(true);
      Object.assign(s.me, { x: s.home.x + 150, y: 60, state: 'flying' });
      run(s, 1);
      expect(s.crew.some(seen)).toBe(false);
    }, 30000);
});
