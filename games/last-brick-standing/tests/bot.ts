import { HALF, hook } from '../src/fall';
import { BALL, BAT, BAT_Y, STEP, type Game } from '../src/game';

/** A small repeatable random number maker. */
export function dice(seed: number) {
  let n = (seed * 2654435761) >>> 0 || 1;
  return () => {
    n ^= n << 13;
    n ^= n >>> 17;
    n ^= n << 5;
    return (n >>> 0) / 4294967296;
  };
}

/**
 * Plays like a person: sees the ball a quarter of a second late, aims with some error, and moves at a
 * limited speed. `aim` picks what it goes for: the piece that carries most, or whatever it can hit.
 */
export function play(game: Game, seed: number, aim: 'weak' | 'any', limit = 420) {
  const roll = dice(seed);
  let offset = 0,
    slip = 0,
    chosen = false;
  /** What the ball meets first if it leaves the bat here, at this point along it. */
  const looks = (x: number, off: number) => {
    const angle = off * ((62 * Math.PI) / 180);
    let vx = Math.sin(angle) * 0.1,
      y = BAT_Y + BAT.thick + BALL;
    const vy = Math.cos(angle) * 0.1;
    for (let i = 0; i < 400; i++) {
      x += vx;
      y += vy;
      if (Math.abs(x) > HALF - BALL) vx = -Math.sign(x) * Math.abs(vx);
      if (y > 15.4) return -1;
      for (const c of game.chains) if (c.state === 'up' && Math.abs(x - c.x) < 0.3 && y > hook(c)[1]) return c.carries + 1;
      for (const b of game.blocks)
        if (b.state === 'up' && Math.abs(x - b.x) < b.w / 2 + BALL && Math.abs(y - b.y) < b.h / 2 + BALL)
          return b.kind === 'ledge' ? 0 : (b.carries + 1) / b.hp;
    }
    return -1;
  };
  const pickAim = (x: number) => {
    const all = Array.from({ length: 23 }, (_, i) => (i - 11) / 12).map((off) => ({ off, worth: looks(x, off) }));
    const hits = all.filter((a) => a.worth > 0);
    if (!hits.length) return roll() * 1.6 - 0.8;
    const best = Math.max(...hits.map((h) => h.worth));
    const from = aim === 'weak' ? hits.filter((h) => h.worth > best * 0.8) : hits;
    return from[Math.floor(roll() * from.length)].off;
  };
  let want = 0;
  while (game.time < limit && game.phase !== 'won' && game.phase !== 'over') {
    if (game.phase === 'ready' && game.time > 0.3) {
      game.launch();
      chosen = false;
    }
    const o = game.ball;
    if (o.vy < 0 && o.y < 8) {
      // Follow the path down, bouncing off the side walls
      const t = Math.max(0, (o.y - BAT_Y - BAT.thick - BALL) / -o.vy),
        w = 2 * (HALF - BALL);
      let x = (((o.x + o.vx * t + w / 2) % (2 * w)) + 2 * w) % (2 * w);
      if (x > w) x = 2 * w - x;
      if (!chosen) {
        offset = pickAim(x - w / 2);
        slip = (roll() + roll() + roll() - 1.5) * 0.2;
        chosen = true;
      }
      want = x - w / 2 - offset * BAT.half + slip;
    } else if (o.vy > 0) chosen = false;
    game.want += Math.max(-14 * STEP, Math.min(14 * STEP, want - game.want));
    game.step();
    game.happened.length = 0;
  }
  return game;
}
