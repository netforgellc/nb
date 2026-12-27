import { expect, test } from 'vitest';
import { hill, judge, Jump, JUMPS, ramp, Round, steep, type JumpEvent } from '../src/jump';
import { NONE, STEP, T, type Input } from '../src/sim';

/** What to press in the air: `t` is seconds since take-off, `left` a guess at the seconds to landing. */
type Plan = (t: number, left: number, j: Jump) => Partial<Input>;
function jump(o: { early?: number | null; tuck?: boolean; air?: Plan; wind?: number; sway?: number; hold?: number; balance?: boolean } = {}) {
  const { early = 0.1, tuck = true, air = () => ({}), hold = -42, balance = true } = o;
  const j = new Jump(o.wind, o.sway);
  const seen: JumpEvent[] = [];
  let real = 0;
  let fast = 0;
  let top = 0;
  for (let n = 0; n < 120 * 90 && j.state !== 'done'; n++) {
    let i: Partial<Input> = {};
    if (j.state === 'gate') i = { jump: n > 5 };
    // Holds from `hold` metres before the edge, and lets go `early` seconds before it
    if (j.state === 'run') i = { tuck, jump: early !== null && j.y > hold && -j.y / j.speed > early, left: balance && j.lean > 0.06, right: balance && j.lean < -0.06 };
    if (j.state === 'air') {
      fast ||= j.speed;
      const fall = -j.vz - j.vy * 0.627;
      i = air(j.since, (-fall + Math.sqrt(fall ** 2 + 2 * 7.5 * j.above)) / 7.5, j);
      real += STEP;
      top = Math.max(top, j.above);
    }
    j.step({ ...NONE, ...i });
    seen.push(...j.events.splice(0));
  }
  return { j, seen, real, top, fast, did: seen.flatMap((e) => (e.type === 'did' ? [e.trick] : [])) };
}
const flat: Plan = (t, left) => ({ grab: (t > 0.5 && t < 0.6) || (t > 0.7 && left > 1.1) });

test('a good jump lasts 6 to 8 seconds, and stays in the picture', () => {
  const { j, real, top, fast } = jump();
  expect(fast).toBeGreaterThan(T.tuck[1] * 1.2); // faster than anything on the mountain
  expect(real).toBeGreaterThan(6);
  expect(real).toBeLessThan(8);
  expect(top).toBeLessThan(48);
  expect(j.state).toBe('done');
});

test('letting go on the table is best: sooner, later or never costs distance', () => {
  const far = [0.1, 0.35, 0.5, null].map((early) => jump({ early }).j.metres);
  expect(far).toEqual([...far].sort((a, b) => b - a));
  expect(far[0]).toBeGreaterThan(far[3] * 1.6);
  expect(jump({ early: 0.18 }).j.power).toBeGreaterThan(0.97); // the whole table is good
  expect(jump({ tuck: false }).j.metres).toBeLessThan(far[0] - 10);
  const why = (o: object) => jump(o).seen.flatMap((e) => (e.type === 'off' ? [e.why] : []))[0];
  expect([why({}), why({ early: 0.5 }), why({ early: null }), why({ early: -1 }), why({ hold: -8 }), why({ hold: -100 })]).toEqual(['perfect', 'early', 'none', 'late', 'weak', 'tired']);
});

test('letting go long before the edge is forgiven', () => {
  const j = new Jump();
  j.step({ ...NONE, tuck: true });
  while (j.state === 'run' || j.state === 'gate') j.step({ ...NONE, tuck: true, left: j.lean > 0.06, right: j.lean < -0.06, jump: (j.y > -100 && j.y < -90) || (j.y > -40 && -j.y / j.speed > 0.1) });
  expect(j.power).toBeGreaterThan(0.95);
});

test('nobody stays upright by doing nothing, but small corrections are enough', () => {
  const lean = (balance: boolean) => Array.from({ length: 40 }, (_, sway) => { const j = new Jump(0, sway + 1); while (j.state !== 'air') j.step({ ...NONE, tuck: j.state === 'run' || j.time > 0.1, left: balance && j.lean > 0.06, right: balance && j.lean < -0.06 }); return Math.abs(j.lean); });
  expect(lean(false).filter((l) => l > 0.5).length).toBeGreaterThan(24);
  expect(Math.max(...lean(true))).toBeLessThan(0.2);
});

test('a bad take-off tips you over, and there are no tricks until you are steady', () => {
  const messy = jump({ early: 0.5, air: (t) => ({ brake: t < 1 }) });
  expect(messy.seen.some((e) => e.type === 'tip')).toBe(true);
  expect(messy.did).toEqual([]);
  // Push the other way and it takes half a second or so
  const j = new Jump();
  Object.assign(j, { state: 'air', y: 30, h: 40, vy: 27, tip: 0.8 });
  let n = 0;
  while (j.tip && n++ < 400) j.step({ ...NONE, left: true });
  expect(n * STEP).toBeLessThan(0.6);
  expect(j.spin).toBe(0);
  for (let k = 0; k < 60; k++) j.step({ ...NONE, left: true });
  expect(j.spin).toBe(0); // still the same push
});

test('keys still held from the ramp do no tricks', () => {
  const { j, did } = jump({ early: -1, air: () => ({ tuck: true, jump: true }) });
  expect(did).toEqual([]);
  expect(j.flip).toBe(0);
});

test('a grab keeps the turn you had, and the push picks which grab', () => {
  const { did, j } = jump({ air: (t) => (t > 0.5 && t < 1 ? { brake: true } : t > 1 && t < 2.3 ? { grab: true, left: true } : {}) });
  expect(did).toContain('Method');
  expect(did.filter((d) => d === 'Backflip').length).toBeGreaterThanOrEqual(1);
  expect(j.tally.spins).toBe(0); // pushing left picked the grab, and did not spin
  const still = jump({ air: (t) => (t > 1 && t < 2 ? { grab: true, tuck: true } : {}) });
  expect(still.did).toEqual(['Nose grab']);
  expect(still.j.flip).toBe(0);
});

test('whole turns are counted once each, either way round', () => {
  const { did, seen } = jump({ air: (t) => (t > 0.3 && t < 0.3 + (2 * Math.PI) / 6.3 * 3 ? { brake: true } : {}) });
  expect(did).toEqual(['Backflip', 'Backflip', 'Backflip']);
  expect(seen.some((e) => e.type === 'land')).toBe(true);
  // Rocking to and fro is not a trick
  expect(jump({ air: (t) => (t < 4 ? { [Math.floor(t * 3) % 2 ? 'left' : 'right']: true } : {}) }).did).toEqual([]);
});

test('a double tap stretches out: further, but not if you forget your feet', () => {
  const plain = jump();
  const far = jump({ air: flat });
  expect(far.did).toEqual(['Superman']);
  expect(far.j.metres).toBeGreaterThan(plain.j.metres + 15);
  expect(far.seen.some((e) => e.type === 'land')).toBe(true);
  const forgot = jump({ air: (t) => ({ grab: (t > 0.5 && t < 0.6) || t > 0.7 }) });
  expect(forgot.seen.some((e) => e.type === 'crash')).toBe(true);
  // Two separate grabs are not a double tap
  expect(jump({ air: (t) => ({ grab: (t > 0.5 && t < 0.9) || (t > 1.1 && t < 1.5) }) }).did).not.toContain('Superman');
});

test('a crash goes all the way down the hill, and earns only its bounces', () => {
  const crashed = jump({ air: (t) => ({ brake: t > 0.3 && t < 0.8 }) });
  expect(crashed.seen.some((e) => e.type === 'crash')).toBe(true);
  expect(crashed.j.y).toBeGreaterThan(290);
  expect(crashed.j.base).toBe(Math.round(crashed.j.bounced / 4));
  expect(jump({ early: null, balance: false }).j.base).toBeLessThan(jump().j.base); // falling off the end is no way to win
  expect(crashed.j.bounced).toBeGreaterThan(50);
});

test('the hill is smooth and the lip stands clear of it', () => {
  expect(ramp(0) - hill(0)).toBeCloseTo(3);
  expect(steep(-1, 'ramp') * 57.3).toBeCloseTo(11.25, 1); // Planica's table
  expect(steep(-80, 'ramp') * 57.3).toBeCloseTo(35, 0);
  for (let y = -118; y < 0; y++) expect(ramp(y) - hill(y)).toBeGreaterThan(0.8);
  for (let y = 0; y < 400; y++) expect(Math.abs(hill(y + 1) - 2 * hill(y) + hill(y - 1))).toBeLessThan(0.05);
});

/** Flips, a spin, grabs and Superman, then feet down in time. */
const show: Plan = (t, left) =>
  t < 1.2 ? { brake: t > 0.2 } : t < 2.1 ? { right: true } : t < 2.7 ? { grab: true, left: true } : t < 3.3 ? { grab: true, brake: true } : t < 3.6 ? {} : t < 3.7 ? { grab: true } : t < 3.8 ? {} : { grab: left > 1.3 };

test('wind changes how far you go, and only that', () => {
  const [against, still, behind] = [-3, 0, 3].map((wind) => jump({ wind }));
  expect(behind.j.metres).toBeGreaterThan(still.j.metres + 8);
  expect(against.j.metres).toBeLessThan(still.j.metres - 8);
  expect(behind.fast).toBe(against.fast);
});

test('a mixed jump beats doing one thing all the way', () => {
  const total = (air: Plan) => { const { j } = jump({ air }); return j.base + judge(j).bonus; };
  const mixed = total(show);
  expect(mixed).toBeGreaterThan(total(flat) * 1.5);
  expect(mixed).toBeGreaterThan(total((t) => ({ brake: t > 0.2 && t < 0.2 + ((2 * Math.PI) / 6.3) * 5 })) * 1.3);
});

test('the yeti gives 5 at most, unless it is perfect', () => {
  const plain = judge(jump().j);
  expect(plain.cards[2]).toBe(2);
  expect(judge(jump({ air: flat }).j).cards[2]).toBeLessThanOrEqual(5);
  const { j } = jump({ air: show });
  expect(judge(j)).toMatchObject({ cards: [10, 10, 10], perfect: true });
  expect(judge(j).bonus).toBe(Math.round(j.base / 2)); // never more than half
  expect(judge(jump({ air: show, early: 0.32 }).j).cards[2]).toBeLessThanOrEqual(5);
  expect(judge(j, [j.tricks.names.join()]).cards[0]).toBe(8); // seen it before
});

test('a round is three jumps, the best one counts, and a seed repeats it', () => {
  const r = new Round(7);
  expect(new Round(7).winds).toEqual(r.winds);
  expect(r.winds).toHaveLength(JUMPS);
  const scores: number[] = [];
  do {
    Object.assign(r, { jump: jump({ air: scores.length === 1 ? show : () => ({}) }).j });
    r.mark();
    scores.push(r.done.at(-1)!.score);
  } while (r.next());
  expect(scores).toHaveLength(3);
  expect(r.best).toBe(scores[1]);
});

test('skipping the end of a crash still counts every bounce', () => {
  const full = jump({ air: (t) => ({ brake: t > 0.3 && t < 0.8 }) }).j;
  const j = new Jump();
  while (j.state !== 'down') j.step({ ...NONE, tuck: true, left: j.state === 'run' && j.lean > 0.06, right: j.state === 'run' && j.lean < -0.06, jump: j.state === 'run' && j.y > -42 && -j.y / j.speed > 0.1, brake: j.state === 'air' && j.since > 0.3 && j.since < 0.8 });
  j.finish();
  expect(j.bounced).toBe(full.bounced);
});
