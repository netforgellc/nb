// How often do scripted players earn each silly feat? npm run feats
import { Game, STEP } from '../src/game';
import { build, NAMES, TRIAL } from '../src/level';
import { FEATS, read, total, Watch, type Feat } from '../src/unlocks';
import { play } from '../tests/bot';

const TRIES = +(process.env.TRIES ?? 6);
for (const aim of ['in', 'any'] as const) {
  const n = {} as Record<Feat, number>;
  let stars = 0,
    games = 0;
  for (let l = 0; l < TRIAL; l++)
    for (let s = 1; s <= TRIES; s++) {
      const e = read(null),
        g = new Game(build(l)),
        watch = new Watch(e, l),
        step = g.step.bind(g);
      let seen = 0;
      g.step = (dt = STEP) => {
        if (g.happened.length < seen) seen = 0;
        step(dt);
        watch.see(g, g.happened.slice(seen), dt);
        seen = g.happened.length;
      };
      play(g, s, aim, 420);
      games++;
      stars += total(e);
      for (const f of e.feats) n[f] = (n[f] ?? 0) + 1;
    }
  console.log(aim, `${games} games, ${(stars / games).toFixed(2)} stars a game`, Object.fromEntries((Object.keys(FEATS) as Feat[]).map((f) => [f, `${Math.round(((n[f] ?? 0) / games) * 100)}%`])));
}
