// A simple computer player: follows the clear lane, and can do tricks off ramps.
import { ZONE } from '../src/mountain';
import { NONE, Sim, type Input } from '../src/sim';

export function drive(sim: Sim, o: { tuck: boolean; tricks: boolean }): Input {
  const i: Input = { ...NONE };
  if (sim.state === 'down') {
    i.jump = Math.floor(sim.time * 7) % 2 === 0; // press quickly to get up
    return i;
  }
  if (sim.state === 'air') {
    const left = (sim.vz + Math.sqrt(sim.vz ** 2 + 2 * 13 * sim.z)) / 13;
    // Flip only if there is time to come all the way round.
    if (o.tricks && Math.abs(sim.flip) < 6.1 && (sim.flip < -0.1 || left > 1.05)) i.brake = true;
    return i;
  }
  if (sim.twirl) {
    // Fights the spin, after a moment of surprise.
    if (sim.twirl.time > 0.35) i[sim.twirl.turn > 0 ? 'left' : 'right'] = true;
    return i;
  }
  const look = 5 + sim.speed * 0.35;
  let to = sim.mountain.route(sim.y + look);
  // Give people ahead a wide berth.
  for (const p of sim.crowd.people) {
    const gap = p.y - sim.y;
    if (gap > 0 && gap < 5 + sim.speed * 0.6 && Math.abs(p.x - sim.x) < 2.2) to = p.x + (sim.x < p.x ? -2.3 : 2.3);
  }
  const aim = Math.atan2(to - sim.x, look);
  if (aim - sim.heading > 0.05) i.right = true;
  if (aim - sim.heading < -0.05) i.left = true;
  i.tuck = o.tuck;
  return i;
}

export function play(seed: number, o: { tuck: boolean; tricks: boolean; hunts?: number; start?: number; seconds: number }) {
  const sim = new Sim(seed, (o.start ?? 0) * ZONE + (o.start ? 5 : 0));
  const count: Record<string, number> = {};
  let closest = Infinity;
  while (sim.time < o.seconds && sim.state !== 'caught' && sim.escapes < (o.hunts ?? 1)) {
    sim.step(drive(sim, o));
    if (sim.yeti.state === 'hunt') closest = Math.min(closest, sim.gap);
    for (const e of sim.events.splice(0)) count[e.type] = (count[e.type] ?? 0) + 1;
  }
  return { sim, count, closest };
}
