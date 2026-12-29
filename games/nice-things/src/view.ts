// Draws the test room in simple shapes. It reads the rules and never changes them.
import * as THREE from 'three';
import { BOARDS, COUNTERS, HALF_D, HALF_W, HIGHS, KINDS, SHELF_D, SHELF_H, SHELF_L, TABLES, TABLE_H, TOWER, type Kind } from './room';
import type { Event, Sim } from './sim';
import { Shards } from './shards';

const TINTS = [0x3f7fdc, 0x3f7fdc, 0xff92ab, 0x74d3b0, 0xffcf4a, 0xe9584c].map((c) => new THREE.Color(c));
const WHITE = new THREE.Color(0xf6f2ea);
const UP = new THREE.Vector3(0, 1, 0);

/** Turned on a wheel: radius and height pairs from the foot to the rim. White, with bands that take the piece's color. */
function pot(profile: [number, number, 0 | 1][], extra: [THREE.BufferGeometry, 0 | 1][] = []): THREE.BufferGeometry {
  const parts: [THREE.BufferGeometry, (k: number) => number][] = [];
  const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 14);
  parts.push([g, (i) => profile[i % profile.length]![2]]);
  for (const [e, band] of extra) parts.push([e, () => band]);
  const pos: number[] = [], nor: number[] = [], band: number[] = [];
  for (const [geo, at] of parts) {
    const p = geo.getAttribute('position'), n = geo.getAttribute('normal'), ix = geo.index;
    for (let k = 0; k < (ix ? ix.count : p.count); k++) { const i = ix ? ix.getX(k) : k; pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); band.push(at(i)); }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('band', new THREE.Float32BufferAttribute(band, 1));
  return out;
}
const handle = (x: number, y: number, r: number) => new THREE.TorusGeometry(r, 0.018, 5, 10).translate(x, y, 0);
const SHAPES: Record<Kind, () => THREE.BufferGeometry> = {
  cup: () => pot([[0.05, 0, 0], [0.09, 0.05, 1], [0.12, 0.17, 1], [0.12, 0.18, 0], [0.1, 0.17, 0], [0.06, 0.04, 0], [0, 0.03, 0]], [[handle(0.14, 0.1, 0.045), 1]]),
  plate: () => pot([[0, 0, 1], [0.06, 0, 1], [0.07, 0.005, 0], [0.12, 0.02, 0], [0.17, 0.035, 1], [0.17, 0.045, 1], [0.1, 0.02, 0], [0, 0.012, 1]].map(([r, y, b]) => [r, y, b] as [number, number, 0 | 1])).rotateX(1.25).translate(0, 0.16, 0),
  bowl: () => pot([[0.06, 0, 0], [0.12, 0.05, 1], [0.16, 0.15, 1], [0.15, 0.16, 0], [0.1, 0.06, 0], [0, 0.03, 0]]),
  teapot: () => pot([[0.08, 0, 0], [0.16, 0.08, 1], [0.17, 0.15, 1], [0.12, 0.23, 0], [0.07, 0.25, 1], [0.03, 0.28, 0], [0, 0.31, 1]], [[handle(-0.18, 0.14, 0.07), 0], [new THREE.CylinderGeometry(0.018, 0.035, 0.16, 7).rotateZ(-0.8).translate(0.21, 0.17, 0), 0]]),
  vase: () => pot([[0.07, 0, 0], [0.13, 0.12, 1], [0.13, 0.22, 1], [0.06, 0.33, 0], [0.05, 0.38, 0], [0.09, 0.43, 1], [0.07, 0.43, 0], [0.03, 0.34, 0]]),
  stool: () => pot([[0, 0.34, 0], [0.2, 0.34, 0], [0.21, 0.37, 1], [0.2, 0.41, 1], [0, 0.42, 1]], [0, 1, 2].map((k) => [new THREE.CylinderGeometry(0.025, 0.03, 0.36, 6).translate(Math.cos(k * 2.09) * 0.14, 0.17, Math.sin(k * 2.09) * 0.14), 0] as [THREE.BufferGeometry, 0])),
};

/** China: white, with the bands in the instance's own color. */
function china(base: number, rough: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: rough, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.base = { value: new THREE.Color(base) };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float band; varying float vBand;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBand = band;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 base; varying float vBand;').replace('#include <color_fragment>', 'diffuseColor.rgb = mix(base, vColor.rgb, step(0.5, vBand));');
  };
  return m;
}

/**
 * Camera angles to compare. wide and tall: metres of room across the screen when it lies or stands, back: least distance,
 * deep: how much it moves with him towards and away from the camera.
 */
export const VIEWS = [
  { name: 'A: whole room', pitch: 0.87, yaw: 0, wide: 16.2, tall: 9, back: 25.5, deep: 0.12 },
  { name: 'B: lower', pitch: 0.6, yaw: 0, wide: 15.5, tall: 9, back: 23, deep: 0.25 },
  { name: 'C: close, follows him', pitch: 0.72, yaw: 0, wide: 10, tall: 7, back: 15, deep: 0.7 },
  { name: 'D: from the corner', pitch: 0.72, yaw: 0.6, wide: 17, tall: 9.5, back: 27, deep: 0.3 },
];

export class View {
  angle = 0;
  readonly gl: THREE.WebGLRenderer;
  readonly shards: Shards;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(28, 1, 1, 80);
  private kinds = new Map<Kind, THREE.InstancedMesh>();
  private bits: THREE.InstancedMesh;
  private wood: THREE.InstancedMesh;
  private planks: { p: THREE.Vector3; v: THREE.Vector3; q: THREE.Quaternion; s: THREE.Vector3; axis: THREE.Vector3; spin: number }[] = [];
  private shelves: THREE.Group[] = [];
  private tables: THREE.Group[] = [];
  private stand: THREE.Mesh;
  private glow: THREE.Mesh;
  private bull = new THREE.Group();
  private head = new THREE.Group();
  private legs: THREE.Group[] = [];
  private arrow: THREE.Mesh;
  private stride = 0;
  private focus = new THREE.Vector3();
  private shake = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private q2 = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private one = new THREE.Vector3(1, 1, 1);
  calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(host: HTMLElement, private sim: Sim, readonly phone: boolean) {
    this.gl = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.gl.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFShadowMap;
    host.append(this.gl.domElement);
    this.scene.background = new THREE.Color(0x2a1f2b);
    this.scene.add(new THREE.HemisphereLight(0xfff4e6, 0x8a6a5a, 1.5));
    const sun = new THREE.DirectionalLight(0xfff0d8, 2.3);
    sun.position.set(-6, 13, 8);
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(phone ? 1024 : 2048);
    Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 9, bottom: -9, near: 2, far: 32 });
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.03;
    this.scene.add(sun);

    this.room();
    for (const k of KINDS) {
      const mesh = new THREE.InstancedMesh(SHAPES[k](), china(k === 'stool' ? 0x4a3326 : 0xf6f2ea, k === 'stool' ? 0.7 : 0.25), k === 'stool' ? 60 : sim.pieces.filter((p) => p.kind === k).length + 150);
      mesh.castShadow = true;
      mesh.receiveShadow = !phone;
      mesh.frustumCulled = false;
      this.kinds.set(k, mesh);
      this.scene.add(mesh);
    }
    this.shards = new Shards(phone ? 2400 : 4000);
    // A bent four-sided chip.
    const chip = new THREE.BufferGeometry();
    chip.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0.1, -0.3, 0.2, 0, -0.8, 0.9, 0.18, 0.1, -0.2, 0.05, 0.8], 3));
    chip.setIndex([0, 2, 1, 0, 3, 2]);
    chip.computeVertexNormals();
    this.bits = new THREE.InstancedMesh(chip, new THREE.MeshStandardMaterial({ roughness: 0.55, side: THREE.DoubleSide }), this.shards.max);
    this.bits.setColorAt(0, WHITE);
    this.wood = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x9a6238, roughness: 0.75 }), 220);
    for (const x of [this.bits, this.wood]) { x.count = 0; x.frustumCulled = false; x.receiveShadow = true; this.scene.add(x); }
    this.wood.castShadow = true;

    this.stand = this.block(new THREE.CylinderGeometry(TOWER.r - 0.05, TOWER.r, TOWER.base, 28), 0x5b3a78, TOWER.x, TOWER.base / 2, TOWER.z);
    this.glow = new THREE.Mesh(new THREE.TorusGeometry(TOWER.r + 0.18, 0.07, 8, 40).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd34d }));
    this.glow.position.set(TOWER.x, 0.06, TOWER.z);
    this.glow.visible = false;
    this.scene.add(this.glow);
    this.arrow = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape([[0, -0.16], [0.72, -0.16], [0.72, -0.38], [1, 0], [0.72, 0.38], [0.72, 0.16], [0, 0.16]].map(([x, y]) => new THREE.Vector2(x, y)))).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd34d, transparent: true, opacity: 0.85, depthTest: false }));
    this.arrow.renderOrder = 5;
    this.scene.add(this.arrow);
    this.makeBull();
    this.reset(sim);
    addEventListener('resize', () => this.size());
    this.size();
  }

  private block(g: THREE.BufferGeometry, color: number, x: number, y: number, z: number, to: THREE.Object3D = this.scene): THREE.Mesh {
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 0.75 }));
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    to.add(m);
    return m;
  }

  private room(): void {
    const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
    for (let k = 0; k < 11; k++) this.block(box(HALF_W * 2, 0.2, 0.985), k % 2 ? 0x74492f : 0x7c5034, 0, -0.1, k + 0.5 - HALF_D);
    this.block(box(HALF_W * 2 + 0.4, 4.1, 0.2), 0xe9cfae, 0, 2.05, -HALF_D - 0.1);
    this.block(box(HALF_W * 2 + 0.4, 0.9, 0.06), 0x6fae9f, 0, 0.45, -HALF_D + 0.03);
    for (const s of [-1, 1]) {
      this.block(box(0.2, s < 0 ? 3.7 : 1, HALF_D * 2), 0xdcbf9c, s * (HALF_W + 0.1), s < 0 ? 1.85 : 0.5, 0);
    }
    for (const h of HIGHS) this.block(h.alongX ? box(h.len, 0.07, 0.42) : box(0.42, 0.07, h.len), 0xa8703f, h.x, h.y - 0.04, h.z);
    for (const c of COUNTERS) { this.block(box(c.hw * 2, c.h - 0.08, c.hd * 2), 0x3f7f86, c.x, c.h / 2 - 0.04, c.z); this.block(box(c.hw * 2 + 0.1, 0.08, c.hd * 2 + 0.1), 0xf0dcbc, c.x, c.h - 0.04, c.z); }
    this.sim.shelves.forEach((s, i) => {
      const g = new THREE.Group(), inner = new THREE.Group(), len = this.sim.half(i) * 2, wood = s.free ? 0xb9793f : 0x8f5a34;
      for (const e of [-1, 1]) this.block(s.free ? box(SHELF_D, SHELF_H, 0.08) : box(0.08, SHELF_H, SHELF_D), wood, s.free ? 0 : (e * len) / 2, SHELF_H / 2, s.free ? (e * SHELF_L) / 2 : 0, inner);
      for (const y of [...BOARDS, SHELF_H]) this.block(s.free ? box(SHELF_D, 0.06, SHELF_L) : box(len, 0.06, SHELF_D), wood, 0, y - 0.04, 0, inner);
      g.add(inner);
      this.shelves.push(g);
      this.scene.add(g);
    });
    for (const t of TABLES) {
      const g = new THREE.Group();
      const big = t.r > 0.5;
      this.block(new THREE.CylinderGeometry(t.r, t.r, 0.06, 28), big ? 0xf2e6d8 : 0xb9793f, 0, TABLE_H - 0.04, 0, g);
      if (big) this.block(new THREE.CylinderGeometry(t.r, t.r + 0.06, 0.35, 28, 1, true), 0xe8707a, 0, TABLE_H - 0.22, 0, g);
      this.block(new THREE.CylinderGeometry(big ? 0.09 : 0.06, 0.25, TABLE_H - 0.1, 10), 0x8a5830, 0, TABLE_H / 2 - 0.05, 0, g);
      g.position.set(t.x, 0, t.z);
      this.tables.push(g);
      this.scene.add(g);
    }
  }

  /** Simple shapes only. The real bull comes with the art. */
  private makeBull(): void {
    const hide = 0xdc9a5c, dark = 0x6a3a20, pale = 0xfbdcc4;
    const ball = (r: number, sx: number, sy: number, sz: number, c: number, x: number, y: number, z: number, to: THREE.Object3D) => { const m = this.block(new THREE.SphereGeometry(r, 18, 14), c, x, y, z, to); m.scale.set(sx, sy, sz); return m; };
    ball(0.5, 1.25, 0.95, 0.92, hide, 0.02, 0.95, 0, this.bull);
    ball(0.42, 1, 1, 1, hide, 0.35, 1.1, 0, this.bull);
    this.head.position.set(0.72, 1.32, 0);
    ball(0.3, 0.95, 1, 1, hide, 0, 0, 0, this.head);
    ball(0.21, 0.9, 0.8, 1.1, pale, 0.25, -0.12, 0, this.head);
    for (const s of [-1, 1]) {
      ball(0.085, 0.6, 1.1, 1, 0xffffff, 0.24, 0.1, s * 0.12, this.head);
      ball(0.045, 0.6, 1.1, 1, 0x1c1210, 0.29, 0.1, s * 0.115, this.head);
      ball(0.13, 0.5, 0.6, 1.3, hide, -0.04, 0.07, s * 0.35, this.head);
      const horn = this.block(new THREE.ConeGeometry(0.07, 0.36, 9), 0xfff2d0, 0.02, 0.32, s * 0.27, this.head);
      horn.rotation.set(s * 0.6, 0, 0);
      for (const x of [-0.36, 0.38]) {
        const leg = new THREE.Group();
        leg.position.set(x, 0.72, s * 0.24);
        this.block(new THREE.CylinderGeometry(0.13, 0.08, 0.6, 9), hide, 0, -0.3, 0, leg);
        this.block(new THREE.CylinderGeometry(0.09, 0.1, 0.13, 9), dark, 0, -0.65, 0, leg);
        this.legs.push(leg);
        this.bull.add(leg);
      }
    }
    const ring = this.block(new THREE.TorusGeometry(0.07, 0.018, 6, 14), 0xffc94d, 0.42, -0.22, 0, this.head);
    ring.rotation.y = Math.PI / 2;
    const tail = this.block(new THREE.CylinderGeometry(0.03, 0.03, 0.55, 6), hide, -0.7, 1.2, 0, this.bull);
    tail.rotation.z = 0.8;
    ball(0.09, 1, 1, 1, dark, -0.9, 1.4, 0, this.bull);
    this.bull.add(this.head);
    // His outline shows through whatever hides him. Drawn after the room and before the bull himself.
    const ghost = new THREE.MeshBasicMaterial({ color: 0xffc27a, depthFunc: THREE.GreaterDepth, depthWrite: false });
    const parts: THREE.Mesh[] = [];
    this.bull.traverse((o) => { if (o instanceof THREE.Mesh) parts.push(o); });
    for (const p of parts) {
      p.renderOrder = 2;
      const g = new THREE.Mesh(p.geometry, ghost);
      g.renderOrder = 1;
      p.add(g);
    }
    this.scene.add(this.bull);
  }

  reset(sim: Sim): void {
    this.sim = sim;
    this.shake = 0;
    this.planks = [];
    this.wood.count = 0;
    Object.assign(this.shards, new Shards(this.shards.max));
    this.bits.count = 0;
    // Straight to where it belongs, without gliding in.
    this.follow(99);
  }

  /** Everything built and compiled before the first go, so the first crash doesn't stutter. */
  warm(): void { this.gl.compile(this.scene, this.camera); }

  size(): void {
    this.gl.setSize(innerWidth, innerHeight);
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }

  take(e: Event): void {
    if (e.type === 'break') this.shards.burst(e, this.phone ? 0.65 : 1);
    else if (e.type === 'wood') {
      for (let k = 0; k < (e.w > 1 ? 7 : 3) && this.planks.length < 220; k++) {
        const r = () => Math.random() - 0.5;
        this.planks.push({ p: new THREE.Vector3(e.x + r() * e.w, Math.max(0.1, e.y), e.z + r() * e.d), v: new THREE.Vector3(e.vx + r() * 3, 1.5 + Math.random() * 2, e.vz + r() * 3), q: new THREE.Quaternion().setFromAxisAngle(UP, r() * 3), s: new THREE.Vector3(0.5 + Math.random() * 0.8, 0.05, 0.13), axis: new THREE.Vector3(r(), r(), r()).normalize(), spin: 6 * r() });
      }
      this.shake = Math.max(this.shake, 0.05);
    } else if (e.type === 'clump') for (let k = 0; k < (this.phone ? 5 : 8); k++) this.shards.add(e.x, 0.2, e.z, 0, e.power ? 0.5 : 1.5, 0, 0.12, 6, 2);
    else if (e.type === 'bump') this.shake = Math.max(this.shake, 0.05);
    else if (e.type === 'fall') this.shake = 0.08;
  }

  /** Where a spot on the screen lies on the floor. */
  ground(x: number, y: number): { x: number; z: number } {
    this.v.set((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2, 0.5).unproject(this.camera).sub(this.camera.position);
    const k = -(this.camera.position.y - 0.6) / this.v.y;
    return { x: this.camera.position.x + this.v.x * k, z: this.camera.position.z + this.v.z * k };
  }

  draw(dt: number): void {
    const { sim } = this, b = sim.bull;
    this.shards.scatter(b.x, b.z, b.vx, b.vz, b.mode === 'run' || b.mode === 'skid' ? 0.75 : 0.5);
    this.shards.step(dt);
    this.drawPieces();
    this.drawShards();
    this.drawPlanks(dt);
    sim.shelves.forEach((s, i) => {
      const g = this.shelves[i]!, side = Math.sign(s.lean || 1), off = s.free ? (side * SHELF_D) / 2 : 0;
      g.visible = !s.down;
      g.position.set(s.x + off, 0, s.z);
      g.children[0]!.position.x = -off;
      g.rotation.z = -s.lean;
    });
    sim.tables.forEach((t, i) => (this.tables[i]!.visible = !t.down));
    this.stand.visible = sim.tower.state !== 'down';
    this.glow.visible = sim.ready && sim.tower.state === 'stand';
    this.glow.scale.setScalar(this.calm ? 1 : 1 + Math.sin(sim.time * 5) * 0.05);
    this.drawBull(dt);
    this.follow(dt);
    this.gl.render(this.scene, this.camera);
  }

  private drawPieces(): void {
    const n: Partial<Record<Kind, number>> = {};
    const { sim } = this;
    for (let i = 0; i < sim.pieces.length; i++) {
      const p = sim.pieces[i]!;
      if (p.state === 'gone' || p.tint < 0) continue;
      const mesh = this.kinds.get(p.kind)!, k = (n[p.kind] = (n[p.kind] ?? -1) + 1);
      if (k >= mesh.instanceMatrix.count) continue;
      // Each piece is turned a little differently on its shelf.
      this.q.setFromAxisAngle(UP, p.kind === 'plate' ? 0 : Math.sin(p.slip * 90) * 1.2);
      if (p.turn) this.q.premultiply(this.q2.setFromAxisAngle(this.v.set(Math.cos(p.axis), 0, Math.sin(p.axis)), p.turn));
      else if (typeof p.on === 'number') this.q.premultiply(this.q2.setFromAxisAngle(this.v.set(0, 0, 1), -sim.shelves[p.on]!.lean));
      else if (p.on === 'tower' && sim.tower.lean) this.q.premultiply(this.q2.setFromAxisAngle(this.v.set(sim.tower.dz, 0, -sim.tower.dx), sim.tower.lean));
      mesh.setMatrixAt(k, this.m.compose(this.v.set(p.x, p.y, p.z), this.q, this.one));
      mesh.setColorAt(k, TINTS[p.tint]!);
    }
    for (const [kind, mesh] of this.kinds) {
      mesh.count = Math.min((n[kind] ?? -1) + 1, mesh.instanceMatrix.count);
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  private drawShards(): void {
    const s = this.shards;
    if (!s.changed.length) return;
    const scale = this.one.clone();
    for (const i of s.changed) {
      const a = i * 3, t = s.look[a + 1]!;
      this.q.setFromAxisAngle(this.v.set(Math.cos(t), 0, Math.sin(t)), s.look[a]!).multiply(this.q2.setFromAxisAngle(UP, t * 3));
      this.bits.setMatrixAt(i, this.m.compose(this.v.set(s.pos[a]!, s.pos[a + 1]!, s.pos[a + 2]!), this.q, scale.setScalar(s.look[a + 2]!)));
      this.bits.setColorAt(i, s.tint[i] === 6 ? WHITE : TINTS[s.tint[i]!]!);
    }
    s.changed.length = 0;
    this.bits.count = s.used;
    this.bits.instanceMatrix.needsUpdate = true;
    this.bits.instanceColor!.needsUpdate = true;
  }

  private drawPlanks(dt: number): void {
    let moved = false;
    this.planks.forEach((k, i) => {
      if (!k.spin && !k.v.y) return;
      moved = true;
      k.v.y -= 9.8 * dt;
      k.p.addScaledVector(k.v, dt);
      k.p.x = Math.max(-HALF_W + 0.3, Math.min(HALF_W - 0.3, k.p.x));
      k.p.z = Math.max(-HALF_D + 0.3, Math.min(HALF_D - 0.3, k.p.z));
      k.q.premultiply(this.q2.setFromAxisAngle(k.axis, k.spin * dt));
      if (k.p.y < 0.05 && k.v.y < 0) {
        // Down it goes flat, with a slight tilt so that a heap looks like one.
        k.p.y = 0.05 + (i % 5) * 0.035;
        this.v.set(1, 0, 0).applyQuaternion(k.q);
        k.q.setFromAxisAngle(UP, Math.atan2(-this.v.z, this.v.x)).multiply(this.q2.setFromAxisAngle(this.v.set(0, 0, 1), ((i % 7) - 3) * 0.03));
        k.v.set(0, 0, 0);
        k.spin = 0;
      }
      this.wood.setMatrixAt(i, this.m.compose(k.p, k.q, k.s));
    });
    this.wood.count = this.planks.length;
    if (moved) this.wood.instanceMatrix.needsUpdate = true;
  }

  private drawBull(dt: number): void {
    const b = this.sim.bull, v = Math.hypot(b.vx, b.vz), run = b.mode === 'run' || b.mode === 'skid';
    this.stride += v * dt * (run ? 2.6 : 5.5);
    this.bull.position.set(b.x, run ? Math.abs(Math.sin(this.stride)) * 0.1 : Math.abs(Math.sin(this.stride)) * 0.04, b.z);
    this.bull.rotation.y = -b.a;
    const act = b.mode === 'act' ? Math.sin((1 - b.act / 0.3) * Math.PI) : 0;
    this.bull.rotation.z = b.move === 'kick' ? -act * 0.45 : b.mode === 'wind' ? -b.wind * 0.12 : 0;
    this.head.rotation.z = b.move === 'toss' ? -0.5 + act * 1.3 : run ? -0.55 : b.mode === 'wind' ? -0.5 * b.wind : b.mode === 'daze' ? Math.sin(b.act * 40) * 0.2 : 0;
    this.legs.forEach((l, i) => {
      const back = i % 2 === 0;
      l.rotation.z = Math.sin(this.stride + (i === 1 || i === 2 ? Math.PI : 0)) * Math.min(run ? 0.8 : 0.45, v * 0.25);
      if (b.move === 'kick' && back) l.rotation.z = -act * 1.5;
      // Pawing the ground while he winds up.
      if (b.mode === 'wind' && i === 1) l.rotation.z = Math.sin(this.sim.time * 22) * 0.5;
    });
    this.arrow.visible = b.mode === 'wind';
    const long = 1 + b.wind * 5;
    this.arrow.position.set(b.x + Math.cos(b.a) * 0.8, 0.08, b.z + Math.sin(b.a) * 0.8);
    this.arrow.rotation.y = -b.a;
    this.arrow.scale.set(long, 1, 1 + b.wind * 0.5);
  }

  /** From the screen's right and down to the floor's x and z, for sticks and keys. */
  turned(x: number, y: number): { x: number; z: number } {
    const a = VIEWS[this.angle]!.yaw;
    return { x: x * Math.cos(a) + y * Math.sin(a), z: y * Math.cos(a) - x * Math.sin(a) };
  }

  look(n: number): void { this.angle = n % VIEWS.length; this.follow(99); }

  follow(dt: number): void {
    const { camera } = this, b = this.sim.bull, tall = innerWidth < innerHeight, o = VIEWS[this.angle]!;
    // The camera holds the whole room where it fits, and follows closely where it doesn't.
    const half = Math.tan((camera.fov * Math.PI) / 360), back = tall ? o.tall / (2 * half * camera.aspect) : Math.max(o.wide / (2 * half * camera.aspect), o.back);
    const room = Math.max(0, HALF_W + 0.4 - back * half * camera.aspect), deep = tall ? 0.55 : o.deep;
    const fx = Math.max(-room, Math.min(room, b.x)) + (tall ? 0 : b.x * 0.06), fz = b.z * deep - 0.35;
    const k = 1 - Math.exp(-5 * dt);
    this.focus.x += (fx - this.focus.x) * k;
    this.focus.z += (fz - this.focus.z) * k;
    this.shake *= Math.exp(-9 * dt);
    const s = this.calm ? 0 : this.shake, flat = Math.cos(o.pitch) * back;
    camera.position.set(this.focus.x + Math.sin(o.yaw) * flat + Math.sin(this.sim.time * 71) * s, 1 + Math.sin(o.pitch) * back + Math.sin(this.sim.time * 93) * s, this.focus.z + Math.cos(o.yaw) * flat);
    camera.rotation.set(-o.pitch, o.yaw, 0, 'YXZ');
    camera.updateMatrixWorld();
  }
}
