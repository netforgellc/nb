// Everything around the ski jump: the crowd, the boards, floodlights, big screens, northern lights, fireworks and
// the three judges. Only for looks. All of it is on the far side, where the camera never goes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { hill, type Jump, type Marks } from './jump';
import { makeSkier, makeYeti, stand } from './models';
import { rng } from './mountain';
import { hidePoles } from './room';

const { clamp, lerp } = THREE.MathUtils;
const FONT = `ui-rounded, 'SF Pro Rounded', 'Trebuchet MS', sans-serif`;
/** Where the judges sit, down the hill, and how far to the side. */
const BENCH = 352;
const SIDE = 17;
/** People drawn at once. Only those near the camera are. */
const SHOWN = 420;
const SPARKS = 900;
const TEARS = 16;
/** Seconds after landing: when the picture cuts to the judges, each card goes up, and it cuts back. */
export const SHOW = { cut: 1.3, cards: [1.9, 2.6, 3.8], back: 6 };

function picture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  draw(g);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
/** As large as fits. */
function fit(g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, wide: number): void {
  do g.font = `800 ${size}px ${FONT}`;
  while (g.measureText(text).width > wide && (size -= 3) > 10);
  g.fillText(text, x, y);
}

interface Fan { x: number; y: number; z: number; size: number; own: number; keen: number; coat: THREE.Color; hat: THREE.Color }
interface Judge { root: THREE.Object3D; card: THREE.Mesh; high: number; low: number; up: number; pose: (up: number, t: number, tears: boolean) => void }

export class Arena {
  /** How excited everybody is, 0 to 1. */
  buzz = 0.2;
  private fans: Fan[] = [];
  private coats: THREE.InstancedMesh;
  private arms: THREE.InstancedMesh;
  private heads: THREE.InstancedMesh;
  private hats: THREE.InstancedMesh;
  private judges: Judge[] = [];
  private marks: Marks | null = null;
  private drops: THREE.InstancedMesh;
  private sky = { uTime: { value: 0 } };
  private lights = new THREE.Group();
  private sparks: THREE.Points;
  private spark = Array.from({ length: SPARKS }, () => ({ v: new THREE.Vector3(), t: 9, long: 1, color: new THREE.Color() }));
  private sparkAt = 0;
  private rockets: { wait: number; x: number; z: number; high: number }[] = [];
  private screen = document.createElement('canvas');
  private shown = '';
  private shownAt = 0;
  private onScreen: THREE.CanvasTexture;
  onBang: () => void = () => {};

  constructor(private scene: THREE.Scene, private land: (x: number, y: number) => number) {
    const random = rng(11);
    this.coats = this.batch(mergeGeometries([new THREE.CapsuleGeometry(0.27, 0.55, 2, 8).translate(0, 0.85, 0), new THREE.CylinderGeometry(0.2, 0.17, 0.6, 7).translate(0, 0.3, 0)]));
    this.arms = this.batch(mergeGeometries([-1, 1].map((s) => new THREE.CylinderGeometry(0.075, 0.09, 0.62, 6).rotateZ(-s * 0.35).translate(s * 0.36, 1.5, 0))));
    this.heads = this.batch(new THREE.IcosahedronGeometry(0.2, 1).translate(0, 1.52, 0));
    this.hats = this.batch(mergeGeometries([new THREE.SphereGeometry(0.215, 8, 4, 0, 7, 0, 1.5).translate(0, 1.56, 0), new THREE.SphereGeometry(0.08, 6, 4).translate(0, 1.81, 0)]));
    const bright = [0xff4b3e, 0xffd23f, 0x35c4c4, 0xff7ab0, 0x9be22d, 0x4f86e0, 0xffffff, 0xff9a1f, 0x8a5cf0];
    const skin = [0xffd9b8, 0xf0b98d, 0xc68642, 0x8d5524, 0x5c3a21];
    for (let row = 0; row < 4; row++)
      for (let z = 44 + row * 0.3; z < 420; z += 0.95) {
        if (random() < 0.18) continue;
        // Behind the judges they stand further back.
        const x = 15 + row * 1.25 + random() * 0.4 + (Math.abs(z - BENCH) < 6.5 ? 5.4 : 0);
        this.fans.push({
          x, z, y: land(x, z) + 0.2 + row * 0.55, size: 0.95 + random() * 0.25, own: random() * 6.28, keen: random(),
          coat: new THREE.Color(bright[Math.floor(random() * bright.length)]), hat: new THREE.Color(bright[Math.floor(random() * bright.length)]),
        });
      }
    this.skins = this.fans.map(() => new THREE.Color(skin[Math.floor(random() * skin.length)]));
    this.boards();
    this.masts();
    this.screen.width = 512;
    this.screen.height = 288;
    this.onScreen = new THREE.CanvasTexture(this.screen);
    this.onScreen.colorSpace = THREE.SRGBColorSpace;
    for (const z of [135, 285]) this.bigScreen(z);
    this.aurora();
    this.bench();
    this.drops = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.09, 1), new THREE.MeshBasicMaterial({ color: 0x8fd8ff }), TEARS);
    this.drops.frustumCulled = false;
    this.drops.visible = false;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARKS * 3).fill(-999), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3));
    this.sparks = new THREE.Points(g, new THREE.PointsMaterial({ size: 1.7, map: glowSpot(), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    this.sparks.frustumCulled = false;
    scene.add(this.drops, this.sparks);
  }
  private skins: THREE.Color[];

  private batch(g: THREE.BufferGeometry): THREE.InstancedMesh {
    const m = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial(), SHOWN);
    m.setColorAt(0, new THREE.Color());
    m.frustumCulled = false;
    m.count = 0;
    this.scene.add(m);
    return m;
  }

  /** Boards along the foot of the crowd. The sponsors are what you would expect. */
  private boards(): void {
    const lines: [string, string, string][] = [
      ['DO NOT FEED THE YETI', '#ffd23f', '#22263a'],
      ['BANANA SKIS: ONE SLIP AND YOU’RE HOOKED', '#22263a', '#ffd23f'],
      ['HEAD GLUE FOR SNOWMEN', '#4f86e0', '#ffffff'],
      ['LOST A MITTEN? SO DID WE', '#ff4b3e', '#ffffff'],
    ];
    const map = picture(1024, 512, (g) =>
      lines.forEach(([text, back, front], i) => {
        g.fillStyle = back;
        g.fillRect(0, i * 128, 1024, 128);
        g.fillStyle = front;
        fit(g, text, 512, i * 128 + 68, 74, 960);
      }),
    );
    const [p, uv, index]: number[][] = [[], [], []];
    let n = 0;
    for (let z = 48; z < 430; z += 8.4) {
      if (Math.abs(z + 4 - BENCH) < 9) continue;
      const row = n % 4;
      for (const [dz, u] of [[0, 0], [8, 1]])
        for (const up of [0.05, 1.05]) {
          p.push(13.1, hill(z + dz) + up, z + dz);
          uv.push(u, 1 - (row + (up > 1 ? 0.03 : 0.97)) / 4);
        }
      index.push(...[0, 1, 2, 2, 1, 3].map((i) => i + n * 4));
      n++;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    this.scene.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide, color: 0xd8def0 })));
  }

  private masts(): void {
    const at: [number, number, number][] = [];
    for (let z = 20; z < 430; z += 52) at.push([21.5, this.land(21.5, z), z]);
    for (const z of [-70, -20]) for (const s of [-1, 1]) at.push([s * 11, hill(z), z]);
    const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.24, 15, 7).translate(0, 7.5, 0), new THREE.MeshLambertMaterial({ color: 0x55608a }), at.length);
    const lamps = new THREE.InstancedMesh(new THREE.BoxGeometry(0.4, 1.5, 3), new THREE.MeshBasicMaterial({ color: 0xfff6dc, fog: false }), at.length);
    const M = new THREE.Matrix4();
    at.forEach(([x, y, z], i) => {
      const high = z < 0 ? 28 : 15;
      poles.setMatrixAt(i, M.makeScale(1, high / 15, 1).setPosition(x, y, z));
      lamps.setMatrixAt(i, M.makeRotationZ(0.35 * Math.sign(x)).setPosition(x, y + high, z));
    });
    const halo = new THREE.BufferGeometry();
    halo.setAttribute('position', new THREE.Float32BufferAttribute(at.flatMap(([x, y, z]) => [x - Math.sign(x) * 0.6, y + (z < 0 ? 28 : 15), z]), 3));
    const glow = new THREE.Points(halo, new THREE.PointsMaterial({ size: 13, map: glowSpot(), color: 0xcfdcff, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    for (const m of [poles, lamps, glow]) {
      m.frustumCulled = false;
      this.scene.add(m);
    }
  }

  private bigScreen(z: number): void {
    const g = new THREE.Group();
    const frame = new THREE.Mesh(new THREE.BoxGeometry(14.8, 8.6, 0.5), new THREE.MeshLambertMaterial({ color: 0x2a3358 }));
    const face = new THREE.Mesh(new THREE.PlaneGeometry(14, 7.9), new THREE.MeshBasicMaterial({ map: this.onScreen, fog: false }));
    face.position.z = 0.27;
    g.add(frame, face);
    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.5, 9, 0.5), frame.material);
      leg.position.set(s * 5, -7, -0.2);
      g.add(leg);
    }
    g.position.set(23.5, this.land(23.5, z) + 9, z);
    g.rotation.y = -Math.PI / 2 - 0.15;
    this.scene.add(g);
  }
  /** What the screens say. Drawn again only when it changes, and not too often. */
  private write(lines: [string, string, string], time: number): void {
    const text = lines.join('|');
    if (text === this.shown || (time - this.shownAt < 0.16 && time > this.shownAt)) return;
    this.shown = text;
    this.shownAt = time;
    const g = this.screen.getContext('2d')!;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#10183c';
    g.fillRect(0, 0, 512, 288);
    g.fillStyle = '#8fb4ff';
    fit(g, lines[0], 256, 42, 34, 480);
    g.fillStyle = '#ffffff';
    fit(g, lines[1], 256, 142, 118, 480);
    g.fillStyle = '#ffd23f';
    fit(g, lines[2], 256, 246, 42, 480);
    this.onScreen.needsUpdate = true;
  }

  /** Curtains of light, always the same distance away, like the stars. */
  private aurora(): void {
    const look = new THREE.ShaderMaterial({
      uniforms: this.sky, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: `uniform float uTime; varying vec2 vUv;
        void main() { vUv = uv; vec3 p = position; p.z += sin(p.x * .021 + uTime * .13) * 26. + sin(p.x * .055 - uTime * .2) * 9.;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }`,
      fragmentShader: `uniform float uTime; varying vec2 vUv;
        void main() { float x = vUv.x * 40.;
        float rays = .55 + .25 * sin(x * 2.3 + uTime * .5 + sin(x * .7)) + .2 * sin(x * 5.1 - uTime * .8);
        float drift = .5 + .5 * sin(x * .34 + uTime * .11);
        float y = vUv.y; float fade = smoothstep(0., .12, y) * pow(1. - y, 1.6) * smoothstep(0., .12, vUv.x) * smoothstep(1., .88, vUv.x);
        vec3 c = mix(vec3(.10, .95, .50), vec3(.50, .22, .95), smoothstep(.12, .75, y));
        gl_FragColor = vec4(c * rays * drift * fade * .85, 1.); }`,
    });
    for (const [x, y, z, turn] of [[300, 95, 60, -Math.PI / 2], [120, 80, 330, Math.PI + 0.35], [-190, 105, 300, Math.PI - 0.6]]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(520, 170, 80, 1), look);
      m.position.set(x, y, z);
      m.rotation.y = turn;
      m.frustumCulled = false;
      this.lights.add(m);
    }
    this.scene.add(this.lights);
  }

  // ---------- the judges ----------
  private bench(): void {
    const floor = this.land(SIDE, BENCH) + 0.3;
    const base = new THREE.Group();
    base.position.set(SIDE, floor, BENCH);
    base.rotation.y = -Math.PI / 2; // facing the hill, so that left to right is as you see them
    const box = (color: number, x: number, y: number, z: number, w: number, h: number, d: number) => {
      const m = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color }));
      m.position.set(x, y, z);
      base.add(m);
      return m;
    };
    box(0x8a5230, 0.3, -1.6, 0.2, 9.6, 3.2, 3.6);
    box(0xfff6e4, 0.3, 1.02, 1.2, 8.6, 0.12, 1);
    const cloth = box(0xd8433a, 0.3, 0.5, 1.62, 8.6, 1, 0.08);
    cloth.material = new THREE.MeshBasicMaterial({ map: picture(1024, 128, (g) => {
      g.fillStyle = '#c4242e';
      g.fillRect(0, 0, 1024, 128);
      g.fillStyle = '#fff6e4';
      fit(g, 'J U D G E S', 512, 68, 84, 900);
    }) });
    const names: ['penguin' | 'snowman', number][] = [['penguin', -2.7], ['snowman', -0.35]];
    for (const [who, x] of names) {
      const k = makeSkier(who);
      k.arms.forEach(hidePoles);
      k.root.position.x = x;
      k.root.scale.setScalar(1.25);
      k.body.position.y = 0.93;
      k.legs.forEach((l, i) => {
        l.ski.visible = false;
        l.ski.position.set((i ? 1 : -1) * 0.15, -0.93, 0);
        stand(l);
      });
      base.add(k.root);
      const own = x;
      this.judges.push({ root: k.root, ...this.card(base, x, 3.75), up: 0, pose: (up, t) => {
        k.arms.forEach((a, i) => a.rotation.set(-0.5 - up * 2.0, 0, (i ? 1 : -1) * (0.15 - up * 0.05)));
        k.head.rotation.set(-up * 0.1, Math.sin(t * 0.8 + own) * 0.45 * (1 - up), Math.sin(t * 5) * 0.06 * up);
        k.tail.rotation.x = -1.4;
        k.root.position.y = up * Math.abs(Math.sin(t * 6)) * 0.05;
      } });
    }
    const y = makeYeti();
    y.root.position.x = 2.9;
    base.add(y.root);
    this.judges.push({ root: y.root, ...this.card(base, 2.9, 4.45), up: 0, pose: (up, t, tears) => {
      y.arms.forEach((a, i) => a.rotation.set((1 - up) * 0.75, 0, -(i ? 1 : -1) * (1.75 * (1 - up) + 0.22 * up)));
      // He is not impressed. Until he is.
      const sob = tears ? Math.sin(t * 17) : 0;
      y.head.rotation.set(tears ? 0.3 + sob * 0.08 : 0.08, tears ? 0 : Math.sin(t * (up ? 3.4 : 0.9)) * 0.38, tears ? Math.sin(t * 3) * 0.14 : 0);
      y.jaw.rotation.x = tears ? 0.5 + sob * 0.14 : up * 0.12;
      y.root.position.y = tears ? Math.abs(sob) * 0.05 : 0;
    } });
    this.scene.add(base);
    this.base = base;
  }
  private base!: THREE.Group;

  private card(base: THREE.Group, x: number, high: number): { card: THREE.Mesh; high: number; low: number } {
    const card = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 1.5), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    card.position.set(x, 0.3, 0.75);
    base.add(card);
    return { card, high, low: 0.3 };
  }

  /** The marks for the jump just landed, or null to put the cards away. */
  judge(marks: Marks | null): void {
    this.marks = marks;
    this.drops.visible = false;
    for (const [i, j] of this.judges.entries()) {
      j.up = 0;
      const look = j.card.material as THREE.MeshBasicMaterial;
      if (!marks) continue;
      look.map?.dispose();
      const n = marks.cards[i];
      look.map = picture(200, 240, (g) => {
        g.fillStyle = n === 10 ? '#ffd23f' : '#fff6e4';
        g.fillRect(0, 0, 200, 240);
        g.strokeStyle = i === 2 ? '#3b63b5' : '#c4242e';
        g.lineWidth = 14;
        g.strokeRect(7, 7, 186, 226);
        g.fillStyle = '#22263a';
        fit(g, String(n), 100, 130, 168, 160);
      });
      look.needsUpdate = true;
    }
  }

  /** The camera for the judges: where it stands and what it looks at. */
  shot(aspect: number, lens: number): [THREE.Vector3, THREE.Vector3] {
    const tall = Math.max(8.6, 9.8 / aspect);
    const at = new THREE.Vector3(SIDE - 1, this.base.position.y + (aspect < 1 ? -0.7 : 1.75), BENCH + 0.25);
    return [at.clone().add(new THREE.Vector3(-tall / (2 * Math.tan((lens * Math.PI) / 360)), 0.5, 0)), at];
  }

  // ---------- fireworks ----------
  fireworks(z: number): void {
    // First behind the judges, then where the skier has stopped
    for (let i = 0; i < 11; i++) this.rockets.push({ wait: 0.15 + i * 0.4 + Math.random() * 0.2, x: 32 + Math.random() * 12, z: (i < 6 ? BENCH : z) + (Math.random() - 0.5) * 24, high: 3 + Math.random() * 5.5 });
  }
  private bang(r: { x: number; z: number; high: number }): void {
    const [a, b] = [new THREE.Color().setHSL(Math.random(), 1, 0.6), new THREE.Color(0xfff2c0)];
    const p = this.sparks.geometry.attributes.position as THREE.BufferAttribute;
    const y = this.land(r.x, r.z) + r.high;
    for (let i = 0; i < 95; i++) {
      this.sparkAt = (this.sparkAt + 1) % SPARKS;
      const s = this.spark[this.sparkAt];
      p.setXYZ(this.sparkAt, r.x, y, r.z);
      s.v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(i % 4 ? 11 + Math.random() * 2 : 5);
      s.color.copy(i % 4 ? a : b);
      Object.assign(s, { t: 0, long: 1.2 + Math.random() * 0.7 });
    }
    this.onBang();
  }

  /** Every frame. `focus` is how far down the hill the camera is looking, and `since` seconds after a landing. */
  step(dt: number, time: number, j: Jump, focus: number, eye: THREE.Vector3, since: number, words: [string, string, string]): void {
    this.sky.uTime.value = time;
    this.lights.position.copy(eye);
    this.write(words, time);
    // The crowd: hopping as much as they are excited, arms up when they are really pleased
    const want = j.state === 'air' ? 0.45 : j.state === 'run' ? 0.35 : 0.15;
    this.buzz += (want - this.buzz) * (1 - Math.exp(-dt * (this.buzz > want ? 0.55 : 2)));
    const M = new THREE.Matrix4();
    let n = 0;
    for (let i = 0; i < this.fans.length && n < SHOWN; i++) {
      const f = this.fans[i];
      if (Math.abs(f.z - focus - 6) > 52) continue;
      const go = clamp(this.buzz * 1.6 - f.keen * 0.6, 0, 1);
      const hop = Math.abs(Math.sin(time * (5 + f.keen * 3) + f.own)) * 0.42 * go;
      M.makeRotationY(-Math.PI / 2 + Math.sin(time * 1.3 + f.own) * 0.2).scale(new THREE.Vector3(f.size, f.size, f.size)).setPosition(f.x, f.y + hop, f.z);
      for (const m of [this.coats, this.heads, this.hats]) m.setMatrixAt(n, M);
      M.elements[13] -= (1 - clamp(go * 2.4 - 0.7, 0, 1)) * 0.75;
      this.arms.setMatrixAt(n, M);
      this.coats.setColorAt(n, f.coat);
      this.arms.setColorAt(n, f.coat);
      this.hats.setColorAt(n, f.hat);
      this.heads.setColorAt(n, this.skins[i]);
      n++;
    }
    for (const m of [this.coats, this.heads, this.hats, this.arms]) {
      m.count = n;
      m.instanceMatrix.needsUpdate = m.instanceColor!.needsUpdate = true;
    }
    // The judges
    this.judges.forEach((k, i) => {
      const up = !!this.marks && since > SHOW.cards[i];
      k.up += ((up ? 1 : 0) - k.up) * (1 - Math.exp(-dt * (i === 2 && !this.marks?.perfect ? 6 : 13)));
      const tears = i === 2 && !!this.marks?.perfect && k.up > 0.9;
      k.pose(k.up, time, tears);
      k.card.position.y = lerp(k.low, k.high, k.up);
      k.card.visible = k.up > 0.03;
      k.card.rotation.z = Math.sin(time * 3 + i) * 0.04;
      if (i < 2) return;
      this.drops.visible = tears;
      if (!tears) return;
      const at = this.base.localToWorld(new THREE.Vector3(2.9, 2.75, 0.95));
      for (let d = 0; d < TEARS; d++) {
        const t = (time * 1.5 + d / TEARS) % 1;
        const s = d % 2 ? 1 : -1;
        const r = 1 - t * 0.4;
        this.drops.setMatrixAt(d, M.makeScale(r, r * 1.3, r).setPosition(at.x - t * 0.9, at.y + t * 1.3 - t * t * 3.6, at.z + s * (0.25 + t * (0.8 + (d % 5) * 0.12))));
      }
      this.drops.instanceMatrix.needsUpdate = true;
    });
    // Rockets and sparks
    this.rockets = this.rockets.filter((r) => (r.wait -= dt) > 0 || (this.bang(r), false));
    const { position: p, color: c } = this.sparks.geometry.attributes as Record<string, THREE.BufferAttribute>;
    this.spark.forEach((s, i) => {
      if (s.t > s.long) return;
      s.t += dt;
      s.v.multiplyScalar(Math.exp(-dt * 1.5));
      s.v.y -= dt * 2.6;
      p.setXYZ(i, p.getX(i) + s.v.x * dt, p.getY(i) + s.v.y * dt, p.getZ(i) + s.v.z * dt);
      const k = Math.max(0, 1 - s.t / s.long) * (s.t > s.long * 0.6 ? 0.6 + Math.random() * 0.4 : 1);
      c.setXYZ(i, s.color.r * k, s.color.g * k, s.color.b * k);
    });
    p.needsUpdate = c.needsUpdate = true;
  }
}

/** A soft round spot on nothing. */
function glowSpot(): THREE.Texture {
  return picture(64, 64, (g) => {
    const f = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    f.addColorStop(0, 'rgba(255,255,255,1)');
    f.addColorStop(0.25, 'rgba(255,255,255,.45)');
    f.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = f;
    g.fillRect(0, 0, 64, 64);
  });
}
