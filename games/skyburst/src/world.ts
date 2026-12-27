// The lakeside: sky, hills, ground, plants and water, with the models from tools/world.py placed in it.
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PAD } from './flyer';
import { DOCK, groundAt, inShed, LOG, SHED, wobble } from './land';
import { groundMap, many, model, wind } from './models';
import { COLORS } from './recipe';
import { random } from './sim';

const rnd = random(11);
/** Over the lake, off to one side, so it lights the front of the shed and the beach. */
const MOON = new THREE.Vector3(-0.72, 0.44, -0.62).normalize();
export interface World {
  scene: THREE.Scene;
  water: Reflector;
  inner: THREE.Group;
  /** The far shore and its forest. You can only see them from the air, so they are only drawn then. */
  wide: THREE.Group;
  /** Where the shell sits on the bench. */
  bench: THREE.Vector3;
  /** Position and color of up to three lights that shine on the lake. */
  glintAt: THREE.Vector3[];
  glint: THREE.Color[];
  /** Rings spread on the lake from here. */
  ring(x: number, z: number, size: number): void;
  update(t: number): void;
}

const lambert = (color: number, extra: THREE.MeshLambertMaterialParameters = {}) =>
  new THREE.MeshLambertMaterial({ color, ...extra });

/** Trodden earth from the shed door down to the launch area. 1 in the middle of it. */
function path(x: number, z: number): number {
  const k = THREE.MathUtils.clamp((19.6 - z) / 10, 0, 1);
  const off = Math.abs(x - (SHED.door - 6 * k * k) + Math.sin(z * 0.9) * 0.25);
  return (1 - THREE.MathUtils.smoothstep(off, 0.45, 1.25)) * (z > 9 && z < 20.2 ? 1 : 0);
}

/** The land beyond the part you can walk on: the shore bends round the lake, and forest climbs to the hills. */
function farShore(): THREE.Group {
  const all = new THREE.Group();
  const any = random(23);
  const bend = (x: number) => Math.max(0, Math.abs(x) - 66) ** 2 * 0.0011;
  const heightAt = (x: number, z: number) => groundAt(x, z + bend(x)) + 16 * THREE.MathUtils.smoothstep(z + bend(x), 80, 380);
  const [cols, rows] = [140, 44];
  const pos: number[] = [];
  const col: number[] = [];
  const uv: number[] = [];
  const at: number[] = [];
  const c = new THREE.Color();
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= cols; i++) {
      const u = (i / cols) * 2 - 1;
      const x = Math.sign(u) * Math.abs(u) ** 1.5 * 645;
      const z = -bend(x) - 13 + (j / rows) ** 1.9 * 650;
      const y = heightAt(x, z);
      // Out of sight under the detailed ground
      const under = Math.abs(x) < 63 && z < 63;
      pos.push(x, y - (under ? 2 : 0.03), z);
      uv.push(x / 9, z / 9);
      c.set(0xa89a86).lerp(new THREE.Color(0x5d5548), 1 - THREE.MathUtils.smoothstep(y, 0.03, 0.2));
      c.lerp(new THREE.Color(0x5b7d45), THREE.MathUtils.smoothstep(y, 0.5, 0.95)).multiplyScalar(0.8 + any() * 0.2);
      col.push(c.r, c.g, c.b);
      if (i === cols || j === rows) continue;
      const a = j * (cols + 1) + i;
      at.push(a, a + cols + 1, a + 1, a + 1, a + cols + 1, a + cols + 2);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(at);
  g.computeVertexNormals();
  all.add(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, map: groundMap })));

  // Simple trees, because they are far away and there are a lot of them
  const tree = mergeGeometries([new THREE.ConeGeometry(2.5, 6, 6).translate(0, 4, 0), new THREE.ConeGeometry(1.8, 5.5, 6).translate(0, 7.8, 0)]);
  const spots: THREE.Matrix4[] = [];
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  for (let tries = 0; spots.length < 1500 && tries < 6000; tries++) {
    const x = (any() * 2 - 1) ** 3 * 180 + (any() * 2 - 1) * 330;
    const z = -bend(x) + 9 + any() ** 1.7 * 330;
    if (Math.abs(x) < 60 && z < 61) continue;
    const s = 0.8 + any() * 0.75;
    spots.push(new THREE.Matrix4().compose(new THREE.Vector3(x, heightAt(x, z) - 0.6, z), q.setFromAxisAngle(up, any() * 6), new THREE.Vector3(s, s * (0.9 + any() * 0.4), s)));
  }
  const wood = new THREE.InstancedMesh(tree, new THREE.MeshLambertMaterial({ flatShading: true }), spots.length);
  spots.forEach((m, i) => {
    wood.setMatrixAt(i, m);
    wood.setColorAt(i, c.set(0x1d3a24).lerp(new THREE.Color(0x35502c), any()).multiplyScalar(1.3 + any() * 1.1));
  });
  wood.frustumCulled = false;
  all.add(wood);
  all.traverse((o) => o.layers.set(1)); // not reflected in the lake
  return all;
}

/** `lush` is how much grass to grow, 0 to 1. */
export function makeWorld(reflection: number, lush: number): World {
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0x4a5e96, 0x10131a, 1.15));
  const moon = new THREE.DirectionalLight(0x8fa8e8, 0.8);
  moon.position.copy(MOON);
  scene.add(moon);

  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(900, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `varying vec3 d; void main() { d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      uniforms: { uMoon: { value: MOON } },
      fragmentShader: `varying vec3 d; uniform vec3 uMoon;
        void main() {
          float h = max(0., normalize(d).y), west = .5 + .5 * dot(normalize(d.xz + 1e-4), normalize(vec2(-.35, -1.)));
          vec3 c = mix(vec3(.020, .030, .075), vec3(.0035, .005, .018), smoothstep(0., .6, h));
          c += vec3(.16, .055, .045) * exp(-h * 11.) * west * west;
          float off = acos(clamp(dot(normalize(d), uMoon), -1., 1.));
          vec3 spot = normalize(d) - uMoon;
          float sea = .82 + .18 * smoothstep(-.3, .3, sin(spot.x * 190.) * sin(spot.y * 230. + 1.) + sin(spot.y * 120. + spot.x * 90.) * .6);
          c += vec3(.95, .93, .82) * sea * smoothstep(.0235, .0215, off) + vec3(.05, .06, .09) * exp(-off * 9.);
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
  // Ground
  const g = new THREE.PlaneGeometry(130, 80, 160, 105).rotateX(-Math.PI / 2).translate(0, 0, 25);
  const p = g.attributes.position;
  const uv = g.attributes.uv;
  const col = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  const tint = (hex: number, k: number) => c.lerp(new THREE.Color(hex), k);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const y = groundAt(x, z);
    p.setY(i, y);
    uv.setXY(i, x / 3.2, z / 3.2);
    const patch = wobble(x * 3, z * 3);
    c.set(0xa89a86);
    tint(0x5d5548, 1 - THREE.MathUtils.smoothstep(y, 0.03, 0.2)); // wet by the water
    tint(0x55713a, THREE.MathUtils.smoothstep(y + patch * 0.18, 0.55, 0.95));
    tint(0x3f5a2e, THREE.MathUtils.smoothstep(wobble(x * 1.3 + 9, z * 1.1), 0.1, 0.8) * THREE.MathUtils.smoothstep(y, 0.8, 1.1) * 0.6);
    tint(0x7a6248, path(x, z) * 0.85);
    c.multiplyScalar(0.88 + rnd() * 0.22);
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  scene.add(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, map: groundMap })));

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  type Place = { x: number; z: number; s: number; sy?: number; sink?: number; lean?: number } | null;
  /** Grow about n copies of a model wherever `place` allows. Layer 1 is not reflected in the lake. */
  const scatter = (name: string, n: number, place: () => Place, layer = 0) => {
    const list: THREE.Matrix4[] = [];
    for (let tries = 0; list.length < n && tries < n * 20; tries++) {
      const at = place();
      if (!at) continue;
      q.setFromEuler(new THREE.Euler((rnd() - 0.5) * (at.lean ?? 0), rnd() * 6.28, (rnd() - 0.5) * (at.lean ?? 0)));
      list.push(m4.compose(new THREE.Vector3(at.x, groundAt(at.x, at.z) - (at.sink ?? 0), at.z), q, new THREE.Vector3(at.s, at.sy ?? at.s, at.s)).clone());
    }
    for (const m of many(name, list)) {
      m.layers.set(layer);
      m.frustumCulled = false;
      scene.add(m);
    }
  };
  const meadow = (sparse: number) => (): Place => {
    const x = (rnd() - 0.5) * 72;
    const z = 3 + rnd() * 33;
    return groundAt(x, z) > 0.72 + rnd() * sparse && !inShed(x, z, 0.25) && Math.hypot(x - PAD.x, z - PAD.z) > 0.85 && path(x, z) < 0.2 + rnd() * 0.4 ? { x, z, s: 0.75 + rnd() * 0.8 } : null;
  };
  scatter('grass', 9000 * lush, meadow(0.3), 1);
  scatter('flower', 260 * lush, meadow(0.9), 1);
  for (let k = 0; k < 3; k++) {
    scatter(`rock_${k}`, 110, () => {
      const x = (rnd() - 0.5) * 84;
      const z = rnd() * 9 - 2;
      const s = 0.25 + rnd() ** 3 * 2.4;
      // Leave the launch area clear of big ones
      return groundAt(x, z) < 0.6 && (s < 0.6 || Math.abs(x - 3) > 11) ? { x, z, s, sink: 0.03 * s, lean: 0.5 } : null;
    });
    scatter(`pine_${k}`, 32, () => {
      const x = (rnd() - 0.5) * 118;
      const z = 6 + rnd() * 54;
      const s = 0.75 + rnd() * 0.75;
      return Math.abs(x) > 40 || z > 37.5 ? { x, z, s, sy: s * (0.9 + rnd() * 0.35), sink: 0.2, lean: 0.06 } : null;
    });
  }
  for (let k = 0; k < 2; k++)
    scatter(`bush_${k}`, 20, () => {
      const x = (rnd() - 0.5) * 80;
      const z = 12 + rnd() * 26;
      const by = inShed(x, z, 1.9) && !inShed(x, z, 1.05) && z > SHED.z - 2;
      return by || Math.abs(x) > 30 || z > 34 ? { x, z, s: 0.8 + rnd() * 0.8, lean: 0.2 } : null;
    });
  scatter('reeds', 60, () => {
    const x = (rnd() - 0.5) * 90;
    const z = -5 + rnd() * 6;
    const y = groundAt(x, z);
    const near = Math.abs(x - DOCK.x) < 2.6 ? 0 : 1;
    return y > -0.5 && y < 0.02 && (Math.abs(x - 4) > 14 || (near && Math.abs(x - DOCK.x) < 4.6)) ? { x, z, s: 0.8 + rnd() * 0.5 } : null;
  });
  const log = model('log');
  log.position.set(LOG.x, groundAt(LOG.x, LOG.z), LOG.z);
  log.rotation.y = 0.5;
  scene.add(log);

  /** Everything in the shed. Hidden while you are down by the water. */
  const inner = new THREE.Group();
  scene.add(inner);
  const dock = model('dock');
  dock.position.set(DOCK.x, DOCK.y, 0);
  const F = SHED.floor;
  const { x: SX, z: SZ, half: H } = SHED;
  const shed = model('shed_out');
  const fittings = model('shed_in');
  for (const o of [shed, fittings]) o.position.set(SX, F, SZ);
  scene.add(dock, shed);
  inner.add(fittings);
  const top = F + 0.92;
  const back = SZ + H;
  const trim = lambert(0xc9a878);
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
  // What is indoors is not worth reflecting in the lake
  inner.traverse((o) => o.layers.set(1));
  // One lamp for the whole shed. Its light also spills out over the grass by the door.
  const lamp = new THREE.PointLight(0xffdcb4, 17, 15, 1.7);
  lamp.position.set(SX, F + 2.45, SZ + 0.2);
  scene.add(lamp);
  const bench = new THREE.Vector3(SX, top + 0.52, back - 0.75);

  // Water: a mirror picture of the scene, stretched and broken up by ripples
  const glintAt = [0, 1, 2].map(() => new THREE.Vector3(0, 1, 0));
  const glint = [0, 1, 2].map(() => new THREE.Color(0));
  // Where, when and how big: the last few splashes
  const rings = Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, -99, 0));
  let nextRing = 0;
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
        uRing: { value: rings },
      },
      vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW;
        void main() {
          vUv = textureMatrix * vec4(position, 1.);
          vec4 w = modelMatrix * vec4(position, 1.);
          vW = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime; uniform vec3 uAt[3], uGlint[3]; uniform vec4 uRing[6]; varying vec4 vUv; varying vec3 vW;
        float wave(vec2 p) {
          return sin(p.x * .9 + p.y * 1.7 + uTime * 1.1) + sin(p.x * -1.3 + p.y * 2.3 + uTime * 1.6) * .7
            + sin(p.x * 2.9 + p.y * 4.1 - uTime * 2.1) * .45 + sin(p.x * -5.3 + p.y * 7.9 + uTime * 2.9) * .25;
        }
        // The same shape as groundAt() in land.ts
        float wob(vec2 p) { return sin(p.x * .21 + p.y * .13) * .5 + sin(p.x * .09 - p.y * .31 + 2.) * .35 + sin(p.x * .63 + p.y * .5) * .15; }
        float deep(vec2 p) {
          float shore = p.y + wob(vec2(p.x, 0.)) * 2.;
          return -(shore < 0. ? max(-4., shore * .25) : 1.7 * (1. - exp(-shore * .09))) - wob(p * 1.7) * .09;
        }
        void main() {
          vec3 to = cameraPosition - vW;
          float dist = length(to), calm = 1. / (1. + dist * .012);
          vec2 e = vec2(.05, 0.);
          // Bend the pattern so it never lines up, and let gusts roughen some patches and leave others smooth
          vec2 at = vW.xz + vec2(sin(vW.z * .37 + uTime * .2), sin(vW.x * .29 - uTime * .17)) * 1.1;
          float gust = .55 + .45 * sin(vW.x * .031 + uTime * .05 + 2. * sin(vW.z * .043)) * sin(vW.z * .057 - uTime * .07);
          float h = wave(at);
          vec2 n = vec2(wave(at + e.xy) - h, wave(at + e.yx) - h) / e.x * calm * (.45 + .75 * gust);
          float crest = 0.;
          for (int i = 0; i < 6; i++) {
            vec2 r = vW.xz - uRing[i].xy;
            float age = uTime - uRing[i].z, d = length(r) + 1e-3, edge = age * 1.7;
            float up = sin((d - edge) * 7.) * uRing[i].w * exp(-age * .6 - abs(d - edge) * 1.1) * step(0., age);
            n += r / d * up * 7.;
            crest += up;
          }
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
          c += (vec3(.10, .11, .16) + (uGlint[0] + uGlint[1]) * .2) * max(crest, 0.);
          c *= 1. - .5 * max(-crest, 0.);
          // The moon's own path
          vec2 ml = normalize(vec2(-.72, -.62));
          float ms = dir.x * ml.y - dir.y * ml.x;
          c += vec3(.10, .11, .13) * exp(-ms * ms * 60.) * step(0., dot(dir, ml)) * smoothstep(.7, 2.1, h * .6 + wave(vW.zx * 2.3 + 1.) * .5) * smoothstep(3., 25., dist) * (1. - smoothstep(120., 420., dist));
          for (int i = 0; i < 3; i++) {
            vec2 l = normalize(uAt[i].xz - cameraPosition.xz + 1e-3);
            float side = dir.x * l.y - dir.y * l.x, ahead = step(0., dot(dir, l));
            float path = exp(-side * side * 26.) * ahead;
            c += uGlint[i] * path * (.04 + .34 * smoothstep(.5, 2., h * .55 + wave(vW.zx * 2.7 + 4.) * .5) + .2 * smoothstep(1., 2.2, wave(vW.xz * 7.)) * exp(-dist * .05)) * (1. - smoothstep(60., 420., dist));
          }
          // Shallow water is clear, and a thin line of foam slides up and down the shore
          float depth = abs(vW.x) < 62. ? deep(vW.xz) : 9.;
          float lap = .035 + .03 * sin(uTime * .75 + wob(vW.xz * 2.) * 3.);
          float lace = .5 + .5 * sin(vW.x * 3.1 + sin(vW.z * 5.3 + vW.x * 1.7) * 2.2 + uTime * .3) * sin(vW.z * 4.3 + sin(vW.x * 2.3) * 2.);
          float foam = smoothstep(.05, .0, abs(depth - lap)) * (.25 + .5 * lace) + .3 * lace * lace * smoothstep(.03, 0., abs(depth - lap * 2.2 - .06));
          c += foam * vec3(.04, .048, .065) + uGlint[0] * foam * .05;
          gl_FragColor = vec4(c, max(foam * .5, 1. - .95 * exp(-max(depth, 0.) * 2.6)));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    },
  });
  (water.material as THREE.ShaderMaterial).transparent = true;
  water.renderOrder = -1; // before anything else you can see through
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, 0, -335);
  scene.add(water);
  const live = (water.material as THREE.ShaderMaterial).uniforms;
  // Reflector copies the uniforms it is given, so point ours back at the shared values
  live.uAt.value = glintAt;
  live.uGlint.value = glint;
  live.uRing.value = rings;
  const time = live.uTime;
  const wide = farShore();
  wide.visible = false;
  scene.add(wide);
  return { scene, inner, wide, water, bench, glintAt, glint, ring: (x, z, size) => void rings[nextRing++ % rings.length].set(x, z, time.value as number, size), update: (t) => void (time.value = wind.value = t) };
}
