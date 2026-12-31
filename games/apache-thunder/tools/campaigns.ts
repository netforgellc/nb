// Whole campaigns by the scripted player. `npm run campaigns -- 6 1 clumsy` plays maps 1 to 6 badly.
// ZONE=canyon plays canyons, ZONE=delta plays deltas, HIGH=1 never hides from the launcher off the map, and OWN=1 starts with what somebody who has beaten one zone would own.
import { none } from '../src/campaign';
import { makeCanyon } from '../src/canyon';
import { makeCoast } from '../src/coast';
import { makeDelta } from '../src/delta';
import { makeOil } from '../src/oil';
import { campaign, CLUMSY, SHARP } from '../tests/player';

const [n, first] = [+(process.argv[2] ?? 6), +(process.argv[3] ?? 1)];
const skill = { ...(process.argv[4] === 'clumsy' ? CLUMSY : SHARP), duck: !process.env.HIGH };
const make = process.env.ZONE === 'canyon' ? makeCanyon : process.env.ZONE === 'delta' ? makeDelta : process.env.ZONE === 'oil' ? makeOil : makeCoast;
const own = process.env.OWN ? { ups: { ...none(), armor: 4, gun: 4, flares: 1, missiles: 2 } } : {};
for (let seed = first; seed < first + n; seed++) {
  const l = campaign(make(seed), seed, skill, 120, own);
  const by: Record<string, number> = {};
  for (const c of l.crashes) by[c] = (by[c] ?? 0) + 1;
  console.log(`${seed}: ${l.stuck ? 'STUCK ' + l.stuck : l.over} in ${Math.round(l.minutes)} min, ${l.sorties} landings, ${l.restarts} restarts, earned ${l.earned}, bought ${l.bought.join(' ')}`);
  console.log(`   crashes ${JSON.stringify(by)} harm ${JSON.stringify(l.harm)}`);
  console.log(`   ${Object.entries(l.jobs).map(([k, v]) => `${k} ${v} ${(l.spent[k] ?? 0).toFixed(1)}m`).join(', ')}`);
}
