// The Blender models, made by tools/world.py. Load them once, before anything is built.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

type Kind = 'wood' | 'plain' | 'leaf' | 'glow';
interface Part {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  /** The file stores corners as small whole numbers. This puts them back to size. */
  matrix: THREE.Matrix4;
}
const kit = new Map<string, Part[]>();
export const wind = { value: 0 };
export let groundMap: THREE.Texture;

/** Colors are stored as square roots, which keeps dark ones apart in 8 bits. */
function squared(m: THREE.Material, blow = false): THREE.Material {
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb *= color.rgb;');
    if (!blow) return;
    s.uniforms.uWind = wind;
    s.vertexShader = `uniform float uWind;\n${s.vertexShader}`
      // Lit as if it were the ground it grows from, so a tuft is one even color from every side
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0., 1., 0.);')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float up = max(0., position.y + .7);
        vec2 root = instanceMatrix[3].xz;
        transformed.xz += up * up * vec2(.10 * sin(uWind * 1.3 + root.x * .35 + root.y * .2), .07 * sin(uWind * 1.9 + root.x * .8));`,
      );
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
  };
  m.customProgramCacheKey = () => (blow ? 'blow' : 'squared');
  return m;
}

export async function loadModels(): Promise<void> {
  const at = `${import.meta.env.BASE_URL}world/`;
  const picture = async (name: string) => {
    const t = await new THREE.TextureLoader().loadAsync(at + name);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    return t;
  };
  const [file, wood, ground] = await Promise.all([new GLTFLoader().loadAsync(`${at}world.glb`), picture('wood.jpg'), picture('ground.jpg')]);
  groundMap = ground;
  wood.repeat.set(32, 32); // the file divides its texture positions by 32 to fit them in
  const look: Record<Kind, THREE.Material> = {
    wood: squared(new THREE.MeshLambertMaterial({ vertexColors: true, map: wood })),
    plain: squared(new THREE.MeshLambertMaterial({ vertexColors: true })),
    leaf: squared(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })),
    glow: squared(new THREE.MeshBasicMaterial({ vertexColors: true })),
  };
  const blade = squared(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), true);
  file.scene.updateMatrixWorld(true);
  for (const o of file.scene.children) {
    const parts: Part[] = [];
    o.traverse((m) => {
      if (!(m instanceof THREE.Mesh)) return;
      const kind = (m.material as THREE.Material).name as Kind;
      parts.push({ geometry: m.geometry, material: o.name === 'grass' || o.name === 'flower' ? blade : look[kind], matrix: m.matrixWorld.clone() });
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
export function model(name: string): THREE.Group {
  const g = new THREE.Group();
  for (const p of partsOf(name)) {
    const m = new THREE.Mesh(p.geometry, p.material);
    p.matrix.decompose(m.position, m.quaternion, m.scale);
    g.add(m);
  }
  return g;
}
/** Many copies of a model, drawn at once. */
export function many(name: string, at: THREE.Matrix4[]): THREE.InstancedMesh[] {
  return partsOf(name).map((p) => {
    const m = new THREE.InstancedMesh(p.geometry, p.material, at.length);
    at.forEach((a, i) => m.setMatrixAt(i, a.clone().multiply(p.matrix)));
    return m;
  });
}
