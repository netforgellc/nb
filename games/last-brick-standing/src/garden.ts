// The Glasshouse: a Victorian greenhouse in morning sun. Everything behind the blocks stays darker and softer than they are.
import * as THREE from 'three';
import { HALF } from './fall';
import { noise, tex } from './pieces';

const FLAT = 'varying vec2 vU; void main() { vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
type Bar = [x: number, y: number, z: number, w: number, h: number, d: number, turn?: number];

/** Where each plant is in the picture, and how wide it is for its height. Made from Poly Haven models: see public/CREDITS.md. */
const CUT = {
  tree_a: [0.0039, 0.625, 0.1797, 0.3704, 0.575],
  tree_b: [0.1914, 0.625, 0.2236, 0.3704, 0.716],
  tree_d: [0.4229, 0.625, 0.1704, 0.3704, 0.545],
  pot1: [0.6011, 0.6944, 0.1094, 0.3009, 0.431],
  pot2: [0.7183, 0.7523, 0.1699, 0.2431, 0.829],
  pot2b: [0.0039, 0.3727, 0.1504, 0.2431, 0.733],
  cal_a: [0.1621, 0.4248, 0.229, 0.191, 1.421],
  cal_c: [0.3989, 0.4248, 0.2236, 0.191, 1.388],
  cal_d: [0.6304, 0.4248, 0.272, 0.191, 1.688],
  anth_a: [0.0039, 0.1898, 0.2456, 0.1736, 1.677],
  anth_b: [0.2573, 0.1898, 0.21, 0.1736, 1.433],
  fern_a: [0.4751, 0.213, 0.2329, 0.1505, 1.835],
  fern_b: [0.7158, 0.213, 0.2397, 0.1505, 1.888],
  fern_c: [0.0039, 0.0301, 0.2705, 0.1505, 2.131],
  fern_d: [0.2822, 0.0301, 0.3447, 0.1505, 2.715],
} as const;
/** How much of the bottom doesn't bend: a pot, a trunk. */
const STIFF: Partial<Record<keyof typeof CUT, number>> = { pot1: 0.42, pot2: 0.43, pot2b: 0.43, tree_a: 0.3, tree_b: 0.2, tree_d: 0.1 };
interface Sprite {
  kind: keyof typeof CUT;
  x: number;
  y: number;
  z: number;
  high: number;
  tone: number;
  flip: boolean;
}
const BED = -0.7; // the top edge of the raised bed

export class Garden {
  group = new THREE.Group();
  private pollen: THREE.Points;
  private breeze = { value: 0 };

  constructor(few: boolean) {
    this.outside();
    this.frame();
    this.plant(few);
    this.shafts();
    this.pollen = this.dust(few ? 70 : 150);
  }

  /** The garden behind the panes: misty, out of focus, with the sun low on the left. */
  private outside() {
    const m = new THREE.ShaderMaterial({
      vertexShader: FLAT,
      fragmentShader: `varying vec2 vU;
        float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.0), f.x), f.y); }
        void main() {
          vec2 p = vec2(vU.x * 56.0, vU.y * 40.0);
          vec3 c = mix(vec3(0.030, 0.062, 0.050), vec3(0.120, 0.150, 0.120), smoothstep(0.25, 0.8, vU.y));
          float far = smoothstep(0.0, 1.0, n(p * 0.16) * 0.7 + n(p * 0.6) * 0.2 + 0.85 - vU.y * 1.3);
          c = mix(c, vec3(0.022, 0.052, 0.034), far * 0.75);
          float near = smoothstep(0.1, 0.95, n(p * 0.34 + 9.0) * 0.7 + n(p * 1.4) * 0.15 + 0.7 - vU.y * 1.7);
          c = mix(c, vec3(0.010, 0.028, 0.017), near * 0.8);
          float sun = 1.0 - smoothstep(0.0, 0.36, distance(vU, vec2(0.17, 0.80)));
          c += vec3(0.85, 0.57, 0.24) * sun * sun * 0.85;
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    const p = new THREE.Mesh(new THREE.PlaneGeometry(70, 50), m);
    p.position.set(0, 10, -9.5);
    this.group.add(p);
  }

  /** Cast iron: the arched end wall, the ribs of the roof, and a slim column on each side of the field. */
  private frame() {
    const bars: Bar[] = [],
      Z = -8.6;
    for (let x = -24; x <= 24; x += 2) bars.push([x, 11, Z, x % 8 === 0 ? 0.3 : 0.1, 44, x % 8 === 0 ? 0.5 : 0.16]);
    for (const y of [-1.5, 2.2, 6, 9.8]) bars.push([0, y, Z, 50, y === 9.8 ? 0.42 : 0.12, 0.3]);
    // Round arches above the crossbar
    for (const cx of [-16, 0, 16])
      for (const [r, thick] of [[7.8, 0.34], [5.2, 0.14], [2.6, 0.14]])
        for (let i = 0; i < 28; i++) {
          const a = ((i + 0.5) / 28) * Math.PI;
          bars.push([cx + Math.cos(a) * r, 9.8 + Math.sin(a) * r, Z + 0.1, (Math.PI * r) / 28 + 0.06, thick, 0.4, a + Math.PI / 2]);
        }
    for (const s of [-1, 1]) {
      const x = s * (HALF + 0.42);
      bars.push([x, 9, -0.2, 0.5, 34, 0.7], [x, 9, 0.24, 0.2, 34, 0.24]);
      for (const y of [-3, 1.6, 6.2, 10.8, 15.2]) bars.push([x, y, -0.15, 0.8, 0.22, 0.95], [x, y + 0.24, -0.15, 0.66, 0.14, 0.82]);
      // The next row of columns, for wide screens
      bars.push([s * 15.2, 9, -5, 0.5, 34, 0.6]);
      for (const y of [1.6, 6.2, 10.8]) bars.push([s * 15.2, y, -5, 0.8, 0.24, 0.9]);
    }
    bars.push([0, 15.86, 0, HALF * 2 + 1.4, 0.5, 0.9], [0, 15.66, 0.1, HALF * 2, 0.1, 1.05]);
    const iron = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6, metalness: 0.25 }),
      mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), iron, bars.length),
      o = new THREE.Object3D();
    bars.forEach(([x, y, z, bw, bh, bd, turn = 0], i) => {
      o.position.set(x, y, z);
      o.scale.set(bw, bh, bd);
      o.rotation.z = turn;
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      mesh.setColorAt(i, new THREE.Color(z < -4 ? '#1d2d27' : '#6f8a7b'));
    });
    mesh.receiveShadow = true;
    this.group.add(mesh);
    // The raised bed: brick, with a stone edge and dark soil
    const cloth = (a: THREE.Texture, u: number, v: number) => {
        const c = a.clone();
        c.repeat.set(u, v);
        return c;
      },
      brick = new THREE.Mesh(
        new THREE.BoxGeometry(56, 14, 3.4),
        new THREE.MeshStandardMaterial({ map: cloth(tex.wall, 9, 2.6), normalMap: cloth(tex.wallN, 9, 2.6), color: '#6b5648', roughness: 1 }),
      ),
      edge = new THREE.Mesh(
        new THREE.BoxGeometry(56, 0.3, 1),
        new THREE.MeshStandardMaterial({ map: cloth(tex.stone, 24, 0.3), normalMap: cloth(tex.stoneN, 24, 0.3), color: '#8b8475', roughness: 0.95 }),
      );
    brick.position.set(0, BED - 7.3, -6.3);
    edge.position.set(0, BED - 0.13, -4.7);
    brick.receiveShadow = edge.receiveShadow = true;
    this.group.add(brick, edge);
  }

  /** Photographed plants, cut out and bent by a breeze: trees and pots at the sides, low growth behind the field. */
  private plant(few: boolean) {
    const list: Sprite[] = [];
    const put = (kind: keyof typeof CUT, x: number, y: number, z: number, high: number, tone = 1, flip = false) => list.push({ kind, x, y, z, high, tone, flip });
    // Trees, from back to front
    put('tree_d', -15.4, BED, -7.2, 11.5, 0.55);
    put('tree_d', 14.6, BED, -7.2, 12, 0.5, true);
    put('tree_b', -11.6, BED, -6.6, 8.4, 0.72);
    put('tree_a', 11.6, BED, -6.6, 9.2, 0.72, true);
    put('tree_a', -18.6, BED, -6.4, 8.6, 0.7);
    put('tree_b', 18.4, BED, -6.4, 8.2, 0.7, true);
    // The bed: big leaves at the back, ferns along the front edge. Darker behind the field, so the ball stands out.
    const low = ['cal_a', 'anth_a', 'cal_c', 'anth_b', 'cal_d'] as const,
      ferns = ['fern_b', 'fern_c', 'fern_a', 'fern_d'] as const,
      step = few ? 1.9 : 1.45;
    let k = 0;
    for (let x = -20; x <= 20; x += step, k++) {
      const mid = 1 - Math.min(1, Math.max(0, (Math.abs(x) - 6.5) / 3)),
        tone = 0.78 - mid * 0.46;
      put(low[k % 5], x + noise(k) * 0.8, BED - 0.1, -6.1 - noise(k + 40) * 0.5, (3.7 - mid * 1.4) * (0.8 + noise(k + 80) * 0.45), tone * 0.8, noise(k + 9) > 0.5);
      put(ferns[k % 4], x + 0.7 + noise(k + 20) * 0.7, BED - 0.22, -5.3 - noise(k + 60) * 0.3, (1.9 - mid * 0.5) * (0.8 + noise(k + 90) * 0.4), tone, noise(k + 19) > 0.5);
    }
    // Pots on the edge of the bed
    put('pot2', -9.6, BED + 0.03, -4.35, 3.7, 0.95);
    put('pot1', -12.7, BED + 0.03, -4.4, 5.1, 0.85);
    put('pot2b', 9.4, BED + 0.03, -4.35, 3.4, 0.95, true);
    put('pot1', 12.2, BED + 0.03, -4.4, 4.7, 0.85, true);
    put('pot2', 15, BED + 0.03, -4.4, 3.6, 0.8, true);
    // Hanging baskets
    for (const s of [-1, 1]) {
      const x = s * 10.7;
      put('fern_c', x, 9.5, -4.5, 1.8, 0.72, s > 0);
      put('fern_b', x - 0.15, 9.35, -4.2, 2, 0.95, s < 0);
      this.basket(x, 9.75, -4.4);
    }

    list.sort((a, b) => a.z - b.z);
    const g = new THREE.PlaneGeometry(1, 1, 5, 9).translate(0, 0.5, 0),
      rect = new Float32Array(list.length * 4),
      own = new Float32Array(list.length * 4);
    const m = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, alphaToCoverage: !few || matchMedia('(pointer: coarse)').matches,
      uniforms: { uMap: { value: tex.plants }, uT: this.breeze },
      vertexShader: `attribute vec4 aRect, aOwn; uniform float uT; varying vec2 vU; varying float vTone, vUp;
        void main() {
          vec2 q = vec2(aOwn.w > 0.5 ? 1.0 - uv.x : uv.x, uv.y);
          vU = aRect.xy + q * aRect.zw; vTone = aOwn.x; vUp = uv.y;
          vec4 p = instanceMatrix * vec4(position, 1.0);
          // The higher up, the further it moves: a slow lean of the whole plant, and quicker leaves on top of that
          float up = max(0.0, uv.y - aOwn.y), high = instanceMatrix[1].y;
          float gust = 0.6 + 0.4 * sin(uT * 0.31 + p.x * 0.12);
          p.x += (sin(uT * 0.9 + aOwn.z) * 0.055 + sin(uT * 2.3 + aOwn.z * 3.0 + uv.y * 5.0 + uv.x * 4.0) * 0.016) * gust * up * high;
          p.y += sin(uT * 1.7 + aOwn.z + uv.x * 7.0) * 0.014 * gust * up * high;
          gl_Position = projectionMatrix * modelViewMatrix * p;
        }`,
      fragmentShader: `uniform sampler2D uMap; varying vec2 vU; varying float vTone, vUp;
        void main() {
          vec4 c = texture2D(uMap, vU);
          float a = clamp((c.a - 0.45) / max(fwidth(c.a), 0.001) + 0.5, 0.0, 1.0);
          if (a < 0.35) discard;
          // Less light reaches down into the bed. The sun warms the tops.
          vec3 light = mix(vec3(0.42, 0.52, 0.46), vec3(1.12, 1.02, 0.80), smoothstep(0.0, 0.85, vUp));
          gl_FragColor = vec4(c.rgb * light * vTone, a);
        }`,
    });
    const mesh = new THREE.InstancedMesh(g, m, list.length),
      o = new THREE.Matrix4();
    list.forEach((s, i) => {
      const [u, v, w, h, wide] = CUT[s.kind];
      o.makeScale(s.high * wide, s.high, 1).setPosition(s.x, s.y, s.z);
      mesh.setMatrixAt(i, o);
      rect.set([u, v, w, h], i * 4);
      own.set([s.tone, STIFF[s.kind] ?? 0.05, noise(i + 7) * 6.3, s.flip ? 1 : 0], i * 4);
    });
    g.setAttribute('aRect', new THREE.InstancedBufferAttribute(rect, 4));
    g.setAttribute('aOwn', new THREE.InstancedBufferAttribute(own, 4));
    mesh.frustumCulled = false;
    this.group.add(mesh);
  }

  /** A lined wire basket on three wires that meet at a hook. */
  private basket(x: number, y: number, z: number) {
    const coir = new THREE.MeshStandardMaterial({ map: tex.wood, color: '#8a6a45', roughness: 1 }),
      wire = new THREE.MeshStandardMaterial({ color: '#2b332e', roughness: 0.5, metalness: 0.6 }),
      bowl = new THREE.Mesh(new THREE.SphereGeometry(0.95, 24, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), coir);
    bowl.position.set(x, y, z);
    bowl.scale.y = 0.85;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.96, 0.05, 8, 32), wire);
    rim.rotation.x = Math.PI / 2;
    rim.position.copy(bowl.position);
    this.group.add(bowl, rim);
    const hook = new THREE.Vector3(x, y + 3.4, z),
      line = (a: THREE.Vector3, b: THREE.Vector3) => {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, a.distanceTo(b), 6), wire);
        w.position.copy(a).lerp(b, 0.5);
        w.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
        this.group.add(w);
      };
    for (const a of [0.5, 2.6, 4.7]) line(new THREE.Vector3(x + Math.cos(a) * 0.95, y, z + Math.sin(a) * 0.95), hook);
    line(hook, new THREE.Vector3(x, 26, z));
  }

  private shafts() {
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: FLAT,
      fragmentShader: `varying vec2 vU; void main() {
        float s = smoothstep(0.0, 0.4, vU.x) * (1.0 - smoothstep(0.6, 1.0, vU.x));
        gl_FragColor = vec4(vec3(0.62, 0.47, 0.25) * s * smoothstep(0.0, 0.8, vU.y) * 0.13, 1.0); }`,
    });
    for (const [x, sw] of [[-9, 3], [-4.5, 1.8], [0, 3.4], [6, 2.2], [11, 3]]) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(sw, 30), m);
      p.position.set(x, 8, -4.2);
      p.rotation.z = 0.5;
      this.group.add(p);
    }
  }

  private dust(n: number) {
    const at = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) at.set([(noise(i) - 0.5) * 30, noise(i + 500) * 18, -1.5 - noise(i + 900) * 4], i * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(at, 3));
    const p = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uPx: { value: 1 } },
        vertexShader: `uniform float uT, uPx; varying float vA; void main() { vec3 p = position;
          p.x += sin(uT * 0.21 + position.y * 3.0) * 0.9; p.y = mod(p.y - uT * 0.12 + sin(uT * 0.4 + position.x) * 0.2, 18.0);
          vA = 0.35 + 0.35 * sin(uT * 0.9 + position.x * 9.0); vec4 q = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * q; gl_PointSize = 0.11 * uPx / -q.z; }`,
        fragmentShader: 'varying float vA; void main() { float d = max(0.0, 1.0 - length(gl_PointCoord - 0.5) * 2.0); gl_FragColor = vec4(vec3(0.9, 0.7, 0.36) * d * d * vA, 1.0); }',
      }),
    );
    p.frustumCulled = false;
    this.group.add(p);
    return p;
  }
  /** `px`: how many pixels one unit is, one unit away from the camera. */
  step(t: number, px: number, steady: boolean) {
    const u = (this.pollen.material as THREE.ShaderMaterial).uniforms;
    u.uT.value = t;
    u.uPx.value = px;
    if (!steady) this.breeze.value = t;
  }
}
