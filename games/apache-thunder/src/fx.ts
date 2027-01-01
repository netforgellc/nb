// Fire, smoke, dust, sparks, tracers, debris and scorch marks.
import * as THREE from 'three';
import type { Land } from './land';
import type { Stuff } from './scenery';
import type { Shot } from './sim';
import { clamp, mix, noise, rng, rough } from './util';

const MOST = 1500;
/** Enough for 20 seconds of the fastest gun. */
const CASES = 400;
const LIE = 20;
const COLORS: Record<Stuff, number> = { adobe: 0x9a7a55, concrete: 0x8a8072, wood: 0x6b4a2c, metal: 0x4a4640, cloth: 0x8d7c55, leaf: 0x55622f };
interface Bit {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  size: number;
  grow: number;
  turn: number;
  spin: number;
  /** 0 smoke puff, 1 streak, 2 soft glow, 3 thin dust */
  tile: number;
  heat: number;
  cool: number;
  r: number;
  g: number;
  b: number;
  a: number;
  drag: number;
  fall: number;
  thin: number;
}

/** Four small pictures side by side: a puff (its thickness), a streak and a glow. */
function pictures(): THREE.DataTexture {
  const S = 128;
  const d = new Uint8Array(S * 4 * S * 4);
  for (let j = 0; j < S; j++)
    for (let i = 0; i < S; i++) {
      const [u, v] = [(i + 0.5) / S - 0.5, (j + 0.5) / S - 0.5];
      const q = Math.hypot(u, v) * 2;
      // A cauliflower: round lumps on round lumps
      const lump = (f: number, s: number) => 1 - Math.abs(noise(u * f + 9, v * f + 9, s));
      const n = lump(4, 1) * 0.5 + lump(8.5, 2) * 0.3 + lump(18, 3) * 0.2;
      const puff = clamp((1 - q * q) * 1.35 - (1 - n) * 1.15) * clamp((1 - q) * 4);
      const streak = Math.pow(clamp(1 - Math.abs(v) * 2.2), 5) * clamp((0.5 - Math.abs(u)) * 4);
      const glow = Math.pow(clamp(1 - q), 2.2);
      const thin = clamp((1 - q) * 1.5) ** 1.5 * (0.45 + 0.55 * clamp(0.5 + rough(u * 5 + 3, v * 5 + 3, 6)));
      [puff, streak, glow, thin].forEach((a, k) => d.fill(a * 255, (j * S * 4 + k * S + i) * 4, (j * S * 4 + k * S + i) * 4 + 4));
    }
  const t = new THREE.DataTexture(d, S * 4, S, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

export interface Flame {
  x: number;
  y: number;
  z: number;
  size: number;
  t: number;
  next: number;
  /** Never burns down, and blows up this hard. */
  jet?: number;
}

export class Effects {
  readonly group = new THREE.Group();
  private bits: Bit[] = [];
  private r = rng(99);
  private geo = new THREE.InstancedBufferGeometry();
  private at = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  private tint = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  private how = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  readonly flash = new THREE.PointLight(0xff9a4a, 0, 70, 1.6);
  private tracers: THREE.InstancedMesh;
  private streaks: THREE.InstancedMesh;
  private chunks: THREE.InstancedMesh;
  private loose: { p: THREE.Vector3; v: THREE.Vector3; q: THREE.Quaternion; w: THREE.Vector3; s: THREE.Vector3; t: number; c?: number }[] = [];
  /** Empty cases from your gun. */
  private cases: THREE.InstancedMesh;
  private brass: { p: THREE.Vector3; v: THREE.Vector3; q: THREE.Quaternion; w: THREE.Vector3; t: number; still: boolean; hit?: boolean }[] = [];
  private nextCase = 0;
  /** Called when a case first hits the ground. */
  landed: (x: number, z: number) => void = () => {};
  private marks: THREE.InstancedMesh;
  private marked = 0;
  /** Fires that keep burning. */
  readonly fires: Flame[] = [];
  /** Wells and gas flares, set anew for every picture. */
  steady: Flame[] = [];
  /** Smoke thick enough to hide in: from where, and how big. */
  banks: { x: number; y: number; z: number; size: number }[] = [];
  private puffs = 0;
  /** What daylight there is, on smoke and dust. Fire shines by itself. */
  readonly dim = { value: new THREE.Vector3(1, 1, 1) };
  /** 0.5 on slower devices: fewer, larger puffs. */
  much = 1;

  constructor(private land: Land, sun: THREE.Vector3) {
    const quad = new THREE.PlaneGeometry(1, 1);
    this.geo.index = quad.index;
    this.geo.setAttribute('position', quad.attributes.position);
    this.geo.setAttribute('uv', quad.attributes.uv);
    for (const [n, a] of [['at', this.at], ['tint', this.tint], ['how', this.how]] as const) {
      a.setUsage(THREE.DynamicDrawUsage);
      this.geo.setAttribute(n, a);
    }
    const mat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: pictures() }, uSun: { value: sun }, uDim: this.dim },
      vertexShader: `attribute vec4 at, tint, how; varying vec2 vUv; varying vec4 vTint; varying float vHeat, vTile; varying vec2 vLight; uniform vec3 uSun;
        void main() {
          float c = cos(how.x), s = sin(how.x);
          vec2 p = position.xy * vec2(at.w * how.y, at.w);
          p = vec2(p.x * c - p.y * s, p.x * s + p.y * c);
          vec4 e = viewMatrix * vec4(at.xyz, 1.); e.xy += p; e.z += min(at.w * .35, 2.5);
          gl_Position = projectionMatrix * e;
          vUv = uv; vTint = tint; vHeat = how.w; vTile = how.z;
          vec2 l = normalize((viewMatrix * vec4(uSun, 0.)).xy); vLight = vec2(l.x * c + l.y * s, -l.x * s + l.y * c);
        }`,
      fragmentShader: `uniform sampler2D uMap; uniform vec3 uDim; varying vec2 vUv; varying vec4 vTint; varying float vHeat, vTile; varying vec2 vLight;
        float get(vec2 u) { return texture2D(uMap, vec2((clamp(u.x, .01, .99) + vTile) / 4., u.y)).r; }
        void main() {
          float d = get(vUv);
          float a = vTile < .5 ? smoothstep(.04, .55, d) * vTint.a : d * vTint.a;
          if (a < .004) discard;
          vec3 c = vTint.rgb;
          if (vTile < .5) { float lit = clamp(.5 + (d - get(vUv + vLight * .1)) * 1.9, 0., 1.); c *= mix(.42, 1.35, lit); }
          // Fire: near white in the middle, then yellow, orange and dark red as it cools
          float h = clamp(vHeat * (.45 + d * .95), 0., 1.);
          vec3 f = mix(vec3(.5, .05, .008), vec3(1.6, .36, .035), smoothstep(.12, .42, h));
          f = mix(f, vec3(2.1, .82, .12), smoothstep(.42, .74, h)); f = mix(f, vec3(3., 2.1, .95), smoothstep(.8, 1.05, h));
          float hot = smoothstep(.06, .3, h);
          c = mix(c * uDim, f, hot);
          gl_FragColor = vec4(c * a, a * (1. - hot * .35) * (vTile > .5 && vTile < 2.5 ? .15 : 1.));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
    });
    const cloud = new THREE.Mesh(this.geo, mat);
    cloud.frustumCulled = false;
    cloud.renderOrder = 10;
    this.tracers = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ toneMapped: false }), 260);
    const fade = document.createElement('canvas');
    fade.width = 32;
    fade.height = 64;
    const ink = fade.getContext('2d')!;
    const wash = ink.createLinearGradient(0, 64, 0, 0);
    wash.addColorStop(0, 'rgba(255,244,196,0)');
    wash.addColorStop(0.45, 'rgba(255,232,150,0.45)');
    wash.addColorStop(1, 'rgba(255,252,230,1)');
    ink.fillStyle = wash;
    ink.fillRect(0, 0, 32, 64);
    const edges = ink.createLinearGradient(0, 0, 32, 0);
    edges.addColorStop(0, 'transparent');
    edges.addColorStop(0.5, 'white');
    edges.addColorStop(1, 'transparent');
    ink.globalCompositeOperation = 'destination-in';
    ink.fillStyle = edges;
    ink.fillRect(0, 0, 32, 64);
    const streakMap = new THREE.CanvasTexture(fade);
    streakMap.colorSpace = THREE.SRGBColorSpace;
    this.streaks = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: streakMap, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide }), 80);
    this.chunks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }), 160);
    this.chunks.setColorAt(0, new THREE.Color(0x4a4038));
    // Larger than life, or nobody would see them from up here
    this.cases = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.085, 0.1, 0.56, 6).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xe0a63c, metalness: 0.75, roughness: 0.3, emissive: 0x6a4408, emissiveIntensity: 0.5 }), CASES);
    this.chunks.castShadow = true;
    const spot = document.createElement('canvas');
    spot.width = spot.height = 128;
    const p = spot.getContext('2d')!;
    const img = p.createImageData(128, 128);
    for (let k = 0; k < 128 * 128; k++) {
      const [u, v] = [(k % 128) / 64 - 1, ((k / 128) | 0) / 64 - 1];
      const a = Math.atan2(v, u);
      const q = Math.hypot(u, v) * (1 + noise(a * 2.4 + 9, 3, 4) * 0.3 + noise(u * 9, v * 9, 5) * 0.12);
      img.data.set([18, 14, 11, 215 * clamp((1 - q) * 1.6)], k * 4);
    }
    p.putImageData(img, 0, 0);
    this.marks = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(spot), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), 90);
    this.marks.renderOrder = 2;
    for (const m of [this.tracers, this.streaks, this.chunks, this.marks, this.cases]) {
      m.frustumCulled = false;
      m.count = 0;
      this.group.add(m);
    }
    this.group.add(cloud, this.flash);
  }

  /** Clears everything away for another map. */
  reset(land: Land): void {
    this.land = land;
    [this.bits, this.loose, this.marked] = [[], [], 0];
    this.fires.length = 0;
    this.steady = [];
    this.banks = [];
    [this.brass, this.nextCase] = [[], 0];
    this.marks.count = this.cases.count = 0;
  }

  private add(b: Partial<Bit> & { x: number; y: number; z: number }): void {
    if (this.bits.length >= MOST) this.bits.shift();
    this.bits.push({ vx: 0, vy: 0, vz: 0, age: 0, life: 1, size: 1, grow: 0, turn: this.r() * 6.3, spin: (this.r() - 0.5) * 0.8, tile: 0, heat: 0, cool: 1, r: 0.1, g: 0.09, b: 0.08, a: 0.8, drag: 1.2, fall: 0, thin: 1, ...b });
  }
  private spread(n: number): number {
    return (this.r() - 0.5) * 2 * n;
  }

  boom(x: number, y: number, z: number, size: number, ground = true): void {
    const r = this.r;
    const m = this.much;
    this.add({ x, y: y + size, z, tile: 2, size: size * 13, life: 0.14, heat: 1, cool: 0.5, a: 0.55, grow: 10 });
    this.flash.position.set(x, y + 4 + size * 2, z);
    this.flash.intensity = 2600 * size;
    for (let i = 0; i < 15 * size * m; i++) {
      const a = r() * 6.3;
      const f = r() * 6.5 * size;
      const up = (2 + r() * 9) * Math.sqrt(size);
      this.add({ x: x + this.spread(size), y: y + r() * size, z: z + this.spread(size), vx: Math.sin(a) * f, vy: up, vz: Math.cos(a) * f, life: 0.5 + r() * 0.55 * Math.sqrt(size), size: (1.8 + r() * 2.2) * size, grow: 4.5 * size, heat: 0.85 + r() * 0.3, cool: 1.05, a: 0.95, drag: 2.6, r: 0.055, g: 0.048, b: 0.042 });
    }
    for (let i = 0; i < 11 * size * m; i++) {
      const a = r() * 6.3;
      const f = r() * 3.5 * size;
      const k = 0.035 + r() * 0.05;
      this.add({ x: x + this.spread(size * 1.3), y: y + 1 + r() * size * 2, z: z + this.spread(size * 1.3), vx: Math.sin(a) * f + 1.6, vy: 3 + r() * 6, vz: Math.cos(a) * f, age: -0.12 - r() * 0.35, life: 1.6 + r() * 2 * size, size: (2.2 + r() * 2.2) * size, grow: 2.6 * size, heat: 0.4, cool: 2.4, a: 0.8, drag: 1.1, r: k, g: k * 0.9, b: k * 0.8 });
    }
    for (let i = 0; i < 16 * size * m; i++) {
      const a = r() * 6.3;
      const f = 10 + r() * 22 * Math.sqrt(size);
      this.add({ x, y: y + 0.5, z, vx: Math.sin(a) * f, vy: 5 + r() * 18, vz: Math.cos(a) * f, tile: 1, life: 0.35 + r() * 0.6, size: 0.4 + r() * 0.3, heat: 1, cool: 0.5, a: 1, drag: 0.8, fall: 24, thin: 5 });
    }
    if (!ground) return;
    // A ring of dust runs outwards along the ground
    for (let i = 0; i < 14 * size * m; i++) {
      const a = (i / (14 * size * m)) * 6.3;
      const f = (9 + r() * 7) * Math.sqrt(size);
      this.add({ x: x + Math.sin(a) * size, y: this.land.floor(x, z) + 0.8, z: z + Math.cos(a) * size, vx: Math.sin(a) * f, vy: 0.8, vz: Math.cos(a) * f, life: 1 + r() * 0.9, tile: 3, size: 3 * size, grow: 5 * size, a: 0.5, drag: 2.7, r: 0.42, g: 0.31, b: 0.2 });
    }
    if (size > 0.6) this.scorch(x, z, 2.6 * size);
    if (size > 0.9) this.debris(x, y, z, Math.round(7 * size), size);
  }

  /** A fire that burns down over about half a minute, then smolders. */
  burn(x: number, y: number, z: number, size: number): void {
    this.fires.push({ x, y, z, size, t: 0, next: 0 });
    if (this.fires.length > 14) this.fires.shift();
  }

  /** Something comes apart: pieces of it, and a cloud of what it was made of. */
  crumble(x: number, y: number, z: number, w: number, d: number, tall: number, yaw: number, stuff: Stuff): void {
    const { r, much } = this;
    const c = COLORS[stuff];
    const [cr, cg, cb] = [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255].map((v) => v ** 2.2);
    const big = Math.min(3, Math.sqrt(w * d) * 0.55 + tall * 0.12);
    const spot = () => {
      const [a, b] = [this.spread(w), this.spread(d)];
      return { x: x + a * Math.cos(yaw) + b * Math.sin(yaw), z: z - a * Math.sin(yaw) + b * Math.cos(yaw) };
    };
    if (stuff === 'leaf' && tall < 2) {
      for (let i = 0; i < 4; i++) this.add({ x: x + this.spread(0.5), y: y + 0.4, z: z + this.spread(0.5), vx: this.spread(3), vy: 2 + r() * 3, vz: this.spread(3), life: 0.5 + r() * 0.3, size: 0.6, grow: 1, a: 0.6, drag: 2, fall: 5, r: cr, g: cg, b: cb });
      return;
    }
    for (let i = 0; i < (5 + big * 7) * much; i++) this.add({ ...spot(), y: y + r() * tall * 0.7, vx: this.spread(2.5 + big), vy: 0.6 + r() * 2, vz: this.spread(2.5 + big), age: -r() * 0.25, life: 1.1 + r() * 1.2 + big * 0.3, tile: 3, size: 1.6 + big * 1.5, grow: 2 + big * 1.6, a: 0.55, drag: 1.9, r: mix(0.42, cr, 0.4), g: mix(0.31, cg, 0.4), b: mix(0.2, cb, 0.4) });
    for (let i = 0; i < Math.min(16, 3 + big * 5); i++) {
      if (this.loose.length > 158) this.loose.shift();
      const p = spot();
      const s = 0.25 + r() * 0.4 + big * 0.12;
      this.loose.push({
        p: new THREE.Vector3(p.x, y + r() * tall * 0.8, p.z), v: new THREE.Vector3(this.spread(4 + big), 2 + r() * 5, this.spread(4 + big)), q: new THREE.Quaternion().random(), w: new THREE.Vector3(this.spread(7), this.spread(7), this.spread(7)),
        s: stuff === 'wood' ? new THREE.Vector3(s * 2.4, s * 0.3, s * 0.4) : stuff === 'cloth' ? new THREE.Vector3(s * 2, 0.06, s * 1.6) : new THREE.Vector3(s, s * 0.7, s * 0.85), t: r() * 3, c,
      });
    }
  }
  /** An empty case drops out beside the gun, with the helicopter's own speed. */
  shell(x: number, y: number, z: number, yaw: number, vx: number, vz: number): void {
    const r = this.r;
    const side = 2.6 + r() * 1.6;
    const back = r() * 1.6;
    const one = {
      p: new THREE.Vector3(x - Math.cos(yaw) * 0.4, y - 0.2, z + Math.sin(yaw) * 0.4), v: new THREE.Vector3(vx * 0.85 - Math.cos(yaw) * side - Math.sin(yaw) * back, 1 + r() * 1.4, vz * 0.85 + Math.sin(yaw) * side - Math.cos(yaw) * back),
      q: new THREE.Quaternion().random(), w: new THREE.Vector3(this.spread(14), this.spread(14), this.spread(14)), t: 0, still: false,
    };
    // The oldest makes room
    this.brass[this.nextCase] = one;
    this.nextCase = (this.nextCase + 1) % CASES;
  }
  private roll(dt: number): void {
    if (!this.brass.length) return;
    const m = new THREE.Matrix4();
    const [turn, one] = [new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)];
    let changed = false;
    this.brass.forEach((b, i) => {
      b.t += dt;
      const fade = clamp((LIE + 1.5 - b.t) / 1.5);
      if (b.still && b.t < LIE) return;
      if (fade <= 0 && b.t > LIE + 2) return;
      changed = true;
      if (!b.still) {
        b.v.y -= 20 * dt;
        b.p.addScaledVector(b.v, dt);
        const spin = b.w.length();
        if (spin > 0.01) b.q.premultiply(turn.setFromAxisAngle(b.w.clone().divideScalar(spin), spin * dt));
        const floor = this.land.top(b.p.x, b.p.z) + 0.1;
        if (b.p.y < floor) {
          b.p.y = floor;
          if (this.land.wet(b.p.x, b.p.z) && floor < this.land.water(b.p.x, b.p.z) + 0.2) {
            // Into the water, gone
            this.add({ x: b.p.x, y: floor + 0.1, z: b.p.z, vy: 2.5, life: 0.35, size: 0.4, grow: 1.4, a: 0.5, r: 0.75, g: 0.78, b: 0.74, fall: 9 });
            [b.t, b.still] = [LIE + 1.5, true];
            return;
          }
          if (!b.hit) {
            b.hit = true;
            this.landed(b.p.x, b.p.z);
          }
          if (b.v.y < -1.6) {
            // Bounces off the slope it lands on
            const s = this.land.slope(b.p.x, b.p.z);
            b.v.set(b.v.x * 0.55 - s.x * 2.2 + this.spread(0.9), -b.v.y * (0.36 + this.r() * 0.16), b.v.z * 0.55 - s.z * 2.2 + this.spread(0.9));
            b.w.set(this.spread(16), this.spread(16), this.spread(16));
          } else {
            // Comes to rest on its side
            b.still = true;
            b.q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.r() * 6.3);
          }
        }
      }
      this.cases.setMatrixAt(i, m.compose(b.p, b.q, one.setScalar(Math.max(0.0001, fade))));
    });
    this.cases.count = this.brass.length;
    if (changed) this.cases.instanceMatrix.needsUpdate = true;
  }
  get empties(): number {
    return this.brass.filter((b) => b.t < LIE).length;
  }

  /** One puff of a low, wide bank of smoke that drifts along with the wind. */
  private pall(b: { x: number; y: number; z: number; size: number }): void {
    const { r } = this;
    // Along the wind first, wider the further it gets
    const [u, k] = [r(), b.size];
    const g = 0.035 + r() * 0.035;
    this.add({ x: b.x + (u * 44 - 1) * k, y: b.y + 5 + r() * 8, z: b.z + this.spread((3 + u * 9) * k), vx: 2.2 + r() * 1.2, vy: 0.5 + r() * 0.8, vz: 0.2, life: 4 + r() * 2.5, size: (5 + u * 3) * k, grow: 1.2 * k, heat: u < 0.1 ? 0.25 : 0, cool: 0.5, a: 0.46, drag: 0.1, r: g, g: g * 0.96, b: g * 0.92 });
  }
  /** Burning gas under pressure: a tall flame, and black smoke that drifts off. */
  private spout(f: Flame, jet: number): void {
    const { r } = this;
    f.next = 0.045 / this.much;
    const k = 0.025 + r() * 0.025;
    for (let i = 0; i < (jet > 2 ? 2 : 1); i++) this.add({ x: f.x + this.spread(f.size * 0.16), y: f.y + r() * f.size * 0.6, z: f.z + this.spread(f.size * 0.16), vy: 5.5 * jet * (0.75 + r() * 0.4), vx: 0.6 + this.spread(0.5), vz: this.spread(0.5), life: 0.42 + r() * 0.3, size: (0.75 + r() * 0.5) * f.size, grow: 1.5 * f.size, heat: 0.95 + r() * 0.2, cool: 0.62, a: 0.9, drag: 0.9, r: k, g: k, b: k });
    if (r() < (jet > 2 ? 0.3 : 0.12)) this.add({ x: f.x + 0.8 + this.spread(f.size * 0.4), y: f.y + f.size * jet * 1.3, z: f.z + this.spread(f.size * 0.4), vy: 4.2 + r() * 1.6, vx: 2.3 + r() * 1.4, vz: 0.4, life: 3 + r() * 2, size: 1.3 * f.size, grow: 1.7 * f.size, heat: 0.24, cool: 0.4, a: 0.55, drag: 0.2, r: k, g: k * 0.92, b: k * 0.85 });
  }

  private debris(x: number, y: number, z: number, n: number, size: number): void {
    for (let i = 0; i < n; i++) {
      const a = this.r() * 6.3;
      const f = 4 + this.r() * 11;
      if (this.loose.length > 158) this.loose.shift();
      this.loose.push({
        p: new THREE.Vector3(x, y + 0.5, z), v: new THREE.Vector3(Math.sin(a) * f, 7 + this.r() * 12 * Math.sqrt(size), Math.cos(a) * f), q: new THREE.Quaternion().random(),
        w: new THREE.Vector3(this.spread(9), this.spread(9), this.spread(9)), s: new THREE.Vector3(0.2 + this.r() * 0.9, 0.12 + this.r() * 0.25, 0.2 + this.r() * 0.7).multiplyScalar(Math.sqrt(size)), t: 0,
      });
    }
  }

  private scorch(x: number, z: number, size: number): void {
    const y = this.land.floor(x, z);
    if (this.land.wet(x, z)) return;
    const s = this.land.onBridge(x, z) ? { x: 0, z: 0 } : this.land.slope(x, z);
    if (Math.hypot(s.x, s.z) > 0.7) return;
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-s.x, 1, -s.z).normalize());
    q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.r() * 6.3));
    this.marks.setMatrixAt(this.marked % 90, new THREE.Matrix4().compose(new THREE.Vector3(x, y + 0.12, z), q, new THREE.Vector3(size, 1, size)));
    this.marked++;
    this.marks.count = Math.min(90, this.marked);
    this.marks.instanceMatrix.needsUpdate = true;
  }

  spark(x: number, y: number, z: number, hard: boolean, cannon = false): void {
    this.add({ x, y, z, tile: 2, size: cannon ? (hard ? 2.8 : 1.6) : 1.8, life: 0.09, heat: 1, cool: 0.35, a: 1 });
    for (let i = 0; i < (cannon ? (hard ? 14 : 6) : (hard ? 5 : 2)); i++) {
      const a = this.r() * 6.3;
      const speed = cannon ? (hard ? 16 : 8) : 9;
      this.add({ x, y, z, vx: Math.sin(a) * speed, vy: 4 + this.r() * 14, vz: Math.cos(a) * speed, tile: 1, life: 0.18 + this.r() * 0.28, size: hard ? 0.16 : 0.22, heat: 1, cool: 0.45, a: 1, fall: 16, thin: 6 });
    }
    if (!hard) this.add({ x, y, z, vy: 1.5, life: 0.5, size: 0.9, grow: 2, a: 0.35, r: 0.36, g: 0.28, b: 0.2 });
  }
  puff(x: number, y: number, z: number, wet: boolean, cannon = false): void {
    if (wet) for (let i = 0; i < 3; i++) this.add({ x: x + this.spread(0.3), y: y + 0.2, z, vy: 5 + this.r() * 4, vx: this.spread(1), life: 0.5, size: 0.7, grow: 1.8, a: 0.6, r: 0.75, g: 0.78, b: 0.74, fall: 13 });
    else if (!cannon) {
      for (let i = 0; i < 2; i++) this.add({ x, y: y + 0.3, z, vx: this.spread(1.5), vy: 2.5 + this.r() * 3.5, vz: this.spread(1.5), life: 0.45 + this.r() * 0.4, size: 0.7, grow: 2.4, a: 0.55, drag: 3, r: 0.5, g: 0.37, b: 0.23 });
    } else {
      for (let i = 0; i < 7; i++) this.add({ x: x + this.spread(0.4), y: y + 0.2, z: z + this.spread(0.4), vx: this.spread(4), vy: 3 + this.r() * 6, vz: this.spread(4), life: 0.45 + this.r() * 0.35, size: 1.1, grow: 3.2, a: 0.55, drag: 2.4, r: 0.62, g: 0.48, b: 0.32 });
      this.scorch(x, z, 1.3);
    }
  }
  /** Burning flares that fall away to both sides. */
  flares(x: number, y: number, z: number): void {
    for (let i = 0; i < 10; i++) {
      const a = i * 0.628 + this.spread(0.3);
      const v = 11 + this.r() * 6;
      this.add({ x, y: y - 0.5, z, vx: Math.sin(a) * v, vz: Math.cos(a) * v, vy: 2 - this.r() * 5, tile: 2, size: 3.2, life: 1.3 + this.r() * 0.5, heat: 1, cool: 0.35, a: 1, drag: 1.1 });
      this.add({ x, y: y - 0.5, z, vx: Math.sin(a) * v * 0.8, vz: Math.cos(a) * v * 0.8, vy: -1, size: 1.2, grow: 2.6, life: 1.9, a: 0.4, drag: 1.2, r: 0.75, g: 0.73, b: 0.7 });
    }
  }
  muzzle(x: number, y: number, z: number, yaw: number, big: number): void {
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    this.add({ x: x + s * 0.5, y, z: z + c * 0.5, tile: 2, size: 2.6 * big, life: 0.05, heat: 1, cool: 0.5, a: 0.9 });
    if (big > 1) for (let i = 0; i < 4; i++) this.add({ x: x + s * i * 0.5, y, z: z + c * i * 0.5, vx: s * (8 - i), vz: c * (8 - i), vy: 0.6, life: 0.7 + this.r() * 0.4, size: 1.1 * big, grow: 2.2, a: 0.4, drag: 4, r: 0.45, g: 0.4, b: 0.33 });
  }
  /** Smoke behind something flying. */
  trail(x: number, y: number, z: number, size: number, dark: number, heat = 0): void {
    const k = mix(0.62, 0.06, dark);
    this.add({ x: x + this.spread(0.15), y, z: z + this.spread(0.15), vy: 0.5, vx: 0.6, life: 0.7 + size * 0.7, size: size * 0.65, grow: size * 1.3, a: mix(0.5, 0.6, dark), r: k, g: k * 0.95, b: k * 0.88, heat, cool: heat > 0.6 ? 1.6 : 5, drag: 1 });
  }
  /** Sand blown about by the rotor or by wheels. */
  dust(x: number, z: number, vx: number, vz: number, size: number, a: number): void {
    const y = this.land.floor(x, z);
    const wet = this.land.wet(x, z);
    const { green } = this.land.zone;
    this.add({ x, y: y + 0.4, z, vx, vy: wet ? 0.3 : 0.7, vz, life: 0.8 + this.r() * 0.7, tile: 3, size: size * 1.5, grow: size * 2.6, a: wet ? a * 0.6 : a, drag: 1.7, r: wet ? 0.5 : green ? 0.36 : 0.5, g: wet ? 0.56 : green ? 0.35 : 0.355, b: wet ? 0.54 : green ? 0.2 : 0.215 });
  }

  update(dt: number, camera: THREE.Camera): void {
    this.flash.intensity *= Math.exp(-dt * 11);
    this.puffs += dt * 24 * this.much * this.banks.length;
    for (; this.puffs > 1 && this.banks.length; this.puffs--) this.pall(this.banks[(this.r() * this.banks.length) | 0]);
    for (const f of [...this.fires, ...this.steady]) {
      const { jet } = f;
      if (!jet) f.t += dt;
      f.next -= dt;
      if (f.next > 0) continue;
      if (jet) {
        this.spout(f, jet);
        continue;
      }
      const hot = clamp(1.15 - f.t / 26);
      f.next = (hot > 0 ? 0.055 : 0.3) / this.much;
      const k = 0.03 + this.r() * 0.03;
      const at = { x: f.x + this.spread(f.size * 0.9), z: f.z + this.spread(f.size * 0.7) };
      if (hot > 0 && this.r() < 0.62) this.add({ ...at, y: f.y + 0.4 * f.size, vy: 3.2 + this.r() * 2, vx: 0.5, life: 0.4 + this.r() * 0.35, size: (0.9 + this.r()) * f.size * (0.5 + hot * 0.5), grow: 0.4, heat: 0.75 + this.r() * 0.2, cool: 0.7, a: 0.85, drag: 0.4, r: k, g: k, b: k });
      else if (f.t < 90) this.add({ ...at, y: f.y + 1.2 * f.size, vy: 3.6 + this.r() * 1.6, vx: 1.7 + this.r(), vz: 0.3, life: 2.6 + this.r() * 1.8, size: 1.3 * f.size, grow: 1.5 * f.size, heat: hot * 0.25, cool: 0.3, a: hot > 0 ? 0.62 : 0.25, drag: 0.25, r: k, g: k * 0.92, b: k * 0.85 });
    }
    const e = camera.matrixWorldInverse.elements;
    const live: Bit[] = [];
    for (const b of this.bits) {
      b.age += dt;
      if (b.age > b.life) continue;
      live.push(b);
      if (b.age < 0) continue;
      const k = Math.exp(-b.drag * dt);
      [b.vx, b.vz, b.vy] = [b.vx * k, b.vz * k, b.fall ? b.vy - b.fall * dt : b.vy * (b.heat > 0.2 ? k : Math.sqrt(k))];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      b.turn += b.spin * dt;
      b.size += b.grow * dt * (1 - (b.age / b.life) * 0.6);
    }
    this.bits = live;
    // Far ones first, so that near smoke covers them
    const deep = (b: Bit) => e[2] * b.x + e[6] * b.y + e[10] * b.z;
    const order = live.filter((b) => b.age >= 0).sort((p, q) => deep(p) - deep(q));
    const [at, tint, how] = [this.at.array, this.tint.array, this.how.array] as Float32Array[];
    order.forEach((b, i) => {
      const t = b.age / b.life;
      const o = i * 4;
      at[o] = b.x;
      at[o + 1] = b.y;
      at[o + 2] = b.z;
      at[o + 3] = b.size;
      tint[o] = b.r;
      tint[o + 1] = b.g;
      tint[o + 2] = b.b;
      tint[o + 3] = b.a * Math.min(1, b.age * 14 + (b.tile && b.tile < 3 ? 1 : 0)) * (b.tile && b.tile < 3 ? 1 - t * t : Math.pow(1 - t, 0.8));
      // Streaks point along the way they fly, as seen on the screen
      how[o] = b.tile === 1 ? Math.atan2(e[1] * b.vx + e[5] * b.vy + e[9] * b.vz, e[0] * b.vx + e[4] * b.vy + e[8] * b.vz) : b.turn;
      how[o + 1] = b.thin;
      how[o + 2] = b.tile;
      how[o + 3] = Math.max(0, b.heat - b.cool * t);
    });
    this.geo.instanceCount = order.length;
    for (const a of [this.at, this.tint, this.how]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, order.length * 4);
      a.needsUpdate = true;
    }
    const m = new THREE.Matrix4();
    this.roll(dt);
    const color = new THREE.Color();
    this.loose = this.loose.filter((c) => c.t < 14);
    this.loose.forEach((c, i) => {
      c.t += dt;
      const floor = this.land.floor(c.p.x, c.p.z) + 0.1;
      if (c.p.y > floor || c.v.y > 0) {
        c.v.y -= 22 * dt;
        c.p.addScaledVector(c.v, dt);
        c.q.premultiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(c.w.x * dt, c.w.y * dt, c.w.z * dt)));
        if (c.p.y < floor) {
          c.p.y = floor;
          if (Math.abs(c.v.y) > 3 && floor > 0.2) {
            c.v.set(c.v.x * 0.5, -c.v.y * 0.3, c.v.z * 0.5);
            c.w.multiplyScalar(0.5);
          } else c.v.set(0, -1, 0);
        }
      }
      this.chunks.setColorAt(i, color.setHex(c.c ?? 0x4a4038));
      this.chunks.setMatrixAt(i, m.compose(c.p, c.q, c.t > 12 ? c.s.clone().multiplyScalar((14 - c.t) / 2) : c.s));
    });
    this.chunks.count = this.loose.length;
    this.chunks.instanceMatrix.needsUpdate = this.chunks.instanceColor!.needsUpdate = true;
  }

  /** Bullets and shells as short bright lines. Player cannon rounds are ribbons that face the camera. */
  drawShots(shots: Shot[], cam: THREE.Camera, inside: boolean): void {
    let n = 0;
    let ribbon = 0;
    const [m, p, q, s, z] = [new THREE.Matrix4(), new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Vector3(0, 0, 1)];
    const [head, tail, dir, toCam, side, along, normal] = Array.from({ length: 7 }, () => new THREE.Vector3());
    const color = new THREE.Color();
    for (const b of shots) {
      if (!['gun', 'mg', 'shell'].includes(b.kind)) continue;
      dir.set(b.vx, b.vy, b.vz);
      const fast = dir.length() || 1;
      dir.multiplyScalar(1 / fast);
      if (b.mine && b.kind === 'gun' && ribbon < 80) {
        const long = Math.min(14, b.age * fast + 1.5);
        head.set(b.x, b.y, b.z);
        tail.copy(head).addScaledVector(dir, -long);
        // The cockpit sim fires from the sight. Start the visual ribbon lower, then converge onto the real shot.
        if (inside) {
          head.y -= 1.55 * clamp(1 - b.age / 0.19);
          tail.y -= 1.55 * clamp(1 - (b.age - long / fast) / 0.19);
        }
        along.subVectors(head, tail).normalize();
        toCam.subVectors(cam.position, head);
        side.crossVectors(along, toCam);
        if (side.lengthSq() < 1e-6) side.setFromMatrixColumn(cam.matrixWorld, 0).cross(along);
        side.normalize();
        normal.crossVectors(side, along).normalize();
        m.makeBasis(side, along, normal);
        m.scale(s.set(0.13, head.distanceTo(tail), 1));
        m.setPosition(p.copy(head).lerp(tail, 0.5));
        this.streaks.setMatrixAt(ribbon, m);
        ribbon++;
        continue;
      }
      if (n >= 260) continue;
      q.setFromUnitVectors(z, dir);
      const long = Math.min(b.kind === 'shell' ? 3.4 : b.mine ? 5.5 : 3.6, b.age * fast + 0.5);
      const wide = b.kind === 'shell' ? 0.55 : b.mine ? 0.17 : 0.3;
      p.set(b.x, b.y, b.z).addScaledVector(dir, -long / 2);
      this.tracers.setMatrixAt(n, m.compose(p, q, s.set(wide, wide, long)));
      this.tracers.setColorAt(n, b.mine ? color.setRGB(1, 0.9, 0.55) : color.setRGB(1, 0.27, 0.07));
      n++;
    }
    this.tracers.count = n;
    this.streaks.count = ribbon;
    this.tracers.instanceMatrix.needsUpdate = this.streaks.instanceMatrix.needsUpdate = true;
    if (this.tracers.instanceColor) this.tracers.instanceColor.needsUpdate = true;
  }
  get count(): number {
    return this.bits.length;
  }
}
