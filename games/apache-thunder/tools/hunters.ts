// The hunter arc: how often the scripted player beats one, with the gear of three stages. `npm run hunters`.
import { gear, none, STANDARD, fresh, type Gear, type Levels } from '../src/campaign';
import { makeCoast } from '../src/coast';
import { IDLE, Sim, STEP, type Command } from '../src/sim';
import { CLUMSY, decide, SHARP, type Mem } from '../tests/player';
import { flat, rng } from '../src/util';

const up = (o: Partial<Levels>): Levels => ({ ...none(), ...o });
const stages: [string, Gear][] = [
  ['start: gun and rockets', gear(['rockets', 'rockets', 'rockets', 'cabin'], none())],
  ['with air-to-air', gear(['rockets', 'rockets', 'air', 'cabin'], none())],
  ['air-to-air, upgraded', gear(['rockets', 'missiles', 'air', 'air'], up({ armor: 2, gun: 2, missiles: 1, engines: 2, flares: 1 }))],
  ['gun only, upgraded', gear(STANDARD, up({ armor: 2, gun: 2, engines: 2 }))],
];
const zones = [2, 5, 9].map((s) => makeCoast(s));
for (const [name, g] of stages)
  for (const [who, skill] of [['sharp', SHARP], ['clumsy', CLUMSY]] as const) {
    let [won, lost, hp, time] = [0, 0, 0, 0];
    const n = 24;
    for (let i = 0; i < n; i++) {
      const s = new Sim(zones[i % 3], g, fresh('t'));
      // Only the two of them, over open land away from everything
      for (const f of s.foes) f.alive = false;
      s.jobs!.jobs.length = 0;
      const a = i * 2.4;
      s.jump({ x: s.home.x * 0.8 + Math.sin(a) * 70, z: s.home.z * 0.8 + Math.cos(a) * 70 });
      const { me } = s;
      const f = s.foe('hind', me.x + Math.sin(a) * 200, me.z + Math.cos(a) * 200, a + Math.PI, { y: s.land.top(me.x, me.z) + 15, vx: 0, vz: 0, mode: 'search', last: { x: me.x, z: me.z }, forget: 40 });
      const r = rng(i + 1);
      const late: Command[] = [];
      let want: Command = IDLE;
      const mem: Mem = { side: i, home: false };
      const t0 = s.t;
      while (f.alive && me.state === 'flying' && s.t - t0 < 90) {
        if (Math.round((s.t - t0) / STEP) % 6 === 0) {
          want = decide(s, r, mem, skill);
          const d = flat(f, me) || 1;
          const [ux, uz] = [(f.x - me.x) / d, (f.z - me.z) / d];
          const side = Math.sin(s.t * 0.7 + i) > 0 ? 1 : -1;
          const k = d > 80 ? 0.9 : d < 45 ? -0.7 : 0;
          [want.x, want.z] = [ux * k - uz * side, uz * k + ux * side];
          f.forget = Math.max(f.forget, 5);
        }
        late.push(want);
        s.step(late.length > skill.late / STEP ? late.shift()! : IDLE);
        s.events.length = 0;
      }
      if (!f.alive) (won++, (hp += me.hp), (time += s.t - t0));
      else if (me.state !== 'flying') lost++;
    }
    console.log(`${name.padEnd(24)} ${who.padEnd(7)} won ${won}/${n}, shot down ${lost}, left with ${Math.round(hp / Math.max(1, won))}% health after ${Math.round(time / Math.max(1, won))} s`);
  }
