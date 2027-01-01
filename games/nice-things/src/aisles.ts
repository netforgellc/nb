// Draws what only the grocery store has: carts, spills, shoppers, the soda display and its geyser. Rough shapes for now.
import * as THREE from 'three';
import { Figure } from './figure';
import { SODA, SPOUT, type Market } from './grocery';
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
    const wire = plain(0xb9c4cc, 0.25), red = plain(0xd8453a), dark = plain(0x33363c);
    for (const _ of sim.carts) {
      const g = new THREE.Group(), basket = new THREE.Group(), box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, to = g) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; to.add(b); /* After the see-through outline: nobody is hidden by wire. */ b.renderOrder = 2; };
      box(1.1, 0.05, 0.72, 0, 0.36, 0, wire);
      // Bars, so that he can be seen inside.
      for (const z of [-0.36, 0.36]) for (const y of [0.5, 0.66, 0.82]) box(1.1, 0.03, 0.03, 0, y, z, wire, basket);
      for (const x of [-0.55, 0.55]) for (const y of [0.5, 0.66, 0.82]) box(0.03, 0.03, 0.72, x, y, 0, wire, basket);
      for (const x of [-0.55, -0.2, 0.2, 0.55]) for (const z of [-0.36, 0.36]) box(0.03, 0.5, 0.03, x, 0.6, z, wire, basket);
      box(0.06, 0.06, 0.8, -0.72, 0.95, 0, red);
      for (const x of [-0.42, 0.42]) for (const z of [-0.28, 0.28]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.07, 12).rotateX(Math.PI / 2), dark); w.position.set(x, 0.1, z); w.renderOrder = 2; g.add(w); box(0.03, 0.24, 0.03, x, 0.24, z, wire); }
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
    // One giant bottle, open at the top.
    const big = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [0.7, 0], [0.74, 0.1], [0.74, 0.95], [0.5, 1.2], [0.22, 1.5], [0.2, 1.85], [0.27, 1.87], [0.27, 1.98], [0.14, 1.98], [0.12, 1.5]].map(([x, y]) => new THREE.Vector2(x, y)), 32), plain(0x8a3320, 0.12)), label = new THREE.Mesh(new THREE.CylinderGeometry(0.755, 0.755, 0.45, 32, 1, true), plain(0xfff3dc));
    big.position.set(SODA.x, 0, SODA.z);
    label.position.set(SODA.x, 0.55, SODA.z);
    big.castShadow = true;
    scene.add(big, label);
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
