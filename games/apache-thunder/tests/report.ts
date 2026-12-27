// npx tsx-style report: many flights by the scripted pilot. Run with `npm run flights`.
import { fly } from './pilot';

const orders = [['radar', 'crew', 'command'], ['crew', 'radar', 'command'], ['command', 'crew', 'radar']] as const;
for (const order of orders) {
  const n = 12;
  const got = { won: 0, lost: 0, stuck: 0, crew: 0, time: 0, deaths: 0, harm: {} as Record<string, number>, by: {} as Record<string, number> };
  for (let i = 0; i < n; i++) {
    const { sim } = fly(i + 1, [...order]);
    got[sim.over || 'stuck']++;
    got.crew += +(sim.goals.crew === 'done');
    got.time += sim.t / n;
    got.deaths += sim.score.deaths.length;
    for (const d of sim.score.deaths) got.by[d] = (got.by[d] ?? 0) + 1;
    for (const [k, v] of Object.entries(sim.score.harm)) got.harm[k] = Math.round((got.harm[k] ?? 0) + v / n);
    if (!sim.over) console.log('STUCK', order.join('>'), i + 1, JSON.stringify(sim.goals), Math.round(sim.me.x), Math.round(sim.me.z), sim.me.state, sim.crew.map((a) => a.state).join());
  }
  console.log(order.join(' > '), JSON.stringify({ ...got, time: Math.round(got.time) }));
}
