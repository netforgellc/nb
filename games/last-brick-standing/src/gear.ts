// What the ball, the bat and the trail can look like. Looks only: the rules never read this.
import * as THREE from 'three';
import { BALL, BAT } from './game';
import { noise, tex } from './pieces';

const T = BAT.thick,
  L = BAT.half;
type Make = (rings: THREE.Material) => THREE.Group;
const mat = (color: string, roughness = 0.6, more: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...more });
/** A shape turned on a lathe, lying along the bat. */
const turned = (pts: [x: number, r: number][], n = 28) => new THREE.LatheGeometry(pts.map(([x, r]) => new THREE.Vector2(r, x)), n).rotateZ(-Math.PI / 2);
function group(...parts: [g: THREE.BufferGeometry, m: THREE.Material, x?: number, y?: number, z?: number][]) {
  const o = new THREE.Group();
  for (const [g, m, x = 0, y = 0, z = 0] of parts) {
    const q = new THREE.Mesh(g, m);
    q.position.set(x, y, z);
    q.castShadow = true;
    o.add(q);
  }
  return o;
}
/** Every bat has two glowing bands. They tell the player about the magnet and about being stunned. */
function bands(o: THREE.Group, rings: THREE.Material, x = L - 0.62, r = T * 0.9) {
  for (const s of [-1, 1]) {
    const q = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.08, 28).rotateZ(Math.PI / 2), rings);
    q.position.x = s * x;
    o.add(q);
  }
  return o;
}
const canvas = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
};
const ball = (r: number) => new THREE.SphereGeometry(r, 20, 14);

export const BATS: Record<string, { name: string; make: Make }> = {
  steel: {
    name: 'Steel bar',
    make: (rings) => {
      const m = mat('#8d949c', 0.38, { metalness: 0.9, envMapIntensity: 2.4 }),
        cap = new THREE.CapsuleGeometry(T, 0.2, 10, 28).rotateZ(Math.PI / 2);
      return bands(group([new THREE.CylinderGeometry(T * 0.82, T * 0.82, L * 2 - 0.4, 28).rotateZ(Math.PI / 2), m], [cap, m, L - 0.3], [cap, m, 0.3 - L]), rings);
    },
  },
  pin: {
    name: 'Rolling pin',
    make: (rings) => {
      const wood = mat('#ffd2a0', 0.55, { map: tex.wood }),
        dark = mat('#a5522f', 0.45);
      const grip = turned([[1.02, 0], [1.02, 0.07], [1.1, 0.1], [1.26, 0.115], [1.4, 0.09], [1.46, 0]]);
      return bands(group([turned([[-1.02, 0], [-1.02, T - 0.03], [-0.98, T], [0.98, T], [1.02, T - 0.03], [1.02, 0]]), wood], [grip, dark], [grip.clone().rotateY(Math.PI), dark]), rings, 0.84, T * 1.03);
    },
  },
  bread: {
    name: 'Baguette',
    make: (rings) => {
      const crust = mat('#c9812f', 0.8, { bumpMap: tex.stone, bumpScale: 1.5 }),
        crumb = mat('#f6d9a0', 0.95),
        pts: [number, number][] = Array.from({ length: 25 }, (_, i) => [((i / 24) * 2 - 1) * 1.46, T * 1.06 * (1 - Math.abs((i / 24) * 2 - 1) ** 5) ** 0.6]);
      const o = group([turned(pts), crust]);
      for (let i = -2; i <= 2; i++) {
        const cut = new THREE.Mesh(ball(1), crumb);
        cut.scale.set(0.2, 0.055, 0.05);
        cut.position.set(i * 0.5, 0.06, T * 0.98);
        cut.rotation.z = 0.5;
        o.add(cut);
      }
      return bands(o, rings, 1.22, T * 0.93);
    },
  },
  pencil: {
    name: 'Pencil',
    make: (rings) => {
      const six = (r0: number, r1: number, len: number) => new THREE.CylinderGeometry(r1, r0, len, 6).rotateZ(-Math.PI / 2);
      return bands(
        group(
          [six(T, T, 2), mat('#ffb81c', 0.35, { flatShading: true }), -0.02],
          [six(T, 0.07, 0.36), mat('#f0c795', 0.8, { flatShading: true }), 1.16],
          [six(0.07, 0.008, 0.14), mat('#2b2b30', 0.5), 1.41],
          [new THREE.CylinderGeometry(T * 0.98, T * 0.98, 0.2, 24).rotateZ(Math.PI / 2), mat('#b9c0c6', 0.3, { metalness: 0.9, envMapIntensity: 2.4 }), -1.12],
          [turned([[-0.24, 0], [-0.23, 0.15], [-0.16, T * 0.92], [0.05, T * 0.92]]), mat('#f0828c', 0.85), -1.22],
        ),
        rings, 0.8, T * 1.02,
      );
    },
  },
  neon: {
    name: 'Neon tube',
    make: (rings) => {
      const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.06, 1.1) }),
        glass = mat('#ffd9f2', 0.05, { transparent: true, opacity: 0.25, envMapIntensity: 5 }),
        cap = turned([[0.86, 0], [0.86, T], [1.34, T], [1.42, 0.14], [1.46, 0.05], [1.46, 0]]),
        black = mat('#23262c', 0.45, { metalness: 0.4, envMapIntensity: 2 });
      return bands(group([new THREE.CylinderGeometry(0.1, 0.1, 1.8, 16).rotateZ(Math.PI / 2), glow], [new THREE.CylinderGeometry(T * 0.9, T * 0.9, 1.8, 24, 1, true).rotateZ(Math.PI / 2), glass], [cap, black], [cap.clone().rotateY(Math.PI), black]), rings, 1.06, T * 1.04);
    },
  },
  dog: {
    name: 'Sausage dog',
    make: (rings) => {
      const fur = mat('#a8562a', 0.75),
        dark = mat('#5d2b17', 0.8),
        black = mat('#141010', 0.25),
        o = group([new THREE.CapsuleGeometry(T * 0.98, 1.95, 10, 24).rotateZ(Math.PI / 2), fur, -0.14]);
      const put = (m: THREE.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number, turn = 0) => {
        const q = new THREE.Mesh(ball(1), m);
        q.position.set(x, y, z);
        q.scale.set(sx, sy, sz);
        q.rotation.z = turn;
        q.castShadow = true;
        o.add(q);
      };
      put(fur, 1.06, 0.1, 0.04, 0.23, 0.22, 0.23);
      put(fur, 1.29, 0.03, 0.06, 0.2, 0.11, 0.13, -0.1);
      put(black, 1.47, 0.06, 0.07, 0.055, 0.05, 0.055);
      put(dark, 0.95, 0.02, 0.24, 0.1, 0.2, 0.05, 0.15);
      put(black, 1.15, 0.16, 0.22, 0.038, 0.045, 0.03);
      put(mat('#ffffff', 0.2, { emissive: '#ffffff' }), 1.165, 0.175, 0.248, 0.012, 0.012, 0.01);
      for (const x of [0.66, 0.44, -0.8, -1.02]) put(dark, x, -0.27, 0.13, 0.085, 0.11, 0.09);
      put(fur, -1.36, 0.1, 0, 0.17, 0.035, 0.035, -0.7);
      return bands(o, rings, 0.76, T * 1.03);
    },
  },
  hotdog: {
    name: 'Hot dog',
    make: (rings) => {
      const bun = mat('#e0a04e', 0.6),
        meat = mat('#b5391f', 0.3, { envMapIntensity: 2 }),
        roll = new THREE.CapsuleGeometry(0.17, 2.08, 8, 20).rotateZ(Math.PI / 2),
        line = new THREE.CatmullRomCurve3(Array.from({ length: 23 }, (_, i) => new THREE.Vector3((i / 11 - 1) * 1.16, i % 2 ? 0.07 : -0.05, 0.255)));
      return bands(group([roll, bun, 0, 0.09, -0.05], [roll, bun, 0, -0.11, -0.02], [new THREE.CapsuleGeometry(0.125, 2.66, 8, 20).rotateZ(Math.PI / 2), meat, 0, 0, 0.1], [new THREE.TubeGeometry(line, 120, 0.026, 7), mat('#ffd01f', 0.3, { emissive: '#5a3c00' })]), rings, 1.28, 0.135);
    },
  },
  board: {
    name: 'Skateboard',
    make: (rings) => {
      const s = new THREE.Shape();
      s.moveTo(-1.46, 0.24);
      s.lineTo(-1.08, 0.13);
      s.lineTo(1.08, 0.13);
      s.lineTo(1.46, 0.24);
      s.lineTo(1.44, 0.16);
      s.lineTo(1.08, 0.04);
      s.lineTo(-1.08, 0.04);
      s.lineTo(-1.44, 0.16);
      const deck = new THREE.ExtrudeGeometry(s, { depth: 0.56, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 2 }).translate(0, 0, -0.28),
        metal = mat('#aeb4ba', 0.3, { metalness: 0.9, envMapIntensity: 2.4 }),
        wheel = new THREE.CylinderGeometry(0.135, 0.135, 0.14, 20).rotateX(Math.PI / 2),
        white = mat('#f3efe2', 0.5),
        o = group([deck, mat('#19a7a0', 0.4)]);
      for (const x of [-0.8, 0.8]) {
        o.add(group([new THREE.BoxGeometry(0.24, 0.1, 0.4), metal, x, -0.02], [wheel, white, x, -0.12, 0.26], [wheel, white, x, -0.12, -0.26]));
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.03, 16).rotateX(Math.PI / 2), rings);
        hub.position.set(x, -0.12, 0.34);
        o.add(hub);
      }
      return o;
    },
  },
};

/** The pictures the balls are wrapped in. The first one has none: it is the glowing ball itself. */
export const BALLS: Record<string, { name: string; make?: () => THREE.MeshStandardMaterial }> = {
  ember: { name: 'Ember' },
  marble: {
    name: 'Glass marble',
    make: () =>
      wrap((g) => {
        g.fillStyle = '#d6fbff';
        g.fillRect(0, 0, 256, 128);
        for (const [c, x] of [['#1277ff', 0], ['#ff8a1c', 90], ['#19c26b', 170]] as const) {
          g.strokeStyle = c;
          g.lineWidth = 26;
          for (const o of [-256, 0, 256]) {
            g.beginPath();
            g.moveTo(x + o, -10);
            g.bezierCurveTo(x + o + 90, 40, x + o - 40, 90, x + o + 60, 140);
            g.stroke();
          }
        }
      }, 0.75, 0.05, 3),
  },
  tennis: {
    name: 'Tennis ball',
    make: () =>
      wrap((g) => {
        g.fillStyle = '#d8f02c';
        g.fillRect(0, 0, 256, 128);
        g.strokeStyle = '#ffffff';
        g.lineWidth = 11;
        g.beginPath();
        for (let x = 0; x <= 256; x += 4) g.lineTo(x, 64 + Math.sin((x / 256) * Math.PI * 4) * 38);
        g.stroke();
      }, 0.8, 0.95),
  },
  disco: {
    name: 'Disco ball',
    make: () => {
      const m = wrap((g) => {
        g.fillStyle = '#4c5866';
        g.fillRect(0, 0, 256, 128);
        for (let y = 0; y < 8; y++)
          for (let x = 0; x < 16; x++) {
            const k = noise(x * 7 + y * 31);
            g.fillStyle = k > 0.86 ? '#ff8ad8' : k > 0.72 ? '#7fd8ff' : k > 0.4 ? '#ffffff' : '#aab8c8';
            g.fillRect(x * 16 + 1.5, y * 16 + 1.5, 13, 13);
          }
      }, 0.7, 0.15, 3);
      m.metalness = 0.5;
      return m;
    },
  },
  eye: {
    name: 'Eyeball',
    make: () =>
      wrap((g) => {
        g.fillStyle = '#fffaf2';
        g.fillRect(0, 0, 256, 128);
        g.strokeStyle = '#ff6a5c';
        g.lineWidth = 2;
        for (let i = 0; i < 14; i++) {
          g.beginPath();
          g.moveTo(noise(i) * 256, i % 2 ? 0 : 128);
          g.lineTo(noise(i) * 256 + 18, i % 2 ? 28 : 100);
          g.stroke();
        }
        for (const [c, r] of [['#0d5f8f', 31], ['#27a8dc', 26], ['#08090c', 14]] as const) {
          g.fillStyle = c;
          g.beginPath();
          g.arc(64, 64, r, 0, 7);
          g.fill();
        }
        g.fillStyle = '#fff';
        g.beginPath();
        g.arc(57, 55, 5, 0, 7);
        g.fill();
      }, 0.8, 0.15, 2),
  },
  moon: {
    name: 'Moon',
    make: () =>
      wrap((g) => {
        g.fillStyle = '#f4f0dc';
        g.fillRect(0, 0, 256, 128);
        for (let i = 0; i < 34; i++) {
          const r = 4 + noise(i * 3) * 14,
            x = noise(i * 3 + 1) * 256,
            y = 14 + noise(i * 3 + 2) * 100;
          for (const o of [-256, 0, 256]) {
            g.fillStyle = 'rgba(150,145,130,0.55)';
            g.beginPath();
            g.arc(x + o, y, r, 0, 7);
            g.fill();
            g.fillStyle = 'rgba(205,200,182,0.9)';
            g.beginPath();
            g.arc(x + o + r * 0.18, y + r * 0.18, r * 0.75, 0, 7);
            g.fill();
          }
        }
      }, 0.8, 1),
  },
};
/** A ball lights itself for the most part, so that it is never lost in a dark corner. */
function wrap(draw: (g: CanvasRenderingContext2D) => void, own: number, rough: number, shine = 1) {
  const map = canvas(256, 128, draw);
  return new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: own, roughness: rough, envMapIntensity: shine });
}

/** `bits` are small pictures the ball leaves behind. `ribbon` is 0 for light and 1 for a rainbow. */
export interface Tail {
  name: string;
  ribbon: 0 | 1;
  dim?: number;
  bits?: { map: THREE.Texture; every: number; size: number; life: number; rise: number; spin: number };
}
const bubble = () =>
  canvas(64, 64, (g) => {
    const f = g.createRadialGradient(32, 32, 12, 32, 32, 30);
    f.addColorStop(0, 'rgba(160,230,255,0.08)');
    f.addColorStop(0.8, 'rgba(170,235,255,0.35)');
    f.addColorStop(1, 'rgba(235,252,255,1)');
    g.fillStyle = f;
    g.beginPath();
    g.arc(32, 32, 29, 0, 7);
    g.fill();
    g.fillStyle = '#fff';
    g.beginPath();
    g.ellipse(22, 21, 7, 4.5, -0.7, 0, 7);
    g.fill();
  });
/** Two leaves side by side: each bit shows one of the four pictures in a 2 by 2 sheet. */
const leaves = () =>
  canvas(128, 128, (g) => {
    ['#f2a11c', '#e2501f', '#b9c42c', '#d9771c'].forEach((c, i) => {
      g.save();
      g.translate(32 + (i % 2) * 64, 32 + Math.floor(i / 2) * 64);
      g.rotate(0.7);
      g.fillStyle = c;
      g.beginPath();
      g.moveTo(0, -27);
      g.bezierCurveTo(24, -12, 18, 14, 0, 24);
      g.bezierCurveTo(-18, 14, -24, -12, 0, -27);
      g.fill();
      g.strokeStyle = 'rgba(80,30,0,0.6)';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(0, -20);
      g.lineTo(0, 30);
      g.stroke();
      g.restore();
    });
  });
export const TAILS: Record<string, () => Tail> = {
  light: () => ({ name: 'Firelight', ribbon: 0 }),
  bubbles: () => ({ name: 'Bubbles', ribbon: 0, dim: 0.35, bits: { map: bubble(), every: 0.34, size: 0.3, life: 1.1, rise: 1.1, spin: 0 } }),
  rainbow: () => ({ name: 'Rainbow', ribbon: 1 }),
  leaves: () => ({ name: 'Autumn leaves', ribbon: 0, dim: 0.35, bits: { map: leaves(), every: 0.36, size: 0.34, life: 1.2, rise: -1.3, spin: 3 } }),
};

/** The small pictures a trail leaves behind. */
export class Bits {
  points: THREE.Points;
  private n = 0;
  private data: { vx: number; vy: number; age: number; life: number; size: number; spin: number }[] = [];
  private gone = new Map<number, { x: number; y: number }>();
  readonly scale = { value: 600 };
  constructor(private of: NonNullable<Tail['bits']>, sheet: boolean, private most = 110) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(most * 3), 3));
    g.setAttribute('aLook', new THREE.BufferAttribute(new Float32Array(most * 4), 4));
    this.points = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, uniforms: { uScale: this.scale, uMap: { value: of.map } },
        vertexShader: `attribute vec4 aLook; uniform float uScale; varying vec3 vL;
          void main() { vL = aLook.yzw; vec4 p = modelViewMatrix * vec4(position, 1.0); gl_PointSize = aLook.x * uScale / -p.z; gl_Position = projectionMatrix * p; }`,
        fragmentShader: `uniform sampler2D uMap; varying vec3 vL;
          void main() { vec2 p = gl_PointCoord - 0.5; float c = cos(vL.y), s = sin(vL.y); p = mat2(c, s, -s, c) * p;
            if (max(abs(p.x), abs(p.y)) > 0.5) discard;
            vec2 u = p + 0.5; ${sheet ? 'u = (u + vec2(mod(vL.z, 2.0), floor(vL.z / 2.0))) * 0.5;' : ''}
            vec4 t = texture2D(uMap, vec2(u.x, 1.0 - u.y)); gl_FragColor = vec4(t.rgb * 1.25, t.a * vL.x); }`,
      }),
    );
    this.points.frustumCulled = false;
  }
  step(dt: number, balls: { x: number; y: number }[]) {
    const { every, size, life, rise, spin } = this.of,
      p = this.points.geometry.attributes.position as THREE.BufferAttribute,
      k = this.points.geometry.attributes.aLook as THREE.BufferAttribute;
    balls.forEach((b, i) => {
      const was = this.gone.get(i),
        far = was ? Math.hypot(b.x - was.x, b.y - was.y) : 9;
      if (far < every) return;
      this.gone.set(i, { x: b.x, y: b.y });
      if (far > 2.5) return;
      const j = this.n++ % this.most;
      this.data[j] = { vx: Math.random() - 0.5, vy: (Math.random() - 0.5) * 0.6, age: 0, life: life * (0.7 + Math.random() * 0.6), size: size * (0.55 + Math.random() * 0.8), spin: spin * (Math.random() - 0.5) * 2 };
      p.setXYZ(j, b.x + (Math.random() - 0.5) * 0.25, b.y + (Math.random() - 0.5) * 0.25, 0.35);
      k.setZ(j, spin ? Math.random() * 6.3 : 0);
      k.setW(j, j % 4);
    });
    this.data.forEach((d, j) => {
      d.age += dt;
      const a = d.age / d.life;
      if (a >= 1) return void k.setX(j, 0);
      d.vy += rise * dt * 1.5;
      p.setXY(j, p.getX(j) + (d.vx + Math.sin(d.age * 6 + j) * 0.4) * dt, p.getY(j) + d.vy * dt);
      k.setX(j, d.size * Math.min(1, a * 8 + 0.4));
      k.setY(j, 1 - a * a);
      k.setZ(j, k.getZ(j) + d.spin * dt);
    });
    p.needsUpdate = k.needsUpdate = true;
  }
}
export const roundShape = new THREE.SphereGeometry(BALL, 24, 16);
