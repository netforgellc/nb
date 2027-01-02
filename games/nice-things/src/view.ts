// Draws the shop. It reads the rules and never changes them.
import * as THREE from 'three';
import { Aisles } from './aisles';
import { Bull } from './bull';
import { Man } from './man';
import { Cloths } from './cloth';
import { Court, yardFurniture } from './court';
import { DEEP, Heaps } from './heaps';
import { chinaLook, chinaShape, model, reflections } from './models';
import { Market } from './grocery';
import { buildMarket, FOOT, office, OFFICE, PANELS } from './fifties';
import type { Owner } from './owner';
import { Rolls } from './roll';
import { BAND, GOODS, KINDS, SHELF_D, TABLE_H, TOUGH, type Kind, type Room } from './room';
import { Shards, stretches } from './shards';
import { buildShop } from './shop';
import type { Event, Sim } from './sim';
import { Square, type Town } from './square';
import { aim, Street } from './street';
import { Corner } from './bandstand';
import { TINTS } from './tints';
import { BROOM, Yard } from './yard';

/** Animals and people look into the room, more or less. */
const FACING: ReadonlySet<Kind> = new Set<Kind>(['bust', 'poodle', 'swan', 'piggy', 'samovar', 'flamingo', 'clock', 'lion', 'likeness']);
const UP = new THREE.Vector3(0, 1, 0);
/** Metres of room across the screen when it lies or stands, least distance, and how much the camera moves with him in depth. */
const PLAY = { pitch: 0.6, wide: 13.6, tall: 8, back: 20.5, deep: 0.35 };
/** The whole town, as the game opens. The pictures in assets/opening are taken from here too: see SPEC.md. */
const TOWN = { wide: { x: 0, y: 6, z: -9, pitch: 0.11, back: 50 }, tall: { x: 0, y: 7, z: -9, pitch: 0.14, back: 84 } };
const STROLL = { pitch: 0.45, wide: 11.5, tall: 5.2, back: 24 };
/** Shadows on the floor where juggled things come down, shown at the same time. */
const MARKS = 16;
/** Boards lying about, and from how many on the oldest are cleared away off the screen. */
const PLANKS = 600;
const ENOUGH = 420;
/** What the bandstand is painted in. */
const PAINTS = [0x1f9a9a, 0xfff4d8, 0xfff4d8, 0xe8743b].map((c) => new THREE.Color(c));

export class View {
  readonly gl: THREE.WebGLRenderer;
  shards!: Shards;
  private scene!: THREE.Scene;
  private room!: Room;
  readonly glints: THREE.Texture;
  private camera = new THREE.PerspectiveCamera(28, 1, 1, 130);
  private small = new THREE.PerspectiveCamera(24, 1, 0.5, 12);
  private kinds = new Map<Kind, THREE.InstancedMesh>();
  private bits!: THREE.InstancedMesh;
  private wood!: THREE.InstancedMesh;
  private planks: { p: THREE.Vector3; v: THREE.Vector3; q: THREE.Quaternion; s: THREE.Vector3; axis: THREE.Vector3; spin: number; /** Cleared away, so its place is free. */ gone?: boolean }[] = [];
  private shelves: THREE.Group[] = [];
  private tables: THREE.Group[] = [];
  private stand!: THREE.Mesh;
  private glow!: THREE.Mesh;
  private arrow!: THREE.Mesh;
  private marks: THREE.Mesh[] = [];
  private ladder: THREE.Group | null = null;
  private fan: THREE.Group | null = null;
  /** How far the fan has turned, and how fast it goes. */
  private turn = 0;
  private whirl = 0.7;
  /** How much of the way down to him is still to go, from 1 to 0, and how much of it goes by in a second. */
  private opening = 0;
  private down = 0;
  private cloths!: Cloths;
  private lift: THREE.Group | null = null;
  private lever: THREE.Group | null = null;
  /** The strip that moves over the rollers. */
  private band: THREE.Mesh | null = null;
  /** The disc of the gong, and how hard it swings. */
  private gong: THREE.Group | null = null;
  private swing = 0;
  private spot: THREE.Group | null = null;
  private court: Court | null = null;
  private square: Square | null = null;
  private paints: THREE.Color[] | null = null;
  private aisles: Aisles | null = null;
  private rolls = new Rolls();
  /** What the street shows of his progress. Set it before going there. */
  town: Town | null = null;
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
    this.glints = reflections(this.gl);
    this.outline(this.hero.all);
    this.build(sim);
    addEventListener('resize', () => this.size());
    this.size();
    this.reset(sim);
  }

  private litter(): Shards { return new Shards(this.phone ? 5000 : 9000, this.room.w, this.room.d, (x, z) => this.sim.ground(x, z), this.room.yard ? new Heaps(this.room) : null); }
  /** Clears the last room out of the graphics card's memory. */
  private clear(): void {
    this.scene.remove(this.hero.all, this.owner.all);
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      if (o instanceof THREE.InstancedMesh) o.dispose();
      (o.geometry as THREE.BufferGeometry).dispose();
      const { map } = o.material as THREE.MeshStandardMaterial;
      map?.dispose();
    });
  }

  /** Sets up the room of this go. */
  private build(sim: Sim): void {
    const { phone } = this, room = (this.room = sim.room);
    if (this.scene) this.clear();
    this.scene = new THREE.Scene();
    this.kinds.clear();
    this.shelves = [];
    this.tables = [];
    this.marks = [];
    this.ladder = this.fan = this.lift = this.lever = this.gong = this.spot = null;
    this.court = this.square = this.aisles = null;
    this.band = null;
    this.scene.background = new THREE.Color(0x2a1f2b);
    this.scene.environment = this.glints;
    this.scene.environmentIntensity = 0.6;
    const above = new THREE.HemisphereLight(0xfff4e6, 0x8a6a5a, 1.45);
    this.scene.add(above);
    const sun = new THREE.DirectionalLight(0xfff0d8, 2.4);
    sun.position.set(-6, 13, 8);
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(phone ? (room.w > 9 ? 1536 : 1024) : room.w > 9 ? 3072 : 2048);
    Object.assign(sun.shadow.camera, { left: -Math.min(16, room.w) - 3, right: Math.min(16, room.w) + 3, top: room.d + 3.5, bottom: -room.d - 3.5, near: 1, far: 34 });
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.03;
    this.scene.add(sun);

    // ---------- the shop ----------
    if (room.yard) this.court = new Court(this.scene, room, sun, above);
    if (sim instanceof Street) this.square = new Square(this.scene, sim, this.town!, sun, above);
    const shop = room.yard || room.street ? yardFurniture() : room.carts ? buildMarket(this.scene, room) : buildShop(this.scene, room);
    sim.shelves.forEach((s, i) => { const g = new THREE.Group(); g.add(shop.shelf(sim.half(i) * 2, s.free)); this.shelves.push(g); this.scene.add(g); });
    sim.tables.forEach((t) => {
      // Turned round its middle, so that it flips like a table.
      const g = new THREE.Group(), inner = shop.table(t.r);
      inner.position.y = -TABLE_H / 2;
      g.add(inner);
      this.tables.push(g);
      this.scene.add(g);
    });
    this.cloths = new Cloths(sim);
    this.scene.add(this.cloths.all);
    const brass = () => new THREE.MeshStandardMaterial({ color: 0xe0a030, roughness: 0.25, metalness: 0.55, envMapIntensity: 1.6 });
    if (room.ladder) {
      const l = room.ladder;
      this.ladder = model('ladder', this.scene);
      this.ladder.rotation.x = -0.1;
      const rail = new THREE.Mesh(new THREE.BoxGeometry(l.x - l.to + 0.8, 0.05, 0.05), brass());
      rail.position.set((l.x + l.to) / 2, 3.64, -room.d + 0.4);
      this.scene.add(rail);
    }
    if (room.fan) {
      const f = room.fan, rod = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 6, 8), brass());
      this.fan = model('fan', this.scene, f.x, f.y, f.z);
      rod.position.set(f.x, f.y + 3.1, f.z);
      this.scene.add(rod);
    }
    if (sim.lift) this.lift = model('forklift', this.scene);
    if (room.belt) {
      const { x, z, len, h, lever } = room.belt, stripes = document.createElement('canvas');
      stripes.width = stripes.height = 64;
      const c = stripes.getContext('2d')!;
      c.fillStyle = '#23272e';
      c.fillRect(0, 0, 64, 64);
      c.fillStyle = '#3b424c';
      c.fillRect(0, 0, 10, 64);
      const map = new THREE.CanvasTexture(stripes);
      map.wrapS = THREE.RepeatWrapping;
      map.repeat.x = len * 2;
      this.band = new THREE.Mesh(new THREE.BoxGeometry(len, 0.03, 0.7), new THREE.MeshStandardMaterial({ map, roughness: 0.9, envMapIntensity: 0.3 }));
      this.band.position.set(x - len / 2, h - 0.015, z);
      this.band.receiveShadow = true;
      this.scene.add(this.band);
      model('lever_box', this.scene, lever.x, 0, lever.z);
      this.lever = model('lever', this.scene, lever.x, 0.7, lever.z);
    }
    if (room.gong && room.stage) {
      const { x, z, y } = room.gong;
      model('gong_stand', this.scene, x, room.stage.h, z);
      this.gong = model('gong_disc', this.scene, x, y + 0.83, z);
      // The light on the lot: a soft cone, and a bright ring where it lands.
      const cone = new THREE.CylinderGeometry(0.16, 0.72, 5, 32, 1, true).translate(0, 2.5, 0), fade = cone.getAttribute('position'), tint = new Float32Array(fade.count * 3);
      for (let i = 0; i < fade.count; i++) tint.fill(fade.getY(i) > 2.5 ? 0.03 : 0.42, i * 3, i * 3 + 3);
      cone.setAttribute('color', new THREE.BufferAttribute(tint, 3));
      const glow = { color: 0xffdf8a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
      this.spot = new THREE.Group();
      this.spot.add(new THREE.Mesh(cone, new THREE.MeshBasicMaterial({ ...glow, vertexColors: true, opacity: 0.3, side: THREE.DoubleSide })), new THREE.Mesh(new THREE.RingGeometry(0.52, 0.68, 36).rotateX(-Math.PI / 2).translate(0, 0.04, 0), new THREE.MeshBasicMaterial({ ...glow, opacity: 0.9 })));
      this.spot.children.forEach((o) => (o.renderOrder = 4));
      this.scene.add(this.spot);
    }
    this.owner.dress(room.carts ? 'manager' : 'owner');
    if (room.yard) { this.owner.all.position.set(room.window.x, room.window.y - 0.1, -room.d - 0.75); this.scene.add(this.owner.all); } else if (!room.street) this.window();

    // ---------- china, whole and broken ----------
    if (sim instanceof Market) this.aisles = new Aisles(this.scene, sim);
    for (const k of KINDS) {
      if ((GOODS.has(k) && !this.aisles) || (BAND.has(k) && !(sim instanceof Corner))) continue;
      const mesh = new THREE.InstancedMesh(chinaShape(k), chinaLook(), k === 'dented' ? 500 : TOUGH.has(k) ? 60 : room.yard ? 280 : sim.pieces.filter((p) => p.kind === k).length + (k === 'crate' ? 30 : 150));
      mesh.castShadow = true;
      mesh.receiveShadow = !phone;
      mesh.frustumCulled = false;
      this.kinds.set(k, mesh);
      this.scene.add(mesh);
    }
    this.shards = this.litter();
    const dull = chinaLook(), board = chinaLook();
    dull.roughness = 0.42;
    this.bits = new THREE.InstancedMesh(chinaShape('shard'), dull, this.shards.max);
    this.bits.setColorAt(0, TINTS[0]!);
    // Enamel or paint instead of plain boards.
    this.paints = room.carts ? PANELS : sim instanceof Corner ? PAINTS : null;
    this.wood = new THREE.InstancedMesh(chinaShape(this.paints ? 'panel' : 'plank'), board, PLANKS);
    if (this.paints) this.wood.setColorAt(0, this.paints[0]!);
    for (const x of [this.bits, this.wood]) { x.count = 0; x.frustumCulled = false; x.receiveShadow = true; this.scene.add(x); }
    this.wood.castShadow = true;

    this.stand = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [0.9, 0], [0.9, 0.08], [0.82, 0.12], [0.76, 0.2], [0.8, 0.28], [0.86, 0.3], [0.86, 0.36], [0, 0.36]].map(([x, y]) => new THREE.Vector2(x, y)), 40), new THREE.MeshStandardMaterial({ color: room.carts ? FOOT : 0x6d2a4a, roughness: 0.35, envMapIntensity: 0.7 }));
    this.stand.scale.set(room.tower.r / 0.85, 1, room.tower.r / 0.85);
    this.stand.position.set(room.tower.x, 0, room.tower.z);
    this.stand.castShadow = this.stand.receiveShadow = true;
    this.stand.visible = room.tiers.length > 0;
    this.scene.add(this.stand);
    const flat = (color: number, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity });
    this.glow = new THREE.Mesh(new THREE.TorusGeometry(room.tower.r + 0.22, 0.07, 8, 40).rotateX(Math.PI / 2), flat(0xffd34d));
    this.glow.position.set(room.tower.x, 0.06, room.tower.z);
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
    this.scene.add(this.hero.all);
  }

  /** The sky behind the glass, and the owner in front of it. */
  private window(): void {
    const W = this.room.window, inside = !!this.room.carts, size = inside ? OFFICE : { w: W.w + 6, h: W.h + 7 };
    // The sky, or his office, is only drawn where it is seen through the window, or it would stick out above the wall.
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(size.w, size.h), new THREE.ShaderMaterial({
      uniforms: { hole: { value: new THREE.Vector4(W.x, W.y, W.w / 2, W.h / 2) }, wall: { value: -this.room.d }, tint: { value: new THREE.Color(0xa9d8f0) }, room: { value: inside ? office() : null } },
      defines: inside ? { INSIDE: '' } : {},
      vertexShader: 'varying vec3 at; varying vec2 on; void main() { on = uv; vec4 p = modelMatrix * vec4(position, 1.0); at = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
      fragmentShader: `uniform vec4 hole; uniform float wall; uniform vec3 tint; varying vec3 at;
        #ifdef INSIDE
          uniform sampler2D room; varying vec2 on;
        #endif
        void main() {
          vec3 q = mix(cameraPosition, at, (wall - cameraPosition.z) / (at.z - cameraPosition.z));
          if (abs(q.x - hole.x) > hole.z || abs(q.y - hole.y) > hole.w) discard;
          #ifdef INSIDE
            gl_FragColor = vec4(texture2D(room, on).rgb * 0.9, 1.0);
          #else
            gl_FragColor = vec4(tint, 1.0);
          #endif
          #include <colorspace_fragment>
        }`,
    }));
    sky.position.set(W.x, W.y, -this.room.d - (inside ? 1.35 : 2.2));
    this.owner.all.position.set(W.x, W.y - 0.1, -this.room.d - 0.75);
    this.scene.add(sky, this.owner.all);
  }

  drawMan(o: Owner, dt: number): void {
    this.owner.draw(o, Math.max(-1, Math.min(1, (this.sim.bull.x - this.room.window.x) * 0.1)), this.room.window.y - 0.1, dt, this.calm);
  }

  /** On an upright phone the window is often off the screen, so the owner also gets a small picture of his own. */
  inset(box: { x: number; y: number; size: number } | null): void {
    if (!box) return;
    const { gl, small } = this, y = innerHeight - box.y - box.size;
    small.position.set(this.room.window.x, this.room.window.y + 0.1, -this.room.d + 3.4);
    small.lookAt(this.room.window.x, this.room.window.y - 0.02, -this.room.d - 0.7);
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
    this.v.set(this.room.window.x, this.room.window.y, -this.room.d).project(this.camera);
    return Math.abs(this.v.x) < 0.88 && Math.abs(this.v.y) < 0.95;
  }

  private outline(bull: THREE.Group): void {
    // His outline shows through whatever hides him. Drawn after the room and before the bull himself.
    const ghost = (this.ghost = new THREE.MeshBasicMaterial({ color: 0xffc27a, depthFunc: THREE.GreaterDepth, depthWrite: false }));
    this.behind([bull], ghost);
  }
  private behind(from: THREE.Object3D[], ghost: THREE.Material): void {
    const parts: THREE.Mesh[] = [];
    for (const f of from) f.traverse((o) => { if (o instanceof THREE.Mesh && o !== this.hero.cup) parts.push(o); });
    for (const p of parts) {
      p.renderOrder = 2;
      if ((p.material as THREE.Material).transparent) continue;
      const g = new THREE.Mesh(p.geometry, ghost);
      g.renderOrder = 1;
      p.add(g);
    }
  }

  /** What he wears from now on. */
  dress(id: string | null): void { this.behind(this.hero.wear(id), this.ghost); }

  reset(sim: Sim): void {
    // The street shows what he has done since, so it is always set up again.
    if (sim.room !== this.room || sim.room.street) { this.sim = sim; this.build(sim); this.warm(); }
    this.sim = sim;
    this.whirl = 0.7;
    this.swing = 0;
    this.shake = 0;
    this.shot = 'play';
    this.hero.reset();
    this.planks = [];
    this.wood.count = 0;
    this.shards = this.litter();
    this.court?.fresh(this.shards.heaps!);
    this.bits.count = 0;
    // Straight to where it belongs, without gliding in.
    this.opening = 0;
    this.follow(99);
  }

  /** The game opens on the whole town, and glides down to him. Not for anybody who wants less motion. */
  open(): void { if (this.square && !this.calm) { this.opening = 1; this.down = 0; this.follow(0); } }
  /** Down to him in this many seconds. Until then the camera stays on the town. */
  descend(seconds: number): void { this.down = 1 / seconds; }
  get opened(): boolean { return this.opening <= 0; }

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
      for (let k = 0; k < (e.w > 1 ? 7 : 3); k++) {
        const r = () => Math.random() - 0.5;
        const plank = { p: new THREE.Vector3(e.x + r() * e.w, Math.max(0.1, e.y), e.z + r() * e.d), v: new THREE.Vector3(e.vx + r() * 3, 1.5 + Math.random() * 2, e.vz + r() * 3), q: new THREE.Quaternion().setFromAxisAngle(UP, r() * 3), s: new THREE.Vector3(0.5 + Math.random() * 0.8, 0.06, 0.16), axis: new THREE.Vector3(r(), r(), r()).normalize(), spin: 6 * r() };
        const gone = this.planks.length < PLANKS ? -1 : this.planks.findIndex((q) => q.gone);
        const at = gone >= 0 ? gone : this.planks.length;
        if (at >= PLANKS) continue;
        this.planks[at] = plank;
        if (!this.paints) continue;
        // Wider, and in color.
        plank.s.set(0.35 + Math.random() * 0.6, 0.04, 0.2 + Math.random() * 0.2);
        this.wood.setColorAt(at, this.paints[Math.floor(Math.random() * this.paints.length)]!);
        this.wood.instanceColor!.needsUpdate = true;
      }
      this.shake = Math.max(this.shake, 0.05);
    } else if (e.type === 'clump') for (let k = 0; k < (this.phone ? 5 : 8); k++) this.shards.add(e.x, 0.2, e.z, 0, e.power ? 0.5 : 1.5, 0, 0.12, k % 6, 2);
    else if (e.type === 'bump' || e.type === 'flip' || e.type === 'drive') this.shake = Math.max(this.shake, 0.04);
    else if (e.type === 'geyser' || e.type === 'collapse') this.shake = 0.14;
    else if (e.type === 'fall' || e.type === 'spin' || e.type === 'ram' || e.type === 'lever') this.shake = 0.08;
    else if (e.type === 'flop' || e.type === 'land') this.shake = 0.07 + e.power * 0.05;
    // Scraps of the balloons.
    else if (e.type === 'pop') for (let k = 0; k < 9; k++) this.shards.add(e.x + (k % 3 - 1) * 0.3, 3.9, e.z, 0, 1, 0, 0.09, e.power, 3);
    else if (e.type === 'crash') this.shake = 0.1;
    else if (e.type === 'notes' || e.type === 'roll' || e.type === 'swing') this.shake = Math.max(this.shake, 0.05);
    else if (e.type === 'gong') { this.shake = 0.1; this.swing = 1; }
    else if (e.type === 'splash') this.square?.splash(e.x, e.z);
    else if (e.type === 'sneeze') { this.hero.blow(); this.shake = 0.06; }
  }

  /** Where a spot in the room is on the screen, in pixels. */
  place(x: number, y: number, z: number): { x: number; y: number } {
    this.v.set(x, y, z).project(this.camera);
    return { x: ((this.v.x + 1) / 2) * innerWidth, y: ((1 - this.v.y) / 2) * innerHeight };
  }
  /** Is this spot on the floor on the screen, or close to it? */
  private seen(x: number, z: number): boolean {
    this.v.set(x, 0.2, z).project(this.camera);
    return Math.abs(this.v.x) < 1.12 && Math.abs(this.v.y) < 1.12;
  }
  /** The broom goes over (x, z): off to the walls with shards and boards. */
  private brush(x: number, z: number, ux: number, uz: number): void {
    this.shards.sweep(x, z, ux, uz, BROOM);
    for (const k of this.planks) {
      const dx = k.p.x - x, dz = k.p.z - z;
      if (k.gone || k.v.y || Math.abs(dx * ux + dz * uz) > 0.6 || Math.abs(dx * uz - dz * ux) > BROOM || Math.min(this.room.w - Math.abs(k.p.x), this.room.d - Math.abs(k.p.z)) < DEEP) continue;
      // One hop, and it comes down at the wall.
      const to = this.shards.heaps!.spot(k.p.x, k.p.z), t = 0.75;
      k.v.set((to.x - k.p.x) / t, (9.8 * t) / 2, (to.z - k.p.z) / t);
      k.spin = 9;
    }
  }

  /** Where a spot on the screen lies on the floor. In the street, a front stands for its door. */
  ground(x: number, y: number): { x: number; z: number } {
    if (this.square) {
      this.v.set((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2, 0.5).unproject(this.camera).sub(this.camera.position);
      const p = this.camera.position;
      return aim({ x: p.x, y: p.y, z: p.z, ux: this.v.x, uy: this.v.y, uz: this.v.z }, (this.sim as Street).unlocked, (this.sim as Street).town);
    }
    this.v.set((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2, 0.5).unproject(this.camera).sub(this.camera.position);
    const k = -(this.camera.position.y - 0.6 - this.sim.bull.y) / this.v.y;
    return { x: this.camera.position.x + this.v.x * k, z: this.camera.position.z + this.v.z * k };
  }

  /** dt runs slow with the room, real does not. */
  draw(dt: number, owner: Owner, real = dt): void {
    const { sim } = this, b = sim.bull;
    this.crunched = this.shards.scatter(b.x, b.z, b.vx, b.vz, b.mode === 'run' || b.mode === 'skid' ? 0.75 : 0.5);
    this.shards.step(dt);
    this.shards.thin((x, z) => this.seen(x, z));
    this.drawPieces(dt);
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
    this.stand.visible = sim.tower.state !== 'down' && this.room.tiers.length > 0;
    this.glow.visible = sim.ready && sim.tower.state === 'stand';
    this.glow.scale.setScalar(this.calm ? 1 : 1 + Math.sin(sim.time * 5) * 0.05);
    if (this.ladder) this.ladder.position.set(sim.ladder.x, 0, this.room.ladder!.z);
    if (this.fan) {
      // It idles, races when a cloth gets caught, and slows down again.
      this.whirl += ((sim.fan.left > 0 ? 15 : this.calm ? 0 : 0.7) - this.whirl) * (1 - Math.exp(-2.5 * dt));
      this.turn += this.whirl * dt;
      this.fan.rotation.y = -this.turn;
    }
    this.cloths.draw(sim, this.turn, this.calm);
    if (this.lift && sim.lift) {
      const l = sim.lift, shaky = l.v > 0 && !this.calm ? Math.sin(sim.time * 60) * 0.012 : 0;
      this.lift.position.set(l.x, shaky, l.z);
      this.lift.rotation.set(0, -l.a, 0);
    }
    if (this.lever) this.lever.rotation.z += ((sim.secret ? -0.75 : 0.55) - this.lever.rotation.z) * (1 - Math.exp(-14 * dt));
    if (this.band) (this.band.material as THREE.MeshStandardMaterial).map!.offset.x = -(sim.belt.run * 2) % 1;
    if (this.gong) {
      this.swing *= Math.exp(-0.7 * dt);
      this.gong.rotation.x = this.calm ? 0 : Math.sin(sim.time * 7) * this.swing * 0.5;
    }
    if (this.spot) {
      this.spot.visible = !!sim.lot && sim.tower.state === 'stand';
      // It follows the lot, gliding from one to the next.
      if (sim.lot) { const { x, z } = sim.lot, k = 1 - Math.exp(-9 * dt), p = this.spot.position; p.x += (x - p.x) * k; p.z += (z - p.z) * k; p.y += (Math.max(sim.ground(x, z), sim.lot.home.y - TABLE_H) - p.y) * k; }
    }
    if (this.court && sim instanceof Yard) {
      this.court.draw(sim, this.calm);
      // What rolls in pushes the wreckage aside.
      const s = sim.sweeper;
      if (s) this.brush(s.x + Math.cos(s.a) * 0.85, s.z + Math.sin(s.a) * 0.85, Math.cos(s.a), Math.sin(s.a));
      for (const o of sim.rolling()) this.shards.scatter(o.x, o.z, o.vx, o.vz, 0.85);
    }
    if (this.square && sim instanceof Street) this.square.draw(sim, dt, this.calm);
    if (this.aisles && sim instanceof Market) this.aisles.draw(sim, this.calm);
    this.hero.splat(sim instanceof Market ? sim.mess : [], TINTS);
    this.drawMarks();
    this.drawMan(owner, real);
    // Only a help while playing. Up close, at the end, it looks odd.
    this.ghost.visible = this.shot === 'play' && !this.square;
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
      m.position.set(o.land.x, this.sim.ground(o.land.x, o.land.z) + 0.2, o.land.z);
      m.scale.setScalar(r * (1 + high * 0.5));
      (m.material as THREE.MeshBasicMaterial).opacity = 0.85 - high * 0.55;
    });
  }

  private drawPieces(dt: number): void {
    const n: Partial<Record<Kind, number>> = {}, { sim } = this, size = this.one.clone();
    for (const p of sim.pieces) {
      if (p.state === 'gone' || p.tint < 0) continue;
      const mesh = this.kinds.get(p.kind)!, k = (n[p.kind] = (n[p.kind] ?? -1) + 1);
      if (k >= mesh.instanceMatrix.count) continue;
      // Each piece is turned a little differently on its shelf.
      this.q.setFromAxisAngle(UP, p.face !== undefined ? -p.face : p.kind === 'crate' ? Math.sin(p.slip * 90) * (p.on === 'tower' ? 0.06 : 0.12) - (p.on === 'tower' && p.size > 1 && p.size < 1.2 ? Math.atan2(p.home.z - this.room.tower.z, p.home.x - this.room.tower.x) : 0) : p.kind === 'plate' ? 0 : FACING.has(p.kind) ? -0.9 + Math.sin(p.slip * 90) * 0.5 : Math.sin(p.slip * 90) * 1.2);
      if (this.aisles && this.rolls.place(p, this.v, this.q, dt)) { mesh.setMatrixAt(k, this.m.compose(this.v, this.q, size.setScalar(p.size))); mesh.setColorAt(k, TINTS[p.tint]!); continue; }
      if (p.turn) this.q.premultiply(this.q2.setFromAxisAngle(this.v.set(Math.cos(p.axis), 0, Math.sin(p.axis)), p.turn));
      else if (typeof p.on === 'number') this.q.premultiply(this.q2.setFromAxisAngle(this.v.set(0, 0, 1), -sim.shelves[p.on]!.lean));
      else if (p.on === 'tower' && sim.tower.lean) this.q.premultiply(this.q2.setFromAxisAngle(this.v.set(sim.tower.dz, 0, -sim.tower.dx), sim.bend(p.home.y)));
      mesh.setMatrixAt(k, this.m.compose(this.v.set(p.x, p.y, p.z), this.q, size.setScalar(p.size)));
      mesh.setColorAt(k, TINTS[p.tint]!);
    }
    for (const [kind, mesh] of this.kinds) {
      mesh.count = Math.min((n[kind] ?? -1) + 1, mesh.instanceMatrix.count);
      if (!mesh.count) continue;
      // Only what is there has to go to the graphics card.
      for (const [b, size] of [[mesh.instanceMatrix, 16], [mesh.instanceColor, 3]] as const) if (b) { b.clearUpdateRanges(); b.addUpdateRange(0, mesh.count * size); b.needsUpdate = true; }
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
    // Only the stretches that changed go to the graphics card. Three.js empties the list once they are there.
    for (const [from, n] of stretches(s.changed, s.max))
      for (const [b, size] of [[this.bits.instanceMatrix, 16], [this.bits.instanceColor!, 3]] as const) { b.addUpdateRange(from * size, n * size); b.needsUpdate = true; }
    s.changed.length = 0;
    this.bits.count = s.used;
  }

  private drawPlanks(dt: number): void {
    let moved = false;
    // Too many: the oldest goes, but only while it is off the screen.
    if (dt && this.planks.filter((k) => !k.gone).length > (this.court ? 200 : ENOUGH)) {
      const i = this.planks.findIndex((q) => !q.gone && !q.spin && !q.v.y && !this.seen(q.p.x, q.p.z)), k = this.planks[i];
      if (k) { k.gone = moved = true; this.wood.setMatrixAt(i, this.m.compose(k.p, k.q, this.v.set(0, 0, 0))); }
    }
    this.planks.forEach((k, i) => {
      if (k.gone) return;
      if (!k.spin && !k.v.y) return;
      moved = true;
      k.v.y -= 9.8 * dt;
      k.p.addScaledVector(k.v, dt);
      k.p.x = Math.max(-this.room.w + 0.3, Math.min(this.room.w - 0.3, k.p.x));
      k.p.z = Math.max(-this.room.d + 0.3, Math.min(this.room.d - 0.3, k.p.z));
      k.q.premultiply(this.q2.setFromAxisAngle(k.axis, k.spin * dt));
      const floor = this.sim.ground(k.p.x, k.p.z) + (this.shards.heaps?.height(k.p.x, k.p.z) ?? 0);
      if (k.p.y < floor + 0.05 && k.v.y < 0) {
        // Down it goes flat, with a slight tilt so that a heap looks like one.
        k.p.y = floor + 0.05 + (i % 5) * 0.035;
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
    this.arrow.position.set(b.x + Math.cos(b.a) * 0.8, b.y + 0.08, b.z + Math.sin(b.a) * 0.8);
    this.arrow.rotation.y = -b.a;
    this.arrow.scale.set(long, 1, 1 + b.wind * 0.5);
  }

  follow(dt: number): void {
    const { camera, cam } = this, b = this.sim.bull, t = this.sim.tower, tall = innerWidth < innerHeight;
    const half = Math.tan((camera.fov * Math.PI) / 360), wide = (w: number) => w / (2 * half * camera.aspect);
    // The camera holds as much of the room as fits, and follows him for the rest.
    const back = tall ? wide(PLAY.tall) : Math.max(wide(PLAY.wide), PLAY.back), room = Math.max(0, this.room.w + 0.4 - back * half * camera.aspect);
    let to = { x: Math.max(-room, Math.min(room, b.x)), y: 1, z: b.z * (tall ? 0.55 : PLAY.deep) - 0.35, pitch: PLAY.pitch, back }, k = 5;
    if (this.square) {
      // At the right end it moves over for the archway. Lower and further off than in a room, so that signs can be read. Upright, the card is at the top, so he stands lower.
      const far = Math.max(wide(tall ? STROLL.tall : STROLL.wide), STROLL.back), rest = Math.max(0, 16.5 - far * half * camera.aspect), over = (this.sim as Street).town.id === 'square' ? 0 : Math.max(0, Math.min(1, (b.x - 7) / 5)), x = Math.max(-rest, Math.min(rest, b.x));
      to = { x: x + Math.min(over * over * (3 - 2 * over) * 4.7, Math.max(0, b.x + 0.4 - x)), y: tall ? 3.4 : 2.1, z: b.z * 0.5 - 2.6, pitch: STROLL.pitch, back: far };
    } else if (this.shot === 'tower') { to = { x: this.room.tower.x + t.dx * 0.9, y: 1.5, z: this.room.tower.z + t.dz * 0.5, pitch: 0.25, back: Math.max(wide(tall ? 6 : 9), 12) }; k = 2.6; }
    else if (this.shot === 'window') { to = { x: this.room.window.x, y: this.room.window.y, z: -this.room.d, pitch: 0.12, back: Math.max(wide(3.6), 7) }; k = 4; }
    else if (this.shot === 'bull') { to = { x: b.x, y: 1, z: b.z, pitch: 0.35, back: Math.max(wide(3.4), 6) }; }
    const m = 1 - Math.exp(-k * dt);
    if (this.opening > 0) {
      this.opening = Math.max(0, this.opening - dt * this.down);
      const q = this.opening, far = q * q * (3 - 2 * q), town = tall ? TOWN.tall : TOWN.wide;
      for (const n of ['x', 'y', 'z', 'pitch', 'back'] as const) cam[n] = to[n] + (town[n] - to[n]) * far;
    } else for (const n of ['x', 'y', 'z', 'pitch', 'back'] as const) cam[n] += (to[n] - cam[n]) * m;
    this.shake *= Math.exp(-9 * Math.min(dt, 0.1));
    const s = this.calm ? 0 : this.shake;
    camera.position.set(cam.x + Math.sin(this.sim.time * 71) * s, cam.y + Math.sin(cam.pitch) * cam.back + Math.sin(this.sim.time * 93) * s, cam.z + Math.cos(cam.pitch) * cam.back);
    camera.rotation.set(-cam.pitch, 0, 0);
    camera.updateMatrixWorld();
  }
}
