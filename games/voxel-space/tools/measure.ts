// Lets scripted miners dig, to see whether reading the rock and careful blasting are worth it.
//   npm run measure            40 maps
//   npm run measure -- 200     more maps
import { Ground, NX, NZ, SHATTER, SIDES, AIR, REACH, at, dice, xOf, yOf, zOf, type Point } from '../src/ground';

const maps = Number(process.argv[2] ?? 40), CHARGES = 60;
type Way = 'random' | 'carpet' | 'reader' | 'careful';

/** Blocks a player could see: the open face of the ground near a place. */
function seen(g: Ground, x: number, z: number, r: number): number[] {
  const out: number[] = [];
  for (let k = Math.max(4, z - r); k <= Math.min(NZ - 5, z + r); k++) for (let i = Math.max(4, x - r); i <= Math.min(NX - 5, x + r); i++)
    for (let y = 63; y > 1; y--) {
      const c = at(i, y, k);
      if (g.kind[c] === AIR) continue;
      if (SIDES.some(([a, b, d]) => !g.solid(i + a, y + b, k + d))) out.push(c);
      else break;
    }
  return out;
}
const spot = (g: Ground, c: number): Point => {
  const s = SIDES.find(([a, b, d]) => !g.solid(xOf(c) + a, yOf(c) + b, zOf(c) + d)) ?? [0, 1, 0];
  return { x: xOf(c) + 0.5 + s[0] * 0.7, y: yOf(c) + 0.5 + s[1] * 0.7, z: zOf(c) + 0.5 + s[2] * 0.7 };
};

function mine(seed: number, way: Way) {
  const g = new Ground(seed), rnd = dice(seed * 31 + 7);
  let used = 0, whole = 0, bits = 0, first = 0, big = 0, pieces = 0;
  const go = (all: Point[]) => {
    const b = g.blast(all);
    used += all.length; whole += b.freed.length; bits += b.shattered.length;
    pieces += b.pieces.length; big = Math.max(big, ...b.pieces.map((p) => p.length));
    if (!first && whole + bits) first = used;
  };
  const anywhere = () => ({ x: 20 + Math.floor(rnd() * (NX - 40)), z: 20 + Math.floor(rnd() * (NZ - 40)) });
  while (used < CHARGES) {
    let { x, z } = anywhere();
    if (way === 'random') { go([{ x, y: g.floor(x, 63, z) + 0.2, z }]); continue; }
    // Fly to the strongest color in sight
    const strong = (l: number[]) => l.reduce((a, c) => (g.stain[c]! > (a < 0 ? 0 : g.stain[a]!) ? c : a), -1);
    const start = strong(seen(g, x, z, 26));
    if (start < 0 || g.stain[start]! < 60) continue;
    x = xOf(start); z = zOf(start);
    for (let n = 0; n < 9 && used < CHARGES; n++) {
      const near = seen(g, x, z, 9), best = strong(near);
      if (best < 0 || g.stain[best]! < 90) break;
      if (way === 'carpet') { // Four at once, right on the color
        const p = spot(g, best);
        go([p, { ...p, x: p.x + 2 }, { ...p, z: p.z + 2 }, { ...p, x: p.x - 2 }]);
        continue;
      }
      let p = spot(g, best);
      if (way === 'careful') {
        // Ore showing: plant where it frees the most without shattering any that can be seen, judged with a wobble
        const open = g.nodules.filter((o) => o.in && Math.hypot(o.x - x, o.z - z) < 13 && g.bare(o) > 0);
        if (open.length) {
          let top = 0;
          for (const c of near) {
            const q = spot(g, c), off = 1 + (rnd() - 0.5) * 0.3;
            let v = 0;
            for (const o of open) { const d = Math.hypot(q.x - o.x, q.y - o.y, q.z - o.z) * off; v += d < REACH / Math.cbrt(SHATTER) ? -1.2 : d < 5.3 ? 1 : 0; }
            if (v > top) { top = v; p = q; }
          }
        }
      }
      go([p]);
    }
  }
  return { first, whole, bits, big, pieces, value: whole + bits / 3 };
}

const mid = (l: number[]) => l.sort((a, b) => a - b)[l.length >> 1]!;
console.log(`${maps} maps, ${CHARGES} charges each`);
for (const way of ['random', 'carpet', 'reader', 'careful'] as Way[]) {
  const all = Array.from({ length: maps }, (_, k) => mine(k + 1, way)), avg = (f: (r: (typeof all)[0]) => number) => all.reduce((a, r) => a + f(r), 0) / maps;
  const w = avg((r) => r.whole), b = avg((r) => r.bits);
  console.log(way.padEnd(8), 'charges to first ore', String(mid(all.map((r) => r.first || 99))).padStart(3), ' whole', w.toFixed(1).padStart(5), ' shattered', b.toFixed(1).padStart(5),
    ' share whole', (100 * w / (w + b)).toFixed(0) + '%', ' value', avg((r) => r.value).toFixed(1).padStart(5), ' falls', avg((r) => r.pieces).toFixed(1), ' largest', Math.max(...all.map((r) => r.big)));
}
// Speed of the rules alone
const g = new Ground(5), t: number[] = [];
for (let k = 0; k < 40; k++) {
  const x = 30 + (k * 37) % 130, z = 30 + (k * 53) % 130, y = g.floor(x, 63, z), a = performance.now();
  g.blast(Array.from({ length: k % 2 ? 1 : 10 }, (_, n) => ({ x: x + (n % 4) * 3, y: y - (n % 3) * 3, z: z + (n >> 2) * 3 })));
  t.push(performance.now() - a);
}
console.log('blast ms: one charge', mid(t.filter((_, k) => k % 2)).toFixed(1), ' ten charges', mid(t.filter((_, k) => !(k % 2))).toFixed(1), ' worst', Math.max(...t).toFixed(1));
let s = performance.now(); new Ground(9); s = performance.now() - s; console.log('map ms', s.toFixed(0));
