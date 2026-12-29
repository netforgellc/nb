import { beforeAll, describe, expect, it } from 'vitest';
import { makeCoast } from '../src/coast';
import { GRACE, type Role } from '../src/network';
import { IDLE, Sim, type Foe } from '../src/sim';
import { flat, type Spot } from '../src/util';
import type { Zone } from '../src/zone';

let zone: Zone;
beforeAll(() => {
  zone = makeCoast(2);
}, 60000);

const run = (s: Sim, seconds: number, each?: () => void) => {
  for (let i = 0; i < seconds * 60; i++) {
    s.step(IDLE);
    each?.();
  }
};
/** Destroys everything that makes up a part. */
const knock = (s: Sim, role: Role, all = true) => {
  for (const p of s.net!.parts.filter((q) => q.role === role).slice(0, all ? 99 : 1)) for (const f of p.foes) s.strike(f, 1e6);
};
const military = (s: Sim) => s.net!.traffic.filter((f) => f.alive && f.trip && f.trip.job !== 'civil');
/** Holds the helicopter in the air above a spot, unharmed. */
const hold = (s: Sim, p: Spot, up = 13) => () => {
  s.jump(p);
  s.me.y = s.land.top(p.x, p.z) + up;
  s.me.hp = 100;
};
const site = (kind: string) => zone.sites.find((q) => q.kind === kind)!;
const said = (s: Sim, words: string) => s.events.some((e) => e.k === 'say' && e.words.includes(words));

describe('traffic', () => {
  it('keeps moving, stays on dry road and turns without jumping', () => {
    const s = new Sim(zone);
    s.peace = true;
    const was = new Map(s.net!.traffic.map((f) => [f, { x: f.x, z: f.z, far: 0 }]));
    let most = 0;
    run(s, 240, () => {
      for (const [f, w] of was) {
        const d = flat(f, w);
        most = Math.max(most, d);
        Object.assign(w, { x: f.x, z: f.z, far: w.far + d });
        expect(s.land.floor(f.x, f.z)).toBeGreaterThan(1);
      }
    });
    expect(most).toBeLessThan(0.45);
    for (const [f, w] of was) expect(w.far, `${f.kind} ${f.trip?.job}`).toBeGreaterThan(400);
  }, 30000);
  it('goes another way or turns back when bridges fall, and never drives into the gap', () => {
    const s = new Sim(zone);
    s.peace = true;
    run(s, 5);
    knock(s, 'bridge');
    expect(s.land.bridges.every((b) => b.down)).toBe(true);
    run(s, 200, () => {
      for (const f of s.net!.traffic) if (f.alive) expect(s.land.floor(f.x, f.z), f.kind).toBeGreaterThan(1);
    });
  }, 30000);
  it('takes what is on a bridge down with it', () => {
    const s = new Sim(zone);
    s.peace = true;
    let on: Foe | undefined;
    run(s, 400, () => (on ??= s.net!.traffic.find((f) => f.alive && s.land.onBridge(f.x, f.z))));
    expect(on).toBeDefined();
    const t = new Sim(zone);
    t.peace = true;
    let car: Foe | undefined;
    for (let i = 0; i < 24000 && !car; i++) {
      t.step(IDLE);
      car = t.net!.traffic.find((f) => f.alive && t.land.onBridge(f.x, f.z));
    }
    knock(t, 'bridge');
    expect(car!.alive).toBe(false);
  }, 60000);
  it('runs dry within minutes once the depot is gone, except for civilians', () => {
    const s = new Sim(zone);
    s.peace = true;
    knock(s, 'fuel');
    run(s, 210);
    for (const f of military(s)) expect(f.moving, `${f.kind} ${f.trip!.job}`).toBeLessThan(0.05);
    expect(s.net!.traffic.some((f) => f.trip?.job === 'civil' && f.moving > 0.3)).toBe(true);
  }, 30000);
});

describe('what leans on what', () => {
  /** Missiles launched at a helicopter hanging in the open, 120 m from a site. */
  const launches = (cut?: Role) => {
    const s = new Sim(zone);
    if (cut) knock(s, cut);
    const sam = s.foes.find((f) => f.kind === 'sam')!;
    s.foes.forEach((f) => f !== sam && f.kind !== 'radar' && (f.alive = false));
    let n = 0;
    const stay = hold(s, { x: sam.x + 85, z: sam.z + 85 }, 60);
    stay();
    run(s, 40, () => {
      stay();
      n += s.events.filter((e) => e.k === 'launch').length;
      s.events.length = 0;
    });
    return n;
  };
  it('missiles go blind without their radar, and slow without power', () => {
    const [all, noRadar, noPower] = [launches(), launches('radar'), launches('power')];
    expect(all).toBeGreaterThan(3);
    expect(noRadar).toBe(0);
    expect(noPower).toBeLessThan(all);
    expect(noPower).toBeGreaterThan(0);
  });
  it('every radar guides something', () => {
    const net = new Sim(zone).net!;
    for (const p of net.parts.filter((q) => q.role === 'radar')) expect([...net.guides.values()]).toContain(p);
  });
  it('a radar only guides its own sites', () => {
    const s = new Sim(zone);
    knock(s, 'radar', false);
    const blind = s.foes.filter((f) => f.kind === 'sam').map((f) => s.net!.blind(f));
    expect(blind).toContain(true);
    expect(blind).toContain(false);
  });
  /** Trucks sent after an alarm at the depot. */
  const helpers = (...cut: Role[]) => {
    const s = new Sim(zone);
    for (const c of cut) knock(s, c);
    const d = site('depot');
    run(s, 25, hold(s, { x: d.x, z: d.z + 40 }));
    return { n: s.net!.traffic.filter((f) => f.trip?.job === 'help').length, rang: s.events.some((e) => e.k === 'alarm') };
  };
  it('an alarm brings help, unless the mast or the barracks are gone', () => {
    expect(helpers()).toEqual({ n: 2, rang: true });
    expect(helpers('mast')).toEqual({ n: 0, rang: true });
    expect(helpers('barracks')).toEqual({ n: 0, rang: true });
  }, 30000);
  it('help drives to the alarm and goes home again', () => {
    const s = new Sim(zone);
    const d = site('depot');
    run(s, 25, hold(s, { x: d.x, z: d.z + 40 }));
    const l = s.net!.traffic.filter((f) => f.trip?.job === 'help');
    let near = 999;
    s.jump(s.home);
    s.peace = true;
    run(s, 420, () => l.forEach((f) => (near = Math.min(near, flat(f, d)))));
    expect(near).toBeLessThan(90);
    expect(l.every((f) => f.away)).toBe(true);
  }, 30000);
});

/** Out on a road, away from bases and from home, whose missiles would chase a hunter off. */
const lonely = (s: Sim): Spot => {
  const room = (p: Spot) => Math.min(...s.zone.sites.filter((q) => q.kind !== 'landmark').map((q) => flat(q, p) * (q.kind === 'home' ? 0.6 : 1)));
  return s.net!.net.spots.reduce((a, p) => (room(p) > room(a) ? p : a));
};

describe('the alert', () => {
  it('rises as parts fall, never drops, and stays put in peace', () => {
    const s = new Sim(zone);
    const seen = [s.net!.level];
    for (const role of ['radar', 'power', 'mast', 'sam'] as const) {
      knock(s, role);
      seen.push(s.net!.level);
    }
    expect(seen).toEqual([...seen].sort());
    expect([seen[0], seen[seen.length - 1]]).toEqual([1, 4]);
    const t = new Sim(zone);
    t.peace = true;
    for (const role of ['radar', 'power', 'mast', 'sam'] as const) knock(t, role);
    expect(t.net!.level).toBe(1);
  });
  /** Seconds until a hunter comes, over open ground at the highest level. */
  const hunted = (...cut: Role[]) => {
    const s = new Sim(zone);
    for (const role of ['radar', 'power', 'sam', 'mast', ...cut] as const) knock(s, role);
    const at = { x: s.home.x, z: s.home.z };
    const stay = hold(s, at, 30);
    for (let i = 0; i < 60 * 180; i++) {
      stay();
      s.step(IDLE);
      if (s.foes.some((f) => f.kind === 'hind')) return i / 60;
    }
    return Infinity;
  };
  it('sends hunters, but not within a minute of leaving base, nor without a command post', () => {
    const t = hunted();
    expect(t).toBeGreaterThanOrEqual(GRACE);
    expect(t).toBeLessThan(120);
    expect(hunted('command')).toBe(Infinity);
  }, 30000);
  it('a hunter finds you in the open, and gives up when it loses you', () => {
    const s = new Sim(zone);
    for (const role of ['radar', 'power', 'sam', 'mast'] as const) knock(s, role);
    let stay = hold(s, lonely(s), 30);
    run(s, 125, stay);
    const f = s.foes.find((q) => q.kind === 'hind')!;
    expect(said(s, 'Hunter helicopter')).toBe(true);
    expect(s.score.harm.hind).toBeGreaterThan(0);
    // Gone: landed behind the sandbags
    s.me.state = 'parked';
    run(s, 90, () => (s.me.state = 'parked'));
    expect(f.away).toBe(true);
    stay = () => undefined;
  }, 30000);
  it('a hunter that is shot down falls to the ground', () => {
    const s = new Sim(zone);
    for (const role of ['radar', 'power', 'sam', 'mast'] as const) knock(s, role);
    run(s, 110, hold(s, lonely(s), 30));
    const f = s.foes.find((q) => q.kind === 'hind')!;
    s.strike(f, 1e6);
    run(s, 6);
    expect(f.down).toBe(true);
    expect(f.y - s.land.top(f.x, f.z)).toBeLessThan(1);
  }, 30000);
});

it('never aims for civilians, and counts them if you hit one', () => {
  const s = new Sim(zone);
  s.peace = true;
  const car = s.foes.find((f) => f.kind === 'car')!;
  s.jump({ x: car.x, z: car.z + 40 });
  run(s, 1);
  s.step({ ...IDLE, at: { x: car.x, y: car.y, z: car.z } });
  expect(s.target?.kind).not.toBe('car');
  s.strike(car, 1e6);
  expect(s.score.civilians).toBe(1);
});
