import * as THREE from 'three';
import { expect, test } from 'vitest';
import type { Skier } from '../src/models';
import { Mountain } from '../src/mountain';
import { Ragdoll } from '../src/ragdoll';

/** A skier made of joints only, with nothing to draw. */
function bones(x: number, y: number, up: number): Skier {
  const at = (on: THREE.Object3D, ...p: [number, number, number]) => {
    const o = new THREE.Group();
    o.position.set(...p);
    on.add(o);
    return o;
  };
  const root = new THREE.Group();
  root.position.set(x, up, y);
  const body = at(root, 0, 0.95, 0);
  const top = at(body, 0, 0, 0);
  const legs = [-1, 1].map((s) => {
    const thigh = at(body, s * 0.13, -0.08, 0);
    return { thigh, shin: at(thigh, 0, -0.4, 0), ski: at(body, s * 0.18, -0.95, 0) };
  });
  return { root, body, top, legs, head: at(top, 0, 0.5, 0.05), tail: at(top, 0, 0.5, -0.1), arms: [at(top, -0.25, 0.36, 0.05), at(top, 0.25, 0.36, 0.05)] };
}

test('a falling body stays in one piece, above the snow, and comes to rest', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const m = new Mountain(seed);
    const [y, x] = [400 + seed * 900, m.centre(400 + seed * 900)];
    const who = bones(x, y, m.height(x, y));
    const fall = new Ragdoll(who, new THREE.Vector3(3, 8, 18), m);
    let last = new THREE.Vector3();
    for (let t = 0; t < 6; t += 1 / 60) {
      last = fall.middle(new THREE.Vector3());
      fall.step(1 / 60);
      fall.pose();
      const hips = fall.middle(new THREE.Vector3());
      const head = who.head.localToWorld(new THREE.Vector3(0, 0.36, 0.05));
      expect(head.distanceTo(hips)).toBeLessThan(1.4);
      expect(hips.y).toBeGreaterThan(m.height(hips.x, hips.z) - 0.1);
    }
    expect(fall.middle(new THREE.Vector3()).distanceTo(last)).toBeLessThan(0.03);
  }
});

test('the player ends up close to where they get up', () => {
  const m = new Mountain(2);
  const [x, y] = [m.route(300), 300];
  const fall = new Ragdoll(bones(x, y, m.height(x, y)), new THREE.Vector3(2, 8, 13), m);
  for (let t = 0; t < 2; t += 1 / 60) fall.step(1 / 60, { x, y: y + 3 });
  const hips = fall.middle(new THREE.Vector3());
  expect(Math.hypot(hips.x - x, hips.z - y - 3)).toBeLessThan(2.5);
});
