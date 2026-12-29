// The Blender models, made by tools/models.py. Load them once, before anything is built.
import { asset } from './asset';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

type Look = 'plain' | 'metal' | 'glass' | 'glow';
interface Part {
  geometry: THREE.BufferGeometry;
  look: Look;
  /** The file stores corners as small whole numbers. This puts them back to size. */
  matrix: THREE.Matrix4;
}
const kit = new Map<string, Part[]>();
export const looks = {} as Record<Look, THREE.Material>;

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

export async function loadModels(dirt: THREE.Texture): Promise<void> {
  const file = await new GLTFLoader().loadAsync(asset('models.glb'));
  const std = (rough: number, metal: number, env: number, much: number) => painted(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: metal, envMapIntensity: env }), dirt, much);
  looks.plain = std(0.82, 0, 0.5, 1);
  looks.metal = std(0.42, 0.75, 1, 0.6);
  looks.glass = std(0.09, 0.35, 2.2, 0.15);
  looks.glow = painted(new THREE.MeshStandardMaterial({ vertexColors: true }), dirt, 0);
  Object.values(looks).forEach((m, i) => (m.customProgramCacheKey = () => `painted${i}`));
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
  for (const list of cells.values())
    for (const p of partsOf(name)) {
      const m = new THREE.InstancedMesh(p.geometry, looks[p.look], list.length);
      list.forEach((a, i) => m.setMatrixAt(i, a.clone().multiply(p.matrix)));
      if (tint) for (let i = 0; i < list.length; i++) m.setColorAt(i, tint);
      m.computeBoundingSphere();
      m.castShadow = shadow;
      m.receiveShadow = true;
      g.add(m);
    }
  return g;
}
