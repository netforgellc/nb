// Everything you see. It reads the game and never changes it.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { Effects } from './effects';
import { HALF, hook } from './fall';
import { Crane } from './boss';
import { CraneModel } from './crane';
import { DomeModel } from './dome';
import { Garden } from './garden';
import type { Place } from './level';
import { Mill } from './mill';
import { BALL, BAT, BAT_Y, TOP, type Game, type Happened } from './game';
import { Blocks, iron, linkShape, noise, POWER, sign, tex } from './pieces';
import { HITS, isMetal, type Block, type Power } from './structure';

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
};

export class View {
  gl: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(30, 1, 1, 90);
  steady = false;
  private composer?: EffectComposer;
  private fx: Effects;
  private blocks?: Blocks;
  private feel = new Map<Block, { shake: number; cracks: number }>();
  private flash = 0;
  private tail = new THREE.Color();
  private links: THREE.InstancedMesh;
  private balls: THREE.Mesh[] = [];
  private signs = {} as Record<Power, THREE.MeshBasicMaterial>;
  private marked: { b: Block; mesh: THREE.Mesh }[] = [];
  private falling: THREE.Mesh[] = [];
  private aim: THREE.Mesh;
  private light: THREE.PointLight;
  private bat = new THREE.Group();
  private rings: THREE.MeshBasicMaterial;
  private marks: THREE.Mesh[] = [];
  private flames: THREE.Mesh[] = [];
  private torches: THREE.PointLight[] = [];
  private castle = new THREE.Group();
  private places = new Map<Place, Garden | Mill>();
  private model?: DomeModel | CraneModel;
  /** For the replay: how far the camera has moved (0 to 1), and what it looks at. */
  look = { k: 0, x: 0, y: 8 };
  private sky = new THREE.HemisphereLight();
  private sun = new THREE.DirectionalLight();
  private cool = new THREE.DirectionalLight('#7fa6ff', 0.7);
  private unit = 1;
  private jolt = 0;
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
    this.hall();
    this.scene.add(this.castle);
    this.lights();

    this.links = new THREE.InstancedMesh(linkShape, iron, 260);
    this.links.frustumCulled = false;
    this.links.castShadow = true;
    this.scene.add(this.links);

    const round = new THREE.SphereGeometry(BALL, 24, 16);
    for (let i = 0; i < 9; i++) {
      const b = new THREE.Mesh(round, new THREE.MeshBasicMaterial());
      this.balls.push(b);
      this.scene.add(b);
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
    const steel = new THREE.MeshStandardMaterial({ color: '#8d949c', roughness: 0.38, metalness: 0.9, envMapIntensity: 2.4 });
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(BAT.thick * 0.82, BAT.thick * 0.82, BAT.half * 2 - 0.4, 28), steel);
    rod.rotation.z = Math.PI / 2;
    this.bat.add(rod);
    for (const s of [-1, 1]) {
      const cap = new THREE.Mesh(new THREE.CapsuleGeometry(BAT.thick, 0.2, 10, 28), steel);
      cap.rotation.z = Math.PI / 2;
      cap.position.x = s * (BAT.half - 0.3);
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(BAT.thick * 0.9, BAT.thick * 0.9, 0.08, 28), this.rings);
      ring.rotation.z = Math.PI / 2;
      ring.position.x = s * (BAT.half - 0.62);
      this.bat.add(cap, ring);
    }
    this.bat.traverse((o) => (o.castShadow = true));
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

  // ---------- the place ----------
  private hall() {
    const wallTex = [tex.wall, tex.wallN].map((t) => {
      const c = t.clone();
      c.repeat.set(5, 4);
      return c;
    });
    const back = new THREE.Mesh(
      new THREE.PlaneGeometry(56, 40),
      new THREE.MeshStandardMaterial({ map: wallTex[0], normalMap: wallTex[1], roughness: 1, color: '#6f675f', envMapIntensity: 0.3 }),
    );
    back.position.set(0, 8, -7);
    back.receiveShadow = true;
    this.castle.add(back);

    // Tall windows with moonlight, and the shafts that fall through them
    const arch = (w: number, h: number) => {
      const s = new THREE.Shape();
      s.moveTo(-w, 0);
      s.lineTo(-w, h);
      s.quadraticCurveTo(-w * 0.9, h + w * 1.3, 0, h + w * 1.9);
      s.quadraticCurveTo(w * 0.9, h + w * 1.3, w, h);
      s.lineTo(w, 0);
      return s;
    };
    const night = new THREE.ShaderMaterial({
      vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 vP;
        void main() {
          vec2 c = abs(fract(vec2((vP.x + vP.y) * 1.9, (vP.x - vP.y) * 1.9)) - 0.5);
          float lead = smoothstep(0.42, 0.47, max(c.x, c.y));
          vec3 sky = mix(vec3(0.008, 0.015, 0.03), vec3(0.028, 0.05, 0.092), smoothstep(0.0, 7.0, vP.y));
          gl_FragColor = vec4(sky * (1.0 - 0.85 * lead), 1.0);
        }`,
    });
    const frame = new THREE.MeshStandardMaterial({ map: tex.stone, normalMap: tex.stoneN, color: '#4a443e', roughness: 1 });
    const shaft = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 vU; void main() { vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 vU;
        void main() { float side = smoothstep(0.0, 0.35, vU.x) * smoothstep(1.0, 0.65, vU.x);
        gl_FragColor = vec4(vec3(0.16, 0.24, 0.42) * side * vU.y * (1.0 - smoothstep(0.75, 1.0, vU.y)) * 0.2, 1.0); }`.replace('smoothstep(1.0, 0.65, vU.x)', '(1.0 - smoothstep(0.65, 1.0, vU.x))'),
    });
    for (const x of [-12.75, -4.4, 0, 4.4, 12.75]) {
      const pane = new THREE.Mesh(new THREE.ShapeGeometry(arch(1.25, 6.6), 16), night);
      pane.position.set(x, 5, -6.9);
      const hole = arch(1.65, 6.75);
      hole.holes.push(arch(1.25, 6.6));
      const edge = new THREE.Mesh(new THREE.ExtrudeGeometry(hole, { depth: 0.7, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2, curveSegments: 14 }), frame);
      edge.position.set(x, 4.95, -7);
      edge.receiveShadow = true;
      const beam = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 17), shaft);
      beam.position.set(x + 1.6, 5, -4.6);
      beam.rotation.z = 0.2;
      this.castle.add(pane, edge, beam);
    }

    // The side walls, built from big stones, and more pillars further out for wide screens
    const stones = new THREE.MeshStandardMaterial({ map: tex.stone, normalMap: tex.stoneN, normalScale: new THREE.Vector2(1.3, 1.3), roughness: 1 });
    const all: { m: THREE.Matrix4; c: THREE.Color }[] = [];
    for (const [x, z, w, d] of [[HALF + 0.9, -0.6, 1.8, 3.4], [-HALF - 0.9, -0.6, 1.8, 3.4], [15.3, -5.4, 2.4, 2], [-15.3, -5.4, 2.4, 2]]) {
      let y = -7,
        k = Math.round(x * 7);
      while (y < 23) {
        const h = 0.95 + noise(k) * 0.6,
          out = (noise(k + 50) - 0.5) * 0.08;
        all.push({
          m: new THREE.Matrix4().compose(new THREE.Vector3(x + Math.sign(x) * Math.abs(out), y + h / 2, z + out), new THREE.Quaternion(), new THREE.Vector3(w, h - 0.05, d)),
          c: new THREE.Color('#665c50').multiplyScalar(0.75 + noise(k + 9) * 0.5),
        });
        y += h;
        k++;
      }
    }
    const brick = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1, 1, 1, 1), stones, all.length);
    all.forEach((a, i) => {
      brick.setMatrixAt(i, a.m);
      brick.setColorAt(i, a.c);
    });
    brick.castShadow = brick.receiveShadow = true;
    this.castle.add(brick);

    // The beam that the chains hang from
    const top = new THREE.Mesh(new THREE.BoxGeometry(HALF * 2, 0.5, 1.1), new THREE.MeshStandardMaterial({ map: tex.wood, normalMap: tex.woodN, color: '#7a5236', roughness: 0.8 }));
    top.position.set(0, TOP + 0.25, 0);
    top.castShadow = top.receiveShadow = true;
    this.castle.add(top);

    // Torches
    const flame = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uT: { value: 0 } },
      vertexShader: 'varying vec2 vU; void main() { vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 vU; uniform float uT;
        void main() {
          float y = vU.y, x = (vU.x - 0.5) * 2.0;
          x += sin(y * 9.0 - uT * 11.0) * 0.16 * y + sin(y * 17.0 - uT * 17.0) * 0.07 * y;
          float w = 0.55 * sqrt(max(0.0, y * 1.4)) * pow(max(0.0, 1.0 - y), 0.8) * 1.5;
          float f = (1.0 - smoothstep(w * 0.35, w + 0.02, abs(x))) * step(0.02, w);
          gl_FragColor = vec4(mix(vec3(3.4, 1.0, 0.16), vec3(5.0, 2.9, 0.9), f * (1.0 - y)) * f, f);
        }`,
    });
    // None behind the field, where a flame could be taken for the ball
    for (const x of [-11.4, 11.4]) {
      const f = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.5), flame);
      f.position.set(x, 6.9, -5.9);
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.1, 0.5, 12), iron);
      cup.position.set(x, 6.05, -6.1);
      this.flames.push(f);
      this.castle.add(f, cup);
      const l = new THREE.PointLight('#ff8a3a', 60, 15, 1.7);
      l.position.set(x, 7.2, -4.9);
      this.torches.push(l);
      this.castle.add(l);
    }
  }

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
    const warm = new THREE.PointLight('#ff8a3a', 34, 16, 1.7);
    warm.position.set(0, 6, -3.5);
    this.castle.add(warm);
    this.scene.add(sun, sun.target, cool);
  }
  /** Go to the place a level is in. */
  private go(place: Place) {
    if (place === 'glasshouse' && !this.places.has(place)) this.places.set(place, new Garden(this.quality < 2));
    if (place === 'mill' && !this.places.has(place)) this.places.set(place, new Mill(this.quality < 2));
    this.castle.visible = place === 'castle';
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
    if (this.blocks) {
      this.scene.remove(this.blocks.group);
      this.blocks.dispose();
    }
    if (this.model) {
      this.scene.remove(this.model.group);
      this.model.dispose();
    }
    this.model = game.boss instanceof Crane ? new CraneModel(game.blocks, game.boss) : game.boss && new DomeModel(game.blocks);
    if (this.model) this.scene.add(this.model.group);
    this.look.k = 0;
    this.tugs.clear();
    this.feel = new Map(game.blocks.map((b) => [b, { shake: 0, cracks: 0 }]));
    this.blocks = new Blocks(game.blocks);
    this.scene.add(this.blocks.group);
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
          this.fx.shatter(b.part === 'mirror' ? 'glass' : isMetal(b.kind, b) ? 'steel' : b.kind === 'ledge' ? 'wood' : b.kind, b.x, b.y, b.w, b.h, b.a, b.vx, b.vy, h.speed);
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

    // The crane builds logs into its tower: a puff of dust, and the block is whole again
    if (game.boss instanceof Crane)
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
    this.balls.forEach((m, i) => {
      const o = game.balls[i];
      m.visible = live && !!o;
      if (!m.visible) return;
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
      mesh.position.set(b.x, b.y, 0.56);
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
    this.torches.forEach((l, i) => (l.intensity = 52 + Math.sin(t * 9 + i * 4) * 6 + Math.sin(t * 23 + i) * 4));
    ((this.flames[0].material as THREE.ShaderMaterial).uniforms.uT as { value: number }).value = t;
    this.tail.setRGB(...((iron ? [0.5, 0.7, 1.1] : fire ? [2.8, 0.55, 0.05] : blast ? [2.4, 0.4, 0.7] : [2.4, 1.1, 0.35]) as [number, number, number]));
    this.fx.step(dt, game.phase === 'play' ? game.balls.filter((b) => !b.held) : [], { x: game.bat.x, top: BAT_Y + BAT.thick, half: BAT.half }, this.tail);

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
    this.gl.compile(this.scene, this.camera);
    this.draw(game, 0.001);
  }
}
