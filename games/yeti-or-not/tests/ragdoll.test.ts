import * as THREE from 'three';
import { expect, test } from 'vitest';
import type { Skier } from '../src/models';
import { KINDS, Mountain } from '../src/mountain';
import { Ragdoll } from '../src/ragdoll';
import { NONE, Sim } from '../src/sim';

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

test('the body arrives where the player gets up, and is never dragged back uphill', () => {
  for (const speed of [6, 14, 24]) {
    const m = new Mountain(2);
    m.around = () => {};
    const sim = Object.assign(new Sim(2), { y: 300, x: m.route(300), state: 'air', z: 0.001, vz: -1, speed, flip: 3 }) as Sim;
    sim.mountain.around = () => {};
    sim.crowd.step = () => {};
    sim.step(NONE);
    const fall = new Ragdoll(bones(sim.x, sim.y, m.height(sim.x, sim.y)), new THREE.Vector3(0, 6, Math.max(6, sim.speed / 0.72) * 0.75), m);
    let back = 0;
    let furthest = -Infinity;
    const hips = new THREE.Vector3();
    while (sim.state === 'down') {
      for (let k = 0; k < 2; k++) sim.step(NONE);
      fall.step(1 / 60, { x: sim.x, y: sim.y, vx: Math.sin(sim.going) * sim.speed, vy: Math.cos(sim.going) * sim.speed });
      fall.middle(hips);
      furthest = Math.max(furthest, hips.z);
      back = Math.max(back, furthest - hips.z);
    }
    expect(back).toBeLessThan(0.45);
    expect(Math.hypot(hips.x - sim.x, hips.z - sim.y)).toBeLessThan(1.6);
  }
});

test('after hitting a tree you get up beside it, not inside or behind it', () => {
  const sim = Object.assign(new Sim(1), { y: 300, speed: 20 }) as Sim;
  const tree = { id: 't', kind: 'tree', x: sim.x + 0.1, y: 304, r: 0.5, half: 0, h: 3.4, size: 1, turn: 0 } as const;
  sim.mountain.around = (_x, _y, _r, fn) => fn(tree);
  sim.mountain.ramp = () => null;
  sim.crowd.step = () => {};
  let closest = Infinity;
  while (sim.state !== 'down') sim.step(NONE);
  sim.step(NONE);
  while (sim.state === 'down') {
    sim.step(NONE);
    closest = Math.min(closest, Math.hypot(sim.x - tree.x, sim.y - tree.y));
  }
  expect(closest).toBeGreaterThan(0.8);
  expect(Math.abs(sim.x - tree.x)).toBeGreaterThan(0.5);
});

test('hugging, swinging and tripping bodies stay in one piece and end up where the rules say', () => {
  for (const [kind, off] of [['tree', 0.02], ['tree', 0.45], ['lamp', 0.25], ['rock', 0], ['house', 1.5]] as const)
    for (const speed of [9, 22]) {
      const sim = Object.assign(new Sim(1), { y: 300, speed }) as Sim;
      const { r, h } = KINDS[kind];
      const o = { id: 'o', kind, x: sim.x + off, y: 304, r, h, half: 0, size: 1, turn: 0 };
      const m = new Mountain(1);
      m.around = sim.mountain.around = (_x, _y, _r, fn) => fn(o);
      sim.mountain.ramp = () => null;
      sim.crowd.step = () => {};
      while (sim.state !== 'down') sim.step(NONE);
      const who = bones(sim.x, sim.y, m.height(sim.x, sim.y));
      const fall = new Ragdoll(who, new THREE.Vector3(), m, sim.fall!);
      const hips = new THREE.Vector3();
      while (sim.state === 'down') {
        for (let k = 0; k < 2; k++) sim.step(NONE);
        fall.step(1 / 60, { x: sim.x, y: sim.y, vx: Math.sin(sim.going) * sim.speed, vy: Math.cos(sim.going) * sim.speed });
        fall.pose();
        fall.middle(hips);
        expect(who.head.localToWorld(new THREE.Vector3(0, 0.36, 0.05)).distanceTo(hips)).toBeLessThan(1.6);
        expect(hips.y).toBeGreaterThan(m.height(hips.x, hips.z) - 0.1);
      }
      expect(Math.hypot(hips.x - sim.x, hips.z - sim.y), `${kind} ${sim.fall?.how} at ${speed}`).toBeLessThan(3);
    }
});
