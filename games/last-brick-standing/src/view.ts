// Everything you see. It reads the game and never changes it.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { Effects } from './effects';
import { hook } from './fall';
import { Crane, Furnace, Gatehouse, Organ } from './boss';
import { Cave } from './cave';
import { CraneModel } from './crane';
import { DomeModel } from './dome';
import { FurnaceModel } from './furnace';
import { Garden } from './garden';
import { GateModel } from './gate';
import { BALLS, BATS, Bits, planetRing, roundShape, TAILS, type Tail } from './gear';
import type { Place } from './level';
import { Hall } from './hall';
import { Mill } from './mill';
import { BALL, BAT, BAT_Y, LOWER, type Game, type Happened } from './game';
import { OrganModel } from './organ';
import { Blocks, iron, linkShape, POWER, sign } from './pieces';
import { HITS, isMetal, type Block, type Power } from './structure';
import { Works } from './works';

/** 0 is for weak phones, 1 for phones, 2 for computers. */
export type Quality = 0 | 1 | 2;
/** What must fit on screen: the field, a strip under the bat for a thumb, and room at the top. */
const TALL = 18.8,
  WIDE = 13.8,
  HIGHEST = 16.9;

const LIGHT: Record<Place, { sky: string; ground: string; bright: number; sun: string; strong: number; fill: string }> = {
  glasshouse: { sky: '#bcd6cf', ground: '#33402a', bright: 0.85, sun: '#ffe3b4', strong: 2.9, fill: '#a9d8d0' },
  mill: { sky: '#a99a94', ground: '#4a2f1c', bright: 0.75, sun: '#ffd6a4', strong: 3.9, fill: '#8a9cc0' },
  castle: { sky: '#7f92b8', ground: '#2a1c12', bright: 0.5, sun: '#ffd9ac', strong: 2, fill: '#7fa6ff' },
  cavern: { sky: '#a9d2f5', ground: '#1c3350', bright: 0.75, sun: '#e4f1ff', strong: 2.3, fill: '#5aa4ff' },
  foundry: { sky: '#9a94a4', ground: '#7a3416', bright: 0.75, sun: '#ffe0bc', strong: 2.7, fill: '#ff8a4a' },
};

export class View {
  gl: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(30, 1, 1, 90);
  steady = false;
  /** A bold outline around the ball, and a plainer background. */
  clear = false;
  private rims: THREE.Mesh[] = [];
  private veil: THREE.Mesh;
  private composer?: EffectComposer;
  private fx: Effects;
  private blocks?: Blocks;
  private feel = new Map<Block, { shake: number; cracks: number }>();
  private flash = 0;
  private tail = new THREE.Color();
  private links: THREE.InstancedMesh;
  private balls: THREE.Mesh[] = [];
  /** What the balls wear, each with a glow behind it that shows how hot it is. */
  private skins: { o: THREE.Mesh; glow: THREE.Mesh }[] = [];
  private skin?: THREE.MeshBasicMaterial;
  private tailLook: Tail = TAILS.light();
  private bits?: Bits;
  private signs = {} as Record<Power, THREE.MeshBasicMaterial>;
  private marked: { b: Block; mesh: THREE.Mesh }[] = [];
  private falling: THREE.Mesh[] = [];
  private aim: THREE.Mesh;
  private light: THREE.PointLight;
  private bat = new THREE.Group();
  private rings: THREE.MeshBasicMaterial;
  private marks: THREE.Mesh[] = [];
  private places = new Map<Place, Garden | Mill | Hall | Cave | Works>();
  private model?: DomeModel | CraneModel | GateModel | OrganModel | FurnaceModel;
  /** For the replay: how far the camera has moved (0 to 1), and what it looks at. */
  look = { k: 0, x: 0, y: 8 };
  private sky = new THREE.HemisphereLight();
  private sun = new THREE.DirectionalLight();
  private cool = new THREE.DirectionalLight('#7fa6ff', 0.7);
  private unit = 1;
  private jolt = 0;
  private landing = false;
  private trickle = 0;
  private time = 0;
  private tugs = new Map<number, number>();
  private shade = 10.5; // how far to the sides shadows reach

  constructor(
    mount: HTMLElement,
    public quality: Quality,
  ) {
    this.gl = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFShadowMap;
    this.gl.toneMapping = THREE.ACESFilmicToneMapping;
    this.gl.toneMappingExposure = 1.05;
    mount.append(this.gl.domElement);
    const room = new THREE.PMREMGenerator(this.gl);
    this.scene.environment = room.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.22;
    room.dispose();
    this.scene.background = new THREE.Color('#07070a');
    this.fx = new Effects(quality < 2);
    this.scene.add(this.fx.group);
    this.lights();

    this.links = new THREE.InstancedMesh(linkShape, iron, 260);
    this.links.frustumCulled = false;
    this.links.castShadow = true;
    this.scene.add(this.links);

    for (let i = 0; i < 9; i++) {
      const b = new THREE.Mesh(roundShape, new THREE.MeshBasicMaterial());
      this.balls.push(b);
      const glow = new THREE.Mesh(
        new THREE.PlaneGeometry(BALL * 7, BALL * 7),
        new THREE.ShaderMaterial({
          transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uC: { value: new THREE.Color() } },
          vertexShader: 'varying vec2 vU; void main() { vU = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
          fragmentShader: 'varying vec2 vU; uniform vec3 uC; void main() { float d = max(0.0, 1.0 - length(vU)); gl_FragColor = vec4(uC * d * d, 1.0); }',
        }),
      );
      const o = new THREE.Mesh(roundShape);
      o.visible = glow.visible = false;
      this.skins.push({ o, glow });
      const rim = new THREE.Mesh(new THREE.RingGeometry(BALL * 1.3, BALL * 1.62, 32), new THREE.MeshBasicMaterial({ color: '#ffffff' })),
        edge = new THREE.Mesh(new THREE.RingGeometry(BALL * 1.62, BALL * 1.95, 32), new THREE.MeshBasicMaterial({ color: '#000000' }));
      rim.add(edge);
      rim.visible = false;
      this.rims.push(rim);
      this.scene.add(b, o, glow, rim);
    }
    for (const p of Object.keys(POWER) as Power[]) {
      const t = new THREE.CanvasTexture(sign(p));
      t.colorSpace = THREE.SRGBColorSpace;
      this.signs[p] = new THREE.MeshBasicMaterial({ map: t, transparent: true });
    }
    const disc = new THREE.PlaneGeometry(0.72, 0.72);
    for (let i = 0; i < 6; i++) {
      const g = new THREE.Mesh(disc, this.signs.three);
      g.visible = false;
      this.falling.push(g);
      this.scene.add(g);
    }
    this.veil = new THREE.Mesh(new THREE.PlaneGeometry(80, 60), new THREE.MeshBasicMaterial({ color: '#0a0c12', transparent: true, opacity: 0.62, depthWrite: false }));
    this.veil.position.set(0, 8, -1.3);
    this.veil.visible = false;
    this.scene.add(this.veil);
    this.aim = new THREE.Mesh(
      new THREE.PlaneGeometry(0.09, 7).translate(0, 3.7, 0),
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        vertexShader: 'varying vec2 vU; void main() { vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'varying vec2 vU; void main() { float a = step(0.45, fract(vU.y * 14.0)) * (1.0 - vU.y); gl_FragColor = vec4(vec3(0.5, 1.6, 2.4) * a, a); }',
      }),
    );
    this.scene.add(this.aim);
    this.light = new THREE.PointLight('#ffa552', 26, 12, 1.5);
    this.light.castShadow = quality === 2;
    this.light.shadow.mapSize.set(512, 512);
    this.light.shadow.bias = -0.01;
    this.light.shadow.radius = 4;
    this.scene.add(this.light);

    this.rings = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 2.2, 0.6) });
    this.bat.add(BATS.steel.make(this.rings));
    this.scene.add(this.bat);
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 0.5),
        new THREE.ShaderMaterial({
          transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uA: { value: 0 } },
          vertexShader: 'varying vec2 vU; void main() { vU = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
          fragmentShader: 'varying vec2 vU; uniform float uA; void main() { float d = max(0.0, 1.0 - length(vU)); gl_FragColor = vec4(vec3(0.9, 0.2, 0.06) * d * d * uA, 1.0); }',
        }),
      );
      m.visible = false;
      this.marks.push(m);
      this.scene.add(m);
    }
    this.resize();
  }

  /** Put on another bat, ball and trail. */
  wear(bat: string, ball: string, tail: string) {
    this.bat.clear();
    this.bat.add(BATS[bat].make(this.rings));
    this.skin?.dispose();
    // The light that the ball carries would bleach its own picture, so in play it is drawn without any
    const map = BALLS[ball].make?.().map;
    this.skin = map ? new THREE.MeshBasicMaterial({ map, color: '#d8d8d8' }) : undefined;
    for (const { o } of this.skins) {
      if (this.skin) o.material = this.skin;
      o.clear();
      if (BALLS[ball].ring) o.add(planetRing(BALL));
    }
    if (this.bits) this.scene.remove(this.bits.points);
    this.tailLook = TAILS[tail]();
    this.bits = this.tailLook.bits && new Bits(this.tailLook.bits);
    if (this.bits) {
      this.bits.scale.value = this.unit;
      this.scene.add(this.bits.points);
    }
  }

  // ---------- the place ----------
  private lights() {
    this.scene.add(this.sky);
    const sun = this.sun;
    sun.position.set(-7, 24, 17);
    sun.target.position.set(0, 7, 0);
    sun.castShadow = true;
    const size = this.quality === 2 ? 2048 : 1024;
    if (this.quality === 2) this.shade = 19;
    sun.shadow.mapSize.set(size, size);
    Object.assign(sun.shadow.camera, { left: -this.shade, right: this.shade, top: 13, bottom: -13, near: 4, far: 60 });
    sun.shadow.normalBias = 0.03;
    sun.shadow.bias = -0.0006;
    const cool = this.cool;
    cool.position.set(9, 6, 12);
    this.scene.add(sun, sun.target, cool);
  }
  /** Go to the place a level is in. */
  private world(place: Place) {
    if (!this.places.has(place)) this.places.set(place, new { glasshouse: Garden, mill: Mill, castle: Hall, cavern: Cave, foundry: Works }[place](this.quality < 2));
    return this.places.get(place)!;
  }
  /** Build a world and get its materials and pictures ready before it is needed, so that it can appear without a hitch. */
  async prepare(place: Place) {
    const { group } = this.world(place);
    if (group.parent) return;
    const seen = group.visible;
    group.visible = true;
    try {
      // Compiled for the light of the scene as it will be: its own lamps, and none of the world on screen
      const now = [...this.places.values()].filter((p) => p.group !== group && p.group.visible);
      for (const p of now) p.group.visible = false;
      this.scene.add(group);
      const done = this.compile();
      this.scene.remove(group);
      for (const p of now) p.group.visible = true;
      await done;
      // One picture at a time
      const maps = new Set<THREE.Texture>();
      group.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        for (const m of [o.material].flat()) for (const q of Object.values(m)) if (q instanceof THREE.Texture) maps.add(q);
      });
      for (const q of maps) {
        this.gl.initTexture(q);
        await new Promise((r) => setTimeout(r, 30));
      }
    } finally {
      if (!group.parent) group.visible = seen;
    }
  }
  /** Shaders for the glow's own buffer differ from those for the screen, so compile for the one that is drawn to. */
  private compile() {
    const was = this.gl.getRenderTarget();
    if (this.composer) this.gl.setRenderTarget(this.composer.readBuffer);
    const done = this.gl.compileAsync(this.scene, this.camera);
    this.gl.setRenderTarget(was);
    return done;
  }
  private go(place: Place) {
    this.world(place);
    for (const [name, p] of this.places) {
      if (!p.group.parent) this.scene.add(p.group);
      p.group.visible = name === place;
    }
    const l = LIGHT[place];
    this.sky.color.set(l.sky);
    this.sky.groundColor.set(l.ground);
    this.sky.intensity = l.bright;
    this.sun.color.set(l.sun);
    this.sun.intensity = l.strong;
    this.cool.color.set(l.fill);
  }

  // ---------- size ----------
  resize() {
    const w = innerWidth,
      h = innerHeight;
    this.gl.setPixelRatio(Math.min(devicePixelRatio, [1.25, 2, 2][this.quality]));
    this.gl.setSize(w, h);
    const tall = Math.max(TALL, (WIDE * h) / w),
      far = tall / 2 / Math.tan((this.camera.fov * Math.PI) / 360);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    // On tall phones most of the extra room goes under the bat, for the thumb
    const y = HIGHEST + (tall - TALL) * 0.3 - tall / 2;
    this.camera.userData = { y, far };
    this.camera.position.set(0, y, far);
    const px = this.gl.getPixelRatio();
    this.unit = (h * px) / 2 / Math.tan((this.camera.fov * Math.PI) / 360);
    this.fx.resize(this.unit);
    if (this.bits) this.bits.scale.value = this.unit;
    if (this.quality === 0) return;
    if (!this.composer) {
      this.composer = new EffectComposer(this.gl, new THREE.WebGLRenderTarget(w * px, h * px, { type: THREE.HalfFloatType, samples: 4 }));
      this.composer.setPixelRatio(1);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.composer.addPass(new UnrealBloomPass(new THREE.Vector2((w * px) / 2, (h * px) / 2), 0.36, 0.42, 1));
      this.composer.addPass(new OutputPass());
    }
    this.composer.setSize(w * px, h * px);
  }
  /** Too slow: draw less. */
  ease() {
    if (this.quality === 0) return;
    if (this.quality === 2) {
      this.light.castShadow = false;
      this.quality = 1;
    } else {
      this.quality = 0;
      this.composer = undefined;
    }
    this.resize();
  }
  /** Which place on the field is under this point of the screen? */
  across(px: number) {
    const half = this.camera.userData.far * Math.tan((this.camera.fov * Math.PI) / 360) * this.camera.aspect;
    return ((px / innerWidth) * 2 - 1) * half;
  }
  /** Where on the screen is this place? */
  spot(x: number, y: number) {
    const v = new THREE.Vector3(x, y, 0.5).project(this.camera);
    return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight];
  }

  // ---------- the game ----------
  start(game: Game, place: Place) {
    this.go(place);
    // The new blocks first: what they share with the old ones doesn't have to be prepared again
    const old = this.blocks;
    this.blocks = new Blocks(game.blocks);
    this.scene.add(this.blocks.group);
    if (old) {
      this.scene.remove(old.group);
      old.dispose();
    }
    if (this.model) {
      this.scene.remove(this.model.group);
      this.model.dispose();
    }
    this.model = game.boss instanceof Crane ? new CraneModel(game.blocks, game.boss) : game.boss instanceof Gatehouse ? new GateModel(game.blocks, game.boss) : game.boss instanceof Organ ? new OrganModel(game.blocks, game.boss) : game.boss instanceof Furnace ? new FurnaceModel(game.blocks, game.boss) : game.boss && new DomeModel(game.blocks);
    if (this.model) this.scene.add(this.model.group);
    this.look.k = 0;
    this.tugs.clear();
    this.feel = new Map(game.blocks.map((b) => [b, { shake: 0, cracks: 0 }]));
    for (const m of this.marked) this.scene.remove(m.mesh);
    this.marked = game.blocks
      .filter((b) => b.gift)
      .map((b) => {
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.41, 0.41), this.signs[b.gift!]);
        this.scene.add(mesh);
        return { b, mesh };
      });
  }

  show(list: Happened[], game: Game) {
    for (const h of list)
      switch (h.t) {
        case 'hit': {
          if (h.kind === 'chain') this.fx.spark(h.x, h.y, h.nx, h.ny, 22);
          else {
            const wood = h.kind === 'wood' || h.kind === 'post' || h.kind === 'beam',
              metal = isMetal(h.kind, h.block),
              clear = h.kind === 'glass' || h.kind === 'ice' || metal;
            this.fx.spark(h.x, h.y, h.nx, h.ny, metal ? 24 : wood || clear ? 4 : 10);
            if (!clear) this.fx.puff(h.x, h.y, wood ? 1 : 2, 0.3, 0.5);
          }
          // Everything near trembles, and what carries a lot trembles most
          for (const [b, s] of this.feel) if (Math.hypot(b.x - h.x, b.y - h.y) < (b.set ? 1.1 : 3.2)) s.shake = Math.max(s.shake, 0.3 + b.carries * 0.09);
          for (const c of game.chains) this.tugs.set(c.id, Math.max(this.tugs.get(c.id) ?? 0, 0.3 + c.carries * 0.06));
          break;
        }
        case 'break': {
          const b = h.block;
          if (h.burnt) for (let i = 0; i < 7; i++) this.fx.flame(b.x, b.y, b.w, 1.3);
          this.fx.shatter(b.part === 'mirror' ? 'glass' : isMetal(b.kind, b) ? 'steel' : b.part === 'shot' || b.part === 'tower' || b.part === 'foot' || b.part === 'slice' ? 'stone' : b.kind === 'ledge' ? 'wood' : b.kind, b.x, b.y, b.w, b.h, b.a, b.vx, b.vy, h.speed);
          break;
        }
        case 'cut': {
          const [x, y] = hook(h.chain);
          this.fx.chain(h.chain.x, h.chain.y, x, y, Math.min(26, Math.round(h.chain.length / 0.2)));
          this.fx.spark(h.x, h.y, 0, 0.5, 30);
          break;
        }
        case 'loose':
          for (const s of this.feel.values()) s.shake = Math.max(s.shake, Math.min(1, h.count * 0.08));
          break;
        case 'streak':
          if (h.count % 10 === 0) {
            this.fx.ring(h.x, h.y, h.count);
            this.flash = 1;
            this.jolt = Math.min(1, this.jolt + 0.45);
          }
          break;
        case 'land':
          this.fx.puff(h.x, h.y, h.force > 6 ? 3 : 1, 0.5 + Math.min(0.8, h.force * 0.06), 0.55);
          this.jolt = Math.min(1, this.jolt + h.force * 0.02);
          break;
        case 'wall':
          this.fx.spark(h.x, h.y, -Math.sign(h.x), 0, 4);
          break;
        case 'bat':
          this.fx.spark(h.x, BAT_Y + 0.3, 0, 1, 8);
          break;
        case 'crack':
          this.fx.spark(h.x, h.y, 0, 0, 45);
          this.fx.ring(h.x, h.y, 2);
          this.jolt = Math.min(1, this.jolt + 0.35);
          this.flash = 0.7;
          break;
        case 'rib':
          this.fx.ring(h.x, h.y, 30);
          this.fx.spark(h.x, h.y, 0, 0, 60);
          this.flash = this.jolt = 1;
          break;
        case 'shot':
          if (this.model instanceof GateModel) this.model.kick(h.x);
          this.fx.puff(h.x, h.y, 5, 0.6, 0.7);
          this.fx.spark(h.x, h.y, 0, -1, 26);
          this.jolt = Math.min(1, this.jolt + 0.3);
          break;
        case 'slam':
          this.fx.ring(h.x, h.y, 20);
          this.fx.spark(h.x, h.y, 0, 1, 70);
          this.fx.puff(h.x, h.y, 8, 1, 0.8);
          this.flash = this.jolt = 1;
          break;
        case 'blast':
          this.fx.blast(h.x, h.y);
          this.flash = 1;
          this.jolt = Math.min(1, this.jolt + 0.5);
          break;
        case 'power':
          this.fx.ring(h.x, BAT_Y + 0.3, 4);
          break;
        case 'stun':
          this.fx.spark(h.x, BAT_Y + 0.3, 0, 1, 40);
          this.jolt = 1;
          break;
      }
  }

  draw(game: Game, dt: number) {
    this.time += dt;
    const t = this.time,
      m = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      v = new THREE.Vector3(),
      one = new THREE.Vector3(1, 1, 1),
      e = new THREE.Euler(),
      tint = new THREE.Color();
    // In the tower a new wall comes down on chains, and sways to a stop
    const k = game.lowering / LOWER,
      drop = k > 0 ? k * k * 13 : 0;
    if (drop && this.blocks) this.landing = true;
    else if (this.landing) {
      this.landing = false;
      this.jolt = Math.min(1, this.jolt + 0.6);
      for (let i = -2; i <= 2; i++) this.fx.puff(i * 2.7, 14.3, 3, 0.7, 0.7);
    }
    if (this.blocks) this.blocks.group.position.y = drop;
    this.links.position.y = drop;
    this.blocks?.draw((b) => {
      const s = this.feel.get(b)!;
      s.shake = Math.max(0, s.shake - dt * 1.6);
      const k = b.state === 'up' && !this.steady ? s.shake * s.shake * 0.035 : 0,
        hurt = b.kind === 'ledge' ? 0 : 1 - b.hp / HITS[b.kind],
        strain = b.set || b.state === 'fall' || b.carries < 3 ? 0 : Math.min(0.62, 0.2 + b.carries * 0.05),
        to = Math.max(hurt > 0 ? 0.35 + hurt * 0.6 : 0, strain, s.cracks);
      s.cracks += (to - s.cracks) * Math.min(1, dt * 14);
      if (b.burn && Math.random() < dt * 26) this.fx.flame(b.x, b.y, b.w);
      return { burn: b.burn ? 0.16 + Math.sin(t * 40 + b.id) * 0.06 : 0, x: Math.sin(t * 71 + b.id) * k, y: Math.sin(t * 83 + b.id * 2) * k * 0.6, a: Math.sin(t * 77 + b.id * 3) * k * 0.4, cracks: s.cracks };
    });

    this.model?.draw(t, (b) => {
      const s = this.feel.get(b)!;
      s.shake = Math.max(0, s.shake - dt * 1.6);
      return this.steady ? 0 : s.shake * s.shake;
    });

    // The crane builds logs into its tower, and ice grows on the organ: a puff, and the block is whole again
    if (game.boss instanceof Crane || game.boss instanceof Organ)
      for (const b of game.boss.fresh.splice(0)) {
        this.feel.set(b, { shake: 0.8, cracks: 0 });
        this.fx.puff(b.x, b.y, 4, 0.5, 0.6);
      }

    let n = 0;
    for (const c of game.chains) {
      const tug = Math.max(0, (this.tugs.get(c.id) ?? 0) - dt * 0.8);
      this.tugs.set(c.id, tug);
      if (c.state !== 'up') continue;
      // A chain under heavy load is stretched, rusty and never quite still
      const load = c.carries < 3 ? 0 : Math.min(1, 0.35 + c.carries * 0.05);
      tint.setRGB(1 + load * 1.5, 1 - load * 0.1, 1 - load * 0.55);
      const [x, y] = hook(c),
        d = Math.hypot(x - c.x, y - c.y),
        count = Math.round(d / 0.2),
        lean = Math.atan2(x - c.x, c.y - y);
      for (let i = 0; i < count && n < 260; i++) {
        const k = (i + 0.5) / count,
          sway = this.steady ? 0 : Math.sin(k * Math.PI) * (Math.sin(t * 46 + c.id) * tug * 0.09 + Math.sin(t * 31 + c.id * 2) * load * 0.012);
        q.setFromEuler(e.set(0, i % 2 ? 1.35 : 0.25, lean, 'ZYX'));
        this.links.setColorAt(n, tint);
        this.links.setMatrixAt(n++, m.compose(v.set(c.x + (x - c.x) * k + sway, c.y + (y - c.y) * k, 0), q, one));
      }
    }
    this.links.count = n;
    this.links.instanceMatrix.needsUpdate = true;
    if (this.links.instanceColor) this.links.instanceColor.needsUpdate = true;

    // Dust trickles out of whatever is under the most strain
    this.trickle -= dt;
    if (this.trickle < 0 && game.phase !== 'over') {
      this.trickle = 0.14 + Math.random() * 0.3;
      const weak = game.blocks.filter((b) => b.state === 'up' && b.kind !== 'ledge' && b.carries >= 4);
      const b = weak[Math.floor(Math.random() * weak.length)];
      if (b) this.fx.trickle(b.x + (Math.random() - 0.5) * b.w, b.y - b.h / 2);
      const c = game.chains.filter((i) => i.state === 'up' && i.carries >= 4);
      const l = c[Math.floor(Math.random() * c.length)];
      if (l) this.fx.trickle(l.x, l.y);
    }

    const live = game.phase === 'play' || game.phase === 'ready',
      lead = game.balls.reduce((a, b) => (b.heat > a.heat ? b : a)),
      heat = lead.heat,
      fire = game.power.fire > 0,
      iron = game.power.plough > 0,
      blast = game.power.blast > 0;
    this.flash = Math.max(0, this.flash - dt * 3.5);
    this.veil.visible = this.clear;
    this.balls.forEach((m, i) => {
      const o = game.balls[i];
      m.visible = live && !!o;
      // A power-up has to be seen, so it takes the place of what the ball wears
      const { o: skin, glow } = this.skins[i],
        worn = m.visible && !!this.skin && !iron && !fire && !blast;
      skin.visible = glow.visible = worn;
      this.rims[i].visible = this.clear && m.visible;
      if (o) this.rims[i].position.set(o.x, o.y, 0.35);
      if (!m.visible) return;
      if (worn) {
        m.visible = false;
        const big = 1.25 + (o === lead ? this.flash * 0.35 : 0);
        skin.position.set(o.x, o.y, 0.1);
        skin.scale.setScalar(big);
        skin.rotation.x -= o.vy * dt * 0.6;
        skin.rotation.y += o.vx * dt * 0.6;
        glow.position.set(o.x, o.y, -0.25);
        glow.scale.setScalar(1 + o.heat * 0.7);
        (glow.material as THREE.ShaderMaterial).uniforms.uC.value.setRGB(0.55 + o.heat * 1.5, 0.28 + o.heat * 0.9, 0.1 + o.heat * 0.5).multiplyScalar(game.phase === 'ready' ? 0.5 : 1);
      }
      m.position.set(o.x, o.y, 0);
      const c = (m.material as THREE.MeshBasicMaterial).color;
      // The longer the streak, the hotter the ball: from orange to white. Power-ups change its color.
      if (iron) c.setRGB(1.5 + o.heat * 2, 1.8 + o.heat * 2, 2.3 + o.heat * 2);
      else if (fire) c.setRGB(8, 2 + o.heat * 2, 0.3 + o.heat);
      else if (blast) c.setRGB(7, 1.2 + Math.sin(t * 20) * 0.8, 1.8);
      else c.setRGB(6 + o.heat, 3.8 + o.heat * 2.6, 1.7 + o.heat * 4);
      if (game.phase === 'ready') c.multiplyScalar(0.4);
      m.scale.setScalar((iron ? 1.3 : 1) + (o === lead ? this.flash * 0.35 : 0));
      if (game.phase !== 'play') return;
      if (fire && Math.random() < dt * 40) this.fx.flame(o.x, o.y, 0.2, 0.8);
      if (o.heat > 0.3 && Math.random() < dt * o.heat * 45) this.fx.spark(o.x, o.y, -o.vx * 0.03, -o.vy * 0.03, 1);
    });
    this.light.position.set(lead.x, lead.y, 1.7);
    this.light.color.setRGB(iron ? 0.75 : 1, iron ? 0.85 : fire ? 0.45 : 0.65 + heat * 0.25, iron ? 1 : fire ? 0.12 : 0.32 + heat * 0.45);
    this.light.intensity = live ? (game.phase === 'ready' ? 2.5 : 22 + heat * 5 + this.flash * 22) + Math.sin(t * 23) * 1.5 : Math.max(0, this.light.intensity - dt * 80);
    const held = game.balls.find((b) => b.held);
    this.aim.visible = !!held;
    if (held) {
      this.aim.position.set(held.x, held.y, 0.3);
      this.aim.rotation.z = -game.aim;
    }
    for (const { b, mesh } of this.marked) {
      mesh.visible = b.state === 'up';
      mesh.position.set(b.x, b.y + drop, 0.56);
      mesh.scale.setScalar(1 + Math.sin(t * 3 + b.id) * 0.05);
    }
    this.falling.forEach((m, i) => {
      const g = game.gifts[i];
      m.visible = !!g;
      if (!g) return;
      m.material = this.signs[g.power];
      m.position.set(g.x, g.y, 0.9);
      m.rotation.z = Math.sin(t * 4 + g.x) * 0.25;
    });
    this.bat.position.set(game.bat.x, BAT_Y, 0);
    this.bat.rotation.z = -game.bat.v * 0.006;
    const dead = game.bat.stun > 0;
    if (dead) {
      this.bat.position.x += Math.sin(t * 90) * 0.03;
      if (Math.random() < dt * 30) this.fx.spark(game.bat.x + (Math.random() - 0.5) * 1.6, BAT_Y + 0.2, 0, 0.7, 2);
    }
    this.rings.color.setRGB(...((dead ? [0.3, 0.1, 0.05] : game.power.magnet > 0 ? [0.6, 2.4, 5] : [5, 2.2, 0.6]) as [number, number, number]));

    const soon = game.landing();
    this.marks.forEach((k, i) => {
      const s = soon[i];
      k.visible = !!s;
      if (!s) return;
      const near = 1 - s.in / 0.6;
      k.position.set(s.x, BAT_Y, 0.4);
      k.scale.set(Math.min(2, s.w * 1.6), 1, 1);
      (k.material as THREE.ShaderMaterial).uniforms.uA.value = 0.3 + near * 1.2;
    });

    for (const p of this.places.values()) if (p.group.visible) p.step(t, this.unit, this.steady);
    this.tail.setRGB(...((iron ? [0.5, 0.7, 1.1] : fire ? [2.8, 0.55, 0.05] : blast ? [2.4, 0.4, 0.7] : [2.4, 1.1, 0.35]) as [number, number, number]));
    const power = iron || fire || blast,
      flying = game.phase === 'play' ? game.balls.filter((b) => !b.held) : [];
    if (!power) this.tail.multiplyScalar(this.tailLook.dim ?? 1);
    this.fx.step(dt, flying, { x: game.bat.x, top: BAT_Y + BAT.thick, half: BAT.half }, this.tail, power ? 0 : this.tailLook.ribbon);
    this.bits?.step(dt, power ? [] : flying);

    this.jolt = Math.max(0, this.jolt - dt * 2.6);
    const j = this.steady ? 0 : this.jolt * this.jolt * 0.11,
      home = this.camera.userData;
    this.camera.position.set(Math.sin(t * 61) * j, home.y + Math.sin(t * 73) * j, home.far);
    this.camera.quaternion.identity();
    if (this.look.k > 0) {
      // The replay: closer, from below and from the side
      const { k, x, y } = this.look,
        from = this.camera.position.clone(),
        side = x > 0 ? -1 : 1,
        straight = this.camera.quaternion.clone();
      this.camera.position.set(x * 0.5 + side * home.far * 0.2, y - home.far * 0.13, home.far * 0.62);
      this.camera.lookAt(x * 0.7, y, 0);
      this.camera.quaternion.copy(straight.slerp(this.camera.quaternion, k));
      this.camera.position.lerpVectors(from, this.camera.position.clone(), k);
    }
    if (this.composer) this.composer.render(dt);
    else this.gl.render(this.scene, this.camera);
  }
  /** Get every shader ready, so nothing stutters the first time it is seen. */
  warm(game: Game) {
    this.fx.shatter('wood', 0, -20, 1, 1, 0, 0, 0, 1);
    this.fx.shatter('ice', 0, -20, 1, 1, 0, 0, 0, 1);
    this.fx.blast(0, -20);
    this.fx.shatter('stone', 0, -20, 1, 1, 0, 0, 0, 1);
    this.fx.chain(0, -20, 0, -21, 3);
    this.fx.spark(0, -20, 0, 1, 3);
    void this.compile();
    this.draw(game, 0.001);
  }
}
