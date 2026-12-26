// Simple stand-in shapes for the test slope. The real models come later, from Blender.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

type V = [number, number, number];
export const C = {
  snow: 0xf4f7ff, pine: 0x2f8f6b, pine2: 0x3fa97c, trunk: 0x8a5a3c, rock: 0x8c93a8, fur: 0xa9cbe8, face: 0x4c86c6,
  jacket: 0xff4b3e, pants: 0x2b3a67, skin: 0xffc9a0, yellow: 0xffd23f, dark: 0x22263a, scarf: 0x35c4c4, metal: 0x5d6b85,
};

const mat = new THREE.MeshLambertMaterial({ vertexColors: true });

function paint(g: THREE.BufferGeometry, color: number, at: V, rot: V = [0, 0, 0], scale: V = [1, 1, 1]): THREE.BufferGeometry {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot));
  g = g.index ? g.toNonIndexed() : g;
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...at), q, new THREE.Vector3(...scale)));
  g.deleteAttribute('uv');
  const c = new THREE.Color(color);
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  return g.setAttribute('color', new THREE.BufferAttribute(a, 3));
}
const ball = (c: number, at: V, r: V) => paint(new THREE.SphereGeometry(1, 14, 10), c, at, [0, 0, 0], r);
const box = (c: number, at: V, s: V, rot?: V) => paint(new THREE.BoxGeometry(...s), c, at, rot);
const cone = (c: number, y: number, r: number, h: number, top = 0) => paint(new THREE.CylinderGeometry(top, r, h, 12), c, [0, y + h / 2, 0]);
function limb(c: number, a: V, b: V, r: number): THREE.BufferGeometry {
  const from = new THREE.Vector3(...a);
  const d = new THREE.Vector3(...b).sub(from);
  const g = new THREE.CapsuleGeometry(r, d.length(), 4, 10);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
  return paint(g, c, from.addScaledVector(d, 0.5).toArray());
}
const solid = (...parts: THREE.BufferGeometry[]) => {
  const m = new THREE.Mesh(mergeGeometries(parts), mat);
  m.castShadow = true;
  return m;
};

export const shapes = {
  tree: mergeGeometries([
    cone(C.trunk, 0, 0.2, 0.9, 0.18),
    ...[0, 1, 2].flatMap((i) => [
      cone(i % 2 ? C.pine : C.pine2, 0.6 + i * 1.0, 1.25 - i * 0.32, 1.7 - i * 0.2, 0.1),
      cone(C.snow, 1.3 + i * 1.0, 0.78 - i * 0.2, 1.02 - i * 0.1, 0.06),
    ]),
  ]),
  sapling: mergeGeometries([cone(C.trunk, 0, 0.07, 0.3, 0.07), cone(C.pine2, 0.2, 0.48, 0.95), cone(C.snow, 0.7, 0.24, 0.48)]),
  rock: mergeGeometries([
    paint(new THREE.IcosahedronGeometry(1, 0), C.rock, [0, 0.2, 0], [0.4, 0.3, 0], [0.95, 0.62, 0.8]),
    paint(new THREE.IcosahedronGeometry(1, 1), C.snow, [0, 0.55, 0], [0, 0, 0], [0.6, 0.24, 0.5]),
  ]),
  ramp: (() => {
    const stripes = [0xff4b3e, 0xffa53f, 0xffe04d, 0x46c979, 0x3f8cff];
    // Faces downhill (+z): low at the back, high at the lip.
    return mergeGeometries([
      ...stripes.map((c, i) => box(c, [(i - 2) * 0.68, 0.55, -1.7], [0.68, 0.16, 3.6], [-0.32, 0, 0])),
      box(C.snow, [0, 0.45, -0.25], [3.3, 0.95, 0.4]),
    ]);
  })(),
};
/** One big footprint, pointing downhill. */
export const footprint = mergeGeometries([
  paint(new THREE.CircleGeometry(1, 16), 0x9ab6e0, [0, 0, 0], [-Math.PI / 2, 0, 0], [0.4, 0.62, 1]),
  ...[-1, 0, 1].map((i) => paint(new THREE.CircleGeometry(1, 10), 0x9ab6e0, [i * 0.28, 0, 0.72 - Math.abs(i) * 0.1], [-Math.PI / 2, 0, 0], [0.13, 0.2, 1])),
]);
export const fallenSign = mergeGeometries([
  box(C.trunk, [0, 0.25, 0], [0.14, 0.14, 2.2], [-0.12, 0.5, 0]),
  box(C.yellow, [-0.5, 0.42, -0.95], [1.3, 0.1, 1.0], [-0.1, 0.5, 0.25]),
]);
export const bird = mergeGeometries([box(C.dark, [0, 0, 0], [0.12, 0.1, 0.4]), box(C.dark, [-0.28, 0.1, 0], [0.55, 0.04, 0.2], [0, 0, -0.35]), box(C.dark, [0.28, 0.1, 0], [0.55, 0.04, 0.2], [0, 0, 0.35])]);

export const shapeMat = mat;

export interface Skier {
  root: THREE.Group;
  /** Turns around the middle of the body, for flips and leaning. */
  body: THREE.Group;
  top: THREE.Object3D;
  skis: THREE.Object3D[];
}

export function makeSkier(): Skier {
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.95;
  root.add(body);
  const low = solid(
    ...[-1, 1].flatMap((s) => [
      box(C.dark, [s * 0.19, -0.75, 0], [0.22, 0.26, 0.38]),
      limb(C.pants, [s * 0.19, -0.65, 0], [s * 0.21, -0.36, 0.24], 0.12),
      limb(C.pants, [s * 0.21, -0.36, 0.24], [s * 0.12, -0.08, -0.12], 0.15),
    ]),
  );
  const top = solid(
    limb(C.jacket, [0, 0, -0.1], [0, 0.38, 0.1], 0.27),
    limb(C.scarf, [0, 0.5, 0.05], [0, 0.56, 0.1], 0.15),
    limb(C.scarf, [0.05, 0.52, -0.05], [0.2, 0.42, -0.5], 0.07),
    ball(C.skin, [0, 0.86, 0.17], [0.27, 0.27, 0.27]),
    ball(C.yellow, [0, 0.93, 0.12], [0.31, 0.29, 0.32]),
    ball(C.dark, [0, 0.87, 0.36], [0.22, 0.1, 0.13]),
    ...[-1, 1].flatMap((s) => [
      limb(C.jacket, [s * 0.27, 0.36, 0.08], [s * 0.52, 0.15, 0.2], 0.1),
      limb(C.jacket, [s * 0.52, 0.15, 0.2], [s * 0.47, 0.14, 0.52], 0.09),
      ball(C.dark, [s * 0.47, 0.14, 0.6], [0.12, 0.12, 0.12]),
      limb(C.metal, [s * 0.47, 0.18, 0.6], [s * 0.72, -0.5, -0.5], 0.02),
    ]),
  );
  body.add(low, top);
  const skis = [-1, 1].map((s) => {
    const ski = solid(box(C.yellow, [0, 0, 0.1], [0.17, 0.06, 2]), box(C.yellow, [0, 0.07, 1.2], [0.17, 0.06, 0.34], [-0.5, 0, 0]));
    ski.position.set(s * 0.19, -0.9, 0);
    body.add(ski);
    return ski;
  });
  return { root, body, top, skis };
}

export interface Yeti {
  root: THREE.Group;
  arms: THREE.Object3D[];
  legs: THREE.Object3D[];
}

export function makeYeti(): Yeti {
  const root = new THREE.Group();
  root.add(
    solid(
      ball(C.fur, [0, 1.65, 0], [0.86, 1.02, 0.7]), ball(C.fur, [0, 2.1, 0.12], [0.82, 0.62, 0.62]), ball(C.fur, [0, 2.82, 0.36], [0.52, 0.54, 0.48]),
      ball(C.face, [0, 2.8, 0.68], [0.37, 0.38, 0.2]), ball(C.dark, [0, 2.63, 0.84], [0.25, 0.17, 0.1]),
      ...[-1, 1].flatMap((s) => [
        ball(0xffffff, [s * 0.15, 2.97, 0.84], [0.105, 0.115, 0.07]), ball(C.dark, [s * 0.13, 2.96, 0.91], [0.045, 0.05, 0.03]),
        box(0xffffff, [s * 0.1, 2.74, 0.93], [0.08, 0.12, 0.05]), limb(C.dark, [s * 0.32, 3.2, 0.33], [s * 0.5, 3.48, 0.36], 0.06),
      ]),
    ),
  );
  const part = (x: number, y: number, ...g: THREE.BufferGeometry[]) => {
    const o = solid(...g);
    o.position.set(x, y, 0);
    root.add(o);
    return o;
  };
  const arms = [-1, 1].map((s) =>
    part(s * 0.7, 2.25, limb(C.fur, [0, 0, 0], [s * 0.6, 0.25, 0.15], 0.28), limb(C.fur, [s * 0.6, 0.25, 0.15], [s * 0.66, 1.0, 0.5], 0.25), ball(C.face, [s * 0.66, 1.25, 0.6], [0.28, 0.28, 0.22])),
  );
  const legs = [-1, 1].map((s) => part(s * 0.42, 1.05, limb(C.fur, [0, 0, 0], [s * 0.06, -0.75, 0], 0.31), ball(C.face, [s * 0.06, -0.9, 0.15], [0.28, 0.17, 0.44])));
  return { root, arms, legs };
}
