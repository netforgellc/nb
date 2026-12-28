// Scripted players. They find their way with a flood fill and steer round bugs.
import { HALF_H, HALF_W, makeBoard, pushOut, rngFrom, type Board, type Point } from '../src/board';
import { FRUIT, Sim, T, type Input, type Practice, type Bug } from '../src/sim';
import { V } from '../src/visitors';

export interface Skill { name: string; line: number; react: number; wobble: number; fear: number; throws: boolean }
export const IDLE: Skill = { name: 'idle', line: 0, react: 1, wobble: 0, fear: 0, throws: false };
export const CLUMSY: Skill = { name: 'clumsy', line: 7, react: 0.4, wobble: 0.6, fear: 2.6, throws: true };
export const SHARP: Skill = { name: 'sharp', line: 12, react: 0.12, wobble: 0.1, fear: 4.5, throws: true };

const [W, H] = [HALF_W * 2, HALF_H * 2];
const cell = (p: Point) => Math.min(H - 1, Math.max(0, Math.floor(p.y + HALF_H))) * W + Math.min(W - 1, Math.max(0, Math.floor(p.x + HALF_W)));

export function openCells(board: Board): boolean[] {
  return Array.from({ length: W * H }, (_, i) => !pushOut(board, { x: (i % W) + 0.5 - HALF_W, y: Math.floor(i / W) + 0.5 - HALF_H }, 0.72));
}

/** Steps to a goal from everywhere. -1 where it can't be reached. */
export function flood(open: boolean[], goal: Point): Int16Array {
  const far = new Int16Array(W * H).fill(-1);
  const queue = [cell(goal)];
  far[queue[0]] = 0;
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q];
    for (const j of [i % W ? i - 1 : -1, i % W < W - 1 ? i + 1 : -1, i - W, i + W])
      if (j >= 0 && j < W * H && far[j] < 0 && open[j]) {
        far[j] = far[i] + 1;
        queue.push(j);
      }
  }
  return far;
}

export function play(seed: number, skill: Skill, most = 1200, practice: Practice | null = null) {
  const sim = new Sim(seed, practice);
  const rng = rngFrom(seed + 999);
  const open = openCells(makeBoard(rngFrom(seed)));
  const input: Input = { x: 0, y: 0, throw: false };
  let wait = 0;
  const counts = { cuts: 0, hits: 0, lost: 0, thrown: 0, still: 0, eaten: 0, visitors: 0 };
  let last = { x: 0, y: 0 };
  let check = 0;
  while (!sim.over && sim.time < most) {
    if (sim.offer) sim.choose(Math.floor(rng() * 3));
    wait -= T.step;
    if (skill.line && wait <= 0) {
      wait = skill.react * (0.7 + rng() * 0.6);
      const r = sim.robot;
      const h = sim.board.hoppers[sim.open];
      const home = Math.hypot(h.x - r.x, h.y - r.y) / sim.speed;
      let goal: Point = h;
      if (!sim.line.length || (sim.line.length < skill.line && sim.clock > home * 1.5 + 4)) {
        let best = -1;
        for (const f of sim.fruit) {
          const d = Math.hypot(f.x - r.x, f.y - r.y);
          const danger = sim.bugs.filter((s) => Math.hypot(s.x - f.x, s.y - f.y) < 4).length;
          const v = (20 + FRUIT[f.kind].value) / (d + 2) / (1 + danger);
          if (v > best && open[cell(f)]) [best, goal] = [v, f];
        }
      }
      const far = flood(open, goal);
      // Walk down the flood a few cells for a direction that doesn't zigzag.
      let at = cell(r);
      for (let n = 0; n < 4 && far[at] !== 0; n++) {
        let next = at;
        for (const j of [at - 1, at + 1, at - W, at + W, at - W - 1, at - W + 1, at + W - 1, at + W + 1]) if (far[j] >= 0 && (far[next] < 0 || far[j] < far[next])) next = j;
        at = next;
      }
      const to = far[cell(r)] <= 3 && far[cell(r)] >= 0 ? goal : { x: (at % W) + 0.5 - HALF_W, y: Math.floor(at / W) + 0.5 - HALF_H };
      const d = Math.hypot(to.x - r.x, to.y - r.y) || 1;
      let [x, y] = [(to.x - r.x) / d, (to.y - r.y) / d];
      for (const s of sim.bugs) {
        const gap = Math.hypot(s.x - r.x, s.y - r.y);
        if (s.rise > 0 || s.stun > 0 || s.fake === 'asleep' || gap > skill.fear) continue;
        const k = (skill.fear - gap) / gap;
        x += (r.x - s.x) * k * 0.6 - (r.y - s.y) * k * 0.3;
        y += (r.y - s.y) * k * 0.6 + (r.x - s.x) * k * 0.3;
      }
      // Out of the way of marked spots and strips, if it notices.
      const v = sim.visitors.now;
      const flee = (px: number, py: number, reach: number) => {
        const [dx, dy] = [r.x - px, r.y - py];
        const gap = Math.hypot(dx, dy) || 1;
        if (gap < reach) [x, y] = [x * 0.3 + dx / gap, y * 0.3 + dy / gap];
      };
      if (v?.kind === 'fireworks') for (const m of v.marks) flee(m.x, m.y, V.shellR + skill.fear / 4);
      if (v?.kind === 'heli' && v.phase !== 'turn') {
        const l = v.line;
        const along = (r.x - l.x) * l.dx + (r.y - l.y) * l.dy;
        flee(l.x + l.dx * along, l.y + l.dy * along, V.heliWide + skill.fear / 2);
      }
      const a = Math.atan2(y, x) + (rng() - 0.5) * 2 * skill.wobble;
      input.x = Math.cos(a);
      input.y = Math.sin(a);
      const s = sim.target;
      input.throw = skill.throws && !!s && ((s as Bug).hunting ?? true) && Math.hypot(s.x - r.x, s.y - r.y) < 8 && !input.throw;
    }
    sim.step(input);
    if ((check += T.step) > 5) {
      if (Math.hypot(sim.robot.x - last.x, sim.robot.y - last.y) < 1) counts.still++;
      last = { x: sim.robot.x, y: sim.robot.y };
      check = 0;
    }
    for (const e of sim.events) {
      if (e.is === 'munch') counts.eaten++;
      if (e.is === 'visitor') counts.visitors++;
      if (e.is === 'cut') counts.cuts++, (counts.lost += e.n);
      if (e.is === 'hit') counts.hits++, (counts.lost += e.n);
      if (e.is === 'throw') counts.thrown++;
    }
    sim.events.length = 0;
  }
  return { sim, ...counts };
}
