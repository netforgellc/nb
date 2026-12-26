// The lakeside. Plain shapes for now: Blender models for the shed, dock and shore come later.
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { random } from './sim';

const rnd = random(11);
const wobble = (x: number, z: number) =>
  Math.sin(x * 0.21 + z * 0.13) * 0.5 + Math.sin(x * 0.09 - z * 0.31 + 2) * 0.35 + Math.sin(x * 0.63 + z * 0.5) * 0.15;
/** Height of the ground. The lake surface is at 0 and lies towards negative z. */
export function groundAt(x: number, z: number): number {
  const shore = z + wobble(x, 0) * 2;
  const rise = shore < 0 ? shore * 0.25 : 1.7 * (1 - Math.exp(-shore * 0.09));
  return Math.max(-4, rise) + wobble(x * 1.7, z * 1.7) * 0.09;
}
export const DOCK = { x: -7, half: 1.3, from: 6, to: -16, y: 0.95 };
const onDock = (x: number, z: number) => Math.abs(x - DOCK.x) < DOCK.half && z < DOCK.from && z > DOCK.to;
/** Height of whatever you would stand on here, or null for deep water, the shed and the edge of the world. */
export function floorAt(x: number, z: number): number | null {
  if (onDock(x, z)) return Math.max(DOCK.y, groundAt(x, z));
  if (Math.abs(x) > 42 || z > 36) return null;
  if (x > 7.3 && x < 14.7 && z > 19.3 && z < 26.7) return null;
  const y = groundAt(x, z);
  return y > 0.06 ? y : null;
}

export interface World {
  scene: THREE.Scene;
  water: Reflector;
  /** Position and color of up to three lights that shine on the lake. */
  glintAt: THREE.Vector3[];
  glint: THREE.Color[];
  update(t: number): void;
}

const lambert = (color: number, extra: THREE.MeshLambertMaterialParameters = {}) =>
  new THREE.MeshLambertMaterial({ color, ...extra });

export function makeWorld(reflection: number): World {
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0x43568c, 0x0c0f14, 0.85));
  const moon = new THREE.DirectionalLight(0x8fa8e8, 0.55);
  moon.position.set(-60, 80, 40);
  scene.add(moon);

  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(900, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `varying vec3 d; void main() { d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `varying vec3 d;
        void main() {
          float h = max(0., normalize(d).y), west = .5 + .5 * dot(normalize(d.xz + 1e-4), normalize(vec2(-.35, -1.)));
          vec3 c = mix(vec3(.020, .030, .075), vec3(.0035, .005, .018), smoothstep(0., .6, h));
          c += vec3(.16, .055, .045) * exp(-h * 11.) * west * west;
          gl_FragColor = vec4(c, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  scene.add(sky);

  const dots = (n: number, make: (i: number) => [number, number, number, number, number, number], px: number) => {
    const p = new Float32Array(n * 3);
    const c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const v = make(i);
      p.set(v.slice(0, 3), i * 3);
      c.set(v.slice(3), i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    const m = new THREE.PointsMaterial({
      size: px,
      sizeAttenuation: false,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const o = new THREE.Points(g, m);
    o.frustumCulled = false;
    scene.add(o);
  };
  dots(
    900,
    () => {
      const a = rnd() * 6.283;
      const y = 0.06 + rnd() * 0.94;
      const r = Math.sqrt(1 - y * y);
      const b = 0.1 + rnd() ** 4 * 0.9;
      return [Math.cos(a) * r * 850, y * 850, Math.sin(a) * r * 850, b * 0.85, b * 0.9, b];
    },
    1.6,
  );

  // Hills all the way round, in two layers
  for (const [r, h, color] of [
    [620, 70, 0x0a1022],
    [450, 30, 0x060a15],
  ]) {
    const pts: number[] = [];
    const n = 180;
    const top = (i: number) => {
      const a = (i / n) * Math.PI * 2;
      return h * (0.55 + 0.25 * Math.sin(a * 5 + r) + 0.14 * Math.sin(a * 13 + 1) + 0.05 * Math.sin(a * 41));
    };
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const b = ((i + 1) / n) * Math.PI * 2;
      const A = [Math.cos(a) * r, Math.sin(a) * r];
      const B = [Math.cos(b) * r, Math.sin(b) * r];
      pts.push(A[0], -5, A[1], B[0], -5, B[1], B[0], top(i + 1), B[1]);
      pts.push(A[0], -5, A[1], B[0], top(i + 1), B[1], A[0], top(i), A[1]);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    scene.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })));
  }
  // The town across the water
  dots(
    150,
    () => {
      const x = (rnd() + rnd() + rnd() - 1.5) * 260 - 40;
      const b = 0.35 + rnd() * 0.65;
      return [x, 2 + rnd() * rnd() * 20, -410 + Math.abs(x) * 0.12, b, b * (0.55 + rnd() * 0.25), b * 0.22];
    },
    2.4,
  );

  // Ground
  const g = new THREE.PlaneGeometry(130, 80, 150, 100).rotateX(-Math.PI / 2).translate(0, 0, 25);
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const y = groundAt(x, z);
    p.setY(i, y);
    const grass = THREE.MathUtils.smoothstep(y + wobble(x * 3, z * 3) * 0.18, 0.55, 0.95);
    c.set(0x8b8174).lerp(new THREE.Color(0x4f6b35), grass).multiplyScalar(0.75 + rnd() * 0.4);
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  scene.add(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true })));

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const scatter = (
    mesh: THREE.InstancedMesh,
    place: () => { x: number; z: number; s: number; sy?: number; sink?: number } | null,
    noReflect = false,
  ) => {
    let i = 0;
    for (let tries = 0; i < mesh.count && tries < mesh.count * 20; tries++) {
      const at = place();
      if (!at) continue;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6.28);
      m4.compose(
        new THREE.Vector3(at.x, groundAt(at.x, at.z) - (at.sink ?? 0), at.z),
        q,
        new THREE.Vector3(at.s, at.sy ?? at.s, at.s),
      );
      mesh.setMatrixAt(i++, m4);
    }
    mesh.count = i;
    if (noReflect) mesh.layers.set(1);
    scene.add(mesh);
  };
  // Grass: each tuft is four thin blades
  const blades: number[] = [];
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7;
    const bx = Math.cos(a) * 0.05;
    const bz = Math.sin(a) * 0.05;
    const base = [bx - 0.01, 0, bz, bx + 0.01, 0, bz];
    const tip = [bx * 2.6, 0.17 + 0.04 * i, bz * 2.6];
    // Both windings, so blades are lit the same from either side
    blades.push(...base, ...tip, ...base.slice(3), ...base.slice(0, 3), ...tip);
  }
  const tuft = new THREE.BufferGeometry();
  tuft.setAttribute('position', new THREE.Float32BufferAttribute(blades, 3));
  tuft.setAttribute('normal', new THREE.Float32BufferAttribute(blades.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  scatter(
    new THREE.InstancedMesh(tuft, lambert(0x5d7a38), 12000),
    () => {
      const x = (rnd() - 0.5) * 70;
      const z = 3 + rnd() * 32;
      const y = groundAt(x, z);
      return y > 0.72 + rnd() * 0.3 ? { x, z, s: 0.7 + rnd() * 0.9 } : null;
    },
    true,
  );
  scatter(new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.2), lambert(0x77736d), 260), () => {
    const x = (rnd() - 0.5) * 80;
    const z = rnd() * 9 - 2;
    const s = 0.3 + rnd() ** 3 * 2.2;
    return groundAt(x, z) < 0.6 ? { x, z, s, sy: s * 0.6, sink: 0.03 } : null;
  });
  // Pines behind you and along the sides
  const tree = new THREE.ConeGeometry(1.7, 8, 7).translate(0, 4.6, 0);
  scatter(new THREE.InstancedMesh(tree, lambert(0x1d3325, { flatShading: true }), 90), () => {
    const x = (rnd() - 0.5) * 116;
    const z = 6 + rnd() * 52;
    const edge = Math.abs(x) > 40 || z > 37;
    const s = 0.8 + rnd() * 1.1;
    return edge ? { x, z, s, sy: s * (0.9 + rnd() * 0.5), sink: 0.3 } : null;
  });

  const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    o.position.set(x, y, z);
    scene.add(o);
    return o;
  };
  // Dock
  const woods = [0x7b664e, 0x6d5a45, 0x86705a].map((w) => lambert(w));
  let n = 0;
  for (let z = DOCK.from; z > DOCK.to; z -= 0.3)
    box(DOCK.half * 2, 0.07, 0.27, DOCK.x + (rnd() - 0.5) * 0.06, DOCK.y - 0.035, z - 0.15, woods[n++ % 3]);
  for (let z = DOCK.from - 1; z > DOCK.to; z -= 4.6)
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 4, 8), woods[1]);
      post.position.set(DOCK.x + s * DOCK.half, DOCK.y - 1.5, z);
      scene.add(post);
    }
  // Shed, with lamplight in the doorway
  const wall = lambert(0x57392a);
  const warm = new THREE.MeshBasicMaterial({ color: 0xffb35a });
  const sy = groundAt(11, 23);
  box(6, 3.4, 6, 11, sy + 1.6, 23, wall);
  box(1.6, 2.4, 0.1, 10, sy + 1.2, 19.97, warm);
  box(1, 0.9, 0.1, 12.6, sy + 1.8, 19.97, warm);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(5.2, 2.2, 4), lambert(0x2b2f38, { flatShading: true }));
  roof.position.set(11, sy + 4.35, 23);
  roof.rotation.y = Math.PI / 4;
  scene.add(roof);
  const lamp = new THREE.PointLight(0xffa24d, 26, 16, 2);
  lamp.position.set(10, sy + 1.9, 18.4);
  scene.add(lamp);

  // Water: a mirror picture of the scene, stretched and broken up by ripples
  const glintAt = [0, 1, 2].map(() => new THREE.Vector3(0, 1, 0));
  const glint = [0, 1, 2].map(() => new THREE.Color(0));
  const water = new Reflector(new THREE.PlaneGeometry(1300, 700), {
    textureWidth: reflection,
    textureHeight: reflection,
    clipBias: 0.003,
    multisample: 0,
    shader: {
      name: 'Lake',
      uniforms: {
        color: { value: null },
        tDiffuse: { value: null },
        textureMatrix: { value: null },
        uTime: { value: 0 },
        uAt: { value: glintAt },
        uGlint: { value: glint },
      },
      vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW;
        void main() {
          vUv = textureMatrix * vec4(position, 1.);
          vec4 w = modelMatrix * vec4(position, 1.);
          vW = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime; uniform vec3 uAt[3], uGlint[3]; varying vec4 vUv; varying vec3 vW;
        float wave(vec2 p) {
          return sin(p.x * .9 + p.y * 1.7 + uTime * 1.1) + sin(p.x * -1.3 + p.y * 2.3 + uTime * 1.6) * .7
            + sin(p.x * 2.9 + p.y * 4.1 - uTime * 2.1) * .45 + sin(p.x * -5.3 + p.y * 7.9 + uTime * 2.9) * .25;
        }
        void main() {
          vec3 to = cameraPosition - vW;
          float dist = length(to), calm = 1. / (1. + dist * .012);
          vec2 e = vec2(.05, 0.);
          float h = wave(vW.xz);
          vec2 n = vec2(wave(vW.xz + e.xy) - h, wave(vW.xz + e.yx) - h) / e.x * calm;
          vec2 uv = vUv.xy / vUv.w;
          vec3 c = vec3(0.);
          for (int i = -2; i <= 2; i++) {
            float k = float(i);
            c += texture2D(tDiffuse, uv + vec2(n.x * .0035, n.y * .011 + k * (.006 + abs(n.y) * .004))).rgb;
          }
          float fres = .22 + .78 * pow(1. - clamp(to.y / dist, 0., 1.), 4.);
          c = c / 5. * fres + vec3(.0015, .004, .009);
          // Ripples tilt towards you and catch the burst, drawing a broken path of color on the lake
          vec2 dir = normalize(-to.xz);
          for (int i = 0; i < 3; i++) {
            vec2 l = normalize(uAt[i].xz - cameraPosition.xz + 1e-3);
            float side = dir.x * l.y - dir.y * l.x, ahead = step(0., dot(dir, l));
            float path = exp(-side * side * 26.) * ahead;
            c += uGlint[i] * path * (.04 + .34 * smoothstep(.5, 2., h * .55 + wave(vW.zx * 2.7 + 4.) * .5) + .2 * smoothstep(1., 2.2, wave(vW.xz * 7.)) * exp(-dist * .05)) * (1. - smoothstep(60., 420., dist));
          }
          gl_FragColor = vec4(c, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    },
  });
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, 0, -335);
  scene.add(water);
  const live = (water.material as THREE.ShaderMaterial).uniforms;
  // Reflector copies the uniforms it is given, so point ours back at the shared values
  live.uAt.value = glintAt;
  live.uGlint.value = glint;
  const time = live.uTime;
  return { scene, water, glintAt, glint, update: (t) => void (time.value = t) };
}
