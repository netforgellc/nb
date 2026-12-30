// The Blender models, made by tools/models.py. Load them once, before anything is built.
import { asset } from './asset';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

type Look = 'plain' | 'metal' | 'glass' | 'glow' | 'leaf';
interface Part {
  geometry: THREE.BufferGeometry;
  look: Look;
  /** The file stores corners as small whole numbers. This puts them back to size. */
  matrix: THREE.Matrix4;
}
const kit = new Map<string, Part[]>();
export const looks = {} as Record<Look, THREE.Material>;
/** Trees, bushes and reeds bend in the wind, and away from the helicopter: where it is, and how hard its rotor blows. */
export const wind = { time: { value: 0 }, wash: { value: new THREE.Vector4() } };
const PLANT = /^(palm|tree|bush|reeds)/;
let leaf: { look: THREE.Material; shade: THREE.Material; card: THREE.Material };
/** Each copy brings the place of its foot along where three.js expects a color. */
function bending(s: { vertexShader: string; uniforms: Record<string, THREE.IUniform> }): void {
  Object.assign(s.uniforms, { uBlow: wind.time, uWash: wind.wash });
  s.vertexShader = `uniform float uBlow; uniform vec4 uWash;
    #if defined(USE_INSTANCING) && defined(USE_INSTANCING_COLOR)
    vec3 bend(vec3 foot, float up) {
      float h = max(up, 0.);
      float own = foot.x * .13 + foot.z * .21;
      vec2 breeze = vec2(sin(uBlow * 1.3 + own), cos(uBlow * 1.05 + own * 1.7) * .6) * h * h * .0032 + vec2(.018 * h * h * .12, 0.);
      vec2 off = foot.xz - uWash.xz;
      float far = length(off);
      float k = uWash.w * smoothstep(36., 5., far) * smoothstep(44., 9., uWash.y - foot.y);
      float shiver = sin(uBlow * 17. + own * 9. + h * 1.4) * .3 + sin(uBlow * 9. + own * 4.) * .25;
      vec2 push = off / max(far, .5) * k * (h * .17 + min(h, 1.2) * .16) * (1. + shiver);
      return vec3(breeze + push, 0.).xzy - vec3(0., dot(push, push) / max(h, 1.) * .5, 0.);
    }
    #endif\n${s.vertexShader}`.replace('#include <project_vertex>', `#include <project_vertex>
    #if defined(USE_INSTANCING) && defined(USE_INSTANCING_COLOR)
      vec3 stem = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz;
      mvPosition.xyz += mat3(viewMatrix) * bend(instanceColor, stem.y - instanceColor.y);
      gl_Position = projectionMatrix * mvPosition;
    #endif`);
}

/** Colors are stored as square roots. Paint is worn and dusty: patches fade, and sand settles low down and on top. */
function painted(m: THREE.MeshStandardMaterial, dirt: THREE.Texture, much: number): THREE.MeshStandardMaterial {
  m.onBeforeCompile = (s) => {
    s.uniforms.uDirt = { value: dirt };
    s.vertexShader = `varying vec3 vAt; varying vec3 vUp;\n${s.vertexShader}`
      .replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb *= color.rgb;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 w4 = vec4(transformed, 1.); vec3 n4 = objectNormal;
        #ifdef USE_INSTANCING
          w4 = instanceMatrix * w4; n4 = mat3(instanceMatrix) * n4;
        #endif
        vAt = (modelMatrix * w4).xyz; vUp = normalize(mat3(modelMatrix) * n4);`,
      );
    s.fragmentShader = `uniform sampler2D uDirt; varying vec3 vAt; varying vec3 vUp;\n${s.fragmentShader}`.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      vec3 d1 = texture2D(uDirt, vUv2()).rgb;
      float worn = mix(.5, d1.b * .7 + d1.g * .3, .8);
      diffuseColor.rgb *= mix(1., .55 + worn * .95, ${much.toFixed(2)});
      float dust = smoothstep(.35, .9, vUp.y) * smoothstep(.38, .7, d1.r) * .42 * ${much.toFixed(2)};
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42, .29, .17), dust);`,
    ).replace('void main() {', `vec2 vUv2() { vec3 a = abs(vUp); return a.y > .6 ? vPart.xz * .19 : a.x > a.z ? vPart.zy * .19 : vPart.xy * .19; }\nvoid main() {`);
    // The dirt sticks to the thing, not to the world it moves through
    s.vertexShader = `varying vec3 vPart;\n${s.vertexShader}`.replace('vAt = ', `vPart = transformed * length(modelMatrix[0].xyz)
        #ifdef USE_INSTANCING
          * length(instanceMatrix[0].xyz)
        #endif
        ; vAt = `);
    s.fragmentShader = `varying vec3 vPart;\n${s.fragmentShader}`;
  };
  return m;
}

/** Cards of leaves (tools/leaves.py). Both sides are lit as the round cluster they belong to, never as the flat card they are. */
function sprigs(pic: THREE.Texture): THREE.Material {
  pic.anisotropy = 4;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, envMapIntensity: 0.5, side: THREE.DoubleSide, alphaMap: pic, alphaTest: 0.5, alphaToCoverage: true });
  m.onBeforeCompile = (s) => {
    bending(s);
    s.vertexShader = s.vertexShader.replace('#include <color_vertex>', 'vColor = vec4(color.rgb * color.rgb, 1.);');
    s.fragmentShader = s.fragmentShader
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = nonPerturbedNormal = normalize(vNormal);')
      .replace(
        '#include <alphamap_fragment>',
        `vec4 sprig = texture2D(alphaMap, vAlphaMapUv);
        // Small pictures blur the gaps and the leaves into one gray. Far off, that must count as more leaf, or trees go bald
        vec2 px = vAlphaMapUv * 512.;
        float small = max(0., .5 * log2(max(dot(dFdx(px), dFdx(px)), dot(dFdy(px), dFdy(px)))));
        diffuseColor.a = sprig.g * (1. + small * .25);
        diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(.3, .6, .1))), diffuseColor.rgb, .86);
        diffuseColor.rgb *= (.02 + sprig.r * sprig.r * 1.15) * mix(vec3(.85, 1., .95), vec3(1.25, 1.05, .8), sprig.b);`,
      );
  };
  m.customProgramCacheKey = () => 'sprigs';
  return m;
}

export async function loadModels(dirt: THREE.Texture): Promise<void> {
  const file = await new GLTFLoader().loadAsync(asset('models.glb'));
  const std = (rough: number, metal: number, env: number, much: number) => painted(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: metal, envMapIntensity: env }), dirt, much);
  looks.plain = std(0.82, 0, 0.5, 1);
  looks.metal = std(0.42, 0.75, 1, 0.6);
  looks.glass = std(0.09, 0.35, 2.2, 0.15);
  looks.glow = painted(new THREE.MeshStandardMaterial({ vertexColors: true }), dirt, 0);
  const green = std(0.82, 0, 0.5, 1);
  const paint = green.onBeforeCompile;
  green.onBeforeCompile = (s, r) => {
    bending(s);
    paint.call(green, s, r);
    // Its own color only: the other one is a place
    s.vertexShader = s.vertexShader.replace('#include <color_vertex>', 'vColor = color;');
  };
  green.customProgramCacheKey = () => 'leaf';
  const shade = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  shade.onBeforeCompile = bending;
  Object.values(looks).forEach((m, i) => (m.customProgramCacheKey = () => `painted${i}`));
  looks.leaf = sprigs(await new THREE.TextureLoader().loadAsync(asset('leaves.webp')));
  // The shadow of a card has holes too, so it can't share with the solid plants
  const card = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  card.onBeforeCompile = bending;
  leaf = { look: green, shade, card };
  file.scene.updateMatrixWorld(true);
  for (const o of file.scene.children) {
    const parts: Part[] = [];
    o.traverse((m) => {
      if (m instanceof THREE.Mesh) parts.push({ geometry: m.geometry, look: (m.material as THREE.Material).name as Look, matrix: m.matrixWorld.clone() });
    });
    kit.set(o.name, parts);
  }
}
const partsOf = (name: string): Part[] => {
  const p = kit.get(name);
  if (!p) throw new Error(`No model called ${name}`);
  return p;
};
/** A copy of a model. Copies share their shapes and materials. */
export function model(name: string, only?: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  for (const p of partsOf(name)) {
    const m = new THREE.Mesh(p.geometry, only ?? looks[p.look]);
    p.matrix.decompose(m.position, m.quaternion, m.scale);
    m.castShadow = !only;
    m.receiveShadow = !only;
    g.add(m);
  }
  return g;
}
/** Many copies, drawn at once, in squares so that those out of view cost nothing. */
export function many(name: string, at: THREE.Matrix4[], shadow = true, square = 130, tint?: THREE.Color): THREE.Group {
  const cells = new Map<string, THREE.Matrix4[]>();
  for (const m of at) {
    const k = `${Math.floor(m.elements[12] / square)},${Math.floor(m.elements[14] / square)}`;
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k)!.push(m);
  }
  const g = new THREE.Group();
  const sways = PLANT.test(name);
  const foot = new THREE.Color();
  for (const list of cells.values())
    for (const p of partsOf(name)) {
      const m = new THREE.InstancedMesh(p.geometry, sways && p.look === 'plain' ? leaf.look : looks[p.look], list.length);
      list.forEach((a, i) => m.setMatrixAt(i, a.clone().multiply(p.matrix)));
      if (sways) {
        list.forEach((a, i) => m.setColorAt(i, foot.setRGB(a.elements[12], a.elements[13], a.elements[14])));
        m.customDepthMaterial = p.look === 'leaf' ? leaf.card : leaf.shade;
      } else if (tint) for (let i = 0; i < list.length; i++) m.setColorAt(i, tint);
      m.computeBoundingSphere();
      m.castShadow = shadow;
      m.receiveShadow = true;
      g.add(m);
    }
  return g;
}
