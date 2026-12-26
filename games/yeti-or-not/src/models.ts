// The Blender models, made by tools/models.py. Load them once, before anything is drawn.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type Who = 'girl' | 'boy';

/** For scenery, and slightly shiny for the characters. */
export const flat = new THREE.MeshLambertMaterial({ vertexColors: true });
const toy = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
const lamp = new THREE.MeshBasicMaterial({ vertexColors: true });

interface Part {
  geometry: THREE.BufferGeometry;
  glows: boolean;
}
const kit = new Map<string, Part[]>();

/**
 * The file keeps its numbers small: positions as whole numbers, colors as square roots. This turns them back,
 * once, so that everything else can treat the shapes as ordinary ones.
 */
function unpack(g: THREE.BufferGeometry, m: THREE.Matrix4): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry();
  const n = g.attributes.position.count;
  for (const name of ['position', 'normal', 'color']) {
    const from = g.attributes[name];
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) [a[i * 3], a[i * 3 + 1], a[i * 3 + 2]] = [from.getX(i), from.getY(i), from.getZ(i)];
    if (name === 'color') for (let i = 0; i < a.length; i++) a[i] *= a[i];
    out.setAttribute(name, new THREE.BufferAttribute(a, 3));
  }
  out.setIndex(g.index);
  return out.applyMatrix4(m);
}

export async function loadModels(): Promise<void> {
  const file = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models.glb`);
  file.scene.updateMatrixWorld(true);
  for (const o of file.scene.children) {
    const parts: Part[] = [];
    o.traverse((m) => {
      if (m instanceof THREE.Mesh) parts.push({ geometry: unpack(m.geometry, m.matrixWorld), glows: (m.material as THREE.Material).name === 'glow' });
    });
    kit.set(o.name, parts);
  }
}

const partsOf = (name: string): Part[] => {
  const p = kit.get(name);
  if (!p) throw new Error(`No model called ${name}`);
  return p;
};
/** The shape of a model in a single piece, for drawing many copies at once. */
export const shape = (name: string): THREE.BufferGeometry => partsOf(name)[0].geometry;

export function model(name: string, look: THREE.Material = flat): THREE.Group {
  const g = new THREE.Group();
  for (const p of partsOf(name)) {
    const m = new THREE.Mesh(p.geometry, p.glows ? lamp : look);
    m.castShadow = true;
    m.receiveShadow = look === flat;
    g.add(m);
  }
  return g;
}

/** Hangs a part on another at a joint. */
function joint(on: THREE.Object3D, name: string, x: number, y: number, z: number): THREE.Group {
  const g = model(name, toy);
  g.position.set(x, y, z);
  on.add(g);
  return g;
}

const THIGH = 0.4;
const SHIN = 0.47;
const DOWN = new THREE.Vector3(0, -1, 0);

export interface Leg {
  thigh: THREE.Object3D;
  shin: THREE.Object3D;
  ski: THREE.Object3D;
}
export interface Skier {
  root: THREE.Group;
  /** Turns around the hips, for flips and leaning. */
  body: THREE.Group;
  top: THREE.Object3D;
  head: THREE.Object3D;
  tail: THREE.Object3D;
  /** Left on the screen first. */
  arms: THREE.Object3D[];
  legs: Leg[];
}

export function makeSkier(who: Who): Skier {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const top = joint(body, `${who}_top`, 0, 0, 0);
  const legs = [-1, 1].map((s) => {
    const thigh = joint(body, `${who}_thigh`, s * 0.13, -0.08, 0);
    return { thigh, shin: joint(thigh, `${who}_shin`, 0, -THIGH, 0), ski: joint(body, `${who}_ski`, s * 0.18, -0.95, 0) };
  });
  return {
    root,
    body,
    top,
    head: joint(top, `${who}_head`, 0, 0.5, 0.05),
    tail: joint(top, `${who}_tail`, 0.09, 0.53, -0.1),
    arms: [joint(top, `${who}_arm_l`, -0.25, 0.36, 0.05), joint(top, `${who}_arm_r`, 0.25, 0.36, 0.05)],
    legs,
  };
}

const reach = new THREE.Vector3();
const bend = new THREE.Quaternion();
const X = new THREE.Vector3(1, 0, 0);
/** Bends a knee so that the boot stands on its ski, wherever the hips and the ski are. */
export function stand({ thigh, shin, ski }: Leg): void {
  reach.set(0, 0.03, 0).applyQuaternion(ski.quaternion).add(ski.position).sub(thigh.position);
  const d = THREE.MathUtils.clamp(reach.length(), 0.25, THIGH + SHIN - 0.01);
  const hip = Math.acos((THIGH ** 2 + d * d - SHIN ** 2) / (2 * THIGH * d));
  const knee = Math.acos((THIGH ** 2 + SHIN ** 2 - d * d) / (2 * THIGH * SHIN));
  thigh.quaternion.setFromUnitVectors(DOWN, reach.normalize()).multiply(bend.setFromAxisAngle(X, -hip));
  shin.rotation.x = Math.PI - knee;
}

export interface Yeti {
  root: THREE.Group;
  head: THREE.Object3D;
  jaw: THREE.Object3D;
  arms: THREE.Object3D[];
  legs: THREE.Object3D[];
}

export function makeYeti(): Yeti {
  const root = new THREE.Group();
  joint(root, 'yeti_body', 0, 0, 0);
  const head = joint(root, 'yeti_head', 0, 2.5, 0.28);
  return {
    root,
    head,
    jaw: joint(head, 'yeti_jaw', 0, 0.1, 0.27),
    arms: [joint(root, 'yeti_arm_l', -0.72, 2.2, 0.05), joint(root, 'yeti_arm_r', 0.72, 2.2, 0.05)],
    legs: [joint(root, 'yeti_leg_l', -0.42, 1.05, 0), joint(root, 'yeti_leg_r', 0.42, 1.05, 0)],
  };
}

// ---------- shapes too simple for Blender ----------
type V = [number, number, number];
function paint(g: THREE.BufferGeometry, color: number, at: V, rot: V, scale: V = [1, 1, 1]): THREE.BufferGeometry {
  g = g.toNonIndexed().applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...scale)));
  g.deleteAttribute('uv');
  const c = new THREE.Color(color);
  const a = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) c.toArray(a, i);
  return g.setAttribute('color', new THREE.BufferAttribute(a, 3));
}
/** One big footprint, pointing downhill. */
export const footprint = mergeGeometries([
  paint(new THREE.CircleGeometry(1, 16), 0x8fafe0, [0, 0, 0], [-Math.PI / 2, 0, 0], [0.4, 0.62, 1]),
  ...[-1, 0, 1].map((i) => paint(new THREE.CircleGeometry(1, 10), 0x8fafe0, [i * 0.28, 0, 0.72 - Math.abs(i) * 0.1], [-Math.PI / 2, 0, 0], [0.13, 0.2, 1])),
]);
export const bird = mergeGeometries(
  [0, -1, 1].map((s) => paint(new THREE.BoxGeometry(s ? 0.55 : 0.12, s ? 0.04 : 0.1, s ? 0.2 : 0.4), 0x22263a, [s * 0.28, s ? 0.1 : 0, 0], [0, 0, s * 0.35])),
);
