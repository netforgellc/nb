// How far do scripted players get in the endless tower? npm run climb
import { Game } from '../src/game';
import { design, floorOf } from '../src/tower';
import { play } from '../tests/bot';

const mid = (a: number[]) => [...a].sort((p, q) => p - q)[a.length >> 1];
const TRIES = +(process.env.TRIES ?? 30);
for (const aim of ['in', 'any'] as const) {
  const lost = new Map<string, number>(),
    took: number[] = [],
    best: number[] = [];
  const runs = Array.from({ length: TRIES }, (_, seed) => {
    let since = 0;
    const g = new Game(floorOf(seed + 1, 1), (n) => floorOf(seed + 1, n));
    play(g, seed + 1, aim, 1800, (h) => {
      if (h.t === 'climb') {
        took.push(g.time - since);
        since = g.time;
      }
      if (h.t === 'lost') {
        const w = design(seed + 1, g.floor!),
          k = `${w.way}${w.plug ? ' plugged' : ''}`;
        lost.set(k, (lost.get(k) ?? 0) + 1);
      }
    });
    best.push(g.best);
    return g;
  });
  console.log(
    aim.padEnd(4), `walls ${mid(runs.map((g) => g.floor! - 1))} (${Math.min(...runs.map((g) => g.floor! - 1))} to ${Math.max(...runs.map((g) => g.floor! - 1))})`,
    `| minutes ${(mid(runs.map((g) => g.time)) / 60).toFixed(1)}`, `| seconds a wall ${Math.round(mid(took))}`, `| best streak ${mid(best)}`, '| balls lost at', Object.fromEntries(lost),
  );
}
