// Looks at the warship's way out to sea on many maps: `npm run ships -- 60 1`.
import { makeCoast } from '../src/coast';
import { Sim } from '../src/sim';

const [n, first] = [+(process.argv[2] ?? 30), +(process.argv[3] ?? 1)];
const far: number[] = [];
for (let seed = first; seed < first + n; seed++) {
  const s = new Sim(makeCoast(seed));
  const ship = s.ship!;
  const { line } = ship;
  let [dry, bend, out] = [0, 0, 0];
  for (let d = 0; d < line.length; d += 4) {
    const p = line.place(d);
    for (const [a, b] of [[0, 0], [5, 38], [-5, 38], [5, -38], [-5, -38], [6, 0], [-6, 0]]) {
      const [x, z] = [p.x + Math.cos(p.yaw) * a + Math.sin(p.yaw) * b, p.z - Math.sin(p.yaw) * a + Math.cos(p.yaw) * b];
      if (s.land.height(x, z) > -0.4) dry++;
    }
    out = Math.max(out, Math.abs(p.x), Math.abs(p.z));
    const q = line.place(Math.min(line.length - 0.1, d + 8));
    bend = Math.max(bend, Math.abs(Math.atan2(Math.sin(q.yaw - p.yaw), Math.cos(q.yaw - p.yaw))));
  }
  // And beside the quay, before it leaves
  for (const b of [-38, 0, 38]) if (s.land.height(ship.x + Math.sin(ship.yaw) * b, ship.z + Math.cos(ship.yaw) * b) > -0.4) dry += 100;
  far.push(line.length);
  if (dry || line.length < 450 || out > 1165) console.log(`seed ${seed}: ${Math.round(line.length)} m, touches ground ${dry}, sharpest bend ${bend.toFixed(2)}, out to ${Math.round(out)}`);
}
far.sort((a, b) => a - b);
console.log(`${n} maps: course ${Math.round(far[0])} to ${Math.round(far[n - 1])} m, half over ${Math.round(far[n >> 1])}`);
