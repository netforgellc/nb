// The Foundry: an old iron works at night. Everything is lit from below, by the metal. Dark behind the field.
import * as THREE from 'three';
import { FLAT, shafts } from './air';
import { HALF } from './fall';
import { TOP } from './game';
import { iron, linkShape, noise, tex } from './pieces';

const FLOOR = -0.7;
export const cloth = (a: THREE.Texture, u: number, v: number) => {
  const c = a.clone();
  c.repeat.set(u, v);
  return c;
};
/** Metal that flows: a bright skin with darker flakes that drift along. */
export const melt = (time: { value: number }, speed: number, scale: [number, number], bright = 1) =>
  new THREE.ShaderMaterial({
    uniforms: { uT: time }, vertexShader: FLAT, side: THREE.DoubleSide,
    fragmentShader: `varying vec2 vU; uniform float uT;
      float h(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        vec2 p = vU * vec2(${scale[0].toFixed(1)}, ${scale[1].toFixed(1)});
        p.y += uT * ${speed.toFixed(2)};
        float a = n(p + n(p * 2.0) * 1.2) * 0.6 + n(p * 2.7) * 0.4;
        vec3 c = mix(vec3(0.7, 0.07, 0.0), vec3(2.6, 0.75, 0.1), smoothstep(0.25, 0.55, a));
        c = mix(c, vec3(4.2, 2.3, 0.75), smoothstep(0.55, 0.85, a));
        gl_FragColor = vec4(c * ${bright.toFixed(2)}, 1.0); }`,
  });

/** Sparks that rise with the hot air. */
function sparks(n: number) {
  const at = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) at.set([(noise(i) - 0.5) * 32, noise(i + 500) * 18, -1.8 - noise(i + 900) * 4], i * 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(at, 3));
  const p = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uPx: { value: 1 } },
      vertexShader: `uniform float uT, uPx; varying float vA; void main() { vec3 p = position;
        float s = 0.35 + fract(position.x * 7.31) * 0.6;
        p.y = mod(p.y + uT * s, 18.0); p.x += sin(uT * 0.6 + position.y * 3.0) * 0.5 + sin(p.y * 0.8 + position.x) * 0.4;
        // They cool on the way up, and stay out of the middle
        vA = (1.0 - p.y / 18.0) * (0.5 + 0.5 * sin(uT * 5.0 + position.x * 9.0)) * smoothstep(3.0, 8.0, abs(p.x) + 1.5);
        vec4 q = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * q; gl_PointSize = 0.085 * uPx / -q.z; }`,
      fragmentShader: 'varying float vA; void main() { float d = max(0.0, 1.0 - length(gl_PointCoord - 0.5) * 2.0); gl_FragColor = vec4(vec3(2.4, 0.8, 0.16) * d * vA, 1.0); }',
    }),
  );
  p.frustumCulled = false;
  return p;
}

export class Works {
  group = new THREE.Group();
  private time = { value: 0 };
  private rising: THREE.Points;
  private ram = new THREE.Group();
  private bar!: THREE.MeshBasicMaterial;
  private strike!: THREE.PointLight;
  private spray!: THREE.Points;
  private wheels: { o: THREE.Object3D; speed: number }[] = [];
  private lights: { l: THREE.PointLight; base: number }[] = [];
  private girder = new THREE.MeshStandardMaterial({ map: tex.rust, normalMap: tex.rustN, color: '#8f8a88', roughness: 0.72, metalness: 0.45, envMapIntensity: 1.4 });
  private soot = new THREE.MeshStandardMaterial({ map: tex.rust, normalMap: tex.rustN, color: '#4a4442', roughness: 0.85, metalness: 0.4 });
  private rivets: THREE.Vector3[] = [];

  constructor(few: boolean) {
    this.walls();
    this.steel();
    this.ground();
    this.ladle(12.2);
    this.forge(-12);
    this.group.add(shafts([[-12.6, 2.4], [-4.2, 1.8], [4.6, 1.8], [13.4, 2.4]], 'vec3(0.3, 0.42, 0.62)', 0.3, 0.09));
    this.rising = sparks(few ? 90 : 200);
    this.group.add(this.rising);
    const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.062, 7, 5), iron, this.rivets.length),
      m = new THREE.Matrix4();
    this.rivets.forEach((v, i) => heads.setMatrixAt(i, m.makeTranslation(v)));
    this.group.add(heads);
  }

  private add(g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, to: THREE.Object3D = this.group) {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    o.castShadow = o.receiveShadow = true;
    to.add(o);
    return o;
  }
  /** A box whose picture keeps its size, however long the box is. */
  private box(x: number, y: number, z: number, w: number, h: number, d: number, m: THREE.Material = this.girder, to: THREE.Object3D = this.group) {
    const g = new THREE.BoxGeometry(w, h, d),
      p = g.attributes.position,
      n = g.attributes.normal,
      uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const [a, b, c] = [p.getX(i), p.getY(i), p.getZ(i)];
      const [u, v] = Math.abs(n.getZ(i)) > 0.5 ? [a, b] : Math.abs(n.getX(i)) > 0.5 ? [c, b] : [a, c];
      uv.setXY(i, u / 2.6 + noise(x * 3 + y), v / 2.6 + noise(y * 5 + x));
    }
    return this.add(g, m, x, y, z, to);
  }

  /** Dark brick, with tall windows that show a red sky and other chimneys. */
  private walls() {
    const wall = this.add(
      new THREE.PlaneGeometry(70, 50),
      new THREE.MeshStandardMaterial({ map: cloth(tex.brick, 13, 9.3), normalMap: cloth(tex.brickN, 13, 9.3), color: '#5b4238', roughness: 1, envMapIntensity: 0.3 }),
      0, 10, -9,
    );
    wall.castShadow = false;
    const sky = new THREE.ShaderMaterial({
      uniforms: { uT: this.time }, vertexShader: FLAT,
      fragmentShader: `varying vec2 vU; uniform float uT;
        void main() {
          vec3 c = mix(vec3(0.36, 0.1, 0.035), vec3(0.03, 0.04, 0.075), smoothstep(0.1, 0.9, vU.y));
          // Roofs and chimneys far away, with a little smoke
          float roof = 0.2 + 0.05 * step(0.5, fract(vU.x * 3.0)) + 0.06 * abs(fract(vU.x * 6.0) - 0.5);
          float stack = step(abs(vU.x - 0.7), 0.045) * step(vU.y, 0.52);
          float smoke = smoothstep(0.16, 0.0, abs(vU.x - 0.7 - (vU.y - 0.52) * 0.5 - 0.03 * sin(vU.y * 20.0 - uT))) * step(0.52, vU.y) * (1.0 - vU.y) * 0.5;
          c = mix(c, vec3(0.1, 0.05, 0.045), smoke);
          c *= 1.0 - max(1.0 - step(roof, vU.y), stack) * 0.9;
          // Small panes, some of them dirty
          vec2 g = vec2(vU.x * 5.0, vU.y * 11.0);
          vec2 f = abs(fract(g) - 0.5);
          float dirt = 0.55 + 0.45 * fract(sin(dot(floor(g), vec2(12.9, 78.2))) * 43758.5);
          gl_FragColor = vec4(c * dirt * (1.0 - step(0.44, max(f.x, f.y))), 1.0); }`,
    });
    const arch = (w: number, h: number) => {
      const s = new THREE.Shape();
      s.moveTo(-w, 0);
      s.lineTo(w, 0);
      s.lineTo(w, h - w * 0.5);
      s.quadraticCurveTo(w, h, 0, h);
      s.quadraticCurveTo(-w, h, -w, h - w * 0.5);
      return s;
    };
    for (const x of [-13.2, -4.5, 4.5, 13.2]) {
      const g = new THREE.ShapeGeometry(arch(1.5, 6.6), 14),
        p = g.attributes.position,
        uv = g.attributes.uv;
      for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 3 + 0.5, p.getY(i) / 6.6);
      this.add(g, sky, x, 8, -8.9).castShadow = false;
      const rim = arch(1.85, 6.95);
      rim.holes.push(arch(1.5, 6.6));
      this.add(new THREE.ExtrudeGeometry(rim, { depth: 0.35, bevelEnabled: false, curveSegments: 14 }), new THREE.MeshStandardMaterial({ color: '#4b3a33', roughness: 1, map: cloth(tex.stone, 0.5, 0.5) }), x, 7.9, -8.95);
    }
    // Pipes along the wall, and a walkway with a railing
    for (const [y, r] of [[6.6, 0.3], [5.85, 0.2]]) {
      this.add(new THREE.CylinderGeometry(r, r, 60, 16).rotateZ(Math.PI / 2), this.soot, 0, y, -8.3);
      for (let x = -18; x <= 18; x += 6) this.add(new THREE.CylinderGeometry(r * 1.35, r * 1.35, 0.22, 16).rotateZ(Math.PI / 2), iron, x + 1.3, y, -8.3);
    }
    this.box(0, 3.7, -7.7, 60, 0.18, 1.5, this.soot);
    for (const y of [4.25, 4.75]) this.add(new THREE.CylinderGeometry(0.035, 0.035, 60, 6).rotateZ(Math.PI / 2), iron, 0, y, -6.98);
    for (let x = -18; x <= 18; x += 1.5) this.add(new THREE.CylinderGeometry(0.035, 0.035, 1.05, 6), iron, x, 4.26, -6.98).castShadow = false;
  }

  /** Riveted columns at both sides of the field, a crane rail over it, and trusses in the dark above. */
  private steel() {
    const column = (x: number, z: number, wide: number, deep: number, m = this.girder) => {
      // An H of plates: two flanges and a web
      this.box(x, 8, z, wide * 0.36, 34, deep * 0.8, m);
      for (const s of [-1, 1]) this.box(x + s * (wide / 2 - 0.07), 8, z, 0.14, 34, deep, m);
      for (let y = -5; y < 22; y += 2.6) this.box(x, y, z + deep * 0.36, wide - 0.2, 0.5, 0.12, m);
      for (let y = -5; y < 22; y += 2.6) for (const a of [-0.36, 0.36]) for (const b of [-0.13, 0.13]) this.rivets.push(new THREE.Vector3(x + a * wide * 0.8, y + b, z + deep * 0.36 + 0.07));
    };
    for (const s of [-1, 1]) {
      column(s * (HALF + 0.55), -0.1, 1.1, 1.3);
      column(s * 16.8, -5.4, 1.4, 1.3, this.soot);
      column(s * 8.6, -7.6, 0.8, 0.8, this.soot);
    }
    this.box(0, TOP + 0.3, 0, HALF * 2 + 2.2, 0.56, 0.4);
    for (const y of [0.04, 0.56]) this.box(0, TOP + y, 0, HALF * 2 + 2.2, 0.1, 1.05);
    for (let x = -6.4; x <= 6.4; x += 0.8) this.rivets.push(new THREE.Vector3(x, TOP + 0.44, 0.21), new THREE.Vector3(x, TOP + 0.18, 0.21));
  }

  private ground() {
    const f = this.add(
      new THREE.BoxGeometry(60, 14, 5),
      new THREE.MeshStandardMaterial({ map: cloth(tex.tread, 22, 5), normalMap: cloth(tex.treadN, 22, 5), color: '#a08c80', roughness: 0.6, metalness: 0.5 }),
      0, FLOOR - 7, -6.6,
    );
    f.castShadow = f.receiveShadow = false;
    // A channel of metal runs across the whole hall, along the front edge
    this.box(0, FLOOR - 0.3, -3.9, 60, 0.7, 0.35, this.soot);
    this.box(0, FLOOR + 0.02, -4.95, 60, 0.16, 0.25, this.soot);
    const run = this.add(new THREE.PlaneGeometry(60, 0.8).rotateX(-Math.PI / 2 + 0.25), melt(this.time, 0, [1, 1]), 0, FLOOR + 0.03, -4.45);
    run.material = melt(this.time, 0.0, [70, 2], 0.42);
    (run.material as THREE.ShaderMaterial).fragmentShader = (run.material as THREE.ShaderMaterial).fragmentShader.replace('p.y += uT * 0.00;', 'p.x -= uT * 0.8;');
    run.castShadow = run.receiveShadow = false;
    for (const x of [-10, 0, 10]) this.lamp(x, FLOOR + 0.9, -3.5, 10, 10);
    // Glow in the air above it
    const haze = this.add(
      new THREE.PlaneGeometry(60, 5),
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: this.time }, vertexShader: FLAT,
        fragmentShader: `varying vec2 vU; uniform float uT; void main() { float w = 0.85 + 0.15 * sin(vU.x * 60.0 + sin(vU.y * 14.0 - uT * 2.0) * 1.4);
          gl_FragColor = vec4(vec3(0.5, 0.13, 0.025) * pow(1.0 - vU.y, 2.6) * w * 0.55, 1.0); }`,
      }),
      0, FLOOR + 2.4, -4.4,
    );
    haze.castShadow = haze.receiveShadow = false;
  }
  private lamp(x: number, y: number, z: number, strong: number, far: number, color = '#ff6a1e') {
    const l = new THREE.PointLight(color, strong, far, 1.6);
    l.position.set(x, y, z);
    this.group.add(l);
    this.lights.push({ l, base: strong });
    return l;
  }

  /** A great ladle on a crane, that pours without end into a mold. */
  private ladle(x: number) {
    const z = -5.2,
      y = 6.4,
      pot = new THREE.Group(),
      turned = (pts: [number, number][], m: THREE.Material, to: THREE.Object3D) => this.add(new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), 32), m, 0, 0, 0, to);
    turned([[0, -1.4], [1.2, -1.4], [1.32, -1.25], [1.6, 1.3], [1.72, 1.35], [1.72, 1.55], [1.5, 1.55], [1.45, 1.2]], this.girder, pot);
    for (const [b, r] of [[-0.75, 1.42], [0.45, 1.56]]) this.add(new THREE.TorusGeometry(r, 0.07, 8, 40).rotateX(Math.PI / 2), iron, 0, b, 0, pot);
    const top = this.add(new THREE.CircleGeometry(1.47, 32).rotateX(-Math.PI / 2), melt(this.time, 0.15, [5, 5]), 0, 1.3, 0, pot);
    top.castShadow = false;
    // The lip it pours over
    const lip = this.add(new THREE.CylinderGeometry(0.34, 0.24, 0.55, 16, 1, true, 0, Math.PI), this.girder, -1.66, 1.42, 0, pot);
    lip.rotation.set(0, Math.PI, 1.35);
    pot.position.set(x + 0.4, y, z);
    pot.rotation.z = 0.36;
    this.group.add(pot);
    // The yoke, two bars and a hook block
    for (const s of [-1, 1]) {
      const bar = this.box(x + 0.4 + s * 1.78, y + 1.9, z, 0.24, 4, 0.36);
      bar.rotation.z = s * 0.06;
      this.add(new THREE.CylinderGeometry(0.3, 0.3, 0.5, 18).rotateX(Math.PI / 2), iron, x + 0.4 + s * 1.88, y + 0.1, z + 0.05);
    }
    this.box(x + 0.4, y + 3.95, z, 4.1, 0.44, 0.6);
    this.box(x + 0.4, y + 4.7, z, 1, 1.1, 0.5, this.soot);
    for (const s of [-0.28, 0.28]) this.add(new THREE.CylinderGeometry(0.045, 0.045, 9, 6), iron, x + 0.4 + s, y + 9.7, z);
    // The stream: narrow, and thinner on the way down
    const g = new THREE.CylinderGeometry(0.17, 0.1, 6.95, 12, 12, true),
      p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const down = 0.5 - p.getY(i) / 6.95;
      p.setX(i, p.getX(i) - 0.28 * Math.sqrt(down));
    }
    const sx = x - 1.62;
    const stream = this.add(g, melt(this.time, 5, [2, 9], 1.15), sx, y + 0.9 - 3.475, z + 0.05);
    stream.castShadow = stream.receiveShadow = false;
    // The mold
    this.box(sx - 0.25, FLOOR + 0.5, z, 2.6, 1, 1.5, this.soot);
    for (const a of [-1.2, 1.2]) this.box(sx - 0.25 + a, FLOOR + 0.52, z, 0.16, 1.14, 1.62);
    const pool = this.add(new THREE.PlaneGeometry(2.1, 1.1).rotateX(-Math.PI / 2 + 0.2), melt(this.time, 0.5, [5, 3]), sx - 0.25, FLOOR + 1.06, z + 0.1);
    pool.castShadow = false;
    this.lamp(sx, FLOOR + 2.2, z + 1.6, 30, 11, '#ff7a26');
    this.lamp(x - 0.6, y + 2.8, z + 1.4, 16, 8, '#ff8a34');
    // Bars that have been cast before
    for (let i = 0; i < 9; i++) {
      const hot = Math.max(0, 1 - i * 0.2),
        m = new THREE.MeshStandardMaterial({ map: tex.rust, normalMap: tex.rustN, color: '#8a8480', roughness: 0.7, metalness: 0.5, emissive: new THREE.Color(1.8, 0.32, 0.03).multiplyScalar(hot * hot) });
      this.box(x + 2.35 + (i % 3) * 0.62 + (Math.floor(i / 3) % 2) * 0.12, FLOOR + 0.2 + Math.floor(i / 3) * 0.32, z + 0.9, 0.52, 0.28, 1.5, m);
    }
  }

  /** A steam hammer that beats a glowing bar, with a flywheel behind it. */
  private forge(x: number) {
    const z = -5.2;
    for (const s of [-1, 1]) {
      const leg = this.box(x + s * 1.75, 2.9, z, 0.62, 7.4, 1.1);
      leg.rotation.z = s * 0.1;
      for (let y = 0; y < 6; y += 1.1) this.rivets.push(new THREE.Vector3(x + s * (1.98 - y * 0.1), y + 0.2, z + 0.58));
    }
    this.box(x, 6.4, z, 3.7, 1.1, 1.3);
    this.add(new THREE.CylinderGeometry(0.72, 0.72, 2.6, 26), this.girder, x, 8.1, z);
    for (const y of [7, 9.3]) this.add(new THREE.CylinderGeometry(0.88, 0.88, 0.22, 26), iron, x, y, z);
    this.add(new THREE.CylinderGeometry(0.16, 0.16, 9, 12), this.soot, x + 1.1, 12.6, z - 0.4);
    this.add(new THREE.TorusGeometry(0.55, 0.16, 10, 16, Math.PI / 2).rotateZ(Math.PI), this.soot, x + 1.1 + 0.02 - 0.0, 8.65, z - 0.4).visible = false;
    // What moves: rod and head
    this.add(new THREE.CylinderGeometry(0.2, 0.2, 4, 16), new THREE.MeshStandardMaterial({ color: '#b9bec4', roughness: 0.25, metalness: 0.95, envMapIntensity: 2.4 }), 0, 2.6, 0, this.ram);
    this.box(0, 0.35, 0, 1.5, 1.2, 1.1, this.soot, this.ram);
    this.box(0, -0.36, 0, 1.1, 0.26, 0.9, iron, this.ram);
    this.ram.position.set(x, 3, z);
    this.group.add(this.ram);
    // The anvil, and on it the bar
    this.box(x, FLOOR + 0.45, z, 2.2, 0.9, 1.5, this.soot);
    this.box(x, FLOOR + 1.15, z, 1.4, 0.55, 1.15, iron);
    this.bar = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.75, 0.12) });
    this.add(new THREE.CylinderGeometry(0.2, 0.2, 3, 14).rotateZ(Math.PI / 2), this.bar, x + 0.7, FLOOR + 1.62, z + 0.1).castShadow = false;
    this.strike = this.lamp(x + 0.3, FLOOR + 2, z + 1.6, 18, 9, '#ff7a26');
    const n = 46,
      at = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = noise(i * 3) * Math.PI,
        v = 1.8 + noise(i * 3 + 1) * 3.6;
      at.set([Math.cos(a) * v, Math.sin(a) * v * 0.8, noise(i * 3 + 2) * 1.4], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(at, 3));
    this.spray = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uS: { value: 9 }, uPx: { value: 1 } },
        vertexShader: `uniform float uS, uPx; varying float vA; void main() { vec3 p = position * uS; p.y -= 4.5 * uS * uS; vA = max(0.0, 1.0 - uS * 1.25);
          vec4 q = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * q; gl_PointSize = 0.13 * uPx / -q.z; }`,
        fragmentShader: 'varying float vA; void main() { float d = max(0.0, 1.0 - length(gl_PointCoord - 0.5) * 2.0); gl_FragColor = vec4(vec3(3.4, 1.4, 0.35) * d * vA, 1.0); }',
      }),
    );
    this.spray.position.set(x, FLOOR + 1.75, z + 0.6);
    this.spray.frustumCulled = false;
    this.group.add(this.spray);
    // Flywheel
    const wheel = new THREE.Group();
    this.add(new THREE.TorusGeometry(1.9, 0.2, 12, 48), this.soot, 0, 0, 0, wheel);
    for (let i = 0; i < 3; i++) this.box(0, 0, 0, 3.7, 0.2, 0.16, this.soot, wheel).rotation.z = (i / 3) * Math.PI;
    this.add(new THREE.CylinderGeometry(0.36, 0.36, 0.6, 20).rotateX(Math.PI / 2), iron, 0, 0, 0, wheel);
    wheel.position.set(x - 3.6, 2.6, z - 1.2);
    this.group.add(wheel);
    this.wheels.push({ o: wheel, speed: -0.9 });
    // Chains that hang from the roof
    const list: [number, number, number][] = [[x + 3.4, 9.4, 26], [x + 3.9, 11, 20], [x - 2.4, 11.6, 18]],
      links = new THREE.InstancedMesh(linkShape, iron, list.reduce((a, q) => a + q[2], 0)),
      o = new THREE.Object3D();
    let k = 0;
    for (const [cx, y, count] of list)
      for (let i = 0; i < count; i++) {
        o.position.set(cx, y + i * 0.42, z - 0.6);
        o.rotation.y = i % 2 ? 1.35 : 0.25;
        o.scale.setScalar(2);
        o.updateMatrix();
        links.setMatrixAt(k++, o.matrix);
      }
    this.group.add(links);
  }

  step(t: number, px: number, steady: boolean) {
    const u = (this.rising.material as THREE.ShaderMaterial).uniforms;
    u.uT.value = t;
    u.uPx.value = px;
    this.time.value = t;
    this.lights.forEach(({ l, base }, i) => (l.intensity = base * (1 + Math.sin(t * 6 + i * 2.1) * 0.07 + Math.sin(t * 15 + i) * 0.05)));
    // Up slowly, a short wait, and down in a blink
    const beat = 2.6,
      k = steady ? 0.5 : (t % beat) / beat,
      up = k < 0.62 ? (k / 0.62) ** 0.7 : k < 0.93 ? 1 : 1 - ((k - 0.93) / 0.07) ** 2,
      since = steady ? 9 : k * beat;
    this.ram.position.y = FLOOR + 2.34 + up * 1.9;
    const hit = Math.max(0, 1 - since * 1.6);
    this.strike.intensity = 5 + hit * hit * 26;
    this.bar.color.setRGB(1.5 + hit * 2, 0.32 + hit * 1.1, 0.04 + hit * 0.4);
    const s = (this.spray.material as THREE.ShaderMaterial).uniforms;
    s.uS.value = since;
    s.uPx.value = px;
    if (!steady) for (const { o, speed } of this.wheels) o.rotation.z = t * speed;
  }
}
