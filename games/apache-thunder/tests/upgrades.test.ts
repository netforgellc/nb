// Upgrades in small steps: every level must be worth its money, and the words must be true.
import { beforeAll, describe, expect, it } from 'vitest';
import { buy, fresh, gear, most, none, price, PRICES, TIERS, UPGRADES, type Levels, type UpgradeId } from '../src/campaign';
import { makeCoast } from '../src/coast';
import { IDLE, Sim, SPECS, STEP, type Command, type Kind, type ShotKind } from '../src/sim';
import type { Zone } from '../src/zone';

let zone: Zone;
beforeAll(() => {
  zone = makeCoast(3);
}, 60_000);
const ids = Object.keys(UPGRADES) as UpgradeId[];
const start = (ups: Partial<Levels> = {}) => {
  const save = { ...fresh('3'), ups: { ...none(), ...ups } };
  const s = new Sim(zone, gear(['rockets', 'rockets', 'missiles', 'missiles'], save.ups), save);
  s.foes.forEach((f) => !f.asleep && s.quiet(f));
  // Not over the pad, where it would land
  s.jump({ x: s.home.x + 60, z: s.home.z });
  return s;
};
const run = (s: Sim, seconds: number, c: Partial<Command> = {}, each: () => void = () => {}) => {
  for (let i = 0; i < Math.round(seconds / STEP); i++) {
    each();
    s.step({ ...IDLE, ...c });
  }
};

describe('levels and prices', () => {
  it('six for what you fight with, three for the rest', () => {
    expect(ids.filter((k) => most(k) === 6).sort()).toEqual(['armor', 'engines', 'gun', 'missiles', 'rockets']);
    for (const l of Object.values(TIERS)) expect(l).toHaveLength(7);
  });
  it('rise gently, and everything costs what four zones pay', () => {
    for (const l of Object.values(PRICES)) for (let i = 1; i < l.length; i++) expect(l[i] / l[i - 1]).toBeLessThan(1.9);
    const all = ids.reduce((a, k) => a + PRICES[most(k)].reduce((p, q) => p + q, 0), 0);
    expect(all).toBe(42_200);
  });
  it('can all be bought, and then no more', () => {
    const s = { ...fresh('3'), cash: 42_200 };
    for (const k of ids) while (price(s, k) !== null) expect(buy(s, k)).toBe(true);
    expect(s.cash).toBe(0);
    expect(ids.map((k) => s.ups[k])).toEqual(ids.map(most));
    expect(ids.some((k) => buy({ ...s, cash: 9999 }, k))).toBe(false);
  });
});

describe('every level does something', () => {
  /** Each number must get better or stay, and every level must change at least one of them. */
  const table: Record<string, (keyof typeof TIERS)[]> = {
    armor: ['harm', 'mg', 'rifle'], engines: ['speed', 'accel', 'boost', 'tired'], gun: ['gun', 'pierce', 'shell'], rockets: ['wide', 'blast', 'bombs'], missiles: ['lock', 'rack', 'warhead'],
  };
  // These are rules of their own: one deadly hit, quicker rockets, fours, two targets, diving
  const own: Record<string, number[]> = { armor: [6], rockets: [1, 2], missiles: [4, 6] };
  it('on paper', () => {
    for (const [k, l] of Object.entries(table)) for (let n = 1; n <= 6; n++) if (!own[k]?.includes(n)) expect(l.some((q) => TIERS[q][n] !== TIERS[q][n - 1]), `${k} ${n}`).toBe(true);
  });
  it('the gun fires faster twice', () => {
    const shots = [0, 1, 2].map((gun) => {
      const s = start({ gun });
      run(s, 6, { gun: true, at: { x: s.me.x, y: s.me.y, z: s.me.z + 60 } });
      return s.score.shots;
    });
    expect(shots[0]).toBeGreaterThan(65);
    expect(shots[0]).toBeLessThan(76);
    expect(shots[1]).toBeGreaterThan(shots[0] + 4);
    expect(shots[2]).toBeGreaterThan(shots[1] + 4);
    expect(shots[2]).toBeLessThan(93);
  });
  it('armor lets through less and less', () => {
    const harm = (armor: number, kind: ShotKind, from: Kind) => {
      const s = start({ armor });
      const { me } = s;
      s.shots.push({ x: me.x + 1, y: me.y, z: me.z, kind, mine: false, vx: -10, vy: 0, vz: 0, life: 1, harm: 20, age: 0, from });
      run(s, 0.05);
      return 100 - me.hp;
    };
    const all = [0, 1, 2, 3, 4, 5, 6];
    expect(all.map((n) => harm(n, 'shell', 'tank'))).toEqual([20, 17.6, 15, 15, 15, 13.2, 13.2].map((n) => expect.closeTo(n, 3)));
    expect(all.map((n) => harm(n, 'mg', 'flak'))).toEqual([20, 17.6, 15, 15, 7.5, 6.6, 6.6].map((n) => expect.closeTo(n, 3)));
    expect(all.map((n) => harm(n, 'mg', 'trooper'))).toEqual([20, 17.6, 15, 0, 0, 0, 0].map((n) => expect.closeTo(n, 3)));
  });
  it('only the last armor survives a deadly hit', () => {
    for (const armor of [5, 6]) {
      const s = start({ armor });
      s.refit(s.gear);
      s.me.hp = 5;
      s.shots.push({ x: s.me.x + 1, y: s.me.y, z: s.me.z, kind: 'shell', mine: false, vx: -10, vy: 0, vz: 0, life: 1, harm: 40, age: 0, from: 'tank' });
      run(s, 0.05);
      expect(s.me.state).toBe(armor === 6 ? 'flying' : 'falling');
    }
  });
  it('the gun gets through a tank better at levels 3 and 4', () => {
    const left = [2, 3, 4].map((gun) => {
      const s = start({ gun });
      const f = s.foe('tank', s.me.x, s.me.z + 40, 0);
      s.shots.push({ x: f.x, y: f.y + 1, z: f.z - 4, kind: 'gun', mine: true, vx: 0, vy: 0, vz: 230, life: 1, harm: 10, age: 0, from: 'me' });
      run(s, 0.05);
      return SPECS.tank.hp - f.hp;
    });
    expect(left[0]).toBeGreaterThan(0);
    expect(left[1]).toBeGreaterThan(left[0]);
    expect(left[2]).toBeGreaterThan(left[1]);
  });
  it('missiles lock on sooner, and there are more of them', () => {
    const time = (missiles: number) => {
      const s = start({ missiles });
      const f = s.foe('tank', s.me.x, s.me.z + 60, 0);
      f.hp = 9999;
      let at = 0;
      run(s, 2, { missile: true, at: { x: f.x, y: f.y + 1, z: f.z } }, () => (at ||= s.shots.some((q) => q.kind === 'guided') ? s.t : 0));
      return at;
    };
    const [a, b, c] = [time(0), time(1), time(2)];
    expect(a).toBeGreaterThan(b);
    expect(b).toBeGreaterThan(c);
    expect(c).toBeGreaterThan(0);
    expect([2, 3].map((n) => gear(['missiles', 'air', 'rockets', 'cabin'], { ...none(), missiles: n })).map((g) => [g.missiles, g.air])).toEqual([[4, 4], [5, 5]]);
  });
  it('the boost comes at level 5 and lasts longer at 6', () => {
    const boost = [4, 5, 6].map((engines) => {
      const s = start({ engines });
      run(s, 1, { x: 1 });
      s.step({ ...IDLE, x: 1, boost: true });
      return s.me.boost;
    });
    expect(boost[0]).toBe(0);
    expect(boost[1]).toBeGreaterThan(1);
    expect(boost[2]).toBeGreaterThan(boost[1] + 0.5);
  });
});
