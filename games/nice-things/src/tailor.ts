// Inside the tailor's: he stands on a turning plate in front of a mirror, and the outfits stand round him on dummies of his size.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Bull } from './bull';
import { pose, POINTS, type Posture } from './doll';
import { Figure } from './figure';
import { clothes, model } from './models';
import { drawn } from './shop';
import type { Sim } from './sim';
import { OUTFITS, type OutfitId } from './wardrobe';

const LINEN = new THREE.MeshStandardMaterial({ color: 0xe9d8bd, roughness: 0.9, envMapIntensity: 0.35 });
/** What isn't his yet is only a dark shape. */
const DARK = new THREE.MeshStandardMaterial({ color: 0x4a3c55, roughness: 0.95, envMapIntensity: 0.15 });
const OAK = new THREE.MeshStandardMaterial({ color: 0x8a5632, roughness: 0.6, envMapIntensity: 0.5 });
const BRASS = new THREE.MeshStandardMaterial({ color: 0xe0a030, roughness: 0.25, metalness: 0.55, envMapIntensity: 1.6 });
/** How far away the wall is, and which way he faces when he stands still: half towards us. */
const WALL = -1.45;
const FACING = 0.84;
const TURN = 0.62;
interface Dummy { id: OutfitId; all: THREE.Group; parts: THREE.Object3D[]; looks: Map<THREE.Mesh, THREE.Material>; bare: THREE.Mesh[]; own: boolean; shake: number }
/** Where everything is on the screen, in pixels, and how many of them make a metre. */
/** From the middle to the first of the dummies, in metres. */
const ASIDE = 1.78;
export interface Plan { low?: number; unit: number; cell: number; rows: number; tall: boolean; spots: { x: number; y: number }[]; plate: { x: number; y: number }; size: number }

/** `top` and `bottom`: how many pixels the button above and the label below take up. */
export function plan(w: number, h: number, n: number, above: number, bottom: number): Plan {
  // On a low screen he is small enough to stand beside the button.
  const top = w < h && h < 640 ? 14 : above;
  if (w < h) {
    // Upright: shelves at the bottom, and him above them. As many in a row as leaves enough room for him.
    let cols = 3, cell = 0, rows = 0, left = 0;
    for (; ; cols++) { cell = w / cols; rows = Math.ceil(n / cols); left = h - top - bottom - rows * cell * 0.94 - w * 0.1; if (left >= Math.min(w * 0.66, (h - top - bottom) * 0.42) || cols === 5) break; }
    const spots = Array.from({ length: n }, (_, i) => { const r = Math.floor(i / cols), inRow = Math.min(cols, n - r * cols); return { x: w / 2 + ((i % cols) - (inRow - 1) / 2) * cell, y: h - bottom - (rows - 1 - r) * cell * 0.94 - cell * 0.08 }; });
    return { unit: w / 4, cell, rows, tall: true, spots, plate: { x: w / 2, y: top + left }, size: Math.min(1.15, left / (w / 4) / 2.75) };
  }
  // On its side: three by three on the left, three by two on the right, high enough for the tailor to stand below them.
  const unit = Math.min(w / 11.7, (h - 14) / 5.1), cell = unit * 1.32, spots: { x: number; y: number }[] = [], low = Math.min(h - 10, h / 2 + unit * 2.42);
  for (const [side, rows] of [[-1, 3], [1, 2]] as const) for (let r = 0; r < rows; r++) for (let c = 0; c < 3; c++) spots.push({ x: w / 2 + side * unit * ASIDE + (side < 0 ? c - 2.5 : c + 0.5) * cell, y: low - (2 - r) * cell * 1.1 - (side < 0 ? 0 : unit * 0.55) });
  return { unit, cell, rows: 3, tall: false, spots: spots.slice(0, n), plate: { x: w / 2, y: Math.min(low - unit * 0.82, h - bottom - unit * 0.42) }, size: 1, low };
}

export class Tailor {
  readonly scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(22, 1, 1, 80);
  private hero = new Bull();
  /** The one in the mirror. */
  private twin = new Bull();
  private stage = new THREE.Group();
  private mirror = new THREE.Group();
  private dummies: Dummy[] = [];
  private boards = new THREE.Group();
  private man: Figure;
  private points = new Float32Array(POINTS * 3);
  private corner = new THREE.Group();
  private sun = new THREE.DirectionalLight(0xfff0d8, 2.3);
  private wall: THREE.Mesh | null = null;
  private clock = 0;
  /** Since when he has been changing, in seconds. */
  private change = 9;
  private next: OutfitId | null = null;
  private turned = 0;
  /** Turned by hand: how far a finger has moved him, in radians. */
  spin = 0;
  now!: Plan;

  constructor(glints: THREE.Texture, phone: boolean) {
    const { scene, sun } = this;
    scene.background = new THREE.Color(0x5a4560);
    scene.environment = glints;
    scene.environmentIntensity = 0.6;
    scene.add(new THREE.HemisphereLight(0xfff4e6, 0x9a7a7a, 1.55), sun, sun.target);
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(phone ? 1024 : 2048);
    Object.assign(sun.shadow.camera, { left: -2.6, right: 2.6, top: 3, bottom: -2, near: 1, far: 20 });
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.03;
    // ---------- the plate and the mirror ----------
    const plate = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [1.42, 0], [1.42, 0.1], [1.32, 0.13], [1.28, 0.2], [0, 0.2]].map(([x, y]) => new THREE.Vector2(x, y)), 56).translate(0, -0.2, 0), OAK), ring = new THREE.Mesh(new THREE.TorusGeometry(1.37, 0.028, 8, 64).rotateX(Math.PI / 2).translate(0, -0.075, 0), BRASS);
    plate.receiveShadow = plate.castShadow = true;
    this.stage.add(plate, ring, this.hero.all);
    this.mirror.add(this.twin.all);
    this.mirror.scale.z = -1;
    this.stage.add(this.mirror);
    // The mirror is a hole in the wall, with him the wrong way round behind it.
    this.mirror.position.z = 2 * WALL;
    for (const o of OUTFITS) this.dummies.push(this.dummy(o.id));
    scene.add(this.stage, this.boards, this.corner);
    this.man = new Figure('keep_tailor', scene);
    this.furnish();
  }

  /** One of his size, in linen, on a brass pole. Wearing the outfit. */
  private form: THREE.BufferGeometry | null = null;
  private dummy(id: OutfitId): Dummy {
    if (!this.form) {
      const l: THREE.BufferGeometry[] = [];
      for (const [name, x, y] of [['bull_body', 0, 0], ['bull_head', 0.68, 1.34]] as const) model(name).traverse((o) => { if (o instanceof THREE.Mesh) l.push((o.geometry as THREE.BufferGeometry).clone().translate(x, y, 0)); });
      this.form = mergeGeometries(l);
    }
    const all = new THREE.Group(), bare: THREE.Mesh[] = [], looks = new Map<THREE.Mesh, THREE.Material>(), parts: THREE.Object3D[] = [];
    const each = (g: THREE.Object3D, f: (m: THREE.Mesh) => void) => g.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = false; f(o); } });
    bare.push(new THREE.Mesh(this.form, LINEN));
    all.add(...bare);
    for (const [name, x, y] of [[`${id}_body`, 0, 0], [`${id}_head`, 0.68, 1.34]] as const) for (const g of clothes(name, all)) { g.position.set(x, y, 0); parts.push(g); each(g, (m) => looks.set(m, m.material as THREE.Material)); }
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.7, 10).translate(0, 0.35, 0), BRASS), foot = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.07, 28).translate(0, 0.035, 0), OAK);
    all.add(pole, foot);
    this.scene.add(all);
    return { id, all, parts, looks, bare, own: true, shake: 0 };
  }

  /** The tailor's corner: rolls of cloth on a table. */
  private furnish(): void {
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.08, 0.6), OAK);
    top.position.set(0.72, 0.78, -0.55);
    this.corner.add(top);
    for (const [x, z] of [[-0.05, -0.8], [1.5, -0.8], [-0.05, -0.32], [1.5, -0.32]]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.76, 0.07), OAK); leg.position.set(x!, 0.38, z!); this.corner.add(leg); }
    [0xd3303e, 0x2f7fa8, 0xe3b64f, 0x5f8f6a, 0xf0a0b8, 0x6a4a86].forEach((color, i) => {
      const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.66, 18).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color, roughness: 0.85, envMapIntensity: 0.35 })), core = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.68, 10).rotateX(Math.PI / 2), LINEN);
      roll.position.set(0.95 + (i < 3 ? i * 0.24 : i < 5 ? (i - 3) * 0.24 + 0.12 : 0.24), 0.94 + (i < 3 ? 0 : i < 5 ? 0.2 : 0.4), -0.55);
      core.position.copy(roll.position);
      this.corner.add(roll, core);
    });
    this.corner.traverse((o) => { o.receiveShadow = true; });
  }

  /** Puts everything where it belongs on a screen of this size. */
  lay(w: number, h: number, top: number, bottom: number): Plan {
    const p = (this.now = plan(w, h, OUTFITS.length, top, bottom)), { camera } = this, half = Math.tan((camera.fov * Math.PI) / 360), high = h / p.unit, back = high / 2 / half;
    // Metres on the plane where the dummies stand: 0 is the middle of the picture, and its lower edge.
    const at = (s: { x: number; y: number }) => ({ x: (s.x - w / 2) / p.unit, y: (h - s.y) / p.unit });
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    // We look from a little above, but straight ahead, so that shelves stay level: the picture is shifted instead.
    const rise = p.tall ? 0.7 : 1.5;
    camera.position.set(0, high / 2 + rise, back);
    camera.projectionMatrix.elements[9] = (-rise / high) * 2;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.updateMatrixWorld();

    this.boards.clear();
    const wide = p.cell / p.unit, size = (wide / 1.32) * 0.5, rows = new Map<number, number[]>();
    this.dummies.forEach((d, i) => {
      const s = at(p.spots[i]!), side = p.tall ? (s.x > 0.1 ? -1 : 1) : -Math.sign(s.x);
      d.all.position.set(s.x - side * wide * 0.03, s.y, -0.35);
      d.all.scale.setScalar(size);
      d.all.rotation.y = side > 0 ? -TURN : TURN - Math.PI;
      const key = Math.round(s.y * 100);
      rows.set(key, [...(rows.get(key) ?? []), s.x]);
    });
    for (const [y, xs] of rows) {
      // One board for each block of dummies beside each other.
      xs.sort((a, b) => a - b);
      for (let i = 0, from = 0; i < xs.length; i++) {
        if (i + 1 < xs.length && xs[i + 1]! - xs[i]! < wide * 1.4) continue;
        const a = xs[from]! - wide / 2, b = xs[i]! + wide / 2, board = new THREE.Mesh(new THREE.BoxGeometry(b - a, 0.07, 1.05), OAK), edge = new THREE.Mesh(new THREE.BoxGeometry(b - a, 0.02, 0.02), BRASS);
        board.position.set((a + b) / 2, y / 100 - 0.036, -0.5);
        edge.position.set((a + b) / 2, y / 100 - 0.036, 0.03);
        board.receiveShadow = true;
        this.boards.add(board, edge);
        from = i + 1;
      }
    }
    const s = at(p.plate);
    this.stage.position.set(s.x, s.y, 0.1);
    this.stage.scale.setScalar(p.size);
    this.sun.position.set(s.x - 3, s.y + 7, 6);
    this.sun.target.position.set(s.x, s.y + 0.8, 0);
    this.corner.visible = this.man.mesh.visible = !p.tall;
    const low = at({ x: w / 2 + p.unit * ASIDE + p.cell * 0.5, y: p.low ?? h });
    this.corner.position.set(low.x + 0.65, low.y, 0.1);
    this.hang(s, p);
    return p;
  }

  /** The wall with its paper, and the hole for the mirror. */
  private hang(s: { x: number; y: number }, p: Plan): void {
    const k = p.size, W = 1.42 * k, H = 2.75 * k, z = WALL * k + 0.1;
    if (this.wall) this.wall.geometry.dispose();
    const shape = new THREE.Shape([new THREE.Vector2(-30, -14), new THREE.Vector2(30, -14), new THREE.Vector2(30, 30), new THREE.Vector2(-30, 30)]);
    const arch = (g: number) => { const r = W + g, y = H - W, l: THREE.Vector2[] = [new THREE.Vector2(-r, -0.1 - g), new THREE.Vector2(r, -0.1 - g)]; for (let i = 0; i <= 24; i++) { const a = (i / 24) * Math.PI; l.push(new THREE.Vector2(Math.cos(a) * r, y + Math.sin(a) * r * 0.9)); } return l; };
    shape.holes.push(new THREE.Path(arch(0)));
    if (!this.wall) {
      const paper = drawn(128, 128, (c) => {
        c.fillStyle = '#d9c3d6'; c.fillRect(0, 0, 128, 128);
        c.fillStyle = '#cfb5cd'; c.fillRect(0, 0, 64, 128);
        c.fillStyle = '#c3a2c1';
        for (const [x, y] of [[32, 32], [96, 96]] as const) { c.beginPath(); c.ellipse(x, y, 5, 11, 0, 0, 7); c.ellipse(x - 9, y + 5, 3.5, 8, 0.8, 0, 7); c.ellipse(x + 9, y + 5, 3.5, 8, -0.8, 0, 7); c.fill(); }
      });
      paper.wrapS = paper.wrapT = THREE.RepeatWrapping;
      paper.repeat.set(1.25, 1.25);
      this.wall = new THREE.Mesh(undefined, new THREE.MeshStandardMaterial({ map: paper, roughness: 0.95, envMapIntensity: 0.3 }));
      this.wall.receiveShadow = true;
      this.scene.add(this.wall);
    }
    this.wall.geometry = new THREE.ShapeGeometry(shape);
    this.wall.position.set(s.x, s.y, z);
    const rim = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arch(0.03).map((v) => new THREE.Vector3(v.x, v.y, 0)), true, 'catmullrom', 0.05), 120, 0.075 * k, 8, true), BRASS);
    rim.position.set(s.x, s.y, z + 0.02);
    // A cool shine over what is in the mirror, with two streaks across.
    const sheen = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(arch(0))), new THREE.MeshBasicMaterial({ color: 0xdcecff, transparent: true, opacity: 0.14, depthWrite: false }));
    sheen.position.set(s.x, s.y, z);
    for (const [x, w] of [[-0.62, 0.2], [-0.24, 0.07]] as const) { const streak = new THREE.Mesh(new THREE.PlaneGeometry(w * k, 2.1 * k), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.16, depthWrite: false })); streak.position.set(s.x + (x - 0.35) * k, s.y + 1.3 * k, z + 0.01); streak.rotation.z = -0.45; this.boards.add(streak); }
    const floor = new THREE.Mesh(new THREE.BoxGeometry(60, 4, 8), OAK);
    floor.position.set(0, this.corner.position.y - 2, 2.5);
    floor.visible = !p.tall;
    // What the plate stands on.
    const deck = new THREE.Mesh(new THREE.BoxGeometry(p.tall ? 60 : 3.1, p.tall ? 0.14 : s.y - this.corner.position.y - 0.2, 2.2), OAK), high = p.tall ? 0.14 : s.y - this.corner.position.y - 0.2;
    deck.position.set(s.x, s.y - 0.2 * k - high / 2, -0.35);
    deck.receiveShadow = floor.receiveShadow = true;
    this.boards.add(rim, sheen, floor, deck);
  }

  /** Which ones are his, and what he has on. The dummy of what he wears stands there without it. */
  show(had: readonly OutfitId[], wear: OutfitId | null): void {
    for (const d of this.dummies) {
      const own = had.includes(d.id);
      d.own = own;
      for (const [m, look] of d.looks) m.material = own ? look : DARK;
      for (const m of d.bare) m.material = own ? LINEN : DARK;
      for (const g of d.parts) g.visible = d.id !== wear;
    }
  }
  /** Straight into it, without a twirl. */
  wear(id: OutfitId | null): void { this.next = id; this.change = 9; this.hero.wear(id); this.twin.wear(id); }
  /** A twirl, and he has it on. */
  dress(id: OutfitId | null): void { if (this.change < 0.3) this.wear(this.next); this.next = id; this.change = 0; }
  /** Not yet. */
  refuse(id: OutfitId): void { this.dummies.find((d) => d.id === id)!.shake = 0.45; }

  draw(gl: THREE.WebGLRenderer, dt: number, calm: boolean): void {
    this.clock += dt;
    const was = this.change;
    this.change += dt;
    const long = calm ? 0 : 0.62;
    if (was <= long / 2 && this.change > long / 2) { this.hero.wear(this.next); this.twin.wear(this.next); }
    const k = Math.min(1, this.change / (long || 1)), ease = k * k * (3 - 2 * k), hop = Math.sin(k * Math.PI);
    if (!calm && k >= 1 && !this.spin) this.turned += dt * 0.3;
    // He swings to and fro rather than turn his back on us.
    const a = FACING + Math.sin(this.turned) * 0.75 + this.spin + ease * Math.PI * 2;
    const as = { bull: { x: 0, y: hop * 0.5, z: 0, a, vx: 0, vz: 0, vy: 0, mode: 'walk', act: 0, move: 'toss', wind: 0, leap: false, flat: 0 }, idle: 0, broken: 0, tower: null } as unknown as Sim;
    this.hero.draw(as, dt, calm);
    this.twin.draw(as, dt, calm);
    for (const d of this.dummies) { d.shake = Math.max(0, d.shake - dt); d.all.rotation.z = calm ? 0 : Math.sin(d.shake * 42) * d.shake * 0.22; }
    const how: Posture = this.change < 1.7 ? 'cheer' : 'stand', { x, y } = this.corner.position;
    if (this.man.mesh.visible) { pose(this.points, how, x - 0.62, y, 0.35, Math.PI * 0.62, calm ? 0 : this.clock); this.man.draw(this.points, 0); }
    gl.render(this.scene, this.camera);
  }
  /** Compiled before it is first seen. */
  warm(gl: THREE.WebGLRenderer): void { gl.compile(this.scene, this.camera); }
}
