import { describe, expect, it } from 'vitest';
import { meet } from '../src/fall';
import { BALL, Game, STEP } from '../src/game';
import { castle } from '../src/level';
import { unsupported } from '../src/structure';
import { play } from './bot';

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

  it('has a hanging section that comes down with either chain, or with the stone a chain hangs from', () => {
    const { blocks, chains } = castle();
    for (const c of chains) {
      expect(unsupported(blocks, chains, c)).toHaveLength(8);
      expect(c.from?.set).toBe(true);
    }
    // The wall itself stays up whatever is missing
    expect(unsupported(blocks, chains, blocks[20])).toEqual([]);
  });

  it('never leaves anything floating, whichever piece goes', () => {
    const size = castle().blocks.length;
    for (let i = 0; i < size; i++) {
      const { blocks, chains } = castle();
      blocks[i].state = 'gone';
      for (const c of chains) if (c.from === blocks[i] || c.block === blocks[i]) c.state = 'gone';
      for (const b of unsupported(blocks, chains)) b.state = 'gone';
      for (const b of blocks) {
        if (b.state !== 'up' || b.set) continue;
        const under = blocks.some(
          (c) => c.state === 'up' && Math.abs(b.y - b.h / 2 - c.y - c.h / 2) < 0.06 && Math.abs(b.x - c.x) < (b.w + c.w) / 2 - 0.02,
        );
        expect(under || chains.some((c) => c.block === b), `block ${b.id} without ${i}`).toBe(true);
      }
    }
  });
});

const recheck = (g: Game) => ((g as unknown as { check: boolean }).check = true);
const run = (g: Game, s: number) => {
  for (let i = 0; i < s / STEP; i++) g.step();
};

describe('the hanging section', () => {
  it('comes down with everything on it, breaks some of the wall, and adds it all to the streak', () => {
    const g = new Game();
    const loose = g.blocks.filter((b) => !b.set);
    g.chains[0].state = 'gone';
    recheck(g);
    run(g, 9);
    expect(loose.every((b) => b.state === 'gone')).toBe(true);
    expect(g.streak).toBeGreaterThan(loose.length);
    expect(g.blocks.filter((b) => b.state === 'fall')).toEqual([]);
  });
});

describe('streaks and speed', () => {
  /** Break one block with the ball, from right below it. Starts at the bottom, far from the platform. */
  const hit = (g: Game) => {
    const b = g.blocks.filter((q) => q.state === 'up' && q.set && q.hp === 1).at(-1)!;
    Object.assign(g.ball, { x: b.x, y: b.y - b.h / 2 - BALL - 0.02, vx: 0, vy: 9, curve: 0 });
    const had = g.streak;
    while (g.streak === had) g.step();
  };

  it('each block in a row is worth more than the one before', () => {
    const g = new Game();
    g.launch();
    for (let i = 0; i < 4; i++) hit(g);
    expect(g.streak).toBe(4);
    expect(g.score).toBe(10 + 20 + 30 + 40);
  });

  it('the bat ends the streak but not the speed, which wears off in a few seconds', () => {
    const g = new Game();
    g.launch();
    const normal = g.speed;
    for (let i = 0; i < 18; i++) hit(g);
    expect(g.speed).toBeGreaterThan(normal * 1.75);
    expect(g.speed).toBeLessThan(normal * 1.95);
    Object.assign(g.ball, { x: g.bat.x, y: 1.6, vx: 0, vy: -9 });
    while (g.batHits === 0) g.step();
    expect(g.streak).toBe(0);
    expect(g.speed).toBeGreaterThan(normal * 1.6);
    for (let i = 0; i < 6 / STEP; i++) {
      // Keep it away from the blocks
      Object.assign(g.ball, { y: 4 });
      g.step();
    }
    expect(g.speed).toBeLessThan(normal * 1.05);
  });

  it('losing the ball ends both', () => {
    const g = new Game();
    g.launch();
    for (let i = 0; i < 8; i++) hit(g);
    Object.assign(g.ball, { x: g.bat.x + 3, y: 0, vx: 0, vy: -9 });
    while (g.phase === 'play') g.step();
    expect([g.streak, g.heat, g.balls]).toEqual([0, 0, 2]);
  });
});

describe('ball', () => {
  it('keeps inside the field at full speed and never ends up inside a block', () => {
    const g = new Game();
    g.batHits = 100;
    g.launch();
    for (let i = 0; i < 120 * 90 && g.phase === 'play'; i++) {
      g.want = g.ball.x + Math.sin(i / 97) * 0.7;
      g.heat = 1;
      g.step();
      expect(Math.abs(g.ball.x)).toBeLessThanOrEqual(4.5);
      expect(g.ball.y).toBeLessThan(15.7);
      for (const b of g.blocks)
        if (b.state === 'up') expect(Math.abs(g.ball.x - b.x) > b.w / 2 - 0.03 || Math.abs(g.ball.y - b.y) > b.h / 2 - 0.03).toBe(true);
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
  it('often gets the ball in behind the wall, and more often for somebody who aims', () => {
    const best = (aim: 'in' | 'any') =>
      Array.from({ length: 30 }, (_, i) => play(new Game(), i + 1, aim).best).sort((a, b) => a - b)[15];
    const aimed = best('in');
    expect(aimed).toBeGreaterThanOrEqual(25);
    expect(aimed).toBeGreaterThan(best('any'));
  }, 240_000);

  it('can be won by somebody with human reactions', () => {
    let won = 0;
    for (let seed = 1; seed <= 20; seed++) if (play(new Game(), seed, 'in').phase === 'won') won++;
    expect(won).toBeGreaterThanOrEqual(12);
  }, 120_000);
});
