// The trail map: a toy model of the whole mountain. The camera rises to it from the lodge, and every stage can be
// tapped. World axes as on the mountain: x across, y up, z downhill, towards you. Nothing here affects the skiing.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { beginnerShape, boarderShape, flat, footprint, makeDog, makeSkier, makeYeti, model, shapes, stand, toy, type Skier, type Wear } from './models';
import { SIGN_FONT, type Camp } from './camp';
import { copyMood, drift, moodAt } from './mood';
import { level, rng, ZONE, ZONES } from './mountain';
import { hidePoles } from './room';
import { store, type Save } from './save';
import type { Sound } from './sound';
import { fanShape } from './stands';

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const ease = (dt: number, rate: number) => 1 - Math.exp(-rate * dt);
const soft = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const FONT = SIGN_FONT;
const FOV = 30;
const LAP = ZONE * 4;

const [BACK, FRONT] = [-42, 37];
/** Half the width of the model: narrow at the peak, spreading out below. */
const half = (z: number) => lerp(17.5, 32, clamp((z - BACK) / (FRONT - BACK), 0, 1) ** 0.85);
/** Where the stages begin and end, down the model. */
const EDGES = [-30, -14, 2, 18, 34];
const PUFFS = 9;
const JUMP = new THREE.Vector3(16.6, 0, -9);
const LODGE = new THREE.Vector3(-3.5, 0, -36);
const CAVE = 14.4;

/** Height along the middle. Flatter where the lodge, the village and the lake are. */
const PROFILE = [[-50, 40], [-31, 40], [-28, 38.6], [-15, 29.2], [-10, 27.4], [-1, 24], [3, 19.2], [5, 18.4], [16, 18.2], [20, 15], [36, 1.5], [50, 0]];
const STEEP = 1.38;
function middle(z: number): number {
  const at = (v: number) => {
    const i = Math.max(1, PROFILE.findIndex((p) => p[0] > v));
    const [a, b] = [PROFILE[i - 1], PROFILE[i]];
    return lerp(a[1], b[1], (v - a[0]) / (b[0] - a[0]));
  };
  return ((at(z - 1.6) + at(z - 0.8) + at(z) + at(z + 0.8) + at(z + 1.6)) / 5) * STEEP;
}
const bump = (x: number, z: number, cx: number, cz: number, r: number, h: number) => h * Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (r * r));
const LAKE = 18.15 * STEEP;
const onLake = (x: number, z: number) => ((x + 1) / 11) ** 2 + ((z - 8.6) / 4.4) ** 2;
/** The ski jump's landing hill is level from side to side. */
function land(x: number, z: number): number {
  const by = Math.max(smoothstep(Math.abs(x - JUMP.x), 2, 4.2), smoothstep(Math.abs(z - JUMP.z), 17, 20));
  return by === 1 ? rough(x, z) : lerp(rough(JUMP.x, z), rough(x, z), by);
}
function rough(x: number, z: number): number {
  const m = middle(z);
  const ridge = smoothstep(z, 18, 24);
  const side = Math.max(0, Math.abs(x) - lerp(13, 8, ridge));
  let h = m - side * 0.45 - side ** 1.5 * 0.22;
  const wild = smoothstep(Math.abs(x), 6, 14) * smoothstep(z, -34, -27);
  h += wild * (Math.sin(x * 0.7 + z * 0.35) * 0.55 + Math.sin(x * 0.31 - z * 0.62 + 2) * 0.7);
  h += bump(x, z, -14, -45, 6.5, 21) + bump(x, z, 7, -47.5, 7, 17) + bump(x, z, 18, -43, 5, 11);
  h += bump(x, z, -15, 27, 3.6, 4) + bump(x, z, 13.5, 24, 3, 3.4);
  // The lake is flat
  h = lerp(LAKE, h, smoothstep(onLake(x, z), 0.95, 1.5));
  return Math.max(-1.5, h);
}
/** The run winds down the middle. */
const across = (z: number) => 6.2 * Math.sin((z + 30) * 0.262) * smoothstep(z, -31, -25) * lerp(1, 0.72, smoothstep(z, 16, 22));
/** Where a point of the real mountain is on the model, in metres from the start of its lap. */
export const downTo = (metres: number): number => {
  const y = clamp(metres, 0, LAP - 1);
  const k = Math.floor(y / ZONE);
  return lerp(EDGES[k], EDGES[k + 1], (y % ZONE) / ZONE);
};

interface About { color: string; warn: string; tease: string; sees: [number, number] }
/** Colored like the runs of a ski resort. `sees` is where the camera looks, across and down. */
export const ABOUT: About[] = [
  { color: '#2f9c72', warn: 'Trees, mostly. One of them is breathing.', tease: '', sees: [0, -22] },
  { color: '#2f6fd0', warn: 'Roofs make fine ramps. Lamp posts make poor brakes.', tease: 'You can smell hot cocoa from here.', sees: [-1, -5.5] },
  { color: '#e0392e', warn: 'No grip on the ice, then a cave full of pillars. Turn early.', tease: 'It sounds slippery down there.', sees: [-1, 10.5] },
  { color: '#22263a', warn: 'Narrow, dark and full of drops. The view is lovely, briefly.', tease: 'Somebody has turned off the sun.', sees: [0, 27] },
];
/** Which lap a distance is on, from 0. */
const lapOf = (metres: number) => Math.floor(level(metres) / 4);

/** A look at the lodge from outside: the camera, the lodge and whoever stands beside it. */
export interface Porch { camera: THREE.PerspectiveCamera; lodge: THREE.Vector3; skier: THREE.Vector3; camp?: Camp }
/** Where the camera looks, how many metres fit top to bottom, and its two angles. */
interface Shot { at: THREE.Vector3; tall: number; up: number; turn: number }
/** Somebody on the mountain. `seen` is how long they have been looked at up close, or -1. */
interface Actor { stage: number; root: THREE.Object3D; step: (t: number, seen: number, dt: number) => void; said?: boolean }

interface Actions { practice: (metres: number) => void; jump: () => void }

export class TrailMap {
  active = false;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 1, 420);
  private sun = new THREE.DirectionalLight();
  private sky = new THREE.HemisphereLight();
  private light = copyMood(moodAt(0));
  private night = 0;
  private time = 0;
  private ground?: THREE.Mesh;
  private actors: Actor[] = [];
  private stars!: THREE.Points;
  private lights = new THREE.Group();
  private uTime = { value: 0 };
  private uNight = { value: 0 };
  private snow!: THREE.Points;
  private smoke!: THREE.InstancedMesh;
  private glows: THREE.Vector3[] = [];
  private halo!: THREE.Points;
  private chimneys: THREE.Vector3[] = [];
  private clouds: { mesh: THREE.InstancedMesh; puffs: { at: THREE.Vector3; r: number; own: number }[]; gone: number; going: boolean }[] = [];
  private flag = new THREE.Group();
  private cloth!: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshLambertMaterial>;
  private said = '';
  private me: Skier | null = null;
  /** From the lodge (0) to the whole mountain (1), and which way it is going. */
  private fly = 0;
  private way = 1;
  private grow: ((k: number) => void)[] = [];
  private grown = 1;
  private porch!: Shot;
  /** The signs by the lodge, on loan while the camera flies past them. */
  private camp?: Camp;
  private near = 0;
  private spot = 0;
  /** What is being looked at up close: a stage, 4 for the ski jump, or -1. */
  private chosen = -1;
  private seen = -1;
  private turn = 0;
  private turnTo = 0;
  private lap = 0;
  /** Where the flag stands now, in real metres, and whether it is still hopping. */
  private marked = 0;
  private hopFrom = 0;
  private hopTime = 0;
  private hopping = false;
  private lastHop = 0;
  private quiet = '';
  private labels: HTMLButtonElement[] = [];
  private board = document.createElement('div');
  private panel = document.createElement('div');
  private lapButton = document.createElement('button');
  private reached = 0;

  constructor(private renderer: THREE.WebGLRenderer, private host: HTMLElement, private back: HTMLButtonElement, private save: Save, private noise: Sound, private act: Actions) {
    const s = this.scene;
    s.background = new THREE.Color();
    s.add(this.sky, this.sun, this.sun.target, this.lights);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.09;
    this.sun.target.position.set(0, 16, -3);
    Object.assign(this.sun.shadow.camera, { left: -52, right: 52, top: 52, bottom: -52, near: 1, far: 190 });
    this.dom();
  }

  // ---------- the model ----------
  /** Everything on the mountain. Made the first time it is looked at. */
  private build(): void {
    this.block();
    this.trail();
    this.scenery();
    this.leap();
    this.lift();
    this.folk();
    this.settle();
    this.weather();
    this.banner();
  }

  /** The mountain, cut out like a piece of cake, on a wooden stand. */
  private block(): void {
    const [nx, nz] = [116, 158];
    const g = new THREE.PlaneGeometry(2, FRONT - BACK, nx, nz).rotateX(-Math.PI / 2).translate(0, 0, (FRONT + BACK) / 2);
    const p = g.attributes.position;
    const c: number[] = [];
    const [snow, ice, crack, dusk, rock] = [0xf4f8ff, 0x7cc4ec, 0xc9ecff, 0x8f9fe0, 0x8d93ad].map((h) => new THREE.Color(h));
    const color = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const z = p.getZ(i);
      const x = p.getX(i) * half(z);
      p.setXYZ(i, x, land(x, z), z);
      const steep = Math.hypot(land(x + 0.4, z) - land(x - 0.4, z), land(x, z + 0.4) - land(x, z - 0.4)) / 0.8;
      color.copy(snow).lerp(rock, smoothstep(steep, 1.35, 2.1) * 0.85);
      color.lerp(dusk, smoothstep(z, 17, 22) * 0.8); // the ridge is always dark
      const lake = onLake(x, z);
      if (lake < 1) color.copy(ice).lerp(crack, Math.max(0, Math.sin(x * 2.1 + Math.sin(z * 1.7) * 2) - 0.72) * 2.4);
      c.push(...color.toArray());
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    g.computeVertexNormals();
    this.ground = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }));
    this.ground.castShadow = this.ground.receiveShadow = true;
    this.scene.add(this.ground);

    // The cut sides: snow, frozen ground, earth and stone
    const [q, k, index]: number[][] = [[], [], []];
    const layers: [number, number][] = [[0, 0xe6efff], [1.1, 0xc4d6f6], [1.1, 0x9a6a45], [3.2, 0x7e5236], [3.2, 0x6c6f86], [99, 0x50536a]];
    const wall = (line: [number, number][], flip: boolean) => {
      const o = q.length / 3;
      line.forEach(([x, z], i) => {
        const top = land(x, z);
        const wavy = 1 + 0.25 * Math.sin(x * 0.8 + z * 0.6);
        layers.forEach(([deep, hex]) => {
          q.push(x, Math.max(-4, top - (deep > 9 ? 99 : deep * wavy)), z);
          k.push(...color.set(hex).toArray());
        });
        if (i) for (let j = 0; j < layers.length - 1; j++) {
          const [a, b] = [o + (i - 1) * layers.length + j, o + i * layers.length + j];
          index.push(...(flip ? [a, a + 1, b, b, a + 1, b + 1] : [a, b, a + 1, a + 1, b, b + 1]));
        }
      });
    };
    const zs = Array.from({ length: nz + 1 }, (_, i) => lerp(BACK, FRONT, i / nz));
    const xs = Array.from({ length: nx + 1 }, (_, i) => lerp(-1, 1, i / nx));
    wall(zs.map((z) => [-half(z), z]), true);
    wall(zs.map((z) => [half(z), z]), false);
    wall(xs.map((x) => [x * half(FRONT), FRONT]), true);
    wall(xs.map((x) => [x * half(BACK), BACK]), false);
    const w = new THREE.BufferGeometry();
    w.setAttribute('position', new THREE.Float32BufferAttribute(q, 3));
    w.setAttribute('color', new THREE.Float32BufferAttribute(k, 3));
    w.setIndex(index);
    w.computeVertexNormals();
    this.scene.add(new THREE.Mesh(w, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
    this.box(0x8a5230, 0, -4.8, (FRONT + BACK) / 2, 67, 1.6, FRONT - BACK + 3);
    this.box(0x6e3f22, 0, -6.1, (FRONT + BACK) / 2, 70, 1.2, FRONT - BACK + 5);
  }

  private box(color: number, x: number, y: number, z: number, w: number, h: number, d: number, on: THREE.Object3D = this.scene): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color }));
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    on.add(m);
    return m;
  }

  /** A band that lies on the snow, along a line given for each step. */
  private band(n: number, at: (i: number) => [x: number, z: number, half: number, color: number], up: number): void {
    const [p, c, index]: number[][] = [[], [], []];
    const color = new THREE.Color();
    for (let i = 0; i <= n; i++) {
      const [x, z, half, hex] = at(i);
      color.set(hex);
      for (const k of [-1, 0, 1]) {
        p.push(x + k * half, land(x + k * half, z) + up, z);
        c.push(...color.toArray());
      }
      if (i) for (const k of [0, 1]) {
        const o = i * 3 + k;
        index.push(o - 3, o, o - 2, o - 2, o, o + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -3 - up * 20, polygonOffsetUnits: -3 }));
    m.receiveShadow = true;
    this.scene.add(m);
  }

  /** The run: groomed snow, and a line down it in the color of each stage. */
  private trail(): void {
    const [from, to] = [EDGES[0] - 1, FRONT];
    const stage = (z: number) => (z < EDGES[1] ? 0 : z < EDGES[2] ? 1 : z < EDGES[3] ? 2 : 3);
    const n = 260;
    const z = (i: number) => lerp(from, to, i / n);
    this.band(n, (i) => [across(z(i)), z(i), 1.75, z(i) > 18 ? 0xb9c4f2 : z(i) > 4.5 && z(i) < 12.5 ? 0xb8e2f8 : 0xdbe7fb], 0.07);
    this.band(n, (i) => [across(z(i)), z(i), 0.36, [0x2f9c72, 0x2f6fd0, 0xe0392e, 0x22263a][stage(z(i))]], 0.12);
    // A gate where each stage ends
    for (const e of EDGES.slice(1)) {
      const g = new THREE.Object3D();
      g.scale.setScalar(0.42);
      g.position.set(across(e), land(across(e), e), e);
      g.rotation.y = Math.atan(across(e + 0.5) - across(e - 0.5));
      this.keep(g, 'gate');
    }
  }

  /** Everything that never moves is drawn as one shape for each material. */
  private still = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private keep(g: THREE.Object3D, name: string): void {
    g.updateMatrixWorld();
    for (const { geometry, look } of shapes(name)) this.still.set(look, [...(this.still.get(look) ?? []), geometry.clone().applyMatrix4(g.matrixWorld)]);
  }
  private settle(): void {
    for (const [look, all] of this.still) {
      const m = new THREE.Mesh(mergeGeometries(all), look);
      m.castShadow = m.receiveShadow = look === flat;
      this.scene.add(m);
    }
    this.still.clear();
  }
  private put(name: string, x: number, z: number, size: number, turn = 0): THREE.Object3D {
    const g = new THREE.Object3D();
    g.position.set(x, land(x, z) - 0.05, z);
    g.scale.setScalar(size);
    g.rotation.y = turn;
    this.keep(g, name);
    if (name === 'lamp') this.glows.push(g.localToWorld(new THREE.Vector3(0, 3.05, 0)));
    if (name.startsWith('house')) this.glows.push(g.localToWorld(new THREE.Vector3(0, 1.4, 2.4)));
    return g;
  }

  private scenery(): void {
    const s = this.scene;
    const lodge = new THREE.Object3D();
    lodge.position.copy(LODGE).setY(land(LODGE.x, LODGE.z));
    lodge.rotation.y = 0.22;
    this.keep(lodge, 'lodge');
    this.chimneys.push(lodge.localToWorld(highest('lodge')));
    // The village
    const homes: [number, number, number, number][] = [[-9.5, -10.5, 0, 0.5], [-3.5, -10.3, 1, 0.1], [2, -8.4, 2, -0.3], [9.4, -11, 0, -0.5], [-11, -3.8, 1, 0.8], [6.8, -3.6, 1, -0.4], [-2.6, -1.9, 2, 0.2], [11.6, 0.2, 2, -0.7]];
    // Kept clear of trees: also in front of the signs, the hiding place and the campfire
    const free: [number, number, number][] = [[-7.4, -14.4, 2.8], [4.6, -23, 2.4], [7.6, -5.4, 2.6], [-9.6, 6.4, 2.6], [6.6, 24.4, 2.8], [-7, -18, 3.3], [-9, 33, 4.2], [-6.4, -3, 2.4], [-9.5, -21, 2.4], [LODGE.x, LODGE.z, 8], [JUMP.x - 0.6, JUMP.z + 5, 0], [0, CAVE, 7.5]];
    for (const [x, z, k, turn] of homes) {
      const wide = Math.abs(x - across(z)) < 4.1 ? across(z) + Math.sign(x - across(z)) * 4.1 : x;
      const h = this.put(`house_${k}`, wide, z, 0.52, turn);
      h.updateMatrixWorld();
      free.push([wide, z, 3]);
      this.chimneys.push(h.localToWorld(highest(`house_${k}`)));
    }
    for (let z = -13; z < 1; z += 3.2) for (const side of [-1, 1]) this.put('lamp', across(z) + side * 2.3, z, 0.62);
    for (let z = 20; z < 34; z += 3.4) this.put('lamp', across(z) + (z % 2 < 1 ? 2.2 : -2.2), z, 0.62);
    for (let z = -13; z < 1; z += 4) this.put(z % 3 < 1.5 ? 'flag_0' : 'flag_1', across(z + 1.5) + 2.3, z + 1.5, 0.8);
    this.put('hut', 5.8, 6.2, 0.8, -0.5);
    for (const [x, z, k] of [[-6, 22, 0], [5.8, 20.4, 1], [-6.6, 29.5, 1], [7.4, 31, 0], [4.8, 26, 0], [-9.5, 24.5, 0]] as const) this.put(`spire_${k}`, Math.abs(x - across(z)) < 2.8 ? across(z) + Math.sign(x) * 2.8 : x, z, 0.62, x);
    for (const [x, z] of [[-10, -26], [8, -19], [10, -28], [-12, 31], [10, 34], [-18, -9]]) this.put('rock_0', x, z, 0.9, x);
    // The ice cave. Whoever lives in it is looking at you.
    const cave = new THREE.Group();
    const dome = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshLambertMaterial({ color: 0x86cdf4, flatShading: true, emissive: 0x123a66 }));
    dome.scale.set(6.4, 5, 3.4);
    dome.castShadow = dome.receiveShadow = true;
    const cap = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshLambertMaterial({ color: 0xf4f8ff }));
    cap.scale.set(5.6, 2.3, 3);
    cap.position.y = 3.2;
    const mouth = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x0e2550 }));
    mouth.scale.set(2.5, 3.2, 1);
    mouth.position.z = 2.95;
    cave.add(dome, cap, mouth);
    for (const [x, y, h] of [[-1.9, 2.3, 0.9], [-1.1, 3, 1.1], [-0.2, 3.25, 0.8], [0.7, 3.15, 1.2], [1.6, 2.6, 0.9]]) {
      const icicle = new THREE.Mesh(new THREE.ConeGeometry(0.2, h, 6).rotateX(Math.PI), new THREE.MeshLambertMaterial({ color: 0xdff5ff, emissive: 0x2a5a80 }));
      icicle.position.set(x, y - h / 2 + 0.3, 3.75);
      cave.add(icicle);
    }
    cave.scale.setScalar(0.76);
    cave.position.set(across(CAVE + 2.6), land(0, CAVE) - 0.2, CAVE);
    s.add(cave);
    const eyes = [-1, 1].map((k) => {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffe25a }));
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), new THREE.MeshBasicMaterial({ color: 0x16203a }));
      dot.position.z = 0.24;
      e.add(dot);
      e.position.set(k * 0.55, 1.6, 3.9);
      cave.add(e);
      return { e, dot };
    });
    const heart = new THREE.Object3D();
    this.actors.push({ stage: 2, root: heart, step: (t, seen) => {
      const wide = seen >= 0 ? 1 + 0.5 * Math.exp(-seen * 0.9) : 1;
      const shut = seen > 0.4 && seen < 0.55 ? 0.08 : Math.sin(t * 0.7) > 0.96 || (t % 3.7 < 0.14) ? 0.08 : 1;
      for (const { e, dot } of eyes) {
        e.scale.set(wide, wide * shut, wide);
        dot.position.x = seen >= 0 ? 0 : Math.sin(t * 0.8) * 0.13;
      }
    } });

    // Trees: thick in the forest, fewer further down
    const random = rng(21);
    const spots: [number, number, number][] = [];
    for (let i = 0; i < 2600 && spots.length < 205; i++) {
      const z = lerp(BACK + 2, FRONT - 1.5, random() ** 1.15);
      const x = (random() * 2 - 1) * (half(z) - 1);
      const thick = z < -14 ? 1 : z < 2 ? 0.45 : z < 18 ? 0.4 : 0.3;
      if (random() > thick || Math.abs(x - across(z)) < 3.1 || onLake(x, z) < 1.5) continue;
      if (x > 12.6 && z > JUMP.z - 9 && z < JUMP.z + 19) continue; // the ski jump
      if (x < -14.5 && x > -19.5) continue; // the chairlift
      if (free.some(([a, b, r]) => Math.hypot(x - a, z - b) < r) || spots.some(([a, b]) => Math.hypot(x - a, z - b) < 1.7)) continue;
      spots.push([x, z, 0.62 + random() * 0.34]);
    }
    spots.push([-9.3, -20.2, 1.15]);
    const M = new THREE.Matrix4();
    for (const [n, name] of ['tree_0', 'tree_1', 'tree_2'].entries()) for (const part of shapes(name)) {
      const mine = spots.filter((_, i) => i % 3 === n);
      const m = new THREE.InstancedMesh(part.geometry, part.look, mine.length);
      const plant = (i: number, grown: number) => {
        const [x, z, size] = mine[i];
        m.setMatrixAt(i, M.makeRotationY(i * 1.9).scale(new THREE.Vector3(size, size * grown, size)).setPosition(x, land(x, z) - 0.12, z));
      };
      mine.forEach((_, i) => plant(i, 1));
      // Round the lodge there are none, so on the way up they grow out of the snow
      this.grow.push((k) => {
        mine.forEach(([, z], i) => z < -10 && plant(i, Math.max(0.001, k)));
        m.instanceMatrix.needsUpdate = true;
      });
      m.castShadow = m.receiveShadow = true;
      m.computeBoundingSphere();
      s.add(m);
    }
    this.sign('SCREAMING\nZONE', 4.6, -24.5, '#ffd23f');
    this.sign('LOST:\n1 MITTEN', -7.4, -16, '#fff1d6');
    this.sign('COCOA 5\nREGRETS 0', 7.6, -7, '#fff1d6');
    this.sign('THICK ICE\n(PROBABLY)', -9.6, 4.8, '#ffd23f');
    this.sign('LAST CHANCE\nTO TURN BACK', 6.6, 22.8, '#ffd23f');
  }

  /** A little wooden board on two legs. */
  private sign(text: string, x: number, z: number, color: string): void {
    const g = new THREE.Group();
    for (const k of [-1, 1]) this.box(0x7a4727, k * 0.95, 0.8, 0, 0.16, 1.7, 0.16, g);
    this.box(0x7a4727, 0, 1.95, 0, 3, 1.5, 0.14, g);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 1.3), new THREE.MeshLambertMaterial({ map: words(text, color) }));
    face.position.set(0, 1.95, 0.08);
    g.add(face);
    g.position.set(x, land(x, z) - 0.1, z);
    g.rotation.set(-0.22, -x * 0.02, 0);
    this.scene.add(g);
  }

  // ---------- the ski jump ----------
  private leap(): void {
    const { x, z } = JUMP;
    const ground = land(x, z + 1);
    /** Height of the little ramp above its lip, `t` from 0 at the top to 1. */
    const ramp = (t: number) => ground + 2.1 + 9.4 * (1 - t) ** 1.8;
    const at = (t: number) => z - 8 + 8.6 * t;
    const n = 14;
    for (let i = 0; i < n; i++) {
      const [a, b] = [i / n, (i + 1) / n];
      const [y0, y1, z0, z1] = [ramp(a), ramp(b), at(a), at(b)];
      const long = Math.hypot(y0 - y1, z1 - z0) + 0.06;
      const tilt = Math.atan2(y0 - y1, z1 - z0);
      const mid: [number, number] = [(y0 + y1) / 2, (z0 + z1) / 2];
      this.box(0xeaf2ff, x, mid[0], mid[1], 2, 0.2, long).rotation.x = tilt;
      for (const k of [-1, 1]) this.box(0xdd4a3f, x + k * 1.05, mid[0] + 0.16, mid[1], 0.16, 0.5, long).rotation.x = tilt;
      if (i % 3 === 0) for (const k of [-1, 1]) {
        const foot = land(x + k, z0) - 0.3;
        if (y0 - foot > 0.5) this.box(0x8a5230, x + k * 0.95, (y0 + foot) / 2 - 0.1, z0 + 0.3, 0.2, y0 - foot, 0.2);
      }
    }
    this.box(0x5dff86, x, ramp(1) + 0.13, at(0.97), 1.9, 0.05, 0.6);
    const low = z + 1;
    this.band(40, (i) => [x, lerp(low, low + 15, i / 40), 1.7, 0xdbe7fb], 0.08);
    for (let i = 0; i < 5; i++) this.band(1, (k) => [x, low + 3 + i * 2.6 + k * 0.28, 1.7, i === 3 ? 0xff4b3e : 0x4f86e0], 0.13);
    // The crowd, and the judges
    const random = rng(4);
    const outfits = [[0xe8433a, 0xfff1d6, 0x2f4a8a], [0x2f6fd0, 0xffc93c, 0xfff1d6], [0x18a89e, 0xff7a59, 0xfff1d6], [0xf0719f, 0xfff1d6, 0x7a3f8f], [0xffb52e, 0x2f4a8a, 0xe8433a]];
    const fans: THREE.Mesh[] = [];
    for (let i = 0; i < 12; i++) {
      const fan = new THREE.Mesh(fanShape((['puffer', 'long', 'kid', 'parka'] as const)[i % 4], outfits[i % 5]), flat);
      const fz = low + 2 + i * 1.05;
      fan.position.set(x - 2.5 - (i % 2) * 0.9, 0, fz);
      fan.userData.y = land(fan.position.x, fz);
      fan.scale.setScalar(0.85);
      fan.rotation.y = 1.1;
      fan.castShadow = true;
      this.scene.add(fan);
      fans.push(fan);
    }
    const jumper = makeSkier('penguin');
    jumper.root.scale.setScalar(0.95);
    // He never tires of it: down the ramp, a different trick every time, and up again out of the snow
    let trick = 0;
    let before = 0;
    this.actors.push({ stage: 4, root: jumper.root, step: (t, seen) => {
      const c = (t / 6.4) % 1;
      if (c < before) trick = Math.floor(random() * 3);
      before = c;
      const { root, body } = jumper;
      let [y, dz, tilt, fold, flip, spin] = [0, 0, 0, 0.3, 0, 0];
      const LONG = 9.2;
      if (c < 0.3) {
        const k = (c / 0.3) ** 1.7;
        [y, dz, fold] = [ramp(k) + 0.12, at(k), 0.9];
        tilt = Math.atan2(ramp(k) - ramp(k + 0.03), at(k + 0.03) - at(k));
      } else if (c < 0.62) {
        const k = (c - 0.3) / 0.32;
        dz = lerp(at(1), at(1) + LONG, k);
        y = lerp(ramp(1), land(x, at(1) + LONG), k) + 5.6 * k * (1 - k) + 0.1;
        const turn = soft(clamp((k - 0.1) / 0.75, 0, 1)) * Math.PI * 2;
        tilt = lerp(0.1, 0.5, k);
        if (trick === 0) flip = -turn;
        else if (trick === 1) spin = turn;
        else [flip, spin] = [turn, turn];
      } else {
        const k = (c - 0.62) / 0.38;
        dz = at(1) + LONG + 5 * (1 - (1 - k) ** 2);
        y = land(x, dz) + 0.05;
        tilt = Math.atan2(land(x, dz - 0.4) - land(x, dz + 0.4), 0.8);
        spin = smoothstep(k, 0.3, 0.6) * 1.4;
      }
      root.position.set(x, y, dz);
      root.scale.setScalar(0.95 * smoothstep(c, 0, 0.03) * (1 - smoothstep(c, 0.96, 1)));
      root.rotation.set(tilt, spin, 0);
      body.position.y = 0.95 - fold * 0.24;
      body.rotation.x = flip;
      jumper.top.rotation.x = fold;
      jumper.head.rotation.x = -fold * 0.7;
      const cheer = c > 0.66 ? 1 : 0;
      jumper.arms.forEach((a, i) => a.rotation.set(cheer ? -2.6 : 0.3, 0, (i ? 1 : -1) * (cheer ? 0.4 : 0.7)));
      jumper.legs.forEach((l, i) => {
        l.ski.position.set((i ? 1 : -1) * 0.16, -body.position.y, 0);
        stand(l);
      });
      const glad = c > 0.5 && c < 0.95 ? 1 : seen >= 0 ? 0.5 : 0.12;
      fans.forEach((f, i) => (f.position.y = f.userData.y + Math.abs(Math.sin(t * 7 + i * 1.3)) * 0.5 * glad));
    } });
  }

  // ---------- the chairlift ----------
  private lift(): void {
    const X = -17;
    const [top, low] = [-33, 33];
    const size = 0.62;
    /** Heights of the cable: straight from mast to mast. */
    const masts = [-33, -20, -7, 6, 19.5, 33].map((z) => [z, land(X, z) + 4.4]);
    const cable = (z: number) => {
      const i = clamp(masts.findIndex((m) => m[0] >= z), 1, masts.length - 1);
      const [a, b] = [masts[i - 1], masts[i]];
      const k = (z - a[0]) / (b[0] - a[0]);
      return lerp(a[1], b[1], k) - 1.3 * k * (1 - k);
    };
    for (const [z, y] of masts) {
      this.box(0x4a5580, X, (y + land(X, z)) / 2, z, 0.3, y - land(X, z) + 0.2, 0.3);
      this.box(0x4a5580, X, y + 0.1, z, 2.3, 0.2, 0.3);
    }
    for (const side of [-1, 1]) {
      const pts = Array.from({ length: 80 }, (_, i) => new THREE.Vector3(X + side, cable(lerp(top, low, i / 79)), lerp(top, low, i / 79)));
      const line = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 90, 0.045, 4), new THREE.MeshLambertMaterial({ color: 0x2e3448 }));
      this.scene.add(line);
    }
    const root = new THREE.Group();
    const chairs = Array.from({ length: 9 }, () => {
      const c = model('chair');
      c.scale.setScalar(size);
      root.add(c);
      return c;
    });
    // One of them didn't buy a ticket
    const thief = makeYeti();
    thief.root.scale.setScalar(0.62);
    chairs[4].clear();
    chairs[4].scale.setScalar(1);
    chairs[4].add(thief.root);
    thief.root.position.y = -2.5;
    thief.arms.forEach((a, i) => a.rotation.set(0, 0, (i ? 1 : -1) * 2.75));
    this.actors.push({ stage: -1, root, step: (t) => {
      const long = low - top;
      chairs.forEach((c, i) => {
        const d = (t * 1.1 + (i * long * 2) / chairs.length) % (long * 2);
        const up = d < long; // up on one side, down on the other
        const z = up ? low - d : top + d - long;
        c.position.set(X + (up ? 1 : -1), cable(z), z);
        c.rotation.set(Math.sin(t * 1.3 + i) * 0.05, up ? Math.PI : 0, 0);
      });
      thief.root.rotation.set(Math.sin(t * 2.1) * 0.25, Math.PI + Math.sin(t * 0.7) * 0.5, 0);
      thief.legs.forEach((l, i) => (l.rotation.x = Math.sin(t * 7 + i * Math.PI) * 0.7));
      thief.head.rotation.set(-0.1, Math.sin(t * 1.1) * 0.5, 0);
      thief.jaw.rotation.x = 0.18 + Math.sin(t * 7) * 0.08;
    } });
  }

  // ---------- everybody else ----------
  private folk(): void {
    /** On the run at `z`, facing down it. */
    const ride = (o: THREE.Object3D, z: number, off = 0, up = 0) => {
      const x = across(z) + off;
      o.position.set(x, land(x, z) + 0.1 + up, z);
      o.rotation.order = 'YXZ';
      o.rotation.set(Math.atan2(land(x, z - 0.5) - land(x, z + 0.5), 1), Math.atan(across(z + 0.5) - across(z - 0.5)), 0);
    };
    // The forest: one of the trees is breathing
    const shy = makeYeti();
    const prints = new THREE.InstancedMesh(footprint, flat, 9);
    for (let i = 0; i < 9; i++) {
      const [x, z] = [-9.4 + i * 1.05, -18.8 + Math.sin(i * 0.8) * 0.5 + (i % 2) * 0.5];
      prints.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(x, land(x, z) + 0.12, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.45, -Math.PI / 2, 0, 'YXZ')), new THREE.Vector3(0.62, 0.62, 0.62)));
    }
    const hide = new THREE.Group();
    hide.add(shy.root, prints);
    const yell = { stage: 0, root: hide, step: () => {} } as Actor;
    yell.step = (t, seen) => {
      const c = t % 7;
      const peek = smoothstep(c, 2.2, 2.9) * (1 - smoothstep(c, 5.4, 5.7));
      const boo = seen >= 0 ? smoothstep(seen, 0.5, 0.75) * (1 - smoothstep(seen, 2.6, 3)) : 0;
      const x = lerp(lerp(-9.5, -7.9, peek), -6.8, boo);
      const z = lerp(-21.4, -19.2, boo);
      shy.root.position.set(x, land(x, z) + Math.abs(Math.sin(Math.min(1, boo) * Math.PI)) * 0.8 - 0.1, z);
      shy.root.scale.setScalar(0.8 + boo * 0.25);
      shy.root.rotation.set(0, Math.sin(t * 1.4) * 0.2 * peek, -0.22 * peek * (1 - boo));
      shy.arms.forEach((a, i) => a.rotation.set(-0.5 * boo, 0, (i ? 1 : -1) * (0.15 + 2.3 * boo + Math.sin(t * 22) * 0.12 * boo)));
      shy.jaw.rotation.x = boo * 0.6;
      shy.head.rotation.z = 0.2 * peek * (1 - boo);
      if (boo > 0.5 && !yell.said) {
        yell.said = true;
        this.noise.roar(0.45);
      }
    };
    this.actors.push(yell);
    const novice = new THREE.Mesh(beginnerShape(), toy);
    novice.castShadow = true;
    this.actors.push({ stage: 0, root: novice, step: (t, seen) => {
      const c = (t * 0.055) % 1;
      ride(novice, lerp(-29, -14.6, c), Math.sin(t * 1.7) * 0.9);
      novice.rotation.y += Math.cos(t * 1.7) * 0.5;
      novice.rotation.z = Math.sin(t * 9) * 0.09 * (seen >= 0 ? 2.2 : 1);
      novice.scale.setScalar(0.9 * smoothstep(c, 0, 0.02) * (1 - smoothstep(c, 0.98, 1)));
    } });

    // The village: the dog would like the hot dog, and the snowman can't keep his head
    const meal = makeSkier('hotdog');
    meal.legs.forEach((l) => (l.ski.visible = false));
    meal.arms.forEach(hidePoles);
    const dog = makeDog();
    const chase = new THREE.Group();
    chase.add(meal.root, dog.root);
    this.actors.push({ stage: 1, root: chase, step: (t) => {
      const run = (o: THREE.Object3D, a: number, hop: number) => {
        const [x, z] = [-4.2 + Math.cos(a) * 4.4, -9.4 + Math.sin(a) * 2.9];
        o.position.set(x, land(x, z) + hop, z);
        o.rotation.y = Math.atan2(-Math.sin(a) * 4.4, Math.cos(a) * 2.9);
      };
      const a = t * 1.15;
      run(meal.root, a, Math.abs(Math.sin(t * 9)) * 0.22);
      run(dog.root, a - 0.52, Math.abs(Math.sin(t * 9 + 1)) * 0.25);
      meal.root.scale.setScalar(0.85);
      dog.root.scale.setScalar(0.95);
      meal.body.position.y = 0.92;
      meal.top.rotation.x = 0.25;
      meal.arms.forEach((r, i) => r.rotation.set(-2.7 + Math.sin(t * 17 + i * 2) * 0.35, 0, (i ? 1 : -1) * 0.3));
      meal.legs.forEach((l, i) => {
        const w = Math.sin(t * 13 + i * Math.PI);
        l.ski.position.set((i ? 1 : -1) * 0.13, -0.9 + Math.max(0, w) * 0.25, Math.cos(t * 13 + i * Math.PI) * 0.3);
        stand(l);
      });
      dog.legs.forEach((l, i) => (l.rotation.x = Math.sin(t * 15 + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.85));
      dog.tail.rotation.z = Math.sin(t * 20) * 0.5;
      dog.head.rotation.x = -0.15;
    } });
    const snowman = makeSkier('snowman');
    snowman.legs.forEach((l, i) => {
      l.ski.visible = false;
      l.ski.position.set((i ? 1 : -1) * 0.15, -0.93, 0);
      stand(l);
    });
    snowman.arms.forEach(hidePoles);
    snowman.body.position.y = 0.93;
    snowman.root.position.set(-6.4, land(-6.4, -4), -4);
    snowman.root.scale.setScalar(1.1);
    const neck = snowman.head.position.clone();
    this.actors.push({ stage: 1, root: snowman.root, step: (t, seen) => {
      // Waves so hard that his head comes off, catches it and pretends nothing happened
      const c = seen >= 0 ? Math.min(seen, 5.9) : t % 9;
      const pop = clamp((c - 1.6) / 1.3, 0, 1);
      snowman.head.position.set(neck.x, neck.y + Math.sin(pop * Math.PI) * 1.9, neck.z);
      snowman.head.rotation.set(pop * Math.PI * 2, 0, Math.sin(t * 6) * 0.1);
      const wave = c < 1.7 ? 1 : 0;
      const grab = pop > 0.15 && pop < 1 ? 1 : 0;
      snowman.arms[0].rotation.set(-2.7 * grab, 0, -0.3);
      snowman.arms[1].rotation.set(-2.7 * Math.max(wave, grab), 0, 0.35 + wave * Math.sin(t * 13) * 0.45);
    } });

    // The lake: a penguin who has found the best way across
    const slider = makeSkier('penguin');
    slider.legs.forEach((l) => (l.ski.visible = false));
    slider.arms.forEach(hidePoles);
    const spin = new THREE.Group();
    spin.add(slider.root);
    slider.root.rotation.x = Math.PI / 2 - 0.12;
    slider.root.position.set(0, 0.42, -0.9);
    slider.head.rotation.x = -1.15;
    slider.arms.forEach((a, i) => a.rotation.set(0.2, 0, (i ? 1 : -1) * 1.3));
    slider.legs.forEach((l, i) => {
      l.ski.position.set((i ? 1 : -1) * 0.13, -0.82, -0.1);
      stand(l);
    });
    const glide = new THREE.Group();
    glide.add(spin);
    this.actors.push({ stage: 2, root: glide, step: (t, seen) => {
      const a = t * 0.6;
      const [x, z] = [-1 + Math.sin(a) * 8.6, 8.4 + Math.sin(a * 2) * 2.1];
      glide.position.set(x, LAKE + 0.06, z);
      const face = Math.atan2(Math.cos(a) * 8.6, Math.cos(a * 2) * 4.2);
      glide.rotation.y = face + t * (seen >= 0 ? 7 : 1.7);
      slider.arms.forEach((r, i) => (r.rotation.z = (i ? 1 : -1) * (1.3 + Math.sin(t * 8) * 0.25)));
    } });

    // The ridge: a fast descent, and the reason for it
    const boarder = new THREE.Mesh(boarderShape(), toy);
    boarder.castShadow = true;
    const hunter = makeYeti();
    const hunt = new THREE.Group();
    hunt.add(boarder, hunter.root);
    const roar = { stage: 3, root: hunt, step: () => {} } as Actor;
    roar.step = (t, seen) => {
      const c = (t * 0.115) % 1;
      const z = lerp(19.5, 39, c);
      ride(boarder, Math.min(z, 36.5), Math.sin(t * 3.4) * 0.5);
      boarder.scale.setScalar(1.05 * smoothstep(c, 0, 0.03) * (1 - smoothstep(c, 0.84, 0.87)));
      const far = 3.4 + Math.sin(t * 0.9) * 0.7;
      ride(hunter.root, clamp(z - far, 18.6, 36), 0, Math.abs(Math.sin(t * 9)) * 0.25);
      hunter.root.rotation.x *= 0.3;
      hunter.root.scale.setScalar(0.72 * smoothstep(c, 0.12, 0.17) * (1 - smoothstep(c, 0.96, 1)));
      hunter.arms.forEach((a, i) => a.rotation.set(-1.7 + Math.sin(t * 9 + i * Math.PI) * 0.5, 0, (i ? 1 : -1) * 0.4));
      hunter.legs.forEach((l, i) => (l.rotation.x = Math.sin(t * 9 + i * Math.PI) * 0.9));
      hunter.jaw.rotation.x = 0.35 + Math.sin(t * 9) * 0.12;
      if (seen > 0.6 && !roar.said) {
        roar.said = true;
        this.noise.roar(0.35);
      }
    };
    this.actors.push(roar);
    // His nephew has the evening off
    const camp = new THREE.Group();
    const [cx, cz] = [-9, 32];
    camp.position.set(cx, land(cx, cz), cz);
    const imp = makeSkier('imp');
    imp.legs.forEach((l, i) => {
      l.ski.visible = false;
      l.ski.position.set((i ? 1 : -1) * 0.2, -0.32, 0.5);
      stand(l);
    });
    imp.arms.forEach(hidePoles);
    imp.body.position.y = 0.5;
    imp.root.rotation.y = 0.9;
    const seat = this.box(0x7a4727, 0, 0.12, -0.15, 1.3, 0.5, 0.5, camp);
    seat.rotation.y = 0.9;
    const flames = [[-0.12, 1.5], [0.14, 1.9]].map(([dx, size]) => {
      const f = model('flame');
      f.position.set(1.5 + dx, 0.1, 1.1);
      f.scale.setScalar(size);
      f.userData.size = size;
      f.traverse((m) => (m.castShadow = false));
      camp.add(f);
      return f;
    });
    for (const turn of [0.4, 1.7]) this.box(0x6e3f22, 1.5, 0.1, 1.1, 1.1, 0.18, 0.18, camp).rotation.y = turn;
    const stick = new THREE.Group();
    this.box(0x9a6238, 0, 0, 0.75, 0.05, 0.05, 1.5, stick);
    const sweet = this.box(0xffffff, 0, 0.02, 1.5, 0.26, 0.22, 0.26, stick);
    stick.position.set(0.4, 0.95, 0.35);
    stick.rotation.y = 0.9;
    camp.add(imp.root, stick);
    const toast = new THREE.Color(0xffffff);
    this.actors.push({ stage: 3, root: camp, step: (t, seen) => {
      flames.forEach((f, i) => f.scale.set(f.userData.size, f.userData.size * (1 + Math.sin(t * 11 + i * 2) * 0.2), f.userData.size));
      // It is never done just right
      const c = t % 12;
      (sweet.material as THREE.MeshLambertMaterial).color.copy(toast).lerp(new THREE.Color(0x2a1a14), smoothstep(c, 5, 9.5));
      const sad = smoothstep(c, 9.5, 10) * (1 - smoothstep(c, 11.6, 12));
      imp.arms.forEach((a, i) => a.rotation.set(-1.25 - (seen >= 0 && i === 0 ? 1.2 : 0), 0, (i ? 1 : -1) * 0.1 + (seen >= 0 && i === 0 ? Math.sin(t * 12) * 0.4 : 0)));
      imp.head.rotation.set(0.1 + sad * 0.5, seen >= 0 ? -0.5 : 0, Math.sin(t * 2.2) * 0.1);
      stick.rotation.x = -0.05 + sad * 0.35 + Math.sin(t * 2) * 0.03;
    } });
    for (const a of this.actors) this.scene.add(a.root);
  }

  // ---------- snow, smoke, clouds and the sky at night ----------
  private weather(): void {
    const s = this.scene;
    const random = rng(33);
    const points = (n: number, at: () => number[], look: THREE.PointsMaterial) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: n }, at).flat(), 3));
      const p = new THREE.Points(g, look);
      p.frustumCulled = false;
      s.add(p);
      return p;
    };
    this.snow = points(380, () => [(random() * 2 - 1) * 30, random() * 60 - 4, lerp(BACK, FRONT + 8, random())], new THREE.PointsMaterial({ size: 0.42, map: dot(), color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false }));
    this.stars = points(300, () => {
      const [a, b] = [Math.PI + random() * Math.PI, -0.75 + random() * 1.5];
      return [Math.cos(a) * Math.cos(b) * 330, Math.sin(b) * 330, Math.sin(a) * Math.cos(b) * 330];
    }, new THREE.PointsMaterial({ size: 2.4, sizeAttenuation: false, color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
    let n = 0;
    this.halo = points(this.glows.length + 1, () => (this.glows[n++] ?? LODGE.clone().setY(land(LODGE.x, LODGE.z) + 1.8).add(new THREE.Vector3(0, 0, 3.4))).toArray(), new THREE.PointsMaterial({ size: 17, map: softSpot(), color: 0xffa23c, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.smoke = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x8a93ad, transparent: true, opacity: 0.75, depthWrite: false }), this.chimneys.length * PUFFS);
    this.smoke.frustumCulled = false;
    s.add(this.smoke);
    const cloudy = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x5b6684 });
    for (let k = 1; k < 4; k++) {
      const puffs = [];
      for (let z = EDGES[k] + 1.4; z < EDGES[k + 1] + (k === 3 ? 4 : 0.5); z += 2.7)
        for (let x = -half(z) + 1; x < half(z); x += 3.9) {
          const [px, pz] = [x + (random() - 0.5) * 2, z + (random() - 0.5) * 1.4];
          if (k === 1 && px > 11.5 && px < 21) continue; // the ski jump is open to everybody
          puffs.push({ at: new THREE.Vector3(px, land(px, pz) + 2 + random() * 1.3, pz), r: 2.7 + random() ** 2 * 2.3, own: random() * 6.28 });
        }
      const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), cloudy, puffs.length);
      mesh.frustumCulled = false;
      mesh.castShadow = false;
      s.add(mesh);
      this.clouds.push({ mesh, puffs, gone: 0, going: false });
    }
    // Northern lights behind the peak
    const look = new THREE.ShaderMaterial({
      uniforms: { uTime: this.uTime, uNight: this.uNight }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: `uniform float uTime; varying vec2 vUv; void main() { vUv = uv; vec3 p = position; p.z += sin(p.x * .05 + uTime * .2) * 9.; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }`,
      fragmentShader: `uniform float uTime, uNight; varying vec2 vUv; void main() { float x = vUv.x * 26.;
        float rays = .55 + .25 * sin(x * 2.3 + uTime * .5 + sin(x * .7)) + .2 * sin(x * 5.1 - uTime * .8); float drift = .5 + .5 * sin(x * .34 + uTime * .11);
        float y = vUv.y; float fade = smoothstep(0., .15, y) * pow(1. - y, 1.6) * smoothstep(0., .15, vUv.x) * smoothstep(1., .85, vUv.x);
        gl_FragColor = vec4(mix(vec3(.10, .95, .50), vec3(.50, .22, .95), smoothstep(.12, .75, y)) * rays * drift * fade * uNight, 1.); }`,
    });
    const curtain = new THREE.Mesh(new THREE.PlaneGeometry(260, 60, 60, 1), look);
    curtain.position.set(0, 28, -85);
    curtain.rotation.x = -0.5;
    curtain.frustumCulled = false;
    this.lights.add(curtain);
  }

  private banner(): void {
    this.box(0xfff1d6, 0, 3.6, 0, 0.26, 7.2, 0.26, this.flag);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 8), new THREE.MeshLambertMaterial({ color: 0xffc21f }));
    ball.position.y = 7.3;
    this.cloth = new THREE.Mesh(new THREE.PlaneGeometry(7, 2.9, 14, 1).translate(3.6, 5.6, 0), new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, emissive: 0x7a1c16 }));
    this.cloth.castShadow = true;
    this.flag.add(ball, this.cloth);
    this.scene.add(this.flag);
  }
  private write(metres: number): void {
    const text = `${Math.floor(metres).toLocaleString('en')} m`;
    if (text === this.said) return;
    this.said = text;
    this.cloth.material.map?.dispose();
    this.cloth.material.map = words(text, '#e8382d', '#ffffff', 512, 212);
    this.cloth.material.needsUpdate = true;
  }

  // ---------- buttons and cards ----------
  private dom(): void {
    this.board.id = 'numbers';
    this.panel.id = 'about';
    this.lapButton.id = 'laps';
    this.lapButton.onclick = () => this.showLap((this.lap + 1) % (this.laps() + 1));
    [...ZONES, 'Ski jump'].forEach((_, i) => {
      const b = document.createElement('button');
      b.className = i === 4 ? 'stage right' : 'stage';
      b.style.setProperty('--run', ABOUT[i]?.color ?? '#b07a00');
      b.onclick = () => this.choose(i);
      this.labels.push(b);
    });
    this.host.append(this.board, ...this.labels, this.lapButton, this.panel);
    // Drag to turn the mountain; tap a place on it to go there
    let from: { x: number; y: number; id: number; turn: number; far: boolean } | null = null;
    this.host.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('#about')) return;
      from = { x: e.clientX, y: e.clientY, id: e.pointerId, turn: this.turnTo, far: false };
    });
    addEventListener('pointermove', (e) => {
      if (!this.active || !from || e.pointerId !== from.id) return;
      if (Math.hypot(e.clientX - from.x, e.clientY - from.y) > 9) from.far = true;
      if (from.far) this.turnTo = clamp(from.turn - ((e.clientX - from.x) / Math.min(innerWidth, 700)) * 1.5, -0.75, 0.75);
    });
    this.host.addEventListener('click', (e) => {
      if (from?.far) {
        e.stopPropagation();
        e.preventDefault();
      } else if (e.target === this.host) this.poke(e.clientX, e.clientY);
    }, true);
    const drop = () => {
      this.turnTo = 0;
      setTimeout(() => (from = null));
    };
    addEventListener('pointerup', drop);
    addEventListener('pointercancel', drop);
  }

  private poke(x: number, y: number): void {
    if (this.fly < 1 || this.hopping || this.chosen >= 0) return;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), this.camera);
    const hit = ray.intersectObject(this.ground!)[0]?.point;
    if (!hit) return;
    if (hit.x > 12.5 && hit.z > JUMP.z - 9 && hit.z < JUMP.z + 17) return this.choose(4);
    const k = EDGES.findIndex((e) => e > hit.z) - 1;
    if (k >= 0) this.choose(k);
  }

  private laps(): number {
    return Math.min(2, lapOf(this.save.furthest));
  }
  private showLap(n: number): void {
    this.lap = n;
    this.noise.chime(n ? [7, 3] : [3, 7]);
    this.refresh();
  }
  /** Reached on the lap that is showing. */
  private open(k: number): boolean {
    return k === 4 || this.reached >= this.lap * 4 + k;
  }
  private known(k: number): boolean {
    return k === 4 || this.reached >= k;
  }

  private refresh(): void {
    const { save } = this;
    const number = (n: number) => Math.floor(n).toLocaleString('en');
    this.board.replaceChildren(...rows([['Best score', number(save.best)], ['Best combo', '×' + save.combo], ['Skied', `${(save.total / 1000).toFixed(1)} km`]]));
    this.labels.forEach((b, i) => {
      const name = i === 4 ? 'Ski jump' : this.known(i) ? ZONES[i] : '???';
      b.replaceChildren(Object.assign(document.createElement('span'), { textContent: name }));
      b.setAttribute('aria-label', this.known(i) ? name : `Stage ${i + 1}, not reached yet`);
      b.classList.toggle('lost', !this.known(i));
    });
    const laps = this.laps();
    this.lapButton.hidden = !laps || this.chosen >= 0 || this.hopping;
    this.lapButton.textContent = `Lap ${this.lap + 1}${this.lap === 2 ? '+' : ''}`;
    this.lapButton.setAttribute('aria-label', `Showing lap ${this.lap + 1}. Show the next one`);
    this.board.hidden = this.chosen >= 0;
    for (const b of this.labels) b.hidden = this.chosen >= 0 || this.fly < 1 || this.way < 0;
    this.panel.hidden = this.chosen < 0;
    this.back.textContent = this.chosen < 0 ? '‹ Back' : '‹ Mountain';
    if (this.chosen >= 0) this.describe(this.chosen);
  }

  private describe(k: number): void {
    const { save } = this;
    const number = (n: number) => Math.floor(n).toLocaleString('en');
    const el = (tag: string, text: string) => Object.assign(document.createElement(tag), { textContent: text });
    const table = Object.assign(document.createElement('div'), { className: 'rows' });
    const go = document.createElement('button');
    const known = this.known(k);
    this.panel.style.setProperty('--run', ABOUT[k]?.color ?? '#b07a00');
    const parts: HTMLElement[] = [el('h2', k === 4 ? 'Ski jump' : known ? ZONES[k] : '???')];
    if (k === 4) {
      parts.push(el('p', 'One huge jump, three tries, and three judges. One of them is hard to please.'));
      table.append(...rows([['Best score', save.jumpBest ? number(save.jumpBest) : 'Not tried yet'], ['Longest', save.jumpFar ? `${save.jumpFar} m` : '–']]));
      go.textContent = 'Jump';
      go.onclick = () => this.act.jump();
    } else if (!known) parts.push(el('p', `${ABOUT[k].tease} Ski there to find out.`));
    else {
      const s = save.stages[k];
      parts.push(el('p', ABOUT[k].warn));
      table.append(...rows([['Best score here', s.best ? number(s.best) : '–'], ['Yetis escaped', number(s.out)], ['He caught you', s.caught === 1 ? 'once' : `${number(s.caught)} times`]]));
      const start = this.lap * LAP + k * ZONE;
      go.textContent = start ? 'Practice here' : 'Start here';
      go.onclick = () => this.act.practice(start && start + 5);
    }
    if (table.childElementCount) parts.push(table);
    const why = this.quiet ? this.quiet : k < 4 && known && !this.open(k) ? `Reach it on lap ${this.lap + 1} to practice it there.` : k < 4 && known && this.lap * 4 + k ? 'Practice runs aren’t saved.' : '';
    if (known && !this.quiet && this.open(k)) parts.push(go);
    if (why) parts.push(Object.assign(el('p', why), { className: 'fine' }));
    this.panel.replaceChildren(...parts);
  }

  private choose(k: number): void {
    if (this.hopping || this.fly < 1) return;
    this.chosen = this.spot = k;
    this.seen = 0;
    for (const a of this.actors) a.said = false;
    this.noise.thump(0.2, 220);
    this.refresh();
    this.panel.querySelector('button')?.focus({ preventScroll: true });
  }
  /** One step back. False if there is nothing to go back from. */
  out(): boolean {
    if (this.chosen < 0) return false;
    const was = this.labels[this.chosen];
    this.chosen = this.seen = -1;
    this.refresh();
    was.focus({ preventScroll: true });
    return true;
  }

  // ---------- coming and going ----------
  /** `quiet` says why nothing can be started from here, if so. */
  enter(from: Porch, wear: Wear, quiet = ''): void {
    if (!this.ground) this.build();
    this.active = true;
    this.quiet = quiet;
    this.host.hidden = false;
    this.chosen = this.seen = -1;
    this.near = this.fly = this.turn = this.turnTo = 0;
    this.way = 1;
    // Start with exactly the picture that is on the screen now
    const f = from.camera.getWorldDirection(new THREE.Vector3());
    const home = LODGE.clone().setY(land(LODGE.x, LODGE.z));
    const far = -(from.camera.position.y - from.lodge.y) / f.y;
    this.porch = {
      at: from.camera.position.clone().addScaledVector(f, far).sub(from.lodge).add(home),
      tall: far * 2 * Math.tan((FOV * Math.PI) / 360),
      up: Math.asin(-f.y),
      turn: Math.atan2(-f.x, -f.z),
    };
    // Further down the mountain the lodge is out of sight, so start from just above the model instead
    const away = from.skier.distanceTo(from.lodge) > 30;
    if (away) {
      const [all] = this.shots();
      this.porch = { ...all, tall: all.tall * 1.5, up: 0.85 };
    }
    this.camp = from.camp;
    if (this.camp) {
      this.scene.add(this.camp.root);
      this.camp.root.position.copy(home).sub(from.lodge);
      this.camp.house.visible = false; // the model has its own
    }
    this.me?.root.removeFromParent();
    this.me = makeSkier(wear.who, wear);
    this.me.root.scale.setScalar(1.25);
    this.me.root.position.copy(away ? new THREE.Vector3(6.2, 0, 2) : from.skier.clone().sub(from.lodge)).add(home);
    this.me.body.position.y = 0.88;
    this.me.top.rotation.x = 0.15;
    this.me.tail.rotation.x = -1.4;
    this.me.arms.forEach((a, i) => a.rotation.set(0, 0, (i ? 1 : -1) * 0.12));
    this.me.legs.forEach((l, i) => {
      l.ski.position.set((i ? 1 : -1) * 0.18, -0.88, 0);
      stand(l);
    });
    this.scene.add(this.me.root);

    this.marked = this.hopFrom = Math.min(this.save.mapped, this.save.furthest);
    this.hopping = this.save.furthest > this.marked;
    this.hopTime = this.lastHop = 0;
    this.reached = level(this.marked);
    this.lap = Math.min(2, lapOf(this.marked));
    this.night = this.lap ? 1 : 0;
    this.light = copyMood(moodAt(this.night ? ZONE * 3 : 0));
    this.clouds.forEach((c, i) => Object.assign(c, { gone: this.known(i + 1) ? 1 : 0, going: false }));
    this.refresh();
  }
  /** Back to the lodge, or away at once. */
  leave(slowly: boolean): void {
    if (this.save.mapped !== this.save.furthest) {
      this.save.mapped = this.save.furthest;
      store(this.save);
    }
    this.host.hidden = true;
    this.chosen = -1;
    this.way = -1;
    if (!slowly) this.active = false;
  }

  // ---------- every frame ----------
  private shots(): [Shot, Shot] {
    const wide = innerWidth / innerHeight;
    const upright = wide < 1;
    const tall = upright ? Math.max(100, 54 / wide) : 101;
    const all: Shot = { at: new THREE.Vector3(upright ? 0 : -tall * Math.min(0.12, (wide - 1) * 0.2), upright ? 30 : 26, 0), tall, up: 0.42, turn: 0 };
    const [x, z] = this.spot === 4 ? [JUMP.x - 1, JUMP.z + 2.5] : ABOUT[this.spot].sees;
    const size = Math.max(this.spot === 4 ? 24 : 25, (this.spot === 4 ? 21 : 27) / wide);
    // Beside the card, or above it on an upright screen
    const at = new THREE.Vector3(x + (upright ? 0 : size * wide * (this.spot === 4 ? 0.1 : 0.17)), land(clamp(x, -12, 12), z) + 1.5, z);
    if (upright) at.add(new THREE.Vector3(0, -Math.cos(0.68), Math.sin(0.68)).multiplyScalar(size * 0.21));
    return [all, { at, tall: size, up: 0.68, turn: 0 }];
  }

  private look(dt: number): void {
    this.near += ((this.chosen >= 0 ? 1 : 0) - this.near) * ease(dt, 4.5);
    this.turn += (this.turnTo - this.turn) * ease(dt, this.turnTo ? 12 : 4);
    const [all, close] = this.shots();
    const mix = (a: Shot, b: Shot, k: number): Shot => ({ at: a.at.clone().lerp(b.at, k), tall: a.tall * (b.tall / a.tall) ** k, up: lerp(a.up, b.up, k), turn: lerp(a.turn, b.turn, k) });
    const shot = mix(mix(this.porch, all, soft(this.fly)), close, this.near);
    const turn = shot.turn + this.turn * (1 - this.near * 0.35);
    const far = shot.tall / (2 * Math.tan((FOV * Math.PI) / 360));
    const c = this.camera;
    // Turning goes round the middle of the mountain, not round what is in the middle of the picture
    const middleAt = new THREE.Vector3(this.near > 0.5 ? shot.at.x : 0, shot.at.y, shot.at.z);
    const off = shot.at.x - middleAt.x;
    const at = middleAt.add(new THREE.Vector3(Math.cos(turn) * off, 0, -Math.sin(turn) * off));
    c.position.set(at.x + Math.sin(turn) * Math.cos(shot.up) * far, at.y + Math.sin(shot.up) * far, at.z + Math.cos(turn) * Math.cos(shot.up) * far);
    c.lookAt(at);
    if (c.aspect !== innerWidth / innerHeight) {
      c.aspect = innerWidth / innerHeight;
      c.updateProjectionMatrix();
    }
    c.updateMatrixWorld();
  }

  /** The flag hops from the last place shown to the new one, and clouds clear as it reaches them. */
  private hop(dt: number): void {
    const to = this.save.furthest;
    if (this.hopping && this.fly >= 1) {
      this.hopTime += dt;
      const long = clamp(1.2 + (to - this.hopFrom) / 1500, 1.6, 6);
      const k = clamp(this.hopTime / long, 0, 1);
      this.marked = lerp(this.hopFrom, to, k < 1 ? 1 - (1 - k) ** 1.4 : 1);
      const beat = Math.floor(this.hopTime / 0.36);
      if (beat !== this.lastHop && k < 1) this.noise.thump(0.22, 260);
      this.lastHop = beat;
      const now = level(this.marked);
      if (now > this.reached) {
        this.reached = now;
        if (now < 4) {
          Object.assign(this.clouds[now - 1], { going: true });
          this.noise.chime([12, 19, 24]);
        } else if (now % 4 === 0) this.noise.chime([19, 15, 12, 7]);
        this.lap = Math.min(2, lapOf(this.marked));
        this.refresh();
      }
      if (k >= 1) {
        this.hopping = false;
        this.noise.chime();
        this.save.mapped = to;
        store(this.save);
        this.refresh();
      }
    }
    const shown = Math.min(2, lapOf(this.marked)) === this.lap;
    this.flag.visible = to > 0 && shown && (this.marked > 0 || this.fly >= 1);
    if (!this.flag.visible) return;
    const z = downTo(this.marked % LAP);
    const x = across(z);
    const jump = this.hopping && this.fly >= 1 ? Math.abs(Math.sin((this.hopTime / 0.36) * Math.PI)) * 1.6 : 0;
    this.flag.position.set(x, land(x, z) - 0.2 + jump, z);
    this.flag.rotation.set(0, this.turn * 0.8, jump * 0.08);
    this.flag.scale.setScalar(lerp(1, 0.55, this.near));
    this.write(this.marked);
    const p = this.cloth.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 1.1 - this.time * 5) * 0.05 * p.getX(i));
    p.needsUpdate = true;
  }

  /** True while the camera is still on its way somewhere. */
  get busy(): boolean {
    return this.fly < 1 || this.hopping;
  }

  draw(dt: number): void {
    this.time += dt;
    const t = this.time;
    const calm = this.save.steady;
    const was = this.fly;
    this.fly = clamp(this.fly + (this.way * dt) / (calm ? 0.5 : this.way > 0 ? 2.3 : 1.25), 0, 1);
    if (this.fly === 1 && was < 1) this.refresh();
    if (this.fly === 0 && this.way < 0) {
      this.active = false;
      return;
    }
    if (this.seen >= 0) this.seen += dt;
    this.look(dt);
    this.hop(dt);
    const grown = this.camp ? soft(clamp((this.fly - 0.04) / 0.4, 0, 1)) : 1;
    if (grown !== this.grown) for (const g of this.grow) g(grown);
    this.grown = grown;
    this.camp?.sink(smoothstep(this.fly, 0.12, 0.42), true);

    // Day or night
    this.night += ((this.lap ? 1 : 0) - this.night) * ease(dt, 2.2);
    drift(this.light, moodAt(this.lap && this.way > 0 ? ZONE * 3 : 0), ease(dt, 2.2));
    const l = this.light;
    this.sun.color.copy(l.sun);
    this.sun.intensity = l.sunPower * 0.95;
    this.sky.color.copy(l.sky);
    this.sky.groundColor.copy(l.snow);
    this.sky.intensity = l.skyPower * lerp(1, 0.72, soft(this.fly));
    // The light starts where the lodge has it, and comes round to the front of the mountain
    this.sun.position.copy(this.sun.target.position).add(new THREE.Vector3(-62, lerp(49, 58, this.fly), lerp(-44, 30, soft(this.fly))));
    const lodgeSnow = new THREE.Color(0xeaf4ff);
    (this.scene.background as THREE.Color).copy(lodgeSnow).lerp(new THREE.Color(0xa9d4f8), soft(this.fly)).lerp(new THREE.Color(0x1a2858), this.night);
    this.uTime.value = t;
    this.uNight.value = this.night * 0.9;
    this.lights.visible = this.night > 0.02;
    (this.stars.material as THREE.PointsMaterial).opacity = this.night;
    (this.halo.material as THREE.PointsMaterial).opacity = this.night * (0.68 + 0.05 * Math.sin(t * 9) * Math.sin(t * 5.3));
    this.halo.visible = this.night > 0.02 && (this.reached >= 1);

    for (const a of this.actors) {
      const there = a.stage < 0 || a.stage === 4 || this.reached >= a.stage;
      a.root.visible = there;
      if (there) a.step(t, this.chosen === a.stage ? this.seen : -1, dt);
    }
    this.blow(dt);
    const flakes = this.snow.geometry.attributes.position;
    for (let i = 0; i < flakes.count; i++) {
      const y = flakes.getY(i) - dt * (1.6 + (i % 5) * 0.25);
      flakes.setXYZ(i, flakes.getX(i) + Math.sin(t + i) * dt * 0.5, y < -4 ? y + 60 : y, flakes.getZ(i));
    }
    flakes.needsUpdate = true;
    const M = new THREE.Matrix4();
    let n = 0;
    for (const [i, c] of this.chimneys.entries()) for (let k = 0; k < PUFFS; k++) {
      const a = (t * 0.2 + k / PUFFS + i * 0.37) % 1;
      const r = (0.14 + a * 0.62) * (1 - a ** 3) * (i ? 0.75 : 1);
      M.makeScale(r, r, r).setPosition(c.x + a * a * 1.7 + Math.sin(t + k) * 0.1, c.y + a * 3.2, c.z);
      this.smoke.setMatrixAt(n++, M);
    }
    // No smoke from houses that are still under the clouds
    this.smoke.count = this.reached >= 1 ? n : PUFFS;
    this.smoke.instanceMatrix.needsUpdate = true;
    this.place();
    this.renderer.render(this.scene, this.camera);
  }

  private blow(dt: number): void {
    const M = new THREE.Matrix4();
    for (const c of this.clouds) {
      if (c.going) c.gone = Math.min(1, c.gone + dt / 1.7);
      c.mesh.visible = c.gone < 1;
      if (!c.mesh.visible) continue;
      const k = c.gone * c.gone;
      c.puffs.forEach((p, i) => {
        const side = p.at.x < 0 ? -1 : 1;
        const r = p.r * (1 - k) * (1 + Math.sin(this.time * 0.9 + p.own) * 0.04);
        M.makeScale(r, r * 0.78, r).setPosition(p.at.x + side * k * 34 + Math.sin(this.time * 0.35 + p.own) * 0.45, p.at.y + k * 7 + Math.sin(this.time * 0.5 + p.own * 2) * 0.18, p.at.z);
        c.mesh.setMatrixAt(i, M);
      });
      c.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** Puts the names beside their places, or over the edge of the mountain where the screen is narrow. */
  private place(): void {
    const at = [-23, -6, 9.5, 26.5, JUMP.z + 5];
    this.labels.forEach((b, i) => {
      if (b.hidden) return;
      const side = i === 4 ? 1 : -1;
      const x = side * (half(at[i]) - 0.5);
      const v = new THREE.Vector3(x, land(x, at[i]) + 2, at[i]).project(this.camera);
      const [w, h] = [b.offsetWidth, b.offsetHeight];
      const px = clamp(((v.x + 1) / 2) * innerWidth + (side < 0 ? -w - 4 : 4), 6, innerWidth - w - 6);
      b.style.transform = `translate(${Math.round(px)}px, ${Math.round(((1 - v.y) / 2) * innerHeight - h / 2)}px)`;
    });
  }
}

/** The top of a house is the top of its chimney. */
function highest(name: string): THREE.Vector3 {
  const best = new THREE.Vector3(0, -Infinity, 0);
  for (const { geometry } of shapes(name)) {
    const p = geometry.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > best.y) best.fromBufferAttribute(p, i);
  }
  return best;
}

function rows(list: [string, string][]): HTMLElement[] {
  return list.flatMap(([a, b]) => [Object.assign(document.createElement('b'), { textContent: a }), Object.assign(document.createElement('span'), { textContent: b })]);
}

/** Words on a plain board or flag, as large as fits. */
function words(text: string, back: string, front = '#22263a', w = 448, h = 208): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  [c.width, c.height] = [w, h];
  const g = c.getContext('2d')!;
  g.fillStyle = back;
  g.fillRect(0, 0, w, h);
  g.fillStyle = front;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const lines = text.split('\n');
  let size = (h * 0.72) / lines.length;
  do g.font = `400 ${size}px ${FONT}`;
  while (lines.some((l) => g.measureText(l).width > w * 0.9) && (size -= 3) > 10);
  lines.forEach((l, i) => g.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * size * 1.12 + 3));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function softSpot(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const f = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [at, a] of [[0, 1], [0.2, 0.5], [0.5, 0.14], [1, 0]]) f.addColorStop(at, `rgba(255,255,255,${a})`);
  g.fillStyle = f;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
function dot(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(16, 16, 13, 0, 7);
  g.fill();
  return new THREE.CanvasTexture(c);
}
