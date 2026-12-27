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

const isStone = (k: Kind) => k === 'stone' || k === 'hard' || k === 'ledge';
const LOOK: Record<Kind, { color: string; map: THREE.Texture; normal: THREE.Texture; bump: number; rough: number }> = {
  stone: { color: '#b3a897', map: tex.stone, normal: tex.stoneN, bump: 1.1, rough: 0.9 },
  hard: { color: '#77787c', map: tex.stone, normal: tex.stoneN, bump: 1.3, rough: 0.7 },
  ledge: { color: '#8b8071', map: tex.stone, normal: tex.stoneN, bump: 1.2, rough: 0.95 },
  wood: { color: '#f0ac6c', map: tex.wood, normal: tex.woodN, bump: 1, rough: 0.72 },
  post: { color: '#ffb877', map: tex.wood, normal: tex.woodN, bump: 1, rough: 0.72 },
  beam: { color: '#c98a58', map: tex.wood, normal: tex.woodN, bump: 1, rough: 0.7 },
};

/** One material per kind. Each block brings its own cracks and its own patch of the picture. */
function surface(kind: Kind) {
  const l = LOOK[kind],
    hard = isStone(kind);
  const m = new THREE.MeshStandardMaterial({
    map: l.map,
    normalMap: l.normal,
    normalScale: new THREE.Vector2(l.bump, l.bump),
    roughness: l.rough,
  });
  m.onBeforeCompile = (s) => {
    s.uniforms.uCrackMap = { value: crackMap };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aFace;\nattribute vec3 aOwn;\nvarying vec2 vFace;\nvarying float vCracks;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvFace = aFace;\nvCracks = aOwn.x;\nvMapUv += aOwn.yz;\nvNormalMapUv += aOwn.yz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uCrackMap;\nvarying vec2 vFace;\nvarying float vCracks;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float from = 1.0 - min(vCracks, 0.93);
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

function shape(b: Block) {
  const variant = 0,
    hard = isStone(b.kind),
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
  return g;
}

export const iron = new THREE.MeshStandardMaterial({ color: '#6d6a68', roughness: 0.45, metalness: 0.85 });

/** Iron bands: where they sit on a block, and their size. */
function bands(b: Block): [number, number, number, number, number][] {
  if (b.kind === 'beam') return [-0.47, -0.2, 0.2, 0.47].map((x) => [x * b.w, 0, 0.16, b.h + 0.05, DEPTH + 0.06]);
  if (b.kind === 'post') return [-0.3, 0.3].map((y) => [0, y * b.h, b.w + 0.04, 0.07, 0.45]);
  if (b.kind === 'hard') return [-0.36, 0.36].map((x) => [x * b.w, 0, 0.09, b.h - 0.005, DEPTH + 0.05]);
  return [];
}

/** Every block of a level, drawn in a handful of batches. */
export class Blocks {
  group = new THREE.Group();
  private sets: { mesh: THREE.InstancedMesh; own: THREE.InstancedBufferAttribute; list: Block[] }[] = [];
  private iron: THREE.InstancedMesh;
  private straps: { b: Block; at: [number, number, number, number, number] }[] = [];
  private one = new THREE.Object3D();
  private child = new THREE.Matrix4();
  private m = new THREE.Matrix4();
  private none = new THREE.Matrix4().makeScale(0, 0, 0);

  constructor(blocks: Block[]) {
    const kinds = new Map<string, Block[]>();
    for (const b of blocks) {
      const key = `${b.kind} ${b.w} ${b.h}`;
      kinds.set(key, [...(kinds.get(key) ?? []), b]);
      for (const at of bands(b)) this.straps.push({ b, at });
    }
    for (const list of kinds.values()) {
      const g = shape(list[0]),
        own = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 3), 3),
        mesh = new THREE.InstancedMesh(g, surface(list[0].kind), list.length);
      g.setAttribute('aOwn', own);
      list.forEach((b, i) => {
        own.setXYZ(i, 0, noise(b.id * 3 + 1), noise(b.id * 3 + 2));
        mesh.setColorAt(i, new THREE.Color(b.tint ?? LOOK[b.kind].color).multiplyScalar(0.8 + noise(b.id + 5) * 0.38));
      });
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.sets.push({ mesh, own, list });
    }
    this.iron = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), iron, Math.max(1, this.straps.length));
    this.iron.castShadow = this.iron.receiveShadow = true;
    this.iron.frustumCulled = false;
    this.group.add(this.iron);
  }
  /** `look` gives each block its trembling (x, y, turn) and its cracks. */
  draw(look: (b: Block) => { x: number; y: number; a: number; cracks: number }) {
    const where = new Map<Block, THREE.Matrix4>();
    for (const s of this.sets) {
      s.list.forEach((b, i) => {
        if (b.state === 'gone') return s.mesh.setMatrixAt(i, this.none);
        const l = look(b);
        this.one.position.set(b.x + l.x, b.y + l.y, 0);
        this.one.rotation.z = b.a + l.a;
        this.one.updateMatrix();
        s.mesh.setMatrixAt(i, this.one.matrix);
        s.own.setX(i, l.cracks);
        if (bandsOn(b.kind)) where.set(b, this.one.matrix.clone());
      });
      s.mesh.instanceMatrix.needsUpdate = s.own.needsUpdate = true;
    }
    this.straps.forEach(({ b, at }, i) => {
      const base = where.get(b);
      if (!base) return this.iron.setMatrixAt(i, this.none);
      this.child.makeScale(at[2], at[3], at[4]).setPosition(at[0], at[1], 0);
      this.iron.setMatrixAt(i, this.m.multiplyMatrices(base, this.child));
    });
    this.iron.instanceMatrix.needsUpdate = true;
  }
  dispose() {
    for (const s of this.sets) {
      s.mesh.geometry.dispose();
      (s.mesh.material as THREE.Material).dispose();
      s.mesh.dispose();
    }
    this.iron.geometry.dispose();
    this.iron.dispose();
  }
}
const bandsOn = (k: Kind) => k === 'beam' || k === 'post' || k === 'hard';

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
