// The Blender models, made by tools/models.py, and the materials they are made of. Load them once before drawing.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { dims } from './shade';

/** Toys are glossy, real parts are matt or metal, and what glows ignores the light. */
export const LOOKS: Record<string, THREE.Material> = {
  toy: dims(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.24, envMapIntensity: 0.9 })),
  metal: dims(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.5, envMapIntensity: 2.6 })),
  matt: dims(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.68, envMapIntensity: 0.55 })),
  glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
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
  const file = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models.glb`);
  file.scene.updateMatrixWorld(true);
  for (const o of file.scene.children) {
    const pieces: Piece[] = [];
    o.traverse((m) => {
      if (m instanceof THREE.Mesh) pieces.push({ geometry: unpack(m.geometry, m.matrixWorld), look: (m.material as THREE.Material).name });
    });
    kit.set(o.name, pieces);
  }
}

export function pieces(name: string): Piece[] {
  const p = kit.get(name);
  if (!p) throw new Error(`No model called ${name}`);
  return p;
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

export class Robot {
  readonly root = new THREE.Group();
  readonly head = model('robot_head');
  readonly arms: THREE.Group[];
  private face = drawn(192, 104);
  private shown = '';

  constructor() {
    const body = model('robot_body');
    this.head.position.set(0.1, 1.26, 0);
    this.arms = [1, -1].map((s) => {
      const a = model('robot_arm');
      a.position.set(0.16, 0.95, -s * 0.44);
      a.scale.z = s;
      return a;
    });
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.42).rotateY(Math.PI / 2).rotateZ(TILT), new THREE.MeshBasicMaterial({ map: this.face[0], transparent: true, toneMapped: false }));
    screen.position.set(0.375 + 0.058 * Math.cos(TILT), 0.392 + 0.058 * Math.sin(TILT), 0);
    this.head.add(screen);
    this.root.add(body, this.head, ...this.arms);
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
export class HopperModel {
  readonly root = new THREE.Group();
  private jaws: THREE.Group[];
  private screen = drawn(256, 104);
  private eyes = drawn(128, 64);
  private shown = '';
  private looks: THREE.MeshStandardMaterial[] = [];

  constructor() {
    const body = model('hopper');
    this.jaws = [-1, 1].map((s) => {
      const j = model('hopper_jaw');
      j.position.set(s * 1.05, 2.2, -0.02);
      if (s > 0) j.rotation.y = Math.PI;
      return j;
    });
    this.root.add(body, ...this.jaws);
    // Its own copies of the materials, so that it can go dark when it sleeps.
    const own = new Map<THREE.Material, THREE.Material>();
    this.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const from = o.material as THREE.Material;
      if (!own.has(from)) own.set(from, dims(from.clone()));
      o.material = own.get(from)!;
    });
    for (const m of own.values()) (m as THREE.Material).userData.shine = (m as THREE.MeshStandardMaterial).envMapIntensity;
    this.looks = [...own.values()] as THREE.MeshStandardMaterial[];
    const plate = (w: number, h: number, x: number, y: number, z: number, tilt: number, map: THREE.Texture, u: [number, number]) => {
      const g = new THREE.PlaneGeometry(w, h).rotateX(-tilt);
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setX(i, u[0] + uv.getX(i) * (u[1] - u[0]));
      const p = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map, transparent: true, toneMapped: false }));
      p.position.set(x, y, z);
      this.root.add(p);
    };
    const lean = (10 * Math.PI) / 180;
    plate(0.94, 0.38, 0, 0.94, 1.105, lean, this.screen[0], [0, 1]);
    plate(0.46, 0.46, -1.03, 0.965, 1.03, lean, this.eyes[0], [0, 0.5]);
    plate(0.46, 0.46, 1.03, 0.965, 1.03, lean, this.eyes[0], [0.5, 1]);
  }

  /** `gape` 0 is shut and 1 wide open. */
  set(awake: boolean, gape: number, words: string): void {
    this.jaws[0].rotation.z = gape * 1.9;
    this.jaws[1].rotation.z = gape * 1.9;
    const key = `${awake}${words}`;
    if (key === this.shown) return;
    this.shown = key;
    for (const m of this.looks) {
      m.color.setScalar(awake ? 1 : 0.42);
      if ('envMapIntensity' in m) m.envMapIntensity = m.userData.shine * (awake ? 1 : 0.4);
    }
    const [t, g] = this.screen;
    g.clearRect(0, 0, 256, 104);
    g.fillStyle = g.shadowColor = awake ? '#b4ff39' : '#35502a';
    g.shadowBlur = awake ? 14 : 0;
    g.font = '800 76px ui-monospace, Menlo, Consolas, monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(awake ? words : 'zzz', 128, 56);
    t.needsUpdate = true;
    const [e, k] = this.eyes;
    k.clearRect(0, 0, 128, 64);
    for (const x of [32, 96]) {
      k.beginPath();
      k.arc(x, 32, 29, 0, 7);
      k.fillStyle = awake ? '#fffbe0' : '#4a3326';
      k.fill();
      k.beginPath();
      if (awake) {
        k.arc(x, 38, 14, 0, 7);
        k.fillStyle = '#10140c';
        k.fill();
        k.beginPath();
        k.arc(x + 5, 32, 4.5, 0, 7);
        k.fillStyle = '#fff';
        k.fill();
      } else {
        k.arc(x, 26, 17, 0.2, Math.PI - 0.2);
        k.lineWidth = 5;
        k.strokeStyle = '#0d0a08';
        k.stroke();
      }
    }
    e.needsUpdate = true;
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
