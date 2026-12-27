import { expect, test } from 'vitest';
import { hill, judge, Jump, JUMPS, ramp, Round, type JumpEvent } from '../src/jump';
import { NONE, STEP, T, type Input } from '../src/sim';

/** What to press in the air: `t` is seconds since take-off, `left` a guess at the seconds to landing. */
type Plan = (t: number, left: number, j: Jump) => Partial<Input>;
function jump(o: { early?: number | null; tuck?: boolean; air?: Plan; wind?: number } = {}) {
  const { early = 0.03, tuck = true, air = () => ({}) } = o;
  const j = new Jump(o.wind);
  const seen: JumpEvent[] = [];
  let real = 0;
  let fast = 0;
  let top = 0;
  for (let n = 0; n < 120 * 90 && j.state !== 'done'; n++) {
    let i: Partial<Input> = {};
    if (j.state === 'gate') i = { jump: n > 5 };
    if (j.state === 'run') i = { tuck, jump: early !== null && -j.y / j.speed < early };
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
  expect(fast).toBeGreaterThan(T.tuck[1] * 1.3); // faster than anything on the mountain
  expect(real).toBeGreaterThan(6);
  expect(real).toBeLessThan(8);
  expect(top).toBeLessThan(48);
  expect(j.state).toBe('done');
});

test('the nearer the lip you jump, the further you go', () => {
  const far = [0.03, 0.28, 0.6, null].map((early) => jump({ early }).j.metres);
  expect(far).toEqual([...far].sort((a, b) => b - a));
  expect(far[0]).toBeGreaterThan(far[3] + 20);
  expect(jump({ tuck: false }).j.metres).toBeLessThan(far[0] - 10);
});

test('a press long before the lip is forgiven', () => {
  const j = new Jump();
  j.step({ ...NONE, tuck: true });
  while (j.state === 'run' || j.state === 'gate') {
    const left = -j.y / j.speed;
    j.step({ ...NONE, tuck: true, jump: (left > 1.4 && left < 1.6) || left < 0.03 });
  }
  expect(j.timing).toBe(1);
});

test('keys still held from the ramp do no tricks', () => {
  const { j, did } = jump({ air: () => ({ tuck: true, jump: true }) });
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
  expect(crashed.j.base).toBe(crashed.j.bounced);
  expect(crashed.j.bounced).toBeGreaterThan(50);
});

test('the hill is smooth and the lip stands clear of it', () => {
  expect(ramp(0) - hill(0)).toBeCloseTo(3.5);
  for (let y = -96; y < 0; y++) expect(ramp(y) - hill(y)).toBeGreaterThan(0.8);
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
  expect(judge(jump({ air: show, early: 0.3 }).j).cards[2]).toBeLessThanOrEqual(5);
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
  while (j.state !== 'down') j.step({ ...NONE, tuck: true, jump: j.state === 'run' && -j.y / j.speed < 0.03, brake: j.state === 'air' && j.since > 0.3 && j.since < 0.8 });
  j.finish();
  expect(j.bounced).toBe(full.bounced);
});
