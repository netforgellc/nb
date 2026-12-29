// Darkness for the low battery glitch. Every material that can go dark shares these numbers.
import * as THREE from 'three';

export const shade = {
  uDark: { value: 0 },
  /** x, z and radius of what gives light: the robot and the open hopper. */
  uLights: { value: [new THREE.Vector3(), new THREE.Vector3()] },
  /** x, z, radius and strength of dark tears. */
  uTears: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
};

function patch(s: THREE.WebGLProgramParametersWithUniforms): void {
  Object.assign(s.uniforms, shade);
  s.vertexShader = s.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec2 vFlat;')
    .replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      vec4 flatAt = vec4(transformed, 1.);
      #ifdef USE_INSTANCING
        flatAt = instanceMatrix * flatAt;
      #endif
      vFlat = (modelMatrix * flatAt).xz;`,
    );
  s.fragmentShader = s.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec2 vFlat;\nuniform float uDark;\nuniform vec3 uLights[2];\nuniform vec4 uTears[3];')
    .replace(
      '#include <dithering_fragment>',
      `#include <dithering_fragment>
      float dark = uDark;
      for (int i = 0; i < 3; i++) dark = max(dark, uTears[i].w * (1. - smoothstep(uTears[i].z * .85, uTears[i].z, distance(vFlat, uTears[i].xy))));
      float light = .035;
      for (int i = 0; i < 2; i++) light = max(light, 1. - smoothstep(uLights[i].z * .5, uLights[i].z, distance(vFlat, uLights[i].xy)));
      gl_FragColor.rgb *= mix(1., light, dark);`,
    );
}

export function dims<M extends THREE.Material>(mat: M): M {
  mat.onBeforeCompile = patch;
  return mat;
}
