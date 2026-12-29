// The Ice Cavern: light from inside the ice, northern lights outside, and a small camp. Dark in the middle, so the pale blocks stand out.
import * as THREE from 'three';
import { drift, FLAT, motes } from './air';
import { HALF } from './fall';
import { TOP } from './game';
import { iron, noise, tex } from './pieces';

const FLOOR = -0.7;

/** Smooth noise, for lumps in the ice. */
function lumps(x: number, y: number) {
  const i = Math.floor(x),
    j = Math.floor(y),
    u = (x - i) ** 2 * (3 - 2 * (x - i)),
    v = (y - j) ** 2 * (3 - 2 * (y - j)),
    at = (a: number, b: number) => noise(a * 17.3 + b * 91.7);
  return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
}

/** Ice that is lit from inside: brighter along its cracks, and wherever `aGlow` says so. */
export function glowing(map: THREE.Texture, normalMap: THREE.Texture, color: string, light: string, shine = 1, hole = false) {
  const m = new THREE.MeshStandardMaterial({ map, normalMap, color, roughness: 0.62 - shine * 0.32, envMapIntensity: shine, normalScale: new THREE.Vector2(1.4, 1.4) });
  m.onBeforeCompile = (s) => {
    s.uniforms.uLight = { value: new THREE.Color(light) };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aGlow;\nvarying float vGlow;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvGlow = aGlow;' + (hole ? '\nvAt = position.xy;' : ''));
    if (hole) s.vertexShader = s.vertexShader.replace('varying float vGlow;', 'varying float vGlow;\nvarying vec2 vAt;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uLight;\nvarying float vGlow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nfloat vein = texture2D(map, vMapUv).r;\ntotalEmissiveRadiance += uLight * vGlow * (0.25 + vein * vein * 1.7);');
    // Cut the opening pixel by pixel, so that its edge is smooth
    if (hole)
      s.fragmentShader = s.fragmentShader
        .replace('varying float vGlow;', 'varying float vGlow;\nvarying vec2 vAt;')
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          vec2 q = vec2(vAt.x, vAt.y - 8.6);
          float turn = atan(q.y, q.x);
          if (length(q / vec2(6.3, 5.4)) / (0.93 + sin(turn * 3.0 + 1.0) * 0.07 + sin(turn * 7.0) * 0.05 + sin(turn * 13.0 + 2.0) * 0.025) < 0.98) discard;`,
        );
  };
  m.customProgramCacheKey = () => (hole ? 'glowing hole' : 'glowing');
  return m;
}
export const withGlow = (g: THREE.BufferGeometry, f: (x: number, y: number, z: number) => number) => {
  const p = g.attributes.position,
    a = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) a[i] = f(p.getX(i), p.getY(i), p.getZ(i));
  g.setAttribute('aGlow', new THREE.BufferAttribute(a, 1));
  return g;
};

/** Where the cavern is open to the night: 0 at the middle, 1 at the edge. */
const mouth = (x: number, y: number) => {
  const a = Math.atan2(y - 8.6, x);
  return Math.hypot(x / 6.3, (y - 8.6) / 5.4) / (0.93 + Math.sin(a * 3 + 1) * 0.07 + Math.sin(a * 7) * 0.05 + Math.sin(a * 13 + 2) * 0.025);
};

export class Cave {
  group = new THREE.Group();
  private snow: THREE.Points;
  private time = { value: 0 };
  private fires: THREE.PointLight[] = [];
  private lamp = new THREE.Group();
  private blue = glowing(tex.ice, tex.iceN, '#6f9cc0', '#1c78c4', 0.45);

  constructor(few: boolean) {
    this.night();
    this.walls();
    this.columns();
    this.icicles();
    this.ground();
    this.camp();
    this.mammoth();
    this.crystals();
    this.mist();
    this.snow = motes(few ? 90 : 190, 'vec3(0.62, 0.8, 1.0)');
    this.group.add(this.snow);
  }

  private add(g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, to: THREE.Object3D = this.group) {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    o.castShadow = o.receiveShadow = true;
    to.add(o);
    return o;
  }

  /** Stars, mountains, and slow curtains of green light. */
  private night() {
    const m = new THREE.ShaderMaterial({
      uniforms: { uT: this.time }, vertexShader: FLAT,
      fragmentShader: `varying vec2 vU; uniform float uT;
        float h(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }
        float curtain(vec2 p, float at, float k) {
          float y = at + 0.07 * sin(p.x * 5.0 + uT * 0.11 * k) + 0.04 * sin(p.x * 11.0 - uT * 0.17 + k);
          float up = p.y - y;
          float rays = 0.65 + 0.35 * sin(p.x * 60.0 + 5.0 * sin(p.x * 9.0 + uT * 0.2 * k));
          return smoothstep(-0.015, 0.02, up) * exp(-max(up, 0.0) * 6.5) * rays;
        }
        void main() {
          vec3 c = mix(vec3(0.012, 0.03, 0.06), vec3(0.004, 0.007, 0.022), vU.y);
          vec2 g = floor(vU * vec2(150.0, 130.0));
          float s = step(0.994, h(g)) * h(g + 3.0);
          c += vec3(0.4, 0.5, 0.65) * s * (0.6 + 0.4 * sin(uT * 1.5 + h(g) * 900.0));
          c += vec3(0.03, 0.34, 0.2) * curtain(vU, 0.36, 1.0) * 0.8;
          c += vec3(0.16, 0.08, 0.36) * curtain(vU + vec2(0.3, 0.0), 0.5, -1.4) * 0.7;
          float hill = 0.2 + 0.06 * abs(sin(vU.x * 8.0 + 1.0)) + 0.035 * abs(sin(vU.x * 21.0)) + 0.01 * sin(vU.x * 60.0);
          float land = 1.0 - smoothstep(hill - 0.004, hill + 0.004, vU.y);
          c = mix(c, vec3(0.018, 0.034, 0.062) + vec3(0.02, 0.05, 0.06) * smoothstep(hill - 0.09, hill, vU.y), land);
          gl_FragColor = vec4(c, 1.0); }`,
    });
    const o = this.add(new THREE.PlaneGeometry(18, 15), m, 0, 9, -13);
    o.castShadow = o.receiveShadow = false;
  }

  /** The back wall, with a hole to the night and a thick, bright edge around it. */
  private walls() {
    const g = new THREE.PlaneGeometry(56, 34, 112, 68),
      p = g.attributes.position,
      uv = g.attributes.uv,
      keep: number[] = [],
      from = [...(g.index!.array as Uint16Array)];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i) + 9,
        m = mouth(x, y),
        // Around the hole the wall curls back
        z = lumps(x * 0.35, y * 0.3) * 3.4 + lumps(x * 0.9, y * 0.8 + 40) * 1.1 - Math.max(0, 1.35 - m) * 7;
      p.setXYZ(i, x, y, z - 10.4);
      uv.setXY(i, x / 6.5, y / 6.5);
    }
    for (let i = 0; i < from.length; i += 3) if ([0, 1, 2].some((k) => mouth(p.getX(from[i + k]), p.getY(from[i + k])) > 0.9)) keep.push(from[i], from[i + 1], from[i + 2]);
    g.setIndex(keep);
    g.computeVertexNormals();
    withGlow(g, (x, y) => {
      const m = mouth(x, y),
        side = Math.min(1, Math.max(0, (Math.abs(x) - 6) / 4));
      return 0.025 + Math.max(0, 1 - Math.abs(m - 1.04) * 6) * 0.22 + side * lumps(x * 0.22 + 7, y * 0.2 + 3) ** 2 * 0.75;
    });
    const o = this.add(g, glowing(tex.cave, tex.caveN, '#33506a', '#1668b4', 0.12, true));
    o.castShadow = false;
  }

  /** A pillar of ice at each side of the field, straight where the ball bounces, and thicker ones further out. */
  private columns() {
    for (const [x, z, wide, deep] of [[HALF + 0.85, -0.5, 1.7, 2.6], [-HALF - 0.85, -0.5, 1.7, 2.6], [16.2, -4.8, 2.6, 2.4], [-16.4, -4.8, 2.6, 2.4]]) {
      const g = new THREE.BoxGeometry(wide, 34, deep, 6, 64, 6),
        p = g.attributes.position,
        uv = g.attributes.uv,
        s = Math.sign(x);
      for (let i = 0; i < p.count; i++) {
        const a = p.getX(i),
          y = p.getY(i),
          b = p.getZ(i),
          inner = a * s < -wide / 2 + 0.01,
          k = lumps(a * 2 + x * 3, y * 0.55 + b) - 0.5,
          round = 1 - 0.3 * (a / (wide / 2)) ** 2;
        uv.setXY(i, (a + b * 0.8) / 3.2 + x * 0.13, y / 3.2);
        p.setXYZ(i, inner ? a + s * Math.max(0, k) * 0.22 : a + k * 0.7, y, b * round + k * 0.55 + (b > 0 ? (lumps(a * 3 + 9, y * 1.4) - 0.5) * 0.35 : 0));
      }
      g.computeVertexNormals();
      withGlow(g, (a, y, b) => 0.12 + lumps(y * 0.3 + x, a + b * 0.4) ** 2 * 0.75);
      this.add(g, this.blue, x, 8, z);
    }
    // The ledge the chains hang from, with snow on it
    const top = new THREE.BoxGeometry(HALF * 2 + 0.6, 0.55, 1.1, 40, 2, 3),
      p = top.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) p.setY(i, p.getY(i) - 0 + lumps(p.getX(i) * 1.7, p.getZ(i)) * 0.06);
    top.computeVertexNormals();
    this.add(withGlow(top, () => 0.25), this.blue, 0, TOP + 0.29, 0);
  }

  private icicles() {
    const spots: [number, number, number, number][] = [];
    // From the roof at the sides, from the edge of the hole, and small ones along the ledge
    for (let i = 0; i < 34; i++) {
      const s = i % 2 ? 1 : -1,
        x = s * (8.6 + noise(i) * 9);
      spots.push([x, 18.6, -3.4 - noise(i + 40) * 4, 1.4 + noise(i + 80) ** 2 * 5.4]);
    }
    for (let i = 0; i < 17; i++) {
      const x = -5.4 + i * 0.67 + noise(i + 7) * 0.3;
      spots.push([x, 8.6 + 5.5 * Math.sqrt(Math.max(0, 1 - (x / 6.4) ** 2)), -8.6, 0.6 + noise(i + 21) ** 2 * 2.6]);
    }
    const g = new THREE.ConeGeometry(1, 1, 7, 6).translate(0, -0.5, 0).rotateX(0),
      p = g.attributes.position;
    // Points down, with rings around it
    for (let i = 0; i < p.count; i++) {
      const down = p.getY(i) + 1; // 1 at the point of the cone
      p.setXYZ(i, p.getX(i) * (1 + Math.sin(down * 26) * 0.09), -down, p.getZ(i) * (1 + Math.sin(down * 26) * 0.09));
    }
    g.index!.array.reverse();
    g.computeVertexNormals();
    withGlow(g, (_, y) => 0.18 - y * 0.35);
    const m = new THREE.InstancedMesh(g, this.blue, spots.length),
      o = new THREE.Object3D();
    spots.forEach(([x, y, z, long], i) => {
      o.position.set(x, y, z);
      o.scale.set(0.12 + long * 0.075, long, 0.12 + long * 0.075);
      o.rotation.y = i;
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.castShadow = true;
    this.group.add(m);
  }

  private white = new THREE.MeshStandardMaterial({ color: '#5f7da0', roughness: 0.95, normalMap: tex.stoneN, normalScale: new THREE.Vector2(0.35, 0.35), envMapIntensity: 0.6 });
  private height = (x: number, z: number) => (lumps(x * 0.35 + 3, z * 0.5) - 0.4) * 0.5 + (lumps(x * 1.2, z * 1.1 + 9) - 0.5) * 0.12 + Math.max(0, -z - 5.5) * 0.28;
  private ground() {
    const g = new THREE.PlaneGeometry(56, 8, 110, 18).rotateX(-Math.PI / 2),
      p = g.attributes.position,
      uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        z = p.getZ(i) - 6.2;
      p.setXYZ(i, x, FLOOR + this.height(x, z) * Math.min(1, (-2.2 - z) / 0.8), z);
      uv.setXY(i, x / 3, z / 3);
    }
    g.computeVertexNormals();
    this.add(g, this.white).castShadow = false;
    // The cut front, blue ice under the snow
    const f = new THREE.PlaneGeometry(56, 9, 40, 4),
      u = f.attributes.uv;
    for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 14, u.getY(i) * 2.2);
    withGlow(f, (x, y) => (y > 3 ? 0.5 : 0.1) * (0.3 + lumps(x * 0.4, 2)));
    this.add(f, glowing(tex.cave, tex.caveN, '#33506a', '#1668b4', 0.1), 0, FLOOR - 4.5, -2.2).castShadow = false;
  }

  /** A tent with a light inside, a sled with boxes, and a lantern on a pole. */
  private camp() {
    const x = -12.2,
      z = -5,
      y = FLOOR + 0.1,
      cloth = new THREE.MeshStandardMaterial({ color: '#c8642e', roughness: 0.9, side: THREE.DoubleSide, emissive: '#ff6a1c', emissiveIntensity: 0.16 }),
      wood = new THREE.MeshStandardMaterial({ map: tex.wood, normalMap: tex.woodN, color: '#a87850', roughness: 0.8 }),
      tent = new THREE.Group();
    // Two sloping sides that sag a little
    for (const s of [-1, 1]) {
      const g = new THREE.PlaneGeometry(1, 1, 12, 10),
        p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const k = p.getX(i) + 0.5, // from front to back
          up = p.getY(i) + 0.5,
          sag = Math.sin(up * Math.PI) * (0.16 + 0.07 * Math.sin(k * Math.PI * 4) ** 2);
        p.setXYZ(i, s * ((1 - up) * 1.75 - sag), up * 2.5 - Math.sin(k * Math.PI) * 0.12 * up, 1.1 - k * 2.6);
      }
      if (s < 0) g.index!.array.reverse();
      g.computeVertexNormals();
      this.add(g, cloth, 0, 0, 0, tent);
      // The front flap, folded aside
      const flap = new THREE.Shape();
      flap.moveTo(0, 2.42);
      flap.lineTo(s * 1.7, 0);
      flap.lineTo(s * 0.75, 0);
      flap.quadraticCurveTo(s * 0.42, 1.1, 0, 2.42);
      this.add(new THREE.ShapeGeometry(flap, 8), cloth, 0, 0, 1.08, tent);
      const pole = this.add(new THREE.CylinderGeometry(0.045, 0.045, 3.4, 8), wood, s * 0.72, 1.38, 1.14, tent);
      pole.rotation.z = s * 0.61;
    }
    // Only the opening shows it
    const hole = new THREE.Shape();
    hole.moveTo(0, 2.3);
    hole.quadraticCurveTo(0.42, 1.1, 0.78, 0);
    hole.lineTo(-0.78, 0);
    hole.quadraticCurveTo(-0.42, 1.1, 0, 2.3);
    const inside = new THREE.Mesh(
      new THREE.ShapeGeometry(hole, 10),
      new THREE.ShaderMaterial({ vertexShader: FLAT, fragmentShader: 'varying vec2 vU; void main() { float d = length((vU - vec2(0.5, 0.25)) * vec2(1.0, 0.8)); gl_FragColor = vec4(mix(vec3(2.6, 1.25, 0.36), vec3(0.42, 0.1, 0.02), smoothstep(0.0, 0.55, d)), 1.0); }' }),
    );
    const iu = inside.geometry.attributes.uv,
      ip = inside.geometry.attributes.position;
    for (let i = 0; i < iu.count; i++) iu.setXY(i, ip.getX(i) / 1.7 + 0.5, ip.getY(i) / 2.3);
    inside.position.z = 1;
    tent.add(inside);
    tent.position.set(x - 0.9, y, z);
    tent.rotation.y = 0.28;
    this.group.add(tent);
    const warm = new THREE.PointLight('#ff8f3c', 15, 10, 1.6);
    warm.position.set(x - 0.2, y + 1.5, z + 2.1);
    this.group.add(warm);
    this.fires.push(warm);

    // The sled
    const sled = new THREE.Group();
    for (const s of [-1, 1]) {
      const run = new THREE.CatmullRomCurve3([[-1.15, 0.06], [0.7, 0.06], [1.1, 0.2], [1.28, 0.5], [1.12, 0.66]].map(([a, b]) => new THREE.Vector3(a, b, s * 0.36)));
      this.add(new THREE.TubeGeometry(run, 24, 0.04, 6), wood, 0, 0, 0, sled);
      for (const a of [-0.9, 0, 0.75]) this.add(new THREE.BoxGeometry(0.07, 0.3, 0.07), wood, a, 0.2, s * 0.36, sled);
    }
    for (let i = 0; i < 4; i++) this.add(new THREE.BoxGeometry(2.05, 0.05, 0.19), wood, -0.08, 0.37, -0.33 + i * 0.22, sled);
    const box = (bx: number, by: number, w: number, h: number, color: string) => {
      this.add(new THREE.BoxGeometry(w, h, 0.6), new THREE.MeshStandardMaterial({ map: tex.wood, normalMap: tex.woodN, color, roughness: 0.85 }), bx, by + h / 2, 0, sled);
      for (const k of [-0.3, 0.3]) this.add(new THREE.BoxGeometry(0.05, h + 0.02, 0.63), iron, bx + k * w, by + h / 2, 0, sled);
    };
    box(-0.62, 0.4, 0.78, 0.6, '#b98a5c');
    box(0.24, 0.4, 0.8, 0.46, '#8d5f3c');
    const roll = this.add(new THREE.CylinderGeometry(0.17, 0.17, 0.75, 14).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#8b2f2a', roughness: 0.95 }), 0.24, 1.03, 0, sled);
    roll.receiveShadow = true;
    sled.position.set(x + 2.2, FLOOR + 0.02, -3.5);
    sled.rotation.y = 0.2;
    sled.scale.setScalar(0.92);
    this.group.add(sled);

    // The lantern
    const px = x + 1.75;
    this.add(new THREE.CylinderGeometry(0.05, 0.06, 3.7, 8), wood, px, FLOOR + 1.8, z);
    this.add(new THREE.CylinderGeometry(0.035, 0.035, 0.8, 8).rotateZ(Math.PI / 2), wood, px + 0.32, FLOOR + 3.5, z);
    const L = this.lamp;
    L.position.set(px + 0.66, FLOOR + 3.48, z);
    this.add(new THREE.CylinderGeometry(0.012, 0.012, 0.25, 5), iron, 0, -0.13, 0, L);
    this.add(new THREE.ConeGeometry(0.2, 0.17, 16), iron, 0, -0.3, 0, L);
    this.add(new THREE.CylinderGeometry(0.12, 0.14, 0.3, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.5, 0.45) }), 0, -0.53, 0, L).castShadow = false;
    this.add(new THREE.CylinderGeometry(0.17, 0.18, 0.07, 14), iron, 0, -0.71, 0, L);
    const l = new THREE.PointLight('#ffa04c', 16, 9, 1.7);
    l.position.set(0, -0.5, 0.5);
    L.add(l);
    this.fires.push(l);
    this.group.add(L);
  }

  /** Something has been in the wall for a very long time. */
  private mammoth() {
    const c = document.createElement('canvas');
    c.width = 768;
    c.height = 640;
    const g = c.getContext('2d')!;
    const light = g.createRadialGradient(400, 330, 60, 400, 330, 390);
    light.addColorStop(0, '#79c8f5');
    light.addColorStop(0.55, '#2f80bd');
    light.addColorStop(1, '#0a2438');
    g.fillStyle = light;
    g.fillRect(0, 0, 768, 640);
    const path = (pts: number[][], close = true) => {
      g.beginPath();
      const n = pts.length;
      g.moveTo((pts[0][0] + pts[n - 1][0]) / 2, (pts[0][1] + pts[n - 1][1]) / 2);
      for (let i = 0; i < n; i++) g.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[(i + 1) % n][0]) / 2, (pts[i][1] + pts[(i + 1) % n][1]) / 2);
      if (close) g.closePath();
    };
    const body = [[238, 176], [292, 132], [346, 178], [420, 168], [520, 196], [600, 250], [628, 340], [622, 440], [560, 452], [470, 440], [400, 452], [330, 420], [270, 372], [214, 340], [196, 260]];
    const trunk = [[214, 262], [176, 330], [160, 420], [172, 500], [208, 530], [232, 512], [212, 486], [206, 430], [224, 360], [262, 320]];
    g.fillStyle = '#1a3346';
    // Far legs, a little lost in the ice
    g.globalAlpha = 0.6;
    for (const [a, b] of [[372, 62], [528, 58]]) g.fillRect(a, 400, b, 170);
    g.globalAlpha = 1;
    path(trunk);
    g.fill();
    for (const [a, b] of [[302, 74], [556, 68]]) {
      path([[a, 390], [a + b, 390], [a + b - 4, 500], [a + b + 4, 580], [a - 4, 582], [a + 4, 500]]);
      g.fill();
    }
    path(body);
    g.fill();
    // Long hair along the belly, the legs and the head
    g.lineCap = 'round';
    for (let i = 0; i < 620; i++) {
      const k = noise(i),
        x = 205 + k * 420,
        y = 190 + noise(i + 900) * 235 + (k > 0.7 ? 30 : 0);
      g.strokeStyle = i % 3 ? 'rgba(14,30,43,0.7)' : 'rgba(98,136,162,0.5)';
      g.lineWidth = 2 + noise(i + 50) * 3;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x - 4, y + 26, x + (noise(i + 70) - 0.5) * 16, y + 34 + noise(i + 30) * 34);
      g.stroke();
    }
    // Ear, eye and tusks
    g.fillStyle = '#1d3445';
    path([[312, 232], [356, 240], [366, 300], [334, 346], [306, 300]]);
    g.fill();
    g.fillStyle = '#9fd4f2';
    g.beginPath();
    g.arc(247, 262, 6, 0, 7);
    g.fill();
    for (const [dx, dy, tone] of [[34, -8, '#7fa9c2'], [0, 0, '#dcecf2']] as const) {
      g.strokeStyle = tone;
      for (let i = 0; i < 40; i++) {
        const q = i / 40,
          a = 0.55 + q * 3.35;
        g.lineWidth = 25 * (1 - q * 0.78);
        g.beginPath();
        const at = (e: number) => [196 + dx - Math.sin(e) * (86 - q * 12) + 62, 402 + dy - Math.cos(e) * 92 - 10];
        const [ax, ay] = at(a),
          [bx, by] = at(a + 0.1);
        g.moveTo(ax, ay);
        g.lineTo(bx, by);
        g.stroke();
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.ShaderMaterial({
      transparent: true, uniforms: { uMap: { value: t }, uIce: { value: tex.ice }, uT: this.time }, vertexShader: FLAT,
      fragmentShader: `varying vec2 vU; uniform sampler2D uMap, uIce; uniform float uT;
        void main() {
          vec3 ice = texture2D(uIce, vU * vec2(1.5, 1.25)).rgb;
          // Seen through uneven ice
          vec3 c = texture2D(uMap, vU + (ice.rg - 0.5) * 0.022, 1.2).rgb;
          c = c * (0.62 + 0.05 * sin(uT * 0.6)) + vec3(0.3, 0.62, 0.9) * pow(ice.r, 3.0) * 0.3;
          vec2 e = abs(vU - 0.5) * 2.0;
          float a = 1.0 - smoothstep(0.72, 1.0, length(e * vec2(0.93, 0.95)) + (ice.r - 0.5) * 0.24);
          gl_FragColor = vec4(c * 0.8, a); }`,
    });
    const o = this.add(new THREE.PlaneGeometry(7.4, 6.1), m, 12.3, 4.1, -5.9);
    o.castShadow = o.receiveShadow = false;
  }

  /** Clusters of clear crystals that light the snow around them. */
  private crystals() {
    const g = new THREE.CylinderGeometry(0.5, 0.62, 1, 6, 1).toNonIndexed(),
      tip = new THREE.ConeGeometry(0.5, 0.55, 6).translate(0, 0.775, 0).toNonIndexed(),
      both = new THREE.BufferGeometry(),
      join = (k: string, n: number) => both.setAttribute(k, new THREE.Float32BufferAttribute([...g.attributes[k].array, ...tip.attributes[k].array], n));
    join('position', 3);
    join('uv', 2);
    both.translate(0, 0.5, 0);
    both.computeVertexNormals();
    withGlow(both, (_, y) => 0.95 - y * 0.55);
    const spots: [number, number, number, number, number][] = [];
    for (const [x, z, n, size] of [[8.9, -4.2, 6, 1], [15.4, -3.7, 6, 1.1], [-15.6, -3.6, 5, 0.9], [-9, -6.6, 4, 0.7]])
      for (let i = 0; i < n; i++) {
        const k = noise(i * 7 + x),
          lean = (i - (n - 1) / 2) * 0.26;
        spots.push([x + (i - (n - 1) / 2) * 0.3 * size, z + (k - 0.5) * 0.7, (1.7 - Math.abs(lean) * 1.5 + k * 0.7) * size, -lean, 0.42 * size * (0.75 + noise(i + x) * 0.5)]);
      }
    const m = new THREE.InstancedMesh(both, glowing(tex.ice, tex.iceN, '#a8e0ff', '#2aa0e8'), spots.length),
      o = new THREE.Object3D();
    spots.forEach(([x, z, long, lean, wide], i) => {
      o.position.set(x, FLOOR - 0.15, z);
      o.rotation.set(noise(i) * 0.25, i, 0);
      o.rotation.z = lean;
      o.rotation.order = 'ZXY';
      o.scale.set(wide, long, wide);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.castShadow = true;
    this.group.add(m);
    const l = new THREE.PointLight('#4fb8ff', 13, 10, 1.6);
    l.position.set(12.2, FLOOR + 2.4, -3.4);
    this.group.add(l);
  }

  /** Cold air that creeps over the ground. */
  private mist() {
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: this.time }, vertexShader: FLAT,
      fragmentShader: `varying vec2 vU; uniform float uT;
        float h(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }
        float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        void main() {
          vec2 p = vec2(vU.x * 14.0 - uT * 0.12, vU.y * 2.4);
          float a = n(p + n(p * 1.7 + uT * 0.05) * 1.4) * 0.65 + n(p * 2.6 + uT * 0.07) * 0.35;
          a = smoothstep(0.35, 0.85, a) * (1.0 - vU.y) * smoothstep(0.0, 0.2, vU.y);
          gl_FragColor = vec4(vec3(0.1, 0.2, 0.32) * a * 0.6, 1.0); }`,
    });
    for (const [z, h] of [[-6.4, 4.4], [-2.6, 2.6]]) {
      const o = this.add(new THREE.PlaneGeometry(52, h), m, 0, FLOOR - 0.3 + h / 2, z);
      o.castShadow = o.receiveShadow = false;
    }
  }

  step(t: number, px: number, steady: boolean) {
    drift(this.snow, t, px);
    this.fires.forEach((l, i) => (l.intensity = (i ? 11 : 15) + Math.sin(t * 6 + i * 2) * 1.4 + Math.sin(t * 15 + i) * 1));
    if (steady) return;
    this.time.value = t;
    this.lamp.rotation.z = Math.sin(t * 0.9) * 0.06;
  }
}
