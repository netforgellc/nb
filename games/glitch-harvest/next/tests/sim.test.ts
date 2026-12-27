import { describe, expect, it } from 'vitest';
import { HALF_H, HALF_W, makeBoard, rngFrom } from '../src/board';
import { KINDS, Sim, T, lineBonus, skullSpeed, type Fruit, type Input, type Kind } from '../src/sim';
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
