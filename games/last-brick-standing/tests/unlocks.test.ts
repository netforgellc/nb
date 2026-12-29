import { describe, expect, it } from 'vitest';
import { Game, STEP, type Happened } from '../src/game';
import { build, NAMES, PAR, TRIAL } from '../src/level';
import { FEATS, isNew, isOpen, keyOf, need, read, THINGS, total, Watch, type Feat } from '../src/unlocks';

const of = (feat: Feat) => THINGS.find((t) => t.feat === feat)!;
const go = (level: number | null = 0, e = read(null)) => {
  const g = new Game(build(level ?? 0)),
    w = new Watch(e, level);
  return { e, g, w, see: (h: Happened[] = [], dt = STEP) => w.see(g, h, dt) };
};
const WON: Happened = { t: 'won' };

describe('the workshop', () => {
  it('has 15 bats, 12 balls and 10 trails, each once and each with one way to get it', () => {
    const n = (k: string) => THINGS.filter((t) => t.kind === k).length;
    expect([n('bat'), n('ball'), n('tail')]).toEqual([15, 12, 10]);
    expect(new Set(THINGS.map(keyOf)).size).toBe(37);
    expect(THINGS.filter((t) => !t.stars && !t.feat)).toHaveLength(3);
    expect(new Set(THINGS.map((t) => t.feat).filter(Boolean)).size).toBe(Object.keys(FEATS).length);
  });
  it('opens something for every five stars, the last with all 120', () => {
    expect(TRIAL).toBe(40);
    const e = read(null);
    let was = THINGS.filter((t) => isOpen(e, t)).length;
    expect(was).toBe(3);
    for (let s = 1; s <= 120; s++) {
      const n = NAMES[Math.floor((s - 1) / 3)];
      e.stars[n] = (e.stars[n] ?? 0) + 1;
      const now = THINGS.filter((t) => isOpen(e, t)).length;
      expect(now - was).toBe(s % 5 ? 0 : 1);
      was = now;
    }
    expect(total(e)).toBe(120);
    expect(was).toBe(27);
  });
  it('survives a broken save, and never wears what is locked', () => {
    for (const bad of [null, 3, 'x', [], { stars: 4, feats: 'no', wear: 1 }, { stars: { [NAMES[0]]: 99, nowhere: 3 }, feats: ['fly', 7], walls: -2, wear: { bat: 'gold', ball: 'x' } }]) {
      const e = read(bad);
      expect(total(e)).toBe(0);
      expect([e.feats, e.walls, e.wear]).toEqual([[], 0, { bat: 'steel', ball: 'ember', tail: 'light' }]);
    }
    const good = read({ stars: { [NAMES[0]]: 3, [NAMES[1]]: 2 }, feats: ['dizzy'], wear: { bat: 'dog', ball: 'ember', tail: 'light' } });
    expect(read(JSON.parse(JSON.stringify(good)))).toEqual(good);
    expect(good.wear.bat).toBe('dog');
    expect(isNew(good, of('dizzy'))).toBe(true);
    expect(need(good, THINGS.find((t) => t.stars === 10)!)).toEqual({ text: 'Get 10 stars', have: 5, of: 10 });
  });
});

describe('what a game earns', () => {
  it('keeps the best stars of each level, but none for trial walls or the tower', () => {
    const e = read(null);
    for (const [hits, want] of [[PAR[0][1] + 1, 1], [PAR[0][0], 3], [PAR[0][1], 3]]) {
      const { g, see } = go(0, e);
      g.batHits = hits;
      expect(see([WON])).toBe(true === (hits !== PAR[0][1]));
      expect(e.stars[NAMES[0]]).toBe(want);
    }
    go(TRIAL, e).see([WON]);
    go(null, e).see([WON]);
    expect(total(e)).toBe(3);
  });
  it('knows every feat', () => {
    const stun: Happened = { t: 'stun', x: 0, hot: false },
      power = (p: 'fire' | 'plough' | 'three' | 'blast' | 'magnet'): Happened => ({ t: 'power', power: p, x: 0 });
    let q = go();
    q.see([stun, stun]);
    expect(q.e.feats).toEqual([]);
    q.see([stun]);
    expect(q.e.feats).toEqual(['dizzy']);

    q = go();
    q.g.best = 49;
    q.see();
    expect(q.e.feats).toEqual([]);
    q.g.best = 50;
    q.see();
    expect(q.e.feats).toEqual(['fifty']);

    q = go();
    q.see([WON]);
    expect(q.e.feats).toEqual(['plain']);
    q = go();
    q.see([power('fire')]);
    q.see([WON]);
    expect(q.e.feats).toEqual([]);
    q.g.power.fire = 2;
    q.g.lives = 1;
    q.see([WON]);
    expect(q.e.feats).toEqual(['blaze', 'comeback']);

    q = go();
    for (const p of ['fire', 'plough', 'three', 'blast', 'blast'] as const) q.see([power(p)]);
    expect([q.e.feats, need(q.e, of('painter')).have]).toEqual([[], 4]);
    q.see([power('magnet')]);
    expect(q.e.feats).toEqual(['painter']);

    q = go(null);
    q.see([{ t: 'climb', floor: 10, extra: true }]);
    expect(q.e.feats).toEqual([]);
    q.see([{ t: 'climb', floor: 11, extra: false }]);
    expect([q.e.feats, q.e.walls]).toEqual([['climber'], 10]);

    q = go(NAMES.indexOf('The Frozen Organ'));
    q.see([power('fire'), WON]);
    expect(q.e.feats).toEqual(['organist']);
  });
  it('sees a ball lost within three seconds in a real game, and not a later one', () => {
    for (const [wait, want] of [[0.5, ['oops']], [4, []]] as const) {
      const { e, g, see } = go();
      const run = (s: number, f = () => {}) => {
        for (let i = 0; i < s / STEP; i++) {
          f();
          g.step();
          see(g.happened.splice(0));
        }
      };
      run(5); // a long think before launching doesn't count
      g.launch();
      run(wait, () => Object.assign(g.ball, { x: 6.4, y: 3, vx: 0, vy: 9 }));
      Object.assign(g.ball, { x: 6, y: -1, vx: 0, vy: -9 });
      run(0.1);
      expect(g.lives).toBe(2);
      expect(e.feats).toEqual(want);
    }
  });
  it('counts 20 seconds with three balls, in one stretch', () => {
    const { e, g, see } = go();
    g.phase = 'play';
    g.balls = [g.balls[0], { ...g.balls[0] }, { ...g.balls[0] }];
    see([], 19);
    g.balls.length = 2;
    see([], 1);
    g.balls.push({ ...g.balls[0] });
    see([], 19);
    expect(e.feats).toEqual([]);
    see([], 1.1);
    expect(e.feats).toEqual(['juggler']);
  });
});
