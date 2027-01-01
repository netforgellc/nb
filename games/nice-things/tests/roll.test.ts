import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Market } from '../src/grocery';
import { STUFF } from '../src/room';
import { Rolls } from '../src/roll';
import type { Kind } from '../src/room';

const DT = 1 / 60;
/** Something that rolls off to the right, and where its middle and its top end are after each frame. */
const roll = (kind: Kind, frames: number, steer = (_: number) => ({ x: 3, z: 0 })) => {
  const p = new Market(1).pieces.find((q) => q.kind === kind)!, rolls = new Rolls(), at = new THREE.Vector3(), q = new THREE.Quaternion(), { h } = STUFF[kind], out: { q: THREE.Quaternion; up: THREE.Vector3; middle: THREE.Vector3; at: THREE.Vector3 }[] = [];
  Object.assign(p, { state: 'loose', x: 0, y: 0, z: 0, vx: 3, vz: 0, size: 1 });
  for (let k = 0; k < frames; k++) {
    const v = steer(k);
    p.x += v.x * DT; p.z += v.z * DT;
    expect(rolls.place(p, at, q, DT)).toBe(true);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    out.push({ q: q.clone(), up, middle: at.clone().addScaledVector(up, h / 2), at: at.clone() });
  }
  return { p, rolls, out };
};

describe('rolling', () => {
  it('has cans tip over and roll on their side, across their way', () => {
    const { out } = roll('can', 60);
    for (const o of out.slice(15)) {
      expect(Math.abs(o.up.y)).toBeLessThan(0.01);
      expect(Math.abs(o.up.x)).toBeLessThan(0.01);
      expect(o.middle.y).toBeCloseTo(STUFF.can.r, 3);
    }
  });
  it('leaves a can lying as it stopped', () => {
    const { p, rolls, out } = roll('can', 60), at = new THREE.Vector3(), q = new THREE.Quaternion();
    Object.assign(p, { state: 'still', vx: 0 });
    for (let k = 0; k < 30; k++) rolls.place(p, at, q, DT);
    expect(q.angleTo(out.at(-1)!.q)).toBeLessThan(1e-4);
  });
  it('rolls forwards, as far as it turns', () => {
    for (const kind of ['melon', 'can'] as const) {
      const { out } = roll(kind, 40), a = out[30]!, b = out[31]!;
      // The point on top moves ahead of the middle.
      const top = new THREE.Vector3(0, STUFF[kind].r, 0).applyQuaternion(b.q.clone().multiply(a.q.clone().invert()));
      expect(top.x).toBeGreaterThan(0);
      expect(a.q.angleTo(b.q)).toBeCloseTo((3 * DT) / STUFF[kind].r, 2);
    }
  });
  it('never jumps round when it bounces back or glances off', () => {
    for (const kind of ['melon', 'can'] as const) for (const then of [{ x: -3, z: 0 }, { x: 0, z: 3 }, { x: 2, z: -2 }]) {
      const { out } = roll(kind, 60, (k) => (k < 30 ? { x: 3, z: 0 } : then));
      for (let k = 21; k < 60; k++) expect(out[k]!.q.angleTo(out[k - 1]!.q), `${kind} ${k}`).toBeLessThan(0.9);
    }
  });
  it('leaves what never rolled to stand as it was put', () => {
    const p = new Market(1).pieces.find((q) => q.kind === 'can')!;
    expect(new Rolls().place(p, new THREE.Vector3(), new THREE.Quaternion(), DT)).toBe(false);
  });
});
