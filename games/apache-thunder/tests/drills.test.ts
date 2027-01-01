import { beforeAll, expect, it } from 'vitest';
import { fresh, gear } from '../src/campaign';
import { makeCoast } from '../src/coast';
import { drill } from '../src/drills';
import { IDLE, Sim, type Command } from '../src/sim';
import { flat, type Spot } from '../src/util';
import type { Zone } from '../src/zone';

let zone: Zone;
beforeAll(() => {
  zone = makeCoast(6);
}, 60000);

function start(kind: Parameters<typeof drill>[1]) {
  const save = fresh('6');
  const sim = new Sim(zone, gear(save.slots, save.ups), save);
  drill(sim, kind);
  expect(sim.me.state).toBe('flying');
  return sim;
}

function fly(sim: Sim, seconds: number, input: Partial<Command> = {}) {
  const command = { ...IDLE, ...input };
  for (let i = 0; i < seconds * 60; i++) sim.step(command);
}

function facing({ me }: Sim, p: Spot) {
  expect(me.yaw).toBeCloseTo(Math.atan2(p.x - me.x, p.z - me.z));
}

it('opens on the moving, escorted commander with room to line up a pass', () => {
  const sim = start('convoy');
  const hunt = sim.jobs!.current!;
  expect(hunt.kind).toBe('hunt');
  const car = hunt.foes.find((f) => f.kind === 'staff')!;
  facing(sim, car);
  expect(hunt.foes.filter((f) => f.kind === 'pickup')).toHaveLength(2);
  for (const f of hunt.foes) {
    expect(flat(sim.me, f)).toBeLessThan(135);
    expect(sim.land.clear(sim.me, { ...f, y: f.y + 1 })).toBe(true);
  }
  const initial = { ...car };
  fly(sim, 4);
  expect(flat(initial, car)).toBeGreaterThan(20);
  expect(sim.me.hp).toBe(100);
  fly(sim, 2, { gun: true, at: car });
  expect(hunt.state).toBe('done');
});

it('masks the flak gun at cruise, exposes it on a climb and hides it again on release', () => {
  const sim = start('ridge');
  const gun = sim.foes.find((f) => f.kind === 'flak' && flat(f, sim.me) < 135)!;
  facing(sim, gun);
  const visible = () => sim.land.clear(sim.me, { ...gun, y: gun.y + 2 });
  fly(sim, 8);
  expect(sim.me.hp).toBe(100);
  expect(visible()).toBe(false);
  expect(gun.sees).toBe(false);
  fly(sim, 2, { rise: true });
  expect(visible()).toBe(true);
  expect(gun.sees).toBe(true);
  fly(sim, 4);
  expect(visible()).toBe(false);
  expect(gun.sees).toBe(false);
  fly(sim, 2, { rise: true });
  fly(sim, 2, { rise: true, at: gun, rocket: true });
  expect(gun.alive).toBe(false);
});

it('requires an approach and a hover, then routes both rescued crew home', () => {
  const sim = start('rescue');
  const crew = sim.jobs!.current!;
  expect(crew.id).toBe('crew');
  expect(crew.people).toHaveLength(2);
  const [first, second] = crew.people;
  facing(sim, first);
  expect(sim.land.clear(sim.me, { ...first, y: first.y + 1 })).toBe(true);
  fly(sim, 5);
  expect(first.state).toBe('wait');
  expect(sim.me.cable).toBe(0);
  const { yaw } = sim.me;
  fly(sim, 1.55, { x: Math.sin(yaw), z: Math.cos(yaw) });
  fly(sim, 10);
  expect(sim.me.hp).toBe(100);
  expect([first.state, second.state]).toEqual(['aboard', 'aboard']);
  expect(flat(sim.jobs!.aim(crew), sim.home)).toBe(0);
  sim.jump(sim.home);
  fly(sim, 6);
  expect(crew.state).toBe('done');
});
