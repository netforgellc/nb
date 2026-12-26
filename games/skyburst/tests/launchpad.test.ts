import { describe, expect, it } from 'vitest';
import { floorAt, SHED } from '../src/land';
import { AIM, aimOf, barrowReach, blocked, cleanYard, FALLEN, forecast, freshYard, LEANS, MOST_TUBES, MOUTH, mouthOf, randomShell, STACK, tips } from '../src/launchpad';
import { blank, CLASSICS, clean, describe as nameOf, recognise, stars, toShell } from '../src/recipe';
import { fly, random } from '../src/sim';

const peony = CLASSICS[0];

describe('aiming', () => {
  it('leans out over the lake when you face it, and the other way when you turn round', () => {
    expect(aimOf(0, 0.5)[2]).toBeLessThan(0);
    expect(aimOf(Math.PI, 0.5)[2]).toBeGreaterThan(0);
    expect(aimOf(Math.PI / 2, 0.5)[0]).toBeLessThan(0);
    for (const l of LEANS) expect(Math.hypot(...aimOf(1.1, l.angle))).toBeCloseTo(1);
  });
  it('sends every classic somewhere sensible from the first tube', () => {
    for (const c of CLASSICS) expect(forecast(toShell(c), MOUTH, AIM).when).toBe('top');
  });
  it('gives the bench and the launch the same answer', () => {
    const d = toShell(peony);
    const [x, , z] = forecast(d).points[40];
    const at = fly(d, MOUTH, AIM, 3).bursts[0].at;
    expect(at[0]).toBeCloseTo(x);
    expect(at[2]).toBeCloseTo(z);
  });
});

describe('things going wrong', () => {
  it('tips over when leaning too far, or when heavy and leaning a lot', () => {
    const heavy = { ...blank('h'), size: 2, outer: stars(0), middle: stars(1), core: stars(2) };
    expect(tips(peony, 2)).toBe(false);
    expect(tips(peony, 3)).toBe(false);
    expect(tips(heavy, 3)).toBe(true);
    expect(tips(peony, 4)).toBe(true);
  });
  it('bursts a fallen tube\'s shell low down', () => {
    const aim = aimOf(0, FALLEN);
    const f = forecast(toShell(peony), mouthOf(2.5, 8, aim), aim);
    expect(['falling', 'top']).toContain(f.when);
    expect(f.height).toBeLessThan(15);
  });
  it('drops a shell without burst powder and never bursts it', () => {
    const r = { ...blank('d'), burst: 0, outer: stars(0) };
    expect(nameOf(r)).toBe('Dud');
    expect(recognise(r)).toEqual([]);
    expect(forecast(toShell(r)).when).toBe('dud');
    const f = fly(toShell(r), [0, 0, 0], [0, 1, 0], 1, () => 0.5);
    expect(f.bursts).toEqual([]);
    expect(f.lands).not.toBeNull();
  });
});

describe('placing', () => {
  it('allows open grass and the dock, but not water, the shed, or on top of something', () => {
    const yard = freshYard();
    expect(blocked(6, 10, yard)).toBeNull();
    expect(blocked(-7, -10, yard)).toBeNull();
    expect(blocked(6, -8, yard)).not.toBeNull();
    expect(blocked(SHED.x, SHED.z, yard)).not.toBeNull();
    expect(blocked(yard.tubes[0].x + 0.4, yard.tubes[0].z, yard)).not.toBeNull();
    expect(blocked(yard.barrow.x, yard.barrow.z, yard)).not.toBeNull();
  });
  it('keeps the spare tubes where you can reach them', () => {
    expect(floorAt(STACK.x, STACK.z)).not.toBeNull();
    expect(blocked(STACK.x, STACK.z, freshYard())).toMatch(/stack/);
  });
  it('never pushes the wheelbarrow through a wall', () => {
    for (let yaw = 0; yaw < 6.3; yaw += 0.2) {
      const d = barrowReach(SHED.x, SHED.z, yaw);
      expect(floorAt(SHED.x - Math.sin(yaw) * d, SHED.z - Math.cos(yaw) * d)).not.toBeNull();
    }
  });
  it('fits the wheelbarrow through the shed door', () => {
    for (let z = SHED.z; z > SHED.z - 6; z -= 0.1) expect(barrowReach(SHED.door, z, 0)).toBeGreaterThan(1);
  });
});

describe('a saved yard', () => {
  it('comes back the same', () => {
    const yard = freshYard();
    expect(cleanYard(JSON.parse(JSON.stringify(yard)))).toEqual(yard);
  });
  it('drops anything broken', () => {
    for (const bad of [null, 4, 'x', []]) expect(cleanYard(bad)).toEqual(freshYard());
    const y = cleanYard({ barrow: { x: 1e9, z: 'a', load: [null, 3, peony] }, tubes: [null, {}, { x: 2, z: 9, yaw: 0, lean: 77, shell: peony }, { x: 2, z: -400, yaw: 0, shell: peony }] });
    expect(y.barrow.load).toHaveLength(1);
    expect(y.barrow.x).toBe(freshYard().barrow.x);
    expect(y.tubes).toHaveLength(1);
    expect(y.tubes[0].lean).toBe(2);
  });
});

describe('empty tubes', () => {
  it('never number more than ten', () => {
    const tube = { x: 6, z: 10, yaw: 1, lean: 1, shell: null, spent: false };
    expect(cleanYard({ tubes: Array(30).fill(tube) }).tubes).toHaveLength(MOST_TUBES);
  });
  it('are saved, and are never marked as fired', () => {
    const tube = { x: 6, z: 10, yaw: 1, lean: 1, shell: null, spent: true };
    expect(cleanYard({ tubes: [tube] }).tubes).toEqual([{ ...tube, spent: false }]);
  });
});

describe('random shells', () => {
  const rnd = random(5);
  it('always open high in the sky', () => {
    for (let i = 0; i < 400; i++) {
      const r = randomShell('r', false, rnd);
      const f = forecast(toShell(r));
      expect(f.when).toBe('top');
      expect(f.height).toBeGreaterThan(45);
      expect(r.outer).not.toBeNull();
      expect(clean(r)).toEqual(r);
    }
  });
  it('go wrong in every way when it is chaos', () => {
    const seen = new Set(Array.from({ length: 400 }, () => forecast(toShell(randomShell('r', true, rnd))).when));
    for (const w of ['rising', 'top', 'falling', 'lake', 'dud']) expect(seen).toContain(w);
  });
});
