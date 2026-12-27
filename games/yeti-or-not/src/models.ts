// The Blender models, made by tools/models.py. Load them once, before anything is drawn.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

import { find, type Item, type Slot } from './unlocks';

export type Wear = Record<Slot, string>;

/** For scenery, and slightly shiny for the characters. */
export const flat = new THREE.MeshLambertMaterial({ vertexColors: true });
export const toy = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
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
/** The shapes of a model, for drawing many copies at once: a plain one, and one more if parts of it glow. */
export const shapes = (name: string) => partsOf(name).map((p) => ({ geometry: p.geometry, look: p.glows ? lamp : flat }));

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

/** The same shapes with one color swapped for another. Shadows baked into the color are kept. */
function dye(g: THREE.Object3D, from: number, to: number): void {
  const [a, b] = [new THREE.Color(from), new THREE.Color(to)];
  const long = a.r ** 2 + a.g ** 2 + a.b ** 2;
  g.traverse((m) => {
    if (!(m instanceof THREE.Mesh)) return;
    m.geometry = m.geometry.clone();
    const c = (m.geometry.attributes.color as THREE.BufferAttribute).clone();
    for (let i = 0; i < c.count; i++) {
      const [x, y, z] = [c.getX(i), c.getY(i), c.getZ(i)];
      const k = (x * a.r + y * a.g + z * a.b) / long;
      if (k > 0.12 && Math.hypot(x - k * a.r, y - k * a.g, z - k * a.b) < 0.1 * k * Math.sqrt(long)) c.setXYZ(i, k * b.r, k * b.g, k * b.b);
    }
    m.geometry.setAttribute('color', c);
  });
}

/** Parts a character doesn't have of its own come from the boy. */
const own = (who: string, part: string) => (kit.has(`${who}_${part}`) ? `${who}_${part}` : `boy_${part}`);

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
  /** Turns on top of the propeller hat. */
  blades?: THREE.Object3D;
  /** Streams out behind. Call `flutter` every frame. */
  cape?: Cape;
  /** A snowman's head isn't fixed on very well. */
  loose?: boolean;
}

const COATS: Record<string, number> = { girl: 0x14b8b0, boy: 0xff4b3e };
const SKIS: Record<string, number> = { girl: 0xff7ab0 };
/** Where a hat sits above the neck, and its size. */
const HATS: Record<string, [number, number]> = { girl: [0.66, 1.05], boy: [0.64, 1.05], penguin: [0.49, 0.85], snowman: [0.46, 0.8], hotdog: [0.44, 0.72], imp: [0.53, 0.95] };

const TEAL = 0x35c4c4;
/** Where the neck is on each: its height, how far to the back and to the front, and how wide the shoulders are. */
const NECKS: Record<string, [number, number, number, number]> = { girl: [0.5, -0.24, 0.27, 1], boy: [0.5, -0.24, 0.27, 1], penguin: [0.42, -0.3, 0.36, 1.05], snowman: [0.42, -0.32, 0.36, 1.05], hotdog: [0.42, -0.3, 0.32, 1], imp: [0.46, -0.32, 0.36, 1.1] };

/** A piece of cloth. The top edge stays put and the rest follows the wind, in waves that grow towards the hem. */
const [ACROSS, DOWNWARD, LENGTH] = [8, 10, 1.05];
export class Cape {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
  constructor(private wide = 1) {
    const g = new THREE.PlaneGeometry(1, 1, ACROSS, DOWNWARD);
    const c = new Float32Array(g.attributes.position.count * 3);
    // Red with a gold hem and a star in the middle
    for (let i = 0; i < c.length / 3; i++) new THREE.Color(Math.floor(i / (ACROSS + 1)) >= DOWNWARD ? 0xffc21f : 0xd8262f).toArray(c, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    this.mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide }));
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.flow(0, 0, 0);
  }
  /** `lift` 0 hangs straight down and 1 streams straight out behind. `wind` 0 to 1 sets how much it flaps. */
  flow(time: number, lift: number, wind: number): void {
    const p = this.mesh.geometry.attributes.position as THREE.BufferAttribute;
    const step = LENGTH / DOWNWARD;
    let [y, z] = [0, 0];
    for (let j = 0; j <= DOWNWARD; j++) {
      const t = j / DOWNWARD;
      const angle = lift * 1.5 * Math.min(1, 0.55 + t) + Math.sin(time * 11 - t * 5.5) * (0.1 + wind * 0.4) * t;
      if (j) {
        y -= Math.cos(angle) * step;
        z -= Math.sin(angle) * step;
      }
      const half = this.wide * (0.23 + 0.24 * t ** 0.7);
      for (let i = 0; i <= ACROSS; i++) {
        const s = (i / ACROSS) * 2 - 1;
        // Round the shoulders at the top, folds further down
        const fold = Math.cos(s * 7) * 0.035 * t + Math.sin(time * 13 + s * 3 - t * 4) * 0.045 * wind * t;
        const round = s * s * 0.13 * (1 - t);
        p.setXYZ(j * (ACROSS + 1) + i, s * half, y + fold * Math.sin(angle), z + round - fold * Math.cos(angle));
      }
    }
    p.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }
}

/** Puts something round the neck of whoever it is. */
function wearNeck(k: Skier, who: string, id: string): void {
  const [y, back, front, wide] = NECKS[who] ?? NECKS.boy;
  if (id === 'cape') {
    k.cape = new Cape(wide);
    k.cape.mesh.position.set(0, y, back);
    k.top.add(k.cape.mesh);
  } else if (id === 'medal') joint(k.top, 'medal', 0, y - 0.02, front).scale.setScalar(1.15);
}

function reski(o: THREE.Object3D, who: string, item: Item): void {
  if (item.shape) o.clear().add(...model(item.shape, toy).children);
  else if (item.color) dye(o, SKIS[who] ?? 0xffd23f, item.color);
}

/** Everyone but the girl and boy is the wrong shape for a jacket, and wears a scarf. */
export const wearsScarf = (who: string): boolean => !COATS[who];

/** Something to wear, as it hangs, stands or lies in the wardrobe. */
export function makeThing(item: Item, who: string): THREE.Group {
  const g = new THREE.Group();
  if (item.slot === 'neck') {
    if (item.id === 'medal') g.add(model('medal', toy));
    else {
      const cape = new Cape(0.62);
      cape.mesh.rotation.y = Math.PI; // the outside towards you
      g.add(cape.mesh);
    }
  } else if (item.slot === 'hat') {
    g.add(model(`hat_${item.id}`, toy));
    if (item.id === 'propeller') joint(g, 'hat_blades', 0, 0.3, 0);
  } else if (item.slot === 'ski') {
    for (const s of [-1, 1]) {
      const ski = joint(g, own(who, 'ski'), s * 0.115, 0, 0);
      reski(ski, who, item);
    }
  } else if (wearsScarf(who)) {
    g.add(model('hang_scarf', toy));
    if (item.color) dye(g, TEAL, item.color);
  } else {
    g.add(model(`hang_${item.shape ?? 'coat'}`, toy));
    if (!item.shape) dye(g, 0xff4b3e, item.color ?? COATS[who]);
  }
  return g;
}

export function makeSkier(who: string, wear?: Wear): Skier {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const cut = COATS[who] && wear && find('coat', wear.coat)?.shape;
  const [upper, armL, armR] = ['top', 'arm_l', 'arm_r'].map((p) => (cut ? `${cut}_${p}` : own(who, p)));
  const top = joint(body, upper, 0, 0, 0);
  // Under the jacket. The raincoat is longer, so it sits lower. The others are solid all the way down.
  if (COATS[who]) joint(top, own(who, 'seat'), 0, cut === 'rain' ? -0.1 : 0, 0).scale.setScalar(cut === 'rain' ? 1.18 : 1);
  const legs = [-1, 1].map((s) => {
    const thigh = joint(body, own(who, 'thigh'), s * 0.13, -0.08, 0);
    return { thigh, shin: joint(thigh, own(who, 'shin'), 0, -THIGH, 0), ski: joint(body, own(who, 'ski'), s * 0.18, -0.95, 0) };
  });
  const k: Skier = {
    root,
    body,
    top,
    loose: who === 'snowman',
    head: joint(top, own(who, 'head'), 0, 0.5, 0.05),
    tail: joint(top, own(who, 'tail'), 0.09, 0.53, -0.1),
    arms: [joint(top, armL, -0.25, 0.36, 0.05), joint(top, armR, 0.25, 0.36, 0.05)],
    legs,
  };
  if (!wear) return k;
  const [coat, ski] = [find('coat', wear.coat)?.color, find('ski', wear.ski)];
  if (cut) {
    if (who === 'girl') dye(top, TEAL, 0xffb52e); // her own scarf over it
  } else if (coat) {
    // Those without a jacket wear the color as a scarf.
    if (COATS[who]) for (const o of [top, ...k.arms]) dye(o, COATS[who], coat);
    else for (const o of [top, k.tail]) dye(o, TEAL, coat);
  }
  if (ski) for (const l of legs) reski(l.ski, who, ski);
  wearNeck(k, who, wear.neck);
  if (wear.hat !== 'own') {
    const [y, size] = HATS[who] ?? [0.6, 1];
    const hat = joint(k.head, `hat_${wear.hat}`, 0, y, 0.02);
    hat.name = 'hat';
    hat.scale.setScalar(size);
    if (wear.hat === 'propeller') k.blades = joint(hat, 'hat_blades', 0, 0.3, 0);
  }
  return k;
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
  shin.rotation.set(Math.PI - knee, 0, 0); // all three, or it keeps the twist of the last fall
}

/** Someone else's body, for falling over: a snowboarder has one board in place of two skis. */
export function makeFaller(who: 'amy' | 'max'): Skier {
  const k = makeSkier(who);
  if (who === 'max') {
    const [one, two] = k.legs;
    one.ski.clear();
    one.ski.add(model('board', toy));
    two.ski.visible = false;
  }
  k.legs.forEach(stand);
  return k;
}

/** Melts a posed skier into one shape, which is much cheaper to draw than twenty moving parts. */
function freeze(root: THREE.Object3D): THREE.BufferGeometry {
  root.updateMatrixWorld(true);
  const parts: THREE.BufferGeometry[] = [];
  root.traverse((m) => {
    if (m instanceof THREE.Mesh && m.visible) parts.push((m.geometry as THREE.BufferGeometry).clone().applyMatrix4(m.matrixWorld));
  });
  return mergeGeometries(parts);
}

/** Knees together, tips together, arms out, hoping for the best. */
export function beginnerShape(): THREE.BufferGeometry {
  const k = makeSkier('amy');
  k.body.position.y = 0.8;
  k.top.rotation.x = 0.35;
  k.head.rotation.x = -0.3;
  k.tail.rotation.x = -1.2;
  k.arms.forEach((a, i) => a.rotation.set(-0.2, 0, (i ? 1 : -1) * 0.95));
  k.legs.forEach((leg, i) => {
    const s = i ? 1 : -1;
    leg.ski.position.set(s * 0.4, -0.8, 0);
    leg.ski.rotation.y = -s * 0.34;
    stand(leg);
  });
  return freeze(k.root);
}

export function boarderShape(): THREE.BufferGeometry {
  const k = makeSkier('max');
  k.root.rotation.y = Math.PI / 2;
  k.body.position.y = 0.78;
  k.top.rotation.x = 0.3;
  k.head.rotation.set(-0.15, -1.35, 0);
  k.tail.rotation.set(-0.3, Math.PI / 2, 0);
  k.arms.forEach((a, i) => a.rotation.set(-0.4, 0, (i ? 1 : -1) * 0.75));
  k.legs.forEach((leg, i) => {
    leg.ski.position.set((i ? 1 : -1) * 0.34, -0.74, 0);
    stand(leg);
    leg.ski.visible = false;
    leg.ski.traverse((m) => (m.visible = false));
  });
  const all = new THREE.Group();
  all.add(k.root, model('board', toy));
  return freeze(all);
}

export interface Dog {
  root: THREE.Group;
  head: THREE.Object3D;
  tail: THREE.Object3D;
  legs: THREE.Object3D[];
}
export function makeDog(): Dog {
  const root = new THREE.Group();
  joint(root, 'dog_body', 0, 0, 0);
  return {
    root,
    head: joint(root, 'dog_head', 0, 0.72, 0.36),
    tail: joint(root, 'dog_tail', 0, 0.6, -0.42),
    legs: [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([x, z]) => joint(root, 'dog_leg', x * 0.12, 0.4, z * 0.25)),
  };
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
