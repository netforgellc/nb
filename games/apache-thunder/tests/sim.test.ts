import { describe, expect, it } from 'vitest';
import { Land, Line } from '../src/land';
import { BRIDGE, CELL, CRASH, HALF, HOME, proof, river, road, SIDE, track } from '../src/proof';
import { IDLE, Sim, SPECS, type Command } from '../src/sim';
import { flat } from '../src/util';
import { fly } from './pilot';

const land = new Land(proof());
const go = (x: number, z: number, more: Partial<Command> = {}): Command => ({ ...IDLE, x, z, ...more });
const run = (s: Sim, c: Command, seconds: number) => {
  for (let i = 0; i < seconds * 60; i++) s.step(c);
};
/** Puts the helicopter in the air somewhere. */
const air = (s: Sim, x: number, z: number) => Object.assign(s.me, { state: 'flying', x, z, y: s.land.top(x, z) + 13, vx: 0, vz: 0 });

describe('the land', () => {
  it('has a road that is never steep and only crosses water on the bridge', () => {
    for (const points of [road, track]) {
      const line = new Line(points);
      for (let s = 0; s < line.length - 4; s += 2) {
        const [a, b] = [line.place(s), line.place(s + 4)];
        expect(Math.abs(land.floor(a.x, a.z) - land.floor(b.x, b.z))).toBeLessThan(1.3);
        expect(land.floor(a.x, a.z)).toBeGreaterThan(2);
      }
    }
  });
  it('has a river under the bridge', () => {
    expect(land.height(BRIDGE.x, BRIDGE.z)).toBeLessThan(-1);
    for (let z = -HALF; z <= HALF; z += CELL * 4) expect(land.height(river(z), z)).toBeLessThan(0);
    expect(land.h.length).toBe(SIDE * SIDE);
  });
  it('hides things behind hills', () => {
    expect(land.clear({ x: 78, y: 20, z: 170 }, { x: 78, y: 8, z: 60 })).toBe(false);
    expect(land.clear({ x: 78, y: 70, z: 170 }, { x: 78, y: 60, z: 60 })).toBe(true);
  });
});

describe('flying', () => {
  it('never flies into the ground, even across cliffs at full speed', () => {
    for (let k = 0; k < 24; k++) {
      const s = new Sim(proof());
      s.foes.forEach((f) => (f.alive = false));
      air(s, 0, 0);
      const a = (k / 24) * 6.283;
      let low = 99;
      for (let i = 0; i < 60 * 9; i++) {
        s.step(go(Math.sin(a), Math.cos(a)));
        low = Math.min(low, s.me.y - s.land.top(s.me.x, s.me.z));
      }
      expect(low, `heading ${k}`).toBeGreaterThan(3);
    }
  });
  it('drifts, then stops, when you let go', () => {
    const s = new Sim(proof());
    s.foes.forEach((f) => (f.alive = false));
    air(s, -200, 100);
    run(s, go(0, -1), 3);
    const z = s.me.z;
    run(s, IDLE, 4);
    expect(z - s.me.z).toBeGreaterThan(15);
    expect(Math.hypot(s.me.vx, s.me.vz)).toBeLessThan(0.5);
  });
  it('is turned back by the storm', () => {
    const s = new Sim(proof());
    s.foes.forEach((f) => (f.alive = false));
    air(s, -200, 0);
    run(s, go(-1, 0), 20);
    expect(s.me.x).toBeGreaterThan(-345);
  });
});

describe('the winch and the base', () => {
  it('lifts both airmen, brings them home, repairs and reloads', () => {
    const s = new Sim(proof());
    s.foes.forEach((f) => (f.alive = false));
    air(s, CRASH.x, CRASH.z);
    run(s, IDLE, 14);
    expect(s.crew.map((a) => a.state)).toEqual(['aboard', 'aboard']);
    air(s, HOME.x + 4, HOME.z + 4);
    s.me.hp = 30;
    s.me.rockets = 0;
    run(s, IDLE, 14);
    expect(s.me.state).toBe('parked');
    expect(s.goals.crew).toBe('done');
    expect(s.me.hp).toBe(100);
    expect(s.me.rockets).toBe(38);
  });
  it('lifts one airman at a time', () => {
    const s = new Sim(proof());
    s.foes.forEach((f) => (f.alive = false));
    air(s, CRASH.x - 8, CRASH.z + 3);
    for (let i = 0; i < 600; i++) {
      s.step(IDLE);
      expect(s.crew.filter((a) => a.state === 'run' || a.state === 'lift').length).toBeLessThan(2);
    }
    expect(s.crew.every((a) => a.state === 'aboard')).toBe(true);
  });
  it('lets go when you move off, and picks up again', () => {
    const s = new Sim(proof());
    s.foes.forEach((f) => (f.alive = false));
    air(s, CRASH.x - 7, CRASH.z + 4);
    run(s, IDLE, 1.6);
    run(s, go(1, 0), 2);
    expect(s.crew.every((a) => a.state === 'wait')).toBe(true);
    air(s, CRASH.x - 7, CRASH.z + 4);
    run(s, IDLE, 14);
    expect(s.crew.every((a) => a.state === 'aboard')).toBe(true);
  });
  it('counts airmen lost in a crash and still lets the mission end', () => {
    const s = new Sim(proof());
    s.crew.forEach((a) => (a.state = 'aboard'));
    s.me.state = 'gone';
    s.step(IDLE);
    expect(s.goals.crew).toBe('lost');
    s.strike(s.foes.find((f) => f.kind === 'command')!, 1e6);
    s.step(IDLE);
    expect(s.over).toBe('won');
  });
});

describe('the enemy', () => {
  it('sees you in the open but not behind a hill', () => {
    const s = new Sim(proof());
    air(s, 78, 45);
    run(s, IDLE, 2);
    expect(s.foes.some((f) => f.mode === 'fight')).toBe(true);
    const t = new Sim(proof());
    air(t, 78, 172);
    run(t, IDLE, 2);
    expect(t.foes.some((f) => f.mode === 'fight')).toBe(false);
  });
  it('cannot reach far with missiles once the radar is gone', () => {
    const launches = (radar: boolean) => {
      const s = new Sim(proof());
      const sam = s.foes.find((f) => f.kind === 'sam')!;
      s.foes.forEach((f) => f !== sam && f.kind !== 'radar' && (f.alive = false));
      if (!radar) s.strike(s.foes.find((f) => f.kind === 'radar')!, 1e6);
      let n = 0;
      for (let i = 0; i < 600; i++) {
        air(s, 165, 160);
        s.me.y = 60;
        s.me.hp = 100;
        s.step(IDLE);
        n += s.events.filter((e) => e.k === 'launch').length;
        s.events.length = 0;
      }
      return n;
    };
    expect(launches(true)).toBeGreaterThan(0);
    expect(launches(false)).toBe(0);
  });
  it('keeps its vehicles on the road', () => {
    const s = new Sim(proof());
    run(s, IDLE, 60);
    for (const f of s.foes) if (f.line) expect(flat(f, f.line.place(f.s))).toBeLessThan(3);
    expect(s.foes.every((f) => SPECS[f.kind])).toBe(true);
  });
});

it('can be finished by a slow-handed scripted pilot', () => {
  const { sim } = fly(1, ['radar', 'crew', 'command']);
  expect(sim.over).not.toBe('');
}, 60000);
