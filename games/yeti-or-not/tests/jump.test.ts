import { expect, test } from 'vitest';
import { hill, Jump, ramp, type JumpEvent } from '../src/jump';
import { NONE, STEP, type Input } from '../src/sim';

/** What to press in the air: `t` is seconds since take-off, `left` a guess at the seconds to landing. */
type Plan = (t: number, left: number, j: Jump) => Partial<Input>;
function jump(o: { early?: number | null; tuck?: boolean; air?: Plan } = {}) {
  const { early = 0.03, tuck = true, air = () => ({}) } = o;
  const j = new Jump();
  const seen: JumpEvent[] = [];
  let real = 0;
  let top = 0;
  for (let n = 0; n < 120 * 90 && j.state !== 'done'; n++) {
    let i: Partial<Input> = {};
    if (j.state === 'gate') i = { jump: n > 5 };
    if (j.state === 'run') i = { tuck, jump: early !== null && -j.y / j.speed < early };
    if (j.state === 'air') {
      const fall = -j.vz - j.vy * 0.7;
      i = air(j.since, (-fall + Math.sqrt(fall ** 2 + 2 * 7.5 * j.above)) / 7.5, j);
      real += STEP / j.pace;
      top = Math.max(top, j.above);
    }
    j.step({ ...NONE, ...i });
    seen.push(...j.events.splice(0));
  }
  return { j, seen, real, top, did: seen.flatMap((e) => (e.type === 'did' ? [e.trick] : [])) };
}
const flat: Plan = (t, left) => ({ grab: (t > 0.5 && t < 0.6) || (t > 0.7 && left > 1.1) });

test('a good jump lasts 6 to 8 seconds, and stays in the picture', () => {
  const { j, real, top } = jump();
  expect(real).toBeGreaterThan(6);
  expect(real).toBeLessThan(8);
  expect(top).toBeLessThan(35);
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
  expect(crashed.j.score).toBe(crashed.j.bounced);
  expect(crashed.j.bounced).toBeGreaterThan(50);
});

test('the hill is smooth and the lip stands clear of it', () => {
  expect(ramp(0) - hill(0)).toBeCloseTo(3.5);
  for (let y = -96; y < 0; y++) expect(ramp(y) - hill(y)).toBeGreaterThan(0.8);
  for (let y = 0; y < 400; y++) expect(Math.abs(hill(y + 1) - 2 * hill(y) + hill(y - 1))).toBeLessThan(0.05);
});
