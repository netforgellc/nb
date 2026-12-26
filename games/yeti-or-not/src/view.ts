// Draws the simulation. World axes: x across the slope, y up, z downhill.
import * as THREE from 'three';
import { CELL, height, RAMP, rng, type Kind } from './mountain';
import { bird, flat, footprint, makeSkier, makeYeti, model, shape, stand, type Who } from './models';
import type { Sim } from './sim';

const TRACK = 500;
const PUFFS = 280;
/** The snow picture covers this many metres, and must divide CELL. */
const SNOW = 10;
/** Which models stand for each kind of obstacle. */
const LOOKS: Record<Kind, string[]> = { tree: ['tree_0', 'tree_1', 'tree_2'], sapling: ['sapling'], rock: ['rock_0', 'rock_1'] };
const ease = (dt: number, rate: number) => 1 - Math.exp(-rate * dt);

/** Faint clumps and dimples. On plain white snow nothing seems to move, however fast you go. */
function snowPicture(): THREE.Texture {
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

/** How high the ramp is under a point, measured from its lip. */
const rampHeight = (dx: number, dy: number) => (Math.abs(dx) < RAMP.half && dy > -3.4 && dy < 0.6 ? 1.08 * Math.min(1, (dy + 3.4) / 3.5) ** 1.55 : 0);

export class View {
  readonly renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(30, 1, 5, 200);
  private sun = new THREE.DirectionalLight(0xffe0a0, 2.9);
  private skier = makeSkier('girl');
  private lodge = model('lodge');
  private yeti = makeYeti();
  private batches: Record<Kind, THREE.InstancedMesh[]>;
  private ramps: THREE.InstancedMesh;
  private tiles: THREE.Mesh[] = [];
  private shown = '';
  private mountain: Sim['mountain'] | null = null;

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
  private tumble = 0;
  /** Metres the skier is raised by a ramp, and how far the knees are giving after a landing. */
  private perch = 0;
  private squash = 0;
  private flew = false;
  private endFor = 0;
  /** Before the run: 1 shows the lodge and the skier up close, 0 is the normal view. */
  title = false;
  private near = 0;
  /** Radians the camera is turned off the fall line. */
  private angle = 0.3;
  private tall = 26;

  constructor(host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    host.append(this.renderer.domElement);
    const s = this.scene;
    s.background = new THREE.Color(0xdce9fb);
    s.add(new THREE.HemisphereLight(0xc2e2ff, 0xeaf4ff, 2.35), this.sun, this.sun.target);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.05;

    const batch = (g: THREE.BufferGeometry, n: number) => {
      const m = new THREE.InstancedMesh(g, flat, n);
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
      m.count = 0;
      s.add(m);
      return m;
    };
    const looks = (k: Kind, n: number) => LOOKS[k].map((name) => batch(shape(name), n));
    this.batches = { tree: looks('tree', 500), sapling: looks('sapling', 300), rock: looks('rock', 200) };
    this.ramps = batch(shape('ramp'), 8);

    const snow = new THREE.MeshLambertMaterial({ color: 0xf4f7ff, map: snowPicture() });
    for (let i = 0; i < 16; i++) {
      const t = new THREE.Mesh(new THREE.PlaneGeometry(CELL, CELL, 20, 20).rotateX(-Math.PI / 2), snow);
      const uv = t.geometry.attributes.uv as THREE.BufferAttribute;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, (uv.getX(k) * CELL) / SNOW, (uv.getY(k) * CELL) / SNOW);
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
    this.lodge.position.set(-6.2, height(-6.2, -2), -2);
    this.lodge.rotation.y = 0.22;
    for (const b of this.birds) b.castShadow = true;
    s.add(this.sign, this.lodge, ...this.birds);
    s.add(this.puffs, this.skier.root, this.yeti.root);
    this.skier.root.scale.setScalar(1.25);
    this.yeti.root.scale.setScalar(1.15);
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
    this.camera.updateProjectionMatrix();
  }

  /** Change who is skiing. */
  wear(who: Who): void {
    this.scene.remove(this.skier.root);
    this.skier = makeSkier(who);
    this.skier.root.scale.setScalar(1.25);
    this.scene.add(this.skier.root);
  }

  /** Forget the last run. */
  reset(sim: Sim): void {
    this.mountain = sim.mountain;
    this.shown = '';
    this.trackLast = null;
    this.trackAt = 0;
    for (const m of this.tracks) {
      (m.geometry.attributes.position.array as Float32Array).fill(0);
      m.geometry.attributes.position.needsUpdate = true;
    }
    for (const p of this.puff) p.t = 1;
    this.perch = this.squash = this.endFor = this.tumble = this.back = this.rush = 0;
    this.focus.set(sim.x, 0, sim.y);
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
      this.prints.setMatrixAt(n, M.makeRotationY(Math.atan(m.route(y + 1) - m.route(y))).setPosition(x, height(x, y) + 0.04, y));
    }
    this.prints.count = n;
    this.prints.instanceMatrix.needsUpdate = true;
    const y = sim.y + 48;
    const x = m.route(y) + 3.4;
    this.sign.position.set(x, height(x, y), y);
    this.sign.visible = true;
    this.birds.forEach((b, i) => {
      b.visible = true;
      b.position.set(m.route(sim.y + 32) + 9 + (i % 3) * 1.6, 2.5 + (i % 2), sim.y + 27 + i * 1.3);
    });
    this.flight = 0;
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
      p.p.set(x, height(x, y) + z + 0.1, y);
      p.v.set(Math.cos(a) * power * Math.random(), power * (0.4 + Math.random() * 0.8), Math.sin(a) * power * Math.random());
      p.r = 0.08 + Math.random() * 0.17;
      p.t = 0;
    }
  }

  draw(sim: Sim, dt: number): void {
    this.fill(sim);
    this.poseSkier(sim, dt);
    this.poseYeti(sim, dt);
    this.drawTracks(sim);
    this.rush += (THREE.MathUtils.clamp((sim.speed - 13) / 9, 0, 1.2) - this.rush) * ease(dt, 2.5);
    this.drawPuffs(sim, dt);
    this.drawBirds(dt);
    this.aim(sim, dt);
    this.renderer.render(this.scene, this.camera);
  }

  /** Put trees, rocks, ramps and snow in the cells around the camera, only when it enters a new one. */
  private fill(sim: Sim): void {
    const cx = Math.floor(sim.x / CELL + 0.5);
    const cy = Math.floor(sim.y / CELL + 0.25);
    const key = cx + ',' + cy;
    if (key === this.shown) return;
    this.shown = key;
    const m = this.mountain!;
    const all = Object.values(this.batches).flat();
    for (const b of all) b.count = 0;
    // Leave out what can't come into view before the next refill.
    const wide = (this.tall * 1.27 * this.camera.aspect) / 2 + 32;
    const M = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    let t = 0;
    let ramps = 0;
    for (let j = cy - 2; j < cy + 2; j++) {
      const r = m.ramp(j);
      if (r) this.ramps.setMatrixAt(ramps++, M.makeTranslation(r.x, height(r.x, r.y), r.y));
      for (let i = cx - 2; i < cx + 2; i++) {
        for (const o of m.cell(i, j)) {
          if (Math.abs(o.x - cx * CELL) > wide || o.y < cy * CELL - 55) continue;
          const looks = this.batches[o.kind];
          const b = looks[Math.floor(o.turn * 10) % looks.length];
          q.setFromAxisAngle(up, o.turn);
          M.compose(new THREE.Vector3(o.x, height(o.x, o.y), o.y), q, new THREE.Vector3(o.size, o.size, o.size));
          if (b.count < b.instanceMatrix.count) b.setMatrixAt(b.count++, M);
        }
        const tile = this.tiles[t++];
        tile.position.set((i + 0.5) * CELL, 0, (j + 0.5) * CELL);
        const p = tile.geometry.attributes.position as THREE.BufferAttribute;
        for (let k = 0; k < p.count; k++) p.setY(k, height(p.getX(k) + tile.position.x, p.getZ(k) + tile.position.z));
        p.needsUpdate = true;
        tile.geometry.computeVertexNormals();
      }
    }
    for (const b of all) b.instanceMatrix.needsUpdate = true;
    this.lodge.visible = sim.y < 120;
    this.ramps.count = ramps;
    this.ramps.instanceMatrix.needsUpdate = true;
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
    const r = air ? null : this.mountain!.ramp(Math.floor(sim.y / CELL));
    const up = r ? rampHeight(sim.x - r.x, sim.y - r.y) : 0;
    this.perch = up || this.perch * Math.exp(-dt * (air ? 2.2 : 14));
    if (this.flew && sim.state === 'ski') this.squash = 0.3;
    this.flew = air;
    this.squash *= Math.exp(-dt * 7);

    root.visible = sim.state !== 'caught' || this.endFor < 0.5;
    root.position.set(sim.x, height(sim.x, sim.y) + sim.z + this.perch, sim.y);
    // Skis follow the slope of the snow. In the air they level out.
    const [fx, fy] = [Math.sin(sim.heading), Math.cos(sim.heading)];
    const rise = up ? -0.42 : air ? 0 : Math.atan((height(sim.x - fx, sim.y - fy) - height(sim.x + fx, sim.y + fy)) / 2);
    root.rotation.order = 'YXZ';
    root.rotation.x += (rise - root.rotation.x) * k;
    root.rotation.y = sim.heading + sim.spin;
    const lean = sim.state === 'ski' ? (sim.going - sim.heading) * 1.6 : 0;
    const wobble = sim.wobbling ? Math.sin(t * 22) * 0.3 * sim.wobbling : 0;
    const crouch = down ? 0.6 : grab ? 0.26 : air ? 0.12 : (sim.tucked ? 0.24 + this.rush * 0.08 : 0.07) + this.squash;
    body.position.y += (0.95 - crouch - body.position.y) * k;
    if (down) {
      this.tumble += dt * sim.speed * 1.1;
      body.rotation.set(sim.speed > 0.5 ? this.tumble : -1.35, 0, 0.35);
    } else {
      this.tumble = 0;
      body.rotation.set(sim.flip, 0, body.rotation.z + (THREE.MathUtils.clamp(lean, -0.6, 0.6) + wobble - body.rotation.z) * k);
    }
    const fold = grab ? 0.95 : sim.tucked ? 0.62 + this.rush * 0.3 : air ? 0.28 : 0.14 + this.squash * 1.2;
    top.rotation.x += (fold - top.rotation.x) * k;
    top.rotation.z += ((grab ? 0.35 : 0) - body.rotation.z * 0.5 - top.rotation.z) * k;

    // Look where you are going. With the yeti close behind, keep glancing back.
    const scared = sim.yeti.state === 'hunt' && sim.gap < 16 && Math.sin(t * 2.6) > 0.35;
    head.rotation.x += (-top.rotation.x * 0.75 - head.rotation.x) * k;
    head.rotation.y += ((scared ? 1.35 : THREE.MathUtils.clamp((sim.heading - sim.going) * 1.5, -0.6, 0.6)) - head.rotation.y) * slow;

    // The scarf hangs down when still and streams out behind at speed.
    const wind = down ? 0.3 : Math.min(1, sim.speed / 15);
    tail.rotation.x = -top.rotation.x * 0.8 - 1.25 * (1 - wind) + Math.sin(t * (7 + sim.speed * 0.5)) * 0.16 * (0.3 + wind) + (air ? THREE.MathUtils.clamp(-sim.vz * 0.05, -0.4, 0.6) : 0);
    tail.rotation.y = Math.sin(t * 5.3) * 0.22 * wind;

    arms.forEach((a, i) => {
      const s = i ? 1 : -1;
      let [x, y, z] = [Math.sin(t * 3 + i * Math.PI) * 0.14, 0, 0];
      if (down) [x, z] = [Math.sin(t * 14 + i * 2) * 1.2, s * 0.9];
      else if (grab) [x, z] = i ? [0.95, -0.1] : [-0.5, -1.0]; // one hand on the skis, the other in the air
      else if (air) [x, z] = [-0.35, s * 0.55 + Math.sin(t * 9) * 0.08];
      else if (sim.tucked) [x, y] = [-top.rotation.x * 0.55, -s * 0.25];
      if (sim.wobbling) [x, z] = [Math.sin(t * 20 + i * 3) * 0.8, s * 0.7];
      a.rotation.x += (x - a.rotation.x) * k;
      a.rotation.y += (y - a.rotation.y) * k;
      a.rotation.z += (z - a.rotation.z) * k;
    });
    legs.forEach((leg, i) => {
      const s = i ? 1 : -1;
      const { ski } = leg;
      // One ski leads a little in a turn, as real ones do.
      const lead = down ? 0 : THREE.MathUtils.clamp(lean, -0.5, 0.5) * s * 0.35;
      ski.position.y = -body.position.y + (grab ? 0.16 : 0);
      ski.position.x += (s * (down ? 0.55 : sim.tucked ? 0.2 : 0.18) - ski.position.x) * k;
      ski.position.z += (lead - ski.position.z) * k;
      ski.rotation.x += ((air ? -0.12 : 0) - ski.rotation.x) * k;
      ski.rotation.y += ((down ? s * 1.1 : 0) - ski.rotation.y) * k;
      ski.rotation.z += ((grab ? 0.35 : 0) - ski.rotation.z) * k;
      stand(leg);
    });
  }

  private poseYeti(sim: Sim, dt: number): void {
    const { root, head, jaw, arms, legs } = this.yeti;
    const b = sim.yeti;
    root.visible = b.state === 'hunt' || b.state === 'sulk';
    if (!root.visible) return;
    const caught = sim.state === 'caught';
    if (caught) this.endFor += dt;
    const running = b.state === 'hunt' && !caught;
    const sulking = b.state === 'sulk';
    const k = ease(dt, 10);
    const t = sim.time * 13;
    const hop = running ? Math.abs(Math.sin(t)) * 0.35 : caught ? Math.abs(Math.sin(this.endFor * 9)) * 0.5 : -0.78;
    // He arrives with one great leap out of the trees at the side.
    const leap = running ? Math.max(0, 1 - b.time / 0.9) : 0;
    root.position.set(b.x - leap * 9, height(b.x, b.y) + (sulking ? THREE.MathUtils.lerp(root.position.y - height(b.x, b.y), hop, k) : hop) + Math.sin(leap * Math.PI) * 4, b.y);
    root.rotation.y = running ? Math.atan2(sim.x - b.x, sim.y - b.y) : 0.2;
    root.rotation.x = running ? (b.stagger ? -0.35 : 0.18) : 0;
    root.rotation.z = running ? Math.sin(t) * 0.07 : 0;
    const close = running && sim.gap < 7;
    legs.forEach((l, i) => {
      l.rotation.x += ((running ? Math.sin(t + i * Math.PI) * 0.9 : sulking ? -1.35 : 0) - l.rotation.x) * (running ? 1 : k);
      l.rotation.y = sulking ? (i ? 1 : -1) * 0.3 : 0;
    });
    // Arms up while running, reaching out when he is close, and in his lap when he gives up.
    arms.forEach((a, i) => {
      const s = i ? 1 : -1;
      a.rotation.x += ((running ? (close ? 0.9 : 0) + Math.sin(t + i * Math.PI) * 0.35 : sulking ? 0.5 : 0) - a.rotation.x) * k;
      a.rotation.z += ((sulking ? -s * 1.75 : running ? -s * 0.2 : 0) - a.rotation.z) * k;
    });
    head.rotation.x += ((sulking ? 0.5 : running ? -0.1 + Math.sin(t * 2) * 0.06 : -0.3) - head.rotation.x) * k;
    head.rotation.y = sulking ? Math.sin(sim.time * 2.2) * 0.35 : 0; // shaking it in disbelief
    jaw.rotation.x += ((caught ? Math.abs(Math.sin(this.endFor * 9)) * 0.7 : close || b.time < 1.2 ? 0.65 : running ? 0.18 + Math.sin(t) * 0.1 : 0.05) - jaw.rotation.x) * k;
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
          p.setXYZ(n++, px, height(px, py) + 0.025, py);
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
      p.p.set(sim.x, height(sim.x, sim.y) + 0.1, sim.y);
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
        p.p.set(sim.x - Math.sin(sim.going) * back + side * 0.25, height(sim.x, sim.y) + 0.08, sim.y - Math.cos(sim.going) * back);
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
    this.near += ((this.title ? 1 : 0) - this.near) * (dt ? ease(dt, 3.2) : 0);
    const upright = this.camera.aspect < 1;
    const tall = THREE.MathUtils.lerp(this.tall * this.lift, upright ? 9.5 / this.camera.aspect : 13, this.near);
    const tilt = 0.84;
    // How far down the slope the middle of the picture lies.
    const lead = (tall / Math.sin(tilt)) * THREE.MathUtils.lerp(0.3, 0.06, this.back);
    this.focus.x += (sim.x + Math.sin(sim.going) * 2 - this.focus.x) * ease(dt, 5);
    this.focus.z = sim.y;
    const g = new THREE.Vector3(this.focus.x, sim.z * 0.35, this.focus.z + lead);
    // Keep the lodge clear of the start card, which is on the right, or at the bottom of an upright phone.
    g.lerp(new THREE.Vector3(sim.x - 2.6 + (upright ? 0 : tall * this.camera.aspect * 0.2), 0, sim.y - 1.4 + (upright ? tall * 0.4 : 0)), this.near);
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

  /** The point on the slope under a point on the screen. */
  ground(px: number, py: number): { x: number; y: number } {
    const v = new THREE.Vector3((px / innerWidth) * 2 - 1, 1 - (py / innerHeight) * 2, 0.5).unproject(this.camera);
    const d = v.sub(this.camera.position);
    const k = -this.camera.position.y / d.y;
    return { x: this.camera.position.x + d.x * k, y: this.camera.position.z + d.z * k };
  }

  /** Where a point on the slope lands on the screen, in pixels. */
  project(x: number, y: number, up: number): { x: number; y: number } {
    const v = new THREE.Vector3(x, height(x, y) + up, y).project(this.camera);
    return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight };
  }
}
