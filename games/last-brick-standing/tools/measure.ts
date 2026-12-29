// Does the ball get in behind the wall and run wild? npm run measure
import { Game } from '../src/game';
import { build, NAMES } from '../src/level';
import { play } from '../tests/bot';

// To try another wall: WALL='rows' npm run measure
const wall = process.env.WALL || undefined;

const mid = (a: number[]) => [...a].sort((p, q) => p - q)[a.length >> 1];
const TRIES = 40;
for (const index of wall ? [0] : NAMES.keys()) {
  if (process.env.ONLY && !process.env.ONLY.split(',').includes(String(index + 1))) continue;
  console.log(wall ? 'your wall' : NAMES[index], new Game(build(index, wall)).left, 'blocks');
for (const aim of ['in', 'any'] as const) {
  const runs = Array.from({ length: TRIES }, (_, i) => {
    const streaks: number[] = [];
    const g = play(new Game(build(index, wall)), i + 1, aim, 420, (h) => h.t === 'ended' && streaks.push(h.count));
    if (g.streak) streaks.push(g.streak);
    const total = streaks.reduce((a, b) => a + b, 0) || 1;
    return { g, wild: streaks.filter((s) => s >= 10).reduce((a, b) => a + b, 0) / total };
  });
  const won = runs.filter((r) => r.g.phase === 'won');
  console.log(
    aim.padEnd(4),
    `won ${won.length}/${TRIES}`,
    `| lives left ${mid(won.map((r) => r.g.lives))}`,
    `| seconds ${Math.round(mid(won.map((r) => r.g.time)))}`,
    `| bat hits ${mid(won.map((r) => r.g.batHits))}`,
    `| best streak ${mid(runs.map((r) => r.g.best))} (top ${Math.max(...runs.map((r) => r.g.best))})`,
    `| broken in streaks of 10 or more ${Math.round(mid(runs.map((r) => r.wild)) * 100)}%`,
    `| score ${mid(won.map((r) => r.g.score))}`,
  );
}
}
