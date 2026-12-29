// How often is a fast ball caught when it drops out of the wall? See catch.ts.
// `react` is how long it takes to see where it is going, `hand` how fast the bat is moved.
import { HALF } from '../src/fall';
import { BALL, BAT, BAT_Y, Game, STEP } from '../src/game';
import { build, TRIAL } from '../src/level';
import { dice } from '../tests/bot';

export function caught(react: number, hand: number, heat: number, tries = 400) {
  const roll = dice(7);
  let n = 0;
  for (let i = 0; i < tries; i++) {
    const g = new Game(build(TRIAL));
    g.batHits = 15;
    g.launch();
    const x = (roll() - 0.5) * (2 * HALF - 1),
      lean = (roll() - 0.5) * 2;
    Object.assign(g.ball, { heat, x, y: 7.6, vx: Math.sin(lean), vy: -Math.cos(lean), curve: 0 });
    // The bat waits somewhere below, not far off
    g.bat.x = g.want = Math.max(BAT.half - HALF, Math.min(HALF - BAT.half, x + (roll() - 0.5) * 8));
    const start = g.batHits,
      slip = (roll() + roll() - 1) * 0.5;
    for (let t = 0; t < 4 && g.phase === 'play' && g.batHits === start; t += STEP) {
      if (t > react) {
        const o = g.ball,
          w = 2 * (HALF - BALL),
          down = Math.max(0, (o.y - BAT_Y - BAT.thick - BALL) / -o.vy);
        let to = (((o.x + o.vx * down + w / 2) % (2 * w)) + 2 * w) % (2 * w);
        if (to > w) to = 2 * w - to;
        const go = to - w / 2 + slip - g.want;
        g.want += Math.max(-hand * STEP, Math.min(hand * STEP, go));
      }
      g.step();
    }
    if (g.batHits > start) n++;
  }
  return Math.round((100 * n) / tries);
}
