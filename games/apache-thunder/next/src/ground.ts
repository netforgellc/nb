// Draws the land: ground, road, river, and everything that just stands there.
import * as THREE from 'three';
import { BRIDGE, CELL, CRASH, FORT, HALF, HOME, RADAR, river, road, SIDE, type Land } from './land';
import { many, model } from './models';
import { Line } from './sim';
import { clamp, flat, noise, rng, smooth } from './util';

export interface Pictures {
  detail: THREE.Texture;
  cliff: THREE.Texture;
  sandN: THREE.Texture;
  cliffN: THREE.Texture;
}
export async function loadPictures(): Promise<Pictures> {
  const get = async (name: string, color = false) => {
    const t = await new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}ground/${name}.jpg`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const [detail, cliff, sandN, cliffN] = await Promise.all([get('detail'), get('cliff', true), get('sand_n'), get('cliff_n')]);
  return { detail, cliff, sandN, cliffN };
}

export function makeGround(land: Land, pic: Pictures): THREE.Group {
  const g = new THREE.Group();
  const paint = new THREE.DataTexture(land.paint, SIDE, SIDE, THREE.RGBAFormat);
  paint.magFilter = paint.minFilter = THREE.LinearFilter;
  paint.needsUpdate = true;
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.96, envMapIntensity: 0.35 });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uPaint: { value: paint }, uDetail: { value: pic.detail }, uCliff: { value: pic.cliff }, uSandN: { value: pic.sandN }, uCliffN: { value: pic.cliffN } });
    s.vertexShader = `attribute float open; varying vec3 vAt; varying vec3 vN; varying float vOpen;\n${s.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position; vN = normal; vOpen = open;');
    s.fragmentShader = `uniform sampler2D uPaint, uDetail, uCliff, uSandN, uCliffN; varying vec3 vAt; varying vec3 vN; varying float vOpen;
      float ss(float a, float b, float x) { return smoothstep(a, b, x); }
      vec3 bumpy; \n${s.fragmentShader}`
      .replace(
        '#include <map_fragment>',
        `vec3 n = normalize(vN);
        vec4 p = texture2D(uPaint, (vAt.xz + ${HALF.toFixed(1)}) / ${(HALF * 2 + CELL).toFixed(1)});
        vec3 near = texture2D(uDetail, vAt.xz / 13.).rgb;
        vec3 mid = texture2D(uDetail, vAt.zx / 47. + .37).rgb;
        vec3 far = texture2D(uDetail, vAt.xz / 210. + .11).rgb;
        float rag = (near.b - .5) * .5 + (mid.g - .5) * .7;
        // Sand: pale on the crests, browner in the dips
        vec3 sand = mix(vec3(.335, .195, .092), vec3(.545, .365, .195), clamp(.5 + (far.r - .5) * 2.4 + (mid.r - .5) * 1.5 + (vAt.y - 7.) * .05, 0., 1.));
        sand *= .72 + near.r * .56;
        vec3 gravel = mix(vec3(.255, .165, .092), vec3(.38, .255, .15), mid.b) * (.55 + near.g * .9);
        float stony = ss(.46, .60, far.g * .6 + mid.b * .4 + rag * .22);
        vec3 c = mix(sand, gravel, stony * .85);
        // Scrub and damp soil along the river
        vec3 scrub = mix(vec3(.15, .148, .058), vec3(.25, .215, .098), near.b) * (.6 + near.g * .75);
        c = mix(c, scrub, ss(.3, .75, p.b + rag * .5) * .8);
        c = mix(c, vec3(.17, .125, .08) * (.6 + near.g * .7), ss(2.6, .3, vAt.y + rag) * .85);
        // Packed earth in the yards, and the track
        vec3 packed = vec3(.345, .262, .178) * (.68 + near.g * .5 + (mid.r - .5) * .35);
        c = mix(c, packed, p.a * .85);
        c = mix(c, vec3(.30, .21, .13) * (.62 + near.g * .7), ss(.25, .8, p.g + rag * .3) * .85);
        c = mix(c, packed * .9, ss(.05, .6, p.r + rag * .3) * .6);
        // Rock on the steep sides, in layers
        float steep = ss(.90, .74, n.y + rag * .1);
        float high = ss(13., 17., vAt.y);
        vec2 u = abs(n.x) > abs(n.z) ? vAt.zy : vAt.xy;
        vec3 face = texture2D(uCliff, u / vec2(15., 13.)).rgb;
        float band = sin(vAt.y * 1.05 + mid.r * 3. + far.g * 5.) * .5 + .5;
        vec3 rock = mix(vec3(.33, .165, .088), vec3(.54, .325, .185), band) * (.35 + dot(face, vec3(.45)) * 1.25);
        c = mix(c, mix(vec3(.34, .205, .112), vec3(.46, .295, .17), mid.r) * (.55 + near.g * .8), high * .8);
        c = mix(c, rock, steep);
        diffuseColor.rgb = c * mix(.42, 1., vOpen);
        vec3 sn = texture2D(uSandN, vAt.xz / 13.).xyz * 2. - 1.;
        vec3 cn = texture2D(uCliffN, u / vec2(15., 13.)).xyz * 2. - 1.;
        vec3 side = abs(n.x) > abs(n.z) ? vec3(0., cn.y, cn.x) : vec3(cn.x, cn.y, 0.);
        bumpy = normalize(n + mix(vec3(sn.x, 0., -sn.y) * .55, side * .9, steep));`,
      )
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(bumpy, 0.)).xyz);');
  };
  // How open each point is to the sky, so that hollows and the feet of cliffs are darker
  const h = land.h;
  const open = new Float32Array(SIDE * SIDE);
  const ring = [2, 4, 8].flatMap((r) => [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [Math.round(Math.cos(k * 0.785) * r), Math.round(Math.sin(k * 0.785) * r), Math.hypot(r) * CELL]));
  for (let j = 0; j < SIDE; j++)
    for (let i = 0; i < SIDE; i++) {
      let sum = 0;
      for (const [a, b, d] of ring) {
        const q = h[Math.min(SIDE - 1, Math.max(0, j + b)) * SIDE + Math.min(SIDE - 1, Math.max(0, i + a))];
        sum += clamp((q - h[j * SIDE + i]) / d, 0, 1.6);
      }
      open[j * SIDE + i] = 1 - clamp((sum / ring.length) * 1.5);
    }
  const N = 40;
  for (let cj = 0; cj < SIDE - 1; cj += N)
    for (let ci = 0; ci < SIDE - 1; ci += N) {
      const w = N + 1;
      const [pos, nor, sky] = [new Float32Array(w * w * 3), new Float32Array(w * w * 3), new Float32Array(w * w)];
      for (let b = 0; b < w; b++)
        for (let a = 0; a < w; a++) {
          const [i, j] = [ci + a, cj + b];
          const at = (x: number, z: number) => h[clamp(z, 0, SIDE - 1) * SIDE + clamp(x, 0, SIDE - 1)];
          const k = b * w + a;
          pos.set([i * CELL - HALF, h[j * SIDE + i], j * CELL - HALF], k * 3);
          const n = new THREE.Vector3(at(i - 1, j) - at(i + 1, j), CELL * 2, at(i, j - 1) - at(i, j + 1)).normalize();
          nor.set([n.x, n.y, n.z], k * 3);
          sky[k] = open[j * SIDE + i];
        }
      const idx: number[] = [];
      for (let b = 0; b < N; b++)
        for (let a = 0; a < N; a++) {
          const k = b * w + a;
          // Split each square along its flatter diagonal
          if (Math.abs(pos[k * 3 + 1] - pos[(k + w + 1) * 3 + 1]) < Math.abs(pos[(k + 1) * 3 + 1] - pos[(k + w) * 3 + 1])) idx.push(k, k + w, k + w + 1, k, k + w + 1, k + 1);
          else idx.push(k, k + w, k + 1, k + 1, k + w, k + w + 1);
        }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      geo.setAttribute('open', new THREE.BufferAttribute(sky, 1));
      geo.setIndex(idx);
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = m.receiveShadow = true;
      g.add(m);
    }
  g.add(makeRoad(land, pic));
  return g;
}

function makeRoad(land: Land, pic: Pictures): THREE.Mesh {
  const line = new Line(road);
  const [pos, uv, nor, idx]: number[][] = [[], [], [], []];
  const across = [-3.7, -1.2, 1.2, 3.7];
  const n = Math.floor(line.length / 2);
  for (let i = 0; i <= n; i++) {
    const p = line.place(i * 2);
    for (const a of across) {
      const [x, z] = [p.x - Math.cos(p.yaw) * a, p.z + Math.sin(p.yaw) * a];
      pos.push(x, Math.max(land.floor(x, z), land.onBridge(p.x, p.z, 9) ? BRIDGE.y : -9) + 0.09, z);
      uv.push(a, i * 2);
      nor.push(0, 1, 0);
    }
    if (i) for (let k = 0; k < 3; k++) {
      const b = i * 4 + k;
      idx.push(b - 4, b - 3, b, b, b - 3, b + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setIndex(idx);
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.88, envMapIntensity: 0.4, map: pic.detail, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide });
  mat.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <map_fragment>',
      `vec2 w = vMapUv; vec3 a = texture2D(map, w / vec2(9., 11.)).rgb; vec3 b = texture2D(map, w.yx / vec2(61., 37.)).rgb;
      vec3 tar = mix(vec3(.115, .105, .098), vec3(.19, .17, .15), b.g) * (.6 + a.g * .8);
      float wheel = smoothstep(.75, 0., abs(abs(w.x) - 1.9));
      tar *= 1. - wheel * .2;
      float line = step(abs(w.x), .11) * step(fract(w.y / 9.), .5) * smoothstep(.32, .5, a.b);
      tar = mix(tar, vec3(.62, .54, .36), line * .8);
      // Sand blows over it from the sides
      float edge = abs(w.x) + (a.b - .5) * 1.5 + (b.r - .5) * 2.4;
      float over = smoothstep(2.4, 3.7, edge) + smoothstep(.62, .8, b.b) * .5;
      diffuseColor.rgb = mix(tar, vec3(.42, .29, .165) * (.7 + a.r * .6), clamp(over, 0., 1.) * .9);
      diffuseColor.a = 1. - smoothstep(3.3, 3.75, abs(w.x) + (a.g - .5) * .9);`,
    );
  };
  const m = new THREE.Mesh(geo, mat);
  m.receiveShadow = true;
  return m;
}

export function makeWater(land: Land, pic: Pictures, time: { value: number }): THREE.Mesh {
  const [pos, deep, idx]: number[][] = [[], [], []];
  const n = 200;
  const w = 15;
  for (let i = 0; i <= n; i++)
    for (let k = 0; k < w; k++) {
      const z = -HALF + (i / n) * HALF * 2;
      const x = river(z) + (k / (w - 1) - 0.5) * 40;
      pos.push(x, 0, z);
      deep.push(-land.height(x, z));
      if (i && k) {
        const b = i * w + k;
        idx.push(b - w - 1, b - 1, b, b - w - 1, b, b - w);
      }
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('deep', new THREE.Float32BufferAttribute(deep, 1));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => +(i % 3 === 1)), 3));
  geo.setIndex(idx);
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.13, metalness: 0, envMapIntensity: 1.1, transparent: true });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uTime: time, uSandN: { value: pic.sandN }, uDetail: { value: pic.detail } });
    s.vertexShader = `attribute float deep; varying float vDeep; varying vec3 vAt;\n${s.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvDeep = deep; vAt = position;');
    s.fragmentShader = `uniform float uTime; uniform sampler2D uSandN, uDetail; varying float vDeep; varying vec3 vAt;\n${s.fragmentShader}`
      .replace(
        '#include <map_fragment>',
        `float foam = texture2D(uDetail, vAt.xz / 9. + vec2(0., -uTime * .05)).g;
        diffuseColor.rgb = mix(vec3(.105, .135, .095), vec3(.018, .065, .068), smoothstep(.2, 2.6, vDeep));
        float rim = smoothstep(.55, .1, vDeep + (foam - .5) * .7);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42, .38, .28), rim * .45);
        diffuseColor.a = smoothstep(-.05, .8, vDeep) * .93;`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `vec2 r1 = texture2D(uSandN, vAt.xz / 7. + vec2(.01, -.045) * uTime).xy - .5; vec2 r2 = texture2D(uSandN, vAt.zx / 11. + vec2(-.05, .02) * uTime).xy - .5;
        normal = normalize((viewMatrix * vec4(normalize(vec3(r1.x + r2.y, 1.7, r1.y + r2.x)), 0.)).xyz);`,
      );
  };
  const m = new THREE.Mesh(geo, mat);
  m.receiveShadow = true;
  return m;
}

/** Rocks, plants, walls and other things that are only there to be looked at. */
export function dress(land: Land): THREE.Group {
  const g = new THREE.Group();
  const r = rng(12);
  const lists = new Map<string, THREE.Matrix4[]>();
  const put = (name: string, x: number, z: number, yaw = 0, s = 1, y = land.floor(x, z), tall = s) => {
    if (!lists.has(name)) lists.set(name, []);
    lists.get(name)!.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(s, tall, s)));
  };
  const line = new Line(road);
  const free = (x: number, z: number) => flat({ x, z }, HOME) > 38 && Math.max(Math.abs(x - FORT.x) / 52, Math.abs(z - FORT.z) / 42) > 1 && flat({ x, z }, CRASH) > 16 && flat({ x, z }, RADAR) > 18;
  const paint = (x: number, z: number, c: number) => land.paint[(Math.round((z + HALF) / CELL) * SIDE + Math.round((x + HALF) / CELL)) * 4 + c] / 255;
  for (let i = 0; i < 90000; i++) {
    const [x, z] = [(r() - 0.5) * 760, (r() - 0.5) * 760];
    if (!free(x, z) || paint(x, z, 0) > 0.02 || paint(x, z, 1) > 0.02) continue;
    const y = land.height(x, z);
    if (y < 0.5) continue;
    const s = land.slope(x, z);
    const steep = Math.hypot(s.x, s.z);
    const dice = r();
    // Fallen rock lies at the feet of cliffs
    const foot = steep < 0.5 && Math.max(land.height(x + 7, z), land.height(x - 7, z), land.height(x, z + 7), land.height(x, z - 7)) - y > 5;
    if (foot && dice < 0.35) put(`rock_${(r() * 4) | 0}`, x, z, r() * 6.3, 0.5 + r() * r() * 2.6, y - 0.2);
    else if (steep < 0.4 && dice < 0.011) put(`rock_${(r() * 4) | 0}`, x, z, r() * 6.3, 0.3 + r() * 0.9, y - 0.1);
    else if (steep < 0.5 && y < 12) {
      const wet = paint(x, z, 2);
      if (dice < 0.02 + wet * 0.2 + smooth(0.25, 0.6, noise(x * 0.03, z * 0.03, 20)) * 0.07) put(`bush_${r() < 0.3 + wet * 0.6 ? 1 : 0}`, x, z, r() * 6.3, 0.7 + r() * 1.1, y - 0.05);
      else if (wet > 0.45 && y > 1.6 && dice > 0.955) put(`palm_${(r() * 3) | 0}`, x, z, r() * 6.3, 0.85 + r() * 0.4, y - 0.1);
    }
  }
  for (let d = 20; d < line.length; d += 42) {
    const p = line.place(d);
    if (Math.abs(p.x - BRIDGE.x) < 26 || Math.abs(p.x - FORT.x) < 60) continue;
    put('pole', p.x - Math.cos(p.yaw) * 8.5, p.z + Math.sin(p.yaw) * 8.5, p.yaw);
  }
  // The fort's walls, open where the road goes through
  const Q = Math.PI / 2;
  const [fx, fz] = [FORT.x, FORT.z];
  for (let x = -42; x <= 42; x += 6) for (const z of [-34, 35]) put('wall', fx + x, fz + z);
  for (let z = -31; z <= 32; z += 6) for (const x of [-45, 45]) if (Math.abs(z) > 6) put('wall', fx + x, fz + z, Q);
  for (const x of [-45, 45]) put('gate', fx + x, fz, Q);
  for (const [x, z, a] of [[8, 29.5, 0], [8, 18.5, Math.PI], [-26, 20, 0], [-31, 15, -Q], [-40, 6, -Q]]) put('sandbags', fx + x, fz + z, a);
  for (const [x, z, a] of [[38, 18, 1], [12, -12, 0.4], [-22, -14, 2], [38, -26, 0]]) put('crates', fx + x, fz + z, a);
  for (const [x, z] of [[27, 17], [-4, -14], [28, 32], [-38, -10]]) put('barrels', fx + x, fz + z, x);
  put('sandbags', RADAR.x + 14, RADAR.z + 12, 0.5);
  put('crates', RADAR.x - 7, RADAR.z + 6, 0.3);
  put('barrels', RADAR.x + 6, RADAR.z + 6);
  // Home
  const [hx, hz] = [HOME.x, HOME.z];
  for (const [x, z, a] of [[17, -17, 0.5], [25, -12, 0.7], [-20, -14, -0.4]]) put('tent', hx + x, hz + z, a);
  for (const [x, z, a] of [[-14, 14, 0.4], [16, 12, 1.2], [20, 8, 2]]) put('crates', hx + x, hz + z, a);
  for (const [x, z, a] of [[0, -23, Math.PI], [-24, 6, -Q], [24, 20, 0.9]]) put('sandbags', hx + x, hz + z, a);
  for (const [x, z] of [[-17, 8], [13, 17]]) put('barrels', hx + x, hz + z);
  put('downed', CRASH.x + 4, CRASH.z - 5, 2.2);
  for (const [name, at] of lists) g.add(many(name, at));
  const b = model('bridge');
  b.position.set(BRIDGE.x, BRIDGE.y, BRIDGE.z);
  b.rotation.y = BRIDGE.yaw;
  g.add(b, makePad(land));
  return g;
}

function makePad(land: Land): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const p = c.getContext('2d')!;
  p.fillStyle = '#6d675d';
  p.fillRect(0, 0, 256, 256);
  const r = rng(3);
  for (let i = 0; i < 9000; i++) {
    p.fillStyle = r() < 0.5 ? 'rgba(40,34,28,.12)' : 'rgba(190,160,115,.13)';
    p.fillRect(r() * 256, r() * 256, 1 + r() * 2, 1 + r() * 2);
  }
  p.strokeStyle = p.fillStyle = 'rgba(226,216,190,.82)';
  p.lineWidth = 9;
  p.beginPath();
  p.arc(128, 128, 98, 0, 7);
  p.stroke();
  p.fillRect(88, 78, 17, 100);
  p.fillRect(151, 78, 17, 100);
  p.fillRect(100, 119, 56, 17);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  const m = new THREE.Mesh(new THREE.BoxGeometry(20, 0.3, 20), new THREE.MeshStandardMaterial({ map: t, roughness: 0.9, envMapIntensity: 0.4 }));
  m.position.set(HOME.x, land.floor(HOME.x, HOME.z) + 0.02, HOME.z);
  m.receiveShadow = true;
  return m;
}

/** A small picture of the whole map. */
export function drawMap(land: Land, size: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const p = c.getContext('2d')!;
  const img = p.createImageData(size, size);
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const [x, z] = [((i + 0.5) / size - 0.5) * 660, ((j + 0.5) / size - 0.5) * 660];
      const y = land.height(x, z);
      const s = land.slope(x, z);
      const light = clamp(0.75 - s.x * 0.45 - s.z * 0.15, 0.3, 1.25);
      let rgb = y < 0 ? [44, 88, 92] : y > 15 ? [176, 122, 80] : [188, 150, 104];
      if (land.paint[(Math.round((z + HALF) / CELL) * SIDE + Math.round((x + HALF) / CELL)) * 4] > 90) rgb = [70, 64, 58];
      img.data.set([...rgb.map((v) => v * (y < 0 ? 1 : light)), 255], (j * size + i) * 4);
    }
  p.putImageData(img, 0, 0);
  return c;
}
