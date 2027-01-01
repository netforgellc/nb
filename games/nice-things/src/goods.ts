// What the grocery store sells, and its carts. Made here instead of in Blender: they are all turned, boxed or bent from wire.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** A part: its shape, and either the piece's own color (null) or this one. A painter gives each corner its own. */
type Part = [shape: THREE.BufferGeometry, color: number | null | ((x: number, y: number, z: number) => number)];
const CREAM = 0xfff1d6, STEEL = 0xc9d2d8, RED = 0xe2483c, TEAL = 0x1f9a9a, GOLD = 0xe9a92e, PAPER = 0xcfc3b4;

const turned = (rows: [number, number][], n = 14) => new THREE.LatheGeometry(rows.map(([x, y]) => new THREE.Vector2(x, y)), n);
const tube = (r: number, h: number, y: number, n = 14, top = r) => new THREE.CylinderGeometry(top, r, h, n, 1, true).translate(0, y + h / 2, 0);
const ball = (r: number, x: number, y: number, z: number, n = 10) => new THREE.SphereGeometry(r, n, Math.ceil(n * 0.7)).translate(x, y, z);
/** A flat picture on the front and the back of a box. The further out, the nearer to the eye, so that they never flicker. */
const faces = (g: () => THREE.BufferGeometry, x: number, color: number | null): Part[] => [1, -1].map((e): Part => [g().rotateY((e * Math.PI) / 2).translate(e * x, 0, 0), color]);

const GOODS: Record<string, () => Part[]> = {
  can: () => [
    [turned([[0, 0.004], [0.088, 0], [0.097, 0.006], [0.092, 0.026]]), STEEL],
    [tube(0.1, 0.05, 0.026), null], [tube(0.1, 0.076, 0.076), CREAM], [tube(0.1, 0.05, 0.152), null],
    [turned([[0.1, 0.202], [0.097, 0.226], [0.09, 0.23], [0.083, 0.221], [0, 0.221]]), STEEL],
    // A tomato on each side of the label.
    ...[0, 1, 2].map((k): Part => [new THREE.CircleGeometry(0.027, 10).translate(0, 0.114, 0.1035).rotateY(k * 2.094), null]),
  ],
  dented: () => [
    [tube(0.08, 0.03, 0, 9, 0.088).translate(0.01, 0, 0), 0xaab3ba], [tube(0.086, 0.06, 0.03, 9, 0.09).translate(0.01, 0, 0), null], [tube(0.09, 0.05, 0.09, 9, 0.096).translate(0.01, 0, 0), CREAM],
    [tube(0.096, 0.055, 0.14, 9, 0.1).translate(0.01, 0, 0), null], [tube(0.095, 0.035, 0.195, 9, 0.092).translate(0.01, 0, 0), 0xaab3ba],
  ],
  cereal: () => [
    [new THREE.BoxGeometry(0.1, 0.38, 0.26).translate(0, 0.19, 0), null],
    // Sunrise over a bowl.
    ...faces(() => new THREE.CircleGeometry(0.098, 14).translate(0, 0.225, 0), 0.054, CREAM),
    ...faces(() => new THREE.RingGeometry(0.055, 0.076, 12).translate(0, 0.25, 0), 0.058, GOLD),
    ...faces(() => new THREE.CircleGeometry(0.066, 9, Math.PI, Math.PI).translate(0, 0.222, 0), 0.062, TEAL),
    ...faces(() => new THREE.PlaneGeometry(0.2, 0.045).translate(0, 0.085, 0), 0.054, CREAM), ...faces(() => new THREE.PlaneGeometry(0.15, 0.016).translate(0, 0.085, 0), 0.058, RED),
    ...faces(() => new THREE.PlaneGeometry(0.2, 0.022).translate(0, 0.35, 0), 0.054, GOLD),
  ],
  jam: () => [
    [turned([[0, 0], [0.078, 0], [0.09, 0.012], [0.093, 0.05], [0.093, 0.11], [0.082, 0.14], [0.072, 0.15]]), null], [tube(0.0965, 0.062, 0.042), CREAM],
    [new THREE.CircleGeometry(0.019, 9).translate(0, 0.073, 0.0995), null],
    // A cloth over the lid, tied down, its edge in folds.
    [folds([[0.1, 0.142], [0.08, 0.165], [0.078, 0.188], [0, 0.198]], 7), (x, y, z) => (y > 0.16 && (Math.floor((x + 1) / 0.028) + Math.floor((z + 1) / 0.028)) % 2 ? RED : CREAM)],
  ],
  milk1: () => [
    [turned([[0, 0], [0.08, 0], [0.09, 0.012], [0.092, 0.17], [0.078, 0.215], [0.05, 0.265], [0.044, 0.3], [0.05, 0.315], [0.05, 0.33], [0, 0.33]]), 0xfffaf0],
    [tube(0.0955, 0.022, 0.07), TEAL], [tube(0.0955, 0.022, 0.11), TEAL], [turned([[0.054, 0.322], [0.057, 0.33], [0.055, 0.35], [0.04, 0.36], [0, 0.36]]), TEAL],
  ],
  soda: () => [
    [turned([[0, 0], [0.07, 0.002], [0.072, 0.05], [0.064, 0.085], [0.074, 0.165], [0.06, 0.215], [0.034, 0.262], [0.029, 0.33]], 12), 0x5a2413],
    [turned([[0.069, 0.095], [0.078, 0.14], [0.0785, 0.165], [0.073, 0.18]], 12), RED], [turned([[0.0785, 0.128], [0.082, 0.14], [0.0795, 0.153]], 12), CREAM],
    [turned([[0.034, 0.325], [0.039, 0.332], [0.034, 0.355], [0, 0.358]], 10), GOLD],
  ],
  eggs: () => [
    [new RoundedBoxGeometry(0.34, 0.055, 0.21, 1, 0.018).translate(0, 0.0275, 0), PAPER],
    // The open lid leans back.
    [new RoundedBoxGeometry(0.34, 0.11, 0.03, 1, 0.01).rotateX(-0.35).translate(0, 0.1, -0.125), PAPER],
    ...[-0.108, 0, 0.108].flatMap((x, i) => [-0.048, 0.05].map((z, j): Part => [new THREE.SphereGeometry(0.044, 9, 6).scale(1, 1.3, 1).translate(x, 0.082, z), (i + j) % 3 ? 0xfff6ea : 0xe9c3a0])),
  ],
  melon: () => [
    [new THREE.SphereGeometry(0.21, 36, 12).translate(0, 0.21, 0), (x, y, z) => (Math.sin(Math.atan2(z, x) * 9 + Math.sin(y * 52) * 0.75) > 0.25 && Math.hypot(x, z) > 0.03 ? 0x1f6a34 : 0x6cb84a)],
    [new THREE.CylinderGeometry(0.008, 0.014, 0.05, 6).rotateZ(0.5).translate(-0.01, 0.43, 0), 0x6b5a2c],
  ],
  orange: () => [[ball(0.09, 0, 0.09, 0, 12), null], [new THREE.ConeGeometry(0.022, 0.012, 5).translate(0, 0.182, 0), 0x3f8f3c]],
  mints: () => [
    // Full to the top, and far too easy to open.
    [turned([[0, 0], [0.13, 0], [0.15, 0.02], [0.152, 0.22], [0.12, 0.27], [0.11, 0.285]], 22), 0xbfeede],
    ...[0.055, 0.215].flatMap((y, j) => Array.from({ length: 11 }, (_, k): Part => [new THREE.SphereGeometry(0.04, 7, 5).scale(1, 0.75, 0.5).translate(0, y, 0.138).rotateY(((k + j / 2) / 11) * 6.283), k % 3 ? 0xffffff : 0x8fe0c4])),
    [tube(0.157, 0.085, 0.095, 22), 0x2f9a78], [tube(0.16, 0.012, 0.11, 22), CREAM], [tube(0.16, 0.012, 0.152, 22), CREAM],
    [turned([[0.122, 0.28], [0.13, 0.288], [0.13, 0.315], [0.11, 0.33], [0.03, 0.335]], 22), RED], [ball(0.03, 0, 0.345, 0), RED],
  ],
  // A piece of a shelf: enamel, with a chrome edge. Scaled for each.
  panel: () => [[new RoundedBoxGeometry(1, 1, 1, 2, 0.06), null], [new THREE.BoxGeometry(1.01, 0.7, 0.1).translate(0, 0, 0.49), STEEL]],
};
/** Turned, with a wavy edge that is strongest at the bottom. */
function folds(rows: [number, number][], n: number): THREE.BufferGeometry {
  const g = turned(rows, n * 4), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) { const k = 1 - (i % rows.length) / (rows.length - 1), a = Math.atan2(p.getX(i), p.getZ(i)), s = 1 + Math.cos(a * n) * 0.09 * k ** 3; p.setX(i, p.getX(i) * s); p.setZ(i, p.getZ(i) * s); }
  g.computeVertexNormals();
  return g;
}

/** One shape for hundreds of copies, with what chinaLook needs to know. Null: it isn't from here. */
export function goods(name: string): THREE.BufferGeometry | null {
  const parts = GOODS[name]?.();
  if (!parts) return null;
  const c = new THREE.Color();
  return mergeGeometries(parts.map(([shape, color]) => {
    // Shapes of every sort, so without shared corners.
    const g = shape.index ? shape.toNonIndexed() : shape, p = g.getAttribute('position'), n = p.count, own = new Float32Array(n * 3), soft = new Float32Array(n), band = new Float32Array(n).fill(color === null ? 1 : 3);
    for (let i = 0; i < n; i++) {
      // Painted a triangle at a time, for clean edges.
      const t = i - (i % 3), mid = (k: 'getX' | 'getY' | 'getZ') => (p[k](t) + p[k](t + 1) + p[k](t + 2)) / 3;
      c.set(typeof color === 'function' ? color(mid('getX'), mid('getY'), mid('getZ')) : (color ?? 0xffffff));
      own.set([c.r, c.g, c.b], i * 3);
      soft[i] = name === 'panel' ? 1 : 0.62 + 0.38 * Math.min(1, Math.max(0, p.getY(i)) / 0.09);
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', p); out.setAttribute('normal', g.getAttribute('normal'));
    out.setAttribute('own', new THREE.BufferAttribute(own, 3)); out.setAttribute('soft', new THREE.BufferAttribute(soft, 1)); out.setAttribute('band', new THREE.BufferAttribute(band, 1));
    return out;
  }));
}

// ---------- the cart ----------
const wire = (a: number[], b: number[], r: number) => {
  const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), d = q.clone().sub(p);
  return new THREE.CylinderGeometry(r, r, d.length(), r > 0.01 ? 7 : 4, 1, r < 0.02).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2);
};
const one = (l: THREE.BufferGeometry[]) => mergeGeometries(l.map((g) => (g.index ? g.toNonIndexed() : g)));
/** The basket bulges with him in it, so it is on its own. Facing +x. */
export function cartShapes(): { basket: THREE.BufferGeometry; frame: THREE.BufferGeometry; red: THREE.BufferGeometry; dark: THREE.BufferGeometry } {
  // A bit narrower below, and lower in front.
  const X = 0.55, Z = 0.36, low = 0.37, top = 0.85, at = (x: number, z: number, k: number) => [x * (0.86 + 0.14 * k), low + (top - low) * k, z * (0.84 + 0.16 * k)], basket: THREE.BufferGeometry[] = [];
  for (const k of [0, 0.2, 0.4, 0.6, 0.8, 1]) { const r = k === 1 ? 0.02 : k ? 0.008 : 0.013; for (const e of [-1, 1]) basket.push(wire(at(-X, e * Z, k), at(X, e * Z, k), r), wire(at(e * X, -Z, k), at(e * X, Z, k), r)); }
  for (let i = 0; i <= 11; i++) { const x = -X + (i / 11) * 2 * X; for (const e of [-1, 1]) basket.push(wire(at(x, e * Z, 0), at(x, e * Z, 1), i % 11 ? 0.007 : 0.015)); basket.push(wire(at(x, -Z, 0), at(x, Z, 0), 0.007)); }
  for (let i = 1; i < 8; i++) { const z = -Z + (i / 8) * 2 * Z; for (const e of [-1, 1]) basket.push(wire(at(e * X, z, 0), at(e * X, z, 1), 0.007)); }
  for (const e of [-1, 1]) for (const f of [-1, 1]) basket.push(new THREE.SphereGeometry(0.021, 8, 6).translate(e * X, top, f * Z));
  const frame: THREE.BufferGeometry[] = [], red: THREE.BufferGeometry[] = [], dark: THREE.BufferGeometry[] = [];
  for (const e of [-1, 1]) {
    frame.push(wire([-0.72, 0.97, e * 0.3], [-0.48, 0.8, e * 0.34], 0.018), wire([-0.5, 0.36, e * 0.29], [-0.44, 0.19, e * 0.29], 0.018), wire([-0.44, 0.19, e * 0.29], [0.44, 0.19, e * 0.25], 0.018), wire([0.44, 0.19, e * 0.25], [0.46, 0.36, e * 0.29], 0.018), wire([-0.72, 0.97, e * 0.3], [-0.72, 0.97, e * 0.38], 0.024));
    for (const x of [-0.42, 0.42]) {
      frame.push(wire([x, 0.19, e * 0.27], [x - 0.03, 0.1, e * 0.27], 0.02), new THREE.CylinderGeometry(0.045, 0.045, 0.062, 12).rotateX(Math.PI / 2).translate(x - 0.03, 0.095, e * 0.28));
      dark.push(new THREE.CylinderGeometry(0.095, 0.095, 0.05, 18).rotateX(Math.PI / 2).translate(x - 0.03, 0.095, e * 0.28));
    }
  }
  for (let i = -4; i <= 4; i++) frame.push(wire([-0.42, 0.19, i * 0.06], [0.42, 0.19, i * 0.055], 0.007));
  red.push(wire([-0.72, 0.97, -0.3], [-0.72, 0.97, 0.3], 0.034));
  // The name of the store in front, and where the bottom of the basket meets the handle.
  red.push(new RoundedBoxGeometry(0.02, 0.15, 0.42, 2, 0.009).translate(X + 0.012, 0.64, 0));
  return { basket: one(basket), frame: one(frame), red: one(red), dark: one(dark) };
}

/** Everything under `from` that casts a shadow, as one mesh for each material. Hundreds of little parts are slow to draw one by one. */
export function joined(from: THREE.Object3D): THREE.Group {
  from.updateMatrixWorld(true);
  const back = from.matrixWorld.clone().invert(), by = new Map<THREE.Material, THREE.BufferGeometry[]>();
  from.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const g: THREE.BufferGeometry = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(back.clone().multiply(o.matrixWorld));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    const l = by.get(o.material) ?? [];
    l.push(g);
    by.set(o.material, l);
    o.geometry.dispose();
  });
  const out = new THREE.Group();
  for (const [m, l] of by) { const mesh = new THREE.Mesh(mergeGeometries(l), m); mesh.castShadow = mesh.receiveShadow = true; out.add(mesh); }
  return out;
}
