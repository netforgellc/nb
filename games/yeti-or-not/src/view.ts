// Draws the simulation. World axes: x across the slope, y up, z downhill.
import * as THREE from 'three';
import type { Person } from './crowd';
import { CELL, ice, Mountain, rng, SIGN_SIDE, SIGNS, ZONE, type Kind, type Obstacle } from './mountain';
import { beginnerShape, bird, boarderShape, flat, footprint, makeDog, makeFaller, makeSkier, makeYeti, model, shapes, stand, toy, type Dog, type Skier, type Wear } from './models';
import { Ragdoll } from './ragdoll';
import { Ending, type EndingName } from './endings';
import type { Clip } from './sound';
import { copyMood, drift, moodAt, type Mood } from './mood';
import type { Sim } from './sim';
import { behind, Camp, CATCH, makeChair, SIGN_FONT, type Name } from './camp';

const TRACK = 500;
const PUFFS = 280;
/** The snow picture covers this many metres, and must divide CELL. */
const SNOW = 10;
/** Which models stand for each kind of obstacle. */
const LOOKS: Record<Kind, string[]> = { tree: ['tree_0', 'tree_1', 'tree_2'], sapling: ['sapling'], rock: ['rock_0', 'rock_1'],
  house: ['house_0', 'house_1', 'house_2'], fence: ['fence'], lamp: ['lamp'], flag: ['flag_0', 'flag_1'], snowman: ['snowman'],
  hut: ['hut'], block: ['block'], column: ['column_0', 'column_1'], wall: ['wall_0', 'wall_1'], spire: ['spire_0', 'spire_1'],
};
const ROOM: Partial<Record<Kind, number>> = { tree: 500, sapling: 250, rock: 200 };
/** Pools of light on the snow at night, and how many chairs hang on a lift. */
const POOLS = 80;
const CHAIRS = 8;
const ease = (dt: number, rate: number) => 1 - Math.exp(-rate * dt);

/** Faint clumps and dimples. On plain white snow nothing seems to move, however fast you go. */
export function snowPicture(): THREE.Texture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, size, size);
  const random = rng(3);
  const blob = (x: number, y: number, r: number, color: string) => {
    // Drawn on both sides of each edge, so the repeats don't show a seam.
    for (const dx of [-size, 0, size])
      for (const dy of [-size, 0, size]) {
        g.fillStyle = color;
        g.beginPath();
        g.ellipse(x + dx, y + dy, r, r * 0.55, 0, 0, 7);
        g.fill();
      }
  };
  for (let i = 0; i < 95; i++) {
    const [x, y, r] = [random() * size, random() * size, 2 + random() ** 3 * 13];
    blob(x, y, r, `rgba(120,155,215,${0.16 + random() * 0.2})`);
    blob(x - r * 0.15, y + r * 0.35, r * 0.9, '#fff');
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Cracks and scratches for the frozen lake. */
function icePicture(): THREE.Texture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.fillStyle = '#404040';
  g.fillRect(0, 0, size, size);
  const random = rng(12);
  const line = (x: number, y: number, a: number, long: number, wide: number) => {
    const pts: [number, number][] = [[x, y]];
    for (let i = 0; i < long; i++) {
      a += (random() - 0.5) * 0.9;
      pts.push([(x += Math.cos(a) * 16), (y += Math.sin(a) * 16)]);
      if (wide > 1.2 && random() < 0.22) line(x, y, a + (random() < 0.5 ? 0.9 : -0.9), long * 0.5, wide * 0.55);
    }
    g.strokeStyle = `rgba(255,255,255,${0.35 + wide * 0.16})`;
    g.lineWidth = wide;
    for (const dx of [-size, 0, size])
      for (const dy of [-size, 0, size]) {
        g.beginPath();
        pts.forEach(([px, py]) => g.lineTo(px + dx, py + dy));
        g.stroke();
      }
  };
  for (let i = 0; i < 7; i++) line(random() * size, random() * size, random() * 6.28, 14, 3.2);
  for (let i = 0; i < 40; i++) line(random() * size, random() * size, random() * 6.28, 2, 0.9);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** A soft round spot, bright in the middle. */
function spotPicture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const f = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (let i = 0; i <= 10; i++) {
    const v = Math.round(255 * (1 - i / 10) ** 2.2);
    f.addColorStop(i / 10, `rgb(${v},${v},${v})`);
  }
  g.fillStyle = f;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/** Snow that turns to ice where the slope says so, and catches the northern lights. */
function ground(light: { uTime: { value: number }; uAurora: { value: number } }): THREE.Material {
  const m = new THREE.MeshLambertMaterial({ color: 0xf4f7ff, map: snowPicture() });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, light, { uIce: { value: icePicture() } });
    s.vertexShader = 'attribute float ice;\nvarying float vIce;\nvarying vec2 vAt;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvIce = ice;\nvAt = (modelMatrix * vec4(position, 1.)).xz;');
    s.fragmentShader =
      'uniform sampler2D uIce;\nuniform float uTime;\nuniform float uAurora;\nvarying float vIce;\nvarying vec2 vAt;\n' +
      s.fragmentShader
        .replace('#include <map_fragment>', '#include <map_fragment>\nfloat crack = texture2D(uIce, vAt / 20.).r;\ndiffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.30, .60, .82), vec3(.86, .96, 1.), crack * crack), vIce);')
        .replace(
          '#include <emissivemap_fragment>',
          `float curtain = sin(vAt.x * .10 + 2. * sin(vAt.y * .045 + uTime * .25) + uTime * .2);
          curtain = pow(max(curtain, 0.), 2.5) * (.75 + .25 * sin(vAt.y * .5 + uTime));
          vec3 glow = mix(vec3(.02, .95, .42), vec3(.55, .12, .9), smoothstep(.35, 1., .5 + .5 * sin(vAt.y * .03 + vAt.x * .05 + uTime * .12)));
          totalEmissiveRadiance += uAurora * curtain * glow * .42;`,
        );
  };
  return m;
}

/** Small, brown and offended. */
function makeSquirrel(): { root: THREE.Group; tail: THREE.Group } {
  const root = new THREE.Group();
  const tail = new THREE.Group();
  tail.position.set(0, 0.2, -0.22);
  root.add(tail);
  const add = (on: THREE.Group, color: number, r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => {
    const b = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 2), new THREE.MeshLambertMaterial({ color }));
    b.position.set(x, y, z);
    b.scale.set(sx, sy, sz);
    b.castShadow = true;
    on.add(b);
  };
  add(root, 0xa8562a, 0.2, 0, 0.24, 0, 0.8, 0.9, 1.35);
  add(root, 0xf3dcc0, 0.13, 0, 0.2, 0.1);
  add(root, 0xa8562a, 0.15, 0, 0.44, 0.24);
  add(tail, 0xc26b34, 0.14, 0, 0.06, 0, 0.75, 1.3, 1); // joins it to the body, whichever way it points
  add(tail, 0xc26b34, 0.19, 0, 0.27, -0.05, 0.7, 1.5, 0.8);
  add(tail, 0xc26b34, 0.15, 0, 0.6, -0.02, 0.7, 0.8, 1);
  for (const s of [-1, 1]) {
    add(root, 0xa8562a, 0.05, s * 0.08, 0.6, 0.2, 0.7, 1.5, 0.7);
    add(root, 0x22263a, 0.03, s * 0.09, 0.47, 0.35);
  }
  root.scale.setScalar(1.7);
  return { root, tail };
}
/** Seconds: when the squirrel lands, and when it has said enough. */
const LANDS = 0.45;
const LEAVES = 2.9;

export class View {
  readonly renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(30, 1, 5, 200);
  private sun = new THREE.DirectionalLight(0xffe0a0, 2.9);
  private skier = makeSkier('girl');
  private size = 1.15;
  readonly camp = new Camp();
  /** This run began at the top, so it goes through the START sign. */
  private fromTop = true;
  private clock = 0;
  /** On the way through the lodge door, from 0 to 1, and which way. */
  private inside = 0;
  private insideTo = 0;
  private onInside: (() => void) | null = null;
  /** Seconds since the chair to the ski jump set off, or -1. */
  private ride = -1;
  private onRide: (() => void) | null = null;
  private chair = makeChair(80);
  /** The START sign was hit. */
  onSmash: () => void = () => {};
  private yeti = makeYeti();
  /** Blue fur would vanish in a blue cave, so it glows a little in the dark. */
  private fur = toy.clone();
  /** For each kind, its different looks; for each look, its parts. */
  private batches: Record<Kind, THREE.InstancedMesh[][]>;
  private ramps: Record<'kicker' | 'roof', THREE.InstancedMesh[]>;
  private pools: THREE.InstancedMesh;
  private where = new Map<string, [THREE.InstancedMesh[], number]>();
  private hidden = 0;
  /** Things that were hit and are still moving, or lying flat: which way, how hard, and for how long. */
  private struck = new Map<string, { o: Obstacle; way: number; power: number; time: number }>();
  /** The pool of light under each lamp. */
  private lit = new Map<string, number>();
  /** Snow that came down off a tree, on top of whoever hit it. */
  private heap = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), new THREE.MeshLambertMaterial({ color: 0xf4f7ff }));
  private squirrel = makeSquirrel();
  private dash = { t: 9, x: 0, y: 0, side: 1 };
  /** The camera's jolt from an impact, across and down the slope. */
  private jolt = new THREE.Vector2();
  private sky = new THREE.HemisphereLight();
  private torch = new THREE.SpotLight(0xffe2b0, 0, 34, 0.5, 0.9, 1.3);
  private light: Mood = copyMood(moodAt(0));
  private glow = { uTime: { value: 0 }, uAurora: { value: 0 } };
  private gate = model('gate');
  private lifts = [0, 1].map(() => {
    const g = new THREE.Group();
    const cable = (z: number) => {
      const c = new THREE.Mesh(new THREE.BoxGeometry(76, 0.06, 0.06), new THREE.MeshLambertMaterial({ color: 0x2e3448 }));
      c.position.set(0, 7.05, z);
      c.castShadow = true;
      return c;
    };
    const poles = [-21, 21].map((x) => {
      const p = model('pylon');
      p.position.x = x;
      return p;
    });
    const chairs = Array.from({ length: CHAIRS }, () => model('chair'));
    g.add(cable(-1.3), cable(1.3), ...poles, ...chairs);
    return { g, poles, chairs };
  });
  private bodies = new Map<string, { o: THREE.Object3D; dog?: Dog; who: Person['who'] }>();
  private spare: Record<Person['who'], { o: THREE.Object3D; dog?: Dog; who: Person['who'] }[]> = { dog: [], beginner: [], boarder: [] };
  private folk = { beginner: beginnerShape(), boarder: boarderShape() };
  private tiles: THREE.Mesh[] = [];
  private shown = '';
  private mountain = new Mountain(1);
  private base = 0;
  private yetiY = 0;
  private sink = 0;
  private h(x: number, y: number): number {
    return this.mountain.height(x, y);
  }

  private tracks: THREE.Mesh[] = [];
  private trackAt = 0;
  private trackLast: [number, number] | null = null;
  private puffs: THREE.InstancedMesh;
  private puff = Array.from({ length: PUFFS }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: 0, t: 1 }));
  private puffNext = 0;

  /** How fast it should look, 0 to 1, following the real speed with a little delay. */
  private rush = 0;
  private calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  private prints: THREE.InstancedMesh;
  private sign = model('sign');
  private birds = Array.from({ length: 9 }, () => new THREE.Mesh(bird, flat));
  private flight = -1;

  private focus = new THREE.Vector3();
  private back = 0;
  private lift = 1;
  private shake = 0;
  /** Falling over: the player, and anyone else by their id. */
  private doll: Ragdoll | null = null;
  private dolls = new Map<string, { fall: Ragdoll; body: Skier; who: 'beginner' | 'boarder' }>();
  private bodiesSpare: Record<'beginner' | 'boarder', Skier[]> = { beginner: [], boarder: [] };
  /** How far the body came to rest from where the skier gets up. Fades as they scramble to their feet. */
  private slid = new THREE.Vector3();
  /** Metres the skier is raised by a ramp, and how far the knees are giving after a landing. */
  private perch = 0;
  private squash = 0;
  private flew = false;
  /** What the yeti is doing with you, once he has you. */
  private ending: Ending | null = null;
  onPlay: (clip: Clip | 'thump', loud?: number, pitch?: number, wait?: number) => void = () => {};
  private wearing: Wear = { who: 'girl', coat: 'own', hat: 'own', ski: 'own', neck: 'own' };
  private signs: { o: THREE.Group; board: THREE.Mesh }[] = [];
  /** Before the run: 1 shows the lodge and the skier up close, 0 is the normal view. */
  title = false;
  /** The results board is up: he and you move over, to the left or, on an upright screen, to the top. */
  results = false;
  private aside = 0;
  private near = 0;
  private close = 0;
  /** Radians the camera is turned off the fall line. */
  private angle = 0.3;
  private tall = 26;

  constructor(host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    host.append(this.renderer.domElement);
    const s = this.scene;
    s.background = new THREE.Color(0xdce9fb);
    s.add(this.sky, this.sun, this.sun.target, this.torch, this.torch.target);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.05;

    const batch = (g: THREE.BufferGeometry, n: number, look: THREE.Material = flat) => {
      const m = new THREE.InstancedMesh(g, look, n);
      m.castShadow = m.receiveShadow = look === flat;
      m.frustumCulled = false;
      m.count = 0;
      s.add(m);
      return m;
    };
    const parts = (name: string, n: number) => shapes(name).map((p) => batch(p.geometry, n, p.look));
    this.batches = Object.fromEntries(Object.entries(LOOKS).map(([k, names]) => [k, names.map((name) => parts(name, ROOM[k as Kind] ?? 90))])) as typeof this.batches;
    this.ramps = { kicker: parts('ramp', 8), roof: parts('roof', 8) };
    this.pools = batch(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), POOLS, new THREE.MeshBasicMaterial({ color: 0xff8a28, map: spotPicture(), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, depthTest: false }));
    this.pools.renderOrder = 1;
    for (const l of this.lifts) s.add(l.g);
    s.add(this.gate);

    const snow = ground(this.glow);
    for (let i = 0; i < 16; i++) {
      const t = new THREE.Mesh(new THREE.PlaneGeometry(CELL, CELL, 20, 20).rotateX(-Math.PI / 2), snow);
      const uv = t.geometry.attributes.uv as THREE.BufferAttribute;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, (uv.getX(k) * CELL) / SNOW, (uv.getY(k) * CELL) / SNOW);
      t.geometry.setAttribute('ice', new THREE.BufferAttribute(new Float32Array(t.geometry.attributes.position.count), 1));
      t.receiveShadow = true;
      t.frustumCulled = false;
      this.tiles.push(t);
      s.add(t);
    }

    const groove = new THREE.MeshLambertMaterial({ color: 0xbcd0ee, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide });
    for (let k = 0; k < 2; k++) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRACK * 12), 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(TRACK * 12).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
      g.setIndex(Array.from({ length: TRACK }, (_, i) => [0, 1, 2, 2, 1, 3].map((n) => i * 4 + n)).flat());
      const m = new THREE.Mesh(g, groove);
      m.receiveShadow = true;
      m.frustumCulled = false;
      this.tracks.push(m);
      s.add(m);
    }
    this.puffs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x33435c }), PUFFS);
    this.puffs.frustumCulled = false;
    this.prints = batch(footprint, 70);
    this.prints.castShadow = false;
    this.chair.visible = false;
    for (const b of this.birds) b.castShadow = true;
    s.add(this.sign, this.camp.root, this.chair, ...this.birds);
    this.heap.castShadow = this.heap.receiveShadow = true;
    this.heap.visible = this.squirrel.root.visible = false;
    s.add(this.puffs, this.skier.root, this.yeti.root, this.heap, this.squirrel.root);
    this.skier.root.scale.setScalar(1.25);
    this.yeti.root.scale.setScalar(1.15);
    this.yeti.root.traverse((m) => m instanceof THREE.Mesh && (m.material = this.fur));
    this.resize();
  }

  resize(): void {
    const w = innerWidth;
    const h = innerHeight;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    // Nearly straight down the hill. Turned further, "straight on" drifts sideways and steering feels backwards.
    this.angle = 0.08;
    // Metres from top to bottom of the picture. Phones held upright need the most to show enough of both ways.
    this.tall = THREE.MathUtils.clamp(21 / (w / h), 27, 38);
    this.camp.arrange(w / h);
    this.camera.updateProjectionMatrix();
  }

  /** Change who is skiing, and what they wear. */
  wear(w: Wear): void {
    this.wearing = { ...w };
    this.skier.root.removeFromParent();
    this.skier = makeSkier(w.who, w);
    this.skier.root.scale.setScalar(1.25);
    this.scene.add(this.skier.root);
    // A yeti on skis can only be chased by a bigger yeti.
    this.size = w.who === 'imp' ? 1.7 : 1.15;
    this.yeti.root.scale.setScalar(this.size);
  }

  /** Back from the wardrobe. In the middle of an ending the new clothes wait for the next run. */
  dress(w: Wear): void {
    if (this.ending) this.wearing = { ...w };
    else if (JSON.stringify(w) !== JSON.stringify(this.wearing)) {
      this.doll = null;
      this.wear(w);
    }
  }

  /** Writes on the trail signs. An empty text takes a sign away. */
  write(words: string[]): void {
    words.forEach((text, i) => {
      let s = this.signs[i];
      if (!s) {
        const o = model('post');
        const board = new THREE.Mesh(new THREE.PlaneGeometry(3.36, 1.58), new THREE.MeshLambertMaterial({ transparent: true }));
        board.position.set(0, 1.795, -0.128);
        board.rotation.x = -0.55;
        o.add(board);
        o.scale.setScalar(1.25);
        this.scene.add(o);
        this.signs.push((s = { o, board }));
      }
      s.o.name = text;
      const c = document.createElement('canvas');
      c.width = 680;
      c.height = 320;
      const g = c.getContext('2d')!;
      const last = i === words.length - 1;
      if (last) {
        g.fillStyle = '#ffd23f';
        g.fillRect(14, 14, 652, 292);
        g.strokeStyle = '#22263a';
        g.lineWidth = 12;
        g.strokeRect(28, 28, 624, 264);
      }
      g.fillStyle = last ? '#22263a' : '#fff6e0';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const lines = text.split('\n');
      let size = lines.length > 2 ? 76 : 96;
      const font = () => (g.font = `400 ${size}px ${SIGN_FONT}`);
      font();
      while (lines.some((l) => g.measureText(l).width > 480) && size > 30) {
        size -= 4;
        font();
      }
      lines.forEach((l, k) => g.fillText(l, 340, 164 + (k - (lines.length - 1) / 2) * size * 1.12));
      const m = s.board.material as THREE.MeshLambertMaterial;
      m.map?.dispose();
      m.map = new THREE.CanvasTexture(c);
      m.map.colorSpace = THREE.SRGBColorSpace;
      m.map.anisotropy = 4;
      m.needsUpdate = true;
    });
  }

  /** Starts the scene where he has you. */
  end(sim: Sim, name: EndingName): void {
    this.doll = null;
    this.ending = new Ending(name, {
      scene: this.scene,
      ground: this.mountain,
      yeti: this.yeti,
      skier: this.skier,
      wear: this.wearing,
      x: sim.yeti.x,
      y: sim.yeti.y,
      burst: (...a) => this.burst(...a),
      play: (...a) => this.onPlay(...a),
    });
  }
  get ended(): boolean {
    return !this.ending || this.ending.over;
  }

  get steady(): boolean {
    return this.calm;
  }
  /** For people who get dizzy: no shaking. */
  set steady(on: boolean) {
    this.calm = on || matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  /** Forget the last run. */
  reset(sim: Sim): void {
    this.mountain = sim.mountain;
    this.fromTop = !sim.y;
    this.camp.ground((x, y) => this.h(x, y));
    this.camp.reset(!this.title);
    if (this.fromTop && !this.title) this.near = 0.95;
    this.stopRide();
    this.shown = '';
    for (const t of this.tiles) t.name = '';
    this.doll = null;
    this.slid.set(0, 0, 0);
    if (this.ending) {
      this.ending.dispose();
      this.ending = null;
      this.wear(this.wearing);
      this.yeti.root.rotation.set(0, 0, 0);
    }
    this.signs.forEach(({ o }, i) => {
      const y = SIGNS[i];
      const x = sim.mountain.route(y) + SIGN_SIDE;
      o.position.set(x, this.h(x, y), y);
    });
    this.light = copyMood(moodAt(sim.y));
    this.base = this.h(sim.x, sim.y);
    this.hidden = 0;
    this.struck.clear();
    this.dash.t = 9;
    this.heap.visible = false;
    this.jolt.set(0, 0);
    this.trackLast = null;
    this.trackAt = 0;
    for (const m of this.tracks) {
      (m.geometry.attributes.position.array as Float32Array).fill(0);
      m.geometry.attributes.position.needsUpdate = true;
    }
    for (const p of this.puff) p.t = 1;
    this.perch = this.squash = this.back = this.rush = this.close = 0;
    const at = this.seen(sim);
    this.focus.set(at.x, 0, at.y);
    this.prints.count = 0;
    this.flight = -1;
    this.sign.visible = false;
    for (const b of this.birds) b.visible = false;
  }

  /** Signs that he is near: a trail of footprints, a flattened sign, and birds leaving in a hurry. */
  omen(sim: Sim): void {
    const m = sim.mountain;
    const M = new THREE.Matrix4();
    let n = 0;
    for (let y = sim.y + 30; y < sim.nextHunt + 20 && n < 70; y += 2.1, n++) {
      const x = m.route(y) + 1.5 * Math.sin(y * 0.05) + (n % 2 ? 0.55 : -0.55);
      this.prints.setMatrixAt(n, M.makeRotationY(Math.atan(m.route(y + 1) - m.route(y))).setPosition(x, this.h(x, y) + 0.04, y));
    }
    this.prints.count = n;
    this.prints.instanceMatrix.needsUpdate = true;
    const y = sim.y + 48;
    const x = m.route(y) + 3.4;
    this.sign.position.set(x, this.h(x, y), y);
    this.sign.visible = true;
    this.birds.forEach((b, i) => {
      b.visible = true;
      b.position.set(m.route(sim.y + 32) + 9 + (i % 3) * 1.6, 2.5 + (i % 2), sim.y + 27 + i * 1.3);
    });
    this.flight = 0;
  }

  /** Something was run into: it shakes, bends or falls over, and may turn out to be somebody's home. */
  strike(o: Obstacle, way: number, power: number): void {
    this.struck.set(o.id, { o, way, power: Math.min(1, power / 18), time: 0 });
    if (o.kind === 'sapling') return this.burst(o.x, o.y, 0.6, 16, 3.5);
    if (o.kind !== 'tree') return this.burst(o.x, o.y, 0.6, 10, 3);
    for (const up of [1.6, 2.4, 3.1]) this.burst(o.x, o.y, up * o.size, 12, 1.8);
    if (Math.random() > 0.4) return;
    if (Math.random() < 0.5 && this.flight < 0) {
      this.flight = 0;
      this.birds.forEach((b, i) => {
        b.visible = i < 5;
        b.position.set(o.x + (i % 3) - 1, this.h(o.x, o.y) + 2.6 + (i % 2) * 0.7, o.y + (i % 2));
      });
    } else {
      this.dash = { t: 0, x: o.x, y: o.y, side: Math.random() < 0.5 ? -1 : 1 };
      this.onPlay('squirrel', 0.45, 1, LANDS);
    }
  }
  /** The camera jumps the way the blow went. */
  kick(way: number, power: number): void {
    if (!this.calm) this.jolt.set(Math.sin(way) * power, Math.cos(way) * power);
  }

  private place(o: Obstacle, M: THREE.Matrix4, tilt = 0, way = 0): THREE.Matrix4 {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), o.kind === 'flag' ? 0 : o.turn);
    if (tilt) q.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(Math.cos(way), 0, -Math.sin(way)), tilt));
    return M.compose(new THREE.Vector3(o.x, this.h(o.x, o.y), o.y), q, new THREE.Vector3(o.size, o.size, o.size));
  }

  private drawStruck(sim: Sim, dt: number): void {
    const M = new THREE.Matrix4();
    for (const [id, s] of this.struck) {
      s.time += dt;
      const { o, way, power, time: t } = s;
      const lamp = o.kind === 'lamp';
      const small = o.kind === 'sapling';
      // Trees shiver, lamp posts sway for longer, small trees go down and stay down.
      const over = small || t < (lamp ? 3 : 1.6);
      const tilt = !over ? 0 : small ? Math.min(1.42, t * t * 22) : lamp ? 0.3 * power * Math.exp(-t * 1.5) * Math.cos(t * 11) * Math.min(1, t * 20) : (o.kind === 'tree' ? 0.2 : 0.04) * power * Math.exp(-t * 3) * Math.sin(t * 24);
      const [parts, n] = this.where.get(id) ?? [[], 0];
      this.place(o, M, tilt, way);
      for (const b of parts) {
        b.setMatrixAt(n, M);
        b.instanceMatrix.needsUpdate = true;
      }
      const pool = this.lit.get(id);
      if (lamp && pool !== undefined) {
        const flicker = over && Math.sin(t * 47) + Math.sin(t * 31) > 0.5 - t * 0.4 && t < 1.8 ? 0.01 : 11;
        M.makeScale(flicker, 1, flicker).setPosition(o.x, this.h(o.x, o.y) + 0.07, o.y);
        this.pools.setMatrixAt(pool, M);
        this.pools.instanceMatrix.needsUpdate = true;
      }
      if (!over || o.y < sim.y - 60) this.struck.delete(id);
    }
    // The squirrel leaps out, tells you what it thinks of you, then runs for it.
    const d = this.dash;
    const { root, tail } = this.squirrel;
    root.visible = d.t < LEAVES + 2.5;
    if (!root.visible) return;
    d.t += dt;
    const run = Math.max(0, d.t - LEAVES);
    const x = d.x + d.side * (Math.min(d.t, LANDS) * 5 + run * 8);
    const y = d.y + 1 + Math.min(d.t, LANDS) * 1.5 + run * 1.5;
    const barking = d.t > LANDS && !run;
    const bark = barking ? Math.abs(Math.sin(d.t * 14)) : 0;
    const up = d.t < LANDS ? 2.2 + d.t * 3 - d.t * d.t * 17 : run ? Math.abs(Math.sin(run * 16)) * 0.35 : bark * 0.05;
    root.position.set(x, this.h(x, y) + Math.max(0, up), y);
    root.rotation.set(barking ? -0.3 - bark * 0.12 : 0, barking ? Math.atan2(sim.x - x, sim.y - y) : d.side * 1.4, run ? Math.sin(run * 16) * 0.2 : 0);
    tail.rotation.set(barking ? -0.2 + bark * 0.7 : -0.7, 0, barking ? Math.sin(d.t * 9) * 0.25 : 0);
  }

  private drawBirds(dt: number): void {
    if (this.flight < 0) return;
    this.flight += dt;
    this.birds.forEach((b, i) => {
      b.position.x -= (5 + (i % 4)) * dt;
      b.position.y += 2.2 * dt;
      b.position.z += (9 + (i % 3)) * dt;
      b.rotation.set(0, -0.6, 0);
      b.scale.set(1, 1 + Math.sin(this.flight * 26 + i) * 2.4, 1);
      b.visible = this.flight < 5;
    });
    if (this.flight > 5) this.flight = -1;
  }

  hit(power: number): void {
    this.shake = Math.max(this.shake, power);
  }

  burst(x: number, y: number, z: number, n: number, power: number): void {
    for (let i = 0; i < n; i++) {
      const p = this.puff[(this.puffNext = (this.puffNext + 1) % PUFFS)];
      const a = Math.random() * 6.28;
      p.p.set(x, this.h(x, y) + z + 0.1, y);
      p.v.set(Math.cos(a) * power * Math.random(), power * (0.4 + Math.random() * 0.8), Math.sin(a) * power * Math.random());
      p.r = 0.08 + Math.random() * 0.17;
      p.t = 0;
    }
  }

  /**
   * The run as it is drawn. After START the picture sets off from behind the sign and catches up with the real
   * skier on the way, so that the rules, and with them the challenges, know nothing of the sign.
   */
  seen(sim: Sim): Sim {
    if (!this.fromTop || sim.time >= CATCH) return sim;
    const [x, y] = this.camp.stand;
    const k = behind(sim.time);
    const rate = (k - behind(sim.time + 0.01)) * 100;
    const [vx, vy] = [-x * rate + Math.sin(sim.going) * sim.speed, -y * rate + Math.cos(sim.going) * sim.speed];
    const speed = Math.hypot(vx, vy);
    const turn = speed > 0.5 ? Math.atan2(vx, vy) - sim.going : 0;
    return Object.assign(Object.create(sim) as Sim, { x: sim.x + x * k, y: sim.y + y * k, speed, heading: sim.heading + turn, going: sim.going + turn, time: sim.time || this.clock });
  }

  /** Through the lodge door. `then` is called on the doorstep. */
  goIn(then: () => void): void {
    this.insideTo = 1;
    this.onInside = then;
  }
  /** And out again. `at` 1 starts on the doorstep. */
  goOut(at = this.inside): void {
    this.inside = at;
    this.insideTo = 0;
    this.onInside = null;
  }
  get entering(): boolean {
    return this.inside > 0;
  }
  /** The light from inside, filling the screen on the doorstep. */
  get glare(): number {
    return THREE.MathUtils.smoothstep(this.inside, 0.8, 0.98);
  }
  private door(dt: number): void {
    this.inside = THREE.MathUtils.clamp(this.inside + (Math.sign(this.insideTo - this.inside) * dt) / (this.calm ? 0.4 : 1), 0, 1);
    const k = this.inside;
    this.camp.door = THREE.MathUtils.smoothstep(k, 0.4, 0.8);
    const near = k ? 0.3 : 5;
    const c = this.camera;
    if (c.near !== near) {
      c.near = near;
      c.updateProjectionMatrix();
    }
    if (!k) return;
    const go = THREE.MathUtils.smootherstep(k, 0, 0.72);
    const { eye, at } = this.camp.way(THREE.MathUtils.smoothstep(k, 0.55, 1));
    const far = c.getWorldDirection(new THREE.Vector3()).multiplyScalar(c.position.distanceTo(eye) * (1 - go) + 5 * go).add(c.position);
    c.position.lerp(eye, go);
    c.lookAt(far.lerp(at, go));
    if (k === 1 && this.onInside) {
      const then = this.onInside;
      this.onInside = null;
      then();
    }
  }

  /** A chair swoops past and takes the skier along. */
  takeChair(then: () => void): void {
    this.ride = 0;
    this.onRide = then;
  }
  /** Skips the rest of the ride. */
  hurry(): void {
    if (this.ride >= 0) this.ride = 9;
  }
  private stopRide(): void {
    this.ride = -1;
    this.onRide = null;
    this.chair.visible = false;
  }
  private drawRide(dt: number): void {
    if (this.ride < 0) return;
    this.ride += dt * (this.calm ? 2 : 1);
    const t = this.ride;
    const [sx, sy] = this.camp.stand;
    const [GRAB, END] = [0.42, 1.02];
    if (t >= END) {
      const then = this.onRide;
      this.stopRide();
      return then?.();
    }
    // From the right, down to seat height, and away over the lodge
    const off = t < GRAB ? (GRAB - t) * 27 : -((t - GRAB) ** 1.35) * 24;
    const y = this.h(sx, sy) + 2.85 + Math.abs(off) ** 1.5 * 0.11;
    const slope = Math.sign(off) * 0.165 * Math.abs(off) ** 0.5;
    this.chair.visible = true;
    this.chair.position.set(sx + off, y, sy - 0.1);
    this.chair.rotation.set(0, -Math.PI / 2, 0);
    this.chair.rotateX(Math.atan(slope) * 0.9);
    if (t < GRAB) {
      this.skier.head.rotation.y = 1.2 * THREE.MathUtils.smoothstep(t, 0.05, 0.3); // what's that noise?
      return;
    }
    const { root, body, top, head, arms, legs } = this.skier;
    root.position.set(0, -2.02 - 0.2, 0.12).applyQuaternion(this.chair.quaternion).add(this.chair.position);
    root.rotation.set(0, -Math.PI / 2, 0);
    root.position.y -= 0.72;
    body.position.y = 0.88;
    body.rotation.set(-0.1, 0, 0);
    top.rotation.set(0.05, 0, 0);
    head.rotation.set(-0.15, Math.sin(t * 20) * 0.15, 0);
    arms.forEach((a, i) => a.rotation.set(-2.7 + Math.sin(t * 34 + i * 2) * 0.3, 0, (i ? 1 : -1) * 0.45));
    legs.forEach((l, i) => {
      l.ski.position.set((i ? 1 : -1) * 0.2, -0.5 + Math.sin(t * 26 + i * 3) * 0.08, 0.52);
      l.ski.rotation.set(-0.35 + Math.sin(t * 26 + i * 3) * 0.15, 0, 0);
      stand(l);
    });
  }

  /** Where the signs, the door and the skier are on the screen. */
  spots(): Record<Name, [number, number, number, number]> {
    return this.camp.spots(this.camera, this.skier.root.position);
  }

  draw(real: Sim, dt: number): void {
    this.clock += dt;
    const sim = this.seen(real);
    if (this.camp.root.parent !== this.scene) {
      // Back from the trail map
      this.scene.add(this.camp.root);
      this.camp.root.position.set(0, 0, 0);
      this.camp.house.visible = true;
      this.camp.sink(0, true);
    }
    if (this.camp.step(dt, this.title, this.fromTop ? sim : { x: 0, y: 1e9 }, sim.speed)) {
      this.burst(sim.x, sim.y + 0.6, 1.8, 40, 5);
      this.onSmash();
    }
    this.shine(sim, dt);
    this.fill(sim);
    this.tidy(sim);
    this.drawStruck(sim, dt);
    this.drawPeople(sim, dt);
    this.drawFallers(sim, dt);
    this.drawLifts(sim);
    for (const [i, { o }] of this.signs.entries()) o.visible = !!o.name && Math.abs(SIGNS[i] - sim.y) < 90;
    if (this.ending) this.ending.step(dt);
    else {
      this.poseSkier(sim, dt);
      this.poseYeti(sim, dt);
    }
    this.drawTracks(sim);
    this.rush += (THREE.MathUtils.clamp((sim.speed - 13) / 9, 0, 1.2) - this.rush) * ease(dt, 2.5);
    this.drawPuffs(sim, dt);
    this.drawBirds(dt);
    this.drawRide(dt);
    this.aim(sim, dt);
    this.door(dt);
    this.renderer.render(this.scene, this.camera);
  }

  /** Eases the light towards the time of day here. */
  private shine(sim: Sim, dt: number): void {
    const l = this.light;
    drift(l, moodAt(sim.y + 8), ease(dt, 0.9));
    this.sun.color.copy(l.sun);
    this.sun.intensity = l.sunPower;
    this.sky.color.copy(l.sky);
    this.sky.groundColor.copy(l.snow);
    this.sky.intensity = l.skyPower;
    (this.scene.background as THREE.Color).copy(l.snow);
    this.glow.uTime.value = this.calm ? 0 : sim.time;
    this.glow.uAurora.value = l.aurora;
    (this.pools.material as THREE.MeshBasicMaterial).opacity = l.lamps * 0.8;
    this.pools.visible = l.lamps > 0.02;
    this.fur.emissive.setRGB(0.2, 0.26, 0.3).multiplyScalar(l.lamps);
    const y = this.h(sim.x, sim.y) + sim.z;
    this.torch.intensity = Math.max(0, l.lamps - 0.4) * 45;
    this.torch.position.set(sim.x, y + 3, sim.y - 1);
    this.torch.target.position.set(sim.x + Math.sin(sim.heading) * 11, y - 1, sim.y + Math.cos(sim.heading) * 11);
  }
  /** True when light text reads better than dark. */
  get dark(): boolean {
    return this.light.skyPower * this.light.sky.g < 0.75;
  }

  /** Put scenery and snow in the cells around the camera, only when it enters a new one. */
  private fill(sim: Sim): void {
    const cx = Math.floor(sim.x / CELL + 0.5);
    const cy = Math.floor(sim.y / CELL + 0.25);
    const key = cx + ',' + cy;
    if (key === this.shown) return;
    this.shown = key;
    const m = this.mountain;
    const all = [...Object.values(this.batches).flat(2), ...this.ramps.kicker, ...this.ramps.roof, this.pools];
    for (const b of all) b.count = 0;
    this.where.clear();
    this.lit.clear();
    this.hidden = 0;
    // Leave out what can't come into view before the next refill.
    const wide = (this.tall * 1.27 * this.camera.aspect) / 2 + 32;
    const M = new THREE.Matrix4();
    const put = (b: THREE.InstancedMesh) => {
      if (b.count < b.instanceMatrix.count) b.setMatrixAt(b.count++, M);
    };
    const pool = (x: number, y: number, size: number) => {
      M.makeScale(size, 1, size).setPosition(x, this.h(x, y) + 0.07, y);
      put(this.pools);
    };
    for (let j = cy - 2; j < cy + 2; j++) {
      const r = m.ramp(j);
      if (r?.kind === 'drop')
        // Red flags along the edge, so nobody skis over it by surprise. You can't hit these.
        for (const off of [-12, -7, 7, 12]) {
          const x = m.centre(r.y) + off;
          M.makeTranslation(x, this.h(x, r.y), r.y);
          this.batches.flag[0].forEach(put);
          pool(x, r.y, 5);
        }
      else if (r) {
        M.makeTranslation(r.x, this.h(r.x, r.y), r.y);
        this.ramps[r.kind].forEach(put);
        pool(r.x, r.y + 0.5, 6); // so they can be found in the dark
      }
      for (let i = cx - 2; i < cx + 2; i++) {
        for (const o of m.cell(i, j)) {
          if (Math.abs(o.x - cx * CELL) > wide || o.y < cy * CELL - 55) continue;
          const looks = this.batches[o.kind];
          const parts = looks[o.kind === 'flag' ? o.turn : Math.floor((o.x * 3.7 + 1e4) % looks.length)];
          this.place(o, M);
          this.where.set(o.id, [parts, parts[0].count]);
          parts.forEach(put);
          if (o.kind === 'lamp') {
            this.lit.set(o.id, this.pools.count);
            pool(o.x, o.y, 11);
          }
          if (o.kind === 'house') pool(o.x, o.y + 3.2, 9);
          if (o.kind === 'hut') pool(o.x - 0.4, o.y + 1.8, 5);
        }
        // Each patch of snow stays put until it is needed somewhere else.
        const tile = this.tiles[(((i % 4) + 4) % 4) * 4 + (((j % 4) + 4) % 4)];
        const name = i + ',' + j;
        if (tile.name === name) continue;
        tile.name = name;
        tile.position.set((i + 0.5) * CELL, 0, (j + 0.5) * CELL);
        const { position: p, normal, ice: icy } = tile.geometry.attributes as Record<string, THREE.BufferAttribute>;
        const n = new THREE.Vector3();
        for (let k = 0; k < p.count; k++) {
          const [x, y] = [p.getX(k) + tile.position.x, p.getZ(k) + tile.position.z];
          p.setY(k, this.h(x, y));
          // Measured from the slope itself, so that neighbouring patches meet without a seam
          n.set(this.h(x - 1, y) - this.h(x + 1, y), 2, this.h(x, y - 1) - this.h(x, y + 1)).normalize();
          normal.setXYZ(k, n.x, n.y, n.z);
          icy.setX(k, ice(y));
        }
        p.needsUpdate = normal.needsUpdate = icy.needsUpdate = true;
      }
    }
    for (const b of all) b.instanceMatrix.needsUpdate = true;
    this.camp.root.visible = sim.y < 120;
    const g = Math.max(1, Math.round(sim.y / ZONE)) * ZONE;
    this.gate.position.set(m.route(g), this.h(m.route(g), g), g);
    this.gate.visible = Math.abs(g - sim.y) < 130;
  }

  /** Takes away flags and snowmen that have been knocked over. */
  private tidy(sim: Sim): void {
    if (sim.clipped.size === this.hidden) return;
    this.hidden = sim.clipped.size;
    const gone = new THREE.Matrix4().makeScale(0, 0, 0);
    for (const id of sim.clipped) {
      if (this.struck.has(id)) continue; // a small tree, which stays where it fell
      const [parts, n] = this.where.get(id) ?? [[], 0];
      for (const b of parts) {
        b.setMatrixAt(n, gone);
        b.instanceMatrix.needsUpdate = true;
      }
    }
  }
  /** Snow or splinters where something was hit. */
  smash(o: Obstacle): void {
    this.burst(o.x, o.y, o.kind === 'snowman' ? 0.8 : 0.3, o.kind === 'snowman' ? 45 : 6, o.kind === 'snowman' ? 6 : 2.5);
  }

  private drawPeople(sim: Sim, dt: number): void {
    const here = new Set<string>();
    for (const p of sim.crowd.people) {
      if (p.mood === 'down' && p.who !== 'dog') continue; // see drawFallers
      here.add(p.id);
      let b = this.bodies.get(p.id);
      if (!b) {
        b = this.spare[p.who].pop();
        if (!b) {
          const dog = p.who === 'dog' ? makeDog() : undefined;
          const o = dog?.root ?? new THREE.Mesh(this.folk[p.who as 'beginner' | 'boarder'], toy);
          o.castShadow = true;
          o.scale.setScalar(p.who === 'dog' ? 1.35 : 1.2);
          b = { o, dog, who: p.who };
        }
        this.bodies.set(p.id, b);
        this.scene.add(b.o);
        b.o.rotation.set(0, 0, 0);
      }
      const { o, dog } = b;
      const k = ease(dt, 9);
      o.position.set(p.x, this.h(p.x, p.y) + p.z, p.y);
      const t = p.time;
      if (dog) {
        const sat = p.speed < 0.3;
        if (!sat) o.rotation.y += Math.atan2(Math.sin(p.dir - o.rotation.y), Math.cos(p.dir - o.rotation.y)) * k;
        else o.rotation.y += Math.atan2(Math.sin(Math.atan2(sim.x - p.x, sim.y - p.y) - o.rotation.y), Math.cos(Math.atan2(sim.x - p.x, sim.y - p.y) - o.rotation.y)) * k * 0.4;
        const step = sim.time * (6 + p.speed * 1.4);
        dog.legs.forEach((l, i) => (l.rotation.x = sat ? (i > 1 ? -1.25 : 0) : Math.sin(step + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.75));
        o.rotation.x += ((sat ? -0.42 : 0) - o.rotation.x) * k;
        if (p.speed > 6) o.position.y += Math.abs(Math.sin(step * 0.5)) * 0.25;
        dog.head.rotation.x = sat ? 0.3 : Math.sin(step) * 0.08;
        dog.head.rotation.z = sat ? Math.sin(sim.time * 1.7 + p.own) * 0.22 : 0;
        dog.tail.rotation.z = Math.sin(sim.time * (p.mood === 'scared' ? 0 : 15)) * 0.6;
      } else if (p.who === 'beginner') {
        o.rotation.set(Math.sin(t * 5 + p.own) * 0.1, p.dir * 0.8, p.mood === 'scared' ? 0 : Math.sin(t * 3.3 + p.own) * 0.24);
      } else {
        const turn = p.mood === 'scared' ? 0 : p.dir * 0.75;
        o.rotation.y += (turn - o.rotation.y) * k * 0.6;
        o.rotation.x = p.z ? -0.2 : 0;
        o.rotation.z += (-(turn - o.rotation.y) * 0.5 - o.rotation.z) * k;
      }
    }
    for (const [id, b] of this.bodies)
      if (!here.has(id)) {
        this.scene.remove(b.o);
        this.spare[b.who].push(b);
        this.bodies.delete(id);
      }
  }

  private drawLifts(sim: Sim): void {
    let n = 0;
    for (let row = Math.floor(sim.y / CELL) - 1; row < sim.y / CELL + 2 && n < 2; row++) {
      const lift = this.mountain.lift(row);
      if (!lift) continue;
      const { g, poles, chairs } = this.lifts[n++];
      const mid = this.mountain.centre(lift.y);
      g.visible = true;
      g.position.set(mid, 0, lift.y);
      for (const p of poles) p.position.y = this.h(mid + p.position.x, lift.y);
      chairs.forEach((c, i) => {
        c.position.set(((((sim.time * 2.6 + i * 9) % 72) + 72) % 72 - 36) * lift.way, 7.05, lift.way * 1.3);
        c.rotation.set(0, (lift.way * Math.PI) / 2, Math.sin(sim.time * 1.6 + i) * 0.05);
      });
    }
    for (; n < 2; n++) this.lifts[n].g.visible = false;
  }

  private poseSkier(sim: Sim, dt: number): void {
    const { root, body, top, head, tail, arms, legs } = this.skier;
    const k = ease(dt, 12);
    const slow = ease(dt, 7);
    const air = sim.state === 'air';
    const down = sim.state === 'down';
    const grab = sim.grabbing > 0;
    const t = sim.time;

    // Ride up a ramp, then let the height it gave fade away during the jump.
    const up = air ? 0 : (this.mountain.onRamp(sim.x, sim.y)?.up ?? 0);
    this.perch = up || this.perch * Math.exp(-dt * (air ? 2.2 : 14));
    if (this.flew && sim.state === 'ski') this.squash = 0.3;
    this.flew = air;
    this.squash *= Math.exp(-dt * 7);

    const blow = Math.min(1, sim.speed / 18);
    this.skier.cape?.flow(t, Math.max(0.05, blow * 0.9 - top.rotation.x * 0.62), blow); // straight back, however far you bend
    if (this.skier.blades) this.skier.blades.rotation.y += dt * (2 + sim.speed * 1.6);
    if (down && !this.doll) {
      const fast = Math.max(6, sim.speed / 0.72);
      this.doll = new Ragdoll(this.skier, new THREE.Vector3(Math.sin(sim.going) * fast * 0.75, 4.6 + fast * 0.2, Math.cos(sim.going) * fast * 0.75), this.mountain, sim.fall ?? undefined);
    }
    if (this.doll && down) {
      this.doll.step(dt, { x: sim.x, y: sim.y, vx: Math.sin(sim.going) * sim.speed, vy: Math.cos(sim.going) * sim.speed });
      this.doll.pose();
      this.dust(this.doll);
      this.bury(sim, this.doll);
      return;
    }
    if (this.heap.visible) {
      this.burst(sim.x, sim.y, 0.3, 40, 5); // up out of the snow
      this.heap.visible = false;
    }
    if (this.doll) {
      this.slid.copy(root.position).sub(new THREE.Vector3(sim.x, this.h(sim.x, sim.y) + 0.6, sim.y));
      this.doll = null;
      root.rotation.set(0, sim.heading, 0);
      body.position.y = 0.6;
    }
    // Made up slower than the skier moves off, so that getting up never looks like sliding back.
    this.slid.y *= Math.exp(-dt * 7);
    this.slid.setLength(Math.max(0, this.slid.length() - dt * 2.5));
    root.position.set(sim.x, this.h(sim.x, sim.y) + sim.z + this.perch, sim.y).add(this.slid);
    // Skis follow the slope of the snow. In the air they level out.
    const [fx, fy] = [Math.sin(sim.heading), Math.cos(sim.heading)];
    const rise = up ? -0.42 : air ? 0 : Math.atan((this.h(sim.x - fx, sim.y - fy) - this.h(sim.x + fx, sim.y + fy)) / 2);
    root.rotation.order = 'YXZ';
    root.rotation.x += (rise - root.rotation.x) * k;
    root.rotation.y = sim.heading + sim.spin + (sim.twirl?.angle ?? 0);
    const lean = sim.state === 'ski' ? (sim.going - sim.heading) * 1.6 : 0;
    const dizzy = !!sim.wobbling || !!sim.twirl;
    const wobble = dizzy ? Math.sin(t * 22) * 0.3 * (sim.twirl ? 0.8 : sim.wobbling) : 0;
    const crouch = grab ? 0.26 : air ? 0.12 : (sim.tucked ? 0.24 + this.rush * 0.08 : 0.07) + this.squash;
    body.position.y += (0.95 - crouch - body.position.y) * k;
    body.rotation.set(sim.flip, body.rotation.y * (1 - k), body.rotation.z + (THREE.MathUtils.clamp(lean, -0.6, 0.6) + wobble - body.rotation.z) * k);
    const fold = grab ? 0.95 : sim.tucked ? 0.62 + this.rush * 0.3 : air ? 0.28 : 0.14 + this.squash * 1.2;
    top.rotation.x += (fold - top.rotation.x) * k;
    top.rotation.z += ((grab ? 0.35 : 0) - body.rotation.z * 0.5 - top.rotation.z) * k;

    // Look where you are going. With the yeti close behind, keep glancing back.
    const scared = sim.yeti.state === 'hunt' && sim.gap < 16 && Math.sin(t * 2.6) > 0.35;
    head.position.lerp(new THREE.Vector3(0, 0.5, 0.05), k);
    head.rotation.z -= head.rotation.z * k;
    head.rotation.x += (-top.rotation.x * 0.75 - head.rotation.x) * k;
    head.rotation.y += ((scared ? 1.35 : THREE.MathUtils.clamp((sim.heading - sim.going) * 1.5, -0.6, 0.6)) - head.rotation.y) * slow;

    // The scarf hangs down when still and streams out behind at speed.
    const wind = Math.min(1, sim.speed / 15);
    tail.rotation.x = -top.rotation.x * 0.8 - 1.25 * (1 - wind) + Math.sin(t * (7 + sim.speed * 0.5)) * 0.16 * (0.3 + wind) + (air ? THREE.MathUtils.clamp(-sim.vz * 0.05, -0.4, 0.6) : 0);
    tail.rotation.y = Math.sin(t * 5.3) * 0.22 * wind;

    arms.forEach((a, i) => {
      const s = i ? 1 : -1;
      let [x, y, z] = [Math.sin(t * 3 + i * Math.PI) * 0.14, 0, 0];
      if (grab) [x, z] = i ? [0.95, -0.1] : [-0.5, -1.0]; // one hand on the skis, the other in the air
      else if (air) [x, z] = [-0.35, s * 0.55 + Math.sin(t * 9) * 0.08];
      else if (sim.tucked) [x, y] = [-top.rotation.x * 0.55, -s * 0.25];
      if (dizzy) [x, z] = [Math.sin(t * 20 + i * 3) * 0.8, s * 0.7];
      a.rotation.x += (x - a.rotation.x) * k;
      a.rotation.y += (y - a.rotation.y) * k;
      a.rotation.z += (z - a.rotation.z) * k;
    });
    legs.forEach((leg, i) => {
      const s = i ? 1 : -1;
      const { ski } = leg;
      // One ski leads a little in a turn, as real ones do.
      const lead = THREE.MathUtils.clamp(lean, -0.5, 0.5) * s * 0.35;
      ski.position.y = -body.position.y + (grab ? 0.16 : 0);
      ski.position.x += (s * (sim.tucked ? 0.2 : 0.18) - ski.position.x) * k;
      ski.position.z += (lead - ski.position.z) * k;
      ski.rotation.x += ((air ? -0.12 : 0) - ski.rotation.x) * k;
      ski.rotation.y -= ski.rotation.y * k;
      ski.rotation.z += ((grab ? 0.35 : 0) - ski.rotation.z) * k;
      stand(leg);
    });
  }

  /** Hit a tree square on and its snow comes down on top of you. */
  private bury(sim: Sim, fall: Ragdoll): void {
    if (sim.fall?.how !== 'splat' || sim.fall.into.kind !== 'tree') return;
    const k = THREE.MathUtils.clamp((fall.time - 0.75) * 5, 0, 1);
    if (!k) return;
    const at = fall.middle(new THREE.Vector3());
    if (!this.heap.visible) this.onPlay('thump', 0.5);
    this.heap.visible = true;
    this.heap.position.set(at.x, this.h(at.x, at.z) - 0.05, at.z);
    this.heap.scale.set(1.15 * k, 0.75 * k, 1.05 * k);
  }

  /** Puffs of snow where a falling body lands hard. */
  private dust(fall: Ragdoll): void {
    for (const k of fall.knocks.splice(0).slice(0, 3)) this.burst(k.x, k.y, 0, Math.min(9, Math.round(k.power * 0.8)), 1 + k.power * 0.25);
  }

  /** People who have been knocked over, for as long as they are in view. */
  private drawFallers(sim: Sim, dt: number): void {
    const here = new Set<string>();
    for (const p of sim.crowd.people) {
      if (p.mood !== 'down' || p.who === 'dog') continue;
      here.add(p.id);
      let f = this.dolls.get(p.id);
      if (!f) {
        const who = p.who;
        const body = this.bodiesSpare[who].pop() ?? makeFaller(who === 'beginner' ? 'amy' : 'max');
        body.root.scale.setScalar(1.2);
        body.root.position.set(p.x, this.h(p.x, p.y) + p.z, p.y);
        body.root.rotation.set(0, p.who === 'boarder' ? p.dir * 0.75 + Math.PI / 2 : p.dir, 0);
        body.body.position.set(0, 0.9, 0);
        body.body.rotation.set(0, 0, 0);
        body.legs.forEach((l, i) => {
          l.ski.position.set((i ? 1 : -1) * 0.2, -0.9, 0);
          l.ski.rotation.set(0, 0, 0);
          stand(l);
        });
        this.scene.add(body.root);
        const fast = Math.hypot(...p.push);
        f = { body, who, fall: new Ragdoll(body, new THREE.Vector3(p.push[0], 3.5 + fast * 0.24, p.push[1]), this.mountain, p.knock) };
        this.dolls.set(p.id, f);
      }
      // Once they have come to rest there is nothing more to work out.
      if (f.fall.time > 5) continue;
      f.fall.step(dt);
      f.fall.pose();
      this.dust(f.fall);
    }
    for (const [id, f] of this.dolls)
      if (!here.has(id)) {
        this.scene.remove(f.body.root);
        this.bodiesSpare[f.who].push(f.body);
        this.dolls.delete(id);
      }
  }

  private poseYeti(sim: Sim, dt: number): void {
    const { root, head, jaw, arms, legs } = this.yeti;
    const b = sim.yeti;
    root.visible = b.state === 'hunt' || b.state === 'sulk';
    if (!root.visible) return;
    const running = b.state === 'hunt';
    const sulking = b.state === 'sulk';
    const k = ease(dt, 10);
    const t = sim.time * 13;
    const hop = running ? Math.abs(Math.sin(t)) * 0.35 : 0;
    // He arrives with one great leap out of the trees at the side.
    const leap = running ? Math.max(0, 1 - b.time / 0.9) : 0;
    // He falls off drops too, rather than snapping to the bottom.
    this.yetiY = Math.max(this.h(b.x, b.y), Math.min(this.yetiY, this.h(b.x, b.y) + 6) - 15 * dt);
    this.sink += ((sulking ? -0.68 * this.size : 0) - this.sink) * k;
    root.position.set(b.x - leap * 9, this.yetiY + this.sink + (sulking ? 0 : hop) + Math.sin(leap * Math.PI) * 4, b.y);
    root.rotation.y = running ? Math.atan2(sim.x - b.x, sim.y - b.y) : 0.2;
    root.rotation.x = running ? (b.stagger ? -0.35 : 0.18) : 0;
    root.rotation.z = running ? Math.sin(t) * 0.07 : 0;
    root.scale.setScalar(this.size);
    // He runs into things just as you do: flat against them, round them, or over them.
    const hurt = running && b.stagger ? 1 - b.stagger / 0.6 : 0;
    const flat = hurt && (b.how === 'splat' || b.how === 'bounce');
    if (flat) root.scale.z *= 0.55 + hurt * 0.45;
    else if (hurt && b.how === 'trip') {
      root.rotation.x = Math.sin(hurt * Math.PI) * 1.35;
      root.position.y += Math.sin(hurt * Math.PI) * 0.8;
    } else if (hurt) root.rotation.y += hurt * 2 * Math.PI;
    const close = running && sim.gap < 7;
    legs.forEach((l, i) => {
      l.rotation.x += ((running ? Math.sin(t + i * Math.PI) * 0.9 : sulking ? -1.35 : 0) - l.rotation.x) * (running ? 1 : k);
      l.rotation.y = sulking ? (i ? 1 : -1) * 0.3 : 0;
    });
    // Arms up while running, reaching out when he is close, and in his lap when he gives up.
    arms.forEach((a, i) => {
      const s = i ? 1 : -1;
      a.rotation.x += ((running ? (close ? 0.9 : 0) + Math.sin(t + i * Math.PI) * 0.35 : sulking ? 0.5 : 0) - a.rotation.x) * k;
      if (flat) a.rotation.x += (1.3 - a.rotation.x) * k * 2;
      a.rotation.z += ((sulking ? -s * 1.75 : running ? -s * 0.2 : 0) - a.rotation.z) * k;
    });
    head.rotation.x += ((sulking ? 0.5 : running ? -0.1 + Math.sin(t * 2) * 0.06 : -0.3) - head.rotation.x) * k;
    head.rotation.y = sulking ? Math.sin(sim.time * 2.2) * 0.35 : 0; // shaking it in disbelief
    jaw.rotation.x += ((close || b.time < 1.2 ? 0.65 : running ? 0.18 + Math.sin(t) * 0.1 : 0.05) - jaw.rotation.x) * k;
  }

  private drawTracks(sim: Sim): void {
    if (sim.state !== 'ski') {
      this.trackLast = null;
      return;
    }
    const a = this.trackLast;
    if (a && Math.hypot(sim.x - a[0], sim.y - a[1]) < 0.35) return;
    this.trackLast = [sim.x, sim.y];
    if (!a) return;
    const d = Math.atan2(sim.x - a[0], sim.y - a[1]);
    const slip = Math.abs(sim.heading - sim.going) * 0.5;
    this.tracks.forEach((m, i) => {
      const p = m.geometry.attributes.position as THREE.BufferAttribute;
      const mid = (i ? 1 : -1) * 0.24;
      const w = 0.09 + slip * 0.5;
      let n = this.trackAt * 4;
      for (const [x, y] of [a, [sim.x, sim.y]])
        for (const e of [mid - w, mid + w]) {
          const px = x + Math.cos(d) * e;
          const py = y - Math.sin(d) * e;
          p.setXYZ(n++, px, this.h(px, py) + 0.025, py);
        }
      p.needsUpdate = true;
    });
    this.trackAt = (this.trackAt + 1) % TRACK;
  }

  private drawPuffs(sim: Sim, dt: number): void {
    const slide = Math.abs(sim.heading - sim.going) * sim.speed;
    if (sim.state === 'ski' && dt && Math.random() < slide * 0.35 * dt * 60) {
      const p = this.puff[(this.puffNext = (this.puffNext + 1) % PUFFS)];
      const out = Math.sign(sim.going - sim.heading);
      p.p.set(sim.x, this.h(sim.x, sim.y) + 0.1, sim.y);
      p.v.set(out * (2 + Math.random() * 3) + Math.sin(sim.going) * sim.speed * 0.5, 1.5 + Math.random() * 2.5, Math.cos(sim.going) * sim.speed * 0.5);
      p.r = 0.07 + Math.random() * 0.15;
      p.t = 0;
    }
    // Two plumes off the backs of the skis, longer and thicker the faster you go.
    if (sim.state === 'ski' && this.rush > 0.15)
      for (let n = this.rush * dt * 95 + Math.random(); n >= 1; n--) {
        const p = this.puff[(this.puffNext = (this.puffNext + 1) % PUFFS)];
        const side = Math.random() < 0.5 ? -1 : 1;
        const back = Math.random() * sim.speed * dt + 0.8;
        p.p.set(sim.x - Math.sin(sim.going) * back + side * 0.25, this.h(sim.x, sim.y) + 0.08, sim.y - Math.cos(sim.going) * back);
        p.v.set(side * (0.6 + Math.random() * 2.4), 1.4 + Math.random() * 3 * this.rush, sim.speed * 0.3);
        p.r = 0.12 + Math.random() * 0.3 * this.rush;
        p.t = 0;
      }
    const M = new THREE.Matrix4();
    this.puff.forEach((p, i) => {
      p.t = Math.min(1, p.t + dt / 0.8);
      p.v.y -= 9 * dt;
      p.p.addScaledVector(p.v, dt);
      const r = p.r * (1 - p.t);
      this.puffs.setMatrixAt(i, M.makeScale(r, r, r).setPosition(p.p));
    });
    this.puffs.instanceMatrix.needsUpdate = true;
  }

  private aim(sim: Sim, dt: number): void {
    // During a hunt, pull back and make room behind the skier. Start early enough to see him arrive.
    const hunted = sim.yeti.state === 'hunt' || (sim.yeti.state === 'near' && sim.nextHunt - sim.y < 38);
    this.lift += (((hunted ? 1.14 : 0.92) + this.rush * 0.13) - this.lift) * ease(dt, 1.5);
    this.back += ((hunted ? 1 : 0) - this.back) * ease(dt, 1.5);
    this.close += ((this.ending ? 1 : 0) - this.close) * (dt ? ease(dt, 3.5) : 0);
    // Stay with the START sign until it is in pieces
    const launch = this.fromTop && !this.ending ? behind(sim.time) : 0;
    this.near += ((this.title ? 1 : launch * 0.95) - this.near) * (dt ? ease(dt, launch && !this.title ? 9 : 3.2) : 0);
    const upright = this.camera.aspect < 1;
    let tall = THREE.MathUtils.lerp(this.tall * this.lift, this.camp.frame(this.camera.aspect).tall, this.near);
    tall = THREE.MathUtils.lerp(tall, (upright ? 8 / this.camera.aspect : 10.5) * (this.size > 1.5 ? 1.25 : 1), this.close);
    const tilt = 0.84;
    // How far down the slope the middle of the picture lies.
    const lead = (tall / Math.sin(tilt)) * THREE.MathUtils.lerp(0.3, 0.06, this.back);
    this.focus.x += (sim.x + Math.sin(sim.going) * 2 - this.focus.x) * ease(dt, 5);
    this.focus.z = sim.y;
    this.base += (this.h(sim.x, sim.y) - this.base) * ease(dt, 4);
    const g = new THREE.Vector3(this.focus.x, this.base + sim.z * 0.35, this.focus.z + lead);
    const start = this.camp.frame(this.camera.aspect);
    g.lerp(new THREE.Vector3(start.x, 0, start.z), this.near);
    this.aside += ((this.results ? 1 : 0) - this.aside) * (dt ? ease(dt, 4) : 0);
    if (this.ending) g.lerp(new THREE.Vector3(this.ending.focus.x, this.h(sim.x, sim.y) + 1.6, this.ending.focus.y + 0.6), this.close);
    if (this.results) {
      g.x += upright ? 0 : tall * this.camera.aspect * 0.2 * this.aside;
      g.z += upright ? (tall / Math.sin(tilt)) * 0.33 * this.aside : 0;
    }
    this.jolt.multiplyScalar(Math.exp(-dt * 9));
    g.x += this.jolt.x;
    g.z += this.jolt.y;
    const dist = tall / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
    this.shake = Math.max(0, this.shake - dt * 1.6);
    const j = this.calm ? 0 : this.shake ** 2 * 0.8 + Math.max(0, this.rush - 0.75) * 0.09;
    this.camera.position.set(
      g.x + Math.sin(this.angle) * Math.cos(tilt) * dist + (Math.random() - 0.5) * j,
      g.y + Math.sin(tilt) * dist + (Math.random() - 0.5) * j,
      g.z + Math.cos(this.angle) * Math.cos(tilt) * dist,
    );
    this.camera.lookAt(g);
    // The shadow map covers just what can be seen, and moves in whole steps so edges don't crawl.
    const half = tall * Math.max(0.8, this.camera.aspect * 0.62);
    const c = this.sun.shadow.camera;
    if (Math.abs(c.right - half) > 1) {
      c.left = c.bottom = -half;
      c.right = c.top = half;
      c.near = 1;
      c.far = 150;
      c.updateProjectionMatrix();
    }
    const snap = (v: number) => Math.round(v / 2) * 2;
    this.sun.target.position.set(snap(g.x), 0, snap(g.z));
    this.sun.position.copy(this.sun.target.position).add(new THREE.Vector3(-42, 33, -30));
  }

  /** The lodge as it is seen now, for the trail map to start from. */
  get porch(): { camera: THREE.PerspectiveCamera; lodge: THREE.Vector3; skier: THREE.Vector3; camp?: Camp } {
    return { camera: this.camera, lodge: this.camp.lodge.position, skier: this.skier.root.position, camp: this.title ? this.camp : undefined };
  }

  /** The point on the slope under a point on the screen. */
  ground(px: number, py: number): { x: number; y: number } {
    const v = new THREE.Vector3((px / innerWidth) * 2 - 1, 1 - (py / innerHeight) * 2, 0.5).unproject(this.camera);
    const d = v.sub(this.camera.position);
    const k = (this.base - this.camera.position.y) / d.y;
    return { x: this.camera.position.x + d.x * k, y: this.camera.position.z + d.z * k };
  }

  /** Where a point on the slope lands on the screen, in pixels. */
  project(x: number, y: number, up: number): { x: number; y: number } {
    const v = new THREE.Vector3(x, this.h(x, y) + up, y).project(this.camera);
    return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight };
  }
}
