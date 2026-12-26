// A simple computer player: follows the clear lane, and can do tricks off ramps.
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
  const look = 5 + sim.speed * 0.35;
  const aim = Math.atan2(sim.mountain.route(sim.y + look) - sim.x, look);
  if (aim - sim.heading > 0.05) i.right = true;
  if (aim - sim.heading < -0.05) i.left = true;
  i.tuck = o.tuck;
  return i;
}

export function play(seed: number, o: { tuck: boolean; tricks: boolean; hunts?: number; escapes?: number; seconds: number }) {
  const sim = new Sim(seed);
  sim.escapes = o.escapes ?? 0;
  const count: Record<string, number> = {};
  let closest = Infinity;
  while (sim.time < o.seconds && sim.state !== 'caught' && sim.escapes < (o.hunts ?? 1)) {
    sim.step(drive(sim, o));
    if (sim.yeti.state === 'hunt') closest = Math.min(closest, sim.gap);
    for (const e of sim.events.splice(0)) count[e.type] = (count[e.type] ?? 0) + 1;
  }
  return { sim, count, closest };
}
