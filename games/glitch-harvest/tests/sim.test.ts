import { describe, expect, it } from 'vitest';
import { HALF_H, HALF_W, makeBoard, pushOut, rngFrom } from '../src/board';
import { G, Glitches, RULES, type Rule, type Tear } from '../src/glitch';
import { FRUIT, KINDS, Sim, T, lineBonus, bugSpeed, type Fruit, type Input, type Kind } from '../src/sim';
import { CHIPS, TIERS, deal, none, tierFor, type Chip, type Tier } from '../src/chips';
import { V, WHO, type Heli, type Snake, type Who, type Yeti } from '../src/visitors';
import { CLUMSY, IDLE, flood, openCells, play } from './bot';

const STILL: Input = { x: 0, y: 0, throw: false };
const run = (sim: Sim, seconds: number, input: Input = STILL) => {
  for (let i = 0; i < seconds / T.step; i++) sim.step(input);
};
const fruit = (id: number, kind: Kind = 'cherry'): Fruit => ({ id, kind, x: 0, y: 0, vx: 0, vy: 0, age: 1, ttl: Infinity, wait: 1 });
/** A quiet board: nothing loose, no bugs, and a line of this many. */
function quiet(n: number, seed = 1): Sim {
  const sim = new Sim(seed);
  sim.fruit = [];
  for (let i = 0; i < n; i++) sim.line.push(fruit(1000 + i));
  sim.step(STILL);
  sim.fruit = [];
  sim.events = [];
  return sim;
}
const bugAt = (sim: Sim, x: number, y: number) => {
  const s = { id: 5000, x, y, vx: 0, vy: 0, rise: 0, stun: 0, hunting: false, turn: 0 };
  sim.bugs.push(s);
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
    sim.bugs = [];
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
    bugAt(sim, x + 0.7, y);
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
    bugAt(sim, sim.robot.x + 1, sim.robot.y);
    sim.step(STILL);
    expect(is(sim, 'hit')).toHaveLength(1);
    expect(sim.line).toHaveLength(0);
    for (let t = 0; t < T.safe - 0.1; t += T.step) {
      sim.bugs = [];
      bugAt(sim, sim.robot.x + 0.5, sim.robot.y);
      sim.step(STILL);
      expect(sim.over).toBeNull();
    }
  });
  it('ends the run on a hit with nothing in the line', () => {
    const sim = quiet(0);
    bugAt(sim, sim.robot.x + 1, sim.robot.y);
    sim.step(STILL);
    expect(sim.over).toBe('bug');
  });
  it('makes the robot slower, but only so far', () => {
    expect(quiet(0).speed).toBe(T.speed);
    expect(quiet(10).speed).toBeCloseTo(T.speed * 0.85);
    expect(quiet(90).speed).toBeCloseTo(T.speed * T.slowest);
  });
  it('can be picked up again after a hit, for a while', () => {
    const sim = quiet(6);
    bugAt(sim, sim.robot.x + 1, sim.robot.y);
    sim.step(STILL);
    sim.bugs = [];
    expect(sim.fruit.filter((f) => f.ttl < Infinity)).toHaveLength(6);
    run(sim, T.scatterLife + 0.1);
    expect(sim.fruit.filter((f) => f.ttl < Infinity)).toHaveLength(0);
  });
});

describe('turning', () => {
  it('faces the way it drives, and throws that way, in all eight directions', () => {
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const go = { x: Math.cos(a), y: Math.sin(a), throw: false };
      const sim = quiet(3);
      sim.board.parts.length = 0;
      // Clear of every pad, or the line would be delivered before it can be thrown.
      Object.assign(sim.robot, { x: 0, y: 12 });
      run(sim, 0.5, go);
      const off = sim.robot.face - a;
      expect(Math.abs(Math.atan2(Math.sin(off), Math.cos(off))), `direction ${i}`).toBeLessThan(0.05);
      const s = bugAt(sim, sim.robot.x + go.x * 7, sim.robot.y + go.y * 7);
      sim.step(go);
      expect(sim.target, `direction ${i}`).toBe(s);
      sim.step({ ...go, throw: true });
      run(sim, 0.5);
      expect(sim.smashed, `direction ${i}`).toBe(1);
    }
  });
  it('keeps facing the same way when it stops', () => {
    const sim = quiet(0);
    run(sim, 0.4, { x: 1, y: 0, throw: false });
    const { face } = sim.robot;
    run(sim, 0.5);
    expect(sim.robot.face).toBe(face);
  });
});

describe('throwing', () => {
  it('uses the tail fruit and hits the bug ahead', () => {
    const sim = quiet(3);
    sim.line[2].kind = 'crown';
    sim.robot.face = -Math.PI / 2;
    const s = bugAt(sim, sim.robot.x + 1, sim.robot.y - 6);
    sim.step({ ...STILL, throw: true });
    expect(sim.line.map((f) => f.id)).toEqual([1000, 1001]);
    expect(sim.shots[0].kind).toBe('crown');
    run(sim, 0.6);
    expect(sim.bugs).not.toContain(s);
    expect(sim.smashed).toBe(1);
  });
  it('throws once for each press', () => {
    const sim = quiet(5);
    run(sim, 1, { ...STILL, throw: true });
    expect(sim.line).toHaveLength(4);
  });
  it('ignores a bug behind the robot', () => {
    const sim = quiet(3);
    sim.robot.face = -Math.PI / 2;
    bugAt(sim, sim.robot.x + 6, sim.robot.y + 7);
    sim.step(STILL);
    expect(sim.target).toBeNull();
  });
  it('goes for a hunting bug before a nearer dazed one', () => {
    const sim = quiet(3);
    sim.robot.face = -Math.PI / 2;
    bugAt(sim, sim.robot.x - 1, sim.robot.y - 4).stun = 1;
    const s = bugAt(sim, sim.robot.x + 1, sim.robot.y - 6);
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
  it('lets bugs hunt and shots fly across the joined edges', () => {
    const sim = quiet(3);
    sim.board.parts.length = 0;
    Object.assign(sim.robot, { x: HALF_W - 2, y: 0, face: 0 });
    const s = bugAt(sim, -HALF_W + 4, 0);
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
  it('slides the robot, bugs and loose fruit downhill, but never off the board', () => {
    const sim = quiet(0);
    sim.board.parts.length = 0;
    Object.assign(sim.robot, { x: 0, y: 0 });
    const s = bugAt(sim, 14, 8);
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
      for (const p of [sim.robot, ...sim.bugs, ...sim.fruit]) {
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
  it('stocks a tear with good fruit and raises no bug near the robot', () => {
    const sim = new Sim(5);
    let tears = 0;
    for (let t = 0; t < 110; t += T.step) {
      const before = sim.bugs.length;
      sim.clock = 60;
      sim.robot.safe = 1;
      sim.step(STILL);
      for (const s of sim.bugs.slice(before)) expect(sim.dist(s, sim.robot)).toBeGreaterThan(6.9);
      for (const e of sim.events.splice(0))
        if (e.is === 'tear') {
          tears++;
          if (!e.tear.mate) expect(sim.fruit.filter((f) => f.age < 0.1 && FRUIT[f.kind].value >= 50).length).toBeGreaterThanOrEqual(T.tearFruit);
        }
    }
    expect(tears).toBeGreaterThan(2);
  });
});

/** A bare board with only this visitor on it, past its arrival. */
function meet<K>(who: Who, line: number): { sim: Sim; v: K } {
  const sim = new Sim(1, who);
  sim.board.parts.length = 0;
  sim.fruit = [];
  Object.assign(sim.robot, { x: 0, y: 8 });
  for (let i = 0; i < line; i++) sim.line.push(fruit(1000 + i));
  while (!sim.visitors.now) {
    sim.step(STILL);
    sim.bugs = [];
    sim.fruit = [];
  }
  sim.events = [];
  return { sim, v: sim.visitors.now as K };
}
/** Steps without bugs or new fruit getting in the way. */
const alone = (sim: Sim, seconds: number, input = STILL, each = () => {}) => {
  for (let t = 0; t < seconds && !sim.over; t += T.step) {
    sim.clock = 60;
    sim.bugs = [];
    sim.step(input);
    each();
  }
};

describe('visitors', () => {
  it('come one at a time, all four before one repeats', () => {
    const sim = new Sim(4);
    const seen: Who[] = [];
    for (let t = 0; t < 330; t += T.step) {
      sim.clock = 60;
      sim.robot.safe = 9;
      sim.bugs = [];
      sim.step(STILL);
      for (const e of sim.events.splice(0)) if (e.is === 'visitor') seen.push(e.who);
    }
    expect(seen.length).toBeGreaterThanOrEqual(4);
    expect(new Set(seen.slice(0, 4)).size).toBe(4);
  });
  it('all leave again', () => {
    for (const who of WHO) {
      const { sim } = meet(who, 0);
      alone(sim, 45, STILL, () => (sim.robot.safe = 9));
      expect(is(sim, 'bye').length, who).toBeGreaterThanOrEqual(1);
    }
  });
  it('yeti eats the line from the tail, one at a time, and never hurts the robot', () => {
    const { sim, v } = meet<Yeti>('yeti', 6);
    alone(sim, 14);
    expect(sim.line.length).toBeLessThan(6);
    expect(sim.line.map((f) => f.id)).toEqual(sim.line.map((_, i) => 1000 + i));
    expect(is(sim, 'munch')).toHaveLength(6 - sim.line.length);
    sim.line = [];
    Object.assign(v, { x: sim.robot.x + 1, y: sim.robot.y });
    alone(sim, 3);
    expect(sim.over).toBeNull();
  });
  it('yeti stops for a thrown fruit and leaves after three', () => {
    const { sim, v } = meet<Yeti>('yeti', 0);
    alone(sim, V.rise);
    for (let i = 1; i <= 3; i++) {
      expect(sim.visitors.struck(v)).toBe(true);
      expect(v.fed).toBe(i);
      const at = { x: v.x, y: v.y };
      alone(sim, 1);
      expect(Math.hypot(v.x - at.x, v.y - at.y)).toBeLessThan(1);
    }
    expect(v.full).toBe(true);
    expect(sim.fruit.filter((f) => f.kind === 'crown' && f.ttl === Infinity).length).toBeGreaterThanOrEqual(1);
    alone(sim, 2);
    expect(sim.visitors.now).toBeNull();
  });
  it('can be thrown at like a bug', () => {
    const { sim, v } = meet<Yeti>('yeti', 3);
    alone(sim, V.rise + 0.1);
    Object.assign(v, { x: sim.robot.x, y: sim.robot.y - 7, vx: 0, vy: 0 });
    sim.robot.face = -Math.PI / 2;
    sim.step(STILL);
    expect(sim.target).toBe(v);
    sim.step({ ...STILL, throw: true });
    alone(sim, 0.6);
    expect(v.fed).toBe(1);
  });
  it('helicopter shows its line first, smashes bugs on it and spares a robot beside it', () => {
    const { sim, v } = meet<Heli>('heli', 4);
    while (v.phase !== 'aim') sim.step(STILL);
    const from = sim.time;
    const [l, r] = [v.line, sim.robot];
    // Step aside, and leave a bug on the line.
    Object.assign(r, { x: l.x - l.dy * 4, y: l.y + l.dx * 4, vx: 0, vy: 0 });
    sim.line = [];
    while (v.phase === 'aim') {
      sim.bugs = [];
      sim.step(STILL);
    }
    expect(sim.time - from).toBeGreaterThan(1.3);
    sim.bugs = [];
    const s = bugAt(sim, l.x + l.dx * 3, l.y + l.dy * 3);
    s.stun = 9;
    while (v.phase === 'run') sim.step(STILL);
    expect(sim.bugs).not.toContain(s);
    expect(sim.over).toBeNull();
    // The next pass hits a robot that stays on the line.
    while (v.phase !== 'aim') sim.step(STILL);
    sim.bugs = [];
    sim.line.push(fruit(1));
    Object.assign(r, { x: v.line.x, y: v.line.y, vx: 0, vy: 0, safe: 0 });
    while (v.phase !== 'turn') {
      sim.bugs = [];
      sim.step(STILL);
    }
    expect(is(sim, 'hit')).toHaveLength(1);
  });
  it('fireworks give time to leave the marked spot', () => {
    const { sim, v } = meet<import('../src/visitors').Fireworks>('fireworks', 0);
    while (!v.marks.length) sim.step(STILL);
    expect(v.marks[0].left).toBeGreaterThan((V.shellR + T.robotR) / (T.speed * T.slowest) + 0.6);
    // Leaving any circle straight away is always enough.
    alone(sim, 25, STILL, () => {
      const m = v.marks.find((m) => sim.dist(m, sim.robot) < V.shellR + 1);
      if (m) sim.robot.x += (sim.robot.x >= m.x ? 1 : -1) * T.speed * T.slowest * T.step;
      sim.robot.x = Math.max(-20, Math.min(20, sim.robot.x));
    });
    expect(is(sim, 'burst').length).toBeGreaterThan(5);
  });
  it('snake eats loose fruit, blocks the robot, and drops everything when hit', () => {
    const { sim, v } = meet<Snake>('snake', 0);
    for (let i = 0; i < 4; i++) sim.fruit.push({ ...fruit(i), x: v.x + 3 + i * 2, y: v.y > 0 ? v.y - 4 : v.y + 4, wait: 0 });
    alone(sim, 9, STILL, () => (sim.robot.safe = 9));
    expect(v.carried.length).toBeGreaterThanOrEqual(3);
    expect(v.segs).toHaveLength(V.snakeLong + v.carried.length);
    for (let i = 1; i < 6; i++) expect(Math.hypot(v.segs[i].x - v.segs[i - 1].x, v.segs[i].y - v.segs[i - 1].y)).toBeLessThan(V.snakeGap + 0.2);
    Object.assign(sim.robot, { x: v.segs[4].x + 0.3, y: v.segs[4].y });
    sim.step(STILL);
    expect(Math.min(...v.segs.map((s) => sim.dist(s, sim.robot)))).toBeGreaterThan(T.robotR + V.snakeR - 0.35);
    const n = v.carried.length;
    const loose = sim.fruit.length;
    expect(sim.visitors.struck(v.segs[3])).toBe(true);
    expect(v.carried).toHaveLength(0);
    expect(sim.fruit.length).toBe(loose + n);
  });
});

describe('chips', () => {
  const own = (sim: Sim, chip: Chip, n = 1) => (sim.owned[chip] = n);
  it('are offered after every third delivery, and the game waits', () => {
    const sim = quiet(0);
    for (let i = 1; i <= 3; i++) {
      sim.line.push(fruit(i));
      Object.assign(sim.robot, sim.board.hoppers[sim.open]);
      run(sim, 0.5);
      expect(!!sim.offer).toBe(i === 3);
    }
    const [time, clock] = [sim.time, sim.clock];
    run(sim, 1);
    expect([sim.time, sim.clock]).toEqual([time, clock]);
    const pick = sim.offer![1] as Chip;
    sim.choose(1);
    expect(sim.owned[pick]).toBe(1);
    run(sim, 0.1);
    expect(sim.time).toBeGreaterThan(time);
  });
  it('are three different ones, never one already at its most or above the tier', () => {
    for (const tier of [0, 1, 2] as Tier[]) {
      const rng = rngFrom(3 + tier);
      const owned = none();
      for (let i = 0; i < 60; i++) {
        const left = Object.values(CHIPS).filter((c, n) => c.tier <= tier && Object.values(owned)[n] < c.most).length;
        const offer = deal(owned, rng, tier);
        expect(offer).toHaveLength(left ? 3 : 2);
        expect(new Set(offer).size).toBe(offer.length);
        for (const c of offer) {
          if (!(c in CHIPS)) continue;
          expect(owned[c as Chip]).toBeLessThan(CHIPS[c as Chip].most);
          expect(CHIPS[c as Chip].tier).toBeLessThanOrEqual(tier);
        }
        if (!i) expect(CHIPS[offer[0] as Chip].tier).toBe(tier);
        if (offer[0] in CHIPS) owned[offer[0] as Chip]++;
      }
      expect(deal(owned, rng, tier)).toEqual(['points', 'seconds']);
    }
  });
  it('get better with the fruit of the last three deliveries', () => {
    expect([3, 14, 15, 35, 36, 90].map(tierFor)).toEqual([0, 0, 1, 1, 2, 2]);
    for (const [each, tier] of [[3, 0], [6, 1], [12, 2]]) {
      const sim = quiet(0);
      for (let i = 0; i < 3; i++) {
        for (let n = 0; n < each; n++) sim.line.push(fruit(i * 100 + n));
        Object.assign(sim.robot, sim.board.hoppers[sim.open]);
        run(sim, 1.2);
      }
      expect(sim.tier, `${each} each`).toBe(tier);
      expect(sim.haul).toBe(0);
      Object.assign(sim, { offer: ['magnet', 'points', 'seconds'] });
      const score = sim.score;
      sim.choose(tier === 0 ? 1 : 0);
      if (tier === 0) expect(sim.score - score).toBe(TIERS[0].points);
      else expect(sim.owned.magnet).toBe(tier);
    }
  });
  it('each do what they say', () => {
    // Magnet
    const reach = (n: number) => {
      const sim = quiet(0);
      own(sim, 'magnet', n);
      sim.fruit.push({ ...fruit(1), x: sim.robot.x + 3.5, y: sim.robot.y, wait: 0 });
      run(sim, 1);
      return sim.line.length;
    };
    expect([reach(0), reach(1)]).toEqual([0, 1]);
    // Motor
    const heavy = quiet(16);
    const slow = heavy.speed;
    own(heavy, 'motor', 2);
    expect(heavy.speed).toBeGreaterThan(slow * 1.1);
    // Double throw
    const two = quiet(3);
    own(two, 'double');
    two.step({ ...STILL, throw: true });
    expect([two.shots.length, two.line.length]).toEqual([2, 2]);
    // Clock crystal
    const time = (n: number) => {
      const sim = quiet(8);
      own(sim, 'crystal', n);
      sim.clock = 20;
      Object.assign(sim.robot, sim.board.hoppers[sim.open]);
      run(sim, 1);
      return sim.clock;
    };
    expect(time(1) - time(0)).toBeCloseTo(2, 1);
    // Tough stems: the first cut is free, the second isn't
    const tough = quiet(8);
    Object.assign(tough, { offer: ['stems', 'glue', 'arm'] });
    tough.choose(0);
    tough.robot.safe = 0;
    tough.cutAt(4, tough.line[4]);
    expect(tough.line).toHaveLength(8);
    tough.cutAt(4, tough.line[4]);
    expect(tough.line).toHaveLength(4);
    // Glue
    const life = (n: number) => {
      const sim = quiet(2);
      own(sim, 'glue', n);
      sim.hurt();
      return sim.fruit[0].ttl;
    };
    expect(life(1)).toBeGreaterThan(life(0) * 1.5);
    // Spring arm
    const far = quiet(2);
    own(far, 'arm', 2);
    far.step({ ...STILL, throw: true });
    expect(Math.hypot(far.shots[0].vx, far.shots[0].vy)).toBeCloseTo(T.throwSpeed * 1.5);
    // Refund, over many throws
    const back = quiet(0);
    own(back, 'refund', 1);
    for (let i = 0; i < 300; i++) {
      back.bugs = [];
      bugAt(back, 5, 5);
      back.shots = [{ kind: 'crown', x: 5, y: 5, vx: 1, vy: 0, left: 5, target: null }];
      back.robot.safe = 9;
      back.clock = 60;
      back.step(STILL);
    }
    expect(is(back, 'refund').length / 300).toBeGreaterThan(0.25);
    expect(is(back, 'refund').length / 300).toBeLessThan(0.42);
    // Tread grip
    const glide = (n: number) => {
      const sim = quiet(0);
      sim.board.parts.length = 0;
      own(sim, 'grip', n);
      force(sim, 'ice');
      Object.assign(sim.robot, { x: 0, y: 0, vx: T.speed, vy: 0 });
      run(sim, 1);
      return sim.robot.x;
    };
    expect(glide(1)).toBeLessThan(glide(0) * 0.75);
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
  it('never lets bugs stop getting faster', () => {
    for (let t = 0; t < 1200; t += 30) expect(bugSpeed(t + 30)).toBeGreaterThan(bugSpeed(t));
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
    expect([a.score, a.time, a.robot, a.bugs]).toEqual([b.score, b.time, b.robot, b.bugs]);
  });
});

describe('the fake fruit', () => {
  /** A quiet board with a fake asleep this far to the right of the robot. */
  const withFake = (n: number, away: number) => {
    const sim = quiet(n);
    sim.bugs = [];
    sim.board.parts = [];
    [sim.robot.x, sim.robot.y] = [-10, 10];
    const f = { ...bugAt(sim, -10 + away, 10), fake: 'asleep' as 'asleep' | 'awake', since: 0 };
    sim.bugs = [f];
    return { sim, f };
  };

  it('comes one at a time, not in the first minute, and away from hoppers', () => {
    const sim = new Sim(3);
    let seen = 0;
    for (let i = 0; i < 200 / T.step; i++) {
      sim.clock = 60;
      sim.robot.safe = 1;
      sim.step(STILL);
      const fakes = sim.bugs.filter((b) => b.fake);
      expect(fakes.length).toBeLessThan(2);
      if (!fakes.length) continue;
      seen++;
      expect(sim.time).toBeGreaterThan(T.fakeFrom);
      for (const h of sim.board.hoppers) expect(Math.hypot(h.x - fakes[0].x, h.y - fakes[0].y)).toBeGreaterThan(6.9);
    }
    expect(seen).toBeGreaterThan(0);
  });
  it('sleeps on beside a robot with nothing to lose, and is harmless and unmarked', () => {
    const { sim, f } = withFake(0, 1);
    sim.robot.face = 0;
    run(sim, 1);
    expect(f.fake).toBe('asleep');
    expect(sim.over).toBeNull();
    expect(sim.target).toBeNull();
  });
  it('wakes for a robot with a line, leaves a moment to react, then bites', () => {
    const { sim, f } = withFake(6, 3);
    sim.step(STILL);
    expect(f.fake).toBe('awake');
    expect(is(sim, 'fake')).toHaveLength(1);
    run(sim, T.fakeWakes - 0.1);
    expect(sim.line).toHaveLength(6);
    expect(sim.dist(f, sim.robot)).toBeGreaterThan(4);
    run(sim, 3);
    expect(is(sim, 'hit').length + is(sim, 'cut').length).toBeGreaterThan(0);
  });
  it('drops a crown that stays when it is smashed, also in its sleep', () => {
    for (const fake of ['asleep', 'awake'] as const) {
      const { sim, f } = withFake(0, 8);
      f.fake = fake;
      sim.smash(f);
      expect(sim.fruit.map((o) => [o.kind, o.ttl])).toEqual([['crown', Infinity]]);
    }
  });
  it('gives up after a while', () => {
    const { sim, f } = withFake(6, 3);
    for (let i = 0; i < (T.fakeChases + 1) / T.step; i++) {
      sim.robot.safe = i ? 1 : 0;
      sim.clock = 60;
      sim.step(STILL);
    }
    expect(sim.bugs).not.toContain(f);
  });
});
