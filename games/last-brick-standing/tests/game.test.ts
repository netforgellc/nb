import { describe, expect, it } from 'vitest';
import { meet } from '../src/fall';
import { BALL, Game, STEP } from '../src/game';
import { castle } from '../src/level';
import { unsupported, type Block } from '../src/structure';
import { play } from './bot';

const near = (blocks: Block[], x: number, y: number) =>
  blocks.reduce((a, b) => (Math.hypot(b.x - x, b.y - y) < Math.hypot(a.x - x, a.y - y) ? b : a));

describe('the castle stands', () => {
  it('nothing falls before it is hit', () => {
    const { blocks, chains } = castle();
    expect(unsupported(blocks, chains)).toEqual([]);
    const g = new Game();
    for (let i = 0; i < 600; i++) g.step();
    expect(g.blocks.every((b) => b.state === 'up')).toBe(true);
  });

  it('blocks touch but never overlap', () => {
    const { blocks } = castle();
    for (const a of blocks)
      for (const b of blocks) {
        const m = a.id < b.id ? meet(a, b) : null;
        if (m) expect(Math.max(...m.points.map((p) => p[2])), `${a.id} and ${b.id}`).toBeLessThan(0.03);
      }
  });

  it('has weak points that each bring down a good part of it', () => {
    const { blocks, chains } = castle();
    const falls = (it: Parameters<typeof unsupported>[2]) => unsupported(blocks, chains, it).length;
    const [bridge, weight, left, right] = chains.map(falls);
    expect(bridge).toBeGreaterThanOrEqual(12);
    expect(weight).toBe(1);
    expect(left).toBeGreaterThanOrEqual(10);
    expect(right).toBeGreaterThanOrEqual(10);
    expect(falls(near(blocks, 2.95, 8.8))).toBeGreaterThanOrEqual(5);
    // An ordinary block at the top carries nothing
    expect(falls(near(blocks, 3.5, 11.7))).toBe(0);
  });

  it('never leaves anything floating, whichever piece goes', () => {
    const size = castle().blocks.length;
    for (let i = 0; i < size; i++) {
      const { blocks, chains } = castle();
      if (blocks[i].kind === 'ledge') continue;
      blocks[i].state = 'gone';
      for (const b of unsupported(blocks, chains)) b.state = 'gone';
      for (const b of blocks) {
        if (b.state !== 'up' || b.kind === 'ledge') continue;
        const under = blocks.some(
          (c) => c.state === 'up' && Math.abs(b.y - b.h / 2 - c.y - c.h / 2) < 0.06 && Math.abs(b.x - c.x) < (b.w + c.w) / 2 - 0.02,
        );
        expect(under || chains.some((c) => c.block === b), `block ${b.id} without ${i}`).toBe(true);
      }
    }
  });
});

describe('bringing it down', () => {
  const run = (g: Game, s: number) => {
    for (let i = 0; i < s / STEP; i++) g.step();
  };
  const without = (pick: (g: Game) => void) => {
    const g = new Game();
    pick(g);
    (g as unknown as { check: boolean }).check = true;
    run(g, 9);
    return g;
  };

  it('a cut chain tips the platform and everything on it comes down', () => {
    const g = without((q) => (q.chains[2].state = 'gone'));
    expect(g.blocks.filter((b) => b.y > 9 && b.x < 1 && b.state !== 'gone')).toEqual([]);
    expect(g.biggest).toBeGreaterThanOrEqual(11);
  });

  it('a tower without its left post falls away from the wall', () => {
    const g = new Game();
    near(g.blocks, 2.95, 8.8).state = 'gone';
    (g as unknown as { check: boolean }).check = true;
    const top = near(g.blocks, 3.5, 11.7);
    run(g, 0.55);
    expect(top.x).toBeLessThan(3.4);
  });

  it('a collapse is worth far more than the same blocks one by one', () => {
    const g = without((q) => (q.chains[2].state = 'gone'));
    expect(g.score).toBeGreaterThan(1200);
  });

  it('nothing is left lying about', () => {
    const g = without((q) => (near(q.blocks, 3, 8.8).state = 'gone'));
    expect(g.blocks.filter((b) => b.state === 'fall')).toEqual([]);
  });
});

describe('ball', () => {
  it('keeps inside the field at full speed and never ends up inside a block', () => {
    const g = new Game();
    g.batHits = 100;
    g.launch();
    for (let i = 0; i < 120 * 90 && g.phase === 'play'; i++) {
      g.want = g.ball.x + Math.sin(i / 97) * 0.7;
      g.step();
      expect(Math.abs(g.ball.x)).toBeLessThanOrEqual(4.5);
      expect(g.ball.y).toBeLessThan(15.7);
      for (const b of g.blocks)
        if (b.state === 'up')
          expect(Math.abs(g.ball.x - b.x) > b.w / 2 - BALL || Math.abs(g.ball.y - b.y) > b.h / 2 - 0.05).toBe(true);
    }
  });

  it('goes where the bat sends it', () => {
    for (const [off, way] of [[-0.8, -1], [0.8, 1]] as const) {
      const g = new Game();
      g.launch();
      Object.assign(g.ball, { x: off * 0.95, y: 1.6, vx: 0, vy: -9 });
      while (g.ball.vy < 0) g.step();
      expect(Math.sign(g.ball.vx)).toBe(way);
    }
  });
});

describe('a whole game', () => {
  it('rewards aiming at weak points with far fewer bat hits', () => {
    const middle = (aim: 'weak' | 'any') =>
      Array.from({ length: 25 }, (_, i) => play(new Game(), i + 1, aim).batHits).sort((a, b) => a - b)[12];
    expect(middle('weak')).toBeLessThanOrEqual(middle('any') * 0.7);
  }, 120_000);

  it('can be won by somebody with human reactions', () => {
    let won = 0;
    for (let seed = 1; seed <= 20; seed++) if (play(new Game(), seed, 'weak').phase === 'won') won++;
    expect(won).toBeGreaterThanOrEqual(12);
  }, 120_000);
});
