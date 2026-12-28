// The Blender models, made by tools/models.py, and the materials they are made of. Load them once before drawing.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { file } from './files';
import { dims } from './shade';
import { find, type Look } from './unlocks';

/** Toys are glossy, real parts are matt or metal, and what glows ignores the light. */
export const LOOKS: Record<string, THREE.Material> = {
  toy: dims(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.24, envMapIntensity: 0.9 })),
  metal: dims(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.5, envMapIntensity: 2.6 })),
  matt: dims(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.68, envMapIntensity: 0.55 })),
  glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
  /** Each robot and each pot has its own copy in its own color. */
  paint: dims(new THREE.MeshStandardMaterial({ vertexColors: true, color: '#ffb01f', roughness: 0.24, envMapIntensity: 0.9 })),
  /** Fur, and other things that visitors bring along. */
  soft: dims(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, envMapIntensity: 0.7 })),
  glass: dims(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.1, metalness: 0.2, envMapIntensity: 2 })),
};

export interface Piece { geometry: THREE.BufferGeometry; look: string }
const kit = new Map<string, Piece[]>();

/** The file stores positions as whole numbers and colors as square roots. This turns them back, once. */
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
  // visitors.glb is copied out of the other games by tools/borrow.py.
  for (const name of ['models', 'visitors']) {
    const loaded = await new GLTFLoader().loadAsync(file(`${name}.glb`));
    loaded.scene.updateMatrixWorld(true);
    for (const o of loaded.scene.children) {
      const pieces: Piece[] = [];
      o.traverse((m) => {
        if (m instanceof THREE.Mesh) pieces.push({ geometry: unpack(m.geometry, m.matrixWorld), look: (m.material as THREE.Material).name });
      });
      kit.set(o.name, pieces);
    }
  }
}

export function pieces(name: string): Piece[] {
  const p = kit.get(name);
  if (!p) throw new Error(`No model called ${name}`);
  return p;
}

/** Frees what was made for one board. What the models share stays. */
export function release(root: THREE.Object3D): void {
  const shared = new Set<unknown>([...Object.values(LOOKS), ...[...kit.values()].flat().map((p) => p.geometry)]);
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    if (o instanceof THREE.InstancedMesh) o.dispose();
    if (!shared.has(o.geometry)) o.geometry.dispose();
    const mat = o.material as THREE.MeshBasicMaterial;
    if (shared.has(mat)) return;
    mat.map?.dispose();
    mat.dispose();
  });
}

export function model(name: string): THREE.Group {
  const g = new THREE.Group();
  for (const p of pieces(name)) {
    const m = new THREE.Mesh(p.geometry, LOOKS[p.look]);
    m.castShadow = p.look !== 'glow';
    m.receiveShadow = true;
    g.add(m);
  }
  return g;
}

/** A dark workshop with one warm window and a cool strip. Only seen as reflections on glossy things. */
export function reflections(renderer: THREE.WebGLRenderer): THREE.Texture {
  const room = new THREE.Scene();
  room.background = new THREE.Color('#0a1220');
  const lamp = (color: string, bright: number, w: number, h: number, at: [number, number, number]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(bright), side: THREE.DoubleSide }));
    m.position.set(...at);
    m.lookAt(0, 0, 0);
    room.add(m);
  };
  lamp('#ffe6c0', 9, 7, 5, [-8, 8, 3]);
  lamp('#7fb6ff', 4, 3, 9, [9, 4, -5]);
  lamp('#bfffe0', 1.6, 14, 3, [0, 5, 11]);
  const pm = new THREE.PMREMGenerator(renderer);
  const t = pm.fromScene(room, 0.03).texture;
  pm.dispose();
  return t;
}

function drawn(w: number, h: number): [THREE.CanvasTexture, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  [c.width, c.height] = [w, h];
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return [t, c.getContext('2d')!];
}

// ---------- the robot ----------
export type Mood = 'calm' | 'happy' | 'alarmed' | 'dizzy' | 'tired';
const TILT = (14 * Math.PI) / 180;

const BODY: Record<string, string> = { mower: 'mower_body', plow: 'plow_body', cart: 'cart_body' };
const HEAD: Record<string, string> = { toaster: 'toaster_head', plow: 'plow_head', cart: 'cart_head' };
/** Sets the color of everything painted in a model. */
export function coat(o: THREE.Object3D, id: string, was?: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const mat = was ?? dims((LOOKS.paint as THREE.MeshStandardMaterial).clone());
  const chrome = id === 'chrome';
  mat.color.set(find('paint', id)!.color!);
  Object.assign(mat, chrome ? { roughness: 0.1, metalness: 0.92, envMapIntensity: 3 } : { roughness: 0.24, metalness: 0, envMapIntensity: 0.9 });
  o.traverse((m) => {
    if (m instanceof THREE.Mesh && (m.material === LOOKS.paint || m.material === mat)) m.material = mat;
  });
  return mat;
}

export class Robot {
  readonly root = new THREE.Group();
  readonly head = new THREE.Group();
  readonly arms: THREE.Group[];
  private parts = new THREE.Group();
  private hat = new THREE.Group();
  private paint?: THREE.MeshStandardMaterial;
  private face = drawn(192, 104);
  private shown = '';

  constructor(look: Look) {
    this.head.position.set(0.1, 1.26, 0);
    this.arms = [1, -1].map((s) => {
      const a = model('robot_arm');
      a.position.set(0.16, 0.95, -s * 0.44);
      a.scale.z = s;
      return a;
    });
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.42).rotateY(Math.PI / 2).rotateZ(TILT), new THREE.MeshBasicMaterial({ map: this.face[0], transparent: true, toneMapped: false }));
    screen.position.set(0.375 + 0.058 * Math.cos(TILT), 0.392 + 0.058 * Math.sin(TILT), 0);
    this.head.add(this.hat, screen);
    this.root.add(this.parts, this.head, ...this.arms);
    this.wear(look);
  }

  wear(look: Look): void {
    this.parts.clear();
    this.hat.clear();
    this.parts.add(model(BODY[look.robot] ?? 'robot_body'), model(`basket_${look.basket}`));
    this.hat.add(model(HEAD[look.robot] ?? 'robot_head'), model('antenna'));
    if (look.top === 'cone') {
      const c = model('cone');
      c.position.set(-0.17, 0.72, -0.26);
      c.rotation.set(-0.16, 0.3, 0.12);
      this.hat.add(c);
    }
    this.paint = coat(this.root, look.paint, this.paint);
  }

  feel(mood: Mood, blink = false): void {
    const key = mood + blink;
    if (key === this.shown) return;
    this.shown = key;
    const [t, g] = this.face;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, 192, 104);
    // Big, or they don't read from the game's camera
    g.setTransform(1.32, 0, 0, 1.32, -30.7, -16.6);
    g.strokeStyle = g.fillStyle = mood === 'alarmed' ? '#ffe45a' : mood === 'happy' ? '#b4ff5a' : '#6ff5ff';
    g.shadowColor = g.strokeStyle;
    g.shadowBlur = 14;
    g.lineWidth = 12;
    g.lineCap = 'round';
    for (const x of [56, 136]) {
      g.beginPath();
      if (blink) {
        g.moveTo(x - 16, 54);
        g.lineTo(x + 16, 54);
        g.stroke();
      } else if (mood === 'happy') {
        g.arc(x, 64, 20, Math.PI * 1.1, Math.PI * 1.9);
        g.stroke();
      } else if (mood === 'dizzy') {
        g.moveTo(x - 15, 37);
        g.lineTo(x + 15, 67);
        g.moveTo(x + 15, 37);
        g.lineTo(x - 15, 67);
        g.stroke();
      } else if (mood === 'tired') {
        g.arc(x, 48, 20, 0, Math.PI);
        g.fill();
      } else {
        g.ellipse(x, 52, mood === 'alarmed' ? 23 : 17, mood === 'alarmed' ? 30 : 24, 0, 0, 7);
        g.fill();
        if (mood === 'alarmed') {
          g.shadowBlur = 0;
          g.globalCompositeOperation = 'destination-out';
          g.beginPath();
          g.arc(x, 52, 9, 0, 7);
          g.fill();
          g.globalCompositeOperation = 'source-over';
          g.shadowBlur = 14;
        }
      }
    }
    t.needsUpdate = true;
  }
}

// ---------- the hopper ----------
const LEAN = (38 * Math.PI) / 180;
export class HopperModel {
  readonly root = new THREE.Group();
  private body = new THREE.Group();
  private screen = drawn(512, 152);
  private shown = '';
  private looks: THREE.MeshStandardMaterial[] = [];
  private rim = new THREE.Mesh(new THREE.TorusGeometry(0.985, 0.035, 8, 48).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#b4ff39', toneMapped: false }));
  private throat: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;

  constructor() {
    this.body.add(model('hopper'));
    // Its own copies of the materials, so that it can go dark when it is closed.
    const own = new Map<THREE.Material, THREE.MeshStandardMaterial>();
    this.body.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const from = o.material as THREE.MeshStandardMaterial;
      if (!own.has(from)) {
        const copy = dims(from.clone());
        copy.userData.shine = copy.envMapIntensity;
        own.set(from, copy);
      }
      o.material = own.get(from)!;
    });
    this.looks = [...own.values()];
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(2.24, 0.665).rotateX(-LEAN), new THREE.MeshBasicMaterial({ map: this.screen[0], transparent: true, toneMapped: false }));
    plate.position.set(0, 0.944 + 0.056 * Math.sin(LEAN), 0.768 + 0.056 * Math.cos(LEAN));
    this.rim.position.set(0, 1.84, -0.22);
    this.throat = new THREE.Mesh(new THREE.CircleGeometry(0.5, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ toneMapped: false }));
    this.throat.position.set(0, 1.14, -0.22);
    this.body.add(plate, this.rim, this.throat);
    this.root.add(this.body);
  }

  /** `gulp` goes from 1 to 0 after each fruit it swallows: a small squash, and light from inside. */
  set(open: boolean, words: string, gulp: number): void {
    this.body.scale.set(1 + gulp * 0.05, 1 - gulp * 0.09, 1 + gulp * 0.05);
    this.throat.material.color.set(open ? '#3d5a10' : '#020303').lerp(new THREE.Color('#d8ff7a'), open ? gulp : 0);
    const key = `${open}${words}`;
    if (key === this.shown) return;
    this.shown = key;
    this.rim.visible = open;
    for (const m of this.looks) {
      m.color.setScalar(open ? 1 : 0.34);
      m.envMapIntensity = m.userData.shine * (open ? 1 : 0.35);
    }
    const [t, g] = this.screen;
    g.clearRect(0, 0, 512, 152);
    if (open) {
      // Solid behind the digits, or lamps reflect in the glass and wash them out.
      g.shadowBlur = 0;
      g.fillStyle = '#0a120b';
      g.beginPath();
      g.roundRect(0, 0, 512, 152, 14);
      g.fill();
      g.fillStyle = g.shadowColor = '#b4ff39';
      g.shadowBlur = 16;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = '800 124px ui-monospace, Menlo, Consolas, "DejaVu Sans Mono", monospace';
      g.fillText(words, 256, 82, 480);
    }
    t.needsUpdate = true;
  }
}

// ---------- parts whose size varies ----------
const LABELS = ['NB-005\n8K HARVEST', 'GLITCH 64\n0486-DX', 'FRUIT-O-TRON\nFT232', 'SKL-31\n9612', 'R00K-1\nMADE IN LAB'];
/** A chip with legs along its long sides. All of it stays inside the space the rules use. */
export function chip(hw: number, hh: number, n: number): THREE.Group {
  const g = new THREE.Group();
  const deep = hh - 0.3;
  const body = new THREE.Mesh(new RoundedBoxGeometry(hw * 2, 0.66, deep * 2, 2, 0.06), dims(new THREE.MeshStandardMaterial({ color: '#15171c', roughness: 0.6, envMapIntensity: 0.6 })));
  body.position.y = 0.45;
  body.castShadow = body.receiveShadow = true;
  g.add(body);
  const count = Math.max(3, Math.floor((hw * 2 - 0.3) / 0.42));
  for (const p of pieces('leg')) {
    const legs = new THREE.InstancedMesh(p.geometry, LOOKS[p.look], count * 2);
    const m = new THREE.Matrix4();
    for (let i = 0; i < count * 2; i++) {
      const s = i < count ? 1 : -1;
      m.makeRotationY((-s * Math.PI) / 2).setPosition(((i % count) - (count - 1) / 2) * 0.42, 0, s * deep);
      legs.setMatrixAt(i, m);
    }
    legs.castShadow = legs.receiveShadow = true;
    g.add(legs);
  }
  const [t, c] = drawn(512, Math.round((512 * deep) / hw));
  const [w, h] = [c.canvas.width, c.canvas.height];
  c.fillStyle = '#8d949c';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const lines = LABELS[n % LABELS.length].split('\n');
  const size = Math.min(h / 4, 62);
  lines.forEach((l, i) => {
    c.font = `${i ? 500 : 700} ${i ? size * 0.72 : size}px ui-sans-serif, system-ui, sans-serif`;
    c.fillText(l, w / 2, h / 2 + (i - 0.5) * size * 1.15, w * 0.76);
  });
  c.beginPath();
  c.arc(w * 0.07, h * 0.82, 15, 0, 7);
  c.fillStyle = '#070809';
  c.fill();
  const print = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2, deep * 2).rotateX(-Math.PI / 2), dims(new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0.55 })));
  print.position.y = 0.785;
  g.add(print);
  return g;
}
