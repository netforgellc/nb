// The Glasshouse: a Victorian greenhouse in morning sun. Everything behind the blocks stays darker and softer than they are.
import * as THREE from 'three';
import { HALF } from './fall';
import { noise, tex } from './pieces';

const FLAT = 'varying vec2 vU; void main() { vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
type Bar = [x: number, y: number, z: number, w: number, h: number, d: number, turn?: number];

export class Garden {
  group = new THREE.Group();
  private pollen: THREE.Points;
  private plants: { mesh: THREE.InstancedMesh; sway: THREE.IUniform<number> }[] = [];

  constructor(few: boolean) {
    this.outside();
    this.frame();
    this.leaves(few ? 0.6 : 1);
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
    const p = new THREE.Mesh(new THREE.PlaneGeometry(56, 40), m);
    p.position.set(0, 8, -9.5);
    this.group.add(p);
  }

  /** Cast iron: the arched end wall, the ribs of the roof, and a slim column on each side of the field. */
  private frame() {
    const bars: Bar[] = [],
      Z = -8.6;
    for (let x = -24; x <= 24; x += 2) bars.push([x, 5, Z, x % 8 === 0 ? 0.3 : 0.1, 32, x % 8 === 0 ? 0.5 : 0.16]);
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
    // A low brick wall, on which the greenhouse stands
    const map = tex.wall.clone(),
      normalMap = tex.wallN.clone();
    map.repeat.set(9, 2.6);
    normalMap.repeat.set(9, 2.6);
    const brick = new THREE.Mesh(new THREE.BoxGeometry(56, 14, 1), new THREE.MeshStandardMaterial({ map, normalMap, color: '#5b4a40', roughness: 1 }));
    brick.position.set(0, -8.1, -8);
    this.group.add(brick);
  }

  /** Banana leaves and ferns in pots, and baskets that hang at the sides. */
  private leaves(much: number) {
    const blade = (w: number, droop: number) => {
      const g = new THREE.PlaneGeometry(1, 1, 2, 7).translate(0, 0.5, 0),
        p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i),
          x = p.getX(i);
        p.setXYZ(i, x * w * Math.sin(Math.PI * Math.min(1, 0.06 + y * 0.93)) ** 0.7, y * (1 - y * droop * 0.35), Math.abs(x) * 0.28 * w + y * y * droop);
      }
      g.computeVertexNormals();
      return g;
    };
    const o = new THREE.Object3D(),
      pots: [number, number, number, number][] = [];
    const kind = (geometry: THREE.BufferGeometry, list: { x: number; y: number; z: number; n: number; size: number; up: number }[], base: string) => {
      const sway = { value: 0 },
        m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.55, side: THREE.DoubleSide });
      m.onBeforeCompile = (s) => {
        s.uniforms.uSway = sway;
        s.vertexShader = 'uniform float uSway;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.x += sin(uSway + instanceMatrix[3].x * 2.0 + instanceMatrix[1].x * 5.0) * 0.05 * position.y * position.y;');
      };
      const all = list.flatMap((q) => Array.from({ length: Math.round(q.n * much) }, (_, i) => ({ q, i, n: Math.round(q.n * much) }))),
        mesh = new THREE.InstancedMesh(geometry, m, all.length);
      all.forEach(({ q, i, n }, k) => {
        o.position.set(q.x + (noise(k + 3) - 0.5) * 0.3, q.y, q.z + (noise(k + 4) - 0.5) * 0.3);
        o.rotation.set(0, (i / n) * Math.PI * 2 + noise(k) * 0.9, 0);
        o.rotateX(q.up + (noise(k + 7) - 0.4) * 0.6);
        o.scale.setScalar(q.size * (0.65 + noise(k + 11) * 0.6));
        o.updateMatrix();
        mesh.setMatrixAt(k, o.matrix);
        mesh.setColorAt(k, new THREE.Color(base).multiplyScalar((0.55 + noise(k + 23) * 0.75) * (Math.abs(q.x) < HALF ? 0.3 : 1)));
      });
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.plants.push({ mesh, sway });
    };
    const banana = [-12.6, -9.4, 9.2, 12.4, -5.4, 5.6].map((x, i) => ({ x, y: -0.6, z: i < 4 ? -4.4 - (i % 2) : -6.8, n: 13, size: i < 4 ? 5.2 : 3.6, up: 0.42 }));
    kind(blade(0.34, 0.75), banana, '#2f5a30');
    const fern = [-11, -7.9, 7.9, 10.8, -2.6, 0.4, 3.2].map((x, i) => ({ x, y: -0.9, z: i < 4 ? -3.6 : -6.4, n: 26, size: 2.3, up: 0.85 }));
    const baskets = [-10.4, 10.4].map((x) => ({ x, y: 10.6, z: -3.6, n: 34, size: 2, up: 1.45 }));
    kind(blade(0.13, 1.1), [...fern, ...baskets], '#3b6a35');
    for (const q of [...banana, ...fern]) pots.push([q.x, q.y - 0.7, q.z, q.size > 3 ? 0.85 : 0.6]);
    for (const q of baskets) pots.push([q.x, q.y - 0.3, q.z, 0.6]);
    const clay = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 0.72, 1.6, 18), new THREE.MeshStandardMaterial({ color: '#7d4a33', roughness: 0.9 }), pots.length);
    pots.forEach(([x, y, z, r], i) => {
      o.position.set(x, y, z);
      o.rotation.set(0, 0, 0);
      o.scale.set(r, r, r);
      o.updateMatrix();
      clay.setMatrixAt(i, o.matrix);
    });
    this.group.add(clay);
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
    if (!steady) for (const p of this.plants) p.sway.value = t * 0.7;
  }
}
