// The ramp of the ski jump, as real ones are built: an ice track in groomed snow, between timber sides, on trestles.
// Only for looks: the shape and the rules are in jump.ts.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { J, ramp, type Jump } from './jump';
import { flat, shapes } from './models';
import { rng } from './mountain';

/** Half the width between the sides, and where the ramp begins, behind the bar you start from. */
export const WIDE = 3;
const TOP = J.start - 16;
const RAIL = 0.86; // how high the sides are
const FONT = `ui-rounded, 'SF Pro Rounded', 'Trebuchet MS', sans-serif`;
/** What it says over the track, and where. The last is where to start holding Jump. */
const SIGNS: [string, number][] = [['NO BRAKES', -97], ['NO REFUNDS', -74], ['HOLD ON!', J.curve]];
const [WARM, YELLOW, GREEN] = [0xffd98a, 0xffc21f, 0x5dff86].map((h) => new THREE.Color(h));

type Line = [x: number, up: number];
const wave = (y: number, own: number) => 0.5 + 0.22 * Math.sin(y * 0.9 + own) + 0.18 * Math.sin(y * 1.9 + own * 2) + 0.07 * Math.sin(y * 3.7 + own);

function picture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  [c.width, c.height] = [w, h];
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 16;
  return t;
}

/** The whole width of the track from above, 6 m by 6 m: combed snow, and ice with two grooves down the middle. */
const trackPicture = () => picture(1024, 1024, (g) => {
  const random = rng(3);
  const m = 1024 / 6;
  g.fillStyle = '#eef3ff';
  g.fillRect(0, 0, 1024, 1024);
  for (let x = 0; x < 1024; x += 16) { // combed
    g.fillStyle = 'rgba(150,176,232,.34)';
    g.fillRect(x, 0, 6, 1024);
    g.fillStyle = 'rgba(255,255,255,.8)';
    g.fillRect(x + 8, 0, 4, 1024);
  }
  for (let i = 0; i < 90; i++) { // and a little scuffed
    g.fillStyle = `rgba(255,255,255,${0.2 + random() * 0.4})`;
    g.beginPath();
    g.ellipse(random() * 1024, 40 + random() * 944, 10 + random() * 26, 4 + random() * 9, random() - 0.5, 0, 7);
    g.fill();
  }
  const ice = g.createLinearGradient(512 - 0.62 * m, 0, 512 + 0.62 * m, 0);
  for (const [at, color] of [[0, '#8fbdf0'], [0.12, '#b9dcfb'], [0.5, '#d9f0ff'], [0.88, '#b9dcfb'], [1, '#8fbdf0']] as const) ice.addColorStop(at, color);
  g.fillStyle = ice;
  g.fillRect(512 - 0.62 * m, 0, 1.24 * m, 1024);
  for (let i = 0; i < 46; i++) { // scratches from everybody's skis
    g.fillStyle = `rgba(255,255,255,${0.15 + random() * 0.35})`;
    g.fillRect(512 + (random() - 0.5) * 1.16 * m, random() * 700, 1 + random() * 2, 120 + random() * 200);
  }
  for (const s of [-1, 1]) {
    const x = 512 + s * 0.225 * m;
    const w = 0.105 * m;
    const deep = g.createLinearGradient(x - w, 0, x + w, 0);
    for (const [at, color] of [[0, '#4f7fd0'], [0.35, '#6f9fe6'], [0.8, '#8fbcf3'], [1, '#f6fbff']] as const) deep.addColorStop(at, color);
    g.fillStyle = deep;
    g.fillRect(x - w, 0, w * 2, 1024);
    g.fillStyle = '#ffffff';
    g.fillRect(512 + s * 0.62 * m - 4, 0, 8, 1024);
  }
});

/** White arrows that point down the hill, to be given a color. `base` fills the gaps. */
const arrows = (base: number, edge: boolean) => picture(512, 256, (g) => {
  g.fillStyle = `rgba(255,255,255,${base})`;
  g.fillRect(0, 0, 512, 256);
  g.fillStyle = '#fff';
  g.beginPath();
  for (const [x, y] of [[0, 20], [256, 140], [512, 20], [512, 110], [256, 230], [0, 110]]) g.lineTo(x, y);
  g.fill();
  if (edge) for (const x of [0, 494]) g.fillRect(x, 0, 18, 256);
});

/** A tree of four cones with snowy tips, for far away. */
function plainTree(): THREE.BufferGeometry {
  const [green, dark, snow] = [0x1f7a58, 0x14523f, 0xe6eefc].map((h) => new THREE.Color(h));
  return mergeGeometries([[1.75, 0.5, 2], [1.4, 1.6, 1.8], [1.05, 2.7, 1.6], [0.7, 3.7, 1.5]].map(([r, up, high], k) => {
    const g = new THREE.ConeGeometry(r, high, 7, 2, true).translate(0, up + high / 2, 0);
    const c = Array.from({ length: g.attributes.position.count }, (_, i) => (i < 8 ? (k > 1 ? snow : green) : i < 16 ? green : dark).toArray()).flat();
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    return g;
  }));
}

export class Inrun {
  private lamps: THREE.InstancedMesh;
  private lampAt: number[] = [];
  private table = new THREE.MeshBasicMaterial({ map: arrows(0.42, true), transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  private signals: THREE.MeshBasicMaterial[] = [];

  constructor(private scene: THREE.Scene, land: (x: number, y: number) => number) {
    const track = this.strip([[-WIDE, 0], [WIDE, 0]], TOP, 0, 240, (_, y) => -y / 6, new THREE.MeshPhongMaterial({ map: trackPicture(), specular: 0x5f86c8, shininess: 45 }));
    track.receiveShadow = true;
    this.sides();
    this.under(land);

    // Yellow arrows sprayed on the snow where the curve starts, and green ones on the table
    const yellow = new THREE.MeshBasicMaterial({ color: 0xffc21f, map: arrows(0.38, false), transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.strip([[-WIDE + 0.35, 0.02], [WIDE - 0.35, 0.02]], J.curve - 1, J.curve + 9.5, 14, (_, y) => -(y - J.curve + 1) / 3.5, yellow, true);
    this.strip([[-WIDE, 0.025], [WIDE, 0.025]], J.table, 0, 6, (_, y) => -(y - J.table) / 2, this.table, true);
    const lip = this.strip([[-WIDE, 0.045], [WIDE, 0.045]], -0.42, 0, 1, () => 0, new THREE.MeshBasicMaterial({ map: picture(512, 8, (g) => {
      for (let i = 0; i < 12; i++) {
        g.fillStyle = i % 2 ? '#fff6e4' : '#e8332c';
        g.fillRect((i * 512) / 12, 0, 43, 8);
      }
    }) }), true);
    lip.renderOrder = 1;

    // Boards over the track. You are through them before you can argue.
    for (const [text, y] of SIGNS) {
      this.place('run_arch', y);
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 0.9), new THREE.MeshBasicMaterial({ color: 0xe6e9f5, map: picture(1024, 178, (g) => {
        g.fillStyle = '#fff1d6';
        g.fillRect(0, 0, 1024, 178);
        g.fillStyle = '#22263a';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.font = `800 142px ${FONT}`;
        g.fillText(text, 512, 96, 980);
      }) }));
      sign.position.set(0, ramp(y) + 7.05, y - 0.27);
      sign.rotation.y = Math.PI;
      scene.add(sign);
    }

    // The bar, with lights that turn green as you go
    const bar = J.start - 0.55;
    this.place('run_start', bar);
    for (const [k, up] of [3.38, 2.72].entries()) {
      const look = new THREE.MeshBasicMaterial();
      this.signals.push(look);
      for (const s of [-1, 1]) {
        const m = new THREE.Mesh(new THREE.CircleGeometry(0.2, 18), look);
        m.position.set(s * 3.2, ramp(bar) + up, bar + 0.115);
        m.rotation.y = Math.PI;
        m.name = String(k);
        scene.add(m);
      }
    }

    // Lanterns on the rails
    const at: [number, number][] = [];
    for (let y = J.start + 1; y <= -1; y += 6) for (const s of [-1, 1]) at.push([s * (WIDE + 0.17), y]);
    const M = new THREE.Matrix4();
    let glowing: THREE.InstancedMesh | null = null;
    for (const part of shapes('run_lamp')) {
      const m = new THREE.InstancedMesh(part.geometry, part.look, at.length);
      at.forEach(([x, y], i) => m.setMatrixAt(i, M.makeScale(1.5, 1.5, 1.5).setPosition(x, ramp(y) + RAIL + 0.03, y)));
      m.frustumCulled = false;
      scene.add(m);
      if (part.look !== flat) glowing = m;
    }
    this.lamps = glowing!;
    this.lampAt = at.map(([, y]) => y);

    // Forest on both sides, clear of where the camera swings out
    const random = rng(8);
    const spots: [number, number][] = [];
    for (let y = TOP; y < -22; y += 2.4) for (const s of [-1, 1]) if (random() < 0.62) spots.push([s * (7.6 + random() ** 1.6 * 24), y + random() * 2]);
    const grow = (geometry: THREE.BufferGeometry, look: THREE.Material, mine: [number, number][], shadow: boolean) => {
      const m = new THREE.InstancedMesh(geometry, look, mine.length);
      mine.forEach(([x, y], i) => {
        const size = 0.95 + ((i * 7) % 5) * 0.17;
        m.setMatrixAt(i, M.makeRotationY(i * 1.7).scale(new THREE.Vector3(size, size, size)).setPosition(x, land(x, y) - 0.15, y));
      });
      m.castShadow = shadow;
      m.computeBoundingSphere();
      scene.add(m);
    };
    for (const s of [-1, 1]) for (const [n, name] of ['tree_0', 'tree_1', 'tree_2'].entries())
      for (const part of shapes(name)) grow(part.geometry, part.look, spots.filter(([x], i) => i % 3 === n && x * s > 0), true);
    // Simple ones further off, also on the near side, which is behind the camera once you fly
    const far: [number, number][] = [];
    for (let y = TOP; y < 130; y += 1.5) far.push([-44 - random() ** 1.4 * 60, y]);
    for (let y = TOP; y < -20; y += 2.5) far.push([34 + random() * 30, y]);
    grow(plainTree(), flat, far, false);
  }

  private place(name: string, y: number): void {
    for (const part of shapes(name)) {
      const m = new THREE.Mesh(part.geometry, part.look);
      m.position.set(0, ramp(y), y);
      this.scene.add(m);
    }
  }

  /** A band along the ramp between two lines. `v` places the picture on it. */
  private strip(line: Line[], from: number, to: number, n: number, v: (x: number, y: number) => number, look: THREE.Material, glows = false): THREE.Mesh {
    const [p, uv, index]: number[][] = [[], [], []];
    for (let i = 0; i <= n; i++) {
      const y = from + ((to - from) * i) / n;
      // Seen from behind, left is the side of larger x.
      line.forEach(([x, up], k) => {
        p.push(x, ramp(y) + up, y);
        uv.push(1 - k / (line.length - 1), v(x, y));
      });
      if (i) index.push(i * 2 - 2, i * 2, i * 2 - 1, i * 2 - 1, i * 2, i * 2 + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    if (!glows) g.computeVertexNormals();
    const m = new THREE.Mesh(g, look);
    m.frustumCulled = false;
    this.scene.add(m);
    return m;
  }

  /** Timber sides with a red rail, and snow that has blown against them and settled on top. */
  private sides(): void {
    const [p, c, index]: number[][] = [[], [], []];
    const band = (line: (y: number) => Line[], colors: number[], vary = 0) => {
      const shade = colors.map((h) => new THREE.Color(h));
      const [n, start, wide] = [Math.round(-TOP / 0.4), p.length / 3, shade.length];
      const random = rng(colors[0] + 1);
      let k = 1;
      for (let i = 0; i <= n; i++) {
        const y = TOP - (TOP * i) / n;
        if (i % 10 === 0) k = 1 - random() * vary; // no two planks are quite alike
        line(y).forEach(([x, up], j) => {
          p.push(x, ramp(y) + up, y);
          c.push(shade[j].r * k, shade[j].g * k, shade[j].b * k);
          if (i && j) {
            const o = start + (i - 1) * wide + j - 1;
            index.push(o, o + wide, o + 1, o + 1, o + wide, o + wide + 1);
          }
        });
      }
    };
    const [wood, seam, red, deep, snow, blue] = [0xc58a55, 0x6b4023, 0xdd4a3f, 0xa82c28, 0xf6f9ff, 0xc3d4f6];
    for (const s of [-1, 1]) {
      const own = s * 1.7;
      const [a, b] = [s * WIDE, s * (WIDE + 0.34)];
      for (const x of [a, b]) for (let k = 0; k < 3; k++) {
        const low = (x === a ? -0.05 : -0.62) + k * (x === a ? 0.25 : 0.44);
        const high = low + (x === a ? 0.25 : 0.44);
        band(() => [[x, low], [x, low + 0.02]], [seam, seam]);
        band(() => [[x, low + 0.02], [x, high]], [wood, wood], 0.2);
      }
      // The rail
      const [i, o] = [a - s * 0.06, b + s * 0.06];
      band(() => [[i, RAIL - 0.17], [i, RAIL]], [deep, red]);
      band(() => [[i, RAIL], [o, RAIL]], [red, red]);
      band(() => [[o, RAIL], [o, RAIL - 0.17]], [red, deep]);
      band(() => [[o, RAIL - 0.17], [b, RAIL - 0.17]], [deep, deep]);
      // Snow on it, here and there
      band((y) => {
        const h = Math.max(0, wave(y * 0.8, own) - 0.4) * 0.4 * Math.min(1, Math.max(0, (y - J.start - 3) / 4));
        const w = Math.min(0.2, Math.sqrt(h) * 0.62); // round at the ends
        const mid = (a + b) / 2;
        return [[mid - s * w, RAIL], [mid - s * w * 0.75, RAIL + h * 0.6], [mid, RAIL + h], [mid + s * w * 0.75, RAIL + h * 0.6], [mid + s * w, RAIL]];
      }, [blue, snow, snow, snow, blue]);
      // And a drift along the foot, thinning out before the table
      band((y) => {
        const h = wave(y, own + 3) * Math.min(1, Math.max(0, (J.table - y) / 14));
        return [[a, 0.02 + h * 0.5], [a - s * h * 0.35, 0.02 + h * 0.33], [a - s * h * 0.95, 0.004]];
      }, [snow, snow, blue]);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false;
    this.scene.add(m);
  }

  /** What holds it up: posts and crossed beams, and a wall of planks under the table. */
  private under(land: (x: number, y: number) => number): void {
    const all: THREE.BufferGeometry[] = [];
    const beam = (a: THREE.Vector3, b: THREE.Vector3, thick: number, color: number) => {
      const g = new THREE.BoxGeometry(thick, a.distanceTo(b), thick);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
      g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
      const c = new THREE.Color(color);
      g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => c.toArray()).flat(), 3));
      all.push(g);
    };
    const X = WIDE + 0.17;
    const top = (s: number, y: number) => new THREE.Vector3(s * X, ramp(y) - 0.55, y);
    const foot = (s: number, y: number) => new THREE.Vector3(s * X, land(s * X, y) - 0.2, y);
    const step = 5;
    for (let y = TOP + 1; y < -20; y += step) {
      const deep = top(1, y).y - foot(1, y).y;
      if (deep < 0.5) continue;
      for (const s of [-1, 1]) {
        beam(foot(s, y), top(s, y), 0.32, 0x8a5230);
        if (deep > 1.4 && y + step < -20) {
          beam(foot(s, y).setY(foot(s, y).y + 0.3), top(s, y + step), 0.17, 0x74421f);
          beam(foot(s, y + step).setY(foot(s, y + step).y + 0.3), top(s, y), 0.17, 0x74421f);
        }
      }
      beam(top(-1, y), top(1, y), 0.26, 0x74421f);
      if (deep > 1.4) beam(foot(-1, y), top(1, y), 0.17, 0x74421f);
    }
    // Upright planks from the ground to the sides
    const wood = [0x9a6238, 0xa56c40, 0x8a5530];
    for (let y = -20, i = 0; y <= 0.01; y += 0.5, i++) for (const s of [-1, 1]) {
      const g = new THREE.BoxGeometry(0.12, 1, 0.47);
      const [a, b] = [foot(s, y).y, ramp(y) - 0.5];
      g.scale(1, b - a, 1).translate(s * X, (a + b) / 2, y - 0.25);
      const c = new THREE.Color(wood[(i * 2) % 3]);
      g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => c.toArray()).flat(), 3));
      all.push(g);
    }
    for (const s of [-1, 1]) for (const up of [0.35, 0.8]) beam(new THREE.Vector3(s * (X + 0.1), lerp(foot(s, -20).y, ramp(-20) - 0.5, up), -20), new THREE.Vector3(s * (X + 0.1), lerp(foot(s, 0).y, ramp(0) - 0.5, up), 0), 0.14, 0x74421f);
    const m = new THREE.Mesh(mergeGeometries(all), new THREE.MeshLambertMaterial({ vertexColors: true }));
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false;
    this.scene.add(m);
  }

  /** Every frame: the lights follow what you are supposed to do. */
  step(time: number, j: Jump): void {
    const running = j.state === 'run';
    // Dark until you reach the curve, warming up through it, and bright while you are on it
    const near = running ? Math.min(1, Math.max(0, (j.y - J.curve) / (J.table - J.curve))) : 0;
    const lit = near ** 3 * 0.5 + (near === 1 ? 0.5 : 0);
    this.table.color.set(0x5f86c8).lerp(GREEN, lit);
    this.signals[0].color.set(j.state === 'gate' ? 0xff3b30 : 0x4a1512);
    this.signals[1].color.set(j.state === 'gate' ? 0x123d1f : 0x5dff86);
    const c = new THREE.Color();
    this.lampAt.forEach((y, i) => {
      c.copy(y > J.table - 3 ? GREEN : y > J.curve - 1 ? YELLOW : WARM);
      // A slow glow runs down the ramp, to show the way
      c.multiplyScalar(0.72 + 0.28 * Math.sin(time * 3 - y * 0.12));
      this.lamps.setColorAt(i, c);
    });
    this.lamps.instanceColor!.needsUpdate = true;
  }
}
const { lerp } = THREE.MathUtils;
