// Draws a run with simple shapes. Reads the simulation and never changes it.
import * as THREE from 'three';
import { HALF_H, HALF_W, PAD_R, rngFrom } from './board';
import { T, type Kind, type Sim } from './sim';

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

/** A set of the same shape, refilled every frame. */
class Swarm {
  mesh: THREE.InstancedMesh;
  private n = 0;
  constructor(scene: THREE.Scene, geo: THREE.BufferGeometry, mat: THREE.Material, private most: number) {
    this.mesh = new THREE.InstancedMesh(geo, mat, most);
    this.mesh.frustumCulled = false;
    this.mesh.setColorAt(0, new THREE.Color('white'));
    scene.add(this.mesh);
  }
  add(x: number, y: number, z: number, w: number, h = w, turn = 0, color?: THREE.Color): void {
    if (this.n >= this.most) return;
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

const lit = (color: string, glow = 0) => new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: glow });

export class View {
  renderer = new THREE.WebGLRenderer({ antialias: true });
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(32, 1, 1, 200);
  private world = new THREE.Group();
  private robot = new THREE.Group();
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
  private bits: Swarm;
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
    this.scene.add(sun, this.world, this.robot);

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
    this.crowns = new Swarm(this.scene, crown, new THREE.MeshLambertMaterial({ color: '#ffd23a', emissive: '#ffb000', emissiveIntensity: 0.7, side: THREE.DoubleSide }), 40);
    this.shades = new Swarm(this.scene, new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.35, depthWrite: false }), FRUITS + SKULLS + 1);
    this.heads = new Swarm(this.scene, new THREE.SphereGeometry(0.62, 16, 12), white, SKULLS);
    this.jaws = new Swarm(this.scene, new THREE.BoxGeometry(0.6, 0.4, 0.7).translate(0.2, 0, 0), white, SKULLS);
    this.eyes = new Swarm(this.scene, new THREE.SphereGeometry(0.17, 8, 6), new THREE.MeshBasicMaterial({ color: '#fff' }), SKULLS * 2);
    this.bits = new Swarm(this.scene, new THREE.BoxGeometry(0.22, 0.22, 0.22), white, 200);
    this.cone = new THREE.Mesh(new THREE.ConeGeometry(0.7, 1.2, 4).rotateX(Math.PI), lit('#b4ff39', 0.8));
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.2, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ff4d5e', transparent: true, depthTest: false }));
    this.scene.add(this.cone, this.ring);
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
    this.world.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      const mat = o.material as THREE.MeshLambertMaterial;
      mat.map?.dispose();
      mat.dispose();
    });
    this.world.clear();
    this.pads = [];
    this.hopperMats = [];
    this.flying = [];
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, HALF_H * 2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: this.paint(sim) }));
    this.world.add(ground);
    const solid = (w: number, h: number, d: number, color: string, x: number, z: number, y = h / 2) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lit(color));
      b.position.set(x, y, z);
      this.world.add(b);
      return b;
    };
    for (const side of [-1, 1]) {
      solid(HALF_W * 2 + 2, 0.7, 1, '#b98a3a', 0, side * (HALF_H + 0.5));
      solid(1, 0.7, HALF_H * 2, '#b98a3a', side * (HALF_W + 0.5), 0);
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

  burst(x: number, y: number, color: string, n: number): void {
    const c = new THREE.Color(color);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28;
      const v = 2 + Math.random() * 6;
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
    const fx = Math.max(-roomX, Math.min(roomX, r.x + r.vx * lead));
    const fz = Math.max(-HALF_H + 4, Math.min(HALF_H - 4, r.y + r.vy * lead));
    const k = 1 - Math.exp(-4 * dt);
    this.focus.x += (fx - this.focus.x) * k;
    this.focus.z += (fz - this.focus.z) * k;
    this.shake = Math.max(0, this.shake - dt * 1.2);
    const [jx, jz] = [(Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake];
    this.camera.position.set(this.focus.x + jx, Math.sin(PITCH) * this.away, this.focus.z + Math.cos(PITCH) * this.away + jz);
    this.camera.lookAt(this.focus.x + jx, 0, this.focus.z + jz);
    this.camera.updateMatrixWorld();

    this.robot.position.set(r.x, Math.hypot(r.vx, r.vy) > 1 ? Math.abs(Math.sin(t * 22)) * 0.04 : 0, r.y);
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
      this.fruit(f.kind, f.x, f.y, 2.6 * Math.max(0, 1 - Math.hypot(f.x - b.x, f.y - b.y) / 3), 1, 0);
    }
    for (const b of sim.shots) this.fruit(b.kind, b.x, b.y, 0.5, 1.15, t * 9);

    for (const a of sim.skulls) {
      const out = 1 - Math.max(0, a.rise) / T.skullRise;
      if (out < 1) this.shades.add(a.x, 0.045, a.y, 1.1);
      const face = a.stun > 0 ? t * 8 : a.hunting ? Math.atan2(r.y - a.y, r.x - a.x) : Math.atan2(a.vy, a.vx);
      const y = 0.9 * out - 0.6 * (1 - out) + Math.sin(t * 4 + a.id) * 0.08;
      const [cx, cz] = [Math.cos(face), Math.sin(face)];
      const look = a.stun > 0 ? GRAY : BONE;
      this.shades.add(a.x, 0.04, a.y, 0.6 * out);
      this.heads.add(a.x, y, a.y, 1, 1, -face, look);
      this.jaws.add(a.x, y - 0.45, a.y, 1, 1, -face, look);
      for (const e of [-1, 1]) this.eyes.add(a.x + cx * 0.5 - cz * 0.24 * e, y + 0.12, a.y + cz * 0.5 + cx * 0.24 * e, a.hunting ? 1.25 : 1, undefined, 0, a.hunting ? RED : BLACK);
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
    for (const w of [this.balls, this.crowns, this.shades, this.heads, this.jaws, this.eyes, this.bits]) w.done();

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
    this.cone.position.set(h.x, 3.4 + Math.sin(t * 4) * 0.25, h.y);
    this.cone.rotation.y = t * 2;
    this.ring.visible = !!sim.target && sim.line.length > 0 && !sim.over;
    if (sim.target) this.ring.position.set(sim.target.x, 0.06, sim.target.y);
    this.renderer.render(this.scene, this.camera);
  }

  /** Where a place on the board is on the screen, in pixels. */
  toScreen(x: number, y: number, up = 0): { x: number; y: number } {
    p.set(x, up, y).project(this.camera);
    return { x: ((p.x + 1) / 2) * this.wide, y: ((1 - p.y) / 2) * this.high };
  }

  /** Where the screen's edge is, going from the middle towards a place off the screen. Null if it is in view. */
  edge(x: number, y: number, pad: { top: number; side: number; bottom: number }): { x: number; y: number; angle: number } | null {
    const at = this.toScreen(x, y);
    const behind = p.z > 1;
    const inside = !behind && at.x > pad.side * 0.6 && at.x < this.wide - pad.side * 0.6 && at.y > pad.top * 0.6 && at.y < this.high - pad.bottom * 0.4;
    if (inside) return null;
    const dx = x - this.focus.x;
    const dy = (y - this.focus.z) * Math.sin(PITCH);
    const mid = { x: this.wide / 2, y: (pad.top + this.high - pad.bottom) / 2 };
    const k = Math.min((this.wide / 2 - pad.side) / Math.max(1e-3, Math.abs(dx)), (this.high - pad.top - pad.bottom) / 2 / Math.max(1e-3, Math.abs(dy)));
    return { x: mid.x + dx * k, y: mid.y + dy * k, angle: Math.atan2(dy, dx) };
  }
}
const BONE = new THREE.Color('#f6f0dc');
const GRAY = new THREE.Color('#7d8791');
const RED = new THREE.Color('#ff2038');
const BLACK = new THREE.Color('#160f1c');
