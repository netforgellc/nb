// The torn picture: what doesn't belong in this cartridge is cut into bands, some of them shifted sideways, with
// pieces missing and magenta and cyan at the edges. It never flashes: a thing changes at most twice a second.
import * as THREE from 'three';
import { LOOKS, pieces } from './models';

/** Seconds. Stop counting it up, and every tear holds still. */
export const tornTime = { value: 0 };

export interface Tearing {
  /** Bands for each unit of height, how far they shift, and pieces for each unit of size. */
  bands: number;
  shift: number;
  chunk: number;
  /** The share of pieces that is missing. */
  holes: number;
  /** For single things: where it stands, and a number that makes it tear differently from the others. */
  from?: { value: THREE.Vector3 };
  seed?: number;
  /** Fur is thin and seen from all sides, so it only gets a tint, or it would drown in color. */
  furry?: boolean;
  /** Bands run across a long body instead of by height. The shape must then bring its own places in `aOwn`. */
  along?: boolean;
}

/** Everything is drawn three times, each time only the bands that belong to that layer: in place, left and right. */
const LAYERS = [0, 1, 2] as const;

function tornMaterial(look: string, k: number, t: Tearing): THREE.Material {
  const base = LOOKS[look];
  const m = base.clone();
  if (!t.furry) m.side = THREE.DoubleSide;
  const lit = base instanceof THREE.MeshStandardMaterial;
  const before = base.onBeforeCompile;
  const u = {
    uTick: tornTime,
    uK: { value: k },
    uShift: { value: [0, t.shift, -t.shift][k] },
    uTear: { value: new THREE.Vector3(t.bands, t.chunk, t.holes) },
    uFrom: t.from ?? { value: new THREE.Vector3() },
    uSeed: { value: t.seed ?? 0 },
  };
  m.onBeforeCompile = (s, r) => {
    before.call(m, s, r);
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vRel, vOwn;
        varying float vSeed;
        uniform vec3 uFrom;
        uniform float uShift, uSeed;
        ${t.along ? 'attribute vec3 aOwn;' : ''}
        #ifdef USE_INSTANCING
          attribute float aSeed;
        #endif`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 tornAt = vec4(transformed, 1.);
        vec3 origin = uFrom;
        vSeed = uSeed;
        #ifdef USE_INSTANCING
          tornAt = instanceMatrix * tornAt;
          origin = instanceMatrix[3].xyz;
          vSeed = aSeed;
        #endif
        tornAt = modelMatrix * tornAt;
        vRel = tornAt.xyz - origin;
        vOwn = ${t.along ? 'aOwn' : 'position'};
        tornAt.x += uShift;
        gl_Position = projectionMatrix * viewMatrix * tornAt;`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vRel, vOwn;
        varying float vSeed;
        uniform float uTick, uK;
        uniform vec3 uTear;
        float tornHash(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }`,
      )
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
        // A whole and small number, or rounding shows up as specks.
        float own = mod(floor(vSeed + .5), 61.);
        // Not every thing changes at the same moment.
        float tick = mod(floor(uTick * 1.6 + own * .37), 997.);
        float r = tornHash(vec3(floor(${t.along ? 'vOwn.x' : 'vRel.y'} * uTear.x + 40.), tick, own + 7.));
        float layer = r < .1 ? 1. : r > .91 ? 2. : 0.;
        if (abs(layer - uK) > .5) discard;
        vec3 cell = floor(vOwn * uTear.y + 50.);
        if (tornHash(cell + own) < uTear.z) discard;`,
      )
      .replace(
        '#include <dithering_fragment>',
        `#include <dithering_fragment>
        vec3 pink = vec3(1., .17, .84), blue = vec3(0., .94, 1.);
        // Inside it is mostly dark, with a little color.
        float bit = tornHash(cell + 3.);
        if (!gl_FrontFacing) gl_FragColor.rgb = bit < .13 ? pink : bit < .26 ? blue : vec3(.03, .015, .06);
        else {
          vec3 tint = uK < .5 ? (vRel.x < 0. ? blue : pink) : uK < 1.5 ? pink : blue;
          float edge = ${t.furry ? '(uK < .5 ? 0. : .22)' : lit ? 'pow(1. - abs(dot(normalize(vNormal), normalize(vViewPosition))), 2.) * (uK < .5 ? .2 : .7)' : '0.'};
          gl_FragColor.rgb = mix(gl_FragColor.rgb, tint, edge);
        }`,
      );
  };
  m.customProgramCacheKey = () => `torn-${look}-${!!t.furry}-${!!t.along}`;
  return m;
}

/** One torn model. All parts of a thing must share the same `t`, so that a band runs through all of them. */
export class TornKit {
  private made = new Map<string, THREE.Material[]>();
  constructor(private t: Tearing) {}

  private look(name: string): THREE.Material[] {
    if (!this.made.has(name)) this.made.set(name, LAYERS.map((k) => tornMaterial(name, k, this.t)));
    return this.made.get(name)!;
  }

  /** The three layers of a shape made in code. */
  shape(geometry: THREE.BufferGeometry, look: string): THREE.Mesh[] {
    return this.look(look).map((mat, k) => {
      const m = new THREE.Mesh(geometry, mat);
      m.castShadow = !k;
      m.receiveShadow = true;
      m.frustumCulled = false;
      return m;
    });
  }

  model(name: string): THREE.Group {
    const g = new THREE.Group();
    for (const p of pieces(name))
      this.look(p.look).forEach((mat, k) => {
        const m = new THREE.Mesh(p.geometry, mat);
        m.castShadow = !k;
        m.receiveShadow = true;
        // The shader moves it a little further than three.js knows.
        m.frustumCulled = false;
        g.add(m);
      });
    return g;
  }

  /** Many copies of a model. */
  swarm(name: string, most: number): TornSwarm {
    return new TornSwarm(pieces(name).flatMap((p) => this.look(p.look).map((mat, k) => {
      const m = new THREE.InstancedMesh(p.geometry.clone(), mat, most);
      m.geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(most), 1));
      m.castShadow = !k;
      m.receiveShadow = true;
      m.frustumCulled = false;
      return m;
    })), most);
  }
}

export class TornSwarm {
  private n = 0;
  constructor(readonly meshes: THREE.InstancedMesh[], private most: number) {}
  add(at: THREE.Matrix4, seed: number): void {
    if (this.n >= this.most) return;
    for (const m of this.meshes) {
      m.setMatrixAt(this.n, at);
      (m.geometry.attributes.aSeed as THREE.InstancedBufferAttribute).setX(this.n, seed);
    }
    this.n++;
  }
  done(): void {
    for (const m of this.meshes) {
      m.count = this.n;
      m.instanceMatrix.needsUpdate = true;
      m.geometry.attributes.aSeed.needsUpdate = true;
    }
    this.n = 0;
  }
}
