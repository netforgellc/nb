import { describe, expect, it } from 'vitest';
import { CORE, Ground } from '../src/ground';
import { Sim, cores, still } from '../src/sim';

const run = (s: Sim, sec: number, by = still(), dt = 1 / 60) => { for (let t = 0; t < sec; t += dt) s.step(dt, by); };
const site = () => new Sim(new Ground(1, true));

describe('ship', () => {
  it('flies the way it is aimed, in all eight directions', () => {
    for (let k = 0; k < 8; k++) {
      const s = site(), yaw = k * Math.PI / 4, x = s.ship.x, z = s.ship.z;
      run(s, 1.5, { ...still(), yaw, ahead: 1 });
      const d = Math.hypot(s.ship.x - x, s.ship.z - z);
      expect(d).toBeGreaterThan(15);
      expect((s.ship.x - x) / d).toBeCloseTo(-Math.sin(yaw), 1);
      expect((s.ship.z - z) / d).toBeCloseTo(-Math.cos(yaw), 1);
    }
  });

  it('starts with stained rock in view, on a phone too', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const s = new Sim(new Ground(seed));
      let best = 0;
      for (let a = -0.3; a <= 0.3; a += 0.03) for (let p = -0.8; p < 0.1; p += 0.03) {
        const t = s.target(s.ship.yaw + a, p) as { cell?: number };
        if (t.cell !== undefined && t.cell >= 0) best = Math.max(best, s.ground.stain[t.cell]!);
      }
      expect(best).toBeGreaterThan(60);
    }
  });

  it('settles into a crater and climbs back out', () => {
    const s = site(), y = s.ship.y;
    s.charges.push({ x: 96, y: 40, z: 76 }, { x: 96, y: 40, z: 72 });
    s.boom(); run(s, 1);
    s.ship.x = 96; s.ship.z = 74;
    run(s, 3);
    expect(s.ship.y).toBeLessThan(y - 3.5);
    run(s, 2.5, { ...still(), ahead: 1 });
    expect(s.ship.y).toBeGreaterThan(y - 0.6);
  });

  it('never ends up in rock, even at full speed on a real map', () => {
    for (let k = 0; k < 6; k++) {
      const s = new Sim(new Ground(20 + k)), by = { ...still(), yaw: k, ahead: 1 };
      for (let t = 0; t < 900; t++) {
        by.yaw += 0.01; by.lift = t % 200 < 60 ? -1 : 0;
        s.step(1 / 30, by);
        expect(s.ground.solidAt(s.ship.x, s.ship.y, s.ship.z)).toBe(false);
      }
    }
  });

  it('is thrown about by a close blast, then rights itself', () => {
    const s = site();
    s.charges.push({ x: 97, y: 40, z: 96 });
    s.boom();
    expect(s.ship.tumble).toBeGreaterThan(0.5);
    run(s, 5);
    expect(s.ship.tumble).toBeLessThanOrEqual(0);
    expect([s.ship.turnX, s.ship.turnZ]).toEqual([0, 0]);
    expect(Math.abs(s.ship.vy)).toBeLessThan(0.5);
  });
});

describe('charges', () => {
  it('stick where the player aims', () => {
    const s = site(), goal = s.target(0.4, -0.5);
    s.plant(0.4, -0.5); run(s, 1);
    expect(s.charges).toHaveLength(1);
    expect(Math.hypot(s.charges[0]!.x - goal.x, s.charges[0]!.y - goal.y, s.charges[0]!.z - goal.z)).toBeLessThan(0.6);
  });

  it('all go off together', () => {
    const s = site();
    for (let k = 0; k < 4; k++) { s.plant(k * 0.3, -0.4); run(s, 0.3); }
    expect(s.charges).toHaveLength(4);
    expect(s.boom()).toBe(true);
    expect(s.charges).toHaveLength(0);
    expect(s.boom()).toBe(false);
  });

  it('flash a core as large as the zone that shatters ore', () => {
    expect(cores([{ x: 0, y: 0, z: 0 }])[0]).toBeCloseTo(CORE);
  });
});

describe('ore', () => {
  const blown = (deep: number) => {
    const s = site();
    s.ground.nodule(96, 40 - deep, 80, 1.3);
    s.charges.push({ x: 96, y: 40, z: 80 });
    s.boom(); run(s, 3);
    return s;
  };

  it('comes out whole from a careful blast, and in bits worth a third from a careless one', () => {
    const good = blown(4.4), bad = blown(2);
    expect(good.ores.map((o) => o.whole)).toEqual([true]);
    expect(bad.ores.every((o) => !o.whole)).toBe(true);
    const sum = (s: Sim) => s.ores.reduce((a, o) => a + o.worth, 0);
    expect(sum(bad)).toBeCloseTo(sum(good) / 3, 0);
  });

  it('is pulled aboard by the beam, whole or not', () => {
    for (const s of [blown(4.4), blown(2)]) {
      const n = s.ores.length;
      s.ship.x = 96; s.ship.z = 90;
      run(s, 6, { ...still(), pitch: -0.6, beam: true });
      expect(s.whole + s.bits).toBe(n);
      expect(s.ores).toHaveLength(0);
    }
  });

  it('stays put without the beam', () => {
    const s = blown(4.4);
    run(s, 5);
    expect(s.ores[0]!.rest).toBe(true);
    expect(s.whole).toBe(0);
  });
});

describe('falling rock', () => {
  it('comes down in one piece and lands once', () => {
    const s = site(), g = s.ground;
    for (let y = 25; y < 40; y++) for (let z = 60; z < 80; z++) for (let x = 88; x < 104; x++) {
      const leg = x >= 95 && x <= 97 && z >= 69 && z <= 71;
      const slab = y >= 34 && x > 90 && x < 101 && z > 64 && z < 76;
      if (!leg && !slab) g.kind[x + 192 * (z + 192 * y)] = 0;
    }
    s.charges.push({ x: 96, y: 28, z: 70 });
    s.boom();
    expect(s.falling).toHaveLength(1);
    s.news = [];
    run(s, 4);
    expect(s.falling).toHaveLength(0);
    expect(s.news.filter((n) => n.t === 'thud')).toHaveLength(1);
  });
});
