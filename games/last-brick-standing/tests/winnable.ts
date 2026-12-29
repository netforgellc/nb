import { describe, expect, it } from 'vitest';
import { Game } from '../src/game';
import { build, NAMES } from '../src/level';
import { play } from './bot';

/**
 * A scripted player plays every one of these levels twelve times. That takes minutes, so each world has a test file of
 * its own, and they run side by side.
 */
export const winnable = (what: string, from: number, to = NAMES.length) =>
  describe(what, () => {
    it.each(NAMES.map((n, i) => [n, i] as const).slice(from, to))('%s: can be won by somebody with human reactions', (_, index) => {
      let won = 0;
      for (let seed = 1; seed <= 12; seed++) if (play(new Game(build(index)), seed, 'in').phase === 'won') won++;
      expect(won).toBeGreaterThanOrEqual(9);
    }, 240_000);
  });
