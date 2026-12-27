import { expect, test } from 'vitest';
import { apart, CLEAR, ice, KINDS, Mountain, ZONE, type Kind } from '../src/mountain';
import { NONE, Sim, STEP, T, type Input } from '../src/sim';
import { parse, record } from '../src/save';
import { fromHash, toHash } from '../src/challenge';
import { ITEMS, isOpen, next } from '../src/unlocks';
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
    for (let y = 0; y < ZONE * 5; y += 1)
      m.around(m.route(y), y, 4, (o) => {
        tightest = Math.min(tightest, apart(o, m.route(y), y) - o.r);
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
  sim.crowd.step = () => {};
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
  for (const seed of seeds) expect(play(seed, { tuck: false, tricks: false, seconds: 400 }).sim.state).toBe('caught');
}, 30000);

test('tucking and tricks usually beat the first hunt', () => {
  const won = seeds.filter((s) => play(s, { tuck: true, tricks: true, seconds: 400 }).sim.escapes === 1);
  expect(won.length).toBeGreaterThan(seeds.length * 0.7);
}, 30000);

test('even the hardest hunt can be beaten', () => {
  let won = 0;
  for (const seed of seeds) {
    const { sim } = play(seed, { tuck: true, tricks: true, seconds: 400, hunts: 1, start: 12 });
    if (sim.escapes === 1) won++;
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
  sim.mountain.around = (_x, _y, _r, fn) => fn({ id: 'a', kind: 'tree', x: 1.4, y: 5, r: 0.5, half: 0, h: 3, size: 1, turn: 0 });
  run(sim, 1);
  expect(sim.won.near).toBe(25);
});

test('damaged or edited saves are repaired', () => {
  expect(parse('not json').best).toBe(0);
  expect(parse('null').best).toBe(0);
  expect(parse('{"best":-5,"total":"lots","combo":1e99,"muted":1}')).toMatchObject({ best: 0, total: 0, combo: 1e9 });
  expect(parse('{"muted":true}')).toMatchObject({ effects: 0, music: 0 });
  expect(parse('{"music":7,"effects":"x"}')).toMatchObject({ music: 1, effects: 0.8 });
  // Only what has been earned can be worn.
  expect(parse('{"total":3000,"wear":{"who":"imp","coat":"lime","hat":"nonsense"}}').wear).toEqual({ who: 'girl', coat: 'lime', hat: 'own', ski: 'own' });
  const s = parse(null);
  expect(record(s, { score: 10, metres: 7, combo: 2, escapes: 0 })).toBe(true);
  expect(record(s, { score: 9, metres: 7, combo: 1, escapes: 1 })).toBe(false);
  expect(parse(JSON.stringify(s))).toMatchObject({ best: 10, total: 14, combo: 2, escapes: 1, runs: 2 });
});

/** A skier on an empty slope, at a given place. */
function alone(y: number): Sim {
  const sim = Object.assign(new Sim(1, y), { speed: 16 }) as Sim;
  sim.mountain.around = () => {};
  sim.crowd.step = () => {};
  return sim;
}

test('every zone has its own things in it, and the gate line is open', () => {
  const m = new Mountain(4);
  const seen = [0, 1, 2, 3].map(() => new Set<Kind>());
  for (let cy = 0; cy < (ZONE * 4) / 40; cy++) for (let cx = -2; cx < 2; cx++) for (const o of m.cell(cx, cy)) seen[Math.floor(o.y / ZONE)].add(o.kind);
  expect([...seen[0]].sort()).toEqual(['rock', 'sapling', 'tree']);
  for (const k of ['house', 'fence', 'flag', 'lamp', 'snowman'] as const) expect(seen[1]).toContain(k);
  for (const k of ['hut', 'block', 'column', 'wall'] as const) expect(seen[2]).toContain(k);
  expect(seen[3]).toContain('spire');
});

test('ice is slippery: turning takes hold more slowly', () => {
  const slip = (y: number) => {
    const sim = alone(y);
    sim.mountain.ramp = () => null;
    run(sim, 0.3, { right: true });
    return sim.heading - sim.going;
  };
  expect(ice(ZONE * 2 + 300)).toBe(1);
  expect(slip(ZONE * 2 + 300)).toBeGreaterThan(slip(300) * 1.5);
});

test('passing a gate ends the hunt and sets up a harder one', () => {
  const sim = alone(ZONE - 30);
  Object.assign(sim.yeti, { state: 'hunt', x: sim.x, y: sim.y - 20, speed: 10 });
  const before = sim.yetiSpeed;
  run(sim, 3, { tuck: true });
  expect(sim.events.map((e) => e.type)).toEqual(expect.arrayContaining(['escape', 'gate']));
  expect(sim.yetiSpeed).toBeGreaterThan(before);
  expect(sim.nextHunt).toBeGreaterThan(ZONE);
  expect(sim.nextHunt).toBeLessThan(ZONE * 2);
});

test('a drop throws you into the air', () => {
  const sim = alone(ZONE * 3 + 200);
  let row = Math.floor(sim.y / 40);
  while (sim.mountain.ramp(row)?.kind !== 'drop') row++;
  sim.y = sim.mountain.ramp(row)!.y - 2;
  sim.x = sim.mountain.centre(sim.y);
  sim.going = sim.heading = 0;
  run(sim, 0.25);
  expect(sim.state).toBe('air');
  expect(sim.z).toBeGreaterThan(2);
  run(sim, 2.5);
  expect(sim.state).toBe('ski');
});

test('a roof is a ramp from behind and a wall from the side', () => {
  const m = new Mountain(1);
  let row = ZONE / 40;
  while (m.ramp(row)?.kind !== 'roof') row++;
  const r = m.ramp(row)!;
  const up = alone(r.y - r.length - 3);
  up.x = r.x;
  run(up, 0.75);
  expect(up.events.map((e) => e.type)).toContain('ramp');
  const side = alone(r.y - 1.5);
  Object.assign(side, { x: r.x - r.half - 1, heading: 1.3, going: 1.3 });
  run(side, 0.3, { aim: 1.3 });
  expect(side.state).toBe('down');
});

test('flags and snowmen only make you wobble, once', () => {
  expect(KINDS.flag.soft && KINDS.snowman.soft).toBe(true);
  const sim = alone(300);
  const x = sim.x;
  sim.mountain.ramp = () => null;
  sim.mountain.around = (_x, _y, _r, fn) => fn({ id: 's', kind: 'snowman', x, y: 303, r: 0.5, half: 0, h: 1.8, size: 1, turn: 0 });
  run(sim, 0.8);
  expect(sim.state).toBe('ski');
  expect(sim.events.filter((e) => e.type === 'clip').length).toBe(1);
});

test('hitting a beginner takes you both down, and a dog is always fine', () => {
  for (const who of ['beginner', 'dog'] as const) {
    const sim = alone(300);
    sim.mountain.ramp = () => null;
    sim.crowd.people = [{ id: 'p', who, x: sim.x, y: 303, z: 0, vz: 0, dir: 0, speed: 0, mood: 'calm', time: 0, own: 0, push: [0, 0] }];
    run(sim, 0.4);
    expect(sim.state).toBe('down');
    expect(sim.crowd.people[0].mood).toBe(who === 'dog' ? 'calm' : 'down');
  }
});

test('the same skiing meets the same crowd', () => {
  const at = () => {
    const sim = new Sim(9, ZONE + 5);
    run(sim, 12);
    return JSON.stringify([sim.x, sim.y, sim.crowd.people]);
  };
  expect(at()).toBe(at());
});

test('the yeti bowls over people in his way, but not dogs', () => {
  const sim = alone(300);
  sim.mountain.ramp = () => null;
  Object.assign(sim.yeti, { state: 'hunt', x: sim.x, y: 280, speed: 21, cool: 9 });
  const at = { x: sim.x, y: 284, z: 0, vz: 0, dir: 0, speed: 0, time: 0, own: 0, push: [0, 0] as [number, number], mood: 'scared' as const };
  sim.crowd.people = [{ ...at, id: 'a', who: 'boarder' }, { ...at, id: 'b', who: 'dog' }];
  run(sim, 0.4, { tuck: true });
  expect(sim.crowd.people.map((p) => p.mood)).toEqual(['down', 'scared']);
  expect(sim.crowd.people[0].push[1]).toBeGreaterThan(10);
});

test('challenge links survive the trip, and bad ones are refused', () => {
  for (const c of [{ seed: 0, score: 0 }, { seed: 4294967295, score: 98765 }, { seed: 12345, score: 5 }]) expect(fromHash(toHash(c))).toEqual(c);
  for (const bad of ['', '#', '#c=', '#c=1.zzzzzzz.1', '#c=1.5.zzzzzz', '#c=1.-5.3', '#c=1.5.3<script>', '#c=1.5', '#x=1.5.3']) expect(fromHash(bad)).toBeNull();
  expect(fromHash('#c=9999.5.3')).toBe('old');
});

test('things open with distance and score, nearest first', () => {
  const none = { total: 0, best: 0 };
  expect(ITEMS.filter((i) => isOpen(i, none)).map((i) => i.id)).toEqual(['girl', 'boy', 'own', 'own', 'own']);
  expect(next({ total: 1900, best: 0 })?.id).toBe('lime');
  expect(isOpen(ITEMS.find((i) => i.id === 'penguin')!, { total: 25000, best: 0 })).toBe(true);
  expect(next({ total: 1e9, best: 1e9 })).toBeUndefined();
});
