import { beforeAll, describe, expect, it } from 'vitest';
import { fresh, gear, type Save } from '../src/campaign';
import { makeCoast } from '../src/coast';
import { proof } from '../src/proof';
import { MAKES, Scenery, type Thing } from '../src/scenery';
import { IDLE, Sim, type Command } from '../src/sim';
import { flat } from '../src/util';
import type { Zone } from '../src/zone';

let zone: Zone;
beforeAll(() => {
  zone = makeCoast(2);
}, 60000);
const start = (save: Save = fresh('2')) => new Sim(zone, gear(save.slots, save.ups), save);
/** Alone with the scenery. */
const quiet = (save?: Save) => {
  const s = start(save);
  for (const f of s.foes) f.alive = false;
  s.peace = true;
  s.me.fuel = Infinity;
  return s;
};
const run = (s: Sim, seconds: number, c: Partial<Command> = {}) => {
  for (let i = 0; i < seconds * 60; i++) s.step({ ...IDLE, ...c });
};
const find = (s: Sim, name: string, owner?: Thing['owner']) => s.land.things.things.find((t) => t.name === name && (owner === undefined || t.owner === owner))!;
/** Hovers beside something and fires at it. Returns the seconds it took. */
const shoot = (s: Sim, t: Thing, what: 'gun' | 'rocket', most = 30): number => {
  const at = s.land.things.aim(t);
  for (let i = 0; i < most * 60; i++) {
    if (i % 60 === 0) s.jump({ x: at.x, z: at.z + 32 });
    s.me.gun = 700;
    s.me.rockets = 38;
    s.step({ ...IDLE, at, [what]: true });
    if (!s.land.things.stands(t.id)) return i / 60;
  }
  return Infinity;
};
const money = (s: Sim) => s.jobs!.cash;

describe('everything that stands there', () => {
  it('can be leveled, except rocks', () => {
    for (const z of [zone, proof()]) for (const name of Object.keys(z.props)) if (!name.startsWith('rock_')) expect(MAKES[name], name).toBeDefined();
    const s = quiet();
    for (const name of new Set(s.land.things.things.map((t) => t.name))) {
      const t = find(s, name);
      expect(Math.min(shoot(s, t, 'gun'), shoot(s, t, 'rocket')), name).toBeLessThan(30);
    }
  }, 60000);
  it('gets tougher with size', () => {
    const time = (name: string) => {
      const s = quiet();
      return shoot(s, find(s, name), 'gun');
    };
    expect(time('crates')).toBeLessThan(1.2);
    expect(time('tent')).toBeLessThan(1.2);
    const [wall, house] = [time('wall'), time('house_0')];
    expect(wall).toBeGreaterThan(0.8);
    expect(wall).toBeLessThan(4);
    expect(house).toBeGreaterThan(wall);
    expect(house).toBeLessThan(9);
    expect(time('crane')).toBeGreaterThan(house);
  }, 30000);
  it('is safe at home', () => {
    const s = quiet();
    const h = zone.sites.find((q) => q.kind === 'home')!;
    expect(s.land.things.near({ x: h.x, y: h.y, z: h.z }, 28)).toEqual([]);
    const was = s.land.top(h.x - 8, h.z - 22);
    for (let i = 0; i < 20; i++) s.blast(h.x - 8, h.y + 1, h.z - 22, 12, 500);
    expect(s.land.top(h.x - 8, h.z - 22)).toBe(was);
  });
  it('stops blocking the view once it is down', () => {
    const s = quiet();
    const t = find(s, 'house_1');
    const m = Scenery.middle(t);
    const was = s.land.top(m.x, m.z);
    s.land.things.harm(t, 1e6);
    expect(s.land.top(m.x, m.z)).toBeLessThan(was - 3);
  });
  it('is part of the saved game, and whole again when the zone starts over', () => {
    const s = quiet();
    const l = ['house_0', 'wall', 'palm_1', 'bush_0', 'crane', 'water_tower'].map((n) => find(s, n));
    for (const t of l) s.land.things.harm(t, 1e6);
    const save = JSON.parse(JSON.stringify(s.jobs!.store())) as Save;
    const t = start(save);
    expect(t.land.things.lost).toBe(l.length);
    for (const q of l) expect(t.land.things.stands(q.id)).toBe(false);
    expect(t.jobs!.jobs.map((j) => j.spot)).toEqual(s.jobs!.jobs.map((j) => j.spot));
    expect(start().land.things.lost).toBe(0);
    // Damaged text must not break the game
    for (const bad of ['zzzzzz', '1 -4 x', ' ']) expect(() => start({ ...fresh('2'), felled: bad })).not.toThrow();
  });
  it('takes even a flattened map in a small save', () => {
    const s = quiet();
    for (const t of s.land.things.things) s.land.things.harm(t, 1e6);
    expect(s.land.things.store().length).toBeLessThan(45000);
  });
});

describe('explosions', () => {
  it('spread from one thing to the next', () => {
    const s = start();
    const { things } = s.land;
    s.peace = true;
    const fuel = s.foes.filter((f) => f.kind === 'fuel');
    const drums = things.things.filter((t) => t.name === 'barrels');
    const t = drums.find((q) => fuel.some((f) => flat(f, q) < 8))!;
    const one = fuel.filter((f) => flat(f, t) < 8);
    const left = things.lost;
    things.harm(t, 1e6);
    // As if shot
    (s as unknown as { fuse: (x: number, y: number, z: number, size: number, mine: boolean) => void }).fuse(t.x, t.y + 1, t.z, MAKES.barrels.bang!, true);
    expect(one.every((f) => f.alive)).toBe(true);
    run(s, 2);
    expect(one.some((f) => !f.alive)).toBe(true);
    expect(things.lost).toBeGreaterThan(left + 1);
  });
  it('hurt you when you are low and close, and only then', () => {
    for (const [far, hurt] of [[4, true], [60, false]] as const) {
      const s = start();
      s.peace = true;
      const f = s.foes.find((q) => q.kind === 'fuel')!;
      s.jump({ x: f.x + far, z: f.z });
      s.me.y = f.y + 12;
      for (const q of s.foes) if (q !== f) q.alive = false;
      s.strike(f, 1e6);
      run(s, 0.4);
      expect(s.me.hp < 100).toBe(hurt);
      expect(s.me.hp).toBeGreaterThan(40);
      for (const v of [s.me.x, s.me.y, s.me.z, s.me.vx, s.me.vz]) expect(Number.isFinite(v)).toBe(true);
    }
  });
  it('of the ship push you away instead of losing you', () => {
    const s = quiet();
    s.jump(s.ship!);
    s.blast(s.me.x + 5, s.me.y - 6, s.me.z, 26, 34);
    run(s, 0.5);
    expect(Number.isFinite(s.me.x) && Number.isFinite(s.me.z)).toBe(true);
    expect(s.me.hp).toBeLessThan(100);
  });
});

describe('who pays', () => {
  it('you, for a house, and the co-pilot minds', () => {
    const s = quiet();
    s.jobs!.cash = 1000;
    s.events.length = 0;
    shoot(s, find(s, 'house_0'), 'rocket');
    expect(money(s)).toBeLessThan(1000);
    expect(s.events.some((e) => e.k === 'say' && /pay|mortgage|bill|kitchen|live here|bought/.test(e.words))).toBe(true);
  });
  it('nobody, for a house the enemy hit', () => {
    const s = quiet();
    s.jobs!.cash = 1000;
    const t = find(s, 'house_0');
    for (let i = 0; i < 40; i++) s.shell(t.x, t.z);
    expect(s.land.things.stands(t.id)).toBe(false);
    expect(money(s)).toBe(1000);
  });
  it('the enemy, a little, for a wall', () => {
    const s = quiet();
    s.jobs!.cash = 0;
    shoot(s, find(s, 'wall', 'foe'), 'gun');
    expect(money(s)).toBeGreaterThan(0);
    expect(money(s)).toBeLessThan(80);
  });
});

describe('a load on the winch', () => {
  const carry = (level = 0) => {
    const save = fresh('2');
    save.ups.winch = level;
    const s = quiet(save);
    s.jobs!.jobs.length = 0;
    // High and clear of everything
    s.jump({ x: s.home.x + 60, z: s.home.z });
    run(s, 1);
    const q = s.load('codes', s.me, 'test');
    Object.assign(q, { state: 'slung', y: s.me.y - 10 });
    run(s, 4);
    return { s, q };
  };
  it('hangs straight down in a hover', () => {
    const { s, q } = carry();
    expect(flat(q, s.me)).toBeLessThan(0.7);
    expect(s.me.y - 1.5 - q.y).toBeCloseTo(8.5, 0);
  });
  it('swings through after a hard stop, tugs at the helicopter, and calms down', () => {
    const { s, q } = carry();
    run(s, 3, { x: 1 });
    let [front, back, tug] = [0, 0, 0];
    const at: number[] = [];
    for (let i = 0; i < 60 * 14; i++) {
      s.step(IDLE);
      const d = q.x - s.me.x;
      if (i < 240) [front, back] = [Math.max(front, d), Math.min(back, d)];
      // It has braked by itself after about two seconds
      if (i > 170) tug = Math.max(tug, Math.abs(s.me.vx));
      at.push(Math.abs(d));
    }
    expect(front).toBeGreaterThan(3);
    expect(back).toBeLessThan(-0.8);
    // It drags a helicopter that wants to stand still
    expect(tug).toBeGreaterThan(0.5);
    expect(tug).toBeLessThan(8);
    expect(Math.max(...at.slice(-60))).toBeLessThan(1);
  });
  it('swings the same with every winch', () => {
    const wide = (level: number) => {
      const { s, q } = carry(level);
      let most = 0;
      // The same sharp shove for all
      s.me.vx = 25;
      for (let i = 0; i < 240; i++) {
        s.step(IDLE);
        most = Math.max(most, flat(q, s.me));
      }
      return most;
    };
    expect(wide(3)).toBeCloseTo(wide(0), 1);
  });
  it('never flies off its rope, whatever you do', () => {
    const { s, q } = carry();
    for (let i = 0; i < 3000; i++) {
      s.step({ ...IDLE, x: Math.sin((i / 60) * 1.4), z: Math.cos((i / 60) * 0.9) });
      if (q.state !== 'slung') break;
      expect(Math.hypot(q.x - s.me.x, q.y - s.me.y + 1.5, q.z - s.me.z)).toBeLessThan(11.5);
      expect(Math.hypot(s.me.vx, s.me.vz)).toBeLessThan(60);
    }
  });
  it('bumps off a tower without harm to either', () => {
    const { s, q } = carry();
    const t = find(s, 'water_tower');
    s.jump({ x: t.x - 9, z: t.z });
    s.me.y = t.y + 15;
    Object.assign(q, { state: 'slung', x: t.x - 6, z: t.z, y: t.y + 6, vx: 14, vy: 0, vz: 0 });
    s.events.length = 0;
    run(s, 0.6);
    expect(s.events.some((e) => e.k === 'bump')).toBe(true);
    expect(q.hp).toBe(100);
    expect(s.land.things.stands(t.id)).toBe(true);
  });
});

describe('numbers in saved games', () => {
  it('stay the same whatever stands at your base', () => {
    // Released saves were made with this order. Another one brings back the wrong walls
    const names = [...new Set(start().land.things.things.map((t) => t.name))];
    expect(names.slice(0, 6)).toEqual(['tent', 'crates', 'sandbags', 'barrels', 'water_tower', 'pole']);
  });
});
