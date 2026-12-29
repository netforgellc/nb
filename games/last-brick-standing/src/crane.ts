// How the Log Crane looks. Every part follows its block, so what you see is what the ball hits.
import * as THREE from 'three';
import { CRANE, GRIP, LOGS, type Crane } from './boss';
import { log } from './mill';
import { iron, linkShape, noise, tex } from './pieces';
import type { Block } from './structure';

const LINKS = 60;

export class CraneModel {
  group = new THREE.Group();
  private jib = new THREE.Group();
  private mast = new THREE.Group();
  private drum = new THREE.Group();
  private pulley = new THREE.Group();
  private hook = new THREE.Group();
  private logs: THREE.Mesh[] = [];
  private shelves: { b: Block; o: THREE.Group }[] = [];
  private pins: { b: Block; o: THREE.Mesh }[] = [];
  private braces: { b: Block; o: THREE.Mesh }[] = [];
  private chain: THREE.InstancedMesh;
  private hot = iron.clone();
  /** Three glowing shackles on the chain: one goes with every hit. */
  private shackles: { o: THREE.Group; halo: THREE.Mesh }[] = [];
  private one = new THREE.Object3D();
  private of = (part: Block['part']) => this.blocks.filter((b) => b.part === part);

  constructor(
    private blocks: Block[],
    private boss: Crane,
  ) {
    const { top, foot, reach } = CRANE,
      back = 2.1,
      oak = new THREE.MeshStandardMaterial({ map: tex.wood, normalMap: tex.woodN, color: '#ffc285', roughness: 0.75 }),
      pale = new THREE.MeshStandardMaterial({ map: tex.wood, normalMap: tex.woodN, color: '#ffe0b0', roughness: 0.75 }),
      red = new THREE.MeshStandardMaterial({ color: '#a8321f', roughness: 0.5, metalness: 0.4 }),
      rock = new THREE.MeshStandardMaterial({ map: tex.stone, color: '#b3a897', roughness: 1 });
    /** A timber from one place to another. */
    const beam = (to: THREE.Object3D, a: [number, number], b: [number, number], wide: number, m = oak, z = 0, deep = wide) => {
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]),
        g = new THREE.BoxGeometry(wide, long, deep),
        uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * wide + noise(a[0] * 7 + b[1]), (uv.getY(i) * long) / 2.4);
      const o = new THREE.Mesh(g, m);
      o.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z);
      o.rotation.z = Math.atan2(b[1] - a[1], b[0] - a[0]) - Math.PI / 2;
      o.castShadow = o.receiveShadow = true;
      to.add(o);
      return o;
    };
    const part = (to: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z = 0) => {
      const o = new THREE.Mesh(g, m);
      o.position.set(x, y, z);
      o.castShadow = o.receiveShadow = true;
      to.add(o);
      return o;
    };

    // The iron mast inside the tower, with the ring the jib turns on
    const high = top - foot;
    part(this.mast, new THREE.CylinderGeometry(0.15, 0.15, high, 14), iron, 0, 0);
    for (const k of [-0.46, -0.167, 0.167, 0.46]) part(this.mast, new THREE.CylinderGeometry(0.22, 0.22, 0.16, 14), iron, 0, k * high);
    part(this.mast, new THREE.CylinderGeometry(1.2, 1.3, 0.24, 36), iron, 0, high / 2 + 0.05);

    // Crossed braces in three stories. Each hangs on one piece of a leg and goes with it.
    const legs = this.of('leg'),
      each = high / CRANE.rows;
    for (let i = 0; i < 3; i++)
      for (const s of [-1, 1]) {
        const low = Math.round(i * 5.34),
          b = legs[low * 2 + (s < 0 ? 0 : 1)],
          rise = 4.2 * each,
          g = new THREE.Group(),
          o = beam(g, [0, 0.1], [-s * 2.1, rise], 0.2, pale, s < 0 ? -0.42 : -0.62, 0.16);
        this.group.add(g);
        this.braces.push({ b, o });
      }

    // An iron pin holds each piece of the tower to the mast
    const pin = new THREE.BoxGeometry(1, 0.07, 0.07);
    for (const b of legs) {
      const g = new THREE.Group();
      this.pins.push({ b, o: part(g, pin, iron, b.order! % 2 ? -0.5 : 0.5, 0, -0.3) });
      this.group.add(g);
    }

    // The jib: a long truss, the winch, and a box of stones behind. Its middle is where the block's is.
    const J = new THREE.Group();
    J.position.set(-2.6, -0.42, 0);
    this.jib.add(J);
    beam(J, [-back - 0.2, 0.42], [reach + 0.55, 0.42], 0.34, oak, 0, 0.8);
    beam(J, [0.1, 2.1], [reach + 0.4, 0.85], 0.24, oak, 0, 0.6);
    beam(J, [0.1, 2.1], [-back, 0.6], 0.22, oak, 0, 0.6);
    beam(J, [0.1, 0.5], [0.1, 2.2], 0.36, pale, 0, 0.7);
    for (let i = 1; i < 6; i++) {
      const a = i * 1.2,
        y = 2.08 - (a / (reach + 0.3)) * 1.25;
      beam(J, [a, 0.5], [a, y], 0.14, pale, 0, 0.4);
      if (i > 1) beam(J, [a, 0.55], [a - 1.05, y + 0.12], 0.12, pale, 0.1, 0.18);
    }
    part(J, new THREE.BoxGeometry(1.05, 0.95, 1), oak, -1.75, -0.15);
    for (const k of [-0.3, 0.3]) part(J, new THREE.BoxGeometry(0.1, 1, 1.07), iron, -1.75 + k, -0.15);
    for (let i = 0; i < 7; i++) part(J, new THREE.IcosahedronGeometry(0.2 + noise(i) * 0.07, 1), rock, -2.1 + (i % 4) * 0.23, 0.36 + noise(i + 4) * 0.08, 0.3 + (noise(i + 9) - 0.5) * 0.5).rotation.set(i, i * 2, 0);
    this.drum.position.set(0.95, 1.12, 0.42);
    part(this.drum, new THREE.CylinderGeometry(0.3, 0.3, 0.4, 24).rotateX(Math.PI / 2), oak, 0, 0);
    part(this.drum, new THREE.TorusGeometry(0.5, 0.06, 10, 32), red, 0, 0, 0.26);
    for (let i = 0; i < 3; i++) part(this.drum, new THREE.BoxGeometry(0.98, 0.07, 0.07), red, 0, 0, 0.26).rotation.z = (i / 3) * Math.PI;
    J.add(this.drum);

    // The pulley that runs along the jib, the chain, and the hook with its slings
    part(this.pulley, new THREE.CylinderGeometry(0.3, 0.3, 0.26, 24).rotateX(Math.PI / 2), red, 0, 0.06);
    part(this.pulley, new THREE.BoxGeometry(0.5, 0.16, 0.95), iron, 0, 0.3);
    this.hot.emissive = new THREE.Color();
    this.chain = new THREE.InstancedMesh(linkShape, this.hot, LINKS);
    this.chain.frustumCulled = false;
    this.chain.castShadow = true;
    part(this.hook, new THREE.TorusGeometry(0.19, 0.06, 8, 20), iron, 0, -0.1);
    const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 2.3, 0.4) }),
      haze = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        vertexShader: 'varying vec2 vU; void main() { vU = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'varying vec2 vU; void main() { float d = max(0.0, 1.0 - length(vU)); gl_FragColor = vec4(vec3(1.0, 0.34, 0.06) * d * d, 1.0); }',
      });
    for (let i = 0; i < GRIP; i++) {
      const o = new THREE.Group(),
        halo = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7), haze);
      halo.position.z = 0.3;
      part(o, new THREE.CylinderGeometry(0.23, 0.23, 0.17, 18), glow, 0, 0);
      for (const y of [-0.13, 0.13]) part(o, new THREE.CylinderGeometry(0.26, 0.26, 0.07, 18), iron, 0, y);
      o.add(halo);
      this.group.add(o);
      this.shackles.push({ o, halo });
    }
    const sling = new THREE.Group();
    this.hook.add(sling);
    for (const s of [-1, 1]) {
      const a = [s * 0.08, -0.2],
        b = [s * 1.24, -1.62],
        n = 9;
      for (let i = 0; i < n; i++) {
        const k = (i + 0.5) / n,
          o = part(sling, linkShape, iron, a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k);
        o.rotation.set(0, i % 2 ? 1.35 : 0.25, Math.atan2(b[0] - a[0], a[1] - b[1]), 'ZYX');
      }
      part(sling, new THREE.BoxGeometry(0.1, 0.7, 1.5), iron, s * 1.25, -1.9);
    }
    part(sling, new THREE.BoxGeometry(2.6, 0.1, 1.5), iron, 0, -2.29);
    sling.name = 'sling';
    for (let i = 0; i < LOGS.length; i++) this.logs.push(log(0.6, 1.5));

    for (const b of this.of('shelf')) {
      const o = new THREE.Group();
      beam(o, [-b.w / 2, 0], [b.w / 2, 0], b.h, oak, 0, 1.2);
      this.shelves.push({ b, o });
    }
    // Braces against the posts at the sides
    const [left, , right] = this.shelves;
    beam(left.o, [-1.7, -1.35], [0.5, -0.2], 0.28, pale, 0, 0.6);
    beam(right.o, [1.45, -0.1], [3.1, -0.1], 0.3, pale, 0, 0.8);
    beam(right.o, [3, -1.6], [0.9, -0.2], 0.26, pale, 0, 0.6);
    this.group.add(this.mast, this.jib, this.pulley, this.chain, this.hook, ...this.logs, ...this.shelves.map((s) => s.o));
  }

  draw(t: number, shake: (b: Block) => number) {
    const follow = (o: THREE.Object3D, b: Block) => {
      o.visible = b.state !== 'gone';
      const k = b.state === 'up' ? shake(b) * 0.04 : 0;
      o.position.set(b.x + Math.sin(t * 71 + b.id) * k, b.y + Math.sin(t * 83 + b.id * 2) * k, 0);
      o.rotation.z = b.a;
    };
    follow(this.jib, this.of('jib')[0]);
    follow(this.mast, this.of('mast')[0]);
    this.shelves.forEach(({ b, o }) => follow(o, b));
    this.of('log').forEach((b, i) => follow(this.logs[i], b));
    for (const { b, o } of [...this.braces, ...this.pins]) {
      const g = o.parent!;
      g.visible = b.state === 'up';
      g.position.set(b.x, b.y, 0);
      g.rotation.z = b.a;
    }
    this.drum.rotation.z = this.boss.wound;

    const h = this.of('hoist')[0],
      up = h.state !== 'gone',
      hit = h.state === 'up' ? shake(h) : 0;
    this.shackles.forEach(({ o }, i) => (o.visible = up && this.boss.loaded && i < this.boss.grip));
    this.pulley.visible = this.chain.visible = this.hook.visible = up;
    if (!up) return;
    const c = Math.cos(h.a),
      s = Math.sin(h.a),
      n = Math.min(LINKS, Math.round(h.h / 0.2));
    this.pulley.position.set(h.x - (s * h.h) / 2, h.y + (c * h.h) / 2, 0);
    this.pulley.rotation.z = h.a;
    this.hook.position.set(h.x + (s * h.h) / 2, h.y - (c * h.h) / 2, 0);
    this.hook.rotation.z = h.a;
    this.hook.getObjectByName('sling')!.visible = this.of('log').some((b) => b.state === 'up');
    for (let i = 0; i < n; i++) {
      const k = 0.5 - (i + 0.5) / n;
      this.one.position.set(h.x - s * h.h * k + Math.sin((k + 0.5) * Math.PI) * Math.sin(t * 46) * hit * 0.12, h.y + c * h.h * k, 0);
      this.one.rotation.set(0, i % 2 ? 1.35 : 0.25, h.a, 'ZYX');
      this.one.scale.setScalar(1.35);
      this.one.updateMatrix();
      this.chain.setMatrixAt(i, this.one.matrix);
    }
    // Spread along whatever chain is out, with a slow pulse
    this.shackles.forEach(({ o, halo }, i) => {
      const k = 0.5 - (i + 1) / (GRIP + 1);
      o.position.set(h.x - s * h.h * k, h.y + c * h.h * k, 0);
      o.rotation.z = h.a;
      halo.scale.setScalar(0.85 + Math.sin(t * 5 - i * 0.9) * 0.2);
    });
    this.chain.count = n;
    this.chain.instanceMatrix.needsUpdate = true;
    // It glows while it can be made to drop its load, and hotter with every hit
    const heat = this.boss.loaded ? 0.16 + (1 - this.boss.grip / GRIP) * 1.1 : 0;
    this.hot.emissive.setRGB(1.6, 0.36, 0.05).multiplyScalar(heat * (0.8 + Math.sin(t * 8) * 0.2));
  }
  dispose() {
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh && o.geometry !== linkShape) o.geometry.dispose();
    });
    this.chain.dispose();
    this.hot.dispose();
  }
}
