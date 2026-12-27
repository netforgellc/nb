// The shapes and surfaces: blocks with cracks that grow, chain links, broken pieces.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Block, Kind } from './structure';

/** The same "random" number every time for the same input. */
export const noise = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export const DEPTH = 1;

const loader = new THREE.TextureLoader();
export const loading: Promise<unknown>[] = [];
export function texture(name: string, color = true) {
  let done = () => {};
  loading.push(new Promise<void>((r) => (done = r)));
  const t = loader.load(`${import.meta.env.BASE_URL}tex/${name}.jpg`, done, undefined, done);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
export const tex = {
  stone: texture('stone'),
  stoneN: texture('stone_n', false),
  wood: texture('wood'),
  woodN: texture('wood_n', false),
  wall: texture('wall'),
  wallN: texture('wall_n', false),
};

/** Branching cracks. The brighter a spot, the earlier it cracks. */
const crackMap = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, 256, 256);
  g.globalCompositeOperation = 'lighten';
  let seed = 3;
  const roll = () => noise(seed++);
  const grow = (x: number, y: number, a: number, age: number, wide: number) => {
    for (let i = 0; i < 26 && age < 0.97; i++) {
      a += (roll() - 0.5) * 1.1;
      const nx = x + Math.cos(a) * 9,
        ny = y + Math.sin(a) * 9,
        v = Math.round(255 * (1 - age));
      g.strokeStyle = `rgb(${v},${v},${v})`;
      g.lineWidth = Math.max(5, wide * (1 - age));
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(nx, ny);
      g.stroke();
      [x, y] = [nx, ny];
      age += 0.03;
      if (roll() < 0.13) grow(x, y, a + (roll() < 0.5 ? 1 : -1) * (0.5 + roll()), age + 0.05, wide * 0.8);
    }
  };
  for (const [x, y, a, age] of [[20, 0, 1.2, 0.04], [256, 90, 2.9, 0.12], [120, 256, -1.4, 0.28], [0, 190, 0.2, 0.42], [200, 0, 1.9, 0.5]])
    grow(x, y, a, age, 15);
  const t = new THREE.CanvasTexture(c);
  // Blocks are small on screen: averaging would wash the thin lines away
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  return t;
})();

const LOOK: Record<Kind, { color: string; map: THREE.Texture; normal: THREE.Texture; bump: number; rough: number }> = {
  stone: { color: '#b3a897', map: tex.stone, normal: tex.stoneN, bump: 1.1, rough: 0.9 },
  ledge: { color: '#8b8071', map: tex.stone, normal: tex.stoneN, bump: 1.2, rough: 0.95 },
  wood: { color: '#f0ac6c', map: tex.wood, normal: tex.woodN, bump: 1, rough: 0.72 },
  post: { color: '#ffb877', map: tex.wood, normal: tex.woodN, bump: 1, rough: 0.72 },
  beam: { color: '#c98a58', map: tex.wood, normal: tex.woodN, bump: 1, rough: 0.7 },
};

export interface Cracks {
  value: number;
}
/** Every block has its own cracks, but all share one shader. */
function surface(kind: Kind, id: number, cracks: Cracks) {
  const l = LOOK[kind],
    hard = kind === 'stone' || kind === 'ledge';
  const m = new THREE.MeshStandardMaterial({
    map: l.map,
    normalMap: l.normal,
    normalScale: new THREE.Vector2(l.bump, l.bump),
    roughness: l.rough,
    color: new THREE.Color(l.color).multiplyScalar(0.86 + noise(id + 5) * 0.3),
  });
  m.onBeforeCompile = (s) => {
    s.uniforms.uCracks = cracks;
    s.uniforms.uCrackMap = { value: crackMap };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aFace;\nvarying vec2 vFace;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvFace = aFace;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uCracks;\nuniform sampler2D uCrackMap;\nvarying vec2 vFace;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float from = 1.0 - min(uCracks, 0.93);
        ${hard ? '' : '// Wood splits along the grain, with pale edges'}
        float early = texture2D(uCrackMap, ${hard ? 'vFace' : '(vFace - 0.5) * vec2(0.42, 1.25) + 0.62'}).r;
        float open = smoothstep(from, from + 0.08, early);
        vec3 deep = ${hard ? 'vec3(0.012, 0.009, 0.007)' : 'mix(vec3(0.4, 0.21, 0.09), vec3(0.012, 0.006, 0.003), smoothstep(from + 0.02, from + 0.14, early))'};
        diffuseColor.rgb = mix(diffuseColor.rgb, deep, open * 0.94);`,
      );
  };
  m.customProgramCacheKey = () => (hard ? 'cracks' : 'splits');
  return m;
}

const shapes = new Map<string, THREE.BufferGeometry>();
function shape(b: Block) {
  const variant = b.id % 3,
    key = `${b.w} ${b.h} ${b.kind} ${variant}`;
  const had = shapes.get(key);
  if (had) return had;
  const hard = b.kind === 'stone' || b.kind === 'ledge',
    g = new RoundedBoxGeometry(b.w - 0.03, b.h - 0.02, b.kind === 'post' ? 0.4 : DEPTH, 2, hard ? 0.05 : 0.03);
  const p = g.attributes.position,
    n = g.attributes.normal,
    uv = g.attributes.uv,
    face = new Float32Array(p.count * 2),
    long = b.w > 2;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    if (hard) {
      // Chipped corners: the same nudge for every point in the same place
      const k = Math.round(x * 50) * 7 + Math.round(y * 50) * 131 + Math.round(z * 50) * 1013 + variant * 17;
      x -= Math.sign(x) * noise(k) * 0.045;
      y -= Math.sign(y) * noise(k + 1) * 0.03;
      z -= Math.sign(z) * noise(k + 2) * 0.05;
      p.setXYZ(i, x, y, z);
    }
    const ax = Math.abs(n.getX(i)),
      ay = Math.abs(n.getY(i)),
      az = Math.abs(n.getZ(i));
    const [u, v] = az >= ax && az >= ay ? [x, y] : ax > ay ? [z, y] : [x, z];
    // Wood grain runs up the picture, so lay it along the block
    const grain = !hard && b.kind !== 'post';
    uv.setXY(i, (grain ? v : u) / 1.7 + variant * 0.31, (grain ? u : v) / (hard ? 1.7 : 2.4) + variant * 0.47);
    face[i * 2] = long ? u / 1.6 + 0.5 : u / Math.max(b.w, 0.6) + 0.5;
    face[i * 2 + 1] = v / Math.max(b.h, 0.6) + 0.5;
  }
  g.setAttribute('aFace', new THREE.BufferAttribute(face, 2));
  if (hard) g.computeVertexNormals();
  shapes.set(key, g);
  return g;
}

export const iron = new THREE.MeshStandardMaterial({ color: '#6d6a68', roughness: 0.45, metalness: 0.85 });

export function blockMesh(b: Block) {
  const cracks: Cracks = { value: 0 };
  const m = new THREE.Mesh(shape(b), surface(b.kind, b.id, cracks));
  m.castShadow = m.receiveShadow = true;
  const band = (x: number, y: number, w: number, h: number, d: number) => {
    const o = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 1, 0.015), iron);
    o.position.set(x, y, 0);
    o.castShadow = o.receiveShadow = true;
    m.add(o);
  };
  if (b.kind === 'beam') for (const x of [-0.47, -0.2, 0.2, 0.47]) band(x * b.w, 0, 0.16, b.h + 0.05, DEPTH + 0.06);
  if (b.kind === 'post') for (const y of [-0.3, 0.3]) band(0, y * b.h, b.w + 0.04, 0.07, 0.45);
  return { mesh: m, cracks };
}

/** One link of a chain, longer than it is wide, standing up. */
export const linkShape = (() => {
  const curve = new THREE.CatmullRomCurve3(
    [[0.07, 0.07], [0, 0.13], [-0.07, 0.07], [-0.07, -0.07], [0, -0.13], [0.07, -0.07]].map(([x, y]) => new THREE.Vector3(x, y, 0)),
    true,
  );
  return new THREE.TubeGeometry(curve, 18, 0.03, 6, true);
})();

/** A rough lump of stone. */
export const lumpShape = (() => {
  const g = new THREE.IcosahedronGeometry(1, 1),
    p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = Math.round(p.getX(i) * 9) + Math.round(p.getY(i) * 9) * 31 + Math.round(p.getZ(i) * 9) * 977,
      r = 0.62 + noise(k) * 0.55;
    p.setXYZ(i, p.getX(i) * r, p.getY(i) * r * 0.8, p.getZ(i) * r);
  }
  g.computeVertexNormals();
  return g;
})();
/** A splinter: long, thin and pointed at one end. */
export const splinterShape = (() => {
  const g = new THREE.BoxGeometry(2.6, 0.34, 0.42, 3, 1, 1),
    p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      thin = x > 1 ? 0.12 : x < -1 ? 0.5 : 1;
    p.setXYZ(i, x + (noise(i) - 0.5) * 0.3, p.getY(i) * thin, p.getZ(i) * thin);
  }
  g.computeVertexNormals();
  return g;
})();
