// Draws what only the grocery store has: carts, spills, shoppers, the soda display and its geyser.
import * as THREE from 'three';
import { sign } from './fifties';
import { Figure } from './figure';
import { cartShapes } from './goods';
import { SODA, SPOUT, type Market } from './grocery';
import { drawn } from './shop';
import { TINTS } from './tints';

const DROPS = 260;
/** How much wider a basket gets with him in it. */
const BULGE = 1.32;
const plain = (color: number, roughness = 0.4) => new THREE.MeshStandardMaterial({ color, roughness, envMapIntensity: 0.6 });

export class Aisles {
  private carts: THREE.Group[] = [];
  /** The baskets: with him inside, the sides bulge. */
  private baskets: THREE.Group[] = [];
  private spills: THREE.InstancedMesh;
  private people: Figure[];
  private jet: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();

  constructor(scene: THREE.Scene, sim: Market) {
    const wire = new THREE.MeshStandardMaterial({ color: 0xd5dde2, roughness: 0.18, metalness: 0.5, envMapIntensity: 1.6 }), red = plain(0xe8743b, 0.3), dark = plain(0x33363c, 0.7), shapes = cartShapes(), name = sign('Fine Foods', 0.38, 0.13, '#fff4d8', '#1f9a9a', '#e8743b');
    for (const _ of sim.carts) {
      const g = new THREE.Group(), basket = new THREE.Group(), part = (shape: THREE.BufferGeometry, m: THREE.Material, to = g) => { const o = new THREE.Mesh(shape, m); o.castShadow = o.receiveShadow = true; /* After the see-through outline: nobody is hidden by wire. */ o.renderOrder = 2; to.add(o); return o; };
      part(shapes.basket, wire, basket); part(shapes.frame, wire); part(shapes.red, red); part(shapes.dark, dark);
      const plate = part(name.geometry, name.material as THREE.Material);
      plate.position.set(0.576, 0.64, 0);
      plate.rotation.y = Math.PI / 2;
      plate.castShadow = false;
      g.add(basket);
      this.baskets.push(basket);
      this.carts.push(g);
      scene.add(g);
    }
    // A puddle with an uneven edge.
    const n = 28, pts = Array.from({ length: n }, (_, i) => { const a = (i / n) * 6.283, r = 1 + Math.sin(a * 3) * 0.09 + Math.sin(a * 5 + 1) * 0.07; return new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r); });
    this.spills = new THREE.InstancedMesh(new THREE.ShapeGeometry(new THREE.Shape(pts)).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ roughness: 0.08, envMapIntensity: 1.1, transparent: true, opacity: 0.88, depthWrite: false }), 140);
    this.spills.setColorAt(0, TINTS[0]!);
    this.jet = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 8, 6), plain(0xf3e2c8, 0.15), DROPS);
    for (const x of [this.spills, this.jet]) { x.count = 0; x.frustumCulled = false; scene.add(x); }
    this.spills.receiveShadow = true;
    // One giant bottle, open at the top, on a crate of its own. Somebody left the mints right beside it.
    const turned = (rows: number[][], m: THREE.Material) => { const o = new THREE.Mesh(new THREE.LatheGeometry(rows.map(([x, y]) => new THREE.Vector2(x, y)), 40), m); o.position.set(SODA.x, 0, SODA.z); o.castShadow = o.receiveShadow = true; scene.add(o); return o; };
    const cola = plain(0x5a2413, 0.08), chrome = wire;
    cola.envMapIntensity = 1.2;
    turned([[0, 0], [0.8, 0], [0.82, 0.03], [0.82, 0.12], [0.78, 0.15], [0, 0.15]], chrome);
    turned([[0.7, 0.15], [0.74, 0.22], [0.73, 0.4], [0.68, 0.55], [0.72, 0.75], [0.745, 0.95], [0.7, 1.15], [0.5, 1.36], [0.27, 1.55], [0.21, 1.7], [0.21, 1.84]], cola);
    turned([[0.21, 1.84], [0.26, 1.845], [0.27, 1.9], [0.25, 1.95], [0.15, 1.95], [0.13, 1.84], [0.12, 1.5]], chrome);
    const label = turned([[0.7, 0.6], [0.745, 0.7], [0.765, 0.85], [0.768, 0.98], [0.735, 1.08]], new THREE.MeshStandardMaterial({ roughness: 0.3, envMapIntensity: 0.6, map: drawn(1536, 256, () => {}) })), map = (label.material as THREE.MeshStandardMaterial).map!;
    const paint = () => { const c = (map.image as HTMLCanvasElement).getContext('2d')!; c.fillStyle = '#e2483c'; c.fillRect(0, 0, 1536, 256); c.fillStyle = '#fff4d8'; c.fillRect(0, 14, 1536, 12); c.fillRect(0, 230, 1536, 12); c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '150px Playball'; for (const x of [256, 768, 1280]) { c.fillStyle = '#0003'; c.fillText('Fizzy', x + 5, 137); c.fillStyle = '#fff4d8'; c.fillText('Fizzy', x, 132); } map.needsUpdate = true; };
    paint();
    void document.fonts.load('150px Playball').then(paint);
    // The name towards the store.
    label.rotation.y = -0.4;
    this.people = sim.shoppers.map((p) => new Figure(p.look, scene));
  }

  draw(sim: Market, calm: boolean): void {
    sim.carts.forEach((c, i) => { const g = this.carts[i]!, v = Math.hypot(c.vx, c.vz); g.position.set(c.x, calm ? 0 : Math.abs(Math.sin(sim.time * 40 + i)) * Math.min(0.025, v * 0.003), c.z); g.rotation.y = -c.a; const full = this.baskets[i]!.scale, to = sim.trip?.cart === c ? BULGE : 1; full.z += (to - full.z) * 0.3; });
    sim.spills.forEach((s, i) => {
      this.spills.setMatrixAt(i, this.m.compose(this.v.set(s.x, 0.016 + i * 0.00012, s.z), this.q.setFromAxisAngle(this.s.set(0, 1, 0), i * 2.4), this.s.set(s.r, 1, s.r)));
      this.spills.setColorAt(i, TINTS[s.tint]!);
    });
    this.spills.count = sim.spills.length;
    this.spills.instanceMatrix.needsUpdate = true;
    this.spills.instanceColor!.needsUpdate = true;
    sim.shoppers.forEach((p, i) => this.people[i]!.draw(p.points, p.doll?.hatSpin ?? 0));
    // Up out of the bottle and down all round, each drop on a course of its own.
    const left = sim.geyser.left, power = Math.min(1, left * 2, (SPOUT - left) * 4);
    this.jet.count = left > 0 ? DROPS : 0;
    if (left <= 0) return;
    for (let i = 0; i < DROPS; i++) {
      const t = (sim.time * 0.9 + i * 0.618) % 1, a = i * 2.4, out = (0.3 + ((i * 7) % 10) / 10) * 3.2 * power, y = SODA.h + 11 * t * power - 13 * t * t;
      this.jet.setMatrixAt(i, this.m.compose(this.v.set(SODA.x + Math.cos(a) * out * t, Math.max(0, y), SODA.z + Math.sin(a) * out * t), this.q.identity(), this.s.setScalar(1 + (i % 3) * 0.4)));
    }
    this.jet.instanceMatrix.needsUpdate = true;
  }
}
