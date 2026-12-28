// Skulls, and the visitors from other cartridges. They all face +x until turned.
import * as THREE from 'three';
import { dims } from './shade';
import { TornKit, type TornSwarm } from './torn';

const place = new THREE.Matrix4();
const local = new THREE.Matrix4();
const e = new THREE.Euler();
const q = new THREE.Quaternion();
const v = new THREE.Vector3();
const size = new THREE.Vector3();

/** All skulls together. */
export class Skulls {
  private kit = new TornKit({ bands: 4.2, shift: 0.11, chunk: 4.6, holes: 0.03 });
  private heads = this.kit.swarm('skull', 64);
  private jaws = this.kit.swarm('skull_jaw', 64);
  private eyes = new THREE.InstancedMesh(new THREE.SphereGeometry(0.105, 10, 8), new THREE.MeshBasicMaterial({ toneMapped: false }), 128);
  private n = 0;

  constructor(scene: THREE.Scene) {
    this.eyes.frustumCulled = false;
    this.eyes.setColorAt(0, new THREE.Color());
    scene.add(...this.heads.meshes, ...this.jaws.meshes, this.eyes);
  }

  /** `face` is the direction in the rules' angles, and `gape` from 0 to 1 opens the jaw. */
  add(x: number, y: number, z: number, face: number, gape: number, seed: number, color: THREE.Color, scale = 1.12): void {
    if (this.n >= 128) return;
    // Looking up a little, towards the camera
    place.compose(v.set(x, y, z), q.setFromEuler(e.set(0, -face, 0.48, 'YXZ')), size.setScalar(scale));
    this.heads.add(place, seed);
    local.makeRotationZ(-gape * 0.55).setPosition(-0.05, -0.3, 0);
    this.jaws.add(local.premultiply(place), seed);
    for (const s of [-1, 1]) {
      local.makeTranslation(0.55, 0.19, s * 0.245).premultiply(place);
      this.eyes.setMatrixAt(this.n, local);
      this.eyes.setColorAt(this.n++, color);
    }
  }
  done(): void {
    this.heads.done();
    this.jaws.done();
    this.eyes.count = this.n;
    this.eyes.instanceMatrix.needsUpdate = true;
    this.eyes.instanceColor!.needsUpdate = true;
    this.n = 0;
  }
}

/** The yeti from Yeti or Not, with its own parts and joints. */
export class YetiModel {
  readonly root = new THREE.Group();
  private from = { value: new THREE.Vector3() };
  private body = new THREE.Group();
  private head: THREE.Group;
  private jaw: THREE.Group;
  private arms: THREE.Group[];
  private legs: THREE.Group[];

  constructor() {
    const kit = new TornKit({ bands: 2.1, shift: 0.2, chunk: 2.6, holes: 0.015, from: this.from, seed: 11, furry: true });
    const part = (on: THREE.Object3D, name: string, x: number, y: number, z: number) => {
      const g = kit.model(name);
      g.position.set(x, y, z);
      on.add(g);
      return g;
    };
    part(this.body, 'yeti_body', 0, 0, 0);
    this.head = part(this.body, 'yeti_head', 0, 2.5, 0.28);
    this.jaw = part(this.head, 'yeti_jaw', 0, 0.1, 0.27);
    this.arms = [part(this.body, 'yeti_arm_l', -0.72, 2.2, 0.05), part(this.body, 'yeti_arm_r', 0.72, 2.2, 0.05)];
    this.legs = [part(this.body, 'yeti_leg_l', -0.42, 1.05, 0), part(this.body, 'yeti_leg_r', 0.42, 1.05, 0)];
    // In its own game it faces +z.
    this.body.rotation.y = Math.PI / 2;
    this.root.add(this.body);
  }

  pose(x: number, z: number, face: number, t: number, doing: 'chase' | 'eat' | 'sit'): void {
    this.root.position.set(x, 0, z);
    this.root.rotation.y = -face;
    this.from.value.set(x, 0, z);
    const step = Math.sin(t * 8);
    const run = doing === 'chase';
    this.body.position.y = doing === 'sit' ? -0.62 : run ? Math.abs(step) * 0.16 : 0;
    this.body.rotation.x = run ? 0.16 : 0;
    this.legs.forEach((l, i) => (l.rotation.x = doing === 'sit' ? -1.45 : run ? step * (i ? -0.7 : 0.7) : 0));
    this.arms.forEach((a, i) => {
      const s = i ? 1 : -1;
      a.rotation.set(doing === 'eat' ? -1.9 + Math.sin(t * 14) * 0.15 : run ? -1.35 + step * 0.25 * s : -0.3, 0, doing === 'eat' ? -s * 0.45 : s * 0.18);
    });
    // Head up, so that the camera sees his face
    this.head.rotation.set(-0.42, 0, run ? step * 0.05 : 0);
    this.jaw.rotation.x = doing === 'eat' ? 0.25 + Math.abs(Math.sin(t * 14)) * 0.35 : run ? 0.35 : 0.1;
  }
}

/** The helicopter from Apache Thunder. */
export class HeliModel {
  readonly root = new THREE.Group();
  private from = { value: new THREE.Vector3() };
  private tilt = new THREE.Group();
  private rotor: THREE.Group;
  private tail: THREE.Group;
  private blur: THREE.Mesh;

  constructor() {
    const kit = new TornKit({ bands: 2.6, shift: 0.26, chunk: 2.2, holes: 0.02, from: this.from, seed: 5 });
    const own = new THREE.Group();
    const [body, gun] = [kit.model('heli'), kit.model('chin_gun')];
    [this.rotor, this.tail] = [kit.model('rotor'), kit.model('tail_rotor')];
    this.rotor.position.set(0, 2.5, 0);
    this.tail.position.set(0.45, 2.3, -8.5);
    gun.position.set(0, -1, 3.9);
    this.blur = new THREE.Mesh(new THREE.CircleGeometry(7.2, 40).rotateX(-Math.PI / 2), dims(new THREE.MeshBasicMaterial({ color: '#b8c4d0', transparent: true, opacity: 0.05, depthWrite: false })));
    this.blur.position.y = 2.55;
    own.add(body, gun, this.rotor, this.tail, this.blur);
    own.scale.setScalar(0.45);
    own.rotation.y = Math.PI / 2;
    this.tilt.add(own);
    this.root.add(this.tilt);
  }

  pose(x: number, y: number, z: number, face: number, t: number, lean: number): void {
    this.root.position.set(x, y + Math.sin(t * 2) * 0.08, z);
    this.root.rotation.y = -face;
    this.from.value.copy(this.root.position);
    this.tilt.rotation.z = -lean * 0.2;
    this.rotor.rotation.y = t * 19;
    this.tail.rotation.x = t * 31;
  }
}

type Spot = { x: number; y: number };
/** The dog's body: a bun with a sausage in it, drawn out along a path. Its shape is worked out again every frame. */
class Bun {
  readonly geometry = new THREE.BufferGeometry();
  private rows: number;
  /** Side, height, slope of the side, slope of the height, color. */
  private ring: [number, number, number, number, THREE.Color][] = [];
  private static STEP = 4;
  private static SAUCE = 7;

  constructor(most: number) {
    const arc = (cx: number, cy: number, r: number, from: number, to: number, n: number, color: (a: number) => string) => {
      for (let i = 0; i <= n; i++) {
        const a = from + ((to - from) * i) / n;
        this.ring.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r, Math.cos(a), Math.sin(a), new THREE.Color(color(a))]);
      }
    };
    const crust = (a: number) => (Math.sin(a) < 0.1 ? '#c98d45' : Math.sin(a) < 0.75 ? '#e8b468' : '#f7d79a');
    arc(-0.3, 0.32, 0.29, -Math.PI / 2, -Math.PI * 1.75, 10, crust);
    arc(0, 0.52, 0.33, Math.PI * 0.95, Math.PI * 0.05, 10, () => '#e2521c');
    arc(0.3, 0.32, 0.29, Math.PI * 0.75, -Math.PI / 2, 10, crust);
    this.rows = (most - 1) * Bun.STEP + 1;
    const wide = this.ring.length + Bun.SAUCE;
    const n = this.rows * wide;
    const color = new Float32Array(n * 3);
    const own = new Float32Array(n * 3);
    const index: number[] = [];
    const mustard = new THREE.Color('#ffc52e');
    for (let r = 0; r < this.rows; r++)
      for (let c = 0; c < wide; c++) {
        const i = r * wide + c;
        const p = this.ring[c];
        (p ? p[4] : mustard).toArray(color, i * 3);
        own.set([r / Bun.STEP, p ? p[0] : 0, p ? p[1] : 1], i * 3);
        // The bun and the sauce are two loops that don't join.
        const next = c === this.ring.length - 1 ? 0 : c === wide - 1 ? this.ring.length : c + 1;
        if (r < this.rows - 1) index.push(i, i + wide, r * wide + next, r * wide + next, i + wide, (r + 1) * wide + next);
      }
    const g = this.geometry;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(color, 3));
    g.setAttribute('aOwn', new THREE.BufferAttribute(own, 3));
    g.setIndex(index);
  }

  /** Where the middle of the body is, `s` places behind the head. Smooth, except where it goes through a tear. */
  static along(at: Spot[], s: number): Spot {
    const i = Math.min(at.length - 2, Math.floor(s));
    const k = s - i;
    const [b, c] = [at[i], at[i + 1]];
    if (Math.hypot(b.x - c.x, b.y - c.y) > 2) return k < 0.5 ? b : c;
    const near = (p: Spot | undefined, to: Spot, other: Spot) => (p && Math.hypot(p.x - to.x, p.y - to.y) < 2 ? p : { x: 2 * to.x - other.x, y: 2 * to.y - other.y });
    const [a, d] = [near(at[i - 1], b, c), near(at[i + 2], c, b)];
    const f = (p: number, q: number, r: number, t: number) => 0.5 * (2 * q + (r - p) * k + (2 * p - 5 * q + 4 * r - t) * k * k + (3 * q - p - 3 * r + t) * k * k * k);
    return { x: f(a.x, b.x, c.x, d.x), y: f(a.y, b.y, c.y, d.y) };
  }

  bend(at: Spot[], t: number, low: number): void {
    const g = this.geometry;
    const [pos, nor] = [g.attributes.position, g.attributes.normal] as THREE.BufferAttribute[];
    const wide = this.ring.length + Bun.SAUCE;
    const rows = Math.min(this.rows, (at.length - 1) * Bun.STEP + 1);
    const breaks = new Set<number>();
    let last: Spot | null = null;
    for (let r = 0; r < rows; r++) {
      const s = Math.min(at.length - 1 - 1e-4, r / Bun.STEP);
      const p = Bun.along(at, s);
      if (last && Math.hypot(p.x - last.x, p.y - last.y) > 1.5) breaks.add(r - 1);
      last = p;
      const [a, b] = [Bun.along(at, Math.max(0, s - 0.1)), Bun.along(at, Math.min(at.length - 1 - 1e-4, s + 0.1))];
      const way = Math.atan2(a.y - b.y, a.x - b.x);
      const [sx, sz] = [-Math.sin(way), Math.cos(way)];
      const up = low + Math.max(0, Math.sin(t * 9 - s * 0.8)) * 0.07;
      for (let c = 0; c < wide; c++) {
        let [side, high, ns, nh] = this.ring[c] ?? [0, 0, 0, 0];
        if (!this.ring[c]) {
          const q = ((c - this.ring.length) / Bun.SAUCE) * Math.PI * 2;
          const wave = Math.sin(s * Math.PI * 1.6) * 0.14;
          [ns, nh] = [-Math.cos(q), Math.sin(q)];
          side = wave + ns * 0.058;
          high = 0.52 + Math.sqrt(0.33 ** 2 - wave ** 2) + 0.01 + nh * 0.05;
        }
        const i = r * wide + c;
        pos.setXYZ(i, p.x + sx * side, up + high, p.y + sz * side);
        nor.setXYZ(i, sx * ns, nh, sz * ns);
      }
    }
    // Nothing is drawn between two sides of a tear: that stretch folds up into one point.
    for (const r of breaks) for (let c = 0; c < wide; c++) pos.setXYZ((r + 1) * wide + c, pos.getX(r * wide + c), pos.getY(r * wide + c), pos.getZ(r * wide + c));
    g.setDrawRange(0, (rows - 1) * wide * 6);
    pos.needsUpdate = nor.needsUpdate = true;
  }
}

/** The sausage dog from Hot Diggity Dog. Its body follows the path that the rules give. */
export class DogModel {
  private kit = new TornKit({ bands: 4.4, shift: 0.11, chunk: 4, holes: 0.02 });
  private parts: Record<'head' | 'ear' | 'rump' | 'paw', TornSwarm>;
  private bun = new Bun(26);
  private skin: THREE.Mesh[];

  constructor(scene: THREE.Scene) {
    const make = (name: string, most: number) => {
      const s = this.kit.swarm(name, most);
      scene.add(...s.meshes);
      return s;
    };
    this.parts = { head: make('dog_head', 1), ear: make('dog_ear', 2), rump: make('dog_rump', 1), paw: make('dog_paw', 4) };
    this.skin = new TornKit({ bands: 0.9, shift: 0.11, chunk: 3.2, holes: 0.015, along: true, seed: 3 }).shape(this.bun.geometry, 'toy');
    scene.add(...this.skin);
  }

  hide(): void {
    for (const m of this.skin) m.visible = false;
    for (const s of Object.values(this.parts)) s.done();
  }

  /** `at` is the head first, then a place every 0.75. `sink` from 0 to 1 lowers it into the board. */
  pose(at: Spot[], face: number, t: number, sink = 0): void {
    const { head, ear, rump, paw } = this.parts;
    for (const m of this.skin) m.visible = true;
    const low = -sink * 1.8;
    const last = at.length - 1;
    const angle = (i: number) => {
      const [a, b] = [at[Math.max(0, i - 1)], at[Math.min(last, i + 1)]];
      return i ? Math.atan2(a.y - b.y, a.x - b.x) : face;
    };
    const set = (s: TornSwarm, x: number, y: number, z: number, turn: number, seed: number, mirror = 1) =>
      s.add(place.compose(v.set(x, y, z), q.setFromEuler(e.set(0, -turn, 0, 'YXZ')), size.set(1, 1, mirror)), seed);
    this.bun.bend(at, t, low);
    const end = at[last];
    set(rump, end.x, low + Math.max(0, Math.sin(t * 9 - last * 0.8)) * 0.07, end.y, angle(last), 23);
    // Head up, looking around a little
    const look = face + Math.sin(t * 2.2) * 0.12;
    const [p, bob] = [at[0], Math.abs(Math.sin(t * 9)) * 0.06];
    place.compose(v.set(p.x, low + 0.42 + bob, p.y), q.setFromEuler(e.set(0, -look, 0.4, 'YXZ')), size.setScalar(1.12));
    head.add(place, 20);
    for (const s of [1, -1]) {
      // Turned round for the other side. Mirroring would draw it inside out.
      local.makeRotationFromEuler(e.set(s * (0.25 + Math.sin(t * 9) * 0.16), s > 0 ? 0 : Math.PI, 0, 'XYZ')).setPosition(0.12, 0.56, -s * 0.4);
      ear.add(local.premultiply(place), 21);
    }
    for (const [i, off] of [[1, 0.1], [last - 1, 0]]) {
      const b = at[i];
      const a = angle(i);
      for (const s of [-1, 1]) {
        const stride = Math.sin(t * 9 + (s > 0 ? Math.PI : 0) + off) * 0.18;
        set(paw, b.x - Math.sin(a) * s * 0.52 + Math.cos(a) * stride, low + Math.max(0, stride) * 0.5, b.y + Math.cos(a) * s * 0.52 + Math.sin(a) * stride, a, 22 + s);
      }
    }
    for (const s of Object.values(this.parts)) s.done();
  }
}
