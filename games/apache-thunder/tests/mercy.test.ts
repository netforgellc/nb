// The gentler start on the coast and in the canyons: guns have to find their aim, missiles lock on slowly, and repair crates.
import { beforeAll, describe, expect, it } from 'vitest';
import { fresh, gear, none, type Save } from '../src/campaign';
import { makeCanyon } from '../src/canyon';
import { makeCoast } from '../src/coast';
import { makeDelta } from '../src/delta';
import { makeOil } from '../src/oil';
import { IDLE, PATCH, Sim, SPECS, STEP, type Cargo, type Foe } from '../src/sim';
import { flat } from '../src/util';
import type { Zone } from '../src/zone';

let coast: Zone;
let canyon: Zone;
beforeAll(() => {
  [coast, canyon] = [makeCoast(3), makeCanyon(3)];
}, 60_000);

const start = (zone = coast, save: Save = fresh('3')) => new Sim(zone, gear(save.slots, none()), save);
const run = (s: Sim, seconds: number, each: () => void = () => {}) => {
  for (let i = 0; i < seconds / STEP; i++) {
    each();
    s.step(IDLE);
  }
};
/** One gun, you, and nobody else, on open ground. Holds you in the air 60 m away from it. */
function duel(zone: Zone, kind: 'flak' | 'sam') {
  const s = start(zone);
  for (const f of s.foes) if (!f.asleep) s.quiet(f);
  const p = s.jobs!.firm({ x: s.home.x, z: s.home.z });
  const f = s.foe(kind, p.x, p.z, 0);
  const hold = () => {
    s.jump({ x: p.x, z: p.z + 60 });
    s.me.y = s.land.height(p.x, p.z) + 24;
  };
  hold();
  return { s, f, hold };
}
const hits = (zone: Zone, until: number) => {
  const { s, hold } = duel(zone, 'flak');
  const at: number[] = [];
  let hp = s.me.hp;
  run(s, until, () => {
    hold();
    if (s.me.hp < hp) at.push(s.t);
    [hp, s.me.hp] = [100, 100];
  });
  return at;
};

describe('finding their aim', () => {
  it('is only for the coast and the canyons', () => {
    expect([coast.mercy?.aim, canyon.mercy?.aim]).toEqual([5, 3]);
    expect(makeDelta(2).mercy).toBeUndefined();
    expect(makeOil(2).mercy).toBeUndefined();
  }, 60_000);
  it('a gun misses at first and hits later, sooner in the canyon', () => {
    const [a, b] = [hits(coast, 12), hits(canyon, 12)];
    expect(a.length).toBeGreaterThan(5);
    expect(a[0]).toBeGreaterThan(3);
    expect(b[0]).toBeLessThan(a[0]);
    // The harm of a hit is what it was
    expect(a.filter((t) => t > 6).length).toBeGreaterThan(a.filter((t) => t < 5).length);
  });
  it('is lost again after a few seconds out of sight', () => {
    const { s, f, hold } = duel(coast, 'flak');
    run(s, 8, () => (hold(), (s.me.hp = 100)));
    expect(f.aimed).toBe(1);
    run(s, 1.5, () => s.jump({ x: f.x, z: f.z + 400 }));
    expect(f.aimed).toBeGreaterThan(0.3);
    run(s, 2.5, () => s.jump({ x: f.x, z: f.z + 400 }));
    expect(f.aimed).toBe(0);
  });
  it('missiles take about twice as long to lock on at the coast', () => {
    const launch = (zone: Zone) => {
      const { s, hold } = duel(zone, 'sam');
      let at = 0;
      run(s, 9, () => {
        hold();
        s.me.hp = 100;
        if (!at && s.shots.some((q) => q.kind === 'sam')) at = s.t;
      });
      return at;
    };
    const [soft, hard] = [launch({ ...coast }), launch({ ...coast, mercy: undefined })];
    expect(hard).toBeGreaterThan(1.5);
    expect(soft - hard).toBeGreaterThan(1.6);
    expect(soft - hard).toBeLessThan(2.6);
  });
});

describe('repair crates', () => {
  const crates = (s: Sim) => s.cargo.filter((c) => c.kind === 'repair' && c.state !== 'gone');
  const guns = (s: Sim, i: number) => s.foes.filter((f) => f.site === i && f.kind !== 'trooper' && SPECS[f.kind].range && !f.mount && f.car === undefined);
  const outpost = (s: Sim) => s.zone.sites.findIndex((_, i) => guns(s, i).length > 1);
  const clear = (s: Sim): Cargo => {
    const l = guns(s, outpost(s));
    l.forEach((f: Foe, i) => {
      expect(crates(s).filter((c) => c.id !== 'r')).toHaveLength(0);
      s.strike(f, 9999);
      if (i < l.length - 1) return;
    });
    return crates(s).find((c) => c.id !== 'r')!;
  };
  const over = (s: Sim, c: Cargo) => Object.assign(s.me, { x: c.x, z: c.z, vx: 0, vz: 0, y: s.land.top(c.x, c.z) + 13, state: 'flying' });

  it('lie at an outpost once its last gun is gone, on firm ground', () => {
    const s = start();
    const c = clear(s);
    expect(c).toBeDefined();
    expect(flat(c, s.zone.sites[outpost(s)])).toBeLessThan(70);
    expect(s.land.wet(c.x, c.z)).toBe(false);
  });
  it('are winched up in about two seconds and give back armor', () => {
    const s = start();
    const c = clear(s);
    s.foes.forEach((f) => !f.asleep && s.quiet(f));
    over(s, c);
    s.me.hp = 30;
    run(s, 1, () => over(s, c));
    expect(c.state).toBe('hook');
    run(s, 2, () => over(s, c));
    expect(c.state).toBe('gone');
    expect(s.me.hp).toBe(30 + PATCH);
  });
  it('are left alone while there is nothing to repair', () => {
    const s = start();
    const c = clear(s);
    s.foes.forEach((f) => !f.asleep && s.quiet(f));
    run(s, 4, () => over(s, c));
    expect(c.state).toBe('ground');
  });
  it('wait for you in a saved game, but only until you take them', () => {
    const s = start();
    const c = clear(s);
    s.load('repair', { x: 40, z: -50 }, 'r');
    const again = () => new Sim(coast, gear(s.gear.slots, none()), JSON.parse(JSON.stringify(s.jobs!.store())) as Save);
    const before = crates(s).length;
    expect(crates(again())).toHaveLength(before);
    c.state = 'gone';
    expect(crates(again())).toHaveLength(before - 1);
  });
  it('never turn up in a game saved before there were any', () => {
    const s = start();
    clear(s);
    const { left: _, ...old } = JSON.parse(JSON.stringify(s.jobs!.store())) as Save;
    const again = new Sim(coast, gear(s.gear.slots, none()), old);
    expect(crates(again)).toHaveLength(0);
    // Nor after the next landing
    expect(crates(new Sim(coast, gear(s.gear.slots, none()), JSON.parse(JSON.stringify(again.jobs!.store())) as Save))).toHaveLength(0);
  });
  it('lie at no more than six outposts of a map', () => {
    for (const zone of [coast, canyon]) {
      const s = start(zone);
      zone.sites.forEach((_, i) => guns(s, i).forEach((f) => s.quiet(f)));
      const n = crates(new Sim(zone, gear(s.gear.slots, none()), JSON.parse(JSON.stringify(s.jobs!.store())) as Save)).length;
      expect(n).toBeGreaterThan(2);
      expect(n).toBeLessThan(7);
    }
  });
  it('come from about one wrecked truck in ten', () => {
    const s = start();
    let n = 0;
    for (let i = 0; i < 300; i++) {
      const f = s.foe('pickup', s.home.x + 60, s.home.z, 0);
      s.strike(f, 9999);
      n = crates(s).length;
    }
    expect(n).toBeGreaterThan(14);
    expect(n).toBeLessThan(48);
  });
});
