// The Blender models, made by tools/models.py, and what they are made of. Load them once before drawing.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import file from '../assets/models.glb?url';
import street from '../assets/street.glb?url';
import outfits from '../assets/outfits.glb?url';

/** Skin and cloth are soft, eyes and hooves shine, and what glows ignores the light. */
export const LOOKS: Record<string, THREE.Material> = {
  toy: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, envMapIntensity: 0.55 }),
  gloss: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.14, envMapIntensity: 1.1 }),
  gold: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.55, envMapIntensity: 1.8 }),
  matt: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, envMapIntensity: 0.4 }),
  /** Crystal: nearly a mirror, and never quite dark. */
  glass: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.04, envMapIntensity: 1.6, emissive: 0x36485c }),
  glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
  /** To be seen through: a wing, a helmet, bubble wrap. */
  clear: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.06, envMapIntensity: 1.3, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide }),
  bubble: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.08, envMapIntensity: 1.6, transparent: true, opacity: 0.62, depthWrite: false }),
  /** Windows in the street. They light up in the evening. */
  pane: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2, envMapIntensity: 0.9 }),
};
interface Piece { geometry: THREE.BufferGeometry; look: string }
const kit = new Map<string, Piece[]>();

/** The file stores positions as whole numbers and colors as square roots. This turns them back, once. */
function unpack(g: THREE.BufferGeometry, m: THREE.Matrix4): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry(), n = g.getAttribute('position').count;
  for (const name of ['position', 'normal', 'color']) {
    const from = g.getAttribute(name), a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([from.getX(i), from.getY(i), from.getZ(i)], i * 3);
    if (name === 'color') for (let i = 0; i < a.length; i++) a[i]! *= a[i]!;
    out.setAttribute(name, new THREE.BufferAttribute(a, 3));
  }
  out.setIndex(g.index);
  return out.applyMatrix4(m);
}

async function load(urls: string[]): Promise<void> {
  const files = await Promise.all(urls.map((f) => new GLTFLoader().loadAsync(f)));
  for (const o of files.flatMap(({ scene }) => { scene.updateMatrixWorld(true); return [...scene.children]; })) {
    const list: Piece[] = [];
    o.traverse((m) => { if (m instanceof THREE.Mesh) list.push({ geometry: unpack(m.geometry, m.matrixWorld), look: (m.material as THREE.Material).name }); });
    kit.set(o.name, list);
  }
}
export const loadModels = (): Promise<void> => load([file, street]);
let sewn: Promise<void> | null = null;
/** The outfits, fetched the first time they are wanted. After a failure the next call tries again. */
export const loadOutfits = (): Promise<void> => (sewn ??= load([outfits]).catch((e) => { sewn = null; throw e; }));
/** Part of an outfit, if there is one. */
export const clothes = (name: string, to: THREE.Object3D): THREE.Group[] => (kit.has(name) ? [model(name, to)] : []);

function pieces(name: string): Piece[] {
  const p = kit.get(name);
  if (!p) throw new Error(`No model called ${name}`);
  return p;
}

export function model(name: string, to?: THREE.Object3D, x = 0, y = 0, z = 0): THREE.Group {
  const g = new THREE.Group();
  for (const p of pieces(name)) {
    const m = new THREE.Mesh(p.geometry, LOOKS[p.look]);
    m.castShadow = p.look !== 'glow' && p.look !== 'clear';
    m.receiveShadow = true;
    g.add(m);
  }
  g.position.set(x, y, z);
  to?.add(g);
  return g;
}

/** Several models as one shape, each part hanging from its own bone. */
export function skin(parts: string[]): THREE.BufferGeometry {
  const out: Record<'position' | 'normal' | 'color', number[]> = { position: [], normal: [], color: [] }, bone: number[] = [], weight: number[] = [], index: number[] = [];
  parts.forEach((name, b) => {
    for (const { geometry: g } of pieces(name)) {
      const at = bone.length / 4;
      for (const k of ['position', 'normal', 'color'] as const) for (const v of g.getAttribute(k).array) out[k].push(v);
      for (let i = g.getAttribute('position').count; i > 0; i--) { bone.push(b, 0, 0, 0); weight.push(1, 0, 0, 0); }
      for (const i of g.index!.array) index.push(at + i);
    }
  });
  const g = new THREE.BufferGeometry();
  for (const [k, v] of Object.entries(out)) g.setAttribute(k, new THREE.Float32BufferAttribute(v, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(bone, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weight, 4));
  return g.setIndex(index), g;
}

/**
 * One shape per kind of china, for hundreds of copies. `band` says what a corner is made of: 0 white, 1 the piece's own
 * color, 2 gold. `soft` is the baked shadow. Other materials (the stool's wood) come along as plain color in `own`.
 */
/** Simple shapes for the grocery store, until its models are made. */
const ROUGH: Record<string, () => [THREE.BufferGeometry, band: number, own?: number][]> = {
  // Label and metal never share a surface, or they would flicker.
  can: () => [[new THREE.CylinderGeometry(0.1, 0.1, 0.06, 18).translate(0, 0.06, 0), 1], [new THREE.CylinderGeometry(0.1, 0.1, 0.055, 18).translate(0, 0.1175, 0), 3, 0xfff1d6], [new THREE.CylinderGeometry(0.1, 0.1, 0.055, 18).translate(0, 0.1725, 0), 1], ...[0.015, 0.215].map((y): [THREE.BufferGeometry, number, number] => [new THREE.CylinderGeometry(0.095, 0.095, 0.03, 18).translate(0, y, 0), 3, 0xc9d2d8])],
  dented: () => [[new THREE.CylinderGeometry(0.1, 0.085, 0.16, 9).translate(0.01, 0.115, 0), 1], [new THREE.CylinderGeometry(0.08, 0.088, 0.035, 9).translate(0.01, 0.0175, 0), 3, 0xaab3ba], [new THREE.CylinderGeometry(0.096, 0.093, 0.035, 9).translate(0.01, 0.2125, 0), 3, 0xaab3ba]],
  cereal: () => [[new THREE.BoxGeometry(0.1, 0.38, 0.26).translate(0, 0.19, 0), 1], [new THREE.BoxGeometry(0.112, 0.16, 0.2).translate(0, 0.17, 0), 0]],
  jam: () => [[new THREE.CylinderGeometry(0.09, 0.09, 0.16, 16).translate(0, 0.08, 0), 1], [new THREE.CylinderGeometry(0.098, 0.098, 0.045, 16).translate(0, 0.18, 0), 3, 0xf6f0e0]],
  milk1: () => [[new THREE.LatheGeometry([[0, 0], [0.09, 0], [0.095, 0.2], [0.045, 0.29], [0.05, 0.34], [0, 0.34]].map(([x, y]) => new THREE.Vector2(x, y)), 16), 1], [new THREE.CylinderGeometry(0.057, 0.057, 0.03, 16).translate(0, 0.35, 0), 3, 0x2f6fd6]],
  soda: () => [[new THREE.LatheGeometry([[0, 0], [0.07, 0], [0.075, 0.18], [0.03, 0.28], [0.03, 0.34], [0, 0.34]].map(([x, y]) => new THREE.Vector2(x, y)), 14), 1], [new THREE.CylinderGeometry(0.082, 0.082, 0.08, 14).translate(0, 0.11, 0), 3, 0xe64a3e], [new THREE.CylinderGeometry(0.036, 0.036, 0.025, 10).translate(0, 0.35, 0), 3, 0xe0a030]],
  eggs: () => [[new THREE.BoxGeometry(0.34, 0.06, 0.2).translate(0, 0.03, 0), 3, 0x9a8f86], ...[-0.11, 0, 0.11].flatMap((x) => [-0.05, 0.05].map((z): [THREE.BufferGeometry, number] => [new THREE.SphereGeometry(0.046, 10, 8).scale(1, 1.25, 1).translate(x, 0.08, z), 1]))],
  melon: () => [[new THREE.SphereGeometry(0.21, 20, 14).translate(0, 0.21, 0), 1], ...[0, 1, 2, 3].map((k): [THREE.BufferGeometry, number, number] => [new THREE.TorusGeometry(0.2105, 0.012, 5, 28).rotateY((k * Math.PI) / 4).translate(0, 0.21, 0), 3, 0x1f5a2a])],
  orange: () => [[new THREE.SphereGeometry(0.09, 14, 10).translate(0, 0.09, 0), 1]],
  mints: () => [[new THREE.CylinderGeometry(0.15, 0.15, 0.27, 18).translate(0, 0.135, 0), 3, 0xbfeede], [new THREE.CylinderGeometry(0.155, 0.155, 0.12, 18).translate(0, 0.13, 0), 3, 0x2f9a78], [new THREE.CylinderGeometry(0.13, 0.13, 0.08, 18).translate(0, 0.31, 0), 3, 0xe64a3e]],
};
function rough(name: string): THREE.BufferGeometry {
  const out: Record<'position' | 'normal' | 'own' | 'band' | 'soft', number[]> = { position: [], normal: [], own: [], band: [], soft: [] }, index: number[] = [];
  for (const [g, band, own] of ROUGH[name]!()) {
    const at = out.band.length, c = new THREE.Color(own ?? 0xffffff);
    for (const k of ['position', 'normal'] as const) out[k].push(...(g.getAttribute(k).array as Float32Array));
    for (let i = g.getAttribute('position').count; i > 0; i--) { out.band.push(band); out.soft.push(1); out.own.push(c.r, c.g, c.b); }
    for (const i of g.index!.array) index.push(at + i);
  }
  const g = new THREE.BufferGeometry();
  for (const [k, v] of Object.entries(out)) g.setAttribute(k, new THREE.Float32BufferAttribute(v, k === 'band' || k === 'soft' ? 1 : 3));
  return g.setIndex(index);
}
export function chinaShape(name: string): THREE.BufferGeometry {
  if (ROUGH[name]) return rough(name);
  const out: Record<'position' | 'normal' | 'own' | 'band' | 'soft', number[]> = { position: [], normal: [], own: [], band: [], soft: [] }, index: number[] = [];
  for (const { geometry: g, look } of pieces(name)) {
    const at = out.band.length, n = g.getAttribute('position').count, c = g.getAttribute('color'), kind = { china: 0, paint: 1, gold: 2 }[look] ?? 3;
    for (const k of ['position', 'normal'] as const) out[k].push(...(g.getAttribute(k).array as Float32Array));
    for (let i = 0; i < n; i++) { out.band.push(kind); out.soft.push(kind < 3 ? c.getY(i) : 1); out.own.push(c.getX(i), c.getY(i), c.getZ(i)); }
    for (const i of g.index!.array) index.push(at + i);
  }
  const g = new THREE.BufferGeometry();
  for (const [k, v] of Object.entries(out)) g.setAttribute(k, new THREE.Float32BufferAttribute(v, k === 'band' || k === 'soft' ? 1 : 3));
  g.setIndex(index);
  return g;
}

export function chinaLook(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.13, envMapIntensity: 0.95 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float band; attribute float soft; attribute vec3 own; varying float vBand; varying float vSoft; varying vec3 vOwn;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBand = band; vSoft = soft; vOwn = own;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vBand; varying float vSoft; varying vec3 vOwn;')
      .replace('#include <color_fragment>', `vec3 tint = vec3(1.0);
        #ifdef USE_COLOR
          tint = vColor.rgb;
        #elif defined(USE_INSTANCING_COLOR)
          tint = vColor.rgb;
        #endif
        diffuseColor.rgb = (vBand < 0.5 ? vec3(0.93, 0.9, 0.85) : vBand < 1.5 ? tint : vBand < 2.5 ? vec3(1.0, 0.56, 0.12) : vOwn) * mix(1.0, vSoft, 0.85);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif (vBand > 1.5) roughnessFactor = vBand > 2.5 ? 0.6 : 0.25;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nif (vBand > 1.5 && vBand < 2.5) metalnessFactor = 0.55;');
  };
  return m;
}

/** The shop as shiny things see it: two tall windows, a warm lamp overhead and a dark floor. */
export function reflections(gl: THREE.WebGLRenderer): THREE.Texture {
  const room = new THREE.Scene();
  room.background = new THREE.Color(0x9a8672);
  const pane = (color: number, bright: number, w: number, h: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(bright), side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    room.add(m);
  };
  pane(0xfff2dc, 7, 2.6, 6, -7, 6, 5);
  pane(0xfff2dc, 7, 2.6, 6, -3.4, 6, 8);
  pane(0xffd9a0, 4, 4, 4, 1, 10, -1);
  pane(0xcfe4ff, 2.5, 5, 4, 9, 5, -2);
  pane(0x3a2114, 1, 30, 30, 0, -6, 0);
  const pm = new THREE.PMREMGenerator(gl), t = pm.fromScene(room, 0.02).texture;
  pm.dispose();
  return t;
}
