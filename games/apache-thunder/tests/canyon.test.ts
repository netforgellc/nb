import { beforeAll, describe, expect, it } from 'vitest';
import { fresh, gear } from '../src/campaign';
import { bend, BEND, makeCanyon } from '../src/canyon';
import { check } from '../src/check';
import { IDLE, Sim } from '../src/sim';
import { flat } from '../src/util';
import type { Zone } from '../src/zone';

let zone: Zone;
beforeAll(() => {
  zone = makeCanyon(6);
}, 60000);
const start = () => {
  const save = fresh('6', 'canyon');
  const s = new Sim(zone, gear(save.slots, save.ups), save);
  s.me.fuel = Infinity;
  return s;
};
const run = (s: Sim, seconds: number, each?: () => void) => {
  for (let i = 0; i < seconds * 60; i++) {
    each?.();
    s.step(IDLE);
  }
};

describe('a generated canyon', () => {
  it('passes every check, and is the same every time', () => {
    expect(zone.faults).toEqual([]);
    expect(check(zone)).toEqual([]);
    const again = makeCanyon(6);
    expect(again.sites).toEqual(zone.sites);
    expect(again.h).toEqual(zone.h);
  }, 60000);
  it('has a closed railway with gentle bends and slopes', () => {
    const { points, y } = zone.rail!;
    expect(flat(points[0], points[points.length - 1])).toBeLessThan(0.01);
    expect(Math.abs(y[0] - y[y.length - 1])).toBeLessThan(0.01);
    // Every eighth point, so that the corners of the drawing grid don't count
    expect(bend(points.slice(0, -1).filter((_, i) => i % 8 === 0))).toBeGreaterThan(BEND * 0.6);
    for (let i = 1; i < y.length; i++) expect(Math.abs(y[i] - y[i - 1]) / (flat(points[i], points[i - 1]) || 1)).toBeLessThan(0.08);
  });
  it('keeps the railway clear of everything that stands around', () => {
    const s = start();
    const near = new Set<string>();
    for (const p of zone.rail!.points) for (const { t } of s.land.things.near({ ...p, y: s.land.height(p.x, p.z) + 1 }, 2)) if (!t.make.light) near.add(t.name);
    expect([...near]).toEqual([]);
  });
  it('has the special places', () => {
    for (const n of ['Cliff ledge', 'Slot canyon']) expect(zone.sites.some((s) => s.name === n), n).toBe(true);
    expect(zone.slides!.length).toBeGreaterThan(2);
    expect(zone.crew.length).toBe(2);
  });
});

describe('high and low', () => {
  it('missile sites see you from far away over the rim, not down in a canyon', () => {
    const lock = (up: boolean) => {
      const s = start();
      const sam = s.foes.find((f) => f.kind === 'sam' && f.car === undefined)!;
      for (const f of s.foes) if (f !== sam && f.kind !== 'radar') f.alive = false;
      let best: { x: number; z: number } | null = null;
      for (let a = 0; a < 6.28; a += 0.05) for (let d = 225; d < 270; d += 8) {
        const p = { x: sam.x + Math.sin(a) * d, z: sam.z + Math.cos(a) * d };
        const y = s.land.height(p.x, p.z);
        if (Math.max(Math.abs(p.x), Math.abs(p.z)) < 1000 && (up ? y > 34 : y < 9 && y > 4)) best ??= p;
      }
      let most = 0;
      run(s, 5, () => {
        s.jump(best!);
        s.me.hp = 100;
        most = Math.max(most, sam.lock);
      });
      return most;
    };
    expect(lock(true)).toBeGreaterThan(0.9);
    expect(lock(false)).toBe(0);
  });
});

describe('the launcher off the map', () => {
  const up = () => {
    const s = start();
    for (const f of s.foes) f.alive = false;
    return s;
  };
  /** The first spot on the plateau, or anywhere, that fits. */
  const spot = (ok: (p: { x: number; z: number }) => boolean) => {
    for (let x = -900; x < 900; x += 14) for (let z = -900; z < 900; z += 14) if (ok({ x, z })) return { x, z };
    throw new Error('no such spot');
  };
  const sees = (s: Sim, p: { x: number; z: number }) => s.exposed({ ...p, y: s.land.top(p.x, p.z) + 13 });
  const open = (s: Sim) => spot((p) => [-20, 0, 20].every((a) => [-20, 0, 20].every((b) => sees(s, { x: p.x + a, z: p.z + b }))));
  it('locks on in 5 to 8 seconds, and its missile takes a while to come', () => {
    const s = up();
    const p = open(s);
    s.jump(p);
    let [lock, hit] = [0, 0];
    run(s, 24, () => {
      if (!lock && s.shots.some((q) => q.long)) lock = s.t;
      if (!hit && s.me.hp < 100) hit = s.t;
    });
    expect(lock).toBeGreaterThan(5);
    expect(lock).toBeLessThan(8);
    expect(hit - lock).toBeGreaterThan(4);
    expect(hit - lock).toBeLessThan(11);
  });
  it('is not fooled by flares', () => {
    const s = up();
    s.gear = { ...s.gear, flares: 8 };
    s.me.flares = 8;
    s.jump(open(s));
    let hit = false;
    for (let i = 0; i < 60 * 24 && !hit; i++) {
      s.step({ ...IDLE, flare: true });
      hit = s.me.hp < 100;
    }
    expect(hit).toBe(true);
  });
  it('sees nobody down in a canyon', () => {
    const s = up();
    s.jump(spot((p) => s.land.height(p.x, p.z) < 9 && s.land.height(p.x, p.z) > 4));
    run(s, 15);
    expect(s.far.lock).toBe(0);
    expect(s.shots.length).toBe(0);
  });
  it('loses you, and so does its missile, behind a tall rock', () => {
    const s = up();
    const p = open(s);
    // Up on the plateau, with a rock in the way
    const q = spot((a) => s.land.height(a.x, a.z) > 34 && s.land.height(a.x, a.z) < 50 && [-3, 0, 3].every((b) => !sees(s, { x: a.x + b, z: a.z })));
    s.jump(p);
    for (let i = 0; i < 60 * 9 && !s.shots.some((m) => m.long); i++) s.step(IDLE);
    expect(s.shots.some((m) => m.long)).toBe(true);
    s.jump(q);
    run(s, 12);
    expect(s.me.hp).toBe(100);
    expect(s.far.lock).toBe(0);
  });
  it('gives cover beside the radio mast and the radars', () => {
    const s = up();
    for (const q of zone.sites.filter((a) => a.kind === 'mast' || a.kind === 'radar')) {
      let hid = 0;
      for (let a = 0; a < 24; a++) if (!sees(s, { x: q.x + Math.sin(a) * (a % 4) * 6, z: q.z + Math.cos(a) * (a % 4) * 6 })) hid++;
      expect(hid, q.name).toBeGreaterThan(5);
    }
  });
  it('leaves the plateau with cover within reach nearly everywhere', () => {
    const s = up();
    let [all, near] = [0, 0];
    for (let x = -950; x < 950; x += 38) for (let z = -950; z < 950; z += 38) {
      if (!sees(s, { x, z })) continue;
      all++;
      // About three seconds of flight
      let ok = false;
      for (let d = 10; d <= 100 && !ok; d += 10) for (let a = 0; a < 16 && !ok; a++) ok = !sees(s, { x: x + Math.sin(a * 0.3927) * d, z: z + Math.cos(a * 0.3927) * d });
      if (ok) near++;
    }
    expect(all).toBeGreaterThan(300);
    expect(near / all).toBeGreaterThan(0.9);
  });
});

describe('a rockslide', () => {
  it('wrecks what is on the road below, once', () => {
    const s = start();
    const { to, x, z } = zone.slides![0];
    const t = s.land.things.things.find((q) => q.name === 'boulders' && flat(q, { x, z }) < 1)!;
    s.peace = true;
    const f = s.foe('staff', to.x, to.z);
    const away = s.foe('staff', to.x + 40, to.z);
    const cash = s.jobs!.cash;
    // Shot down by hand
    s.jump({ x: x + 20, z: z + 40 });
    for (let i = 0; i < 60 * 12 && s.land.things.stands(t.id); i++) s.step({ ...IDLE, at: s.land.things.aim(t), gun: true, rocket: true });
    expect(s.land.things.stands(t.id)).toBe(false);
    run(s, 2);
    expect([f.alive, away.alive]).toEqual([false, true]);
    expect(s.jobs!.cash).toBeGreaterThan(cash);
  });
});
