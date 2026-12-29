import { describe, expect, it } from 'vitest';
import { HALF } from '../src/fall';
import { BAT, Game, STEP, TOP } from '../src/game';
import { build } from '../src/level';
import { unsupported } from '../src/structure';
import { demo, title } from '../src/title';

describe('the start screen', () => {
  it('spells the name inside the field, and it stands', () => {
    const { blocks, chains } = title();
    expect(blocks.length).toBeGreaterThan(140);
    expect(unsupported(blocks, chains)).toEqual([]);
    for (const b of blocks) {
      expect(Math.abs(b.x) + b.w / 2).toBeLessThanOrEqual(HALF);
      expect(b.y + b.h / 2).toBeLessThanOrEqual(TOP);
      expect(b.y).toBeGreaterThan(6);
    }
  });
  it('plays itself to the last brick', () => {
    const g = new Game(title());
    for (let i = 0; i < 600 / STEP && g.phase !== 'won'; i++) {
      demo(g, 0);
      g.step();
      expect(Math.abs(g.bat.x)).toBeLessThanOrEqual(HALF - BAT.half + 1e-6);
      g.happened.length = 0;
    }
    expect(g.phase).toBe('won');
  });
});

it('the slower ball flies at three quarters of the speed', () => {
  const speed = (calm: number) => {
    const g = new Game(build(0));
    g.calm = calm;
    g.launch();
    g.step();
    return Math.hypot(g.ball.vx, g.ball.vy);
  };
  expect(speed(0.75) / speed(1)).toBeCloseTo(0.75, 5);
});
