// The things you handle outside: tubes with fuses, the wheelbarrow, and the outline of where a tube will go.
import * as THREE from 'three';
import { floorAt, SHED } from './land';
import { model } from './models';
import { FALLEN, LEANS, packBarrow, setOf, sizeOf, slotName, STACK, standing, type Spot, type Tube, type Yard } from './launchpad';
import { colorsOf, isStand, type Piece, type PieceType } from './pieces';
import { COLORS } from './recipe';
import type { Vec } from './sim';
import { wrapping } from './wraps';

const lambert = (color: number, extra: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ color, ...extra });
const PIPE = new THREE.CylinderGeometry(0.13, 0.13, 0.95, 24, 1, true).translate(0, 0.45, 0);
/** The short pipe a rocket stands in: a real wall, open at the top, so it looks right from every side. */
const HOLDER = new THREE.LatheGeometry([[0.065, -0.01], [0.065, 0.3], [0.072, 0.305], [0.072, 0.335], [0.065, 0.34], [0.055, 0.34]].map(([x, y]) => new THREE.Vector2(x, y)), 28);
const BORE = new THREE.LatheGeometry([[0.055, 0.34], [0.055, 0.02], [0.0001, 0.02]].map(([x, y]) => new THREE.Vector2(x, y)), 28);
const TRAY = new THREE.BoxGeometry(0.9, 0.24, 0.9);
const BALL = new THREE.SphereGeometry(0.13, 18, 12);
const GOLD = lambert(0xe0ad3c);
const WOOD = lambert(0x8a6a44);
const SOOTY = lambert(0x4a3318);
const CORD = lambert(0xd9cfae);
const STRIPE = new THREE.TorusGeometry(0.128, 0.017, 8, 28).rotateX(Math.PI / 2);
const papers = new Map<string, THREE.Material>();
/** Wrapping paper, made once for each type it is used on. */
function paper(i: number, type: PieceType): THREE.Material {
  const k = i + type;
  if (!papers.has(k)) papers.set(k, wrapping(i, type, { side: THREE.DoubleSide }));
  return papers.get(k)!;
}

const inks = COLORS.map((c) => lambert(c.hex, { emissive: c.hex, emissiveIntensity: 0.18 }));
const ROD = new THREE.CylinderGeometry(1, 1, 1, 20);
const CONE = new THREE.CylinderGeometry(0.45, 1, 1, 20);
const TIP = new THREE.ConeGeometry(1, 1, 20);
const DOME = new THREE.SphereGeometry(1, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2);
const CLAY = lambert(0xc9b9a4);
const BURNT = lambert(0x1c1816);
const BOARD = new THREE.BoxGeometry(0.62, 0.03, 0.62);
const FOOT = new THREE.BoxGeometry(0.42, 0.06, 0.42);
const BOX = new THREE.BoxGeometry(1, 1, 1);
const DISC = new THREE.CircleGeometry(0.034, 14).rotateX(-Math.PI / 2);
const GRID = new THREE.MeshBasicMaterial({ color: 0x9a9a9a });
const HOLE = new THREE.Color(0x15110f);
/** A finished firework around its own middle: the wrapper, and stripes in the colors of its stars. */
export function pieceMesh(p: Piece, spent = false): THREE.Group {
  const g = new THREE.Group();
  if (p.type === 'shell') {
    g.add(new THREE.Mesh(BALL, paper(p.wrap, p.type)));
    const first = colorsOf(p)[0];
    if (first !== undefined) g.add(new THREE.Mesh(STRIPE, inks[first]));
    return g;
  }
  const { long, radius } = sizeOf(p);
  if (p.type === 'cake') {
    const slab = (m: THREE.Material, y: number, h: number, w: number) => {
      const o = new THREE.Mesh(BOX, m);
      o.position.y = y;
      o.scale.set(w, h, w);
      g.add(o);
    };
    slab(paper(p.wrap, p.type), 0, long, radius * 2);
    slab(GOLD, -long * 0.28, 0.03, radius * 2 + 0.006);
    // The mouths of the tubes, in the colors inside
    const dots = new THREE.InstancedMesh(DISC, GRID, p.rows.length * p.across);
    const at = new THREE.Matrix4();
    p.rows.forEach((w, i) => {
      const c = !w || spent ? HOLE : new THREE.Color(COLORS[(w.kind === 'shell' && w.shell ? colorsOf(w.shell)[0] : w.color) ?? 9].hex);
      for (let k = 0; k < p.across; k++) {
        dots.setMatrixAt(i * p.across + k, at.makeTranslation(((k - (p.across - 1) / 2) * 0.42) / p.across, long / 2 + 0.003, (i - 2) * 0.088));
        dots.setColorAt(i * p.across + k, c);
      }
    });
    g.add(dots);
    return g;
  }
  if (p.type === 'rocket') {
    if (spent) return g; // it flew away
    const top = long / 2;
    const bit = (shape: THREE.BufferGeometry, m: THREE.Material, y: number, h: number, w: number, x = 0) => {
      const o = new THREE.Mesh(shape, m);
      o.position.set(x, y, 0);
      o.scale.set(w, h, w);
      g.add(o);
    };
    bit(p.nose === 'pointed' ? TIP : p.nose === 'round' ? DOME : ROD, CLAY, top - (p.nose === 'pointed' ? 0.05 : p.nose === 'round' ? 0.1 : 0.09), p.nose === 'pointed' ? 0.1 : p.nose === 'round' ? 0.07 : 0.02, radius);
    bit(ROD, paper(p.wrap, p.type), top - 0.19, 0.18, radius);
    colorsOf(p).forEach((c, i) => bit(ROD, inks[c], top - 0.15 - i * 0.07, 0.03, radius + 0.004));
    bit(ROD, CORD, top - 0.36, 0.16, 0.034);
    bit(BOX, WOOD, -0.12, long - 0.24, 0.016, 0.042);
    return g;
  }
  const rod = (m: THREE.Material, y: number, h: number, r: number, shape = ROD) => {
    const o = new THREE.Mesh(shape, m);
    o.position.y = y;
    o.scale.set(r, h, r);
    g.add(o);
  };
  const cap = p.type === 'fountain' ? 0.06 : 0.02;
  rod(paper(p.wrap, p.type), -cap / 2, long - cap, radius);
  rod(spent ? BURNT : p.type === 'fountain' ? CLAY : GOLD, long / 2 - cap / 2, cap, radius, p.type === 'fountain' ? CONE : ROD);
  const colors = colorsOf(p);
  colors.forEach((c, i) => rod(inks[c], long * (0.3 - (0.6 * (i + 0.5)) / colors.length), long * (p.type === 'fountain' ? 0.09 : 0.05), radius + 0.004));
  if (spent) rod(BURNT, long / 2 - cap - 0.03, 0.06, radius + 0.005);
  return g;
}

/** Take a piece away. Its shapes are shared, but a cake's grid of dots is its own. */
export function clearPieces(from: THREE.Object3D): void {
  from.traverse((o) => void (o instanceof THREE.InstancedMesh && o.dispose()));
  from.clear();
}

/** The color of each set, on its tags and on the remote. */
export const SET_COLORS = ['#ffe9b8', '#aed8ff', '#bff0a8'];
/** Its button, on a round tag that always faces you. */
function tag(slot: number): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const name = slotName(slot);
  g.fillStyle = SET_COLORS[setOf(slot)];
  g.beginPath();
  g.arc(32, 32, 30, 0, 7);
  g.fill();
  g.fillStyle = '#7a120d';
  g.font = `800 ${name.length > 2 ? 26 : 34}px Georgia, serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(name, 32, 34);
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
  state: 'empty' | 'ready' | 'burning';
  private inside: THREE.Group | null = null;
  private barrel: THREE.Group;
  /** It is a fountain or a candle, standing on its own. */
  readonly own: boolean;
  /** Seconds of sparks or shots still to come, once the fuse has burned down. */
  showing = 0;
  /** Seconds since it was lit, and how long its fuse lasts. */
  clock = 0;
  burn = 0;
  /** It will fall over before it fires. */
  tipping = false;
  creaked = false;
  private cord: THREE.Mesh;
  private curve: THREE.CatmullRomCurve3;
  private long: number;
  private label: THREE.Sprite | null = null;
  private sparks: THREE.Points | null = null;
  private vel: THREE.Vector4[] = [];

  constructor(readonly tube: Tube) {
    const angle = LEANS[tube.lean].angle;
    const own = (this.own = standing(tube));
    const { foot, long } = sizeOf(tube.shell);
    this.state = 'empty';
    this.group.rotation.order = 'YXZ';
    const barrel = (this.barrel = new THREE.Group());
    barrel.position.y = own ? foot : 0.12;
    barrel.rotation.x = -angle;
    if (!own) barrel.add(model('tube'));
    const rocket = tube.shell?.type === 'rocket';
    if (rocket) {
      // It stands in a short launching pipe
      barrel.add(new THREE.Mesh(HOLDER, GOLD), new THREE.Mesh(BORE, SOOTY));
    }
    // Where the fuse goes in: the top of most things, but the bottom of a rocket's motor
    const lit = rocket ? long - 0.44 : long;
    const y = foot + lit * Math.cos(angle);
    const z = -lit * Math.sin(angle);
    const low = own ? 0.04 : 0.42;
    this.curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, y, z),
      new THREE.Vector3(0.12, y + 0.05, z + 0.16),
      new THREE.Vector3(0.26, Math.max(low, y * 0.75), z * 0.3 + 0.12),
      new THREE.Vector3(0.34, low, 0.3),
    ]);
    this.cord = new THREE.Mesh(new THREE.TubeGeometry(this.curve, 40, 0.012, 6), CORD);
    this.long = this.cord.geometry.index!.count;
    this.group.add(barrel, own ? new THREE.Mesh(tube.shell?.type === 'cake' ? BOARD : FOOT, WOOD) : model('tray'), this.cord);
    this.refresh();
  }
  private settle(fall = 0): void {
    const { x, z, yaw } = this.tube;
    this.group.position.set(x, (floorAt(x, z) ?? 0) + Math.sin(fall) * 0.25, z);
    this.group.rotation.set(-fall, yaw, 0);
  }
  number(): void {
    this.dropLabel();
    this.label = tag(this.tube.slot);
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
    // w is how long each spark has left. It must start at 0: Vector4 makes it 1, which hid them all for the first second.
    this.vel = Array.from({ length: SPARKS }, () => new THREE.Vector4(0, 0, 0, 0));
    this.group.add(this.sparks);
  }
  /** The fuse is still hissing. */
  get hissing(): boolean {
    return this.state === 'burning' && !this.showing;
  }
  /** Burn the fuse. Returns true at the moment it reaches the powder. */
  update(dt: number): boolean {
    if (this.state !== 'burning') return false;
    if (this.showing) {
      this.showing = Math.max(0, this.showing - dt);
      if (!this.showing) this.empty();
      return false;
    }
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
    this.tube.spent = true;
    this.douse();
    if (!this.own) this.empty();
    this.cord.visible = false;
    return true;
  }
  private douse(): void {
    if (!this.sparks) return;
    this.group.remove(this.sparks);
    this.sparks.geometry.dispose();
    (this.sparks.material as THREE.Material).dispose();
    this.sparks = null;
  }
  private empty(): void {
    this.state = 'empty';
    this.cord.visible = false;
    if (this.inside) clearPieces(this.inside);
    this.inside?.removeFromParent();
    this.inside = null;
    if (this.own) this.stand(true);
  }
  /** Show the fountain or candle itself, burnt out or fresh. */
  private stand(spent: boolean): void {
    if (this.inside) clearPieces(this.inside);
    this.inside?.removeFromParent();
    this.inside = pieceMesh(this.tube.shell!, spent);
    this.inside.position.y = sizeOf(this.tube.shell).long / 2;
    this.barrel.add(this.inside);
  }
  /** Show whatever its tube holds now, standing upright. */
  refresh(): void {
    this.showing = 0;
    this.empty();
    this.settle();
    const { shell, spent } = this.tube;
    if (!shell || spent) return;
    this.state = 'ready';
    this.cord.visible = true;
    this.cord.geometry.setDrawRange(0, Infinity);
    if (this.own) return this.stand(false);
    // The top of the shell shows in the mouth of the tube
    this.inside = pieceMesh(shell);
    this.inside.position.y = 0.88;
    this.inside.scale.setScalar(0.9);
    this.barrel.add(this.inside);
  }
  dispose(): void {
    this.douse();
    this.dropLabel();
    this.cord.geometry.dispose();
    this.group.removeFromParent();
  }
}

/** The spare tubes, piled up by the shore. */
/** A painted sign over the spare tubes, with a lantern on it. The glow is painted on too: a real light would slow phones down. */
function spareSign(): THREE.Group {
  const all = new THREE.Group();
  const add = (g: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], x: number, y: number, z: number) => {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    all.add(o);
    return o;
  };
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 416;
  const g = c.getContext('2d')!;
  g.fillStyle = '#5d3f22';
  g.fillRect(0, 0, 1024, 416);
  // Three boards, each a little different
  [0, 1, 2].forEach((i) => {
    g.fillStyle = ['#8d6338', '#825a31', '#936a3e'][i];
    g.fillRect(0, i * 139 + 3, 1024, 132);
    g.fillStyle = '#0000001c';
    for (let k = 0; k < 9; k++) g.fillRect(0, i * 139 + 10 + ((k * 53 + i * 17) % 118), 1024, 2 + (k % 3));
  });
  // Brighter on the lantern's side
  const warm = g.createRadialGradient(900, 40, 40, 900, 40, 900);
  warm.addColorStop(0, '#ffc86a90');
  warm.addColorStop(1, '#ffb04a00');
  g.fillStyle = warm;
  g.fillRect(0, 0, 1024, 416);
  g.textAlign = 'center';
  const paint = (text: string, x: number, y: number, size: number, tilt: number) => {
    g.save();
    g.translate(x, y);
    g.rotate(tilt);
    g.font = `900 ${size}px "Chalkboard SE", "Comic Sans MS", "Trebuchet MS", sans-serif`;
    g.fillStyle = '#fff3d6';
    g.fillText(text, 0, 0, 940);
    g.restore();
  };
  paint('SPARE TUBES', 512, 172, 142, -0.015);
  paint('TAKE ONE. TAKE LOTS.', 512, 338, 88, 0.012);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const face = new THREE.MeshBasicMaterial({ map, color: 0xb0a490 });
  const board = add(new THREE.BoxGeometry(1.6, 0.65, 0.045), [WOOD, WOOD, WOOD, WOOD, face, face], 0, 1.62, -0.62);
  board.rotation.z = 0.02;
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.08, 2, 0.07), WOOD, s * 0.66, 0.98, -0.68);
  // The lantern hangs from the corner
  const iron = lambert(0x2a2a2e);
  const glow = new THREE.MeshBasicMaterial({ color: 0xffc060 });
  add(new THREE.BoxGeometry(0.3, 0.035, 0.035), iron, 0.86, 2.02, -0.6);
  add(new THREE.CylinderGeometry(0.008, 0.008, 0.1, 6), iron, 0.96, 1.96, -0.6);
  add(new THREE.CylinderGeometry(0.02, 0.075, 0.06, 12), iron, 0.96, 1.89, -0.6);
  add(new THREE.CylinderGeometry(0.05, 0.05, 0.13, 12), glow, 0.96, 1.795, -0.6);
  add(new THREE.CylinderGeometry(0.07, 0.07, 0.03, 12), iron, 0.96, 1.715, -0.6);
  const halo = document.createElement('canvas');
  halo.width = halo.height = 64;
  const h = halo.getContext('2d')!;
  const fade = h.createRadialGradient(32, 32, 0, 32, 32, 32);
  fade.addColorStop(0, '#ffb450');
  fade.addColorStop(0.35, '#7a4412');
  fade.addColorStop(1, '#000');
  h.fillStyle = fade;
  h.fillRect(0, 0, 64, 64);
  const soft = new THREE.CanvasTexture(halo);
  soft.colorSpace = THREE.SRGBColorSpace;
  const light = { map: soft, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true };
  const shine = new THREE.Sprite(new THREE.SpriteMaterial({ ...light, opacity: 0.6 }));
  shine.position.set(0.96, 1.8, -0.56);
  shine.scale.setScalar(0.9);
  // It is only light, so it must not get in the way of taps
  shine.raycast = () => {};
  const pool = add(new THREE.PlaneGeometry(4.4, 4.4), new THREE.MeshBasicMaterial({ ...light, opacity: 0.28 }), 0.2, 0.07, 0.3);
  pool.rotation.x = -Math.PI / 2;
  pool.raycast = () => {};
  all.add(shine);
  return all;
}
export class StackView {
  readonly group = new THREE.Group();
  private pipes: THREE.Group[] = [];
  constructor() {
    this.group.add(spareSign());
    this.group.position.set(STACK.x, floorAt(STACK.x, STACK.z) ?? 0, STACK.z);
    this.group.rotation.y = 0.15;
    for (const z of [-0.3, 0.3]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.08, 0.09), WOOD);
      rail.position.set(0, 0.04, z);
      this.group.add(rail);
      for (const s of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.5, 0.07), WOOD);
        post.position.set(s * 0.64, 0.25, z);
        this.group.add(post);
      }
    }
    const lit = new Map<THREE.Material, THREE.MeshLambertMaterial>();
    for (let row = 0; row < 4; row++)
      for (let i = 0; i < 4 - row; i++) {
        const p = model('tube');
        p.rotation.x = Math.PI / 2;
        // Lit by the lantern
        p.traverse((o) => {
          if (!(o instanceof THREE.Mesh)) return;
          const old = o.material as THREE.MeshLambertMaterial;
          if (!old.isMeshLambertMaterial) return;
          let warm = lit.get(old);
          if (!warm) {
            lit.set(old, (warm = old.clone()));
            warm.onBeforeCompile = old.onBeforeCompile;
            warm.customProgramCacheKey = old.customProgramCacheKey;
            warm.emissive.set(0x4a1408);
          }
          o.material = warm;
        });
        p.position.set((i - (3 - row) / 2) * 0.28, 0.22 + row * 0.24, -0.45);
        this.group.add(p);
        this.pipes.push(p);
      }
  }
  show(left: number): void {
    this.pipes.forEach((p, i) => (p.visible = i < left));
  }
}

/** How to outline a piece: a shape, its size, and how far above it the name tag goes. */
const rimOf = (r: Piece) => {
  if (r.type === 'cake') return { shape: BOX, rim: [0.55, 0.36, 0.55], tall: 0.17 };
  if (r.type === 'shell') return { rim: [1.17, 1.17, 1.17], tall: 0.2 };
  const { radius, long } = sizeOf(r);
  return { rod: true, shape: ROD, rim: [radius + 0.022, long + 0.04, radius + 0.022], tall: long * 0.36 + 0.06 };
};
/** Pieces you can pick by looking at them. */
abstract class Display {
  readonly group = new THREE.Group();
  protected load = new THREE.Group();
  private rim = new THREE.Mesh<THREE.BufferGeometry>(BALL, new THREE.MeshBasicMaterial({ color: 0xffc64a, side: THREE.BackSide }));
  constructor() {
    this.rim.layers.set(1);
    this.rim.visible = false;
    this.group.add(this.rim, this.load);
  }
  /** The piece nearest to the middle of the view, or -1. `within` is how far off it may be. */
  aimedAt(cam: THREE.Camera, within = Infinity): number {
    const dir = cam.getWorldDirection(new THREE.Vector3());
    const eye = cam.getWorldPosition(new THREE.Vector3());
    let best = -1;
    let least = within;
    this.load.children.forEach((o) => {
      // Tall ones are picked by their upper half, which is the part that shows
      const to = o.localToWorld(new THREE.Vector3(0, o.userData.rod ? 0.12 : 0, 0)).sub(eye);
      // Of two in a line, the nearer one is the one you can see
      const off = to.angleTo(dir) + to.length() * 0.03;
      if (off < least) [least, best] = [off, o.userData.at as number];
    });
    return best;
  }
  /** Outline one piece. Returns where its name tag goes. */
  outline(i: number): THREE.Vector3 | null {
    const o = this.load.children.find((x) => x.userData.at === i);
    this.rim.visible = !!o;
    if (!o) return null;
    this.rim.position.copy(o.position);
    this.rim.rotation.copy(o.rotation);
    this.rim.geometry = (o.userData.shape as THREE.BufferGeometry | undefined) ?? BALL;
    this.rim.scale.copy(o.scale).multiply(new THREE.Vector3(...(o.userData.rim as [number, number, number])));
    return o.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, o.userData.tall as number, 0));
  }
}

/** Your favourites, on the two shelves over the bench. Each keeps its place. */
export class WallView extends Display {
  stock(items: (Piece | null)[]): void {
    clearPieces(this.load);
    items.forEach((p, i) => {
      if (!p) return;
      const o = pieceMesh(p);
      const { long, radius } = p.type === 'shell' ? { long: 0.26, radius: 0.13 } : sizeOf(p);
      const k = Math.min(1, 0.37 / long, 0.2 / radius);
      o.scale.setScalar(k);
      o.position.set(SHED.x + 1.9 - (i % 5) * 0.95, SHED.floor + 1.975 + (long * k) / 2 + Math.floor(i / 5) * 0.45, SHED.z + SHED.half - 0.25);
      o.userData = { ...rimOf(p), at: i };
      if (o.userData.rod) o.userData.tall *= k * 1.5;
      this.load.add(o);
    });
    this.group.traverse((o) => o.layers.set(1));
  }
}

/** The wheelbarrow. Its handles are towards you, its wheel is ahead, and a lantern hangs on the front. */
export class BarrowView extends Display {
  private wheel = model('barrow_wheel');
  private at = new THREE.Vector3();

  constructor() {
    super();
    this.group.rotation.order = 'YXZ';
    this.group.add(model('barrow'));
    this.wheel.position.set(0, 0.205, -0.62);
    const light = new THREE.PointLight(0xffa850, 5, 9, 2);
    light.position.set(0.33, 1.25, -0.6);
    this.group.add(this.wheel, light);
  }
  stock(yard: Yard): void {
    clearPieces(this.load);
    const { load } = yard.barrow;
    const places = packBarrow(load.map((r) => r.type === 'shell' || r.type === 'cake'));
    load.forEach((r, at) => {
      const o = pieceMesh(r);
      o.position.set(...places[at].at);
      if (r.type === 'shell') o.scale.setScalar(places[at].small ? [0.68, 0.76, 0.82][r.size] : [0.8, 1, 1.12][r.size]);
      else if (r.type === 'cake') o.scale.setScalar(places[at].small ? 0.38 : 0.5);
      else {
        // Candles are cut down a little, or they would block the view
        const k = r.type === 'fountain' ? 0.85 : 0.62;
        o.scale.set(k * 1.15, k, k * 1.15);
        o.position.y += (sizeOf(r).long * k) / 2 - 0.12;
        o.rotation.set(-0.12, 0, -o.position.x * 0.5);
      }
      o.userData = { ...rimOf(r), at };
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
  private rod = new THREE.Mesh<THREE.BufferGeometry>(PIPE, this.look);
  private foot = new THREE.Mesh<THREE.BufferGeometry>(TRAY, this.look);
  private dots: THREE.Points;
  private end: THREE.Points;

  constructor() {
    this.body.rotation.order = 'YXZ';
    this.barrel.add(this.rod);
    this.body.add(this.barrel, this.foot);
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
  /** `wrong` is red: it can't stand here. `risky` is orange: it will not go well. `outline` is off for a tube already standing. */
  show(spot: Spot, path: Vec[], mood: 'fine' | 'risky' | 'wrong', outline: boolean, piece: Piece | null): void {
    this.body.visible = outline;
    const own = isStand(piece);
    const { foot, long, radius } = sizeOf(piece);
    this.barrel.position.y = foot;
    const cake = piece?.type === 'cake';
    this.rod.geometry = cake ? BOX : own ? ROD : PIPE;
    this.rod.position.y = own ? long / 2 : 0;
    const w = cake ? radius * 2 : own ? radius : 1;
    this.rod.scale.set(w, own ? long : 1, w);
    this.foot.geometry = cake ? BOARD : own ? FOOT : TRAY;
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
      for (let i = 0; i < at.count; i++) at.setXYZ(i, ...(list[i] ?? list[list.length - 1]));
      at.needsUpdate = true;
      (o.material as THREE.PointsMaterial).color.set(color);
      o.visible = mood !== 'wrong';
    }
    this.group.visible = true;
  }
}
