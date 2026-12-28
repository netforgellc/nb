// A scripted player with a slow hand: it sees the world 0.25 s late and aims a few meters off.
import { CRASH, FORT, HOME, proof, RADAR } from '../src/proof';
import { IDLE, Sim, SPECS, STEP, type Command, type Foe } from '../src/sim';
import { flat, rng, type Spot } from '../src/util';

const ROUTE: Record<'radar' | 'crew' | 'command', Spot[]> = {
  radar: [{ x: -190, z: 60 }, { x: -120, z: -90 }, { x: -70, z: -170 }],
  crew: [{ x: -190, z: 60 }, { x: -100, z: -120 }, { x: -30, z: -250 }, { x: 90, z: -270 }, { x: 175, z: -262 }],
  command: [{ x: -190, z: 60 }, { x: -120, z: -60 }, { x: 60, z: -70 }, { x: 112, z: -60 }],
};
export function fly(seed: number, order: ('radar' | 'crew' | 'command')[], limit = 900) {
  const sim = new Sim(proof());
  const r = rng(seed);
  let step = 0;
  let want: Command = IDLE;
  const late: Command[] = [];
  let leg = 0;
  let last = '';
  let dodge = 0;
  let calls = 0;
  while (!sim.over && sim.t < limit) {
    if (calls++ % 6 === 0) {
      const me = sim.me;
      const next = order.find((o) => sim.goals[o] === 'open');
      const low = me.hp < 38 || me.rockets < 4 || me.gun < 60;
      const full = sim.crew.some((a) => a.state === 'aboard') && !sim.crew.some((a) => a.state === 'wait' || a.state === 'run' || a.state === 'lift');
      const job = low || full || (me.state === 'parked' && (me.hp < 99 || me.rockets < 37)) ? 'home' : (next ?? 'home');
      if (job !== last) {
        leg = 0;
        last = job;
      }
      const go = (to: Spot, k = 1): Command => {
        const d = flat(to, me) || 1;
        return { ...IDLE, x: ((to.x - me.x) / d) * k, z: ((to.z - me.z) / d) * k };
      };
      const threats = sim.foes.filter((f) => f.alive && SPECS[f.kind].range && flat(f, me) < 105);
      const open = (f: Foe) => sim.land.clear(me, { x: f.x, y: f.y + SPECS[f.kind].tall * 0.7, z: f.z });
      const near = (l: Foe[]): Foe | undefined => l.sort((a, b) => flat(a, me) - flat(b, me))[0];
      let c: Command;
      if (job === 'home') {
        c = flat(HOME, me) < 7 ? { ...IDLE } : go(HOME, Math.min(1, flat(HOME, me) / 45));
      } else {
        const end = { radar: RADAR, crew: CRASH, command: { x: FORT.x + 22, z: FORT.z - 21 } }[job];
        const route = ROUTE[job];
        if (leg < route.length && flat(me, end) < flat(route[leg], end)) leg++;
        if (leg < route.length) {
          c = go(route[leg]);
          if (flat(route[leg], me) < 25) leg++;
        } else if (job === 'crew' && !threats.some((f) => flat(f, me) < 70)) {
          const a = sim.crew.find((q) => q.state !== 'aboard' && q.state !== 'home' && q.state !== 'lost') ?? CRASH;
          c = flat(a, me) < 7 ? { ...IDLE } : go(a, Math.min(1, flat(a, me) / 40));
        } else {
          const goal = near(threats) ?? sim.foes.find((f) => f.alive && f.kind === job) ?? end;
          const d = flat(goal, me);
          // Keeps its distance and circles
          c = go(goal, d > 75 || !(goal !== end && open(goal as Foe)) ? 0.9 : d < 45 ? -0.8 : 0);
          const side = Math.sin(sim.t * 0.5 + seed) > 0 ? 1 : -1;
          const [ux, uz] = [(goal.x - me.x) / (d || 1), (goal.z - me.z) / (d || 1)];
          c.x += -uz * 0.7 * side;
          c.z += ux * 0.7 * side;
        }
      }
      const shot = near(threats.filter(open)) ?? (job === 'home' ? undefined : near(sim.foes.filter((f) => f.alive && f.kind === job && flat(f, me) < 100 && open(f))));
      if (shot) {
        const off = 2.5;
        c.at = { x: shot.x + (r() - 0.5) * 2 * off, y: shot.y + 1, z: shot.z + (r() - 0.5) * 2 * off };
        c.gun = true;
        c.rocket = !['trooper', 'tower', 'tent'].includes(shot.kind) && flat(shot, me) < 90;
      }
      // Runs sideways from a missile
      if (sim.shots.some((s) => s.kind === 'sam')) dodge = 6;
      if (dodge-- > 0) {
        const m = sim.shots.find((s) => s.kind === 'sam');
        if (m) {
          const d = flat(m, me) || 1;
          [c.x, c.z] = [-(m.z - me.z) / d, (m.x - me.x) / d];
        }
      }
      want = c;
    }
    late.push(want);
    sim.step(late.length > 0.25 / STEP ? late.shift()! : IDLE);
    sim.events.length = 0;
    step++;
  }
  return { sim, steps: step };
}
