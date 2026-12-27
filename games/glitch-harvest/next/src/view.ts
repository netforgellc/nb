// Draws a run with simple shapes. Reads the simulation and never changes it.
import * as THREE from 'three';
import { HALF_H, HALF_W, PAD_R, rngFrom, wrapX, wrapY } from './board';
import { G, type Rule } from './glitch';
import { dims, shade } from './shade';
import { T, type Kind, type Sim } from './sim';
import { V, type Heli } from './visitors';

/** Color, size, and height compared to width. Worth more means bigger. */
const LOOK: Record<Exclude<Kind, 'crown'>, [string, number, number]> = {
  cherry: ['#f0102c', 0.28, 1],
  strawberry: ['#ff5fa8', 0.35, 1.2],
  lemon: ['#ffe93a', 0.35, 0.85],
  orange: ['#ff8a1f', 0.42, 1],
  apple: ['#8dff4a', 0.42, 1],
  grapes: ['#b06bff', 0.48, 1.2],
  pineapple: ['#ffc04a', 0.52, 1.55],
  melon: ['#3fe08a', 0.62, 0.9],
};
const PITCH = (56 * Math.PI) / 180;
const FRUITS = 260;
const SKULLS = 64;

const hide = new THREE.Matrix4().makeScale(0, 0, 0);
const m = new THREE.Matrix4();
const q = new THREE.Quaternion();
const p = new THREE.Vector3();
const s = new THREE.Vector3();
const up = new THREE.Vector3(0, 1, 0);

/** What each rule looks like, in a tear and on the whole board. */
export const TINT: Record<Rule, string> = { ice: '#bfeaff', wrap: '#00e5ff', dark: '#ffe08a', tilt: '#ffa53a' };
const RULE_NO: Record<Rule, number> = { ice: 0, wrap: 1, dark: 2, tilt: 3 };

/** A set of the same shape, refilled every frame. */
class Swarm {
  mesh: THREE.InstancedMesh;
  private n = 0;
  /** While the edges are joined, everything is drawn at its copy nearest to this place. */
  static near: THREE.Vector3 | null = null;
  constructor(scene: THREE.Scene, geo: THREE.BufferGeometry, mat: THREE.Material, private most: number) {
    this.mesh = new THREE.InstancedMesh(geo, mat, most);
    this.mesh.frustumCulled = false;
    this.mesh.setColorAt(0, new THREE.Color('white'));
    scene.add(this.mesh);
  }
  add(x: number, y: number, z: number, w: number, h = w, turn = 0, color?: THREE.Color): void {
    if (this.n >= this.most) return;
    if (Swarm.near) {
      x = Swarm.near.x + wrapX(x - Swarm.near.x);
      z = Swarm.near.z + wrapY(z - Swarm.near.z);
    }
    m.compose(p.set(x, y, z), q.setFromAxisAngle(up, turn), s.set(w, h, w));
    this.mesh.setMatrixAt(this.n, m);
    if (color) this.mesh.setColorAt(this.n, color);
    this.n++;
  }
  done(): void {
    for (let i = this.n; i < this.mesh.count; i++) this.mesh.setMatrixAt(i, hide);
    this.mesh.count = Math.max(1, this.n);
    if (!this.n) this.mesh.setMatrixAt(0, hide);
    this.n = 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

const lit = (color: string, glow = 0) => dims(new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: glow }));

/** A soft round spot of light. */
function glow(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const fade = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  fade.addColorStop(0, 'rgba(255,255,255,.6)');
  fade.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = fade;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/** A hole in the picture: broken blocks round the rim, and the rule's own pattern inside. */
const tearMaterial = () =>
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uR: { value: 1 }, uOpen: { value: 0 }, uTime: { value: 0 }, uRule: { value: 0 }, uTint: { value: new THREE.Color() } },
    vertexShader: 'varying vec2 vAt; void main() { vAt = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `
      varying vec2 vAt;
      uniform float uR, uOpen, uTime, uRule;
      uniform vec3 uTint;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main() {
        vec2 cell = floor(vAt * 2.);
        float d = length((cell + .5) / 2.) / (uR * max(uOpen, .01));
        float n = hash(cell);
        // A new pattern of blocks about once a second, a few at a time.
        float slow = hash(cell + floor(uTime * .8 + n * 7.));
        float rim = smoothstep(.72, 1., d + (n - .5) * .22);
        if (d + (n - .5) * .3 > 1.12) discard;
        vec3 inside;
        float a;
        float r = length(vAt);
        if (uRule < .5) { inside = mix(uTint, vec3(1.), step(.86, fract((vAt.x + vAt.y) * .35 + n * .03))); a = .55; }
        else if (uRule < 1.5) { inside = mix(vec3(.02, 0., .08), uTint, step(.55, fract(r * 1.1 - uTime * .7))); a = .92; }
        else if (uRule < 2.5) { inside = vec3(.01, .01, .02); a = .6; }
        else {
          // A pit: steps going down, each darker than the last.
          float deep = 1. - floor(r / uR * 5.) / 5.;
          inside = mix(uTint * .75, vec3(.06, .02, 0.), deep);
          a = .55 + .4 * deep;
        }
        vec3 block = slow < .3 ? vec3(1., .17, .84) : slow < .55 ? vec3(0., .94, 1.) : slow < .92 ? vec3(.05, .02, .12) : vec3(1.);
        float edge = step(.5, rim);
        gl_FragColor = vec4(mix(inside, block, edge), mix(a, .95, edge));
        #include <colorspace_fragment>
      }`,
  });

export class View {
  renderer = new THREE.WebGLRenderer({ antialias: true });
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(32, 1, 1, 200);
  private world = new THREE.Group();
  private robot = new THREE.Group();
  private rim = new THREE.Group();
  private seam = new THREE.MeshBasicMaterial();
  /** Copies of the board beyond the edges, for when they are joined. */
  private copies: THREE.Object3D[] = [];
  private frost: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private tears: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>[] = [];
  /** How strongly each whole-board glitch shows, easing in and out. */
  private much: Record<Rule, number> = { ice: 0, wrap: 0, dark: 0, tilt: 0 };
  /** Fewer moving blocks and no picture tearing. */
  calm = false;
  private pads: THREE.Mesh[] = [];
  private hopperMats: THREE.MeshLambertMaterial[] = [];
  private cone: THREE.Mesh;
  private ring: THREE.Mesh;
  private balls: Swarm;
  private crowns: Swarm;
  private shades: Swarm;
  private heads: Swarm;
  private jaws: Swarm;
  private eyes: Swarm;
  /** Skulls' eyes in the dark: drawn over everything, so a skull facing away or behind a part still shows. */
  private glints: Swarm;
  private halos: Swarm;
  private bits: Swarm;
  private body: Swarm;
  private guests: Record<'yeti' | 'heli', THREE.Group>;
  private rotor = new THREE.Group();
  private arms: THREE.Mesh[] = [];
  /** The strip a helicopter is about to strafe. */
  private strip: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private spots: { rim: THREE.Mesh; fill: THREE.Mesh }[] = [];
  private flying: { x: number; y: number; z: number; vx: number; vy: number; vz: number; left: number; color: THREE.Color }[] = [];
  private colors = Object.fromEntries(Object.entries(LOOK).map(([k, v]) => [k, new THREE.Color(v[0])]));
  private focus = new THREE.Vector3();
  private away = 30;
  private shake = 0;
  private time = 0;
  wide = 1;
  high = 1;

  constructor(host: HTMLElement) {
    host.append(this.renderer.domElement);
    this.scene.background = new THREE.Color('#04140d');
    this.scene.add(new THREE.HemisphereLight('#eaf6ff', '#406050', 1.5));
    const sun = new THREE.DirectionalLight('#fff2dc', 1.7);
    sun.position.set(-6, 12, 5);
    this.scene.add(sun, this.world, this.rim, this.robot);

    const box = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      b.position.set(x, y, z);
      this.robot.add(b);
      return b;
    };
    // The robot faces +x.
    const [yellow, dark, eye] = [lit('#ffb020', 0.15), lit('#2a2e3d'), lit('#6ff5ff', 1)];
    for (const side of [-0.5, 0.5]) box(1.4, 0.5, 0.35, dark, 0, 0.25, side);
    box(1, 0.6, 0.8, yellow, 0, 0.7, 0);
    box(0.7, 0.6, 0.9, yellow, 0.1, 1.3, 0);
    box(0.08, 0.36, 0.7, dark, 0.46, 1.32, 0);
    box(0.06, 0.2, 0.16, eye, 0.5, 1.34, -0.18);
    box(0.06, 0.2, 0.16, eye, 0.5, 1.34, 0.18);

    const white = lit('#ffffff');
    this.balls = new Swarm(this.scene, new THREE.SphereGeometry(1, 14, 10), white, FRUITS);
    const crown = new THREE.CylinderGeometry(1.25, 0.9, 1, 7, 1, true);
    const at = crown.attributes.position;
    for (let i = 0; i < at.count; i++) if (at.getY(i) > 0 && i % 2) at.setY(i, 0);
    crown.computeVertexNormals();
    this.crowns = new Swarm(this.scene, crown, dims(new THREE.MeshLambertMaterial({ color: '#ffd23a', emissive: '#ffb000', emissiveIntensity: 0.7, side: THREE.DoubleSide })), 40);
    this.shades = new Swarm(this.scene, new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.35, depthWrite: false }), FRUITS + SKULLS + 1);
    this.heads = new Swarm(this.scene, new THREE.SphereGeometry(0.62, 16, 12), white, SKULLS);
    this.jaws = new Swarm(this.scene, new THREE.BoxGeometry(0.6, 0.4, 0.7).translate(0.2, 0, 0), white, SKULLS);
    this.eyes = new Swarm(this.scene, new THREE.SphereGeometry(0.17, 8, 6), new THREE.MeshBasicMaterial({ color: '#fff' }), SKULLS * 2);
    this.halos = new Swarm(this.scene, new THREE.PlaneGeometry(1, 1).rotateX(PITCH - Math.PI / 2), new THREE.MeshBasicMaterial({ map: glow(), transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false }), SKULLS);
    this.glints = new Swarm(this.scene, new THREE.SphereGeometry(0.2, 8, 6), new THREE.MeshBasicMaterial({ depthTest: false, transparent: true }), SKULLS * 2);
    this.halos.mesh.renderOrder = 8;
    this.glints.mesh.renderOrder = 9;
    this.bits = new Swarm(this.scene, new THREE.BoxGeometry(0.22, 0.22, 0.22), new THREE.MeshBasicMaterial(), 900);
    this.cone = new THREE.Mesh(new THREE.ConeGeometry(0.7, 1.2, 4).rotateX(Math.PI), lit('#b4ff39', 0.8));
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.2, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ff4d5e', transparent: true, depthTest: false }));
    this.scene.add(this.cone, this.ring);
    // A sheet over everything in view, for ice.
    this.frost = new THREE.Mesh(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
    this.frost.position.y = 0.015;
    this.frost.renderOrder = 1;
    this.scene.add(this.frost);
    for (let i = 0; i < 4; i++) {
      const t = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), tearMaterial());
      t.renderOrder = 2;
      this.tears.push(t);
      this.scene.add(t);
    }
    this.shades.mesh.renderOrder = 3;
    this.body = new Swarm(this.scene, new THREE.SphereGeometry(1, 14, 10), white, 40);

    // Stand-ins for the visitors, all facing +x.
    const add = (to: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
      const b = new THREE.Mesh(geo, mat);
      b.position.set(x, y, z);
      to.add(b);
      return b;
    };
    const ball = (r: number) => new THREE.SphereGeometry(r, 14, 10);
    const cube = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
    const [yeti, heli] = [new THREE.Group(), new THREE.Group()];
    const [fur, blue] = [lit('#dcecff'), lit('#4c86c6')];
    add(yeti, ball(1), fur, 0, 1.2, 0).scale.y = 1.2;
    add(yeti, ball(0.72), fur, 0.25, 2.5, 0);
    add(yeti, ball(0.5), blue, 0.6, 2.45, 0);
    for (const side of [-1, 1]) {
      add(yeti, ball(0.12), new THREE.MeshBasicMaterial({ color: '#ffe95a' }), 1.04, 2.62, side * 0.2);
      add(yeti, cube(0.6, 0.35, 0.5), blue, 0.2, 0.18, side * 0.5);
      const arm = add(yeti, new THREE.CapsuleGeometry(0.27, 0.9, 4, 8), fur, 0.35, 1.6, side * 1.05);
      this.arms.push(arm);
    }
    const [olive, black] = [lit('#6f7f3c', 0.2), lit('#20242a')];
    add(heli, ball(0.9), olive, 0, 0, 0).scale.set(1.7, 1, 0.9);
    add(heli, ball(0.6), lit('#7fd8ff', 0.4), 0.95, 0.15, 0);
    add(heli, cube(2.6, 0.3, 0.3), olive, -2.2, 0.2, 0);
    add(heli, cube(0.5, 1, 0.15), olive, -3.4, 0.5, 0);
    add(heli, cube(0.4, 0.2, 2.4), black, 0.1, -0.5, 0);
    add(this.rotor, cube(6.4, 0.06, 0.3), black, 0, 1.1, 0);
    add(this.rotor, cube(0.3, 0.06, 6.4), black, 0, 1.1, 0);
    heli.add(this.rotor);
    this.guests = { yeti, heli };
    this.scene.add(yeti, heli);
    // Warnings on the ground are never dimmed.
    const warn = (opacity: number) => new THREE.MeshBasicMaterial({ color: '#ff1030', transparent: true, opacity, depthWrite: false });
    this.strip = new THREE.Mesh(new THREE.PlaneGeometry(V.heliReach * 2, V.heliWide * 2).rotateX(-Math.PI / 2), warn(0.4));
    this.strip.renderOrder = 4;
    this.scene.add(this.strip);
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
      this.scene.add(rim, fill);
    }
    this.resize();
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
    const drop = (o: THREE.Object3D) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      const mat = o.material as THREE.MeshLambertMaterial;
      mat.map?.dispose();
      mat.dispose();
    };
    this.world.traverse(drop);
    this.rim.traverse(drop);
    this.world.clear();
    this.rim.clear();
    this.copies.forEach((c) => c.removeFromParent());
    this.much = { ice: 0, wrap: 0, dark: 0, tilt: 0 };
    this.pads = [];
    this.hopperMats = [];
    this.flying = [];
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, HALF_H * 2).rotateX(-Math.PI / 2), dims(new THREE.MeshBasicMaterial({ map: this.paint(sim) })));
    this.world.add(ground);
    const solid = (w: number, h: number, d: number, color: string, x: number, z: number, y = h / 2) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lit(color));
      b.position.set(x, y, z);
      this.world.add(b);
      return b;
    };
    for (const side of [-1, 1]) {
      this.rim.add(solid(HALF_W * 2 + 2, 0.7, 1, '#b98a3a', 0, side * (HALF_H + 0.5)), solid(1, 0.7, HALF_H * 2, '#b98a3a', side * (HALF_W + 0.5), 0));
    }
    for (const a of sim.board.parts) {
      if (a.kind === 'capacitor') {
        const c = new THREE.Mesh(new THREE.CylinderGeometry(a.r, a.r, 1.7, 18), lit('#3d5c94'));
        c.position.set(a.x, 0.85, a.y);
        const top = new THREE.Mesh(new THREE.CylinderGeometry(a.r! * 0.85, a.r! * 0.85, 0.05, 18), lit('#c9ccd0'));
        top.position.set(a.x, 1.72, a.y);
        this.world.add(c, top);
      } else if (a.kind === 'chip') {
        solid(a.hw * 2, 0.7, a.hh * 2, '#30343f', a.x, a.y, 0.45);
        for (let i = 0; i < 4; i++) solid(0.25, 0.15, a.hh * 2 + 0.5, '#aeb4bb', a.x + a.hw * (-0.75 + i * 0.5), a.y);
      } else if (a.kind === 'resistor') {
        solid(a.hw * 2, 0.8, a.hh * 2, '#d2b083', a.x, a.y);
        const across = a.hw > a.hh;
        for (const [i, c] of ['#b03a26', '#222222', '#e09a2a'].entries()) solid(across ? 0.3 : a.hw * 2.04, 0.83, across ? a.hh * 2.04 : 0.3, c, a.x + (across ? i - 1 : 0), a.y + (across ? 0 : i - 1));
      }
    }
    for (const h of sim.board.hoppers) {
      const body = solid(h.body.hw * 2, 1.8, h.body.hh * 2, '#4a505c', h.body.x, h.body.y);
      this.hopperMats.push(body.material as THREE.MeshLambertMaterial);
      solid(h.body.hw * 1.6, 0.05, h.body.hh * 1.5, '#0a0c10', h.body.x, h.body.y, 1.82);
      const pad = new THREE.Mesh(new THREE.RingGeometry(PAD_R - 0.25, PAD_R, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#b4ff39', transparent: true }));
      pad.position.set(h.x, 0.03, h.y);
      this.world.add(pad);
      this.pads.push(pad);
    }
    // Where the edges meet, a glowing seam. Only seen once the walls are down.
    const seam = (this.seam = new THREE.MeshBasicMaterial({ color: '#00e5ff' }));
    for (const [w, d, x, z] of [[HALF_W * 2, 0.12, 0, HALF_H], [0.12, HALF_H * 2, HALF_W, 0]]) {
      const line = new THREE.Mesh(new THREE.BoxGeometry(w, 0.04, d), seam);
      line.position.set(x, 0, z);
      this.world.add(line);
    }
    this.copies = [0, 1, 2].map(() => this.world.clone());
    for (const c of this.copies) c.visible = false;
    this.scene.add(...this.copies);
    this.focus.set(sim.robot.x, 0, sim.robot.y);
  }

  /** The bare board: dark green with quiet copper traces, so there is something to see moving past. */
  private paint(sim: Sim): THREE.Texture {
    const k = 32;
    const c = document.createElement('canvas');
    [c.width, c.height] = [HALF_W * 2 * k, HALF_H * 2 * k];
    const g = c.getContext('2d')!;
    g.fillStyle = '#0b3a26';
    g.fillRect(0, 0, c.width, c.height);
    const rng = rngFrom(sim.seed + 5);
    g.lineWidth = 0.12 * k;
    g.lineJoin = 'round';
    for (let b = 0; b < 42; b++) {
      let [x, y] = [rng() * c.width, rng() * c.height];
      const n = 2 + Math.floor(rng() * 5);
      const first = Math.floor(rng() * 4) * 2;
      const legs = Array.from({ length: 4 }, () => [rng() < 0.5 ? -1 : 1, (2 + rng() * 5) * k]);
      g.strokeStyle = g.fillStyle = rng() < 0.3 ? '#5f5a2c' : '#17553a';
      for (let i = 0; i < n; i++) {
        let way = first;
        let [px, py] = [x, y];
        g.beginPath();
        g.moveTo(px, py);
        for (const [turn, long] of legs) {
          px += Math.cos((way * Math.PI) / 4) * long;
          py += Math.sin((way * Math.PI) / 4) * long;
          g.lineTo(px, py);
          way += turn;
        }
        g.stroke();
        g.beginPath();
        g.arc(px, py, 0.18 * k, 0, 7);
        g.fill();
        x += Math.abs(Math.sin((first * Math.PI) / 4)) * 0.42 * k;
        y += Math.abs(Math.cos((first * Math.PI) / 4)) * 0.42 * k;
      }
    }
    g.fillStyle = '#2f7a56';
    g.font = `800 ${2 * k}px system-ui, sans-serif`;
    g.textAlign = 'center';
    g.fillText('GLITCH HARVEST', (sim.board.start.x + HALF_W) * k, (sim.board.start.y + HALF_H + 4) * k);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }

  burst(x: number, y: number, color: string, n: number, fast = 6): void {
    const c = new THREE.Color(color);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28;
      const v = fast / 3 + Math.random() * fast;
      this.flying.push({ x, y: 0.8, z: y, vx: Math.cos(a) * v, vy: 3 + Math.random() * 6, vz: Math.sin(a) * v, left: 0.6 + Math.random() * 0.3, color: c });
    }
  }
  splat = (x: number, y: number, kind: Kind) => this.burst(x, y, kind === 'crown' ? '#ffd23a' : LOOK[kind][0], 7);
  jolt = (much: number) => void (this.shake = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : much);

  private fruit(kind: Kind, x: number, y: number, lift: number, size: number, turn: number): void {
    this.shades.add(x, 0.04, y, 0.45 * size);
    if (kind === 'crown') return this.crowns.add(x, 0.55 + lift, y, 0.5 * size, 0.7 * size, turn);
    const [, w, h] = LOOK[kind];
    this.balls.add(x, w * h + lift, y, w * size, w * h * size, turn, this.colors[kind]);
  }

  draw(sim: Sim, dt: number): void {
    this.time += dt;
    const t = this.time;
    const r = sim.robot;
    // The camera eases to a point a little ahead, and stops near the edge of the board.
    const seen = (this.away * Math.tan((this.camera.fov * Math.PI) / 360) * this.camera.aspect) * 0.8;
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

    Swarm.near = sim.loop ? this.focus : null;
    this.glitch(sim, dt);

    const me = this.near(r.x, r.y);
    this.robot.position.set(me.x, Math.hypot(r.vx, r.vy) > 1 ? Math.abs(Math.sin(t * 22)) * 0.04 : 0, me.y);
    this.robot.rotation.y = -r.face;
    this.robot.visible = sim.over === 'skull' ? Math.sin(t * 20) > 0 : r.safe <= 0 || !!sim.feed || Math.sin(t * 19) > -0.3;
    this.shades.add(r.x, 0.035, r.y, 0.95);

    for (const f of sim.fruit) {
      const grown = Math.min(1, f.age * 3);
      // About to vanish: shrink in and out, slowly enough not to flash.
      const going = f.ttl < 2 ? 0.7 + 0.3 * Math.sin(t * 14) : 1;
      this.fruit(f.kind, f.x, f.y, 0.12 + Math.sin(t * 3 + f.id) * 0.08, grown * going, t + f.id);
    }
    sim.line.forEach((f, i) => this.fruit(f.kind, f.x, f.y, Math.max(0, Math.sin(t * 9 - i * 0.7)) * 0.12, 1, 0));
    for (const f of sim.feed?.items ?? []) {
      const b = sim.board.hoppers[sim.feed!.hopper].body;
      this.fruit(f.kind, f.x, f.y, 2.6 * Math.max(0, 1 - sim.dist(f, b) / 3), 1, 0);
    }
    for (const b of sim.shots) this.fruit(b.kind, b.x, b.y, 0.5, 1.15, t * 9);

    for (const a of sim.skulls) {
      const out = 1 - Math.max(0, a.rise) / T.skullRise;
      if (out < 1) this.shades.add(a.x, 0.045, a.y, 1.1);
      const to = sim.delta(a, r);
      const face = a.stun > 0 ? t * 8 : a.hunting ? Math.atan2(to.y, to.x) : Math.atan2(a.vy, a.vx);
      const y = 0.9 * out - 0.6 * (1 - out) + Math.sin(t * 4 + a.id) * 0.08;
      const [cx, cz] = [Math.cos(face), Math.sin(face)];
      const unlit = this.much.dark > 0.5 || sim.glitches.at('dark', a);
      const look = a.stun > 0 ? GRAY : BONE;
      this.shades.add(a.x, 0.04, a.y, 0.6 * out);
      this.heads.add(a.x, y, a.y, 1, 1, -face, look);
      this.jaws.add(a.x, y - 0.45, a.y, 1, 1, -face, look);
      if (unlit) {
        // Two eyes side by side on the screen whichever way it faces, leaning towards where it is going.
        const color = a.hunting ? RED : AMBER;
        const wide = a.hunting ? 1.35 : 1.1;
        this.halos.add(a.x, y + 0.1, a.y, (a.hunting ? 4.2 : 3) * out, undefined, 0, color);
        for (const e of [-1, 1]) this.glints.add(a.x + 0.25 * e + cx * 0.22, y + 0.12, a.y + cz * 0.22, wide * (0.3 + 0.7 * out), undefined, 0, color);
      } else for (const e of [-1, 1]) this.eyes.add(a.x + cx * 0.5 - cz * 0.24 * e, y + 0.12, a.y + cz * 0.5 + cx * 0.24 * e, a.hunting ? 1.25 : 1, undefined, 0, a.hunting ? RED : BLACK);
    }

    this.flying = this.flying.filter((b) => {
      b.vy -= 18 * dt;
      b.x += b.vx * dt;
      b.y = Math.max(0.1, b.y + b.vy * dt);
      b.z += b.vz * dt;
      b.left -= dt;
      this.bits.add(b.x, b.y, b.z, Math.min(1, b.left * 3), undefined, b.left * 9, b.color);
      return b.left > 0;
    });
    this.visitor(sim, dt);
    for (const w of [this.body, this.balls, this.crowns, this.shades, this.heads, this.jaws, this.eyes, this.halos, this.glints, this.bits]) w.done();

    this.pads.forEach((pad, i) => {
      const on = i === sim.open;
      (pad.material as THREE.MeshBasicMaterial).opacity = on ? 1 : 0.12;
      pad.scale.setScalar(on ? 1 + Math.sin(t * 5) * 0.04 : 1);
      const busy = sim.feed?.hopper === i;
      this.hopperMats[i].color.set(on || busy ? '#d8402f' : '#4a505c');
      this.hopperMats[i].emissive.set(on || busy ? '#7a1c10' : '#000');
      this.hopperMats[i].emissiveIntensity = 1;
    });
    const h = sim.board.hoppers[sim.open].body;
    const top = this.near(h.x, h.y);
    this.cone.position.set(top.x, 3.4 + Math.sin(t * 4) * 0.25, top.y);
    this.cone.rotation.y = t * 2;
    this.ring.visible = !!sim.target && sim.line.length > 0 && !sim.over;
    if (sim.target) {
      const at = this.near(sim.target.x, sim.target.y);
      this.ring.position.set(at.x, 0.06, at.y);
    }
    this.renderer.render(this.scene, this.camera);
  }

  private visitor(sim: Sim, dt: number): void {
    const v = sim.visitors.now;
    const t = this.time;
    const { yeti, heli } = this.guests;
    yeti.visible = v?.kind === 'yeti';
    heli.visible = v?.kind === 'heli';
    this.strip.visible = v?.kind === 'heli' && v.phase !== 'turn';
    if (v?.kind === 'yeti') {
      const at = this.near(v.x, v.y);
      const out = Math.min(1, v.age / V.rise) * (v.sit && !v.full ? Math.min(1, v.sit) : 1) * (v.full ? Math.min(1, v.sit * 1.5) : 1);
      const moving = Math.hypot(v.vx, v.vy) > 1;
      const down = v.sit ? 0.55 : 0;
      yeti.position.set(at.x, (out - 1) * 3.4 - down + (moving ? Math.abs(Math.sin(t * 8)) * 0.18 : 0), at.y);
      if (moving) yeti.rotation.y += this.turn(yeti.rotation.y, -Math.atan2(v.vy, v.vx)) * (1 - Math.exp(-8 * dt));
      yeti.rotation.x = moving ? Math.sin(t * 8) * 0.12 : 0;
      // Arms out while chasing, to the mouth while eating.
      this.arms.forEach((arm, i) => {
        const side = i ? 1 : -1;
        const eats = v.chew > 0;
        arm.rotation.z = v.sit ? 0.3 : eats ? -1.9 + Math.sin(t * 14) * 0.2 : -1.3 + Math.sin(t * 8 + i * 3) * 0.25;
        arm.position.set(eats ? 0.75 : 0.45, eats ? 2 : 1.7, side * (eats ? 0.5 : 1));
      });
      this.shades.add(at.x, 0.045, at.y, 1.4 * out);
    }
    if (v?.kind === 'heli') this.fly(v, dt);
    this.spots.forEach(({ rim, fill }, i) => {
      const m = v?.kind === 'fireworks' ? v.marks[i] : undefined;
      rim.visible = fill.visible = !!m;
      if (!m) return;
      const at = this.near(m.x, m.y);
      rim.position.set(at.x, 0.06, at.y);
      fill.position.set(at.x, 0.05, at.y);
      fill.scale.setScalar(Math.max(0.01, 1 - m.left / V.shellFalls));
      // The shell comes down in the last moments.
      if (m.left < 0.7) for (let n = 0; n < 5; n++) this.bits.add(at.x, 0.5 + (m.left + n * 0.03) * 26, at.y, n ? 1.6 - n * 0.25 : 3, undefined, t * 9, n ? GOLD : BONE);
    });
    if (v?.kind === 'snake') {
      const out = v.sink ? 1 - v.sink / 1.2 : Math.min(1, v.age / V.rise);
      for (let i = v.segs.length - 1; i >= 0; i--) {
        const s = v.segs[i];
        const end = i === 0 || i === v.segs.length - 1;
        this.shades.add(s.x, 0.045, s.y, 0.65 * out);
        // Bun outside, sausage at both ends and along the top.
        this.body.add(s.x, 0.5 * out - (1 - out), s.y, (i === 0 ? 0.68 : 0.56) * out, 0.5 * out, 0, end ? SAUSAGE : BUN);
        const f = v.carried[i - V.snakeLong];
        if (f) this.fruit(f.kind, s.x, s.y, 0.9 * out, 0.9, t);
        else if (!end) this.bits.add(s.x, 0.98 * out - (1 - out), s.y, 1.7, 1, -Math.atan2(s.vy, s.vx), i % 2 ? MUSTARD : SAUSAGE);
      }
      const [cx, cz] = [Math.cos(v.face), Math.sin(v.face)];
      for (const e of [-1, 1]) this.eyes.add(v.x + cx * 0.42 - cz * 0.26 * e, 0.9 * out, v.y + cz * 0.42 + cx * 0.26 * e, v.daze ? 0.7 : 1.25, undefined, 0, BLACK);
    }
  }

  private turn = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

  private fly(v: Heli, dt: number): void {
    const { heli } = this.guests;
    const l = v.line;
    const at = this.near(v.x, v.y);
    heli.position.set(at.x, 5.5, at.y);
    const want = v.phase === 'turn' && !v.passes ? Math.atan2(v.vy, v.vx) : Math.atan2(l.dy, l.dx);
    heli.rotation.y += this.turn(heli.rotation.y, -want) * (1 - Math.exp(-7 * dt));
    this.rotor.rotation.y += dt * 23;
    this.shades.add(at.x, 0.045, at.y, 1.8);
    const mid = this.near(l.x, l.y);
    this.strip.position.set(mid.x, 0.055, mid.y);
    this.strip.rotation.y = -Math.atan2(l.dy, l.dx);
    // Brightens steadily until the shots come.
    this.strip.material.opacity = v.phase === 'aim' ? 0.3 + 0.4 * (1 - v.wait / V.heliAim) : 0.5;
    if (v.phase === 'run' && dt > 0)
      for (let n = 0; n < 2; n++) {
        const side = (Math.random() - 0.5) * V.heliWide * 1.6;
        this.flying.push({ x: mid.x + l.dx * v.at - l.dy * side, y: 0.2, z: mid.y + l.dy * v.at + l.dx * side, vx: 0, vy: 4 + Math.random() * 4, vz: 0, left: 0.4, color: GOLD });
      }
  }

  /** A shell going off: a ball of stars in two colors. */
  boom(x: number, y: number): void {
    const colors = ['#ff5a7a', '#ffd23a', '#6ff5ff', '#b4ff39', '#c79bff'].sort(() => Math.random() - 0.5);
    this.burst(x, y, colors[0], 26, 11);
    this.burst(x, y, colors[1], 16, 6);
    this.jolt(0.3);
  }

  /** The copy of a place that is nearest to the middle of the picture. The place itself, unless the edges are joined. */
  private near(x: number, y: number): { x: number; y: number } {
    return Swarm.near ? { x: this.focus.x + wrapX(x - this.focus.x), y: this.focus.z + wrapY(y - this.focus.z) } : { x, y };
  }

  /** Everything that glitches change about the picture. */
  private glitch(sim: Sim, dt: number): void {
    const { much } = this;
    for (const rule of Object.keys(much) as Rule[]) much[rule] += ((sim.glitches.on(rule) ? 1 : 0) - much[rule]) * (1 - Math.exp(-5 * dt));

    // The walls sink, and the board goes on beyond them.
    const soon = sim.glitches.board.find((g) => g.rule === 'wrap' && g.warn > 0);
    this.rim.position.y = -0.8 * Math.max(much.wrap, soon ? 0.7 * (1 - soon.warn / G.boardWarn) : 0);
    this.rim.visible = !sim.loop;
    this.seam.visible = sim.loop;
    (this.scene.background as THREE.Color).set('#04140d').multiplyScalar(1 - much.dark);
    const sx = Math.sign(this.focus.x || 1) * HALF_W * 2;
    const sz = Math.sign(this.focus.z || 1) * HALF_H * 2;
    this.copies.forEach((c, i) => {
      c.visible = sim.loop;
      c.position.set(i === 1 ? 0 : sx, 0, i === 0 ? 0 : sz);
    });

    this.frost.material.color.set('#9fdcff');
    this.frost.material.opacity = much.ice * 0.42;
    // On a dark board a pale sheet of ice would glow.
    this.frost.material.opacity *= 1 - much.dark * 0.85;
    this.frost.visible = this.frost.material.opacity > 0.01;
    this.frost.position.set(this.focus.x, 0.015, this.focus.z);

    shade.uDark.value = much.dark;
    const h = this.near(sim.board.hoppers[sim.open].x, sim.board.hoppers[sim.open].y);
    const me = this.near(sim.robot.x, sim.robot.y);
    shade.uLights.value[0].set(me.x, me.y, 7.5);
    shade.uLights.value[1].set(h.x, h.y - 1.5, 6);
    let darks = 0;
    for (const v of shade.uTears.value) v.set(0, 0, 1, 0);

    this.tears.forEach((mesh, i) => {
      const t = sim.glitches.tears[i];
      mesh.visible = !!t;
      if (!t) return;
      const open = Math.min(1, t.age / G.tearOpens, t.left / 0.8);
      const at = this.near(t.x, t.y);
      mesh.position.set(at.x, 0.02, at.y);
      const u = mesh.material.uniforms;
      if (u.uR.value !== t.r || mesh.geometry.parameters.width !== t.r * 2.4) {
        mesh.geometry.dispose();
        mesh.geometry = new THREE.PlaneGeometry(t.r * 2.4, t.r * 2.4).rotateX(-Math.PI / 2);
      }
      u.uR.value = t.r;
      u.uOpen.value = open;
      u.uTime.value = this.calm ? 0 : this.time;
      u.uRule.value = RULE_NO[t.rule];
      u.uTint.value.set(TINT[t.rule]);
      if (t.rule === 'dark' && darks < 3) shade.uTears.value[darks++].set(at.x, at.y, t.r, open);
      // Blocks of broken picture hang in the air round the rim.
      for (let n = 0; n < 16; n++) {
        const a = n * 2.399 + t.id;
        const d = t.r * open * (0.9 + 0.25 * Math.sin(n * 5.3));
        const lift = 0.5 + (n % 4) * 0.6 + (this.calm ? 0 : Math.sin(this.time * 1.3 + n) * 0.25);
        this.bits.add(at.x + Math.cos(a) * d, lift * open, at.y + Math.sin(a) * d, 0.8 + (n % 3) * 0.7, undefined, 0, BLOCKS[n % 3]);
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
const BONE = new THREE.Color('#f6f0dc');
const BLOCKS = ['#ff2bd6', '#00f0ff', '#1a0f2e'].map((c) => new THREE.Color(c));
const GRAY = new THREE.Color('#7d8791');
const RED = new THREE.Color('#ff2038');
const [GOLD, BUN, SAUSAGE, MUSTARD] = ['#ffd23a', '#e0a050', '#b8402a', '#ffd21f'].map((c) => new THREE.Color(c));
const AMBER = new THREE.Color('#ffb02e');
const BLACK = new THREE.Color('#160f1c');
