import { beforeAll, describe, expect, it } from 'vitest';
import { again, buy, fresh, gear, none, readAll, STANDARD, write, type Save, type SlotItem } from '../src/campaign';
import { makeCoast } from '../src/coast';
import { NEED, type Job } from '../src/missions';
import { IDLE, Sim, type Command } from '../src/sim';
import { flat, type Spot } from '../src/util';
import type { Zone } from '../src/zone';

let zone: Zone;
beforeAll(() => {
  zone = makeCoast(2);
}, 60000);

const start = (o: Partial<Save> = {}) => {
  const save = { ...fresh('2'), ...o };
  return new Sim(zone, gear(save.slots, save.ups), save);
};
const run = (s: Sim, seconds: number, c: Partial<Command> = {}, each?: () => void) => {
  for (let i = 0; i < seconds * 60; i++) {
    each?.();
    s.step({ ...IDLE, ...c });
  }
};
/** Everyone who shoots takes the day off. */
const calm = (s: Sim) => s.foes.forEach((f) => ['trooper', 'flak', 'sam', 'tank', 'pickup'].includes(f.kind) && !f.trip && s.quiet(f));
const job = (s: Sim, kind: Job['kind']) => s.jobs!.jobs.find((j) => j.kind === kind && j.main)!;
const over = (s: Sim, p: Spot) => {
  s.jump(p);
  s.me.hp = 100;
};
const land = (s: Sim) => {
  s.jump(s.home);
  run(s, 14);
  expect(s.me.state).toBe('parked');
};
const reload = (s: Sim) => {
  const save = JSON.parse(JSON.stringify(s.jobs!.store())) as Save;
  return new Sim(zone, gear(save.slots, save.ups), save);
};

describe('missions', () => {
  it('has all five kinds, each worth money, and starts with the last target closed', () => {
    const l = start().jobs!.jobs;
    expect(new Set(l.filter((j) => j.main).map((j) => j.kind))).toEqual(new Set(['destroy', 'rescue', 'hunt', 'protect', 'capture']));
    expect(l.every((j) => j.pay > 0)).toBe(true);
    expect(l.some((j) => j.kind === 'final')).toBe(false);
  });
  it('rescue: takes only as many as there are seats, and pays when all are home', () => {
    const s = start({ slots: ['rockets', 'rockets', 'rockets', 'rockets'] });
    calm(s);
    const j = job(s, 'rescue');
    s.strike(j.pen!, 1e6);
    run(s, 0.5);
    // Nobody driven away in this one
    if (j.foes[0]) (s.net!.leave(j.foes[0]), (j.foes.length = 0));
    j.people.forEach((a) => (a.state = 'wait'));
    const cash = s.jobs!.cash;
    for (let trip = 0; trip < 2; trip++) {
      over(s, j.people.find((a) => a.state === 'wait')!);
      run(s, 60);
      expect(s.crew.filter((a) => a.state === 'aboard').length).toBe(2);
      land(s);
    }
    expect(j.state).toBe('done');
    expect(s.jobs!.cash).toBe(cash + j.pay);
  }, 30000);
  it('rescue: separates crew left to pick up, aboard, and home', () => {
    const s = start({ slots: ['cabin', 'rockets', 'rockets', 'rockets'] });
    const j = job(s, 'rescue');
    const note = () => s.jobs!.note(j);
    j.freed = true;
    j.people.forEach((a) => { a.state = 'wait'; });
    expect(note()).toBe('Winch up 4');
    j.people[0].state = j.people[1].state = 'aboard';
    expect(note()).toBe('2 left · 2 aboard');
    j.people[0].state = 'home';
    expect(note()).toBe('2 left · 1 aboard · 1 home');
    s.gear.seats = 1;
    expect(note()).toBe('Full. Fly 1 home and come back');
    j.people[2].state = j.people[3].state = 'home';
    expect(note()).toBe('Fly 1 home');
  });
  it('rescue: the prison truck stops when shot, with everybody alive', () => {
    for (let k = 0; k < 12; k++) {
      const s = start();
      calm(s);
      for (let i = 0; i < k; i++) (s.jobs as unknown as { r: () => number }).r();
      const j = job(s, 'rescue');
      s.strike(j.pen!, 1e6);
      run(s, 3);
      if (!j.foes[0]) continue;
      expect(j.people.filter((a) => a.state === 'riding').length).toBe(2);
      for (let i = 0; i < 30; i++) s.strike(j.foes[0], 3);
      run(s, 1);
      expect(j.foes[0].alive).toBe(true);
      expect(j.people.filter((a) => a.state === 'wait').length).toBe(4);
      return;
    }
    throw new Error('never saw a truck');
  }, 30000);
  it('capture: hook, carry and set down', () => {
    const s = start();
    calm(s);
    const j = job(s, 'capture');
    over(s, j.cargo!);
    run(s, 8);
    expect(j.cargo!.state).toBe('slung');
    land(s);
    expect(j.state).toBe('done');
  });
  it('a dropped load can be picked up again', () => {
    const s = start();
    calm(s);
    const c = job(s, 'capture').cargo!;
    over(s, c);
    run(s, 8);
    s.step({ ...IDLE, drop: true });
    run(s, 2.5);
    expect(c.state).toBe('ground');
    run(s, 12);
    expect(c.state).toBe('slung');
  });
  it('hunt: the commander gets away if left alone, and another job takes its place', () => {
    const s = start();
    const m = s.jobs!;
    const j = job(s, 'hunt');
    m.track(j.id);
    const n = m.jobs.length;
    const far = { x: s.home.x, z: s.home.z };
    run(s, 420, {}, () => {
      if (j.state !== 'open') return;
      over(s, { x: far.x + 75, z: far.z });
      s.me.fuel = 300;
    });
    expect(j.state).toBe('failed');
    expect(m.jobs.length).toBe(n + 1);
    expect(m.jobs[n].main).toBe(true);
  }, 30000);
  it('protect: a town left alone falls, and is attacked by road even when their garrisons are gone', () => {
    const watch = (cut: boolean) => {
      const s = start();
      if (cut) for (const p of s.net!.parts) if (['fuel', 'barracks', 'command'].includes(p.role)) p.foes.forEach((f) => s.strike(f, 1e6));
      const j = job(s, 'protect');
      s.jobs!.track(j.id);
      run(s, 480, {}, () => {
        if (j.state !== 'open') return;
        over(s, { x: j.spot.x, z: j.spot.z });
        s.me.y += 60;
        s.me.fuel = 300;
      });
      return j.state;
    };
    expect(watch(false)).toBe('failed');
    expect(watch(true)).toBe('failed');
  }, 60000);
  it('opens the last target after enough main jobs, and winning it wins the zone', () => {
    const s = start();
    const m = s.jobs!;
    for (const j of m.jobs.filter((q) => q.main).slice(0, NEED)) (m as unknown as { end: (j: Job, w: boolean) => void }).end(j, true);
    const last = m.get('final')!;
    expect(last.state).toBe('open');
    for (let i = 0; i < 4; i++) {
      s.ship!.targets.forEach((f) => s.strike(f, 1e6));
      run(s, 1);
    }
    run(s, 12);
    expect(s.over).toBe('won');
  });
  it('fines you for civilians, never below zero', () => {
    const s = start({ cash: 100 });
    s.strike(s.foes.find((f) => f.kind === 'car')!, 1e6);
    expect(s.jobs!.cash).toBe(0);
  });
});

describe('helicopter', () => {
  it('burns fuel in the air, fills up at base and crashes when dry', () => {
    const s = start();
    calm(s);
    s.jump({ x: s.home.x + 90, z: s.home.z });
    run(s, 10);
    expect(s.me.fuel).toBeLessThan(s.gear.fuel - 9);
    land(s);
    run(s, 5);
    expect(s.me.fuel).toBe(s.gear.fuel);
    s.jump({ x: s.home.x + 90, z: s.home.z });
    s.me.fuel = 1;
    run(s, 40);
    expect(s.me.lives).toBe(2);
    expect(s.score.deaths).toContain('fuel');
  });
  it('fires a guided missile only after a lock', () => {
    const s = start();
    calm(s);
    const f = s.foes.find((q) => q.kind === 'command')!;
    over(s, { x: f.x + 60, z: f.z + 40 });
    s.me.y = f.y + 40;
    const at = { x: f.x, y: f.y + 2, z: f.z };
    run(s, 0.4, { at, missile: true });
    expect(s.me.missiles).toBe(4);
    run(s, 6, { at, missile: true }, () => (s.me.y = f.y + 40));
    expect(s.me.missiles).toBeLessThan(3);
    expect(f.hp).toBeLessThan(420 - 150);
  });
  it('hits a hilltop target of which only the top shows', () => {
    const s = start();
    const f = s.foes.find((q) => q.kind === 'radar')!;
    s.foes.forEach((q) => q !== f && (q.alive = false));
    let [seen, hit] = [0, 0];
    for (let a = 0; a < 6.2; a += 0.52) {
      s.jump({ x: f.x + Math.sin(a) * 62, z: f.z + Math.cos(a) * 62 });
      f.hp = 130;
      if (!s.land.clear(s.me, { x: f.x, y: f.y + 7, z: f.z })) continue;
      seen++;
      run(s, 3, { at: { x: f.x, y: f.y + 4, z: f.z }, gun: true }, () => (s.me.gun = 500));
      hit += +(f.hp < 130);
    }
    expect(seen).toBeGreaterThan(3);
    expect(hit).toBe(seen);
  });
  it('a flare saves you from a missile in the air', () => {
    const s = start({ ups: { ...none(), flares: 1 } });
    s.jump({ x: s.home.x + 90, z: s.home.z });
    s.foes.forEach((f) => (f.alive = false));
    const { me } = s;
    s.shots.push({ x: me.x + 60, y: me.y + 5, z: me.z, kind: 'sam', mine: false, vx: -40, vy: 0, vz: 0, life: 7, harm: 42, age: 1, from: 'sam' });
    run(s, 0.1, { flare: true });
    run(s, 6);
    expect(me.hp).toBe(100);
    expect(me.flares).toBe(3);
  });
});

describe('the saved game', () => {
  it('brings back what was destroyed, earned and rescued', () => {
    const s = start();
    calm(s);
    for (const p of s.net!.parts) if (p.role === 'radar' || p.role === 'bridge') p.foes.forEach((f) => s.strike(f, 1e6));
    const j = job(s, 'rescue');
    s.strike(j.pen!, 1e6);
    run(s, 2);
    land(s);
    const t = reload(s);
    expect(t.jobs!.cash).toBe(s.jobs!.cash);
    expect(t.net!.level).toBe(s.net!.level);
    // The missile sites were switched off by hand above, which the network never heard about
    const down = (q: Sim) => q.net!.parts.filter((p) => p.role !== 'sam').map((p) => p.down);
    expect(down(t)).toEqual(down(s));
    expect(t.land.bridges.every((b) => b.down)).toBe(true);
    expect(t.jobs!.jobs.map((q) => q.state)).toEqual(s.jobs!.jobs.map((q) => q.state));
    expect(job(t, 'rescue').freed).toBe(true);
    run(t, 20);
  });
  it('waits until everybody is out and no clock is running', () => {
    const s = start();
    calm(s);
    expect(s.jobs!.settled).toBe(true);
    s.crew[0].state = 'aboard';
    expect(s.jobs!.settled).toBe(false);
  });
  it('survives a reload with the last target or a replacement open', () => {
    const s = start();
    const m = s.jobs as unknown as { end: (j: Job, w: boolean) => void };
    m.end(job(s, 'hunt'), false);
    for (const j of s.jobs!.jobs.filter((q) => q.main && q.state === 'open').slice(0, NEED)) m.end(j, true);
    const ids = s.jobs!.jobs.map((j) => `${j.id} ${j.state} ${j.name}`);
    expect(reload(s).jobs!.jobs.map((j) => `${j.id} ${j.state} ${j.name}`).sort()).toEqual(ids.sort());
  });
  it('a lost zone keeps upgrades and half the money earned there', () => {
    const s: Save = { ...fresh('x'), cash: 5000, cash0: 800, dead: [1, 2], lives: 1 };
    expect(buy(s, 'armor')).toBe(true);
    expect(s.cash).toBe(4500);
    const n = again(s);
    expect([n.cash, n.lives, n.dead.length, n.ups.armor]).toEqual([2650, 3, 0, 1]);
    // Losing again without earning anything costs nothing more
    expect(again(n).cash).toBe(2650);
  });
  it('ignores broken saves and survives a full or missing store', () => {
    let kept = '';
    const store = { getItem: () => kept, setItem: (_: string, v: string) => void (kept = v) };
    expect(write(store, fresh('a'))).toBe(true);
    expect(write(store, fresh('b'))).toBe(true);
    expect(readAll(store).map((s) => s.seed)).toEqual(['b', 'a']);
    kept = kept.replace('"rockets"', '"lasers"');
    expect(readAll(store).length).toBe(1);
    kept = '{{{';
    expect(readAll(store)).toEqual([]);
    expect(write({ getItem: () => null, setItem: () => { throw new Error('full'); } }, fresh('a'))).toBe(false);
  });
  it('knows every wing load', () => {
    for (const k of ['rockets', 'missiles', 'air', 'fuel', 'cabin'] as SlotItem[]) expect(gear([k, k, k, k], none()).speed).toBeGreaterThan(30);
    expect(gear(STANDARD, none())).toMatchObject({ rockets: 38, missiles: 4, seats: 6 });
    expect(flat({ x: 0, z: 0 }, { x: 3, z: 4 })).toBe(5);
  });
});
