// The start of the mountain, which is also the menu: the lodge, whose door is the wardrobe, and signs in the snow.
// Each sign is a real thing here, with an invisible button over it (see `spots`). Everything is placed relative to
// where a run starts. The skier waits a little further up, on the other side of the START sign.
import * as THREE from 'three';
import { model, shapes } from './models';

const { clamp } = THREE.MathUtils;
export const SIGN_FONT = `Lilita, ui-rounded, 'Trebuchet MS', sans-serif`;
const [POST, WOOD, SNOW, PAPER] = [0x8a5a3c, '#b67a48', 0xf4f8ff, '#fff6e4'];

/** Across, down the slope, and size. */
type Spot = [number, number, number];
interface Layout { stand: [number, number]; lodge: [number, number]; start: Spot; jump: Spot; map: Spot; sees: [x: number, z: number, wide: number, tall: number] }
const WIDE: Layout = { stand: [0, -7.6], lodge: [-6.2, -9.6], start: [0, -1.1, 1.45], jump: [5.9, -8.6, 1.1], map: [6.7, -2.4, 1.1], sees: [-0.3, -6.2, 21, 14.6] };
const TALL: Layout = { stand: [3.4, -8.2], lodge: [-1.5, -10.4], start: [0, -1.1, 1.6], jump: [-2.1, 3.7, 1.02], map: [2.1, 3.7, 1.02], sees: [-0.5, -4.7, 10.6, 17.5] };

/** How long the picture of the skier takes to catch up with the real one after START, in seconds. */
export const CATCH = 1.5;
/** How far behind the picture still is, from 1 to 0. */
export const behind = (time: number): number => (time >= CATCH ? 0 : (Math.cos((Math.PI * time) / CATCH) + 1) / 2);

export type Name = 'start' | 'jump' | 'map' | 'door' | 'note' | 'me';
/** What is written on the signs. The note is pinned to the START sign, or to the ski jump's. */
export interface Words { start: string; jump: string; best: string; note: string; on: 'start' | 'jump' }

interface Bit { o: THREE.Object3D; home: THREE.Vector3; tilt: THREE.Euler; v: THREE.Vector3; spin: THREE.Vector3; low: number }

/** A painted board on two posts. It is made of `across` by `down` pieces, so that it can break. */
class Sign {
  readonly root = new THREE.Group();
  readonly bits: Bit[] = [];
  private look = painted();
  private said = '';
  hot = 0;
  constructor(private color: string, across = 1, down = 1, private trail = false) {
    const [w, h] = [3.5, 1.7];
    const board = new THREE.Group();
    for (let i = 0; i < across; i++) for (let j = 0; j < down; j++) {
      // Neighbouring rows break in different places
      const cut = (k: number) => clamp(k / across + (k % across ? ((j % 2) - 0.5) * 0.14 : 0), 0, 1);
      const [a, b] = [cut(i), cut(i + 1)];
      const g = new THREE.BoxGeometry((b - a) * w, h / down, 0.13);
      const uv = g.attributes.uv;
      for (let k = 0; k < uv.count; k++) {
        const front = k >= 16 && k < 20; // the other sides are plain wood, from the strip at the bottom of the picture
        uv.setXY(k, front ? a + uv.getX(k) * (b - a) : 0.5, front ? 0.12 + 0.88 * (1 - (j + 1 - uv.getY(k)) / down) : 0.05);
      }
      const o = new THREE.Mesh(g, this.look);
      o.position.set(((a + b) / 2 - 0.5) * w, (0.5 - (j + 0.5) / down) * h, 0);
      board.add(o);
      this.bits.push(this.bit(o, 0.2));
    }
    board.position.set(0, 1.75, -0.2);
    board.rotation.x = -0.55;
    const posts = [-1, 1].map((s) => {
      const p = new THREE.Group();
      const add = (geo: THREE.BufferGeometry, color_: number, y: number, sy = 1) => {
        const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: color_ }));
        m.position.y = y;
        m.scale.y = sy;
        p.add(m);
      };
      add(new THREE.CylinderGeometry(0.09, 0.1, 2.6, 9), POST, 1.3);
      add(new THREE.SphereGeometry(0.15, 9, 6), SNOW, 2.62, 0.6);
      p.position.set(s * 1.35, 0, -0.8);
      const heap = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 8), new THREE.MeshLambertMaterial({ color: SNOW }));
      heap.position.copy(p.position);
      heap.scale.y = 0.45;
      this.root.add(heap);
      return p;
    });
    this.snow = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 8), new THREE.MeshLambertMaterial({ color: SNOW }));
    this.snow.position.set(0, 2.52, -0.64);
    this.snow.scale.set(1.75, 0.13, 0.17);
    this.root.add(board, this.snow, ...posts);
    posts.forEach((p) => this.bits.push(this.bit(p, 0.1)));
    this.root.traverse((m) => (m.castShadow = m.receiveShadow = true));
  }
  readonly snow: THREE.Mesh;

  private bit(o: THREE.Object3D, low: number): Bit {
    return { o, home: o.position.clone(), tilt: o.rotation.clone(), v: new THREE.Vector3(), spin: new THREE.Vector3(), low };
  }
  /** All in one piece again. */
  mend(): void {
    for (const b of this.bits) {
      b.o.position.copy(b.home);
      b.o.rotation.copy(b.tilt);
      b.v.set(0, 0, 0);
    }
    this.snow.visible = true;
  }

  write(text: string): void {
    if (text === this.said) return;
    this.said = text;
    this.look.map?.dispose();
    this.look.map = picture(512, 284, (g) => {
      g.fillStyle = WOOD;
      g.fillRect(0, 0, 512, 284);
      g.fillStyle = '#8f5a33';
      for (const y of [82, 166]) g.fillRect(0, y, 512, 4);
      if (this.color) {
        g.fillStyle = this.color;
        g.beginPath();
        g.roundRect(14, 13, 484, 224, 22);
        g.fill();
        g.strokeStyle = PAPER;
        g.lineWidth = 8;
        g.beginPath();
        g.roundRect(29, 28, 454, 194, 14);
        g.stroke();
      }
      g.fillStyle = PAPER;
      letters(g, text, this.trail ? 176 : 256, 127, this.trail ? 262 : 400, 172);
      if (!this.trail) return;
      const run = [[398, 40], [432, 84], [366, 124], [424, 166], [388, 212]];
      g.lineWidth = 17;
      g.lineCap = 'round';
      ['#5fd3a0', '#7db4ff', '#ff6b5e', '#22263a'].forEach((c, k) => {
        g.strokeStyle = c;
        g.beginPath();
        g.moveTo(run[k][0], run[k][1]);
        g.lineTo(run[k + 1][0], run[k + 1][1]);
        g.stroke();
      });
    });
    this.look.emissiveMap = this.look.map;
    this.look.needsUpdate = true;
  }
}

export class Camp {
  readonly root = new THREE.Group();
  readonly lodge = new THREE.Group();
  /** The model alone. The trail map has its own copy of it. */
  readonly house = model('lodge');
  private signs = { start: new Sign('#e8382d', 3, 3), jump: new Sign('#cf8400'), map: new Sign('', 1, 1, true) };
  private tag = new Sign('');
  private kicker = new THREE.Group();
  private hinge = new THREE.Group();
  private best: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshLambertMaterial>;
  private plaque = new THREE.Group();
  private note: THREE.Mesh<THREE.BoxGeometry, THREE.MeshLambertMaterial>;
  private noteBit: Bit;
  private saidBest = '';
  private saidNote = '';
  private place = WIDE;
  private height: (x: number, z: number) => number = () => 0;
  /** 0 when the signs beside the lane stand, 1 when they have ducked into the snow. */
  private duck = 0;
  private broken = -1;
  private time = 0;
  hot: Name | null = null;

  constructor() {
    const box = (color: number, w: number, h: number, d: number, x: number, y: number, z: number, on: THREE.Object3D) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color }));
      m.position.set(x, y, z);
      m.castShadow = m.receiveShadow = true;
      on.add(m);
      return m;
    };
    this.lodge.add(this.house);
    this.lodge.rotation.y = 0.22;
    // A door that opens, in front of the one in the model, with firelight behind it
    const inside = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 1.98), new THREE.MeshBasicMaterial({ color: 0xffc46b }));
    inside.position.set(0.95, 1.0, 2.115);
    this.lodge.add(inside);
    for (const s of [-1, 1]) box(0x5a3420, 0.12, 2.1, 0.3, 0.95 + s * 0.58, 1.03, 2.08, this.lodge);
    box(0x5a3420, 1.28, 0.12, 0.3, 0.95, 2.05, 2.08, this.lodge);
    this.hinge.position.set(0.43, 1.0, 2.17);
    this.lodge.add(this.hinge);
    box(0x8e2f2a, 1.04, 1.95, 0.08, 0.52, 0, 0, this.hinge);
    for (const y of [-0.5, 0.42]) box(0xa63a33, 0.76, 0.68, 0.03, 0.52, y, 0.05, this.hinge);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshLambertMaterial({ color: 0xffd23f }));
    knob.position.set(0.92, 0, 0.1);
    this.hinge.add(knob);
    // The best score, under the game's name
    box(0x5a3420, 3.0, 0.62, 0.09, 0, 0, -0.06, this.plaque);
    this.best = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 0.54), painted());
    this.plaque.add(this.best);
    this.plaque.position.set(0, 2.32, 2.5);
    this.plaque.rotation.x = -0.42;
    this.lodge.add(this.plaque);
    this.tag.write('WARDROBE');
    this.tag.root.scale.setScalar(0.62);
    this.tag.root.position.set(2.75, 0, 3.1);
    this.lodge.add(this.tag.root);

    this.note = new THREE.Mesh(new THREE.BoxGeometry(3.3, 1.05, 0.03), painted());
    this.note.position.set(0.1, 0.66, 0.62);
    this.note.rotation.set(-0.55, 0, 0.035);
    this.note.castShadow = true;
    this.noteBit = { o: this.note, home: this.note.position.clone(), tilt: this.note.rotation.clone(), v: new THREE.Vector3(), spin: new THREE.Vector3(), low: 0.05 };
    for (const p of shapes('ramp')) {
      const m = new THREE.Mesh(p.geometry, p.look);
      m.castShadow = m.receiveShadow = true;
      this.kicker.add(m);
    }
    this.kicker.scale.setScalar(0.75);
    this.signs.map.write('TRAIL\nMAP');
    this.root.add(this.lodge, this.kicker, ...Object.values(this.signs).map((s) => s.root));
  }

  /** Where the skier waits, seen from where the run starts. */
  get stand(): [number, number] {
    return this.place.stand;
  }
  /** What the camera should show before a run: the middle, and how many metres fit from top to bottom. */
  frame(aspect: number): { x: number; z: number; tall: number } {
    const [x, z, wide, tall] = this.place.sees;
    return { x, z, tall: Math.max(tall, wide / aspect) };
  }

  arrange(aspect: number): void {
    this.place = aspect < 1 ? TALL : WIDE;
    this.settle();
  }
  /** Puts everything on the snow of this mountain. */
  ground(height: (x: number, z: number) => number): void {
    this.height = height;
    this.settle();
  }
  private settle(): void {
    const { lodge, start, jump, map } = this.place;
    this.lodge.position.set(lodge[0], 0, lodge[1]);
    for (const [k, [x, z, size]] of Object.entries({ start, jump, map })) {
      const { root } = this.signs[k as 'start'];
      root.position.set(x, this.height(x, z), z);
      root.scale.setScalar(size);
      root.rotation.y = k === 'start' ? 0 : -x * 0.012;
    }
    this.kicker.visible = this.place === WIDE;
    this.kicker.position.set(jump[0] + 3.1, this.height(jump[0] + 3.1, jump[1]), jump[1] + 0.6);
  }

  write(w: Words): void {
    this.signs.start.write(w.start);
    this.signs.jump.write(w.jump);
    this.plaque.visible = !!w.best;
    if (w.best && w.best !== this.saidBest) {
      this.saidBest = w.best;
      this.best.material.map?.dispose();
      this.best.material.map = picture(580, 108, (g) => {
        g.fillStyle = '#7a4727';
        g.fillRect(0, 0, 580, 108);
        g.fillStyle = '#ffd98a';
        letters(g, w.best, 290, 56, 540, 88);
      });
      this.best.material.emissiveMap = this.best.material.map;
      this.best.material.needsUpdate = true;
    }
    this.note.visible = !!w.note;
    this.signs[w.on].root.add(this.note);
    if (!w.note || w.note === this.saidNote) return;
    this.saidNote = w.note;
    this.note.material.map?.dispose();
    this.note.material.map = picture(660, 210, (g) => {
      g.fillStyle = PAPER;
      g.fillRect(0, 0, 660, 210);
      g.fillStyle = '#e8382d';
      for (const x of [26, 634]) {
        g.beginPath();
        g.arc(x, 24, 11, 0, 7);
        g.fill();
      }
      g.fillStyle = '#5a3420';
      letters(g, w.note, 330, 108, 580, 184);
    });
    this.note.material.emissiveMap = this.note.material.map;
    this.note.material.needsUpdate = true;
  }

  /** Whole again. `alone` leaves out the signs beside the lane, for runs that don't start from here. */
  reset(alone: boolean): void {
    this.broken = -1;
    this.duck = alone ? 1 : 0;
    this.signs.start.mend();
    this.unpin();
  }
  private unpin(): void {
    const { o, home, tilt, v } = this.noteBit;
    o.position.copy(home);
    o.rotation.copy(tilt);
    v.set(0, 0, 0);
  }

  /** Moves things along. `at` is the picture of the skier. Returns true at the moment the START sign breaks. */
  step(dt: number, title: boolean, at: { x: number; y: number }, speed: number): boolean {
    this.time += dt;
    this.duck = clamp(this.duck + (title ? -dt / 0.4 : dt / 0.3), 0, 1);
    this.sink(this.duck * this.duck);
    for (const [k, s] of Object.entries({ ...this.signs, door: this.tag })) {
      s.hot += ((this.hot === k ? 1 : 0) - s.hot) * (1 - Math.exp(-dt * 12));
      s.root.rotation.z = Math.sin(this.time * 9) * 0.035 * s.hot;
    }
    const start = this.place.start;
    const crash = !title && this.broken < 0 && at.y > start[1] - 0.55 && at.y < start[1] + 4;
    if (crash) this.smash(at.x - start[0], speed);
    if (this.broken < 0) return false;
    this.broken += dt;
    if (this.broken > 5) return false;
    const floor = this.signs.start.root.scale.x;
    for (const b of [...this.signs.start.bits, this.noteBit]) {
      if (b === this.noteBit && this.note.parent !== this.signs.start.root) continue;
      const { o, v, spin } = b;
      v.y -= (14 / floor) * dt;
      o.position.addScaledVector(v, dt);
      o.rotation.x += spin.x * dt;
      o.rotation.y += spin.y * dt;
      o.rotation.z += spin.z * dt;
      // The pieces of the board are measured from its middle, which is up on the posts
      const low = b.low - (o.parent === this.signs.start.root ? 0 : 1.75);
      if (o.position.y < low && v.y < 0) {
        o.position.y = low;
        v.set(v.x * 0.55, v.y < -2 ? -v.y * 0.35 : 0, v.z * 0.55);
        spin.multiplyScalar(0.4);
        if (!v.y) {
          // Lies flat in the end
          o.rotation.x += (Math.round(o.rotation.x / Math.PI - 0.5) * Math.PI + Math.PI / 2 - o.rotation.x) * Math.min(1, dt * 10);
          spin.set(0, spin.y * 0.8, 0);
        }
      }
    }
    return crash;
  }

  private smash(off: number, speed: number): void {
    this.broken = 0;
    const { start } = this.signs;
    start.snow.visible = false;
    for (const b of start.bits) {
      const post = b.low === 0.1;
      const x = (post ? b.home.x : b.home.x - off) || 0.1;
      const near = Math.exp(-Math.abs(x) * 0.7);
      b.v.set(Math.sign(x) * (2 + Math.random() * 3.5) + x, (post ? 1.2 : 4.2) + Math.random() * 3.4 * near, speed * (0.25 + 0.4 * near) * (post ? 0.35 : 1) * (0.7 + Math.random() * 0.5));
      b.spin.set((Math.random() - 0.3) * 13, (Math.random() - 0.5) * 9, -Math.sign(x) * (1 + Math.random() * 8)).multiplyScalar(post ? 0.3 : 1);
    }
    this.noteBit.v.set(1.5, 5.5, speed * 0.2);
    this.noteBit.spin.set(3, 4, 2);
  }

  /** How far the signs beside the lane have gone down, 0 to 1. */
  sink(k: number, all = false): void {
    for (const n of all ? (['start', 'jump', 'map'] as const) : (['jump', 'map'] as const)) {
      const { root } = this.signs[n];
      const [x, z, size] = this.place[n];
      root.position.y = this.height(x, z) - k * 3.6 * size;
      root.visible = k < 1;
    }
    this.kicker.position.y = this.height(this.kicker.position.x, this.kicker.position.z) - k * 1.6;
  }

  /** 0 is shut and 1 wide open. */
  set door(k: number) {
    this.hinge.rotation.y = -1.9 * k;
  }
  /** A way in: `k` from 0, a few steps in front of the door, to 1, on the doorstep. */
  way(k: number): { eye: THREE.Vector3; at: THREE.Vector3 } {
    this.lodge.updateWorldMatrix(true, false);
    return { eye: this.lodge.localToWorld(new THREE.Vector3(0.95, 1.6 - 0.35 * k, 7 - 4.2 * k)), at: this.lodge.localToWorld(new THREE.Vector3(0.95, 1.15, 2.1)) };
  }

  /** The part of the screen each thing covers, in pixels, for its button. */
  spots(camera: THREE.Camera, me: THREE.Vector3): Record<Name, [x: number, y: number, w: number, h: number]> {
    this.root.updateWorldMatrix(true, true);
    const box = (o: THREE.Object3D | null, x: number, y0: number, y1: number, z0: number, z1: number, mid = 0): [number, number, number, number] => {
      const p = [[mid - x, y0, z0], [mid + x, y0, z0], [mid - x, y1, z1], [mid + x, y1, z1]].map(([a, b, c]) => {
        const v = new THREE.Vector3(a, b, c);
        (o ? o.localToWorld(v) : v.add(me)).project(camera);
        return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight];
      });
      const [xs, ys] = [p.map((a) => a[0]), p.map((a) => a[1])];
      return [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
    };
    const board = (s: Sign) => box(s.root, 1.8, 1.0, 2.6, 0.25, -0.65);
    return {
      start: board(this.signs.start),
      jump: board(this.signs.jump),
      map: board(this.signs.map),
      door: box(this.lodge, 1.75, 0, 2.1, 3.3, 2.2, 2),
      note: box(this.note, 1.65, -0.5, 0.5, 0, 0),
      me: box(null, 0.6, 0, 2.1, 0.2, 0),
    };
  }
  get noted(): boolean {
    return this.note.visible;
  }
}

/** An empty chair and the piece of cable it hangs from, along x. It comes by to pick somebody up. */
export function makeChair(cable = 0): THREE.Group {
  const g = new THREE.Group();
  const box = (color: number, w: number, h: number, d: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color }));
    m.position.set(x, y, z);
    m.castShadow = true;
    g.add(m);
  };
  box(0x5d6b85, 0.09, 1.8, 0.09, 0, -0.9, -0.3);
  box(0x5d6b85, 0.09, 0.09, 0.4, 0, -0.02, -0.12);
  box(0xe0343c, 1.5, 0.1, 0.6, 0, -2.1, 0.06);
  box(0xe0343c, 1.5, 0.62, 0.09, 0, -1.74, -0.24);
  for (const s of [-1, 1]) box(0x5d6b85, 0.07, 0.4, 0.5, s * 0.74, -1.92, 0.04);
  if (cable) box(0x2e3448, 0.07, 0.07, cable, 0, 0.05, 0);
  return g;
}

/** The sun is behind the signs, so their paint shines a little by itself. */
const painted = () => new THREE.MeshLambertMaterial({ emissive: 0x6a6a6a });

function picture(w: number, h: number, paint: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  [c.width, c.height] = [w, h];
  paint(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
/** Lines of text around a point, as large as fits. */
function letters(g: CanvasRenderingContext2D, text: string, x: number, y: number, w: number, h: number): void {
  const lines = text.split('\n');
  let size = h / lines.length;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  do g.font = `400 ${size}px ${SIGN_FONT}`;
  while (lines.some((l) => g.measureText(l).width > w) && (size -= 2) > 10);
  lines.forEach((l, i) => g.fillText(l, x, y + (i - (lines.length - 1) / 2) * size + size * 0.03));
}
