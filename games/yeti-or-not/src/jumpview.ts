// Draws the ski jump. World axes as on the mountain: x across, y up, z downhill. The lip is at the origin.
// The camera follows from behind on the ramp, then swings out to the side, so that you fly from left to right.
import * as THREE from 'three';
import { Arena, SHOW } from './arena';
import { hill, J, measure, ramp, steep, type Jump, type Marks } from './jump';
import { flat, makeSkier, shapes, stand, type Skier, type Wear } from './models';
import { Ragdoll } from './ragdoll';
import { rng } from './mountain';
import { snowPicture } from './view';

const { lerp, clamp, smoothstep } = THREE.MathUtils;
const ease = (dt: number, rate: number) => 1 - Math.exp(-rate * dt);
const WIDE = 3; // half the width of the ramp
const PUFFS = 200;
const LIT = new THREE.Color(0x7dff9a);

/** Where the camera is: turned from straight behind, raised, how many metres fit top to bottom, and its lens. */
interface Shot { turn: number; up: number; tall: number; lens: number; ahead: number; lift: number }

/** The hill rises again at the far side, where it can't get in the way. */
const land = (x: number, y: number) => hill(y) + Math.max(0, x - 15) * 0.13;

export class JumpView {
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(40, 1, 0.5, 700);
  private skier: Skier = makeSkier('girl');
  private light = new THREE.DirectionalLight(0xdfe8ff, 2.3);
  private doll: Ragdoll | null = null;
  private shot: Shot = { turn: 0, up: 0.3, tall: 10, lens: 58, ahead: 2, lift: 1.4 };
  private at = new THREE.Vector3();
  private pitch = 0;
  private squash = 0;
  private spring = 0;
  private shake = 0;
  private lamps: THREE.InstancedMesh;
  private puffs: THREE.InstancedMesh;
  private puff = Array.from({ length: PUFFS }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: 0, t: 1 }));
  private next = 0;
  private time = 0;
  steady = matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(private renderer: THREE.WebGLRenderer) {
    const s = this.scene;
    s.background = new THREE.Color(0x1a2858);
    s.fog = new THREE.Fog(0x1a2858, 160, 420);
    s.add(new THREE.HemisphereLight(0x9fb8f0, 0x6f86bd, 1.7), this.light, this.light.target);
    // The floodlights shine on the crowd from the front.
    const front = new THREE.DirectionalLight(0xfff0d8, 1.1);
    front.position.set(-10, 4, 0);
    s.add(front);
    // Straight from above, so that your shadow is always on the spot you are over.
    this.light.castShadow = true;
    this.light.shadow.mapSize.set(2048, 2048);
    this.light.shadow.bias = -0.0008;
    this.light.shadow.normalBias = 0.05;
    Object.assign(this.light.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 130 });

    const snow = new THREE.MeshLambertMaterial({ color: 0xf4f7ff, map: snowPicture() });
    s.add(this.sheet(-120, 70, 14, -110, 560, 470, land, snow));
    const track = new THREE.MeshLambertMaterial({ color: 0xe6eeff, map: snow.map });
    s.add(this.sheet(-WIDE, WIDE, 2, J.start - 16, 0, 224, (_, y) => ramp(y), track));

    const box = (color: number, x: number, y: number, z: number, w: number, h: number, d: number, tilt = 0, glow = false) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), glow ? new THREE.MeshBasicMaterial({ color }) : new THREE.MeshLambertMaterial({ color }));
      m.position.set(x, y, z);
      m.rotation.x = tilt;
      m.castShadow = m.receiveShadow = !glow;
      s.add(m);
      return m;
    };
    // The ramp's sides and legs
    for (let y = J.start - 16; y < 0; y += 4) {
      const [a, tilt] = [ramp(y + 2), Math.atan((ramp(y) - ramp(y + 4)) / 4)];
      for (const side of [-1, 1]) box(0xd8433a, side * (WIDE + 0.15), a - 0.1, y + 2, 0.3, 0.9, 4.15 / Math.cos(tilt) , tilt);
      const foot = hill(y);
      if (a - foot > 1.2 && y % 12 === -4) for (const side of [-1, 1]) box(0x8a5230, side * (WIDE - 0.4), (a + foot) / 2 - 0.4, y + 2, 0.45, a - foot, 0.45);
    }
    // Two grooves to stay in. Yellow marks where the curve starts, and the table lights up when it is time to let go.
    for (const x of [-0.34, 0.34]) s.add(this.sheet(x - 0.1, x + 0.1, 1, J.start - 2, J.table, 200, (_, y) => ramp(y) + 0.025, new THREE.MeshBasicMaterial({ color: 0x9db4e6 })));
    for (const y of [J.curve, J.curve + 3]) box(0xffd23f, 0, ramp(y) + 0.03, y, WIDE * 2, 0.04, 0.6, steep(y, 'ramp'), true);
    const table = this.sheet(-WIDE, WIDE, 1, J.table, 0, 4, (_, y) => ramp(y) + 0.04, this.tableLook);
    s.add(table);
    box(0xff3b30, 0, ramp(-0.3) + 0.07, -0.3, WIDE * 2, 0.04, 0.6, steep(-0.3, 'ramp'), true);
    // How far: a line across the hill and a number at the far side
    let y = 0;
    for (let m = 40; m <= 400; m += 20) {
      while (measure(y) < m) y += 0.1;
      const big = m % 100 === 0;
      box(big ? 0xff4b3e : 0x4f86e0, 0, hill(y) + 0.02, y, 24, 0.05, big ? 0.9 : 0.4, steep(y));
      const post = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 2.3), new THREE.MeshBasicMaterial({ map: words(String(m), big), transparent: true }));
      post.position.set(13.5, hill(y) + 2, y);
      post.rotation.y = -Math.PI / 2 - 0.25;
      s.add(post);
    }
    // Trees up the far side, and a long way off on the near one, out of the camera's way
    const random = rng(5);
    for (const [x, z] of [[-WIDE - 1.4, J.start + 8], [-WIDE - 1.6, -3]]) {
      const pole = box(0xfff6e4, x, ramp(z) + 0.6, z, 0.12, 4.4, 0.12);
      const sock = new THREE.Group();
      sock.position.set(x, pole.position.y + 2.1, z);
      for (let i = 0; i < 4; i++) {
        const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.42 - i * 0.07, 0.35 - i * 0.07, 0.5, 14, 1, true).rotateX(-Math.PI / 2).translate(0, 0, 0.25 + i * 0.5), new THREE.MeshBasicMaterial({ color: i % 2 ? 0xffffff : 0xff6a1f, side: THREE.DoubleSide }));
        sock.add(ring);
      }
      s.add(sock);
      this.socks.push(sock);
    }
    const spots = Array.from({ length: 230 }, (_, i) => (i % 5 ? [27 + random() ** 1.5 * 40, -100 + random() * 640] : [-105 - random() * 14, -60 + random() * 600]));
    for (const [n, name] of ['tree_0', 'tree_1', 'tree_2'].entries())
      for (const part of shapes(name)) {
        const mine = spots.filter((_, i) => i % 3 === n);
        const m = new THREE.InstancedMesh(part.geometry, part.look ?? flat, mine.length);
        mine.forEach(([x, z], i) => {
          const size = 1.1 + ((i * 7) % 5) * 0.16;
          m.setMatrixAt(i, new THREE.Matrix4().makeRotationY(i).scale(new THREE.Vector3(size, size, size)).setPosition(x, land(x, z) - 0.1, z));
        });
        m.castShadow = true;
        m.frustumCulled = false;
        s.add(m);
      }
    // Little lights along the ramp and the hill. They rush past, which is how fast looks fast.
    const lights: [number, number, number][] = [];
    for (let z = J.start; z <= 0; z += 6) for (const side of [-1, 1]) lights.push([side * (WIDE + 0.15), ramp(z) + 0.5, z]);
    // Between the sponsors' boards, which are 8 m long and start at 48
    for (let z = 5.8; z < 440; z += 8.4) if (Math.abs(z - 352) > 9) lights.push([12.9, hill(z) + 1.15, z]);
    this.lamps = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.2, 1), new THREE.MeshBasicMaterial({ color: 0xffd98a }), lights.length);
    lights.forEach((p, i) => this.lamps.setMatrixAt(i, new THREE.Matrix4().makeTranslation(...p)));
    this.lamps.frustumCulled = false;
    // Stars
    const star = new THREE.BufferGeometry();
    star.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: 400 }, () => {
      const [a, b] = [random() * 6.283, 0.03 + random() * 1.1];
      return [Math.cos(a) * Math.cos(b) * 600, Math.sin(b) * 600, Math.sin(a) * Math.cos(b) * 600];
    }).flat(), 3));
    this.stars = new THREE.Points(star, new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, fog: false }));
    this.stars.frustumCulled = false;
    this.puffs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x33435c }), PUFFS);
    this.puffs.frustumCulled = false;
    this.shade.rotation.order = 'YXZ';
    s.add(this.lamps, this.stars, this.puffs, this.shade, this.skier.root);
    this.arena = new Arena(s, land);
  }
  private stars: THREE.Points;
  private tableLook = new THREE.MeshBasicMaterial({ color: 0x5a6fae });
  /** How far to the side of the track the skier has slid, in metres. */
  private slip = 0;
  private socks: THREE.Group[] = [];
  readonly arena: Arena;
  /** Seconds since a landing that the judges are marking, or -1. */
  judging = -1;
  /** For the big screens: a heading, the main thing, and a line below. */
  words: [string, string, string] = ['', '', ''];
  /** Has the judges mark a landing. */
  mark(marks: Marks, best: boolean): void {
    this.arena.judge(marks);
    this.judging = 0;
    this.party = best;
  }
  private party = false;
  /** Whether the picture is on the judges now. */
  get onJudges(): boolean {
    return this.judging > SHOW.cut && this.judging < SHOW.back;
  }
  /** A dark patch right under you, larger the higher you are. All there is to tell you when to be ready. */
  private shade = new THREE.Mesh(new THREE.CircleGeometry(1, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x16265c, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));

  private sheet(x0: number, x1: number, nx: number, y0: number, y1: number, ny: number, height: (x: number, y: number) => number, look: THREE.Material): THREE.Mesh {
    const g = new THREE.PlaneGeometry(1, 1, nx, ny).rotateX(-Math.PI / 2);
    const [p, uv] = [g.attributes.position, g.attributes.uv];
    for (let i = 0; i < p.count; i++) {
      const [x, y] = [lerp(x0, x1, p.getX(i) + 0.5), lerp(y0, y1, p.getZ(i) + 0.5)];
      p.setXYZ(i, x, height(x, y), y);
      uv.setXY(i, x / 10, -y / 10);
    }
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, look);
    m.receiveShadow = true;
    m.frustumCulled = false;
    return m;
  }

  /** Who is jumping, in what. */
  wear(w: Wear): void {
    this.skier.root.removeFromParent();
    this.skier = makeSkier(w.who, w);
    this.skier.root.scale.setScalar(1.25);
    this.scene.add(this.skier.root);
    this.doll = null;
  }

  reset(j: Jump): void {
    this.judging = -1;
    this.arena.judge(null);
    this.doll = null;
    this.pitch = steep(j.y, 'ramp');
    this.squash = this.spring = this.shake = this.slip = 0;
    this.at.set(0, j.h, j.y);
    this.shot = { ...this.want(j) };
    this.skier.root.visible = true;
  }

  hit(power: number): void {
    this.shake = Math.max(this.shake, power);
  }
  burst(j: Jump, n: number, power: number): void {
    for (let i = 0; i < n; i++) this.puffAt((Math.random() - 0.5) * 0.8, j.h + 0.1, j.y, (Math.random() - 0.5) * power * 1.6, power * (0.3 + Math.random() * 0.8), j.speed * 0.4 + (Math.random() - 0.5) * power, 0.1 + Math.random() * 0.22);
  }
  private puffAt(x: number, y: number, z: number, vx: number, vy: number, vz: number, r: number): void {
    const p = this.puff[(this.next = (this.next + 1) % PUFFS)];
    p.p.set(x, y, z);
    p.v.set(vx, vy, vz);
    Object.assign(p, { r, t: 0 });
  }

  draw(j: Jump, dt: number): void {
    this.time += dt;
    this.pose(j, dt);
    this.snow(j, dt);
    // Dark until you reach the curve, warming up through it, and bright while you are on it
    const near = j.state === 'run' ? clamp((j.y - J.curve) / (J.table - J.curve), 0, 1) : 0;
    this.tableLook.color.set(0x5a6fae).lerp(LIT, near ** 3 * 0.5 + (near === 1 ? 0.5 : 0));
    // Points the way the wind blows, and hangs down when there is none.
    this.socks.forEach((o, i) => o.rotation.set(1.35 * (1 - Math.min(1, Math.abs(j.wind) / 3) * 0.95) + Math.sin(this.time * 5 + i) * 0.05, (j.wind < 0 ? Math.PI : 0) + Math.sin(this.time * 2.3 + i) * 0.15, 0, 'YXZ'));
    this.follow(j, dt);
    if (this.judging >= 0) {
      const was = this.judging;
      this.judging += dt;
      if (this.party && was < SHOW.cards[2] && this.judging >= SHOW.cards[2]) this.arena.fireworks(this.at.z + 6);
    }
    let focus = this.at.z;
    if (this.onJudges) {
      const c = this.camera;
      if (c.fov !== 30) {
        c.fov = 30;
        c.updateProjectionMatrix();
      }
      const [from, to] = this.arena.shot(c.aspect, 30);
      c.position.copy(from);
      c.lookAt(to);
      this.stars.position.copy(from);
      focus = to.z;
    }
    this.arena.step(dt, this.time, j, focus, [0, this.onJudges ? focus : j.y], this.camera.position, this.judging, this.words);
    this.renderer.render(this.scene, this.camera);
  }

  // ---------- the skier ----------
  private pose(j: Jump, dt: number): void {
    const { root, body, top, head, tail, arms, legs, blades } = this.skier;
    const k = ease(dt, 13);
    const t = this.time;
    // Lying flat, it already points the way the wind blows.
    const blow = Math.min(1, (j.state === 'air' ? 26 : j.speed) / 20);
    this.skier.cape?.flow(t, Math.max(0.08, blow * 0.95 * (1 - j.flat * 0.8) - top.rotation.x * 0.62), blow);
    if (blades) blades.rotation.y += dt * (2 + j.speed * 1.5);
    if (j.state === 'down' || (j.state === 'done' && this.doll)) {
      if (!this.doll) {
        const fast = j.speed * Math.cos(steep(j.y));
        const world = { height: (x: number, y: number) => land(x, y), around: () => {} };
        this.slip = 0;
        this.doll = new Ragdoll(this.skier, new THREE.Vector3((Math.random() - 0.5) * 2, 5 - fast * Math.tan(steep(j.y)), fast), world, undefined, true);
      }
      if (this.doll.time < 25) this.doll.step(dt, { x: 0, y: j.y, vx: 0, vy: j.speed * Math.cos(steep(j.y)) });
      this.doll.pose();
      for (const n of this.doll.knocks.splice(0).slice(0, 2)) for (let i = 0; i < Math.min(8, n.power); i++) this.puffAt(n.x, land(n.x, n.y), n.y, (Math.random() - 0.5) * 5, 1 + Math.random() * n.power * 0.3, j.speed * 0.5, 0.1 + Math.random() * 0.25);
      return;
    }
    const air = j.state === 'air';
    const g = j.holding;
    const lie = smoothstep(j.flat, 0, 1);
    // Skis along the ramp, then along the flight, then along the hill as it comes up.
    const along = j.state === 'gate' || j.state === 'run' ? steep(j.y, 'ramp') : air ? Math.min(steep(j.y), Math.max(-0.1, Math.atan2(-j.vz, j.vy))) : steep(j.y);
    this.pitch += (along - this.pitch) * ease(dt, air ? 3 : 16);
    // From behind, right is the side of smaller x.
    const ride = j.state === 'run';
    this.slip += ((ride ? -j.lean * 1.1 : 0) - this.slip) * ease(dt, ride ? 14 : 1.5);
    root.position.set(this.slip, j.h, j.y);
    root.rotation.order = 'XYZ';
    root.rotation.set(this.pitch * (1 - lie * 0.6), j.spin, 0);
    // Legs that have held on for too long shake.
    const tired = ride && j.loading ? clamp((1 - j.load) * 2, 0, 1) * (j.weary ? 1 : 0) : 0;
    const tilt = ride ? j.lean * 0.75 : j.tip ? j.tip * (1 + 0.18 * Math.sin(t * 9)) : 0;
    // Up out of the crouch as soon as Jump is let go on the way to the edge, or thrown up by it
    if ((j.timing >= 0 && j.state === 'run') || (air && j.since < 0.05 && j.power > 0.3)) this.spring = 1;
    this.spring *= Math.exp(-dt * (air ? 4 : 0));
    if ((j.state === 'land') && j.since < 0.05) this.squash = 0.4;
    this.squash *= Math.exp(-dt * 5);
    const wobble = j.wobbling ? Math.sin(t * 22) * 0.35 * Math.min(1, j.wobbling) : 0;
    const crouch = (tired ? Math.sin(t * 55) * 0.05 * tired : 0) + (g ? 0.28 : lie ? 0.02 : air ? 0.12 * (1 - this.spring) : j.state === 'gate' ? 0.3 : j.state === 'run' ? (this.spring ? 0 : 0.1 + (j.tucked ? 0.2 : 0) + j.load * 0.16 + j.pressure * 0.05) : 0.08 + this.squash);
    body.position.y += (0.95 - crouch - body.position.y) * k;
    body.rotation.set(j.flip + (lie * Math.PI) / 2, 0, body.rotation.z + (wobble + tilt - body.rotation.z) * k);

    // Each grab has its own shape: fold, sideways lean, then for the skis how far up, back, and tilted three ways,
    // then for each arm how far down or up, and out.
    const shape = g ? GRAB[g] : null;
    const fold = lie ? -0.12 * lie : shape ? shape.fold : air ? 0.22 : j.state === 'gate' ? 0.75 : j.tucked && !this.spring ? 1.05 : 0.18 + this.squash * 1.3;
    top.rotation.x += (fold - top.rotation.x) * k;
    top.rotation.z += ((shape?.lean ?? 0) - body.rotation.z * 0.5 - top.rotation.z) * k;
    head.position.set(0, 0.5, 0.05);
    head.rotation.x += (-top.rotation.x * 0.75 - lie * 1.15 - head.rotation.x) * k;
    head.rotation.y -= head.rotation.y * k;
    head.rotation.z -= head.rotation.z * k;
    const wind = Math.min(1, j.speed / 15);
    tail.rotation.set(-top.rotation.x * 0.8 - 1.25 * (1 - wind) + Math.sin(t * 14) * 0.18 * wind - lie * 0.3, Math.sin(t * 5.3) * 0.22, 0);
    arms.forEach((a, i) => {
      const s = i ? 1 : -1;
      let [x, z] = [Math.sin(t * 3 + i * Math.PI) * 0.12, 0];
      if (lie) [x, z] = [-1.95 * lie, -s * 0.12];
      else if (shape) [x, z] = shape.arms[i];
      else if (j.state === 'done') [x, z] = [-2.3 + Math.sin(t * 10 + i * 2) * 0.3, 0];
      else if (j.wobbling) [x, z] = [Math.sin(t * 20 + i * 3) * 0.8, s * 0.8];
      // Arms out for balance, the more the worse it is
      else if (Math.abs(tilt) > 0.18) [x, z] = [-0.2 + Math.sin(t * 17 + i * 3) * 0.7 * Math.min(1, Math.abs(tilt)), s * (0.6 + Math.min(0.9, Math.abs(tilt)))];
      else if (air) [x, z] = [-0.35 - this.spring * 0.8, s * (0.6 + Math.sin(t * 9) * 0.08)];
      else if (j.state === 'run' && j.tucked && !this.spring) x = 1.25; // swept back, like the real ones
      else if (j.state === 'gate') x = 0.7;
      a.position.y = 0.36 + 0.24 * lie; // reaching as far as it will go
      a.rotation.x += (x - a.rotation.x) * k;
      a.rotation.y -= a.rotation.y * k;
      a.rotation.z += (z - a.rotation.z) * k;
    });
    legs.forEach((leg, i) => {
      const s = i ? 1 : -1;
      const { ski } = leg;
      const [up, back] = shape ? [shape.up, shape.back] : [0, 0];
      const lead = shape ? [shape.tip, shape.cross * s, shape.roll] : [lie * 1.25 - (air ? 0.08 : 0), lie * s * 0.12, 0];
      const reach = lie ? 0.93 : -body.position.y + up;
      ski.position.y += ((lie ? -reach : reach) - ski.position.y) * (air ? k : 1);
      ski.position.x += (s * 0.19 - ski.position.x) * k;
      ski.position.z += (back - ski.position.z) * k;
      ski.rotation.x += (lead[0] - ski.rotation.x) * k;
      ski.rotation.y += (lead[1] - ski.rotation.y) * k;
      ski.rotation.z += (lead[2] - ski.rotation.z) * k;
      stand(leg);
    });
  }

  private snow(j: Jump, dt: number): void {
    const on = j.state === 'land' || j.state === 'run';
    if (on && j.speed > 4 && dt) for (let n = j.speed * dt * (j.state === 'run' ? 1.5 : 4) + Math.random(); n >= 1; n--) this.puffAt((Math.random() - 0.5) * 0.7, j.h + 0.05, j.y - 0.8, (Math.random() - 0.5) * 3, j.state === 'run' ? 0.5 : 1 + Math.random() * 2, j.speed * (j.state === 'run' ? 0.9 : 0.3), (0.07 + Math.random() * 0.14) * (j.state === 'run' ? 0.4 : 1));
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

  // ---------- the camera ----------
  private want(j: Jump): Shot {
    const upright = innerWidth < innerHeight;
    if (j.state === 'gate') return { turn: 0.38, up: 0.32, tall: upright ? 11 : 8.5, lens: 56, ahead: 2, lift: 1 };
    if (j.state === 'run') return { turn: 0, up: 0.36, tall: (upright ? 11 : 8.5) + j.speed * 0.06, lens: 58 + j.speed * 0.5, ahead: 2.4, lift: 1.5 };
    if (j.state === 'air') {
      // Enough of the hill in the picture to judge the drop, but never so much that you are a dot.
      const tall = clamp(j.above * 1.1 + 11, upright ? 19 : 15.5, upright ? 33 : 27);
      // Tipping over is only clear from behind, so the swing waits until you are steady.
      if (j.tip) return { turn: 0.12, up: 0.4, tall: upright ? 15 : 12, lens: 46, ahead: 2, lift: 0.4 };
      return { turn: 1.3, up: 0.34, tall, lens: 32, ahead: upright ? 1.5 : 4, lift: 1 - Math.min(tall * 0.27, j.above * 0.42) };
    }
    const fallen = j.state === 'down' || !!this.doll;
    return { turn: 1.15, up: 0.27, tall: upright ? 17 : 12.5, lens: 34, ahead: fallen ? 2 : 3, lift: 1.4 };
  }

  private follow(j: Jump, dt: number): void {
    const w = this.want(j);
    const s = this.shot;
    // The swing takes about a second, and mostly happens before there is any trick to steer.
    const rate = j.state === 'air' ? (j.since < 1.2 ? 3.4 : 2.4) : j.state === 'run' ? 2.5 : 2;
    for (const k of ['turn', 'up', 'tall', 'lens', 'ahead', 'lift'] as const) s[k] += (w[k] - s[k]) * ease(dt, rate);
    const me = this.doll ? this.skier.root.position : this.at.set(0, j.h, j.y);
    if (this.doll) this.at.lerp(me, dt ? ease(dt, 12) : 1);
    const slope = j.state === 'gate' || j.state === 'run' ? steep(j.y, 'ramp') : j.state === 'air' ? 0 : steep(j.y);
    this.lean += (slope - this.lean) * ease(dt, 4);
    const to = new THREE.Vector3(0, this.at.y + s.lift - Math.sin(this.lean) * s.ahead, this.at.z + s.ahead);
    const far = s.tall / (2 * Math.tan((s.lens * Math.PI) / 360));
    const up = s.up - this.lean * 0.55 * Math.cos(s.turn);
    const c = this.camera;
    this.shake = Math.max(0, this.shake - dt * 1.8);
    const jolt = this.steady ? 0 : this.shake ** 2 * 0.7;
    c.position.set(to.x - Math.sin(s.turn) * Math.cos(up) * far, to.y + Math.sin(up) * far, to.z - Math.cos(s.turn) * Math.cos(up) * far);
    const floor = (c.position.z < 0 && Math.abs(c.position.x) < WIDE + 1 ? ramp(c.position.z) : land(c.position.x, c.position.z)) + 1.6;
    c.position.y = Math.max(c.position.y, floor);
    c.position.x += (Math.random() - 0.5) * jolt;
    c.position.y += (Math.random() - 0.5) * jolt;
    c.lookAt(to);
    this.rattle(j);
    if (Math.abs(c.fov - s.lens) > 0.01 || c.aspect !== innerWidth / innerHeight) {
      c.fov = s.lens;
      c.aspect = innerWidth / innerHeight;
      c.updateProjectionMatrix();
    }
    this.stars.position.copy(c.position);
    this.shade.visible = j.state === 'air' && j.y > 1;
    this.shade.position.set(0, hill(j.y) + 0.08, j.y);
    this.shade.rotation.x = steep(j.y);
    this.shade.scale.setScalar(1.1 + j.above * 0.045);
    const snap = (v: number) => Math.round(v / 2) * 2;
    const under = snap(this.at.z + 4);
    this.light.target.position.set(0, hill(under), under);
    this.light.position.set(0, Math.max(this.at.y, hill(under)) + 45, under - 0.01);
  }
  private lean = 0;

  /** The ramp shakes the picture, hardly at all at first and more the faster you go. In the air all is still. */
  private rattle(j: Jump): void {
    if (this.steady || j.state !== 'run') return;
    const k = 0.55 * clamp((j.speed - 6) / 22, 0, 1) ** 1.3; // levels off, so that top speed isn't a blur
    const t = this.time;
    this.camera.rotateX(k * 0.0042 * (Math.sin(t * 61) + 0.7 * Math.sin(t * 97 + 1)));
    this.camera.rotateY(k * 0.0024 * (Math.sin(t * 53 + 2) + 0.7 * Math.sin(t * 83)));
    this.camera.rotateZ(k * 0.0022 * Math.sin(t * 71 + 4));
  }

  /** Where the skier is on the screen, in pixels. */
  project(j: Jump, up = 1): { x: number; y: number } {
    const v = new THREE.Vector3(0, j.h + up, j.y).project(this.camera);
    return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight };
  }
}

interface Shape { fold: number; lean: number; up: number; back: number; tip: number; cross: number; roll: number; arms: [number, number][] }
/** Left arm first. Arms point ahead at rest; more is further down and back. */
const GRAB: Record<'plain' | 'tail' | 'nose' | 'method' | 'japan', Shape> = {
  plain: { fold: 0.95, lean: 0.35, up: 0.2, back: 0, tip: 0, cross: 0, roll: 0.35, arms: [[-0.5, -1.0], [0.95, -0.1]] },
  tail: { fold: 0.15, lean: 0.2, up: 0.34, back: -0.25, tip: 0.75, cross: 0, roll: 0, arms: [[-1.3, -0.7], [2.0, 0.15]] },
  nose: { fold: 1.25, lean: 0, up: 0.36, back: 0.3, tip: -0.75, cross: 0, roll: 0, arms: [[0.35, 0], [0.35, 0]] },
  method: { fold: -0.35, lean: -0.45, up: 0.5, back: -0.42, tip: 0.35, cross: 0, roll: 0.95, arms: [[1.75, -0.5], [-1.6, 0.9]] },
  japan: { fold: 0.75, lean: 0.55, up: 0.42, back: -0.12, tip: -0.3, cross: 0.55, roll: -0.5, arms: [[-1.7, -0.8], [1.2, -0.5]] },
};

/** A number to stand beside the hill. */
function words(text: string, big: boolean): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = big ? '#ff4b3e' : '#fff6e4';
  g.beginPath();
  g.roundRect(28, 8, 200, 112, 26);
  g.fill();
  g.fillStyle = big ? '#fff' : '#22263a';
  g.font = `800 84px ui-rounded, 'SF Pro Rounded', 'Trebuchet MS', sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 128, 68);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
