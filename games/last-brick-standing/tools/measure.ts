// How much does aiming at weak points pay off? npm run measure
import { Game } from '../src/game';
import { unsupported } from '../src/structure';
import { castle } from '../src/level';
import { play } from '../tests/bot';

const mid = (a: number[]) => [...a].sort((p, q) => p - q)[a.length >> 1];
for (const aim of ['weak', 'any'] as const) {
  const all = Array.from({ length: 40 }, (_, i) => play(new Game(), i + 1, aim));
  const won = all.filter((g) => g.phase === 'won');
  console.log(
    aim.padEnd(5),
    `won ${won.length}/40`,
    `bat hits ${mid(won.map((g) => g.batHits))}`,
    `seconds ${Math.round(mid(won.map((g) => g.time)))}`,
    `score ${mid(won.map((g) => g.score))}`,
    `biggest collapse ${mid(won.map((g) => g.biggest))}`,
  );
}
const { blocks, chains } = castle();
console.log('blocks', blocks.length - 1);
for (const it of [...blocks, ...chains]) {
  const n = unsupported(blocks, chains, it).length;
  if (n > 0) console.log('kind' in it ? `${it.kind} ${it.x.toFixed(1)},${it.y.toFixed(1)}` : `chain ${it.x.toFixed(1)}`, 'carries', n);
}
const t = performance.now();
for (let i = 0; i < 200; i++) unsupported(blocks, chains);
console.log('one support check', ((performance.now() - t) / 200).toFixed(2), 'ms');
