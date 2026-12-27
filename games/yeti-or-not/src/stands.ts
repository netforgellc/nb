// The people along the ski jump, on terraces of snow and planks. Only for looks. There are over a thousand, so the
// graphics card moves them: each one only has a place, some colors and a character, and those never change.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { shapes } from './models';
import { rng } from './mountain';

const ROWS = 4;
const [DEEP, RISE, FIRST] = [1.25, 0.6, 14.45];
/** Metres of hill in one batch, and how far from the middle of the picture a batch is still drawn. */
const PIECE = 32;
const FAR = 66;
/** What they come as, what they hold, and out of how many. */
const KINDS: [body: string, holds: string | null, many: number][] = [
  ['puffer', null, 28], ['long', null, 22], ['parka', null, 20], ['kid', null, 9], ['puffer', 'flag', 7], ['kid', 'finger', 6], ['long', 'bell', 8],
];
/** Coat, hat and scarf that go together. */
const OUTFITS = [
  [0xe8433a, 0xfff1d6, 0x2f4a8a], [0x2f6fd0, 0xffc93c, 0xfff1d6], [0xffb52e, 0x2f4a8a, 0xe8433a], [0x18a89e, 0xff7a59, 0xfff1d6], [0x7a4fc0, 0x6fe0d2, 0xffd76a],
  [0xf0719f, 0xfff1d6, 0x7a3f8f], [0x5fae3c, 0xffe07a, 0x7a4326], [0x33416e, 0xe8433a, 0xffc93c], [0xf2ead8, 0x18a89e, 0xe8433a], [0xc23a5b, 0x2b2f4e, 0xf7b7c5], [0x8a5a36, 0x5fae3c, 0xffe2b0], [0x4fb4e6, 0xf0719f, 0xffffff],
];
const SKINS = [0xffd9b8, 0xf6c49b, 0xdb9c6c, 0xb0713f, 0x7d4a2a];
const HAIRS = [0x2a1a14, 0x5a3018, 0x8e4a1f, 0xd9a14a, 0xb5441e, 0xc9c6c2];
const TROUSERS = [0x27304f, 0x3c3f4a, 0x4a3426, 0x2c4a52, 0x54308c];

/** The pure colors in the models, as red + 2 green + 4 blue, and which color of a fan each stands for. */
const PIECES = { coat: 1, trim: 2, skin: 4, pants: 3, hair: 6, hat: 5 } as const;

/** A model with its colors turned into pieces of clothing. `side` is 1 or -1 on an arm. */
function cloth(name: string, side: number): THREE.BufferGeometry {
  const g = shapes(name)[0].geometry.clone();
  const c = g.attributes.color;
  const key = new Float32Array(c.count * 3);
  for (let i = 0; i < c.count; i++) {
    const rgb = [c.getX(i), c.getY(i), c.getZ(i)];
    const most = Math.max(...rgb);
    key.set([rgb.reduce((sum, v, k) => sum + (v > most * 0.5 ? 2 ** k : 0), 0), most, side], i * 3);
  }
  g.deleteAttribute('color');
  g.setAttribute('aKey', new THREE.BufferAttribute(key, 3));
  return g;
}

/** One fan with both arms up, in the given coat, hat and scarf, as a plain shape. */
export function fanShape(body: string, [coat, hat, trim]: number[]): THREE.BufferGeometry {
  const wear: Record<number, number> = { [PIECES.coat]: coat, [PIECES.hat]: hat, [PIECES.trim]: trim, [PIECES.skin]: SKINS[1], [PIECES.pants]: TROUSERS[0], [PIECES.hair]: HAIRS[1] };
  const g = mergeGeometries([cloth(`fan_${body}`, 0), ...[-1, 1].map((s) => cloth('fan_arm', s).rotateZ(s * 2.65).translate(s * 0.255, 1.03, 0))]);
  const key = g.attributes.aKey;
  const c = new THREE.Color();
  const all: number[] = [];
  for (let i = 0; i < key.count; i++) all.push(...c.set(wear[key.getX(i)] ?? 0xffffff).multiplyScalar(key.getY(i)).toArray());
  g.deleteAttribute('aKey');
  g.setAttribute('color', new THREE.Float32BufferAttribute(all, 3));
  return g;
}

const HEAD = /* glsl */ `
  uniform float uTime, uBuzz; uniform vec2 uStar;
  attribute vec3 aKey; attribute vec3 aWho;
  attribute vec3 aCoat, aTrim, aSkin, aPants, aHair, aHat;
  varying vec3 vCloth;
  vec3 turnX(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z); }
  vec3 turnY(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x); }
  vec3 turnZ(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c * p.x - s * p.y, s * p.x + c * p.y, p.z); }
  float fanGo, fanBeat, fanUp, fanClap, fanYaw;
  void fanMood() {
    fanGo = clamp(uBuzz * 1.6 - aWho.y * .6, 0., 1.);
    fanBeat = uTime * (5. + aWho.y * 3.) + aWho.x;
    fanUp = smoothstep(.3, .7, fanGo);
    if (aKey.z > 0.) fanUp = max(fanUp, aWho.z);
    fanClap = (1. - fanUp) * smoothstep(.02, .2, fanGo);
    // Everyone follows you with their eyes, as far as is comfortable.
    vec2 to = uStar - vec2(instanceMatrix[3].x, instanceMatrix[3].z);
    fanYaw = -1.5708 + clamp(atan(to.x, to.y) + 1.5708, -1.1, 1.1) * .75 + sin(uTime * 1.1 + aWho.x) * .1;
  }
  vec3 fanArm(vec3 p) {
    float s = aKey.z;
    p = turnX(p, -1.35 * fanClap - .1);
    p = turnY(p, -s * fanClap * (.3 + .28 * sin(fanBeat * 2.2)));
    return turnZ(p, s * mix(.2 * (1. - fanClap), 2.65 + .3 * sin(fanBeat * 1.4 + s), fanUp));
  }
  vec3 fanBody(vec3 p) { return turnY(turnZ(p, sin(fanBeat * .5) * (.03 + .07 * fanGo)), fanYaw); }
`;

interface Fan { at: THREE.Vector3; size: number; own: number[]; wear: number[]; dim: number }

export class Stands {
  private pieces: { z: number; meshes: THREE.InstancedMesh[] }[] = [];
  private mood = { uTime: { value: 0 }, uBuzz: { value: 0 }, uStar: { value: new THREE.Vector2() } };

  /** From `from` to `to` metres down the hill, further back for 6.5 m on either side of `gap`. */
  constructor(private scene: THREE.Scene, private land: (x: number, z: number) => number, from: number, to: number, gap: number) {
    const [a, b] = [gap - 6.5, gap + 6.5];
    this.terrace(from, a, 0);
    this.terrace(a, b, 5.4);
    this.terrace(b, to, 0);
    this.fill(from, to, (z) => (z > a && z < b ? 5.4 : 0));
  }

  private floor(row: number, z: number, back: number): number {
    return this.land(FIRST + back, z) + 0.32 + row * RISE;
  }

  /** Steps of trodden snow, held up by planks. */
  private terrace(from: number, to: number, back: number): void {
    const [p, c, index]: number[][] = [[], [], []];
    const [snow, trodden, plank, dark] = [0xe9f1ff, 0xa9bbe4, 0x9a6238, 0x5d3820].map((h) => new THREE.Color(h));
    const n = Math.max(1, Math.round((to - from) / 4));
    /** A strip along the hill between two lines, each given by how far back and how high. */
    const strip = (line: (z: number) => [number, number][], shade: THREE.Color[]) => {
      const start = p.length / 3;
      const wide = shade.length;
      for (let i = 0; i <= n; i++) {
        const z = from + ((to - from) * i) / n;
        line(z).forEach(([x, y], k) => {
          p.push(x, y, z);
          c.push(...shade[k].toArray());
        });
      }
      for (let i = 0; i < n; i++) for (let k = 0; k < wide - 1; k++) {
        const o = start + i * wide + k;
        index.push(o, o + wide, o + 1, o + 1, o + wide, o + wide + 1);
      }
    };
    for (let row = 0; row < ROWS; row++) {
      const x = FIRST + back + row * DEEP;
      strip((z) => { const y = this.floor(row, z, back); return [[x, y - (row ? RISE : 0.9)], [x, y - 0.03]]; }, [dark, plank]);
      strip((z) => { const y = this.floor(row, z, back); return [[x, y - 0.03], [x - 0.06, y], [x + 0.25, y], [x + 0.62, y], [x + 1, y], [x + DEEP, y]]; }, [plank, snow, snow, trodden, trodden, trodden]);
    }
    // Down to the ground behind the last row, and at both ends
    const end = FIRST + back + ROWS * DEEP;
    strip((z) => [[end, this.floor(ROWS - 1, z, back)], [end + 1.6, this.land(end + 1.6, z) - 0.2]], [snow, snow]);
    for (const z of [from, to]) for (let row = 0; row < ROWS; row++) {
      const [x, y, o] = [FIRST + back + row * DEEP, this.floor(row, z, back), p.length / 3];
      p.push(x, y - 3, z, x + DEEP, y - 3, z, x, y, z, x + DEEP, y, z);
      for (const k of [dark, dark, plank, plank]) c.push(...k.toArray());
      index.push(o, o + 1, o + 2, o + 2, o + 1, o + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    this.scene.add(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  }

  private fill(from: number, to: number, back: (z: number) => number): void {
    const random = rng(11);
    const pick = <T>(of: T[]): T => of[Math.floor(random() * of.length)];
    const look = this.look();
    const arms = [-1, 1].map((s) => cloth('fan_arm', s));
    const bodies = KINDS.map(([body, holds]) => mergeGeometries([cloth(`fan_${body}`, 0), ...arms, ...(holds ? [cloth(`fan_${holds}`, 1)] : [])]));
    const all = KINDS.reduce((sum, k) => sum + k[2], 0);
    for (let z0 = from; z0 < to; z0 += PIECE) {
      const here = KINDS.map((): Fan[] => []);
      const until = Math.min(z0 + PIECE, to - 0.6);
      for (let row = 0; row < ROWS; row++)
        for (let z = z0 + 0.5 + (row % 2) * 0.4; z < until; z += 0.78 + random() * 0.3) {
          if (random() < 0.09) continue;
          let n = random() * all;
          const kind = KINDS.findIndex((k) => (n -= k[2]) < 0);
          const small = KINDS[kind][0] === 'kid';
          const outfit = pick(OUTFITS);
          here[kind].push({
            at: new THREE.Vector3(FIRST + back(z) + row * DEEP + 0.45 + random() * 0.4, this.floor(row, z, back(z)), z),
            size: small ? 0.74 + random() * 0.12 : 0.98 + random() * 0.18,
            own: [random() * 6.28, random(), KINDS[kind][1] ? 1 : 0],
            wear: [outfit[0], outfit[2], pick(SKINS), pick(TROUSERS), pick(HAIRS), outfit[1]],
            dim: 1 - row * 0.07, // the light doesn't reach the back so well
          });
        }
      const meshes = here.flatMap((fans, kind) => {
        if (!fans.length) return [];
        const g = bodies[kind].clone();
        const own = (name: string, values: number[]) => g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(values), 3));
        own('aWho', fans.flatMap((f) => f.own));
        ['aCoat', 'aTrim', 'aSkin', 'aPants', 'aHair', 'aHat'].forEach((name, k) => own(name, fans.flatMap((f) => new THREE.Color(f.wear[k]).multiplyScalar(f.dim).toArray())));
        const m = new THREE.InstancedMesh(g, look, fans.length);
        const M = new THREE.Matrix4();
        fans.forEach((f, i) => m.setMatrixAt(i, M.makeScale(f.size, f.size, f.size).setPosition(f.at)));
        m.computeBoundingSphere();
        m.boundingSphere!.radius += 1.5; // for arms, flags and hops
        this.scene.add(m);
        return [m];
      });
      this.pieces.push({ z: z0 + PIECE / 2, meshes });
    }
  }

  private look(): THREE.Material {
    const m = new THREE.MeshLambertMaterial();
    const { coat, trim, skin, pants, hair, hat } = PIECES;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.mood);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>\n${HEAD}`)
        .replace('#include <beginnormal_vertex>', `
          fanMood();
          vec3 objectNormal = fanBody(aKey.z == 0. ? normal : fanArm(normal));
          int piece = int(aKey.x + .5);
          vCloth = 1.3 * aKey.y * (piece == ${coat} ? aCoat : piece == ${trim} ? aTrim : piece == ${skin} ? aSkin : piece == ${pants} ? aPants : piece == ${hair} ? aHair : piece == ${hat} ? aHat : vec3(1.));`)
        .replace('#include <begin_vertex>', `
          vec3 shoulder = vec3(aKey.z * .255, 1.03, 0.);
          vec3 transformed = fanBody(aKey.z == 0. ? position : fanArm(position) + shoulder);
          transformed.y += abs(sin(fanBeat)) * .32 * fanGo;`);
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vCloth;')
        .replace('#include <color_fragment>', 'diffuseColor.rgb *= vCloth;');
    };
    return m;
  }

  /** `buzz` is how excited they are, `focus` how far down the picture is, and `star` who they watch, across and down. */
  step(time: number, buzz: number, focus: number, star: [number, number]): void {
    this.mood.uTime.value = time;
    this.mood.uBuzz.value = buzz;
    this.mood.uStar.value.set(...star);
    for (const p of this.pieces) for (const m of p.meshes) m.visible = Math.abs(p.z - focus - 6) < FAR;
  }
}
