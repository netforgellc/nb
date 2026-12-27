// Lets traffic run and reports what goes wrong: `npm run roads -- 8 1` watches seeds 1 to 8 for ten minutes each.
import { makeCoast } from '../src/coast';
import { flat } from '../src/util';
import { IDLE, Sim } from '../src/sim';

const [n, first] = [+(process.argv[2] ?? 6), +(process.argv[3] ?? 1)];
for (let seed = first; seed < first + n; seed++) {
  const s = new Sim(makeCoast(seed));
  s.peace = true;
  const net = s.net!;
  const trips = new Map(net.traffic.map((f) => [f, { far: 0, x: f.x, z: f.z, still: 0, worst: 0, stops: 0, at: f.trip!.at }]));
  let [wet, off, jump] = [0, 0, 0];
  const t0 = performance.now();
  for (let i = 0; i < 60 * 600; i++) {
    s.step(IDLE);
    s.events.length = 0;
    for (const [f, t] of trips) {
      const d = Math.hypot(f.x - t.x, f.z - t.z);
      t.far += d;
      if (d > 0.6) jump++;
      t.still = d < 0.004 ? t.still + 1 / 60 : 0;
      t.worst = Math.max(t.worst, t.still);
      [t.x, t.z] = [f.x, f.z];
      if (f.trip && f.trip.at !== t.at) [t.at, t.stops] = [f.trip.at, t.stops + 1];
      if (i % 30 === 0 && s.land.floor(f.x, f.z) < 1) wet++;
      if (i % 30 === 0 && f.line && flat(f, f.line.place(f.s)) > 4) off++;
    }
  }
  const l = [...trips];
  console.log(`seed ${seed}: ${l.length} vehicles, ${l.reduce((a, [, t]) => a + t.stops, 0)} arrivals, mean ${Math.round(l.reduce((a, [, t]) => a + t.far, 0) / l.length)} m, wet ${wet}, off road ${off}, jumps ${jump}, ${((performance.now() - t0) / 36000).toFixed(3)} ms a step`);
  for (const [f, t] of l) if (t.worst > 45 || f.trip?.stuck) console.log(`  ${f.kind} ${f.trip?.job} stood ${Math.round(t.worst)} s, now at ${Math.round(f.x)},${Math.round(f.z)}, stuck ${f.trip?.stuck}, patience ${f.trip?.patience.toFixed(0)}, left ${Math.round(f.line!.length - f.s)}`);
}
