import { expect, test } from 'vitest';
import { apart, CLEAR, ice, KINDS, Mountain, WORLD, ZONE, type Kind } from '../src/mountain';
import { NONE, Sim, STEP, T, type Input } from '../src/sim';
import { parse, record, tally, Visits } from '../src/save';
import { fromHash, fromJumpHash, RAMP, toHash, toJumpHash } from '../src/challenge';
import { COUNTS, find, ITEMS, isOpen, next, soFar } from '../src/unlocks';
import { behind, CATCH } from '../src/camp';
import { downTo } from '../src/trailmap';
import { drive, play } from './bot';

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
  // Saves from before this setting existed have it on
  expect(parse('{}').hold).toBe(true);
  expect(parse('{"hold":false}').hold).toBe(false);
  expect(parse('{"muted":true}')).toMatchObject({ effects: 0, music: 0 });
  expect(parse('{"music":7,"effects":"x"}')).toMatchObject({ music: 1, effects: 0.8 });
  // Only what has been earned can be worn.
  expect(parse('{"total":3000,"wear":{"who":"imp","coat":"lime","hat":"nonsense"}}').wear).toEqual({ who: 'girl', coat: 'lime', hat: 'own', ski: 'own', neck: 'own' });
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
  const v = `#c=${WORLD}`;
  for (const bad of ['', '#', '#c=', `${v}.zzzzzzz.1`, `${v}.5.zzzzzz`, `${v}.-5.3`, `${v}.5.3<script>`, `${v}.5`, `#x=${WORLD}.5.3`]) expect(fromHash(bad)).toBeNull();
  expect(fromHash('#c=1.5.3')).toBe('old');
  expect(fromHash('#c=9999.5.3')).toBe('old');
});

test('things open by distance and by doing, nearest first', () => {
  const s = parse(null);
  expect(ITEMS.filter((i) => isOpen(i, s)).map((i) => i.id)).toEqual(['girl', 'boy', 'own', 'own', 'own', 'own']);
  expect(next({ ...s, total: 900 })?.id).toBe('lime');
  const viking = find('hat', 'viking')!;
  expect(isOpen(viking, { ...s, trees: 24 })).toBe(false);
  expect(soFar(viking, { ...s, trees: 24 })).toBe('24 of 25');
  expect(isOpen(viking, { ...s, trees: 25 })).toBe(true);
  expect(soFar(find('coat', 'rain')!, { ...s, total: 2550 })).toBe('2.5 of 4 km');
  const all = { ...s, total: 60000, jumpBest: 3000 };
  for (const k of COUNTS) all[k] = 25;
  expect(next(all)?.id).toBe('cape');
  all.glide = 1000;
  expect(soFar(find('neck', 'medal')!, { ...s, jumpBest: 1234 })).toBe('1,234 of 3,000');
  expect(next(all)).toBeUndefined();
});

test('what was open under the old rules stays open, and counts as seen', () => {
  const s = parse('{"best":16000,"total":21000,"runs":9,"escapes":3,"wear":{"who":"snowman","coat":"candy","hat":"cone","ski":"gold"}}');
  expect(s.wear).toEqual({ who: 'snowman', coat: 'candy', hat: 'cone', ski: 'gold', neck: 'own' });
  expect(s.shown).toEqual(expect.arrayContaining(['who-snowman', 'hat-cone', 'ski-gold', 'hat-propeller']));
  expect(s.shown).not.toContain('ski-bread'); // new, so it gets unwrapped
  expect(s.out).toBe(3);
});

test('what happens in a run is added to the counts', () => {
  const s = parse(null);
  const run = { score: 1, metres: 1, combo: 1, escapes: 2 };
  record(s, run, { ...tally(), trees: 3, flight: 12, out: 2, caught: 1 });
  record(s, run, { ...tally(), trees: 2, flight: 8, caught: 1 });
  expect(parse(JSON.stringify(s))).toMatchObject({ trees: 5, flight: 12, out: 2, caught: 2 });
  expect(parse('{"shown":["hat-viking","<b>",7],"tried":"x"}')).toMatchObject({ shown: ['hat-viking'] });
});

/** Skis straight at something standing `off` metres to the right of the line. */
function into(kind: Kind, off: number, speed = 20): Sim {
  const sim = alone(300);
  const { r, h, half = 0 } = KINDS[kind];
  const o = { id: 'o', kind, x: sim.x + off, y: 301.5, r, h, half, size: 1, turn: 0 };
  sim.mountain.around = (_x, _y, _r, fn) => fn(o);
  sim.mountain.ramp = () => null;
  sim.crowd.step = () => {};
  sim.speed = speed;
  sim.events = [];
  for (let k = 0; k < 200 && !sim.events.some((e) => e.type === 'crash' || e.type === 'twirl' || e.type === 'clip'); k++) sim.step(NONE);
  return sim;
}
/** Until back on the skis. Gives the furthest point reached. */
function sit(sim: Sim): number {
  while (sim.state === 'down') sim.step(NONE);
  return sim.y;
}

test('head-on stops you dead, and only a lamp post swings you round', () => {
  for (const kind of ['tree', 'lamp', 'column', 'spire'] as const) {
    const reach = KINDS[kind].r + 0.3;
    const dead = into(kind, 0.1 * reach);
    expect(['splat', 'bounce']).toContain(dead.fall?.how);
    expect(sit(dead)).toBeLessThan(303);
    const clip = into(kind, 0.55 * reach);
    if (kind === 'lamp') {
      expect(clip.fall?.how).toBe('whip');
      expect(sit(clip)).toBeGreaterThan(308);
    } else expect(clip.twirl?.hard).toBeGreaterThan(0.3);
  }
});

test('a harder clip leaves less time, costs more speed and throws you further, but can be saved', () => {
  const at = [0.85, 0.65, 0.45].map((off) => {
    const go = () => into('tree', off * (KINDS.tree.r + 0.3));
    const { speed, twirl } = go();
    const saved = go();
    run(saved, 0.3); // a moment of surprise
    run(saved, 0.9, { left: true });
    expect(saved.state).toBe('ski');
    const lost = go();
    while (lost.state === 'ski') lost.step(NONE);
    expect(lost.fall?.how).toBe('glance');
    const y = lost.y;
    return { speed, limit: twirl!.limit, flew: sit(lost) - y };
  });
  for (const i of [1, 2]) {
    expect(at[i].limit).toBeLessThan(at[i - 1].limit);
    expect(at[i].speed).toBeLessThan(at[i - 1].speed);
    expect(at[i].flew).toBeGreaterThan(at[i - 1].flew);
  }
});

test('low things trip you, and faster means further, for a few points', () => {
  const far = [10, 15, 20].map((v) => {
    const sim = into('rock', 0, v);
    expect(sim.fall?.how).toBe('trip');
    sit(sim);
    expect(sim.combo).toBe(1);
    return { y: sim.y, points: sim.won.falls };
  });
  expect(far[1].y).toBeGreaterThan(far[0].y + 4);
  expect(far[2].y).toBeGreaterThan(far[1].y + 4);
  expect(far[2].points).toBeGreaterThan(far[0].points);
  expect(far[2].points).toBeLessThan(150);
});

test('a light clip spins you, and only steering against it saves you', () => {
  const edge = 0.9 * (KINDS.tree.r + 0.3);
  for (const [off, save, wrong] of [[edge, 'left', 'right'], [-edge, 'right', 'left']] as const) {
    const go = (keys: Partial<typeof NONE>) => {
      const sim = into('tree', off);
      expect(sim.twirl).not.toBeNull();
      run(sim, 1.3, keys);
      return sim.state;
    };
    expect(go({ [save]: true })).toBe('ski');
    expect(go({ [wrong]: true })).toBe('down');
    expect(go({})).toBe('down');
    const mouse = into('tree', off);
    run(mouse, 0.6, { aim: save === 'left' ? -1 : 1 });
    expect(mouse.twirl?.saved ?? true).toBe(true);
  }
});

test('small trees snap and only slow you down', () => {
  const sim = into('sapling', 0);
  expect(sim.state).toBe('ski');
  expect(sim.speed).toBeLessThan(17);
  expect(sim.clipped.has('o')).toBe(true);
});

test('being thrown far never shakes off the yeti', () => {
  const gained = (kind: Kind, off: number) => {
    const sim = into(kind, off);
    Object.assign(sim.yeti, { state: 'hunt', x: sim.x, y: sim.y - 28, speed: 21, cool: 99 });
    const before = sim.gap;
    while (sim.state === 'down') sim.step(NONE);
    return before - sim.gap;
  };
  const tree = gained('tree', 0);
  for (const g of [gained('rock', 0), gained('lamp', 0.25)]) expect(Math.abs(g - tree)).toBeLessThan(5);
});

test('other people run into things too', () => {
  const sim = new Sim(1, 300);
  const o = { id: 'o', kind: 'tree' as const, x: 0, y: 330, r: 0.5, h: 3.4, half: 0, size: 1, turn: 0 };
  sim.mountain.around = (x, y, r, fn) => Math.hypot(x - o.x, y - o.y) < r + 2 && fn(o);
  sim.crowd.people = [{ id: 'a', who: 'boarder', x: 0.1, y: 329.4, z: 0, vz: 0, dir: 0, speed: 11, time: 0, own: 6, push: [0, 0], mood: 'calm' }];
  run(sim, 0.2);
  expect(sim.crowd.people[0].mood).toBe('down');
  expect(sim.crowd.people[0].knock?.into).toBe(o);
});

test('ski jump links are their own kind, checked just as carefully', () => {
  for (const c of [{ seed: 0, score: 0 }, { seed: 4294967295, score: 98765 }]) {
    expect(fromJumpHash(toJumpHash(c))).toEqual(c);
    expect(fromHash(toJumpHash(c))).toBeNull();
    expect(fromJumpHash(toHash(c))).toBeNull();
  }
  for (const bad of ['', '#j=', `#j=${RAMP}.zzzzzzz.1`, `#j=${RAMP}.5.3<script>`, `#j=${RAMP}.5`]) expect(fromJumpHash(bad)).toBeNull();
  expect(fromJumpHash('#j=9999.5.3')).toBe('old');
});

test('each stage keeps its own record, over all laps', () => {
  const v = new Visits();
  v.hunt();
  v.escape();
  v.gate(1, 3000);
  v.hunt();
  v.gate(2, 7000); // points count for the stage they were made in
  v.gate(3, 7500);
  v.gate(4, 9000);
  v.hunt();
  v.caught(9400);
  const s = parse(null);
  record(s, { score: 9400, metres: 7300, combo: 2, escapes: 1 }, tally(), v);
  expect(s.stages).toEqual([{ best: 3000, out: 1, caught: 1 }, { best: 4000, out: 0, caught: 0 }, { best: 500, out: 0, caught: 0 }, { best: 1500, out: 0, caught: 0 }]);
  const again = new Visits();
  again.caught(3500);
  record(s, { score: 3500, metres: 900, combo: 1, escapes: 0 }, tally(), again);
  expect(s.stages[0]).toEqual({ best: 3500, out: 1, caught: 2 });
  expect(parse(JSON.stringify(s)).stages).toEqual(s.stages);
});

test('stage records add up in real runs', () => {
  let out = 0;
  for (const seed of seeds.slice(0, 8)) {
    const sim = new Sim(seed);
    const v = new Visits();
    while (sim.time < 400 && sim.state !== 'caught') {
      sim.step(drive(sim, { tuck: true, tricks: true }));
      for (const e of sim.events.splice(0)) {
        if (e.type === 'hunt') v.hunt();
        else if (e.type === 'escape') v.escape();
        else if (e.type === 'gate') v.gate(e.level, sim.score);
        else if (e.type === 'caught') v.caught(sim.score);
      }
    }
    expect(v.stages.reduce((n, s) => n + s.out, 0)).toBe(sim.escapes);
    expect(v.stages.reduce((n, s) => n + s.caught, 0)).toBe(sim.state === 'caught' ? 1 : 0);
    if (sim.state === 'caught' && sim.level < 4) expect(v.stages.reduce((n, s) => n + s.best, 0)).toBe(sim.score);
    // An escape at the gate belongs to the stage he was hunting in.
    v.stages.forEach((s, i) => i > sim.level && expect(s.out).toBe(0));
    out += sim.escapes;
  }
  expect(out).toBeGreaterThan(4);
});

test('damaged stage records are repaired', () => {
  const none = { best: 0, out: 0, caught: 0 };
  for (const stages of [undefined, null, 'x', {}, [null, 5], [{ best: -4, out: 'a', caught: null }]]) expect(parse(JSON.stringify({ stages })).stages).toEqual([none, none, none, none]);
  expect(parse(JSON.stringify({ stages: [{ best: 12.7, out: 2 }, {}, {}, {}, { best: 9 }] })).stages).toEqual([{ best: 12, out: 2, caught: 0 }, none, none, none]);
  const [a, b] = [parse(null), parse(null)];
  a.stages[0].best = 5;
  expect(b.stages[0].best).toBe(0);
});

test('the flag moves steadily down the trail map, once per lap', () => {
  const down = Array.from({ length: 73 }, (_, i) => downTo(Math.min(i * 100, 7199)));
  down.forEach((z, i) => i && expect(z).toBeGreaterThan(down[i - 1]));
  expect(downTo(ZONE)).toBeCloseTo(-14);
  expect(downTo(ZONE * 3)).toBeCloseTo(18);
});

test('the picture of the skier catches up after the START sign without ever sliding back', () => {
  expect(behind(0)).toBe(1);
  expect(behind(CATCH)).toBe(0);
  for (const keys of [{}, { tuck: true }, { brake: true }]) {
    const sim = new Sim(5);
    let last = -7.6;
    let hit = 0;
    while (sim.time < CATCH + 0.5) {
      sim.step({ ...NONE, ...keys });
      const y = sim.y - 7.6 * behind(sim.time);
      expect(y).toBeGreaterThanOrEqual(last);
      if (!hit && y > -2.45) hit = sim.time;
      last = y;
    }
    // Through the sign in under a second, whatever you do, and before anything can be hit
    expect(hit).toBeGreaterThan(0.4);
    expect(hit).toBeLessThan(1);
    expect(sim.y).toBeLessThan(28);
  }
});

test('a run that is stopped at the lodge keeps its points, and nobody caught anybody', () => {
  const v = new Visits();
  v.gate(1, 2000);
  v.stop(2600);
  const s = parse(null);
  record(s, { score: 2600, metres: 2000, combo: 1, escapes: 0 }, tally(), v);
  expect([s.best, s.runs, s.caught]).toEqual([2600, 1, 0]);
  expect(s.stages.map((a) => [a.best, a.caught])).toEqual([[2000, 0], [600, 0], [0, 0], [0, 0]]);
});
