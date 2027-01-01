// The owner behind the window: arms, hands and face. src/owner.ts decides how he feels.
import * as THREE from 'three';
import { model } from './models';
import type { Mood, Owner } from './owner';

/** Hands: sideways from his middle, up, and towards the glass. back: he shows the backs of his hands. */
interface Pose { lx: number; ly: number; lz: number; rx: number; ry: number; rz: number; back: number; lid: number; mouth: number; wide: number; brow: number; tilt: number; nod: number; sink: number }
const BONE = 0.34;

export class Man {
  readonly all = new THREE.Group();
  private head = new THREE.Group();
  private arms: { arm: THREE.Group; fore: THREE.Group }[] = [];
  private eyes: { lid: THREE.Group; brow: THREE.Group; pupil: THREE.Group; side: number }[] = [];
  private mouth: THREE.Group;
  private now: Pose;

  constructor() {
    // The models face +x. He faces the shop.
    const facing = (g: THREE.Object3D) => { const f = new THREE.Group(); f.rotation.y = -Math.PI / 2; g.add(f); return f; };
    this.dye(model('man_body', facing(this.all)));
    this.head.position.y = 0;
    this.all.add(this.head);
    const face = facing(this.head);
    this.face = face;
    this.dye(model('man_head', face));
    this.mouth = model('man_mouth', face, 0.232, 0.085, 0);
    for (const side of [-1, 1]) {
      const eye = new THREE.Group(), lids = new THREE.Group(), lid = new THREE.Group();
      eye.position.set(0.215, 0.35, side * 0.105);
      eye.rotation.y = -side * 0.24;
      lids.scale.set(0.8, 1.12, 0.9);
      model('man_lid', lid);
      lids.add(lid);
      eye.add(lids);
      const pupil = model('man_pupil', eye), brow = model('man_brow', eye, 0.035, 0.145, 0);
      this.dye(brow);
      face.add(eye);
      this.eyes.push({ lid, brow, pupil, side });
      const arm = new THREE.Group(), fore = new THREE.Group();
      arm.position.set(side * 0.4, -0.18, 0.1);
      model('man_arm', facing(arm));
      fore.position.y = -BONE;
      fore.rotation.order = 'ZYX';
      model('man_fore', facing(fore));
      arm.add(fore);
      this.all.add(arm);
      this.arms.push({ arm, fore });
    }
    // The sun comes from the shop's side, and the wall would keep him in the dark.
    this.all.traverse((o) => { o.castShadow = o.receiveShadow = false; });
    this.now = this.pose('calm', 0, true);
  }

  /** The manager is another man of the same build: other colors, glasses, and a paper hat. */
  dress(as: 'owner' | 'manager'): void {
    const boss = as === 'manager';
    if (!this.extra) {
      if (!boss) return;
      this.extra = new THREE.Group();
      const paper = new THREE.MeshStandardMaterial({ color: 0xfffaf0, roughness: 0.8, envMapIntensity: 0.3 }), stripe = new THREE.MeshStandardMaterial({ color: 0xe8743b, roughness: 0.8, envMapIntensity: 0.3 }), dark = new THREE.MeshStandardMaterial({ color: 0x33221f, roughness: 0.3, envMapIntensity: 0.6 });
      const cap = (h: number, y: number, r: number, m: THREE.Material) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.94, r, h, 28), m); o.scale.z = 0.72; o.position.set(-0.02, y, 0); this.extra!.add(o); };
      cap(0.17, 0.62, 0.25, paper); cap(0.045, 0.57, 0.256, stripe);
      for (const e of [-1, 1]) { const rim = new THREE.Mesh(new THREE.TorusGeometry(0.098, 0.013, 8, 26).rotateY(Math.PI / 2), dark); rim.position.set(0.285, 0.35, e * 0.108); rim.rotation.y = -e * 0.2; this.extra.add(rim); }
      this.face.add(this.extra);
      this.all.traverse((o) => { o.castShadow = o.receiveShadow = false; });
    }
    this.extra.visible = boss;
    for (const { mesh, plain, other } of this.coats) mesh.geometry.setAttribute('color', boss ? other : plain);
  }
  private extra: THREE.Group | null = null;
  private face!: THREE.Group;
  private coats: { mesh: THREE.Mesh; plain: THREE.BufferAttribute; other: THREE.BufferAttribute }[] = [];
  /** The green of the waistcoat becomes teal, and brown hair goes gray. */
  private dye(from: THREE.Object3D): void {
    from.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const plain = o.geometry.getAttribute('color') as THREE.BufferAttribute, other = plain.clone();
      for (let i = 0; i < plain.count; i++) {
        const r = plain.getX(i), g = plain.getY(i), b = plain.getZ(i);
        if (g > r * 1.7 && g > b * 1.2) other.setXYZ(i, g * 2.6, g * 0.62, g * 0.16);
        else if (r < 0.25 && r > g * 1.5 && g > b * 1.2) other.setXYZ(i, r * 1.9, r * 1.85, r * 1.75);
      }
      this.coats.push({ mesh: o, plain, other });
    });
  }

  private pose(mood: Mood, t: number, calm: boolean): Pose {
    const wave = (f: number, a: number) => (calm ? 0 : Math.sin(t * f) * a), w = wave(12, 0.02);
    const both = (x: number, y: number, z: number) => ({ lx: x, ly: y, lz: z, rx: x, ry: y, rz: z });
    const rest = { ...both(0.52, -0.8, 0.1), back: 0, lid: 0.05, mouth: 0.3, wide: 1.2, brow: 0.035, tilt: 0.15, nod: 0, sink: 0 };
    const all: Record<Mood, Pose> = {
      calm: { ...rest, rx: 0.64 + wave(4, 0.13), ry: 0.4 },
      gasp: { ...rest, ...both(0.3, 0.2, 0.22), back: 1, lid: 0, mouth: 1.25, wide: 1, brow: 0.05, tilt: 0.4, nod: -0.12 },
      hair: { ...rest, ...both(0.25, 0.62 + w, 0.06), back: 1, lid: 0, mouth: 1.5, wide: 1.25, brow: 0.06, tilt: 0.7, nod: wave(14, 0.1) },
      pray: { ...rest, ...both(0.045, 0.0 + w, 0.4), back: 0.5, lid: 0.1, mouth: 0.4, wide: 0.7, brow: 0.05, tilt: 0.8, nod: 0.12 + wave(5, 0.08) },
      peek: { ...rest, ...both(0.13, 0.1 + w, 0.36), back: 1, lid: 0, mouth: 0.5, wide: 0.8, brow: 0.05, tilt: 0.7, nod: 0.1 },
      eyes: { ...rest, ...both(0.13, 0.36 + w, 0.36), back: 1, lid: 1, mouth: 1.1, wide: 1.2, brow: 0.05, tilt: 0.6, nod: wave(9, 0.06) },
      faint: { ...rest, rx: 0.1, ry: 0.52, rz: 0.3, back: 0, lid: 1, mouth: 0.9, wide: 0.8, brow: 0.04, tilt: 0.7, nod: -0.35, sink: t < 0.6 ? 0 : Math.min(2, (t - 0.6) ** 2 * 3) },
    };
    return all[mood];
  }

  /** `turn` is where the bull is, sideways, from -1 to 1. */
  draw(o: Owner, turn: number, y: number, dt: number, calm: boolean): void {
    const p = this.now, to = this.pose(o.mood, o.time, calm), k = 1 - Math.exp(-12 * dt);
    for (const n of Object.keys(p) as (keyof Pose)[]) p[n] += (to[n] - p[n]) * k;
    this.arms.forEach(({ arm, fore }, i) => {
      // Two bones of equal length from the shoulder to the hand, the elbow pointing outwards.
      const e = i ? 1 : -1, dx = (i ? p.rx : p.lx) - 0.4, dy = (i ? p.ry : p.ly) + 0.18, d = Math.min(BONE * 1.98, Math.hypot(dx, dy)), open = Math.acos(d / (2 * BONE));
      arm.position.z = i ? p.rz : p.lz;
      arm.rotation.z = e * (Math.atan2(dx, -dy) + open);
      fore.rotation.set(0, e * p.back * Math.PI, -e * 2 * open);
    });
    const gone = o.mood === 'faint';
    this.head.rotation.set(p.nod, gone || o.mood === 'calm' ? turn * 0.25 : turn * 0.6, gone ? Math.min(0.5, o.time) : 0);
    this.mouth.scale.set(1, Math.max(0.12, p.mouth), p.wide);
    const blink = !calm && o.time % 3.1 > 2.98 ? 1 : 0;
    for (const e of this.eyes) {
      e.lid.rotation.z = 0.95 - Math.max(p.lid, blink) * 2.25;
      e.brow.position.y = 0.145 + p.brow;
      e.brow.rotation.x = e.side * p.tilt;
      e.pupil.position.set(0, -0.02, -turn * 0.022);
    }
    this.all.position.y = y - p.sink;
  }
}
