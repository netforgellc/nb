// The things you handle outside: tubes with fuses, the wheelbarrow, and the outline of where a tube will go.
// Plain shapes for now, like the rest of the world.
import * as THREE from 'three';
import { floorAt } from './land';
import { FALLEN, LEANS, type Spot, type Tube, type Yard } from './launchpad';
import { WRAPS } from './recipe';
import type { Vec } from './sim';

const lambert = (color: number, extra: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ color, ...extra });
const PIPE = new THREE.CylinderGeometry(0.13, 0.13, 0.95, 24, 1, true).translate(0, 0.45, 0);
const BAND = new THREE.CylinderGeometry(0.138, 0.138, 0.06, 24, 1, true);
const TRAY = new THREE.BoxGeometry(0.9, 0.24, 0.9);
const BALL = new THREE.SphereGeometry(0.13, 18, 12);
const GOLD = lambert(0xe0ad3c);
const WOOD = lambert(0x8a6a44);
const CORD = lambert(0xd9cfae);
const paper = WRAPS.map((c) => lambert(c, { side: THREE.DoubleSide }));

/** A number on a round tag, always facing you. */
function tag(n: number): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffe9b8';
  g.beginPath();
  g.arc(32, 32, 30, 0, 7);
  g.fill();
  g.fillStyle = '#7a120d';
  g.font = '800 40px Georgia, serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(n), 32, 35);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  // Dimmed, so the tags don't glow like lamps at night
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: 0x9a9a9a }));
  s.scale.setScalar(0.24);
  s.layers.set(1);
  return s;
}

const SPARKS = 46;
/** One tube standing outside, with its shell, fuse and number. */
export class TubeView {
  readonly group = new THREE.Group();
  state: 'ready' | 'burning' | 'spent';
  /** Seconds since it was lit, and how long its fuse lasts. */
  clock = 0;
  burn = 0;
  /** It will fall over before it fires. */
  tipping = false;
  creaked = false;
  private pipe: THREE.Mesh;
  private cord: THREE.Mesh;
  private curve: THREE.CatmullRomCurve3;
  private long: number;
  private label: THREE.Sprite | null = null;
  private sparks: THREE.Points | null = null;
  private vel: THREE.Vector4[] = [];

  constructor(readonly tube: Tube) {
    const angle = LEANS[tube.lean].angle;
    this.state = tube.spent ? 'spent' : 'ready';
    this.group.rotation.order = 'YXZ';
    const barrel = new THREE.Group();
    barrel.position.y = 0.12;
    barrel.rotation.x = -angle;
    this.pipe = new THREE.Mesh(PIPE, paper[tube.shell.wrap]);
    barrel.add(this.pipe);
    for (const y of [0.1, 0.84]) {
      const b = new THREE.Mesh(BAND, GOLD);
      b.position.y = y;
      barrel.add(b);
    }
    const y = 0.12 + 0.92 * Math.cos(angle);
    const z = -0.92 * Math.sin(angle);
    this.curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, y, z),
      new THREE.Vector3(0.12, y + 0.05, z + 0.16),
      new THREE.Vector3(0.26, Math.max(0.42, y * 0.75), z * 0.3 + 0.12),
      new THREE.Vector3(0.34, 0.42, 0.3),
    ]);
    this.cord = new THREE.Mesh(new THREE.TubeGeometry(this.curve, 40, 0.012, 6), CORD);
    this.long = this.cord.geometry.index!.count;
    this.cord.visible = !tube.spent;
    this.group.add(barrel, new THREE.Mesh(TRAY, WOOD), this.cord);
    this.settle();
  }
  private settle(fall = 0): void {
    const { x, z, yaw } = this.tube;
    this.group.position.set(x, (floorAt(x, z) ?? 0) + Math.sin(fall) * 0.25, z);
    this.group.rotation.set(-fall, yaw, 0);
  }
  number(n: number): void {
    this.dropLabel();
    this.label = tag(n);
    this.label.position.set(-0.36, 0.42, 0.4);
    this.group.add(this.label);
  }
  private dropLabel(): void {
    if (!this.label) return;
    this.group.remove(this.label);
    this.label.material.map?.dispose();
    this.label.material.dispose();
  }
  light(burn: number, tipping: boolean): void {
    Object.assign(this, { state: 'burning', clock: 0, burn, tipping, creaked: false });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3));
    this.sparks = new THREE.Points(
      g,
      new THREE.PointsMaterial({
        color: new THREE.Color(2.2, 1.1, 0.35),
        size: 0.018,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.sparks.frustumCulled = false;
    this.vel = Array.from({ length: SPARKS }, () => new THREE.Vector4());
    this.group.add(this.sparks);
  }
  /** Burn the fuse. Returns true at the moment it reaches the shell. */
  update(dt: number): boolean {
    if (this.state !== 'burning') return false;
    this.clock += dt;
    if (this.tipping) {
      const k = THREE.MathUtils.clamp((this.clock - this.burn + 0.9) / 0.6, 0, 1);
      this.settle((FALLEN - LEANS[this.tube.lean].angle) * k * k);
    }
    const left = Math.max(0, 1 - this.clock / this.burn);
    this.cord.geometry.setDrawRange(0, Math.floor((this.long * left) / 36) * 36);
    const tip = this.curve.getPointAt(left);
    const at = this.sparks!.geometry.attributes.position as THREE.BufferAttribute;
    this.vel.forEach((v, i) => {
      v.w -= dt;
      if (v.w <= 0) {
        v.set((Math.random() - 0.5) * 1.6, Math.random() * 1.5, (Math.random() - 0.5) * 1.6, 0.08 + Math.random() * 0.3);
        at.setXYZ(i, tip.x, tip.y, tip.z);
      }
      v.y -= 5 * dt;
      at.setXYZ(i, at.getX(i) + v.x * dt, at.getY(i) + v.y * dt, at.getZ(i) + v.z * dt);
    });
    at.needsUpdate = true;
    if (this.clock < this.burn) return false;
    this.state = 'spent';
    this.tube.spent = true;
    this.cord.visible = false;
    this.douse();
    return true;
  }
  private douse(): void {
    if (!this.sparks) return;
    this.group.remove(this.sparks);
    this.sparks.geometry.dispose();
    (this.sparks.material as THREE.Material).dispose();
    this.sparks = null;
  }
  /** Stand it back up with a fresh copy of the same shell. */
  refill(): void {
    this.state = 'ready';
    this.tube.spent = false;
    this.cord.visible = true;
    this.cord.geometry.setDrawRange(0, Infinity);
    this.settle();
  }
  dispose(): void {
    this.douse();
    this.dropLabel();
    this.cord.geometry.dispose();
    this.group.removeFromParent();
  }
}

/** The wheelbarrow. Its handles are towards you, its wheel is ahead, and a lantern hangs on the front. */
export class BarrowView {
  readonly group = new THREE.Group();
  private load = new THREE.Group();
  private wheel = new THREE.Group();
  private at = new THREE.Vector3();

  constructor() {
    this.group.rotation.order = 'YXZ';
    const green = lambert(0x2f6b4a, { side: THREE.DoubleSide });
    const dark = lambert(0x2a2a2e);
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rx = 0, rz = 0) => {
      const o = new THREE.Mesh(g, m);
      o.position.set(x, y, z);
      o.rotation.set(rx, 0, rz);
      this.group.add(o);
      return o;
    };
    add(new THREE.BoxGeometry(0.66, 0.04, 0.86), green, 0, 0.42, 0);
    for (const s of [-1, 1]) {
      add(new THREE.BoxGeometry(0.03, 0.26, 0.92), green, s * 0.37, 0.53, 0, 0, -s * 0.28);
      add(new THREE.BoxGeometry(0.045, 0.045, 1.75), WOOD, s * 0.28, 0.41, 0.2, -0.08);
      add(new THREE.BoxGeometry(0.05, 0.4, 0.05), WOOD, s * 0.28, 0.2, 0.42);
      add(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 10), dark, s * 0.28, 0.485, 1.06, Math.PI / 2 - 0.08);
    }
    add(new THREE.BoxGeometry(0.74, 0.26, 0.03), green, 0, 0.53, -0.46, -0.28);
    add(new THREE.BoxGeometry(0.74, 0.2, 0.03), green, 0, 0.5, 0.45, 0.28);
    const tyre = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.045, 8, 22), dark);
    tyre.rotation.y = Math.PI / 2;
    this.wheel.add(tyre);
    for (const a of [0, Math.PI / 2]) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.3, 0.03), WOOD);
      spoke.rotation.x = a;
      this.wheel.add(spoke);
    }
    this.wheel.position.set(0, 0.205, -0.62);
    add(new THREE.BoxGeometry(0.03, 0.46, 0.03), WOOD, 0.33, 0.78, -0.5);
    add(new THREE.BoxGeometry(0.11, 0.17, 0.11), new THREE.MeshBasicMaterial({ color: 0xffc070 }), 0.33, 0.93, -0.6);
    for (const y of [0.835, 1.03]) add(new THREE.BoxGeometry(0.15, 0.03, 0.15), dark, 0.33, y, -0.6);
    for (const [x, z] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) add(new THREE.BoxGeometry(0.018, 0.19, 0.018), dark, 0.33 + x * 0.06, 0.93, -0.6 + z * 0.06);
    const light = new THREE.PointLight(0xffa850, 5, 9, 2);
    light.position.set(0.33, 1.25, -0.6);
    this.group.add(this.wheel, this.load, light);
  }
  stock(yard: Yard): void {
    this.load.clear();
    yard.barrow.load.forEach((r, i) => {
      const o = new THREE.Mesh(BALL, paper[r.wrap]);
      const upper = i >= 6;
      const n = upper ? i - 6 : i;
      o.position.set(((n % 2) - 0.5) * (upper ? 0.27 : 0.29), upper ? 0.76 : 0.57, upper ? (Math.floor(n / 2) - 0.5) * 0.29 : (Math.floor(n / 2) - 1) * 0.28);
      o.scale.setScalar([0.8, 1, 1.12][r.size]);
      this.load.add(o);
    });
  }
  /** Stand at the yard's position. `held` lifts the handles as you push. */
  update(yard: Yard, held: boolean, dt: number): void {
    const { x, z, yaw } = yard.barrow;
    const y = floorAt(x, z) ?? 0;
    const moved = Math.hypot(x - this.at.x, z - this.at.z);
    if (held && moved < 1) this.wheel.rotation.x -= moved / 0.2;
    this.at.set(x, y, z);
    this.group.position.set(x, y, z);
    this.group.rotation.y = yaw;
    this.group.rotation.x += ((held ? 0.09 : 0) - this.group.rotation.x) * (1 - Math.exp(-dt * 9));
  }
}

/** The outline of the tube in your hands, and a dotted line showing where its shell will fly. */
export class Ghost {
  readonly group = new THREE.Group();
  private body = new THREE.Group();
  private barrel = new THREE.Group();
  private look = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide });
  private dots: THREE.Points;
  private end: THREE.Points;

  constructor() {
    this.body.rotation.order = 'YXZ';
    this.barrel.position.y = 0.12;
    this.barrel.add(new THREE.Mesh(PIPE, this.look));
    this.body.add(this.barrel, new THREE.Mesh(TRAY, this.look));
    const points = (n: number, px: number) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      const p = new THREE.Points(g, new THREE.PointsMaterial({ size: px, sizeAttenuation: false, transparent: true, depthWrite: false }));
      p.frustumCulled = false;
      p.layers.set(1);
      return p;
    };
    this.dots = points(41, 4 * Math.min(2, devicePixelRatio));
    this.end = points(1, 13 * Math.min(2, devicePixelRatio));
    this.group.add(this.body, this.dots, this.end);
    this.group.visible = false;
  }
  /** `wrong` is red: it can't stand here. `risky` is orange: it will not go well. */
  show(spot: Spot, path: Vec[], mood: 'fine' | 'risky' | 'wrong'): void {
    const color = { fine: 0x8dffb0, risky: 0xffa040, wrong: 0xff4030 }[mood];
    this.look.color.set(color);
    this.body.position.set(spot.x, floorAt(spot.x, spot.z) ?? 0, spot.z);
    this.body.rotation.y = spot.yaw;
    this.barrel.rotation.x = -LEANS[spot.lean].angle;
    for (const [o, list] of [
      [this.dots, path],
      [this.end, path.slice(-1)],
    ] as const) {
      const at = o.geometry.attributes.position as THREE.BufferAttribute;
      list.forEach((p, i) => at.setXYZ(i, ...p));
      at.needsUpdate = true;
      (o.material as THREE.PointsMaterial).color.set(color);
      o.visible = mood !== 'wrong';
    }
    this.group.visible = true;
  }
}
