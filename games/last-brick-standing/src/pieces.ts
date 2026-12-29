// The shapes and surfaces: blocks with cracks that grow, chain links, broken pieces.
import * as THREE from 'three';
import { file } from './files';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Block, Kind, Power } from './structure';

/** The same "random" number every time for the same input. */
export const noise = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export const DEPTH = 1;

const loader = new THREE.TextureLoader();
export const loading: Promise<unknown>[] = [];
export function texture(name: string, color = true, type = 'jpg') {
  let done = () => {},
    failed: (e: unknown) => void = () => {};
  loading.push(new Promise<void>((r, no) => ((done = r), (failed = no))));
  const t = loader.load(file(`tex/${name}.${type}`), done, undefined, failed);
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
  boards: texture('boards'),
  boardsN: texture('boards_n', false),
  bark: texture('bark'),
  barkN: texture('bark_n', false),
  cave: texture('cave'),
  brick: texture('brick'),
  brickN: texture('brick_n', false),
  rust: texture('rust'),
  rustN: texture('rust_n', false),
  tread: texture('tread'),
  treadN: texture('tread_n', false),
  caveN: texture('cave_n', false),
  ice: texture('ice'),
  iceN: texture('ice_n', false),
  plants: texture('plants', true, 'webp'),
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
const LOOK: Record<Kind, { color: string; map: THREE.Texture; normal: THREE.Texture; bump: number; rough: number; extra?: THREE.MeshStandardMaterialParameters }> = {
  glass: { color: '#a8ece6', map: tex.stone, normal: tex.stoneN, bump: 0.015, rough: 0.05, extra: { transparent: true, opacity: 0.6, envMapIntensity: 5 } },
  ice: { color: '#c4e8ff', map: tex.ice, normal: tex.iceN, bump: 0.5, rough: 0.14, extra: { envMapIntensity: 2.6, emissive: '#12507f' } },
  steel: { color: '#5d6b7a', map: tex.stone, normal: tex.stoneN, bump: 0.05, rough: 0.36, extra: { metalness: 0.8, envMapIntensity: 3 } },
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
    plain = kind !== 'wood' && kind !== 'post' && kind !== 'beam';
  const m = new THREE.MeshStandardMaterial({
    map: l.map,
    normalMap: l.normal,
    normalScale: new THREE.Vector2(l.bump, l.bump),
    roughness: l.rough,
    ...l.extra,
  });
  m.onBeforeCompile = (s) => {
    s.uniforms.uCrackMap = { value: crackMap };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aFace;\nattribute vec4 aOwn;\nvarying vec2 vFace;\nvarying float vCracks;\nvarying float vBurn;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvFace = aFace;\nvCracks = aOwn.x;\nvBurn = aOwn.w;\nvMapUv += aOwn.yz;\nvNormalMapUv += aOwn.yz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uCrackMap;\nvarying vec2 vFace;\nvarying float vCracks;\nvarying float vBurn;\nvec3 gGlow = vec3(0.0);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(2.6, 0.62, 0.07) * vBurn + gGlow;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float from = 1.0 - min(vCracks, 0.93);
        ${plain ? '' : '// Wood splits along the grain, with pale edges'}
        float early = texture2D(uCrackMap, ${plain ? 'vFace' : '(vFace - 0.5) * vec2(0.42, 1.25) + 0.62'}).r;
        float open = smoothstep(from, from + 0.08, early);
        vec3 deep = ${kind === 'ice' ? 'vec3(0.95, 1.0, 1.0)' : plain ? 'vec3(0.012, 0.009, 0.007)' : 'mix(vec3(0.4, 0.21, 0.09), vec3(0.012, 0.006, 0.003), smoothstep(from + 0.02, from + 0.14, early))'};
        ${
          kind === 'glass'
            ? `// Its own color all through, polished edges, and two streaks of reflected sky
        vec3 own = vColor.rgb;
        vec2 e = abs(vFace - 0.5) - vec2(0.478, 0.35);
        float rim = smoothstep(-0.075, -0.02, max(e.x, e.y));
        float s = vFace.x + vFace.y * 0.8;
        float shine = smoothstep(0.02, 0.0, abs(s - 0.62) - 0.07) + 0.6 * smoothstep(0.02, 0.0, abs(s - 0.86) - 0.025);
        diffuseColor.rgb = mix(own * 0.85, own * 0.5 + 0.5, clamp(rim * 0.7 + shine * 0.3, 0.0, 1.0));
        diffuseColor.a = clamp(opacity + rim * 0.4 + shine * 0.12, 0.0, 1.0);
        gGlow = own * own * (0.16 + rim * 0.14);`
            : ''
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, deep, open * 0.94);`,
      );
  };
  m.customProgramCacheKey = () => (kind === 'ice' || kind === 'glass' ? kind : plain ? 'cracks' : 'splits');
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
    const grain = b.kind === 'wood' || b.kind === 'beam';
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
  // A forge hammer: a thick face, and two straps
  if (b.part === 'hammer') return [[0, -b.h * 0.43, b.w + 0.1, 0.16, DEPTH + 0.12], ...[-0.27, 0.27].map((x): [number, number, number, number, number] => [x * b.w, 0.06, 0.13, b.h - 0.06, DEPTH + 0.07]), [0, b.h / 2, 0.42, 0.14, 0.42]];
  if (b.kind === 'beam') return [-0.47, -0.2, 0.2, 0.47].map((x) => [x * b.w, 0, 0.16, b.h + 0.05, DEPTH + 0.06]);
  if (b.kind === 'post') return [-0.3, 0.3].map((y) => [0, y * b.h, b.w + 0.04, 0.07, 0.45]);
  if (b.kind === 'hard') return [-0.36, 0.36].map((x) => [x * b.w, 0, 0.09, b.h - 0.005, DEPTH + 0.05]);
  // Rivets in the corners
  if (b.kind === 'steel') return [-1, 1].flatMap((x) => [-1, 1].map((y): [number, number, number, number, number] => [x * (b.w / 2 - 0.09), y * (b.h / 2 - 0.09), 0.07, 0.07, DEPTH + 0.05]));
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
      if (b.part && b.part !== 'leg' && b.part !== 'rime' && b.part !== 'hammer' && b.part !== 'jacket') continue; // a boss draws its own parts
      const key = `${b.kind} ${b.w} ${b.h}`;
      kinds.set(key, [...(kinds.get(key) ?? []), b]);
      for (const at of bands(b)) this.straps.push({ b, at });
    }
    for (const list of kinds.values()) {
      const g = shape(list[0]),
        own = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 4), 4),
        mesh = new THREE.InstancedMesh(g, surface(list[0].kind), list.length);
      g.setAttribute('aOwn', own);
      list.forEach((b, i) => {
        own.setXYZW(i, 0, noise(b.id * 3 + 1), noise(b.id * 3 + 2), 0);
        mesh.setColorAt(i, new THREE.Color(b.tint ?? LOOK[b.kind].color).multiplyScalar(0.8 + noise(b.id + 5) * 0.38));
      });
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.sets.push({ mesh, own, list });
    }
    this.iron = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), iron, Math.max(1, this.straps.length));
    this.iron.count = this.straps.length;
    this.iron.castShadow = this.iron.receiveShadow = true;
    this.iron.frustumCulled = false;
    this.group.add(this.iron);
  }
  /** `look` gives each block its trembling (x, y, turn) and its cracks. */
  draw(look: (b: Block) => { x: number; y: number; a: number; cracks: number; burn: number }) {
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
        s.own.setW(i, l.burn);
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
const bandsOn = (k: Kind) => k === 'beam' || k === 'post' || k === 'hard' || k === 'steel';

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
/** A shard of glass or ice: flat, with sharp corners. */
export const shardShape = (() => {
  const g = new THREE.BufferGeometry(),
    p = [[-1, -0.5], [0.9, -0.8], [0.25, 1.1]],
    at: number[] = [];
  for (const z of [-0.09, 0.09]) for (const q of z < 0 ? [2, 1, 0] : [0, 1, 2]) at.push(p[q][0], p[q][1], z);
  for (let i = 0; i < 3; i++) {
    const [a, b] = [p[i], p[(i + 1) % 3]];
    at.push(a[0], a[1], -0.09, b[0], b[1], -0.09, b[0], b[1], 0.09, a[0], a[1], -0.09, b[0], b[1], 0.09, a[0], a[1], 0.09);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((at.length / 3) * 2), 2));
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

export const POWER: Record<Power, { name: string; color: string }> = {
  plough: { name: 'Wrecking ball', color: '#9fb0c4' },
  fire: { name: 'Fire ball', color: '#ff6a2a' },
  three: { name: 'Three balls', color: '#ffd23f' },
  blast: { name: 'Explosive shots', color: '#ff4f6d' },
  magnet: { name: 'Magnet', color: '#5fd0ff' },
};
/** The sign of a power-up: each has its own shape as well as its own color. */
export function sign(p: Power, size = 128) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.scale(size / 128, size / 128);
  g.fillStyle = '#17120e';
  g.beginPath();
  g.arc(64, 64, 60, 0, 7);
  g.fill();
  g.strokeStyle = g.fillStyle = POWER[p].color;
  g.lineWidth = 8;
  g.beginPath();
  g.arc(64, 64, 55, 0, 7);
  g.stroke();
  g.lineCap = g.lineJoin = 'round';
  const dot = (x: number, y: number, r: number) => {
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
  };
  if (p === 'plough') {
    dot(64, 46, 21);
    g.lineWidth = 9;
    for (const x of [44, 64, 84]) {
      g.beginPath();
      g.moveTo(x, x === 64 ? 78 : 70);
      g.lineTo(x, x === 64 ? 102 : 92);
      g.stroke();
    }
  } else if (p === 'fire') {
    g.beginPath();
    g.moveTo(66, 20);
    g.bezierCurveTo(70, 44, 98, 52, 94, 78);
    g.bezierCurveTo(90, 104, 38, 106, 34, 78);
    g.bezierCurveTo(32, 62, 46, 58, 48, 42);
    g.bezierCurveTo(56, 48, 58, 54, 58, 60);
    g.bezierCurveTo(66, 50, 66, 36, 66, 20);
    g.fill();
  } else if (p === 'three') {
    dot(64, 42, 16);
    dot(42, 80, 16);
    dot(86, 80, 16);
  } else if (p === 'blast') {
    g.beginPath();
    for (let i = 0; i < 16; i++) {
      const r = i % 2 ? 18 : 42,
        a = (i / 16) * Math.PI * 2;
      g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r);
    }
    g.fill();
  } else {
    g.lineWidth = 18;
    g.lineCap = 'butt';
    g.beginPath();
    g.moveTo(40, 34);
    g.lineTo(40, 68);
    g.arc(64, 68, 24, Math.PI, 0, true);
    g.lineTo(88, 34);
    g.stroke();
    g.fillStyle = '#f4f7fa';
    g.fillRect(31, 28, 18, 14);
    g.fillRect(79, 28, 18, 14);
  }
  return c;
}
