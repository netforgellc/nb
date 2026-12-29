// Draws the shop. It reads the rules and never changes them.
import * as THREE from 'three';
import { Bull } from './bull';
import { Man } from './man';
import { chinaLook, chinaShape, reflections } from './models';
import type { Owner } from './owner';
import { HALF_D, HALF_W, KINDS, LADDER, SHELF_D, TABLE_H, TOWER, WINDOW, type Kind } from './room';
import { Shards } from './shards';
import { buildShop } from './shop';
import type { Event, Sim } from './sim';

const TINTS = [0x2f6fd6, 0x2f6fd6, 0xff86a4, 0x58c9a2, 0xffc736, 0xe64a3e, 0x8f5fd0, 0x1f3f8f, 0xff9a4d].map((c) => new THREE.Color(c));
/** Animals and people look into the room, more or less. */
const FACING: ReadonlySet<Kind> = new Set<Kind>(['bust', 'poodle', 'swan', 'piggy']);
const UP = new THREE.Vector3(0, 1, 0);
/** Metres of room across the screen when it lies or stands, least distance, and how much the camera moves with him in depth. */
const PLAY = { pitch: 0.6, wide: 13.6, tall: 8, back: 20.5, deep: 0.35 };
/** Shadows on the floor where juggled things come down, shown at the same time. */
const MARKS = 16;

export class View {
  readonly gl: THREE.WebGLRenderer;
  readonly shards: Shards;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(28, 1, 1, 80);
  private small = new THREE.PerspectiveCamera(24, 1, 0.5, 12);
  private kinds = new Map<Kind, THREE.InstancedMesh>();
  private bits: THREE.InstancedMesh;
  private wood: THREE.InstancedMesh;
  private planks: { p: THREE.Vector3; v: THREE.Vector3; q: THREE.Quaternion; s: THREE.Vector3; axis: THREE.Vector3; spin: number }[] = [];
  private shelves: THREE.Group[] = [];
  private tables: THREE.Group[] = [];
  private stand: THREE.Mesh;
  private glow: THREE.Mesh;
  private arrow: THREE.Mesh;
  private marks: THREE.Mesh[] = [];
  private ladder: THREE.Group;
  private ghost!: THREE.MeshBasicMaterial;
  private hero = new Bull();
  private owner = new Man();
  private shake = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private q2 = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private one = new THREE.Vector3(1, 1, 1);
  /** What the camera is looking at: play, the falling tower, or the owner at the end. `bull` is for close-up pictures. */
  shot: 'play' | 'tower' | 'window' | 'bull' = 'play';
  private cam = { x: 0, y: 1, z: 0, pitch: PLAY.pitch, back: PLAY.back };
  /** Shards he stepped on since the last look. */
  crunched = 0;
  calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(host: HTMLElement, private sim: Sim, readonly phone: boolean) {
    this.gl = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.gl.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFShadowMap;
    host.append(this.gl.domElement);
    this.scene.background = new THREE.Color(0x2a1f2b);
    this.scene.environment = reflections(this.gl);
    this.scene.environmentIntensity = 0.6;
    this.scene.add(new THREE.HemisphereLight(0xfff4e6, 0x8a6a5a, 1.45));
    const sun = new THREE.DirectionalLight(0xfff0d8, 2.4);
    sun.position.set(-6, 13, 8);
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(phone ? 1024 : 2048);
    Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 9, bottom: -9, near: 2, far: 32 });
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.03;
    this.scene.add(sun);

    // ---------- the shop ----------
    const shop = buildShop(this.scene);
    sim.shelves.forEach((s, i) => { const g = new THREE.Group(); g.add(shop.shelf(sim.half(i) * 2, s.free)); this.shelves.push(g); this.scene.add(g); });
    for (const t of sim.tables) {
      // Turned round its middle, so that it flips like a table.
      const g = new THREE.Group(), inner = shop.table(t.r);
      inner.position.y = -TABLE_H / 2;
      g.add(inner);
      this.tables.push(g);
      this.scene.add(g);
    }
    this.ladder = shop.ladder();
    this.ladder.rotation.x = -0.1;
    this.scene.add(this.ladder);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(LADDER.x - LADDER.to + 0.8, 0.05, 0.05), new THREE.MeshStandardMaterial({ color: 0xe0a030, roughness: 0.25, metalness: 0.55, envMapIntensity: 1.6 }));
    rail.position.set((LADDER.x + LADDER.to) / 2, 3.64, -HALF_D + 0.4);
    this.scene.add(rail);
    this.window();

    // ---------- china, whole and broken ----------
    for (const k of KINDS) {
      const mesh = new THREE.InstancedMesh(chinaShape(k), chinaLook(), k === 'stool' ? 60 : sim.pieces.filter((p) => p.kind === k).length + 150);
      mesh.castShadow = true;
      mesh.receiveShadow = !phone;
      mesh.frustumCulled = false;
      this.kinds.set(k, mesh);
      this.scene.add(mesh);
    }
    this.shards = new Shards(phone ? 2400 : 4000);
    const dull = chinaLook(), board = chinaLook();
    dull.roughness = 0.42;
    this.bits = new THREE.InstancedMesh(chinaShape('shard'), dull, this.shards.max);
    this.bits.setColorAt(0, TINTS[0]!);
    this.wood = new THREE.InstancedMesh(chinaShape('plank'), board, 220);
    for (const x of [this.bits, this.wood]) { x.count = 0; x.frustumCulled = false; x.receiveShadow = true; this.scene.add(x); }
    this.wood.castShadow = true;

    this.stand = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [0.9, 0], [0.9, 0.08], [0.82, 0.12], [0.76, 0.2], [0.8, 0.28], [0.86, 0.3], [0.86, 0.36], [0, 0.36]].map(([x, y]) => new THREE.Vector2(x, y)), 40), new THREE.MeshStandardMaterial({ color: 0x6d2a4a, roughness: 0.35, envMapIntensity: 0.7 }));
    this.stand.position.set(TOWER.x, 0, TOWER.z);
    this.stand.castShadow = this.stand.receiveShadow = true;
    this.scene.add(this.stand);
    const flat = (color: number, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity });
    this.glow = new THREE.Mesh(new THREE.TorusGeometry(TOWER.r + 0.22, 0.07, 8, 40).rotateX(Math.PI / 2), flat(0xffd34d));
    this.glow.position.set(TOWER.x, 0.06, TOWER.z);
    this.arrow = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape([[0, -0.16], [0.72, -0.16], [0.72, -0.38], [1, 0], [0.72, 0.38], [0.72, 0.16], [0, 0.16]].map(([x, y]) => new THREE.Vector2(x, y)))).rotateX(-Math.PI / 2), flat(0xffd34d, 0.85));
    this.arrow.material = Object.assign(this.arrow.material as THREE.Material, { depthTest: false });
    this.arrow.renderOrder = 5;
    this.scene.add(this.glow, this.arrow);
    // Soft at the edge.
    const soft = document.createElement('canvas');
    soft.width = soft.height = 64;
    const c = soft.getContext('2d')!, fade = c.createRadialGradient(32, 32, 6, 32, 32, 32);
    fade.addColorStop(0, '#000'); fade.addColorStop(0.55, '#000c'); fade.addColorStop(1, '#0000');
    c.fillStyle = fade;
    c.fillRect(0, 0, 64, 64);
    const blob = new THREE.CanvasTexture(soft), round = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    for (let k = 0; k < MARKS; k++) {
      const g = new THREE.Mesh(round, new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false }));
      g.visible = false;
      this.marks.push(g);
      this.scene.add(g);
    }
    this.outline(this.hero.all);
    this.reset(sim);
    addEventListener('resize', () => this.size());
    this.size();
  }

  /** The sky behind the glass, and the owner in front of it. */
  private window(): void {
    const W = WINDOW;
    // The sky is only drawn where it is seen through the window, or it would stick out above the wall.
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(W.w + 6, W.h + 7), new THREE.ShaderMaterial({
      uniforms: { hole: { value: new THREE.Vector4(W.x, W.y, W.w / 2, W.h / 2) }, wall: { value: -HALF_D }, tint: { value: new THREE.Color(0xa9d8f0) } },
      vertexShader: 'varying vec3 at; void main() { vec4 p = modelMatrix * vec4(position, 1.0); at = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
      fragmentShader: `uniform vec4 hole; uniform float wall; uniform vec3 tint; varying vec3 at;
        void main() {
          vec3 q = mix(cameraPosition, at, (wall - cameraPosition.z) / (at.z - cameraPosition.z));
          if (abs(q.x - hole.x) > hole.z || abs(q.y - hole.y) > hole.w) discard;
          gl_FragColor = vec4(tint, 1.0);
          #include <colorspace_fragment>
        }`,
    }));
    sky.position.set(W.x, W.y, -HALF_D - 2.2);
    this.owner.all.position.set(W.x, W.y - 0.1, -HALF_D - 0.75);
    this.scene.add(sky, this.owner.all);
  }

  drawMan(o: Owner, dt: number): void {
    this.owner.draw(o, Math.max(-1, Math.min(1, (this.sim.bull.x - WINDOW.x) * 0.1)), WINDOW.y - 0.1, dt, this.calm);
  }

  /** On an upright phone the window is often off the screen, so the owner also gets a small picture of his own. */
  inset(box: { x: number; y: number; size: number } | null): void {
    if (!box) return;
    const { gl, small } = this, y = innerHeight - box.y - box.size;
    small.position.set(WINDOW.x, WINDOW.y + 0.1, -HALF_D + 3.4);
    small.lookAt(WINDOW.x, WINDOW.y - 0.02, -HALF_D - 0.7);
    gl.setScissorTest(true);
    gl.setScissor(box.x, y, box.size, box.size);
    gl.setViewport(box.x, y, box.size, box.size);
    // The shadows of this frame are drawn already.
    gl.shadowMap.autoUpdate = false;
    gl.render(this.scene, small);
    gl.shadowMap.autoUpdate = true;
    gl.setScissorTest(false);
    gl.setViewport(0, 0, innerWidth, innerHeight);
  }

  /** Is the window well inside the picture? */
  seesWindow(): boolean {
    this.v.set(WINDOW.x, WINDOW.y, -HALF_D).project(this.camera);
    return Math.abs(this.v.x) < 0.88 && Math.abs(this.v.y) < 0.95;
  }

  private outline(bull: THREE.Group): void {
    // His outline shows through whatever hides him. Drawn after the room and before the bull himself.
    const ghost = (this.ghost = new THREE.MeshBasicMaterial({ color: 0xffc27a, depthFunc: THREE.GreaterDepth, depthWrite: false }));
    const parts: THREE.Mesh[] = [];
    bull.traverse((o) => { if (o instanceof THREE.Mesh && o !== this.hero.cup) parts.push(o); });
    for (const p of parts) {
      p.renderOrder = 2;
      const g = new THREE.Mesh(p.geometry, ghost);
      g.renderOrder = 1;
      p.add(g);
    }
    this.scene.add(bull);
  }

  reset(sim: Sim): void {
    this.sim = sim;
    this.shake = 0;
    this.shot = 'play';
    this.hero.reset();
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
        this.planks.push({ p: new THREE.Vector3(e.x + r() * e.w, Math.max(0.1, e.y), e.z + r() * e.d), v: new THREE.Vector3(e.vx + r() * 3, 1.5 + Math.random() * 2, e.vz + r() * 3), q: new THREE.Quaternion().setFromAxisAngle(UP, r() * 3), s: new THREE.Vector3(0.5 + Math.random() * 0.8, 0.06, 0.16), axis: new THREE.Vector3(r(), r(), r()).normalize(), spin: 6 * r() });
      }
      this.shake = Math.max(this.shake, 0.05);
    } else if (e.type === 'clump') for (let k = 0; k < (this.phone ? 5 : 8); k++) this.shards.add(e.x, 0.2, e.z, 0, e.power ? 0.5 : 1.5, 0, 0.12, k % 6, 2);
    else if (e.type === 'bump' || e.type === 'flip') this.shake = Math.max(this.shake, 0.04);
    else if (e.type === 'fall') this.shake = 0.08;
    else if (e.type === 'sneeze') { this.hero.blow(); this.shake = 0.06; }
  }

  /** Where a spot on the screen lies on the floor. */
  ground(x: number, y: number): { x: number; z: number } {
    this.v.set((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2, 0.5).unproject(this.camera).sub(this.camera.position);
    const k = -(this.camera.position.y - 0.6) / this.v.y;
    return { x: this.camera.position.x + this.v.x * k, z: this.camera.position.z + this.v.z * k };
  }

  /** dt runs slow with the room, real does not. */
  draw(dt: number, owner: Owner, real = dt): void {
    const { sim } = this, b = sim.bull;
    this.crunched = this.shards.scatter(b.x, b.z, b.vx, b.vz, b.mode === 'run' || b.mode === 'skid' ? 0.75 : 0.5);
    this.shards.step(dt);
    this.drawPieces();
    this.drawShards();
    this.drawPlanks(dt);
    sim.shelves.forEach((s, i) => {
      const g = this.shelves[i]!, off = s.free ? (Math.sign(s.lean || 1) * SHELF_D) / 2 : 0;
      g.visible = !s.down;
      g.position.set(s.x + off, 0, s.z);
      g.children[0]!.position.x = -off;
      g.rotation.z = -s.lean;
    });
    sim.tables.forEach((t, i) => {
      const g = this.tables[i]!;
      g.visible = !t.down;
      g.position.set(t.x, t.y + TABLE_H / 2, t.z);
      g.quaternion.setFromAxisAngle(this.v.set(Math.cos(t.axis), 0, Math.sin(t.axis)), t.turn);
    });
    this.stand.visible = sim.tower.state !== 'down';
    this.glow.visible = sim.ready && sim.tower.state === 'stand';
    this.glow.scale.setScalar(this.calm ? 1 : 1 + Math.sin(sim.time * 5) * 0.05);
    this.ladder.position.set(sim.ladder.x, 0, LADDER.z);
    this.drawMarks();
    this.drawMan(owner, real);
    // Only a help while playing. Up close, at the end, it looks odd.
    this.ghost.visible = this.shot === 'play';
    this.drawArrow();
    this.hero.draw(sim, dt, this.calm);
    this.follow(real);
    this.gl.render(this.scene, this.camera);
  }

  /** A shadow where something juggled comes down. It gathers and darkens as the thing gets near. */
  private drawMarks(): void {
    const up = [...this.sim.pieces.filter((p) => p.back).map((o) => ({ o, r: 0.34 })), ...this.sim.tables.filter((t) => t.back && !t.down).map((o) => ({ o, r: o.r * 1.1 }))];
    this.marks.forEach((m, i) => {
      const at = up[i];
      m.visible = !!at;
      if (!at) return;
      const { o, r } = at, high = Math.min(1, Math.max(0, o.y) / 3);
      // Just above the rubble, or the shards would hide it.
      m.position.set(o.land.x, 0.2, o.land.z);
      m.scale.setScalar(r * (1 + high * 0.5));
      (m.material as THREE.MeshBasicMaterial).opacity = 0.85 - high * 0.55;
    });
  }

  private drawPieces(): void {
    const n: Partial<Record<Kind, number>> = {}, { sim } = this, size = this.one.clone();
    for (const p of sim.pieces) {
      if (p.state === 'gone' || p.tint < 0) continue;
      const mesh = this.kinds.get(p.kind)!, k = (n[p.kind] = (n[p.kind] ?? -1) + 1);
      if (k >= mesh.instanceMatrix.count) continue;
      // Each piece is turned a little differently on its shelf.
      this.q.setFromAxisAngle(UP, p.kind === 'plate' ? 0 : FACING.has(p.kind) ? -0.9 + Math.sin(p.slip * 90) * 0.5 : Math.sin(p.slip * 90) * 1.2);
      if (p.turn) this.q.premultiply(this.q2.setFromAxisAngle(this.v.set(Math.cos(p.axis), 0, Math.sin(p.axis)), p.turn));
      else if (typeof p.on === 'number') this.q.premultiply(this.q2.setFromAxisAngle(this.v.set(0, 0, 1), -sim.shelves[p.on]!.lean));
      else if (p.on === 'tower' && sim.tower.lean) this.q.premultiply(this.q2.setFromAxisAngle(this.v.set(sim.tower.dz, 0, -sim.tower.dx), sim.bend(p.home.y)));
      mesh.setMatrixAt(k, this.m.compose(this.v.set(p.x, p.y, p.z), this.q, size.setScalar(p.size)));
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
      this.bits.setColorAt(i, TINTS[s.tint[i]!]!);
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

  private drawArrow(): void {
    const b = this.sim.bull;
    this.arrow.visible = b.mode === 'wind';
    const long = 1 + b.wind * 5;
    this.arrow.position.set(b.x + Math.cos(b.a) * 0.8, 0.08, b.z + Math.sin(b.a) * 0.8);
    this.arrow.rotation.y = -b.a;
    this.arrow.scale.set(long, 1, 1 + b.wind * 0.5);
  }

  follow(dt: number): void {
    const { camera, cam } = this, b = this.sim.bull, t = this.sim.tower, tall = innerWidth < innerHeight;
    const half = Math.tan((camera.fov * Math.PI) / 360), wide = (w: number) => w / (2 * half * camera.aspect);
    // The camera holds as much of the room as fits, and follows him for the rest.
    const back = tall ? wide(PLAY.tall) : Math.max(wide(PLAY.wide), PLAY.back), room = Math.max(0, HALF_W + 0.4 - back * half * camera.aspect);
    let to = { x: Math.max(-room, Math.min(room, b.x)), y: 1, z: b.z * (tall ? 0.55 : PLAY.deep) - 0.35, pitch: PLAY.pitch, back }, k = 5;
    if (this.shot === 'tower') { to = { x: TOWER.x + t.dx * 0.9, y: 1.5, z: TOWER.z + t.dz * 0.5, pitch: 0.25, back: Math.max(wide(tall ? 6 : 9), 12) }; k = 2.6; }
    else if (this.shot === 'window') { to = { x: WINDOW.x, y: WINDOW.y, z: -HALF_D, pitch: 0.12, back: Math.max(wide(3.6), 7) }; k = 4; }
    else if (this.shot === 'bull') { to = { x: b.x, y: 1, z: b.z, pitch: 0.35, back: Math.max(wide(3.4), 6) }; }
    const m = 1 - Math.exp(-k * dt);
    for (const n of ['x', 'y', 'z', 'pitch', 'back'] as const) cam[n] += (to[n] - cam[n]) * m;
    this.shake *= Math.exp(-9 * Math.min(dt, 0.1));
    const s = this.calm ? 0 : this.shake;
    camera.position.set(cam.x + Math.sin(this.sim.time * 71) * s, cam.y + Math.sin(cam.pitch) * cam.back + Math.sin(this.sim.time * 93) * s, cam.z + Math.cos(cam.pitch) * cam.back);
    camera.rotation.set(-cam.pitch, 0, 0);
    camera.updateMatrixWorld();
  }
}
