// How the endless deliveries go: how many come, what they pay, and whether the yard ever gets too full or too dull. Run: npm run measure:yard
import { CLUMSY, play, SHARP, type Style } from '../tests/bot';
import { IDLE, STEP } from '../src/sim';
import { Yard } from '../src/yard';

const mid = (l: number[]) => l.sort((a, b) => a - b)[l.length >> 1]!, MIN = 5;
console.log(`medians of 16 visits of ${MIN} minutes\nplayer        deliveries  bill          combo  seconds each  longest dull  most pieces  most moving`);
const players: [string, Style][] = [['sharp', SHARP], ['clumsy', CLUMSY], ['no kick', { ...SHARP, kick: false }], ['no toss', { ...SHARP, toss: false }], ['only charge', { ...SHARP, kick: false, toss: false }], ['no charge', { ...SHARP, charge: false }]];
for (const [name, style] of players) {
  const rows = Array.from({ length: 16 }, (_, i) => {
    const s = new Yard(i + 1), at: number[] = [], shows: Record<string, number> = {};
    let dull = 0, worst = 0, last = 0, most = 0, moving = 0, n = 0, slow = 0;
    const step = s.step.bind(s);
    s.step = (input, dt) => {
      const t = performance.now(); step(input, dt); slow = Math.max(slow, performance.now() - t);
      dull = s.broken === last ? dull + STEP : 0; last = s.broken; worst = Math.max(worst, dull);
      for (const e of s.events) { if (e.type === 'delivery') at.push(s.time); if (e.type === 'crash') shows[e.power] = (shows[e.power] ?? 0) + 1; }
      if (n++ % 20 === 0) { most = Math.max(most, s.whole()); moving = Math.max(moving, s.pieces.filter((p) => p.state === 'loose').length); }
    };
    // Until the first delivery is in.
    for (let k = 0; k < 90; k++) s.step(IDLE);
    play(s, style, MIN * 60);
    return { n: s.deliveries, bill: s.bill, best: s.best, gap: s.time / s.deliveries, worst, most, moving, slow, shows, plates: s.counts.giantplate?.n ?? 0, left: s.shows.length };
  });
  const sum = (k: string) => rows.reduce((n, r) => n + (r.shows[k] ?? 0), 0);
  console.log(name.padEnd(13), String(mid(rows.map((r) => r.n))).padStart(6), ('$' + Math.round(mid(rows.map((r) => r.bill))).toLocaleString('en-US')).padStart(17), String(mid(rows.map((r) => r.best))).padStart(6), mid(rows.map((r) => r.gap)).toFixed(1).padStart(10), mid(rows.map((r) => r.worst)).toFixed(1).padStart(12), String(Math.max(...rows.map((r) => r.most))).padStart(12), String(Math.max(...rows.map((r) => r.moving))).padStart(12), `  step at worst ${Math.max(...rows.map((r) => r.slow)).toFixed(1)} ms   pianos ${sum('1')} chandeliers ${sum('2')} elephants ${sum('3')} plates ${rows.reduce((n, r) => n + r.plates, 0)}, fewest deliveries ${Math.min(...rows.map((r) => r.n))}`);
}
