// How long a go lasts, what each move is worth, and how heavy the worst moment is. Run: npm run measure
import { CLUMSY, play, SHARP, type Style } from '../tests/bot';
import { IDLE, Sim } from '../src/sim';
import { earned } from '../src/stars';

const mid = (l: number[]) => l.sort((a, b) => a - b)[l.length >> 1]!;
const players: [string, Style][] = [['sharp', SHARP], ['clumsy', CLUMSY], ['no kick', { ...SHARP, kick: false }], ['no toss', { ...SHARP, toss: false }], ['only charge', { ...SHARP, kick: false, toss: false }], ['no charge', { ...SHARP, charge: false }]];
console.log(`${new Sim().pieces.length} pieces`);
console.log('player        ready  end   combo  bill     broken  unfinished   (medians of 40 goes)');
for (const [name, style] of players) {
  const rows = Array.from({ length: 40 }, (_, i) => { const s = new Sim(i + 1), t = play(s, style); return { ...t, combo: s.best, bill: s.bill, broken: s.broken, over: s.over, stars: earned(s) }; });
  console.log(name.padEnd(12), String(mid(rows.map((r) => r.readyAt || 999)).toFixed(0)).padStart(5), mid(rows.map((r) => r.end)).toFixed(0).padStart(5), String(mid(rows.map((r) => r.combo))).padStart(6), ('$' + mid(rows.map((r) => r.bill))).padStart(9), String(mid(rows.map((r) => r.broken))).padStart(6), String(rows.filter((r) => !r.over).length).padStart(6), '   stars: combo', rows.filter((r) => r.stars[0]).length, 'bill', rows.filter((r) => r.stars[1]).length, 'both', rows.filter((r) => r.stars[0] && r.stars[1]).length, 'none', rows.filter((r) => !r.stars[0] && !r.stars[1]).length, '  combos', rows.map((r) => r.combo).sort((a, b) => a - b).filter((_, i) => i % 8 === 4).join(' '), ' bills', rows.map((r) => Math.round(r.bill / 1000)).sort((a, b) => a - b).filter((_, i) => i % 8 === 4).join(' '));
}
for (let k = 0; k < 3; k++) {
  const s = new Sim(3), times: number[] = [];
  s.collapse();
  let most = 0;
  for (let i = 0; i < 240 && !s.over; i++) { const t = performance.now(); s.step(IDLE); times.push(performance.now() - t); s.events.length = 0; most = Math.max(most, s.pieces.filter((p) => p.state === 'loose').length); }
  times.sort((a, b) => a - b);
  console.log(`everything at once: ${most} pieces in the air, rules take ${times[120]!.toFixed(2)} ms a step, at worst ${times.at(-1)!.toFixed(2)}`);
}
