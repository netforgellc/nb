// The lakeside. Plain shapes for now: Blender models for the shed, dock and shore come later.
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { DOCK, groundAt, inShed, SHED, wobble } from './land';
import type { PieceType } from './pieces';
import { COLORS } from './recipe';
import { random } from './sim';

const rnd = random(11);
export interface World {
  scene: THREE.Scene;
  water: Reflector;
  inner: THREE.Group;
  /** Where the shell sits on the bench. */
  bench: THREE.Vector3;
  /** Put these on the shelf, in the color of their wrappers. */
  stock(items: { color: number; type: PieceType }[]): void;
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
      return y > 0.72 + rnd() * 0.3 && !inShed(x, z, 0.15) ? { x, z, s: 0.7 + rnd() * 0.9 } : null;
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

  /** Everything in the shed. Hidden while you are down by the water. */
  const inner = new THREE.Group();
  scene.add(inner);
  let into: THREE.Object3D = scene;
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    o.position.set(x, y, z);
    into.add(o);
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
  // Shed: plain boards for now, but you can walk in
  const wall = lambert(0x6e4a35);
  const F = SHED.floor;
  const { x: SX, z: SZ, half: H } = SHED;
  const T = 0.14;
  box(H * 2, 0.5, H * 2, SX, F - 0.25, SZ, lambert(0x6a4e38));
  for (let i = 1; i < 12; i++) box(0.015, 0.012, H * 2 - 0.1, SX - H + i * 0.5, F, SZ, lambert(0x2f2118));
  box(H * 2, 3.3, T, SX, F + 1.6, SZ + H, wall);
  box(T, 3.3, H * 2, SX - H, F + 1.6, SZ, wall);
  box(T, 3.3, H * 2, SX + H, F + 1.6, SZ, wall);
  const front = SZ - H;
  const [d0, d1] = [SHED.door - SHED.doorHalf, SHED.door + SHED.doorHalf];
  const span = (x0: number, x1: number, y0: number, y1: number) =>
    box(x1 - x0, y1 - y0, T, (x0 + x1) / 2, F + (y0 + y1) / 2, front, wall);
  span(SX - H, d0, 0, 3.25);
  span(d0, d1, 2.35, 3.25);
  span(d1, SX + H, 0, 1.1);
  span(d1, 11.7, 1.1, 2.1);
  span(13.2, SX + H, 1.1, 2.1);
  span(d1, SX + H, 2.1, 3.25);
  const trim = lambert(0xc9a878);
  box(0.09, 2.4, 0.2, d0, F + 1.2, front, trim);
  box(0.09, 2.4, 0.2, d1, F + 1.2, front, trim);
  box(d1 - d0 + 0.18, 0.09, 0.2, SHED.door, F + 2.4, front, trim);
  box(1.6, 0.07, 0.2, 12.45, F + 1.08, front, trim);
  box(0.05, 1, 0.08, 12.45, F + 1.6, front, trim);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(5.2, 2.2, 4), lambert(0x3a3f4a, { flatShading: true }));
  roof.position.set(SX, F + 4.33, SZ);
  roof.rotation.y = Math.PI / 4;
  scene.add(roof);
  // The bench and its shelf
  into = inner;
  const top = F + 0.92;
  const back = SZ + H;
  box(5, 0.08, 1.15, SX, top - 0.04, back - 0.65, lambert(0x9a7448));
  for (const x of [-2.3, 2.3]) for (const z of [0.2, 1.05]) box(0.1, 0.9, 0.1, SX + x, F + 0.45, back - z, wall);
  const shelfY = F + 1.95;
  const board = lambert(0x9a7448, { emissive: 0x2a1a0d });
  box(4.6, 0.05, 0.32, SX, shelfY, back - 0.24, board);
  box(4.6, 0.05, 0.32, SX, shelfY + 0.45, back - 0.24, board);
  // Jars of stars, one for each color
  const glass = new THREE.MeshLambertMaterial({ color: 0xbfd4d8, transparent: true, opacity: 0.22, depthWrite: false });
  const jar = new THREE.CylinderGeometry(0.075, 0.075, 0.2, 16);
  COLORS.forEach(({ hex }, i) => {
    const x = SX + (i < 5 ? -2.2 + i * 0.24 : 1.24 + (i - 5) * 0.24);
    const fill = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.066, 0.13, 14), lambert(hex, { emissive: hex, emissiveIntensity: 0.12 }));
    fill.position.set(x, top + 0.07, back - 0.35);
    const g = new THREE.Mesh(jar, glass);
    g.position.set(x, top + 0.1, back - 0.35);
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.03, 16), trim);
    lid.position.set(x, top + 0.215, back - 0.35);
    inner.add(fill, g, lid);
  });
  // Your shells, on the shelf
  const ball = new THREE.SphereGeometry(0.13, 18, 12);
  const shelf = new THREE.Group();
  inner.add(shelf);
  const shapes = { shell: ball, fountain: new THREE.CylinderGeometry(0.075, 0.09, 0.3, 16), candle: new THREE.CylinderGeometry(0.035, 0.035, 0.38, 12), cake: new THREE.BoxGeometry(0.3, 0.2, 0.26), rocket: new THREE.ConeGeometry(0.07, 0.38, 14) };
  const stock: World['stock'] = (items) => {
    shelf.clear();
    items.slice(-18).forEach(({ color, type }, i) => {
      const o = new THREE.Mesh(shapes[type], lambert(color));
      const half = { shell: 0.13, fountain: 0.15, candle: 0.19, cake: 0.1, rocket: 0.19 }[type];
      o.position.set(SX + 1.95 - (i % 9) * 0.49, shelfY + 0.025 + half + Math.floor(i / 9) * 0.45, back - 0.25);
      shelf.add(o);
    });
  };
  // One lamp for the whole shed. Its light also spills out over the grass by the door.
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffc98a }));
  bulb.position.set(SX, F + 2.75, SZ + 0.4);
  scene.add(bulb);
  const lamp = new THREE.PointLight(0xffdcb4, 17, 15, 1.7);
  lamp.position.set(SX, F + 2.6, SZ + 0.2);
  scene.add(lamp);
  const bench = new THREE.Vector3(SX, top + 0.52, back - 0.75);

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
  return { scene, inner, water, bench, stock, glintAt, glint, update: (t) => void (time.value = t) };
}
