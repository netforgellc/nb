// Makes many maps and counts what goes wrong. `npm run maps -- 100 1` tries seeds 1 to 100.
// A third argument is a folder for pictures of the first few, as raw files for tools/sheet.py.
import { mkdirSync, writeFileSync } from 'node:fs';
import { check } from '../src/check';
import * as canyon from '../src/canyon';
import * as coast from '../src/coast';
import * as delta from '../src/delta';
import * as oil from '../src/oil';

// ZONE=canyon, ZONE=delta and ZONE=oil make those instead of coasts
const { attempt, make } = process.env.ZONE === 'oil' ? { attempt: oil.attempt, make: oil.makeOil } : process.env.ZONE === 'delta' ? { attempt: delta.attempt, make: delta.makeDelta } : process.env.ZONE === 'canyon' ? { attempt: canyon.attempt, make: canyon.makeCanyon } : { attempt: coast.attempt, make: coast.makeCoast };
const [n, first, out] = [+(process.argv[2] ?? 20), +(process.argv[3] ?? 1), process.argv[4]];
const why = new Map<string, number>();
let [clean, failed, tries, most, time, slow] = [0, 0, 0, 0, 0, 0];
for (let seed = first; seed < first + n; seed++) {
  if (process.env.ONCE) {
    let bad: string[];
    try { bad = check(attempt(seed, 0).zone); } catch (e) { bad = [String(e)]; }
    if (!bad.length) clean++;
    for (const b of new Set(bad.map((q) => q.replace(/[-\d.]+/g, '#')))) why.set(b, (why.get(b) ?? 0) + 1);
    continue;
  }
  const t = performance.now();
  const z = make(seed);
  const ms = performance.now() - t;
  time += ms;
  slow = Math.max(slow, ms);
  tries += z.tries + 1;
  most = Math.max(most, z.tries + 1);
  if (!z.tries) clean++;
  if (z.faults.length) {
    failed++;
    console.log('FAILED', seed, z.faults.join('; '));
  }
  if (out && seed < first + 12) {
    mkdirSync(out, { recursive: true });
    writeFileSync(`${out}/${seed}.h`, new Uint8Array(z.h.buffer));
    writeFileSync(`${out}/${seed}.p`, z.paint);
    writeFileSync(`${out}/${seed}.m`, z.more);
    writeFileSync(`${out}/${seed}.json`, JSON.stringify({ side: z.side, half: z.half, sites: z.sites, bridges: z.bridges, blocks: z.blocks, objectives: z.objectives, tries: z.tries, props: Object.fromEntries(Object.entries(z.props).map(([k, v]) => [k, v.length / 5])), roads: z.roads.map((r) => [r.kind, r.points.map((p) => [Math.round(p.x), Math.round(p.z)])]) }));
  }
}
console.log(`${n} seeds: ${clean} good at once, ${failed} never good, ${(tries / n).toFixed(2)} tries on average, ${most} at most, ${Math.round(time / n)} ms each, ${Math.round(slow)} ms slowest`);
for (const [k, v] of [...why].sort((a, b) => b[1] - a[1])) console.log(String(v).padStart(5), k);
