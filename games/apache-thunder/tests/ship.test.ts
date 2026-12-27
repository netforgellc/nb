import { beforeAll, describe, expect, it } from 'vitest';
import { fresh, gear, type Save } from '../src/campaign';
import { makeCoast } from '../src/coast';
import { NEED } from '../src/missions';
import { IDLE, Sim, type Foe } from '../src/sim';
import type { Mount } from '../src/ship';
import { flat } from '../src/util';
import type { Zone } from '../src/zone';

let zone: Zone;
beforeAll(() => {
  zone = makeCoast(2);
}, 60000);
const start = (save: Save = fresh('2')) => new Sim(zone, gear(save.slots, save.ups), save);
const run = (s: Sim, seconds: number, each?: () => void) => {
  for (let i = 0; i < seconds * 60 && !s.over; i++) {
    each?.();
    s.step(IDLE);
  }
};
const open = (s: Sim) => {
  const m = s.jobs as unknown as { end: (j: unknown, w: boolean) => void };
  for (const j of s.jobs!.jobs.filter((q) => q.main).slice(0, NEED)) m.end(j, true);
};
const hit = (s: Sim, ...m: Mount[]) => s.ship!.left(...m).forEach((f: Foe) => s.strike(f, 1e6));
const GUNS: Mount[] = ['gun', 'aa', 'sam', 'radar'];
const reload = (s: Sim) => start(JSON.parse(JSON.stringify(s.jobs!.store())) as Save);

describe('the warship', () => {
  it('lies asleep at the quay until its turn: harmless, and nothing hurts it', () => {
    const s = start();
    const { ship } = s;
    for (const f of ship!.parts) s.strike(f, 1e6);
    expect(ship!.parts.every((f) => f.alive)).toBe(true);
    for (const f of s.foes) if (!f.mount) f.alive = false;
    s.jobs!.jobs.length = 0;
    s.me.fuel = Infinity;
    run(s, 40, () => {
      s.jump({ x: ship!.x + 60, z: ship!.z });
      s.me.y = 30;
    });
    expect(s.me.hp).toBe(100);
  });
  it('goes through its stages in order and can be sunk', () => {
    const s = start();
    open(s);
    const ship = s.ship!;
    expect(ship.stage).toBe(1);
    hit(s, 'stack', 'hatch');
    expect(ship.left('stack', 'hatch').length).toBe(3);
    hit(s, ...GUNS);
    run(s, 1);
    expect(ship.stage).toBe(2);
    const was = { x: ship.x, z: ship.z };
    run(s, 60);
    expect(flat(ship, was)).toBeGreaterThan(60);
    hit(s, 'stack');
    run(s, 20);
    expect([ship.stage, ship.v < 0.1]).toEqual([3, true]);
    hit(s, 'hatch');
    run(s, 15);
    expect(ship.stage).toBe(4);
    expect(s.over).toBe('won');
    expect(s.jobs!.get('final')!.state).toBe('done');
  }, 30000);
  it('comes back if it reaches open sea, for half the pay', () => {
    const s = start();
    open(s);
    hit(s, ...GUNS);
    s.jobs!.cash = 0;
    const ship = s.ship!;
    let steps = 0;
    run(s, 420, () => (steps = Math.max(steps, ship.s)));
    expect(ship.escaped).toBe(1);
    expect(ship.s).toBeLessThan(steps - 30);
    hit(s, 'stack');
    run(s, 2);
    hit(s, 'hatch');
    run(s, 15);
    expect(s.over).toBe('won');
    expect(s.jobs!.get('final')!.pay).toBe(1000);
  }, 30000);
  it('never moves in jumps, and never runs aground', () => {
    const s = start();
    s.peace = true;
    open(s);
    hit(s, ...GUNS);
    const ship = s.ship!;
    let at = { x: ship.x, z: ship.z };
    let most = 0;
    let dry = 0;
    run(s, 330, () => {
      most = Math.max(most, flat(ship, at));
      at = { x: ship.x, z: ship.z };
      for (const b of [-38, 0, 38]) if (s.land.height(ship.x + Math.sin(ship.yaw) * b, ship.z + Math.cos(ship.yaw) * b) > -0.4) dry++;
    });
    expect(most).toBeLessThan(0.12);
    expect(dry).toBe(0);
  }, 30000);
  it('keeps what was shot off it in the saved game, but does not save during the chase', () => {
    const s = start();
    open(s);
    hit(s, 'gun', 'radar');
    const t = reload(s);
    expect(t.ship!.stage).toBe(1);
    expect(t.ship!.parts.map((f) => f.alive)).toEqual(s.ship!.parts.map((f) => f.alive));
    hit(s, ...GUNS);
    run(s, 1);
    expect(s.jobs!.settled).toBe(false);
    run(s, 80);
    hit(s, 'stack');
    run(s, 2);
    const u = reload(s);
    expect(u.ship!.stage).toBe(3);
    expect(flat(u.ship!, s.ship!)).toBeLessThan(2);
  }, 30000);
  it('has weaker hatches once its codes are stolen', () => {
    const full = (steal: boolean) => {
      const s = start();
      const j = s.jobs!.jobs.find((q) => q.kind === 'capture' && q.main)!;
      if (steal) j.state = 'done';
      else s.jobs!.jobs.splice(s.jobs!.jobs.indexOf(j), 1);
      (s.jobs as unknown as { open: () => void }).open();
      return s.ship!.left('hatch')[0].hp;
    };
    expect(full(true)).toBeLessThan(full(false));
  });
});
