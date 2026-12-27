import { describe, expect, it } from 'vitest';
import { HALF_H, HALF_W, makeBoard, pushOut, rngFrom } from '../src/board';
import { G, Glitches, RULES, type Rule, type Tear } from '../src/glitch';
import { FRUIT, KINDS, Sim, T, lineBonus, skullSpeed, type Fruit, type Input, type Kind } from '../src/sim';
import { CLUMSY, IDLE, flood, openCells, play } from './bot';

const STILL: Input = { x: 0, y: 0, throw: false };
const run = (sim: Sim, seconds: number, input: Input = STILL) => {
  for (let i = 0; i < seconds / T.step; i++) sim.step(input);
};
const fruit = (id: number, kind: Kind = 'cherry'): Fruit => ({ id, kind, x: 0, y: 0, vx: 0, vy: 0, age: 1, ttl: Infinity, wait: 1 });
/** A quiet board: nothing loose, no skulls, and a line of this many. */
function quiet(n: number, seed = 1): Sim {
  const sim = new Sim(seed);
  sim.fruit = [];
  for (let i = 0; i < n; i++) sim.line.push(fruit(1000 + i));
  sim.step(STILL);
  sim.fruit = [];
  sim.events = [];
  return sim;
}
const skullAt = (sim: Sim, x: number, y: number) => {
  const s = { id: 5000, x, y, vx: 0, vy: 0, rise: 0, stun: 0, hunting: false, turn: 0 };
  sim.skulls.push(s);
  return s;
};
const is = (sim: Sim, what: string) => sim.events.filter((e) => e.is === what);

describe('the board', () => {
  it('has every hopper and every open place within reach, on 200 boards', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const b = makeBoard(rngFrom(seed));
      const open = openCells(b);
      const far = flood(open, b.start);
      expect(b.hoppers).toHaveLength(5);
      for (const h of b.hoppers) expect(far[Math.floor(h.y + HALF_H) * HALF_W * 2 + Math.floor(h.x + HALF_W)], `seed ${seed}`).toBeGreaterThan(0);
      expect(open.filter((o, i) => o && far[i] < 0).length, `seed ${seed}`).toBe(0);
    }
  });
  it('always has another hopper far enough away', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const { hoppers } = makeBoard(rngFrom(seed));
      for (const h of hoppers) expect(hoppers.some((o) => Math.hypot(o.x - h.x, o.y - h.y) >= T.hopperApart), `seed ${seed}`).toBe(true);
    }
  });
});

describe('the clock', () => {
  it('runs down in real seconds and ends the run at zero', () => {
    const sim = quiet(0);
    const from = sim.clock;
    run(sim, 10);
    expect(from - sim.clock).toBeCloseTo(10, 1);
    sim.clock = 0.5;
    sim.skulls = [];
    run(sim, 1);
    expect(sim.over).toBe('clock');
    expect(sim.clock).toBe(0);
  });
  it('gives time for each fruit, never above the most', () => {
    const sim = quiet(10);
    sim.clock = 30;
    Object.assign(sim.robot, sim.board.hoppers[sim.open]);
    run(sim, 1.5);
    expect(sim.delivered).toBe(10);
    expect(sim.clock).toBeGreaterThan(30 + 10 * 1.9 - 1.6);
    const full = quiet(20);
    full.clock = 85;
    Object.assign(full.robot, full.board.hoppers[full.open]);
    for (let i = 0; i < 300; i++) {
      full.step(STILL);
      expect(full.clock).toBeLessThanOrEqual(T.clockMax);
    }
  });
  it('lets a delivery made in time count before it ends the run', () => {
    const sim = quiet(10);
    sim.clock = 0.05;
    Object.assign(sim.robot, sim.board.hoppers[sim.open]);
    run(sim, 1.5);
    expect(sim.over).toBeNull();
    expect(sim.delivered).toBe(10);
  });
});

describe('the line', () => {
  it('keeps its spacing along the path, round corners too', () => {
    const sim = quiet(12);
    for (const [x, y] of [[1, 0], [0, 1], [-1, 0], [0.7, -0.7]]) run(sim, 0.8, { x, y, throw: false });
    sim.line.forEach((f, i) => {
      const at = sim.behind(1.1 + i * T.spacing);
      expect(Math.hypot(f.x - at.x, f.y - at.y)).toBeLessThan(0.05);
    });
  });
  it('loses exactly what is behind the cut', () => {
    const sim = quiet(10);
    const { x, y } = sim.line[6];
    skullAt(sim, x + 0.7, y);
    sim.step(STILL);
    const cut = is(sim, 'cut')[0] as { n: number };
    expect(cut.n + sim.line.length).toBe(10);
    expect(sim.line.length).toBeGreaterThanOrEqual(5);
    expect(sim.line.length).toBeLessThanOrEqual(6);
    expect(sim.line.map((f) => f.id)).toEqual(sim.line.map((_, i) => 1000 + i));
    expect(sim.fruit).toHaveLength(cut.n);
  });
  it('scatters when the robot is hit, and a blinking robot and its line are safe', () => {
    const sim = quiet(5);
    skullAt(sim, sim.robot.x + 1, sim.robot.y);
    sim.step(STILL);
    expect(is(sim, 'hit')).toHaveLength(1);
    expect(sim.line).toHaveLength(0);
    for (let t = 0; t < T.safe - 0.1; t += T.step) {
      sim.skulls = [];
      skullAt(sim, sim.robot.x + 0.5, sim.robot.y);
      sim.step(STILL);
      expect(sim.over).toBeNull();
    }
  });
  it('ends the run on a hit with nothing in the line', () => {
    const sim = quiet(0);
    skullAt(sim, sim.robot.x + 1, sim.robot.y);
    sim.step(STILL);
    expect(sim.over).toBe('skull');
  });
  it('makes the robot slower, but only so far', () => {
    expect(quiet(0).speed).toBe(T.speed);
    expect(quiet(10).speed).toBeCloseTo(T.speed * 0.85);
    expect(quiet(90).speed).toBeCloseTo(T.speed * T.slowest);
  });
  it('can be picked up again after a hit, for a while', () => {
    const sim = quiet(6);
    skullAt(sim, sim.robot.x + 1, sim.robot.y);
    sim.step(STILL);
    sim.skulls = [];
    expect(sim.fruit.filter((f) => f.ttl < Infinity)).toHaveLength(6);
    run(sim, T.scatterLife + 0.1);
    expect(sim.fruit.filter((f) => f.ttl < Infinity)).toHaveLength(0);
  });
});

describe('throwing', () => {
  it('uses the tail fruit and hits the skull ahead', () => {
    const sim = quiet(3);
    sim.line[2].kind = 'crown';
    sim.robot.face = -Math.PI / 2;
    const s = skullAt(sim, sim.robot.x + 1, sim.robot.y - 6);
    sim.step({ ...STILL, throw: true });
    expect(sim.line.map((f) => f.id)).toEqual([1000, 1001]);
    expect(sim.shots[0].kind).toBe('crown');
    run(sim, 0.6);
    expect(sim.skulls).not.toContain(s);
    expect(sim.smashed).toBe(1);
  });
  it('throws once for each press', () => {
    const sim = quiet(5);
    run(sim, 1, { ...STILL, throw: true });
    expect(sim.line).toHaveLength(4);
  });
  it('ignores a skull behind the robot', () => {
    const sim = quiet(3);
    sim.robot.face = -Math.PI / 2;
    skullAt(sim, sim.robot.x + 6, sim.robot.y + 7);
    sim.step(STILL);
    expect(sim.target).toBeNull();
  });
  it('goes for a hunting skull before a nearer dazed one', () => {
    const sim = quiet(3);
    sim.robot.face = -Math.PI / 2;
    skullAt(sim, sim.robot.x - 1, sim.robot.y - 4).stun = 1;
    const s = skullAt(sim, sim.robot.x + 1, sim.robot.y - 6);
    sim.step(STILL);
    expect(sim.target).toBe(s);
  });
  it('does nothing with an empty line', () => {
    const sim = quiet(0);
    sim.step({ ...STILL, throw: true });
    expect(sim.shots).toHaveLength(0);
    expect(is(sim, 'empty')).toHaveLength(1);
  });
});

/** Puts one rule in force on the whole board, for longer than any test. */
const force = (sim: Sim, rule: Rule) => sim.glitches.board.push({ rule, warn: 0, left: 1000 });
const tear = (rule: Rule, x: number, y: number, r = G.tearR): Tear => ({ id: 1, rule, x, y, r, age: 5, left: 1000, mate: null });
const RIGHT: Input = { x: 1, y: 0, throw: false };

describe('glitches', () => {
  it('warns first, then lasts as long as it says, and shows all four before one repeats', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const g = new Glitches(rngFrom(seed), null);
      const board = makeBoard(rngFrom(seed));
      const seen: [string, Rule, number][] = [];
      for (let t = 0; t < 330; t += T.step) g.step(T.step, t, board, board.start, (e) => e.is !== 'tear' && e.is !== 'tip' && seen.push([e.is, e.rule, t]));
      expect(seen.slice(0, 3).map((e) => e[0])).toEqual(['warn', 'glitch', 'calm']);
      expect(seen[0][2]).toBeGreaterThanOrEqual(G.boardFrom);
      expect(seen[1][2] - seen[0][2]).toBeCloseTo(G.boardWarn, 1);
      expect(seen[2][2] - seen[1][2]).toBeCloseTo(G.boardLife, 1);
      expect(new Set(seen.filter((e) => e[0] === 'warn').slice(0, 4).map((e) => e[1])).size).toBe(4);
    }
  });
  it('opens tears clear of pads and of the robot, and wrap tears in clear pairs', () => {
    const met = new Set<Rule>();
    for (let seed = 1; seed <= 60; seed++) {
      const g = new Glitches(rngFrom(seed), null);
      const board = makeBoard(rngFrom(seed));
      for (let t = 0; t < 115; t += 1 / 30)
        g.step(1 / 30, t, board, board.start, (e) => {
          if (e.is !== 'tear') return;
          const a = e.tear;
          met.add(a.rule);
          for (const h of board.hoppers) expect(Math.hypot(h.x - a.x, h.y - a.y)).toBeGreaterThan(a.r + 3);
          if (a.rule === 'wrap') {
            expect(a.mate!.mate).toBe(a);
            expect(pushOut(board, { x: a.x, y: a.y }, a.r - 0.1)).toBe(false);
          } else expect(Math.hypot(board.start.x - a.x, board.start.y - a.y)).toBeGreaterThan(a.r + 5);
        });
    }
    expect(met.size).toBe(RULES.length);
  });
  it('makes the robot slide on ice, in a tear only inside it', () => {
    const slide = (set: (sim: Sim) => void) => {
      const sim = quiet(0);
      sim.board.parts.length = 0;
      Object.assign(sim.robot, { x: 0, y: 0, vx: T.speed, vy: 0 });
      set(sim);
      run(sim, 0.5);
      return sim.robot.x;
    };
    const dry = slide(() => {});
    expect(slide((s) => force(s, 'ice'))).toBeGreaterThan(dry * 2);
    expect(slide((s) => s.glitches.tears.push(tear('ice', 0, 0)))).toBeGreaterThan(dry * 2);
    expect(slide((s) => s.glitches.tears.push(tear('ice', 20, 0)))).toBeCloseTo(dry);
  });
  it('joins the edges during wrap, and the line keeps its spacing across them', () => {
    const sim = quiet(10);
    sim.board.parts.length = 0;
    Object.assign(sim.robot, { x: HALF_W - 14, y: 0 });
    run(sim, 1.4, RIGHT);
    force(sim, 'wrap');
    while (sim.robot.x > 0) sim.step(RIGHT);
    run(sim, 0.4, RIGHT);
    expect(sim.robot.x).toBeLessThan(-HALF_W + 6);
    const chain = [sim.robot, ...sim.line];
    for (let i = 2; i < chain.length; i++) expect(Math.abs(sim.dist(chain[i - 1], chain[i]) - T.spacing), `fruit ${i}`).toBeLessThan(0.12);
    expect(sim.line.some((f) => f.x > 0)).toBe(true);
    // The walls come back with the line still across the edge.
    sim.glitches.board = [];
    run(sim, 1.5, RIGHT);
    for (const f of sim.line) expect(Math.abs(f.x)).toBeLessThanOrEqual(HALF_W);
    expect(sim.line).toHaveLength(10);
  });
  it('lets skulls hunt and shots fly across the joined edges', () => {
    const sim = quiet(3);
    sim.board.parts.length = 0;
    Object.assign(sim.robot, { x: HALF_W - 2, y: 0, face: 0 });
    const s = skullAt(sim, -HALF_W + 4, 0);
    sim.step(STILL);
    expect(s.hunting).toBe(false);
    force(sim, 'wrap');
    sim.step(STILL);
    sim.step(STILL);
    expect(s.hunting).toBe(true);
    expect(sim.target).toBe(s);
    sim.step({ ...STILL, throw: true });
    run(sim, 0.5);
    expect(sim.smashed).toBe(1);
  });
  it('takes the robot and its line through a pair of wrap tears', () => {
    const sim = quiet(8);
    sim.board.parts.length = 0;
    const [a, b] = [tear('wrap', -10, 0, G.doorR), tear('wrap', 15, 10, G.doorR)];
    [a.mate, b.mate] = [b, a];
    sim.glitches.tears.push(a, b);
    Object.assign(sim.robot, { x: -22, y: 0 });
    run(sim, 1.9, RIGHT);
    expect(is(sim, 'warp')).toHaveLength(1);
    expect(sim.robot.x).toBeGreaterThan(15);
    expect(sim.robot.y).toBeCloseTo(10, 0);
    // Every fruit is on one side or the other, in order, never in between.
    const sides = sim.line.map((f) => (Math.abs(f.y - 10) < 0.5 ? 'new' : Math.abs(f.y) < 0.5 ? 'old' : 'lost'));
    expect(sides).not.toContain('lost');
    expect(sides.join(' ')).toMatch(/^(new ?)+(old ?)*$/);
    run(sim, 1, RIGHT);
    expect(sim.line.every((f) => Math.abs(f.y - 10) < 0.5)).toBe(true);
  });
  it('slides the robot, skulls and loose fruit downhill, but never off the board', () => {
    const sim = quiet(0);
    sim.board.parts.length = 0;
    Object.assign(sim.robot, { x: 0, y: 0 });
    const s = skullAt(sim, 14, 8);
    for (let i = 0; i < 12; i++) sim.fruit.push({ ...fruit(i), x: -20 + i * 3, y: -9, wait: 0 });
    force(sim, 'tilt');
    run(sim, 1);
    const way = { ...sim.glitches.slope };
    expect(Math.hypot(way.x, way.y)).toBeGreaterThan(0.9);
    const before = [sim.robot, s, sim.fruit[0]].map((p) => ({ x: p.x, y: p.y }));
    run(sim, 1);
    [sim.robot, s, sim.fruit[0]].forEach((p, i) => expect((p.x - before[i].x) * way.x + (p.y - before[i].y) * way.y, `thing ${i}`).toBeGreaterThan(1));
    for (let i = 0; i < 30; i++) {
      sim.clock = 60;
      sim.robot.safe = 2;
      run(sim, 1);
      for (const p of [sim.robot, ...sim.skulls, ...sim.fruit]) {
        expect(Math.abs(p.x)).toBeLessThanOrEqual(HALF_W);
        expect(Math.abs(p.y)).toBeLessThanOrEqual(HALF_H);
      }
    }
  });
  it('tips another way every few seconds, at least a quarter turn, and ends level', () => {
    const sim = quiet(0);
    force(sim, 'tilt');
    let last: number | null = null;
    let tips = 0;
    for (let i = 0; i < 6; i++) {
      sim.clock = 60;
      sim.robot.safe = 99;
      run(sim, G.tipEvery - (i ? 0 : 0.1));
      const a = Math.atan2(sim.glitches.slope.y, sim.glitches.slope.x);
      if (last !== null) expect(Math.abs(Math.atan2(Math.sin(a - last), Math.cos(a - last)))).toBeGreaterThan(1.4);
      last = a;
      tips++;
    }
    expect(tips).toBe(6);
    expect(is(sim, 'tip')).toHaveLength(6);
    sim.glitches.board = [];
    run(sim, 3);
    expect(sim.glitches.slope).toEqual({ x: 0, y: 0 });
  });
  it('gathers things in the middle of a pit, and a robot with a long line can still climb out', () => {
    const sim = quiet(30);
    sim.board.parts.length = 0;
    Object.assign(sim.robot, { x: 0, y: 0 });
    sim.glitches.tears.push(tear('tilt', 0, 0));
    for (let i = 0; i < 6; i++) sim.fruit.push({ ...fruit(i), x: Math.cos(i) * 5, y: Math.sin(i) * 5, wait: 99 });
    run(sim, 4);
    for (const f of sim.fruit.filter((f) => f.id < 6)) expect(Math.hypot(f.x, f.y)).toBeLessThan(2.5);
    run(sim, 3, RIGHT);
    expect(sim.robot.x).toBeGreaterThan(G.tearR);
  });
  it('stocks a tear with good fruit and raises no skull near the robot', () => {
    const sim = new Sim(5);
    let tears = 0;
    for (let t = 0; t < 110; t += T.step) {
      const before = sim.skulls.length;
      sim.clock = 60;
      sim.robot.safe = 1;
      sim.step(STILL);
      for (const s of sim.skulls.slice(before)) expect(sim.dist(s, sim.robot)).toBeGreaterThan(6.9);
      for (const e of sim.events.splice(0))
        if (e.is === 'tear') {
          tears++;
          if (!e.tear.mate) expect(sim.fruit.filter((f) => f.age < 0.1 && FRUIT[f.kind].value >= 50).length).toBeGreaterThanOrEqual(T.tearFruit);
        }
    }
    expect(tears).toBeGreaterThan(2);
  });
});

describe('scoring', () => {
  it('pays one line of 10 clearly more than two of 5', () => {
    expect(10 * lineBonus(10)).toBeGreaterThan(1.9 * 2 * 5 * lineBonus(5));
    expect(lineBonus(4)).toBe(1);
    expect(lineBonus(20)).toBe(5);
    expect(lineBonus(60)).toBe(5);
  });
  it('adds up what the message promised', () => {
    const sim = quiet(8);
    sim.line.forEach((f, i) => (f.kind = KINDS[i]));
    Object.assign(sim.robot, sim.board.hoppers[sim.open]);
    run(sim, 1.5);
    const told = is(sim, 'deliver')[0] as { points: number };
    expect(sim.score).toBeCloseTo(told.points, 0);
  });
  it('costs nothing to leave fruit lying', () => {
    const sim = quiet(4);
    sim.fruit.push({ ...fruit(1, 'crown'), x: sim.robot.x + 8, y: sim.robot.y, ttl: 0.5 });
    run(sim, 1);
    expect(sim.line).toHaveLength(4);
    expect(sim.score).toBe(0);
  });
});

describe('whole runs', () => {
  it('never lets skulls stop getting faster', () => {
    for (let t = 0; t < 1200; t += 30) expect(skullSpeed(t + 30)).toBeGreaterThan(skullSpeed(t));
  });
  it('gives nothing for doing nothing, and ends within about a minute', () => {
    for (let seed = 1; seed <= 15; seed++) {
      const { sim } = play(seed, IDLE);
      expect(sim.over).not.toBeNull();
      expect(sim.time).toBeLessThan(61);
      expect(sim.score).toBe(0);
    }
  });
  it('gives the same run for the same seed and steering', () => {
    const [a, b] = [play(7, CLUMSY, 60).sim, play(7, CLUMSY, 60).sim];
    expect([a.score, a.time, a.robot, a.skulls]).toEqual([b.score, b.time, b.robot, b.skulls]);
  });
});
