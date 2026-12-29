// The start screen: the game's name built out of blocks, in a hall where the game plays by itself.
import { TOP, type Game } from './game';
import type { Level } from './level';
import { HITS, type Block, type Kind } from './structure';

const LETTERS: Record<string, string> = {
  L: '#.. #.. #.. #.. ###', A: '.#. #.# ### #.# #.#', S: '### #.. ### ..# ###', T: '### .#. .#. .#. .#.', B: '##. #.# ##. #.# ##.',
  R: '##. #.# ##. #.# #.#', I: '# # # # #', C: '### #.. #.. #.. ###', K: '#.# #.# ##. #.# #.#', N: '#..# ##.# #.## #..# #..#',
  D: '##. #.# #.# #.# ##.', G: '#### #... #.## #..# ####',
};
const LINES: { word: string; size: number; kind: Kind; tints: string[] }[] = [
  { word: 'LAST', size: 0.52, kind: 'stone', tints: ['#f7b548', '#e59a2c', '#ffcb72'] },
  { word: 'BRICK', size: 0.6, kind: 'stone', tints: ['#d4583a', '#b8432b', '#e0704e'] },
  { word: 'STANDING', size: 0.41, kind: 'stone', tints: ['#efe4cf', '#d9ccb4', '#fff6e4'] },
];
export function title(): Level {
  const blocks: Block[] = [];
  let y = TOP - 0.35;
  for (const { word, size, kind, tints } of LINES) {
    const rows = Array.from({ length: 5 }, (_, r) => [...word].map((c) => LETTERS[c].split(' ')[r]).join('.')),
      wide = rows[0].length;
    rows.forEach((row, r) =>
      [...row].forEach((c, i) => {
        if (c !== '#') return;
        blocks.push({
          id: blocks.length, kind, tint: tints[(i * 5 + r * 3) % 3], x: (i - (wide - 1) / 2) * size, y: y - (r + 0.5) * size, w: size, h: size, a: 0,
          vx: 0, vy: 0, va: 0, hp: HITS[kind], state: 'up', set: true, burn: 0, crack: 0, fell: 0, still: 0, carries: 0, safe: 0,
        });
      }),
    );
    y -= size * 5 + 0.35;
  }
  return { blocks, chains: [] };
}
/** Play by itself: catch every ball, now with one end of the bat and now with the other. */
export function demo(game: Game, wait: number) {
  if (game.phase === 'ready' && wait <= 0) game.launch();
  game.lives = 3;
  game.want = game.ball.x + Math.sin(game.time * 1.7) * 0.95;
}
