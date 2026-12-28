// Draws a run. Reads the simulation and never changes it. The models are in models.ts and guests.ts, the board in ground.ts.
import * as THREE from 'three';
import { HALF_H, HALF_W, PAD_R, wrapX, wrapY } from './board';
import { G, type Rule } from './glitch';
import { Ground } from './ground';
import { DogModel, HeliModel, YetiModel } from './guests';
import { Bugs, Fakes } from './foes';
import { Frost, Hole } from './holes';
import { HopperModel, LOOKS, Robot, chip, model, pieces, reflections, release, type Mood } from './models';
import { dims, shade } from './shade';
import { KINDS, T, type Kind, type Sim } from './sim';
import { tornTime } from './torn';
import type { Look } from './unlocks';
import { V, type Heli } from './visitors';

/** The color of its juice, and of the blocks it bursts into. */
const JUICE: Record<Kind, string> = { cherry: '#f0102c', strawberry: '#ff3d5a', lemon: '#ffe93a', orange: '#ff8a1f', apple: '#8dff4a', grapes: '#b06bff', pineapple: '#ffc04a', melon: '#3fe08a', crown: '#ffd23a' };
const PITCH = (56 * Math.PI) / 180;
const FRUITS = 130; // of one kind
const BUGS = 64;
const HOPPERS = 5;

/** What each rule looks like, in a tear and on the whole board. */
export const TINT: Record<Rule, string> = { ice: '#bfeaff', wrap: '#00e5ff', dark: '#8fa8ff', tilt: '#ffa53a' };

const color = (c: string) => new THREE.Color(c);
const [PINK, CYAN, INK, RED, AMBER, GOLD] = ['#ff2bd6', '#00f0ff', '#1a0f2e', '#ff2038', '#ffb02e', '#ffd23a'].map(color);
const [SHELL, ROT] = ['#2f6bff', '#c77f98'].map(color);
/** What broken picture is made of: mostly dark, with a little color. */
const BLOCKS = [INK, PINK, INK, CYAN];

const m = new THREE.Matrix4();
const q = new THREE.Quaternion();
const e = new THREE.Euler();
const p = new THREE.Vector3();
const s = new THREE.Vector3();
const tone = new THREE.Color();

/** While the edges are joined, everything is drawn at its copy nearest to this place. */
let middle: THREE.Vector3 | null = null;
const nearX = (x: number) => (middle ? middle.x + wrapX(x - middle.x) : x);
const nearY = (y: number) => (middle ? middle.z + wrapY(y - middle.z) : y);

/** Many copies of one model or shape, refilled every frame. */
class Swarm {
  private n = 0;
  constructor(readonly meshes: THREE.InstancedMesh[], private most: number) {
    for (const mesh of meshes) mesh.frustumCulled = false;
  }
  static of(name: string, most: number): Swarm {
    return new Swarm(pieces(name).map((piece) => {
      const mesh = new THREE.InstancedMesh(piece.geometry, LOOKS[piece.look], most);
      mesh.castShadow = mesh.receiveShadow = true;
      return mesh;
    }), most);
  }
  /** A plain shape that can have a color for each copy. */
  static shape(geo: THREE.BufferGeometry, mat: THREE.Material, most: number, order = 0): Swarm {
    const mesh = new THREE.InstancedMesh(geo, mat, most);
    mesh.setColorAt(0, new THREE.Color());
    mesh.renderOrder = order;
    return new Swarm([mesh], most);
  }
  add(x: number, y: number, z: number, size: number, turn = 0, tint?: THREE.Color, lean = 0): void {
    if (this.n >= this.most) return;
    m.compose(p.set(nearX(x), y, nearY(z)), q.setFromEuler(e.set(lean, turn, 0)), s.setScalar(size));
    for (const mesh of this.meshes) {
      mesh.setMatrixAt(this.n, m);
      if (tint) mesh.setColorAt(this.n, tint);
    }
    this.n++;
  }
  done(): void {
    for (const mesh of this.meshes) {
      mesh.count = this.n;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    this.n = 0;
  }
}

/** A soft round spot of light. */
function softSpot(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const f = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  f.addColorStop(0, 'rgba(255,255,255,1)');
  f.addColorStop(0.35, 'rgba(255,255,255,.3)');
  f.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = f;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; left: number; size: number; color: THREE.Color }
const LAMP = new THREE.Vector3(-14, 19, 5);

export class View {
  renderer = new THREE.WebGLRenderer({ antialias: true });
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(32, 1, 1, 200);
  /** Fewer moving blocks and no picture tearing. */
  calm = false;
  wide = 1;
  high = 1;

  private lamp = new THREE.DirectionalLight('#ffdcae', 2.7);
  private world = new THREE.Group();
  private ground!: Ground;
  private rim = new THREE.Group();
  private seam = new THREE.MeshBasicMaterial();
  /** Copies of the board beyond the edges, for when they are joined. */
  private copies: THREE.Object3D[] = [];
  /** How strongly each whole-board glitch shows, easing in and out. */
  private much: Record<Rule, number> = { ice: 0, wrap: 0, dark: 0, tilt: 0 };
  private frost = new Frost();
  private holes: Hole[];

  private robot: Robot;
  private antenna: THREE.Sprite;
  private basket: THREE.Group[];
  private beam = new THREE.PointLight('#7ff0ff', 3.2, 5, 1.8);
  private hoppers = Array.from({ length: HOPPERS }, () => new HopperModel());
  private pad: THREE.InstancedMesh;
  private pool: THREE.Mesh;
  private mouth = new THREE.PointLight('#b8ff5a', 14, 12, 1.6);
  private mouthGlow: THREE.Sprite;
  private ring: THREE.Mesh;

  private fruits = new Map(KINDS.map((k) => [k, Swarm.of(k, FRUITS)]));
  private bugs = new Bugs(this.scene);
  private fakes = new Fakes(this.scene);
  /** Bugs' eyes in the dark: drawn over everything, so a bug facing away or behind a part still shows. */
  private glints: Swarm;
  private halos: Swarm;
  private stains: Swarm;
  private bits: Swarm;
  private sparks: Swarm;
  private shells: Swarm;
  private yeti = new YetiModel();
  private heli = new HeliModel();
  private dog = new DogModel(this.scene);
  private turned = { yeti: 0, heli: 0 };
  /** The strip a helicopter is about to strafe. */
  private strip: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private spots: { rim: THREE.Mesh; fill: THREE.Mesh }[] = [];

  private flying: Bit[] = [];
  private stars: Bit[] = [];
  /** The glow of a shell on the board. One soft swell, not a flicker. */
  private flash = { x: 0, y: 0, left: 0, color: GOLD };
  private focus = new THREE.Vector3();
  private away = 30;
  private shake = 0;
  private time = 0;
  /** Seconds since the last delivery and since a hopper opened, and how much of a gulp is left. */
  private since = { given: 99, opened: 99 };
  private gave = { x: 0, y: 0 };
  private gulp = 0;
  private open = -1;

  constructor(host: HTMLElement, look: Look) {
    this.robot = new Robot(look);
    host.append(this.renderer.domElement);
    const { scene, renderer, lamp } = this;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    scene.background = color('#020805');
    scene.environment = reflections(renderer);
    lamp.castShadow = true;
    lamp.shadow.mapSize.set(2048, 2048);
    Object.assign(lamp.shadow.camera, { left: -30, right: 30, top: 24, bottom: -24, near: 1, far: 80 });
    lamp.shadow.bias = -0.0006;
    lamp.shadow.normalBias = 0.03;
    lamp.shadow.radius = 2;
    scene.add(new THREE.HemisphereLight('#a8c4ff', '#0c2a1c', 0.4), lamp, lamp.target, this.world, this.rim, this.robot.root, this.beam, this.mouth, this.frost.mesh, this.yeti.root, this.heli.root);

    const soft = softSpot();
    const glow = (c: string, size: number, much: number, to: THREE.Object3D) => {
      const g = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft, color: c, opacity: much, blending: THREE.AdditiveBlending, depthWrite: false }));
      g.scale.setScalar(size);
      to.add(g);
      return g;
    };
    this.antenna = glow('#ff4a3a', 0.9, 0.7, this.robot.head);
    this.antenna.position.set(-0.11, 1.15, -0.31);
    this.wear(look);
    this.basket = (['apple', 'orange', 'lemon'] as Kind[]).map((k, i) => {
      const f = model(k);
      f.scale.setScalar(0.62);
      f.position.set([-0.75, -0.52, -0.67][i], 0.86 + i * 0.1, [0.17, -0.16, -0.02][i]);
      f.rotation.y = i * 2;
      this.robot.root.add(f);
      return f;
    });

    // The open hopper's pad: dashes of light on the board
    this.pad = new THREE.InstancedMesh(new THREE.BoxGeometry(0.62, 0.05, 0.15), new THREE.MeshBasicMaterial({ color: '#b4ff39', toneMapped: false }), 14);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      this.pad.setMatrixAt(i, m.makeRotationY(-a + Math.PI / 2).setPosition(Math.cos(a) * PAD_R, 0.04, Math.sin(a) * PAD_R));
    }
    this.pad.frustumCulled = false;
    this.pool = new THREE.Mesh(new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: soft, color: '#b4ff39', transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.mouthGlow = glow('#b4ff39', 1.9, 0.4, scene);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.15, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ff4d5e', transparent: true, depthTest: false, toneMapped: false }));
    this.ring.renderOrder = 7;
    scene.add(this.pad, this.pool, this.ring, ...this.hoppers.map((h) => h.root));

    const facing = () => new THREE.PlaneGeometry(1, 1).rotateX(PITCH - Math.PI / 2);
    const light = (over = false) => new THREE.MeshBasicMaterial({ map: soft, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: !over, toneMapped: false });
    this.stains = Swarm.shape(new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.5, depthWrite: false }), BUGS, 3);
    this.halos = Swarm.shape(facing(), light(true), BUGS + 1, 8);
    this.glints = Swarm.shape(new THREE.SphereGeometry(0.2, 8, 6), new THREE.MeshBasicMaterial({ depthTest: false, transparent: true, toneMapped: false }), BUGS * 2, 9);
    this.bits = Swarm.shape(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ toneMapped: false }), 900);
    this.sparks = Swarm.shape(facing(), light(), 900, 6);
    this.shells = Swarm.shape(new THREE.CapsuleGeometry(0.26, 0.5, 4, 12), new THREE.MeshStandardMaterial({ roughness: 0.3 }), 4);
    for (const w of [...this.fruits.values(), ...this.loose]) scene.add(...w.meshes);

    this.holes = Array.from({ length: 4 }, () => new Hole(soft));
    scene.add(...this.holes.map((h) => h.root));

    // Warnings on the ground are never dimmed.
    const warn = (opacity: number) => new THREE.MeshBasicMaterial({ color: '#ff1030', transparent: true, opacity, depthWrite: false, toneMapped: false });
    this.strip = new THREE.Mesh(new THREE.PlaneGeometry(V.heliReach * 2, V.heliWide * 2).rotateX(-Math.PI / 2), warn(0.4));
    this.strip.renderOrder = 4;
    scene.add(this.strip);
    for (const side of [-1, 1]) {
      const edge = new THREE.Mesh(new THREE.PlaneGeometry(V.heliReach * 2, 0.14).rotateX(-Math.PI / 2), warn(1));
      edge.position.set(0, 0.01, side * V.heliWide);
      edge.renderOrder = 4;
      this.strip.add(edge);
    }
    for (let i = 0; i < 4; i++) {
      const rim = new THREE.Mesh(new THREE.RingGeometry(V.shellR - 0.18, V.shellR, 40).rotateX(-Math.PI / 2), warn(1));
      const fill = new THREE.Mesh(new THREE.CircleGeometry(V.shellR, 40).rotateX(-Math.PI / 2), warn(0.6));
      rim.renderOrder = fill.renderOrder = 4;
      this.spots.push({ rim, fill });
      scene.add(rim, fill);
    }
    this.resize();
  }

  private get loose(): Swarm[] {
    return [this.stains, this.halos, this.glints, this.bits, this.sparks, this.shells];
  }

  /** Changes what the robot looks like. */
  wear(look: Look): void {
    this.robot.wear(look);
    this.antenna.visible = look.top !== 'cone';
  }

  resize(): void {
    [this.wide, this.high] = [innerWidth, innerHeight];
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setSize(this.wide, this.high, false);
    this.camera.aspect = this.wide / this.high;
    this.camera.updateProjectionMatrix();
    // Far enough away to see 17 across on an upright phone, and 21 up and down on a wide screen.
    const half = Math.tan((this.camera.fov * Math.PI) / 360);
    this.away = Math.max(17 / 2 / half / this.camera.aspect, (21 * Math.sin(PITCH)) / 2 / half);
  }

  /** Builds the board for a new run. */
  build(sim: Sim): void {
    const first = !this.ground;
    for (const c of this.copies) {
      c.removeFromParent();
      c.traverse((o) => o instanceof THREE.InstancedMesh && o.dispose());
    }
    release(this.world);
    release(this.rim);
    this.world.clear();
    this.rim.clear();
    this.much = { ice: 0, wrap: 0, dark: 0, tilt: 0 };
    this.flying = [];
    this.stars = [];
    this.since = { given: 99, opened: 99 };
    this.gulp = 0;
    this.open = sim.open;

    this.ground = new Ground(sim.board, sim.seed);
    this.world.add(this.ground.root);
    sim.board.parts.forEach((a, i) => {
      if (a.kind === 'hopper') return;
      const g = a.kind === 'chip' ? chip(a.hw, a.hh, i) : model(a.kind);
      if (a.kind === 'resistor' && a.hh > a.hw) g.rotation.y = Math.PI / 2;
      g.position.set(a.x, 0, a.y);
      this.world.add(g);
    });
    // The frame round the board: green, with a gold edge on top
    const [green, gold] = [new THREE.MeshStandardMaterial({ color: '#0a3a26', roughness: 0.5 }), new THREE.MeshStandardMaterial({ color: '#d9a63c', roughness: 0.3, metalness: 0.7, envMapIntensity: 2 })].map(dims);
    for (const [mat, wide, h, y] of [[green, 1, 0.6, 0.3], [gold, 0.5, 0.12, 0.64]] as const)
      for (const side of [-1, 1])
        for (const [w, d, x, z] of [[HALF_W * 2 + 1 + wide, wide, 0, side * (HALF_H + 0.5)], [wide, HALF_H * 2 + 1 + wide, side * (HALF_W + 0.5), 0]]) {
          const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
          b.position.set(x, y, z);
          b.castShadow = b.receiveShadow = true;
          this.rim.add(b);
        }
    // Where the edges meet, a glowing seam. Only seen once the walls are down.
    const seam = (this.seam = new THREE.MeshBasicMaterial({ color: '#00e5ff' }));
    for (const [w, d, x, z] of [[HALF_W * 2, 0.12, 0, HALF_H], [0.12, HALF_H * 2, HALF_W, 0]]) {
      const line = new THREE.Mesh(new THREE.BoxGeometry(w, 0.04, d), seam);
      line.position.set(x, 0, z);
      this.world.add(line);
    }
    this.copies = [0, 1, 2].map(() => this.world.clone());
    for (const c of this.copies) {
      c.visible = false;
      // The small lights blink in step on every copy.
      c.traverse((o) => { if (o.name === 'lens') (o as THREE.InstancedMesh).instanceColor = this.ground.lights; });
    }
    this.scene.add(...this.copies);
    this.focus.set(sim.robot.x, 0, sim.robot.y);
    // Everything is made ready now, or the first visitor would make the game stutter.
    if (first) this.renderer.compile(this.scene, this.camera);
  }

  // ---------- things that happen ----------
  burst(x: number, y: number, c: string, n: number, fast = 6): void {
    this.blocks(x, y, () => color(c), n, fast, 0.22);
  }
  private blocks(x: number, y: number, c: (i: number) => THREE.Color, n: number, fast: number, size: number): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28;
      const v = fast / 3 + Math.random() * fast;
      this.flying.push({ x, y: 0.8, z: y, vx: Math.cos(a) * v, vy: 3 + Math.random() * 6, vz: Math.sin(a) * v, left: 0.6 + Math.random() * 0.4, size: size * (0.6 + Math.random() * 0.9), color: c(i) });
    }
  }
  /** A bug breaks into blocks. */
  smash(x: number, y: number, fake: boolean): void {
    this.blocks(x, y, (i) => (i % 9 === 4 ? PINK : i % 9 === 8 ? CYAN : fake ? ROT : i % 3 ? SHELL : INK), 26, 6, 0.27);
  }
  splat = (x: number, y: number, kind: Kind) => this.burst(x, y, JUICE[kind], 9);
  jolt = (much: number) => void (this.shake = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : much);
  /** A line goes into the hopper: one wave of light over the board. */
  deliver(x: number, y: number): void {
    this.gave = { x, y };
    this.since.given = 0;
  }
  swallow = () => void (this.gulp = 1);
  /** A shell going off: a ball of stars in two colors. */
  boom(x: number, y: number): void {
    const colors = ['#ff5a7a', '#ffc23a', '#6ff5ff', '#b4ff39', '#c79bff'].sort(() => Math.random() - 0.5).map(color);
    for (const [n, fast, c] of [[64, 16, colors[0]], [34, 8, colors[1]]] as const)
      for (let i = 0; i < n; i++) {
        // Evenly spread over the upper part of a ball
        const up = 0.05 + (0.95 * (i + 0.5)) / n;
        const a = i * 2.39996;
        const out = Math.sqrt(1 - up * up) * fast;
        this.stars.push({ x, y: 0.7, z: y, vx: Math.cos(a) * out, vy: up * fast, vz: Math.sin(a) * out, left: 0.75 + Math.random() * 0.35, size: 1, color: c });
      }
    this.flash = { x, y, left: 0.4, color: colors[0] };
    this.blocks(x, y, (i) => BLOCKS[i % 4], 8, 7, 0.25);
    this.jolt(0.3);
  }

  private fruit(kind: Kind, x: number, y: number, lift: number, size: number, turn: number, lean = 0): void {
    this.fruits.get(kind)!.add(x, lift, y, size, turn, undefined, lean);
  }

  draw(sim: Sim, dt: number): void {
    this.time += dt;
    if (!this.calm) tornTime.value += dt;
    const t = this.time;
    const r = sim.robot;
    // The camera eases to a point a little ahead, and stops near the edge of the board.
    const seen = this.away * Math.tan((this.camera.fov * Math.PI) / 360) * this.camera.aspect * 0.8;
    const roomX = Math.max(0, HALF_W + 2 - seen);
    const lead = Math.min(0.35, seen / 30);
    let fx = r.x + r.vx * lead;
    let fz = r.y + r.vy * lead;
    if (sim.loop) {
      // The robot came round an edge: bring the camera along, so nothing seems to happen.
      this.focus.x += HALF_W * 2 * Math.round((r.x - this.focus.x) / (HALF_W * 2));
      this.focus.z += HALF_H * 2 * Math.round((r.y - this.focus.z) / (HALF_H * 2));
    } else {
      fx = Math.max(-roomX, Math.min(roomX, fx));
      fz = Math.max(-HALF_H + 4, Math.min(HALF_H - 4, fz));
    }
    // After a wrap tear the camera has a long way to go, so it hurries.
    const k = 1 - Math.exp(-(Math.hypot(fx - this.focus.x, fz - this.focus.z) > 12 ? 9 : 4) * dt);
    this.focus.x += (fx - this.focus.x) * k;
    this.focus.z += (fz - this.focus.z) * k;
    this.shake = Math.max(0, this.shake - dt * 1.2);
    const [jx, jz] = [(Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake];
    // The board tips: really the camera does, by up to about 7 degrees.
    const tip = this.calm ? 0 : 0.12;
    const pitch = PITCH + sim.glitches.slope.y * tip;
    this.camera.position.set(this.focus.x + jx, Math.sin(pitch) * this.away, this.focus.z + Math.cos(pitch) * this.away + jz);
    this.camera.lookAt(this.focus.x + jx, 0, this.focus.z + jz);
    this.camera.rotateZ(sim.glitches.slope.x * tip);
    this.camera.updateMatrixWorld();
    this.follow();

    middle = sim.loop ? this.focus : null;
    this.glitch(sim, dt);
    this.drive(sim, t);
    this.machines(sim, t, dt);

    for (const f of sim.fruit) {
      const grown = Math.min(1, f.age * 3);
      // About to vanish: shrink in and out, slowly enough not to flash.
      const going = f.ttl < 2 ? 0.7 + 0.3 * Math.sin(t * 14) : 1;
      this.fruit(f.kind, f.x, f.y, 0.1 + Math.sin(t * 2.4 + f.id) * 0.07, grown * going, t * 0.6 + f.id);
    }
    sim.line.forEach((f, i) => {
      const hop = Math.sin(t * 9 - i * 0.7);
      this.fruit(f.kind, f.x, f.y, 0.04 + Math.max(0, hop) * 0.1, 1, i * 1.7, hop * 0.05);
    });
    for (const f of sim.feed?.items ?? []) {
      const b = sim.board.hoppers[sim.feed!.hopper].body;
      this.fruit(f.kind, f.x, f.y, 2.4 * Math.max(0, 1 - sim.dist(f, b) / 3), 1, 0);
    }
    for (const b of sim.shots) this.fruit(b.kind, b.x, b.y, 0.45, 1.1, t * 5, t * 11);

    this.foes(sim, t);

    this.flying = this.flying.filter((b) => {
      b.vy -= 18 * dt;
      b.x += b.vx * dt;
      b.y = Math.max(0.1, b.y + b.vy * dt);
      b.z += b.vz * dt;
      b.left -= dt;
      this.bits.add(b.x, b.y, b.z, b.size * Math.min(1, b.left * 3), b.left * 9, b.color, b.left * 5);
      return b.left > 0;
    });
    const drag = Math.exp(-2.4 * dt);
    this.stars = this.stars.filter((b) => {
      b.vx *= drag;
      b.vy = b.vy * drag - 5 * dt;
      b.vz *= drag;
      b.x += b.vx * dt;
      b.y = Math.max(0.08, b.y + b.vy * dt);
      b.z += b.vz * dt;
      b.left -= dt;
      this.sparks.add(b.x, b.y, b.z, b.size, 0, tone.copy(b.color).multiplyScalar(Math.min(1, Math.max(0, b.left) * 2.6)));
      return b.left > 0;
    });
    if (this.flash.left > 0) {
      this.flash.left -= dt;
      this.halos.add(this.flash.x, 0.6, this.flash.y, 9, 0, tone.copy(this.flash.color).multiplyScalar(Math.max(0, this.flash.left) * 1.6));
    }
    this.visitor(sim, t, dt);
    for (const w of [...this.fruits.values(), ...this.loose]) w.done();
    for (const w of [this.bugs, this.fakes]) w.done();

    this.ring.visible = !!sim.target && sim.line.length > 0 && !sim.over;
    if (sim.target) this.ring.position.set(nearX(sim.target.x), 0.06, nearY(sim.target.y));
    this.renderer.render(this.scene, this.camera);
  }

  /** The lamp follows the camera in whole steps of the shadow picture, or the edges of shadows would crawl. */
  private follow(): void {
    const { lamp, focus } = this;
    const toward = p.copy(LAMP).normalize();
    const side = new THREE.Vector3(0, 1, 0).cross(toward).normalize();
    const over = new THREE.Vector3().crossVectors(toward, side);
    const snap = (v: number, long: number) => Math.round((v * 2048) / long) * (long / 2048);
    lamp.target.position.copy(side).multiplyScalar(snap(focus.dot(side), 60)).addScaledVector(over, snap(focus.dot(over), 48)).addScaledVector(toward, focus.dot(toward));
    lamp.position.copy(lamp.target.position).add(LAMP);
  }

  private drive(sim: Sim, t: number): void {
    const r = sim.robot;
    const { root, head, arms } = this.robot;
    const [x, z] = [nearX(r.x), nearY(r.y)];
    const moving = Math.hypot(r.vx, r.vy) > 1;
    root.position.set(x, moving ? Math.abs(Math.sin(t * 22)) * 0.03 : 0, z);
    root.rotation.y = -r.face;
    root.visible = sim.over === 'bug' ? Math.sin(t * 20) > 0 : r.safe <= 0 || !!sim.feed || Math.sin(t * 19) > -0.3;
    head.rotation.set(0, moving ? 0 : Math.sin(t * 0.9) * 0.18, Math.sin(t * 6) * 0.015);
    head.position.y = 1.26 + (moving ? Math.sin(t * 9) * 0.012 : 0);
    arms.forEach((a, i) => (a.rotation.z = sim.feed ? 1.5 + Math.sin(t * 12 + i) * 0.2 : Math.sin(t * 3 + i * 2) * 0.12));
    this.basket.forEach((f, i) => (f.visible = sim.line.length > i * 4));
    this.beam.position.set(x + Math.cos(r.face) * 1.3, 0.9, z + Math.sin(r.face) * 1.3);
    const mood: Mood = sim.over || (r.safe > 0 && !sim.feed && sim.time > 2) ? 'dizzy' : sim.feed || this.since.given < 1 ? 'happy' : sim.bugs.some((a) => a.hunting) ? 'alarmed' : sim.clock <= 10 ? 'tired' : 'calm';
    this.robot.feel(mood, mood === 'calm' && t % 3.4 < 0.12);
  }

  private machines(sim: Sim, t: number, dt: number): void {
    const { since } = this;
    since.given += dt;
    since.opened += dt;
    this.gulp = Math.max(0, this.gulp - dt * 9);
    if (sim.open !== this.open) {
      this.open = sim.open;
      // First the delivery's own wave of light, then this
      since.opened = -0.7;
    }
    const { u } = this.ground;
    u.uWave.value.set(this.gave.x, this.gave.y, since.given < 2.4 ? 1 : -1);
    u.uWaveAt.value = since.given * 24;
    this.ground.update(t, sim.open, since.opened < 0 || since.opened > 3 ? -1 : since.opened * 22);
    const score = Math.round(sim.score).toLocaleString('en-US');
    sim.board.hoppers.forEach((h, i) => {
      const it = this.hoppers[i];
      const eats = sim.feed?.hopper === i;
      it.root.position.set(nearX(h.body.x), 0, nearY(h.body.y));
      it.set(i === sim.open || eats, score, eats ? this.gulp : 0);
    });
    const h = sim.board.hoppers[sim.open];
    const [x, z] = [nearX(h.x), nearY(h.y)];
    const up = z + h.body.y - h.y;
    const pulse = 1 + Math.sin(t * 4) * 0.03;
    this.pad.position.set(x, 0, z);
    this.pad.scale.set(pulse, 1, pulse);
    this.pool.position.set(x, 0.035, z);
    this.mouth.position.set(x, 2.6, z + 1);
    this.mouthGlow.position.set(x, 1.75, up - 0.55);
    (this.mouthGlow.material as THREE.SpriteMaterial).opacity = 0.3 + Math.max(0, 0.4 * (1 - Math.abs(since.opened)));
  }

  private foes(sim: Sim, t: number): void {
    for (const a of sim.bugs) {
      const seed = (a.id * 13) % 61;
      if (a.fake === 'asleep') {
        // Just an apple, except that it shivers now and then.
        const shiver = Math.max(0, Math.sin(t * 1.9 + a.id)) ** 12;
        this.fruit('apple', a.x, a.y, 0.1 + Math.sin(t * 2.4 + a.id) * 0.07, 1, t * 0.6 + a.id, Math.sin(t * 46) * 0.2 * shiver);
        continue;
      }
      const to = sim.delta(a, sim.robot);
      const dazed = a.stun > 0;
      const out = 1 - Math.max(0, a.rise) / (a.fake ? T.fakeWakes : T.bugRise);
      if (out < 1 && !a.fake) {
        // Where one is coming up, the board breaks open.
        this.stains.add(a.x, 0.045, a.y, 0.4 + 0.7 * out);
        for (let i = 0; i < 7; i++) this.bits.add(a.x + Math.cos(i * 0.9 + a.id) * 1.05, 0.12 + 0.35 * out * (i % 3), a.y + Math.sin(i * 0.9 + a.id) * 1.05, 0.24, i, BLOCKS[i % 4]);
      }
      const face = dazed && !a.fake ? a.id : a.hunting || a.fake ? Math.atan2(to.y, to.x) : Math.atan2(a.vy, a.vx);
      const angry = a.hunting && !dazed;
      if (a.fake) {
        // Swells up past its size, then settles.
        const big = Math.min(1, out * 1.6);
        const pop = big + Math.sin(big * Math.PI) * 0.35;
        if (out < 0.3) this.fruit('apple', a.x, a.y, 0.1, 1 + out, t);
        else this.fakes.add(nearX(a.x), nearY(a.y), face, angry, seed, t, dazed, pop);
      } else this.bugs.add(nearX(a.x), -1.5 * (1 - out), nearY(a.y), face, angry, seed, t, dazed);
      if (this.much.dark <= 0.5 && !sim.glitches.at('dark', a)) continue;
      // Two eyes side by side on the screen whichever way it faces, leaning towards where it is going.
      const tint = a.hunting ? RED : AMBER;
      this.halos.add(a.x, 1.1, a.y, (a.hunting ? 3 : 2.2) * out, 0, tone.copy(tint).multiplyScalar(0.4));
      for (const side of [-1, 1]) this.glints.add(a.x + 0.25 * side + Math.cos(face) * 0.22, 1.1, a.y + Math.sin(face) * 0.22, (a.hunting ? 0.72 : 0.66) * (0.3 + 0.7 * out), 0, tint);
    }
  }

  // ---------- visitors ----------
  private visitor(sim: Sim, t: number, dt: number): void {
    const v = sim.visitors.now;
    const { yeti, heli, dog, turned } = this;
    yeti.root.visible = v?.kind === 'yeti';
    heli.root.visible = v?.kind === 'heli';
    this.strip.visible = v?.kind === 'heli' && v.phase !== 'turn';
    if (v?.kind === 'yeti') {
      const out = Math.min(1, v.age / V.rise) * (v.sit ? Math.min(1, v.sit * (v.full ? 1.5 : 1)) : 1);
      const moving = Math.hypot(v.vx, v.vy) > 1;
      if (moving) turned.yeti += this.turn(turned.yeti, Math.atan2(v.vy, v.vx)) * (1 - Math.exp(-8 * dt));
      yeti.pose(nearX(v.x), nearY(v.y), turned.yeti, t, v.sit ? 'sit' : v.chew > 0 ? 'eat' : 'chase');
      yeti.root.position.y = (out - 1) * 3.6;
      this.crumbs(v.x, v.y, 1.6, 0.6, 3);
    }
    if (v?.kind === 'heli') this.fly(v, t, dt);
    this.spots.forEach(({ rim, fill }, i) => {
      const mark = v?.kind === 'fireworks' ? v.marks[i] : undefined;
      rim.visible = fill.visible = !!mark;
      if (!mark) return;
      const [x, z] = [nearX(mark.x), nearY(mark.y)];
      rim.position.set(x, 0.06, z);
      fill.position.set(x, 0.05, z);
      fill.scale.setScalar(Math.max(0.01, 1 - mark.left / V.shellFalls));
      // The shell comes down in the last moments, with a tail of sparks.
      if (mark.left > 0.7) return;
      const y = 0.6 + mark.left * 26;
      this.shells.add(x, y, z, 1.3, t * 4, i % 2 ? RED : CYAN);
      for (let n = 0; n < 12; n++) this.sparks.add(x + Math.sin(n * 4.1 + t * 9) * n * 0.03, y + 0.7 + n * 0.55, z, 1.3 - n * 0.08, 0, tone.copy(GOLD).multiplyScalar(1 - n / 13));
    });
    if (v?.kind !== 'snake') return void dog.hide();
    const sink = v.sink ? Math.min(1, v.sink / 1.2) : 1 - Math.min(1, v.age / V.rise);
    // Each piece next to the one before it, also where the body crosses a joined edge
    const body = v.segs.map((g) => ({ x: g.x, y: g.y }));
    body.forEach((b, i) => {
      if (!i) Object.assign(b, { x: nearX(b.x), y: nearY(b.y) });
      else if (middle) Object.assign(b, { x: body[i - 1].x + wrapX(b.x - body[i - 1].x), y: body[i - 1].y + wrapY(b.y - body[i - 1].y) });
    });
    dog.pose(body, v.face + (v.daze ? Math.sin(t * 16) * 0.5 : 0), t, sink);
    v.carried.forEach((f, i) => body[V.snakeLong + i] && this.fruit(f.kind, body[V.snakeLong + i].x, body[V.snakeLong + i].y, 0.86 - sink * 1.8, 0.85, i));
  }

  /** A few loose blocks of broken picture round a visitor. */
  private crumbs(x: number, y: number, r: number, low: number, high: number): void {
    for (let i = 0; i < 4; i++) {
      const beat = Math.floor(tornTime.value * 1.2 + i * 0.3);
      const a = beat * 2.3 + i * 1.6;
      this.bits.add(x + Math.cos(a) * r, low + ((i * 0.37 + beat * 0.21) % 1) * (high - low), y + Math.sin(a) * r * 0.7, 0.14 + (i % 3) * 0.06, 0, BLOCKS[(i + beat) % 4]);
    }
  }

  private turn = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

  private fly(v: Heli, t: number, dt: number): void {
    const { turned } = this;
    const l = v.line;
    const want = v.phase === 'turn' && !v.passes ? Math.atan2(v.vy, v.vx) : Math.atan2(l.dy, l.dx);
    turned.heli += this.turn(turned.heli, want) * (1 - Math.exp(-7 * dt));
    this.heli.pose(nearX(v.x), 4.6, nearY(v.y), turned.heli, t, v.phase === 'run' ? 1 : 0.2);
    this.crumbs(v.x, v.y, 2.6, 4, 5.8);
    const [x, z] = [nearX(l.x), nearY(l.y)];
    this.strip.position.set(x, 0.055, z);
    this.strip.rotation.y = -Math.atan2(l.dy, l.dx);
    // Brightens steadily until the shots come.
    this.strip.material.opacity = v.phase === 'aim' ? 0.3 + 0.4 * (1 - v.wait / V.heliAim) : 0.5;
    if (v.phase === 'run' && dt > 0)
      for (let n = 0; n < 2; n++) {
        const side = (Math.random() - 0.5) * V.heliWide * 1.6;
        this.stars.push({ x: x + l.dx * v.at - l.dy * side, y: 0.2, z: z + l.dy * v.at + l.dx * side, vx: 0, vy: 5 + Math.random() * 5, vz: 0, left: 0.45, size: 0.9, color: GOLD });
      }
  }

  // ---------- glitches ----------
  /** The copy of a place that is nearest to the middle of the picture. The place itself, unless the edges are joined. */
  private near = (x: number, y: number) => ({ x: nearX(x), y: nearY(y) });

  /** Everything that glitches change about the picture. */
  private glitch(sim: Sim, dt: number): void {
    const { much } = this;
    for (const rule of Object.keys(much) as Rule[]) much[rule] += ((sim.glitches.on(rule) ? 1 : 0) - much[rule]) * (1 - Math.exp(-5 * dt));

    // The walls sink, and the board goes on beyond them.
    const soon = sim.glitches.board.find((g) => g.rule === 'wrap' && g.warn > 0);
    this.rim.position.y = -0.8 * Math.max(much.wrap, soon ? 0.7 * (1 - soon.warn / G.boardWarn) : 0);
    this.rim.visible = !sim.loop;
    this.seam.visible = sim.loop;
    (this.scene.background as THREE.Color).set('#020805').multiplyScalar(1 - much.dark);
    this.scene.environmentIntensity = 0.5 * (1 - 0.6 * much.dark);
    const sx = Math.sign(this.focus.x || 1) * HALF_W * 2;
    const sz = Math.sign(this.focus.z || 1) * HALF_H * 2;
    this.copies.forEach((c, i) => {
      c.visible = sim.loop;
      c.position.set(i === 1 ? 0 : sx, 0, i === 0 ? 0 : sz);
    });
    this.frost.set(much.ice, this.focus, sim.loop);

    shade.uDark.value = much.dark;
    const h = sim.board.hoppers[sim.open];
    shade.uLights.value[0].set(nearX(sim.robot.x), nearY(sim.robot.y), 7.5);
    shade.uLights.value[1].set(nearX(h.x), nearY(h.y) - 1.5, 6);
    let darks = 0;
    for (const v of shade.uTears.value) v.set(0, 0, 1, 0);

    this.holes.forEach((hole, i) => {
      const t = sim.glitches.tears[i];
      hole.root.visible = !!t;
      if (!t) return;
      const open = Math.max(0, Math.min(1, t.age / G.tearOpens, t.left / 0.8));
      const [x, z] = [nearX(t.x), nearY(t.y)];
      hole.set(t.rule, TINT[t.rule], x, z, t.r, open, this.calm ? 0 : this.time);
      if (t.rule === 'dark' && darks < 3) shade.uTears.value[darks++].set(x, z, t.r, open);
      // Blocks of broken picture hang in the air round the rim.
      for (let n = 0; n < 10; n++) {
        const a = n * 2.399 + t.id;
        const d = t.r * open * (0.95 + 0.2 * Math.sin(n * 5.3));
        const lift = 0.4 + (n % 4) * 0.5 + (this.calm ? 0 : Math.sin(this.time * 1.3 + n) * 0.2);
        this.bits.add(x + Math.cos(a) * d, lift * open, z + Math.sin(a) * d, 0.16 + (n % 3) * 0.12, n, BLOCKS[n % 4]);
      }
    });
  }

  /** Where a place on the board is on the screen, in pixels. */
  toScreen(x: number, y: number, up = 0): { x: number; y: number } {
    const at = this.near(x, y);
    p.set(at.x, up, at.y).project(this.camera);
    return { x: ((p.x + 1) / 2) * this.wide, y: ((1 - p.y) / 2) * this.high };
  }

  /** Where the screen's edge is, going from the middle towards a place off the screen. Null if it is in view. */
  edge(x: number, y: number, pad: { top: number; side: number; bottom: number }): { x: number; y: number; angle: number } | null {
    const at = this.toScreen(x, y);
    const behind = p.z > 1;
    const inside = !behind && at.x > pad.side * 0.6 && at.x < this.wide - pad.side * 0.6 && at.y > pad.top * 0.6 && at.y < this.high - pad.bottom * 0.4;
    if (inside) return null;
    const to = this.near(x, y);
    const dx = to.x - this.focus.x;
    const dy = (to.y - this.focus.z) * Math.sin(PITCH);
    const mid = { x: this.wide / 2, y: (pad.top + this.high - pad.bottom) / 2 };
    const k = Math.min((this.wide / 2 - pad.side) / Math.max(1e-3, Math.abs(dx)), (this.high - pad.top - pad.bottom) / 2 / Math.max(1e-3, Math.abs(dy)));
    return { x: mid.x + dx * k, y: mid.y + dy * k, angle: Math.atan2(dy, dx) };
  }
}
