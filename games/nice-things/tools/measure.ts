// How long a go lasts, what each move is worth, and how heavy the worst moment is. Run: npm run measure
import { CLUMSY, play, SHARP, type Style } from '../tests/bot';
import { IDLE, LOW, Sim, STEP } from '../src/sim';
import { GROCERY, ROOMS } from '../src/room';
import { Market } from '../src/grocery';
import { earned } from '../src/stars';

const mid = (l: number[]) => l.sort((a, b) => a - b)[l.length >> 1]!;
const players: [string, Style][] = [['sharp', SHARP], ['clumsy', CLUMSY], ['no kick', { ...SHARP, kick: false }], ['no toss', { ...SHARP, toss: false }], ['only charge', { ...SHARP, kick: false, toss: false }], ['no charge', { ...SHARP, charge: false }]];
const only = process.argv[2], start = (seed: number, room: Sim['room']) => (room.carts ? new Market(seed) : new Sim(seed, room));
for (const room of [...Object.values(ROOMS), GROCERY].filter((r) => !only || r.id === only)) {
  console.log(`${start(1, room).pieces.length} pieces in the ${room.name.toLowerCase()}`);
  console.log('player        ready  end   combo  bill     broken  unfinished   (medians of 40 goes)');
  for (const [name, style] of players) {
    const rows = Array.from({ length: 40 }, (_, i) => { const s = start(i + 1, room), t = play(s, style); return { ...t, combo: s.best, bill: s.bill, broken: s.broken, over: s.over, stars: earned(s) }; });
    console.log(name.padEnd(12), String(mid(rows.map((r) => r.readyAt || 999)).toFixed(0)).padStart(5), mid(rows.map((r) => r.end)).toFixed(0).padStart(5), String(mid(rows.map((r) => r.combo))).padStart(6), ('$' + mid(rows.map((r) => r.bill))).padStart(9), String(mid(rows.map((r) => r.broken))).padStart(6), String(rows.filter((r) => !r.over).length).padStart(6), '   stars: combo', rows.filter((r) => r.stars[0]).length, 'challenge', rows.filter((r) => r.stars[1]).length, 'secret', rows.filter((r) => r.stars[2]).length, 'none', rows.filter((r) => !r.stars.some(Boolean)).length, '  combos', rows.map((r) => r.combo).sort((a, b) => a - b).filter((_, i) => i % 8 === 4).join(' '), ' bills', rows.map((r) => Math.round(r.bill / 1000)).sort((a, b) => a - b).filter((_, i) => i % 8 === 4).join(' '));
  }
}
// A person juggling: sees the ring after a moment, walks there, and presses a little early or late.
for (const [name, slow, off] of [['quick', 0.18, 0.05], ['average', 0.3, 0.1], ['slow', 0.42, 0.16]] as const) {
  const runs: number[] = [];
  for (let k = 1; k <= 60; k++) {
    const s = new Sim(k), p = s.pieces.find((q) => q.kind === 'stool' && q.x < -1 && q.z < -3)!;
    let r = k * 7907;
    const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647), bell = () => rnd() + rnd() + rnd() - 1.5;
    Object.assign(s.bull, { x: p.x, z: p.z + 1, a: -Math.PI / 2 });
    s.step({ ...IDLE, toss: true });
    let seen = 0, at = 0, quiet = 0;
    for (let n = 0; n < 6000 && quiet < 3; n++) {
      if (!p.back) { seen = 0; quiet += STEP; s.step(IDLE); continue; }
      quiet = 0;
      if (!seen) at = 0.18 + bell() * off * 2;
      seen += STEP;
      const d = Math.hypot(p.land.x - s.bull.x, p.land.z - s.bull.z), go = seen > slow && d > 0.35, press = p.vy < 0 && p.y < LOW && (at -= STEP) <= 0 && at > -STEP * 1.5;
      s.step({ ...IDLE, x: go ? (p.land.x - s.bull.x) / d : 0, z: go ? (p.land.z - s.bull.z) / d : 0, toss: press });
    }
    runs.push(s.juggle);
  }
  runs.sort((a, b) => a - b);
  console.log(`juggling, ${name.padEnd(8)}: middle ${runs[30]}, one in ten reaches ${runs[54]}, best ${runs.at(-1)}`);
}
for (let k = 0; k < 3; k++) {
  const s = new Sim(3), times: number[] = [];
  s.collapse();
  let most = 0;
  for (let i = 0; i < 240 && !s.over; i++) { const t = performance.now(); s.step(IDLE); times.push(performance.now() - t); s.events.length = 0; most = Math.max(most, s.pieces.filter((p) => p.state === 'loose').length); }
  times.sort((a, b) => a - b);
  console.log(`everything at once: ${most} pieces in the air, rules take ${times[120]!.toFixed(2)} ms a step, at worst ${times.at(-1)!.toFixed(2)}`);
}
