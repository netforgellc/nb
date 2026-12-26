import { expect, test } from 'vitest';
import { CLEAR, Mountain } from '../src/mountain';
import { NONE, Sim, STEP, T, type Input } from '../src/sim';
import { parse, record } from '../src/save';
import { play } from './bot';

const seeds = Array.from({ length: 30 }, (_, i) => i + 1);
const run = (sim: Sim, seconds: number, input: Partial<Input> = {}) => {
  for (let t = 0; t < seconds; t += STEP) sim.step({ ...NONE, ...input });
};

test('the same seed gives the same mountain, in any order', () => {
  const a = new Mountain(5);
  const b = new Mountain(5);
  b.cell(3, 9);
  expect(a.cell(0, 4)).toEqual(b.cell(0, 4));
  expect(new Mountain(6).cell(0, 4)).not.toEqual(a.cell(0, 4));
});

test('there is always a clear lane down the mountain', () => {
  let tightest = Infinity;
  for (const seed of seeds) {
    const m = new Mountain(seed);
    for (let y = 0; y < 4000; y += 1)
      m.around(m.route(y), y, 4, (o) => {
        tightest = Math.min(tightest, Math.hypot(o.x - m.route(y), o.y - y) - o.r);
      });
  }
  expect(tightest).toBeGreaterThan(CLEAR - 1);
});

/** Puts a skier in the air with a given turn, about to land. */
function landing(degrees: number): string {
  const sim = new Sim(1);
  Object.assign(sim, { state: 'air', z: 0.001, vz: -1, speed: 14, flip: (degrees * Math.PI) / 180 });
  sim.step(NONE);
  return sim.events[0].type;
}

test('landings are judged by how upright you are', () => {
  expect([0, 30, 50, 100, 180, 300, 335, 360].map(landing)).toEqual(
    ['land', 'land', 'wobble', 'crash', 'crash', 'wobble', 'land', 'land'],
  );
});

test('a key held since before take-off does not start a trick', () => {
  const sim = new Sim(1);
  run(sim, 0.5, { tuck: true });
  sim.step({ ...NONE, tuck: true, jump: true });
  expect(sim.state).toBe('air');
  run(sim, 0.3, { tuck: true });
  expect(sim.flip).toBe(0);
  sim.step(NONE);
  run(sim, 0.1, { tuck: true });
  expect(sim.flip).toBeGreaterThan(0);
});

test('mouse steering turns to the direction pointed at and holds it', () => {
  const sim = new Sim(1);
  run(sim, 1, { aim: 0.6 });
  expect(sim.heading).toBeCloseTo(0.6, 1);
  run(sim, 0.8, { aim: -0.4 });
  expect(sim.heading).toBeCloseTo(-0.4, 1);
});

test('pressing quickly gets you up sooner, but never instantly', () => {
  const time = (mash: boolean) => {
    const sim = new Sim(1);
    Object.assign(sim, { state: 'air', z: 0.001, vz: -1, flip: 3 });
    sim.step(NONE);
    let t = 0;
    for (; sim.state === 'down'; t += STEP) sim.step({ ...NONE, jump: mash && Math.floor(t * 8) % 2 === 0 });
    return t;
  };
  expect(time(false)).toBeCloseTo(T.down, 1);
  expect(time(true)).toBeLessThan(1.5);
  expect(time(true)).toBeGreaterThanOrEqual(T.downMin - STEP);
});

test('speed keeps building through a tuck, and hard turns spend it', () => {
  const sim = new Sim(1);
  sim.mountain.around = () => {}; // an empty slope
  sim.mountain.ramp = () => null;
  run(sim, 3, { tuck: true });
  const early = sim.speed;
  run(sim, T.build, { tuck: true });
  expect(sim.speed).toBeGreaterThan(early + 3);
  expect(sim.speed).toBeCloseTo(T.tuck[1], 0);
  run(sim, 2, { aim: 1.2 });
  expect(sim.flow).toBeLessThan(0.8);
});

test('skiing without tucking never escapes the yeti', () => {
  for (const seed of seeds) expect(play(seed, { tuck: false, tricks: false, seconds: 200 }).sim.state).toBe('caught');
}, 30000);

test('tucking and tricks usually beat the first hunt', () => {
  const won = seeds.filter((s) => play(s, { tuck: true, tricks: true, seconds: 200 }).sim.escapes === 1);
  expect(won.length).toBeGreaterThan(seeds.length * 0.7);
}, 30000);

test('even the hardest hunt can be beaten', () => {
  let won = 0;
  for (const seed of seeds) {
    const { sim } = play(seed, { tuck: true, tricks: true, seconds: 200, hunts: 9, escapes: 8 });
    if (sim.escapes === 9) won++;
  }
  expect(won).toBeGreaterThan(0);
}, 30000);

/** Lands a jump with the given turns (in full circles) and seconds of grabbing. */
function trick(sim: Sim, o: { flip?: number; spin?: number; grab?: number }): void {
  const full = 2 * Math.PI;
  Object.assign(sim, { state: 'air', z: 0.001, vz: -1, speed: 14, flip: (o.flip ?? 0) * full, spin: (o.spin ?? 0) * full, grabbed: o.grab ?? 0 });
  sim.step(NONE);
}

test('clean tricks raise the combo, and it multiplies the next one', () => {
  const sim = new Sim(1);
  trick(sim, { spin: 1 });
  expect([sim.won.tricks, sim.combo]).toEqual([100, 2]);
  trick(sim, { flip: -1 });
  expect([sim.won.tricks, sim.combo]).toEqual([100 + 300, 3]);
  trick(sim, { flip: 1, grab: 1 });
  expect(sim.won.tricks).toBe(400 + (150 + 100) * 1.5 * 3);
});

test('repeating a trick pays half and does not raise the combo', () => {
  const sim = new Sim(1);
  trick(sim, { spin: 1 });
  trick(sim, { spin: 1 });
  expect([sim.won.tricks, sim.combo]).toEqual([200, 2]);
});

test('a combo ends by waiting, wobbling or crashing', () => {
  for (const end of [(s: Sim) => run(s, T.combo + 0.1), (s: Sim) => trick(s, { flip: 0.86 }), (s: Sim) => trick(s, { flip: 0.5 })]) {
    const sim = new Sim(1);
    sim.mountain.around = () => {};
    sim.mountain.ramp = () => null;
    trick(sim, { spin: 1 });
    expect(sim.combo).toBe(2);
    end(sim);
    expect(sim.combo).toBe(1);
  }
});

test('jump grabs in the air, but only on a new press, and must be let go before landing', () => {
  const air = () => Object.assign(new Sim(1), { state: 'air', z: 6, vz: 0 }) as Sim;
  const sim = air();
  run(sim, 0.4, { jump: true });
  expect(sim.grabbed).toBeGreaterThan(0.3);
  while (sim.state === 'air') sim.step({ ...NONE, jump: true });
  expect(sim.events.at(-1)?.type).toBe('wobble');

  const held = new Sim(1);
  held.step({ ...NONE, jump: true });
  run(held, 0.3, { jump: true });
  expect(held.grabbed).toBe(0);
});

test('jump pressed just before landing hops again instead of spoiling the landing', () => {
  const sim = Object.assign(new Sim(1), { state: 'air', z: 0.05, vz: -1, speed: 14 }) as Sim;
  run(sim, 0.12, { jump: true });
  expect(sim.events.map((e) => e.type)).toEqual(['land', 'jump']);
});

test('a near miss counts once', () => {
  const sim = Object.assign(new Sim(1), { speed: 14 }) as Sim;
  sim.mountain.ramp = () => null;
  sim.mountain.around = (_x, _y, _r, fn) => fn({ id: 'a', kind: 'tree', x: 1.4, y: 5, r: 0.5, h: 3, size: 1, turn: 0 });
  run(sim, 1);
  expect(sim.won.near).toBe(25);
});

test('damaged or edited saves are repaired', () => {
  expect(parse('not json').best).toBe(0);
  expect(parse('null').best).toBe(0);
  expect(parse('{"best":-5,"total":"lots","combo":1e99,"muted":1}')).toMatchObject({ best: 0, total: 0, combo: 1e9, muted: false });
  const s = parse(null);
  expect(record(s, { score: 10, metres: 7, combo: 2, escapes: 0 })).toBe(true);
  expect(record(s, { score: 9, metres: 7, combo: 1, escapes: 1 })).toBe(false);
  expect(parse(JSON.stringify(s))).toMatchObject({ best: 10, total: 14, combo: 2, escapes: 1, runs: 2 });
});
