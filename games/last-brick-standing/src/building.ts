// Where you choose a level: one tall building made of the five worlds. It comes down from the top.
import * as THREE from 'three';
import { FLAT } from './air';
import { build, NAMES, PLACE, TRIAL, type Place } from './level';
import { lumpShape, noise, tex } from './pieces';
import type { Kind } from './structure';

const CW = 2.42,
  CH = 1.3,
  ACROSS = 4,
  GAP = 0.3; // between two worlds
const COLOR: Record<Kind, string> = { glass: '#9ff0ea', ice: '#bfe4ff', steel: '#7f90a3', stone: '#c9bda9', hard: '#77787c', ledge: '#6d665c', wood: '#eaa565', post: '#d08a4c', beam: '#b87a48' };
const FRAME: Record<Place, { map: THREE.Texture; normal: THREE.Texture; color: string; back: string; glow: string }> = {
  glasshouse: { map: tex.stone, normal: tex.stoneN, color: '#dfeee4', back: '#1d3a33', glow: '#ffe6a8' },
  mill: { map: tex.wood, normal: tex.woodN, color: '#b87b48', back: '#3a2416', glow: '#ffc37a' },
  castle: { map: tex.wall, normal: tex.wallN, color: '#a8a196', back: '#1d222c', glow: '#ffb066' },
  cavern: { map: tex.ice, normal: tex.iceN, color: '#9fd0f2', back: '#0e2a44', glow: '#8fd0ff' },
  foundry: { map: tex.rust, normal: tex.rustN, color: '#9a8178', back: '#33140a', glow: '#ff8a40' },
};
/** The endless tower comes after the last level. */
export const ENDLESS = TRIAL;
const HIGH = (TRIAL / ACROSS) * CH + 4 * GAP;
const TOPS = 2.1; // the glass roof and the endless tower above it

export interface Cell {
  x: number;
  y: number;
  w: number;
  h: number;
}
export class Building {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(22, 1, 1, 120);
  cells: Cell[] = [];
  private bits!: THREE.InstancedMesh;
  /** Each little block: which level it belongs to, and where it stands. */
  private small: { cell: number; x: number; y: number; w: number; h: number; a: number }[] = [];
  private rubble!: THREE.InstancedMesh;
  private lumps: { cell: number; x: number; y: number; z: number; s: number }[] = [];
  private stars: THREE.Mesh[] = [];
  private got: number[] = [];
  /** Seconds since a level began to fall. */
  private falling = new Map<number, number>();
  private mark: THREE.Mesh;
  private frame = new THREE.Group();
  private tower = new THREE.Group();
  private time = { value: 0 };
  private at = 0;
  private hop = 0;
  private gold = new THREE.MeshStandardMaterial({ color: '#ffb52e', roughness: 0.3, metalness: 0.6, emissive: '#c26a00', emissiveIntensity: 0.55, envMapIntensity: 3 });
  private empty = new THREE.MeshStandardMaterial({ color: '#4a4640', roughness: 0.9 });

  constructor(env: THREE.Texture | null) {
    this.scene.environment = env;
    this.scene.environmentIntensity = 0.32;
    this.sky();
    for (let i = 0; i < TRIAL; i++) this.cells.push({ x: ((i % ACROSS) - (ACROSS - 1) / 2) * CW, y: HIGH / 2 - (Math.floor(i / ACROSS) + 0.5) * CH - Math.floor(i / 8) * GAP, w: CW, h: CH });
    this.cells.push({ x: 0, y: HIGH / 2 + 1.25, w: 2.6, h: 1.8 });
    this.walls();
    this.roof();
    this.fill();
    this.mark = this.add(
      new THREE.PlaneGeometry(1, 1),
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: this.time }, vertexShader: FLAT,
        fragmentShader: `varying vec2 vU; uniform float uT; void main() { vec2 p = abs(vU * 2.0 - 1.0); float e = max(p.x, p.y);
          float a = smoothstep(0.72, 0.93, e) * (1.0 - smoothstep(0.95, 1.0, e)) + (1.0 - e) * 0.1;
          gl_FragColor = vec4(vec3(1.0, 0.58, 0.16) * a * (1.5 + 0.4 * sin(uT * 4.0)), 1.0); }`,
      }),
    );
    this.mark.castShadow = false;
    const sun = new THREE.DirectionalLight('#ffd9ab', 2.5);
    sun.position.set(-9, 12, 16);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 11, bottom: -11, near: 1, far: 50 });
    sun.shadow.bias = -0.0015;
    this.scene.add(sun, new THREE.HemisphereLight('#b9c6e6', '#5a3a26', 1.05), this.frame, this.tower);
  }
  private add(g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, to: THREE.Object3D = this.scene) {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    o.castShadow = o.receiveShadow = true;
    to.add(o);
    return o;
  }
  private box(x: number, y: number, z: number, w: number, h: number, d: number, m: THREE.Material) {
    const g = new THREE.BoxGeometry(w, h, d),
      p = g.attributes.position,
      n = g.attributes.normal,
      uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const [a, b, c] = [p.getX(i), p.getY(i), p.getZ(i)],
        [u, v] = Math.abs(n.getZ(i)) > 0.5 ? [a, b] : Math.abs(n.getX(i)) > 0.5 ? [c, b] : [a, c];
      uv.setXY(i, u / 1.8 + noise(x + y * 3), v / 1.8 + noise(y + x * 3));
    }
    return this.add(g, m, x, y, z, this.frame);
  }

  /** Evening over a town, with a few lit windows. */
  private sky() {
    const s = this.add(
      new THREE.PlaneGeometry(90, 60),
      new THREE.ShaderMaterial({
        uniforms: { uT: this.time }, vertexShader: FLAT, depthWrite: false,
        fragmentShader: `varying vec2 vU; uniform float uT;
          float h(float n) { return fract(sin(n * 91.7) * 43758.5); }
          void main() {
            vec2 p = (vU - 0.5) * vec2(90.0, 60.0);
            float k = clamp((p.y + 14.0) / 34.0, 0.0, 1.0);
            vec3 c = mix(vec3(0.62, 0.27, 0.13), vec3(0.2, 0.13, 0.22), smoothstep(0.0, 0.5, k));
            c = mix(c, vec3(0.03, 0.045, 0.1), smoothstep(0.4, 1.0, k));
            for (int i = 0; i < 2; i++) {
              float f = float(i), w = 3.4 - f * 0.8, id = floor(p.x / w + f * 0.4), x = fract(p.x / w + f * 0.4);
              float top = -11.5 + h(id + f * 40.0) * 5.5 - f * 2.6;
              vec3 wall = mix(vec3(0.17, 0.09, 0.09), vec3(0.075, 0.05, 0.065), f);
              vec2 g = vec2(x * 5.0, p.y * 1.3), q = abs(fract(g) - 0.5);
              float lit = step(0.86, h(dot(floor(g), vec2(1.7, 9.1)) + id * 3.0)) * step(max(q.x, q.y), 0.28);
              wall += vec3(0.75, 0.42, 0.13) * lit * 0.6;
              c = mix(c, wall, step(p.y, top));
            }
            gl_FragColor = vec4(c, 1.0); }`,
      }),
      0, 2, -14,
    );
    s.castShadow = s.receiveShadow = false;
    const ground = this.add(new THREE.PlaneGeometry(90, 70).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#4a3c34', roughness: 1, map: tex.stone }), 0, -HIGH / 2 - 0.35, 20);
    ground.castShadow = false;
  }
  private walls() {
    const wide = CW * ACROSS;
    for (let f = 0; f < 5; f++) {
      const place = PLACE[f * 8],
        k = FRAME[place],
        m = new THREE.MeshStandardMaterial({ map: k.map, normalMap: k.normal, color: k.color, roughness: place === 'cavern' ? 0.2 : 0.8, envMapIntensity: place === 'cavern' ? 2 : 1 }),
        top = HIGH / 2 - f * (CH * 2 + GAP),
        mid = top - CH;
      const back = this.add(new THREE.PlaneGeometry(wide, CH * 2), new THREE.MeshStandardMaterial({ color: k.back, roughness: 1, emissive: k.back, emissiveIntensity: 0.55 }), 0, mid, -0.62, this.frame);
      back.castShadow = false;
      for (let c = 0; c <= ACROSS; c++) this.box((c - ACROSS / 2) * CW, mid, 0, c % ACROSS ? 0.1 : 0.3, CH * 2, c % ACROSS ? 1.1 : 1.5, m);
      for (const [y, h, d] of [[top + (f ? GAP / 2 : 0.08), f ? GAP : 0.16, 1.55], [mid, 0.1, 1.2]]) this.box(0, y, 0, wide + (h > 0.12 ? 0.5 : 0), h, d, m);
      if (f === 4) this.box(0, top - CH * 2 - 0.16, 0, wide + 0.7, 0.36, 1.8, m);
    }
  }
  /** A glass roof, and out of it the endless tower, which goes on beyond the picture. */
  private roof() {
    const white = new THREE.MeshStandardMaterial({ color: '#e4efe8', roughness: 0.5 }),
      pane = new THREE.MeshStandardMaterial({ color: '#a9e6dd', roughness: 0.08, transparent: true, opacity: 0.35, envMapIntensity: 5, side: THREE.DoubleSide }),
      half = (CW * ACROSS) / 2 + 0.1,
      y = HIGH / 2 + 0.16;
    for (const s of [-1, 1]) {
      const shape = new THREE.Shape();
      shape.moveTo(s * half, 0);
      shape.lineTo(s * 1.25, 0);
      shape.lineTo(s * 1.25, 1.05);
      shape.lineTo(s * half, 0);
      this.add(new THREE.ShapeGeometry(shape), pane, 0, y, 0.55, this.frame).castShadow = false;
      const long = Math.hypot(half - 1.25, 1.05),
        beam = this.add(new THREE.BoxGeometry(long, 0.1, 1.4), white, (s * (half + 1.25)) / 2, y + 0.525, 0, this.frame);
      beam.rotation.z = -s * Math.atan2(1.05, half - 1.25);
      for (let i = 0; i < 4; i++) {
        const k = i / 4,
          tall = 1.05 * (1 - k);
        this.add(new THREE.BoxGeometry(0.06, tall, 0.06), white, s * (1.25 + (half - 1.25) * k), y + tall / 2, 0.58, this.frame);
      }
    }
    const colors = ['#9ff0ea', '#eaa565', '#c9bda9', '#bfe4ff', '#e8bd8e', '#d4583a'],
      m = new THREE.InstancedMesh(new THREE.BoxGeometry(0.56, 0.25, 0.9), new THREE.MeshStandardMaterial({ map: tex.stone, roughness: 0.6 }), 4 * 44),
      o = new THREE.Object3D();
    for (let r = 0; r < 44; r++)
      for (let c = 0; c < 4; c++) {
        o.position.set((c - 1.5) * 0.58 + (r % 2 ? 0.05 : -0.05), HIGH / 2 + 0.3 + r * 0.27, 0);
        o.updateMatrix();
        m.setMatrixAt(r * 4 + c, o.matrix);
        m.setColorAt(r * 4 + c, new THREE.Color(colors[Math.floor(r / 3) % 6]).multiplyScalar(0.75 + noise(r * 9 + c) * 0.4));
      }
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false;
    this.tower.add(m);
  }
  /** The real walls, as small as a room, and what is left of them afterwards. */
  private fill() {
    const colors: THREE.Color[] = [],
      dust: THREE.Color[] = [];
    for (let i = 0; i < TRIAL; i++) {
      // Not what a boss keeps ready outside the picture
      const blocks = build(i).blocks.filter((b) => b.part !== 'shot' && b.part !== 'icicle' && b.y > 3),
        c = this.cells[i],
        x0 = Math.min(...blocks.map((b) => b.x - b.w / 2)),
        x1 = Math.max(...blocks.map((b) => b.x + b.w / 2)),
        y0 = Math.min(...blocks.map((b) => b.y - b.h / 2)),
        y1 = Math.max(...blocks.map((b) => b.y + b.h / 2)),
        k = Math.min((CW - 0.3) / (x1 - x0), (CH - 0.2) / (y1 - y0));
      for (const b of blocks) {
        this.small.push({ cell: i, x: c.x + (b.x - (x0 + x1) / 2) * k, y: c.y + CH / 2 - 0.08 + (b.y - y1) * k, w: b.w * k * 0.93, h: b.h * k * 0.9, a: b.a });
        colors.push(new THREE.Color(b.tint ?? COLOR[b.kind]).multiplyScalar(0.8 + noise(b.id) * 0.35));
      }
      for (let n = 0; n < 34; n++) {
        const u = noise(i * 50 + n) * 2 - 1,
          up = noise(i * 70 + n + 9);
        this.lumps.push({ cell: i, x: c.x + u * (CW / 2 - 0.25), y: c.y - CH / 2 + 0.1 + up * (1 - Math.abs(u)) * 0.34, z: 0.42 - up * 0.7, s: 0.07 + noise(n + i * 3) * 0.075 });
        const b = blocks[Math.floor(noise(n * 7 + i) * blocks.length)];
        dust.push(new THREE.Color(b.tint ?? COLOR[b.kind]).multiplyScalar(0.7 + noise(n) * 0.3));
      }
    }
    const make = (g: THREE.BufferGeometry, list: THREE.Color[], map?: THREE.Texture) => {
      const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ roughness: 0.55, map: map ?? null, envMapIntensity: 1.4 }), list.length);
      list.forEach((c, i) => m.setColorAt(i, c));
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
      this.scene.add(m);
      return m;
    };
    this.bits = make(new THREE.BoxGeometry(1, 1, 1), colors);
    this.rubble = make(lumpShape, dust, tex.stone);
    const s = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 0.085 : 0.2,
        a = (i / 10) * Math.PI * 2;
      s.lineTo(Math.sin(a) * r, Math.cos(a) * r);
    }
    const star = new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2 });
    for (let i = 0; i < TRIAL * 3; i++) {
      const c = this.cells[Math.floor(i / 3)],
        n = (i % 3) - 1;
      this.stars.push(this.add(star, this.empty, c.x + 0.2 + n * 0.5, c.y + (n ? 0.08 : 0.16), 0.5));
    }
  }

  /** `stars` for every level. Levels in `fresh` fall down now, before the player's eyes. */
  dress(stars: number[], fresh: number[]) {
    this.got = stars;
    this.falling = new Map(fresh.map((i, n) => [i, -0.5 - n * 0.35]));
    this.pose();
  }
  choose(i: number) {
    const c = this.cells[i];
    this.at = i;
    this.hop = 1;
    this.mark.position.set(c.x, c.y, 0.85);
    this.mark.scale.set(c.w * 1.04, c.h * 1.08, 1);
  }
  private pose() {
    const o = new THREE.Object3D(),
      none = new THREE.Matrix4().makeScale(0, 0, 0),
      age = (i: number) => (this.got[i] ? (this.falling.get(i) ?? 99) : -1);
    this.small.forEach((b, i) => {
      const t = age(b.cell) - noise(i) * 0.35;
      if (t > 0.75) return this.bits.setMatrixAt(i, none);
      const c = this.cells[b.cell],
        f = Math.max(0, t);
      o.position.set(b.x + (noise(i + 3) - 0.5) * f * 0.8, Math.max(c.y - CH / 2 + 0.12, b.y - 4.2 * f * f), f * noise(i + 5) * 0.5);
      o.rotation.set(f * (noise(i + 7) - 0.5) * 8, 0, b.a + f * (noise(i + 8) - 0.5) * 9);
      o.scale.set(b.w, b.h, 0.24);
      o.updateMatrix();
      this.bits.setMatrixAt(i, o.matrix);
    });
    o.rotation.set(0, 0, 0);
    this.lumps.forEach((l, i) => {
      const k = Math.min(1, Math.max(0, (age(l.cell) - 0.4) * 3));
      if (!k) return this.rubble.setMatrixAt(i, none);
      o.position.set(l.x, l.y, l.z);
      o.rotation.set(l.x * 9, l.y * 7, i);
      o.scale.setScalar(l.s * k);
      o.updateMatrix();
      this.rubble.setMatrixAt(i, o.matrix);
    });
    this.bits.instanceMatrix.needsUpdate = this.rubble.instanceMatrix.needsUpdate = true;
    this.stars.forEach((s, i) => {
      const cell = Math.floor(i / 3),
        t = age(cell) - 0.7 - (i % 3) * 0.22;
      s.visible = t > 0;
      s.material = i % 3 < this.got[cell] ? this.gold : this.empty;
      s.scale.setScalar(t < 0.3 ? 1 + (0.3 - t) * 4 : 1);
    });
  }

  resize(w: number, h: number, top: number, low: number) {
    const H = HIGH + TOPS + 0.7,
      W = CW * ACROSS + 1,
      high = Math.max((H * h) / (h - top - low), (W * h) / w);
    this.camera.aspect = w / h;
    const y = (TOPS - 0.7) / 2 + (((top - low) / h) * high) / 2;
    this.camera.position.set(0, y, high / 2 / Math.tan((this.camera.fov * Math.PI) / 360) + 0.7);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }
  spot(i: number, w: number, h: number) {
    const v = new THREE.Vector3(),
      c = this.cells[i],
      at = (x: number, y: number) => {
        v.set(x, y, 0.5).project(this.camera);
        return [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h];
      },
      [x0, y0] = at(c.x - c.w / 2, c.y + c.h / 2),
      [x1, y1] = at(c.x + c.w / 2, c.y - c.h / 2);
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  draw(gl: THREE.WebGLRenderer, dt: number, still: boolean) {
    this.time.value += still ? 0 : dt;
    if (this.falling.size) {
      for (const [i, t] of this.falling) this.falling.set(i, still ? 99 : t + dt);
      this.pose();
      for (const [i, t] of this.falling) if (t > 2.5) this.falling.delete(i);
    }
    this.hop = Math.max(0, this.hop - dt * 2.5);
    const c = this.cells[this.at],
      k = 1 + (still ? 0 : Math.sin(this.hop * Math.PI) * 0.05);
    this.mark.scale.set(c.w * 1.04 * k, c.h * 1.08 * k, 1);
    gl.setRenderTarget(null);
    gl.render(this.scene, this.camera);
  }
}
export const labelOf = (i: number) => (i === ENDLESS ? 'The endless tower' : `${i + 1}. ${NAMES[i]}`);
