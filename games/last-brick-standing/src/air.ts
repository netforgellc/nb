// Light shafts and drifting specks, shared by the places.
import * as THREE from 'three';
import { noise } from './pieces';

export const FLAT = 'varying vec2 vU; void main() { vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';

/** `list`: where each shaft is, and how wide. */
export function shafts(list: [number, number][], color: string, lean: number, strength = 0.13) {
  const group = new THREE.Group(),
    m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: FLAT,
      fragmentShader: `varying vec2 vU; void main() {
        float s = smoothstep(0.0, 0.4, vU.x) * (1.0 - smoothstep(0.6, 1.0, vU.x));
        gl_FragColor = vec4(${color} * s * smoothstep(0.0, 0.8, vU.y) * ${strength.toFixed(3)}, 1.0); }`,
    });
  for (const [x, wide] of list) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(wide, 30), m);
    p.position.set(x, 8, -4.2);
    p.rotation.z = lean;
    group.add(p);
  }
  return group;
}

export function motes(n: number, color: string) {
  const at = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) at.set([(noise(i) - 0.5) * 30, noise(i + 500) * 18, -1.5 - noise(i + 900) * 4], i * 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(at, 3));
  const p = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uPx: { value: 1 } },
      vertexShader: `uniform float uT, uPx; varying float vA; void main() { vec3 p = position;
        p.x += sin(uT * 0.21 + position.y * 3.0) * 0.9; p.y = mod(p.y - uT * 0.12 + sin(uT * 0.4 + position.x) * 0.2, 18.0);
        vA = 0.35 + 0.35 * sin(uT * 0.9 + position.x * 9.0); vec4 q = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * q; gl_PointSize = 0.11 * uPx / -q.z; }`,
      fragmentShader: `varying float vA; void main() { float d = max(0.0, 1.0 - length(gl_PointCoord - 0.5) * 2.0); gl_FragColor = vec4(${color} * d * d * vA, 1.0); }`,
    }),
  );
  p.frustumCulled = false;
  return p;
}
/** `px`: how many pixels one unit is, one unit away from the camera. */
export function drift(p: THREE.Points, t: number, px: number) {
  const u = (p.material as THREE.ShaderMaterial).uniforms;
  u.uT.value = t;
  u.uPx.value = px;
}
