// Draws the land: ground, water, roads, and everything that just stands there. A zone is too big to hold at once, so the
// ground and its scenery are made in squares as you come near, and thrown away behind you.
import { asset } from './asset';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FRONT, Line, type Land } from './land';
import { many, model, wind } from './models';
import { Scenery, tips, type Thing } from './scenery';
import { clamp, rng } from './util';
import type { Rail, SiteKind, Zone } from './zone';
import { Windsock } from './windsock';

export interface Pictures {
  detail: THREE.Texture;
  cliff: THREE.Texture;
  sandN: THREE.Texture;
  cliffN: THREE.Texture;
}
export async function loadPictures(): Promise<Pictures> {
  const get = async (name: string, color = false) => {
    const t = await new THREE.TextureLoader().loadAsync(asset(`ground/${name}.jpg`));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const [detail, cliff, sandN, cliffN] = await Promise.all([get('detail'), get('cliff', true), get('sand_n'), get('cliff_n')]);
  return { detail, cliff, sandN, cliffN };
}

/** Squares of this many cells. */
/** Turns the grey heap into mud brick. */
const MUD = new THREE.Color(2.1, 1.45, 0.88);
const N = 40;
/** How far from the middle of the picture things are made, and thrown away. */
const NEAR = 235;
const GONE = 330;

function groundLook(land: Land, pic: Pictures, paint: THREE.DataTexture, more: THREE.DataTexture): THREE.Material {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.96, envMapIntensity: 0.35 });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uPaint: { value: paint }, uMore: { value: more }, uDetail: { value: pic.detail }, uCliff: { value: pic.cliff }, uSandN: { value: pic.sandN }, uCliffN: { value: pic.cliffN } });
    s.vertexShader = `varying vec3 vAt; varying vec3 vN;\n${s.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position; vN = normal;');
    s.fragmentShader = `uniform sampler2D uPaint, uMore, uDetail, uCliff, uSandN, uCliffN; varying vec3 vAt; varying vec3 vN;
      float ss(float a, float b, float x) { return smoothstep(a, b, x); }
      vec3 bumpy; float wetness = 0.; \n${s.fragmentShader}`
      .replace(
        '#include <map_fragment>',
        `vec3 n = normalize(vN);
        vec2 at = (vAt.xz + ${(land.half + land.cell / 2).toFixed(1)}) / ${(land.half * 2 + land.cell).toFixed(1)};
        vec4 p = texture2D(uPaint, at); vec4 m = texture2D(uMore, at);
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
        ${land.zone.green ? `// Grass, worn thin in places
        vec3 grass = mix(vec3(.060, .092, .020), vec3(.165, .190, .052), clamp(.5 + (far.r - .5) * 2.6 + (mid.r - .5) * 1.4, 0., 1.)) * (.55 + near.g * .85);
        c = mix(c * vec3(.62, .62, .56), grass, .72 + .28 * ss(.35, .6, mid.b + rag * .5));
        c = mix(c, vec3(.045, .080, .018) * (.6 + near.g * .9), ss(.35, .8, p.b + rag * .5) * .7);` : ''}
        // Mud by the river; by the sea a pale beach, dark where the waves reach
        float low = 1. - ss(.3, 2.6, vAt.y + rag);
        c = mix(c, vec3(.17, .125, .08) * (.6 + near.g * .7), low * ss(.02, .3, p.b) * .85);
        float beach = (1. - ss(2.2, 4.6, vAt.y + rag)) * (1. - ss(.02, .3, p.b))${land.zone.green ? ' * ss(860., 940., vAt.z + rag * 20.)' : ''};
        c = mix(c, vec3(.60, .455, .285) * (.74 + near.r * .5), beach * .85);
        c = mix(c, c * vec3(.52, .50, .50), (1. - ss(.25, .8, vAt.y + (mid.r - .5) * .5)) * beach);
        // Dry riverbeds: washed gravel
        c = mix(c, mix(vec3(.50, .39, .265), vec3(.40, .30, .20), mid.b) * (.62 + near.g * .75), ss(.2, .8, m.g + rag * .5) * .8);
        // Fields, in rows
        float crop = ss(.16, .3, m.r + rag * .06 * step(.13, m.r));
        ${land.zone.green ? '' : `// Dunes: clean golden sand with ripples, and no rock on their steep side
        float drift = ss(.01, .09, m.r) * (1. - ss(.12, .16, m.r));
        float ripple = sin(dot(vAt.xz, vec2(1.9, 2.6)) + mid.r * 9.) * .5 + .5;
        c = mix(c, mix(vec3(.47, .285, .135), vec3(.64, .425, .22), clamp(.35 + (vAt.y - 8.) * .035 + (mid.r - .5) * .9, 0., 1.)) * (.82 + near.r * .26 + ripple * .09), drift);`}
        float rows = sin((m.r > .68 ? vAt.x : vAt.z) * 2.9 + (near.r - .5) * 1.5) * .5 + .5;
        vec3 green = m.r > .82 ? vec3(.36, .285, .10) : m.r > .5 ? vec3(.105, .145, .035) : vec3(.17, .185, .06);
        ${land.zone.green ? `// Rice: young plants in shallow water, tall green, or ripe. A low bank runs round each field
        float shoots = ss(.45, .8, rows * .75 + near.b * .5);
        vec3 rice = m.r > .82 ? mix(vec3(.20, .165, .045), vec3(.34, .29, .085), shoots) : m.r > .5 ? mix(vec3(.045, .085, .015), vec3(.115, .185, .030), shoots) : mix(vec3(.10, .135, .135), vec3(.085, .145, .030), shoots * .75);
        wetness = crop * (1. - ss(.44, .5, m.r)) * (1. - shoots * .7);
        c = mix(c, rice * (.75 + near.g * .5), crop * .95);
        c = mix(c, vec3(.16, .125, .07) * (.7 + near.g * .6), ss(.02, .10, m.r) * (1. - ss(.16, .30, m.r)) * .8);` : 'c = mix(c, mix(vec3(.20, .135, .08), green, ss(.25, .7, rows + (near.b - .5) * .6)) * (.65 + near.g * .7), crop * .92);'}
        // Packed earth in the yards, and the track
        vec3 packed = vec3(.345, .262, .178) * (.68 + near.g * .5 + (mid.r - .5) * .35);
        c = mix(c, packed, p.a * .85);
        c = mix(c, vec3(.30, .21, .13) * (.62 + near.g * .7), ss(.25, .8, p.g + rag * .3) * .85);
        c = mix(c, packed * .9, ss(.05, .6, p.r + rag * .3) * .6);
        // Rock on the steep sides, in layers
        float steep = ss(.90, .74, n.y + rag * .1)${land.zone.green ? '' : ' * (1. - drift)'};
        float high = ss(13., 17., vAt.y);
        vec2 u = abs(n.x) > abs(n.z) ? vAt.zy : vAt.xy;
        vec3 face = texture2D(uCliff, u / vec2(15., 13.)).rgb;
        float band = sin(vAt.y * 1.05 + mid.r * 3. + far.g * 5.) * .5 + .5;
        vec3 rock = mix(vec3(.33, .165, .088), vec3(.54, .325, .185), band) * (.35 + dot(face, vec3(.45)) * 1.25);
        ${land.zone.green ? `// Grey limestone, stained dark, with green on every ledge
        rock = mix(vec3(.20, .195, .175), vec3(.44, .43, .385), clamp(face.g * 1.5 + (mid.r - .5) * .8, 0., 1.)) * (.5 + face.r * .9);
        rock = mix(rock, vec3(.050, .078, .022) * (.6 + near.g), ss(.47, .60, mid.g * .55 + near.b * .45 + n.y * .12));` : 'c = mix(c, mix(vec3(.34, .205, .112), vec3(.46, .295, .17), mid.r) * (.55 + near.g * .8), high * .8);'}
        ${land.zone.green ? `// Riverbanks are earth with roots and grass, not rock
        rock = mix(rock, mix(vec3(.13, .092, .05), vec3(.075, .098, .026), ss(.4, .62, mid.g * .5 + near.b * .5)) * (.6 + near.g * .8), 1. - ss(5.4, 8.5, vAt.y + rag * 2.));` : ''}
        c = mix(c, rock, steep);
        ${land.zone.night ? '// Moonlight takes the brown out of everything, so there is more of it to begin with\n        c *= vec3(1.45, 1.1, .74);' : ''}
        diffuseColor.rgb = c * mix(.42, 1., m.b);
        vec3 sn = texture2D(uSandN, vAt.xz / 13.).xyz * 2. - 1.;
        vec3 cn = texture2D(uCliffN, u / vec2(15., 13.)).xyz * 2. - 1.;
        vec3 side = abs(n.x) > abs(n.z) ? vec3(0., cn.y, cn.x) : vec3(cn.x, cn.y, 0.);
        bumpy = normalize(n + mix(vec3(sn.x, 0., -sn.y) * .55, side * .9, steep));`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .16, wetness);')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(mix(bumpy, vec3(0., 1., 0.), wetness * .85), 0.)).xyz);');
  };
  return mat;
}
function waterLook(pic: Pictures, time: { value: number }, lake: { value: THREE.Vector4 }, dam: { value: THREE.Vector2 }): THREE.Material {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.13, metalness: 0, envMapIntensity: 1.1, transparent: true });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uTime: time, uSandN: { value: pic.sandN }, uDetail: { value: pic.detail } });
    s.uniforms.uLake = lake;
    s.uniforms.uDam = dam;
    // The lake lies higher than the rest, and the flood comes from the dam in a ring
    s.vertexShader = `attribute float deep, sea; uniform vec4 uLake; uniform vec2 uDam; varying float vDeep, vSea, vMud; varying vec3 vAt;\n${s.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      float rise = position.z <= uLake.x ? uLake.y : uLake.z > 0. ? uLake.w * (1. - smoothstep(uLake.z - ${FRONT.toFixed(1)}, uLake.z, distance(position.xz, uDam))) : 0.;
      transformed.y += rise; vDeep = deep + rise; vSea = sea; vMud = uLake.z > 0. ? clamp(rise, 0., 1.) : 0.; vAt = position;`);
    s.fragmentShader = `uniform float uTime; uniform sampler2D uSandN, uDetail; varying float vDeep, vSea, vMud; varying vec3 vAt;\n${s.fragmentShader}`
      .replace(
        '#include <map_fragment>',
        `float foam = texture2D(uDetail, vAt.xz / 9. + vec2(0., -uTime * .05)).g;
        diffuseColor.rgb = mix(vec3(.105, .15, .11), vec3(.018, .068, .072), smoothstep(.2, 2.6, vDeep));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.008, .042, .066), smoothstep(3., 8., vDeep));
        float rim = smoothstep(.55, .1, vDeep + (foam - .5) * .7);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42, .38, .28), rim * .45);
        // Waves run up the beach
        float swash = sin(vDeep * 5.5 + uTime * .9 + foam * 3.) * .5 + .5;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.62, .60, .52), vSea * smoothstep(1.3, .15, vDeep) * smoothstep(.62, .95, swash * .75 + foam * .45) * .8);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.17, .125, .07), vec3(.42, .36, .25), smoothstep(.55, .75, foam)), vMud * .85);
        diffuseColor.a = smoothstep(-.05, .8, vDeep) * mix(.93, .97, smoothstep(3., 6., vDeep));`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `vec2 r1 = texture2D(uSandN, vAt.xz / 7. + vec2(.01, -.045) * uTime).xy - .5; vec2 r2 = texture2D(uSandN, vAt.zx / 11. + vec2(-.05, .02) * uTime).xy - .5;
        normal = normalize((viewMatrix * vec4(normalize(vec3(r1.x + r2.y, 1.7, r1.y + r2.x)), 0.)).xyz);`,
      );
  };
  return mat;
}
/** White water. `uv.y` is how many meters it has run. */
function pouring(pic: Pictures, time: { value: number }): THREE.Material {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.3, envMapIntensity: 0.8, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  mat.defines = { USE_UV: '' };
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uTime: time, uDetail: { value: pic.detail } });
    s.fragmentShader = `uniform float uTime; uniform sampler2D uDetail;\n${s.fragmentShader}`.replace(
      '#include <map_fragment>',
      `float a = texture2D(uDetail, vec2(vUv.x * .55, vUv.y * .045 - uTime * .42)).g;
      float b = texture2D(uDetail, vec2(vUv.x * .9 + .3, vUv.y * .09 - uTime * .71)).r;
      float white = smoothstep(.35, .72, a * .6 + b * .5 + vUv.y * .009);
      diffuseColor.rgb = mix(vec3(.10, .19, .18), vec3(.80, .85, .83), white);
      diffuseColor.a = mix(.72, .97, white) * smoothstep(25., 19., vUv.y) * smoothstep(0., .06, vUv.x) * smoothstep(1., .94, vUv.x);`,
    );
  };
  return mat;
}
function roadLook(pic: Pictures, night = false): THREE.Material {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.88, envMapIntensity: 0.4, map: pic.detail, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide });
  mat.onBeforeCompile = (s) => {
    s.vertexShader = `attribute float fade; varying float vFade;\n${s.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFade = fade;');
    s.fragmentShader = `varying float vFade;\n${s.fragmentShader}`.replace(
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
      diffuseColor.rgb = mix(tar, vec3(.42, .29, .165) * (.7 + a.r * .6), clamp(over, 0., 1.) * .9)${night ? ' * vec3(1.5, 1.12, .72)' : ''};
      diffuseColor.a = 1. - smoothstep(3.3, 3.75, abs(w.x) + (a.g - .5) * .9);
      // Its ends run out into sand
      diffuseColor.a *= smoothstep(.0, .5, vFade + (b.r - .5) * .7 + (a.g - .5) * .4 - .12);`,
    );
  };
  return mat;
}

interface Square {
  x: number;
  z: number;
  group: THREE.Group;
  /** The copies of each model in it, and what is left of the broken ones. */
  props: Map<string, THREE.Group>;
}
/** How a fallen pole or palm lies: along the ground, whichever way that slopes. `part` is how far it has come. */
export function lying(land: Land, t: Thing, part = 1): THREE.Matrix4 {
  const a = tips(t);
  const [x, z] = [Math.sin(a), Math.cos(a)];
  const long = t.make.tall * t.size * 0.8;
  const flat = Math.PI / 2 - Math.atan2(Math.max(0, land.height(t.x + x * long, t.z + z * long)) - t.y, long) - 0.02;
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(z, 0, -x), flat * part);
  q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.yaw));
  return new THREE.Matrix4().compose(new THREE.Vector3(t.x, t.y + (t.make.stuff === 'metal' ? t.make.w * 0.7 : 0.15) * part, t.z), q, new THREE.Vector3().setScalar(t.size));
}

export class Ground {
  readonly group = new THREE.Group();
  private squares = new Map<number, Square>();
  private socks = new Set<Windsock>();
  private readonly size: number;
  private ground: THREE.Material;
  private water: THREE.Material;
  private road: THREE.Material;
  private textures: THREE.DataTexture[];
  /** Water running down the dam's chutes. */
  private pours: THREE.Mesh[] = [];
  /** The dam whole and broken, its three gates with the water that comes when they go, and the town's flood gate. */
  private works: { whole: THREE.Object3D; broken: THREE.Object3D; gates: THREE.Object3D[]; spill: THREE.Mesh[]; door: THREE.Object3D | null } | null = null;
  private lake = { value: new THREE.Vector4() };
  private dam = { value: new THREE.Vector2() };
  /** Which props stand in which square. */
  private stand = new Map<number, Map<string, number[]>>();
  /** Still falling, so not lying there yet. */
  readonly falling = new Set<number>();
  private stale = new Map<number, Set<string>>();
  private readonly index: THREE.BufferAttribute[] = [];
  private bridges: { whole: THREE.Object3D[]; broken: THREE.Object3D }[] = [];
  /** The road's surface on each bridge. */
  private decks = new Map<number, THREE.Object3D[]>();

  constructor(private land: Land, pic: Pictures, time: { value: number }) {
    const { zone, side } = land;
    this.size = N * land.cell;
    this.textures = [zone.paint, zone.more].map((d) => {
      const t = new THREE.DataTexture(d, side, side, THREE.RGBAFormat);
      t.magFilter = t.minFilter = THREE.LinearFilter;
      t.needsUpdate = true;
      return t;
    });
    this.ground = groundLook(land, pic, this.textures[0], this.textures[1]);
    const l = zone.lake;
    this.dam.value.set(l?.x ?? 0, l?.z ?? 0);
    this.flow();
    this.water = waterLook(pic, time, this.lake, this.dam);
    // Fires and lamps shimmer on the water by night, instead of lying on it like balls
    if (land.zone.night) (this.water as THREE.MeshStandardMaterial).roughness = 0.42;
    this.road = roadLook(pic, !!land.zone.night);
    for (const [name, at] of Object.entries(zone.props))
      for (let i = 0; i < at.length; i += 5) {
        const k = this.key(at[i], at[i + 2]);
        let s = this.stand.get(k);
        if (!s) this.stand.set(k, (s = new Map()));
        const l = s.get(name);
        if (l) l.push(i);
        else s.set(name, [i]);
      }
    for (const r of zone.roads) if (r.kind === 'road') this.makeRoad(new Line(r.points));
    if (zone.rail) this.makeRails(zone.rail);
    const concrete = new THREE.MeshStandardMaterial({ color: 0x7d7465, roughness: 0.95, envMapIntensity: 0.4 });
    zone.bridges.forEach((q, i) => {
      const [whole, broken] = ['bridge', 'bridge_down'].map((name) => {
        const b = model(name);
        b.position.set(q.x, q.y, q.z);
        b.rotation.y = q.yaw;
        b.scale.x = q.half / 23;
        // Over a gorge the piers go all the way down
        if (q.y > 7) for (const x of [-8, 8]) {
          const pier = new THREE.Mesh(new THREE.BoxGeometry(1.8, q.y, 6.6), concrete);
          pier.position.set(x, -9 - q.y / 2, 0);
          pier.castShadow = pier.receiveShadow = true;
          b.add(pier);
        }
        this.group.add(b);
        return b;
      });
      broken.visible = false;
      this.bridges[i] = { whole: [whole, ...(this.decks.get(i) ?? [])], broken };
    });
    if (l) {
      const falls = pouring(pic, time);
      const pour = (x: number, wide: number, line: number[][]) => {
        const geo = new THREE.PlaneGeometry(1, 1, 4, line.length - 1);
        const [p, uv] = [geo.attributes.position, geo.attributes.uv];
        for (let k = 0, run = 0; k < line.length; k++) {
          if (k) run += Math.hypot(line[k][0] - line[k - 1][0], line[k][1] - line[k - 1][1]);
          for (let a = 0; a < 5; a++) {
            const i = k * 5 + a;
            p.setXYZ(i, l.x + x + (a - 2) * wide * (k < line.length - 1 ? 1 : 1.5), line[k][0], l.z + 6 + line[k][1]);
            uv.setXY(i, a / 4, run);
          }
        }
        geo.computeVertexNormals();
        geo.computeBoundingSphere();
        const m = new THREE.Mesh(geo, falls);
        m.receiveShadow = true;
        m.renderOrder = 3;
        this.group.add(m);
        return m;
      };
      // Down the chutes, then out over their feet
      this.pours = [-42, -32, 32, 42].map((x) => pour(x, 1.24, [[17.4, 3.9], [16.4, 5.2], [8, 10.4], [1.2, 14.7], [0.25, 17], [0.12, 23]]));
      const set = (name: string, x: number, y: number, z: number, yaw = 0) => {
        const o = model(name);
        o.position.set(x, y, z);
        o.rotation.y = yaw;
        this.group.add(o);
        return o;
      };
      const gate = zone.floodgate;
      let door: THREE.Object3D | null = null;
      if (gate) {
        door = set('flood_door', gate.x, 6.5, gate.z, gate.yaw);
        for (const o of [door, set('flood_gate', gate.x, 0, gate.z, gate.yaw)]) o.scale.x = gate.half / 23;
      }
      this.works = {
        whole: set('dam', l.x, 0, l.z + 6), broken: set('dam_broken', l.x, 0, l.z + 6), door,
        gates: [-16, 0, 16].map((x) => set('dam_gate', l.x + x, 11.5, l.z + 3.8)),
        spill: [-16, 0, 16].map((x) => pour(x, 3.2, [[16.4, -4], [15.6, 0], [12.6, 4.5], [7, 10], [1.4, 15.4], [0.3, 19], [0.14, 30]])),
      };
    }
    this.group.add(makePad(land));
  }
  private key(x: number, z: number): number {
    return Math.floor((x + this.land.half) / this.size + 500) * 1000 + Math.floor((z + this.land.half) / this.size + 500);
  }

  /** The railway in pieces of about 4 m, so that a broken one can be left out. */
  private pieces: { x: number; z: number; mesh: THREE.InstancedMesh[]; i: number; m: THREE.Matrix4; out: boolean }[] = [];
  private makeRails({ points, y }: Rail): void {
    const steel = new THREE.MeshStandardMaterial({ color: 0x8b7f74, metalness: 0.7, roughness: 0.45 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x4a3829, roughness: 0.95 });
    const box = (w: number, h: number, d: number, x: number, up: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, up, z);
    const shapes = [mergeGeometries([-0.76, 0.76].map((x) => box(0.13, 0.16, 1.03, x, 0.06, 0)))!, mergeGeometries([-0.4, -0.2, 0, 0.2, 0.4].map((z) => box(2.5, 0.14, 0.075, 0, -0.06, z)))!];
    const EACH = 48;
    for (let from = 0; from < points.length - 1; from += EACH) {
      const n = Math.min(EACH, points.length - 1 - from);
      const mesh = [steel, wood].map((look, k) => new THREE.InstancedMesh(shapes[k], look, n));
      for (let i = 0; i < n; i++) {
        const [a, b, ya, yb] = [points[from + i], points[from + i + 1], y[from + i], y[from + i + 1]];
        const long = Math.hypot(b.x - a.x, b.z - a.z) || 0.01;
        const [x, z] = [(a.x + b.x) / 2, (a.z + b.z) / 2];
        const m = new THREE.Matrix4().compose(new THREE.Vector3(x, (ya + yb) / 2 + 0.12, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.atan2(yb - ya, long), Math.atan2(b.x - a.x, b.z - a.z), 0, 'YXZ')), new THREE.Vector3(1, 1, long));
        for (const q of mesh) q.setMatrixAt(i, m);
        this.pieces.push({ x, z, mesh, i, m, out: false });
      }
      for (const q of mesh) {
        q.computeBoundingSphere();
        q.receiveShadow = true;
        this.group.add(q);
      }
    }
  }
  rails(cuts: { x: number; z: number }[]): void {
    const none = new THREE.Matrix4().makeScale(0, 0, 0);
    for (const p of this.pieces) {
      const out = cuts.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < 6);
      if (out === p.out) continue;
      p.out = out;
      for (const q of p.mesh) {
        q.setMatrixAt(p.i, out ? none : p.m);
        q.instanceMatrix.needsUpdate = true;
      }
    }
  }

  /** Shows which bridges still stand. */
  sync(land: Land, door = 0): void {
    const w = this.works;
    if (w) {
      this.flow();
      w.whole.visible = !land.broken;
      w.broken.visible = land.broken;
      for (const m of this.pours) m.visible = !land.broken;
      w.gates.forEach((g, i) => (g.visible = !land.broken && !land.open[i]));
      w.spill.forEach((m, i) => (m.visible = !land.broken && land.open[i]));
      if (w.door) w.door.position.y = 6.5 * (1 - door);
    }
    land.bridges.forEach((b, i) => {
      const { whole, broken } = this.bridges[i];
      if (broken.visible === b.down) return;
      broken.visible = b.down;
      for (const o of whole) o.visible = !b.down;
    });
  }

  /** Something fell: its square is drawn again without it. */
  broke(t: Thing): void {
    const k = this.key(t.x, t.z);
    if (!this.squares.has(k)) return;
    let s = this.stale.get(k);
    if (!s) this.stale.set(k, (s = new Set()));
    s.add(t.name);
  }
  private freshen(): void {
    for (const [k, names] of this.stale) {
      const s = this.squares.get(k);
      if (!s) continue;
      for (const name of names) {
        const old = s.props.get(name);
        if (old) {
          s.group.remove(old);
          if (name === 'windsock') this.dropSocks(old);
          old.traverse((o) => o instanceof THREE.InstancedMesh && o.dispose());
        }
        const g = this.makeProps(name, this.stand.get(k)!.get(name)!);
        s.group.add(g);
        s.props.set(name, g);
        g.updateMatrixWorld(true);
      }
    }
    this.stale.clear();
  }

  /** Makes what is near. `all` makes everything at once, for a start or a jump; otherwise a little per frame. */
  update(x: number, z: number, all = false): void {
    this.freshen();
    const { size, squares } = this;
    const half = this.land.half;
    for (const [k, s] of squares)
      if (Math.hypot(s.x - x, s.z - z) > GONE) {
        this.group.remove(s.group);
        this.dropSocks(s.props.get('windsock'));
        s.group.traverse((o) => {
          if (o instanceof THREE.InstancedMesh) o.dispose();
          else if (o instanceof THREE.Mesh) o.geometry.dispose();
        });
        squares.delete(k);
      }
    const want: [number, number, number, number][] = [];
    const c = (v: number) => Math.floor((v + half) / size);
    for (let j = c(z - NEAR); j <= c(z + NEAR); j++)
      for (let i = c(x - NEAR); i <= c(x + NEAR); i++) {
        const k = (i + 500) * 1000 + j + 500;
        if (squares.has(k)) continue;
        const d = Math.hypot((i + 0.5) * size - half - x, (j + 0.5) * size - half - z);
        if (d < NEAR) want.push([d, i, j, k]);
      }
    want.sort((a, b) => a[0] - b[0]);
    // The nearest first. More at once if you are about to see the edge
    const n = all ? want.length : want.length && want[0][0] < 170 ? 4 : 1;
    for (const [, i, j, k] of want.slice(0, n)) {
      const group = new THREE.Group();
      this.makeSquare(group, i * N, j * N);
      const props = new Map<string, THREE.Group>();
      for (const [name, l] of this.stand.get(k) ?? []) {
        const g = this.makeProps(name, l);
        props.set(name, g);
        group.add(g);
      }
      group.updateMatrixWorld(true);
      group.matrixWorldAutoUpdate = false;
      squares.set(k, { x: (i + 0.5) * size - half, z: (j + 0.5) * size - half, group, props });
      this.group.add(group);
    }
  }

  private makeProps(name: string, l: number[]): THREE.Group {
    const { things, zone } = this.land;
    const at = zone.props[name];
    const lean = zone.lean?.[name];
    const ids = things.ids[name];
    const up = new THREE.Vector3(0, 1, 0);
    const q = new THREE.Quaternion();
    const whole: THREE.Matrix4[] = [];
    const rest = new Map<string, THREE.Matrix4[]>();
    const leave = (what: string, m: THREE.Matrix4) => rest.set(what, [...(rest.get(what) ?? []), m]);
    for (const i of l) {
      const id = ids?.[i / 5] ?? -1;
      if (id < 0 || things.stands(id)) {
        if (lean) {
          const [tilt, sx, sy] = lean.subarray((i / 5) * 3);
          whole.push(new THREE.Matrix4().compose(new THREE.Vector3(at[i], at[i + 1], at[i + 2]), q.setFromEuler(new THREE.Euler(0, at[i + 3], tilt, 'YXZ')), new THREE.Vector3(sx, sy, 1)));
          continue;
        }
        whole.push(new THREE.Matrix4().compose(new THREE.Vector3(at[i], at[i + 1], at[i + 2]), q.setFromAxisAngle(up, at[i + 3]), new THREE.Vector3(at[i + 4], at[i + 4], at[i + 4])));
        continue;
      }
      const t = things.things[id];
      if (t.make.rest === 'none' || this.falling.has(id)) continue;
      if (t.make.rest === 'tip') {
        leave(name, lying(this.land, t));
        continue;
      }
      const heap = t.make.rest === 'heap';
      const m = heap ? Scenery.middle(t) : t;
      // Heaps are turned by half now and then, so that a row of them doesn't look stamped
      q.setFromAxisAngle(up, t.yaw + (heap && id % 2 ? Math.PI : 0));
      leave(heap ? (t.make.stuff === 'adobe' ? 'adobe' : 'rubble') : t.make.rest, new THREE.Matrix4().compose(new THREE.Vector3(m.x, t.y - 0.05, m.z), q, heap ? new THREE.Vector3(...Scenery.heap(t)) : new THREE.Vector3(1, 1, 1)));
    }
    const g = new THREE.Group();
    if (name === 'windsock') {
      for (const m of whole) {
        const sock = new Windsock();
        // The mast inherits the placement and scale, but not the base's heading.
        m.decompose(sock.position, q, sock.scale);
        g.add(sock);
        this.socks.add(sock);
      }
    } else if (whole.length) g.add(many(name, whole, true, 1e6));
    for (const [what, list] of rest) g.add(many(what === 'adobe' ? 'rubble' : what, list, true, 1e6, what === 'adobe' ? MUD : undefined));
    return g;
  }

  /** The prevailing breeze follows the smoke; nearby rotor wash pushes outward. */
  blow(dt: number): void {
    const { x, y, z, w } = wind.wash.value;
    const t = wind.time.value;
    const east = 4.25 + 2.9 * Math.sin(t * 0.63) + 0.85 * Math.sin(t * 1.27 + 0.7);
    const south = 0.3 + 0.95 * Math.sin(t * 0.39 + 0.8);
    for (const sock of this.socks) {
      const dx = sock.position.x - x, dz = sock.position.z - z;
      const d = Math.hypot(dx, dz);
      const up = y - sock.position.y;
      const wash = 12 * w * (1 - THREE.MathUtils.smoothstep(d, 4, 30)) * (1 - THREE.MathUtils.smoothstep(up, 8, 36)) / Math.max(4, d);
      sock.blow(t, dt, east + dx * wash, south + dz * wash);
    }
  }

  private dropSocks(group?: THREE.Group): void {
    if (!group) return;
    for (const sock of [...group.children]) if (sock instanceof Windsock) {
      this.socks.delete(sock);
      sock.removeFromParent();
      sock.dispose();
    }
  }

  /** Tells the water how high it stands. */
  flow(): void {
    const l = this.land.zone.lake;
    this.lake.value.set(l ? l.z : -1e9, this.land.lake, this.land.surge, l?.flood ?? 0);
  }
  /** One square of ground, and of water if there is any. Past the edge of the map the last heights carry on. */
  private makeSquare(group: THREE.Group, ci: number, cj: number): void {
    const { h, side, cell, half } = this.land;
    const w = N + 1;
    const edge = (v: number) => (v < 0 ? 0 : v > side - 1 ? side - 1 : v);
    const at = (i: number, j: number) => h[edge(j) * side + edge(i)];
    const [pos, nor] = [new Float32Array(w * w * 3), new Int8Array(w * w * 4)];
    let [low, high] = [99, -99];
    for (let b = 0, o = 0; b < w; b++)
      for (let a = 0; a < w; a++, o++) {
        const [i, j] = [ci + a, cj + b];
        const y = at(i, j);
        if (y < low) low = y;
        if (y > high) high = y;
        pos[o * 3] = i * cell - half;
        pos[o * 3 + 1] = y;
        pos[o * 3 + 2] = j * cell - half;
        const [nx, ny, nz] = [at(i - 1, j) - at(i + 1, j), cell * 2, at(i, j - 1) - at(i, j + 1)];
        const l = 127 / Math.hypot(nx, ny, nz);
        nor[o * 4] = nx * l;
        nor[o * 4 + 1] = ny * l;
        nor[o * 4 + 2] = nz * l;
      }
    if (high > -5.5) {
      const idx = new Uint16Array(N * N * 6);
      for (let b = 0, o = 0; b < N; b++)
        for (let a = 0; a < N; a++, o += 6) {
          const k = b * w + a;
          // Split each square along its flatter diagonal
          if (Math.abs(pos[k * 3 + 1] - pos[(k + w + 1) * 3 + 1]) < Math.abs(pos[(k + 1) * 3 + 1] - pos[(k + w) * 3 + 1])) idx.set([k, k + w, k + w + 1, k, k + w + 1, k + 1], o);
          else idx.set([k, k + w, k + 1, k + 1, k + w, k + w + 1], o);
        }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true));
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
      const m = new THREE.Mesh(geo, this.ground);
      m.castShadow = m.receiveShadow = true;
      group.add(m);
    }
    const l = this.land.zone.lake;
    if (low < 0.3 + (l ? (cj * cell - half <= l.z ? l.y : l.flood) : 0)) group.add(this.makeWater(ci, cj, at));
  }
  private makeWater(ci: number, cj: number, at: (i: number, j: number) => number): THREE.Mesh {
    const { cell, half } = this.land;
    const w = N / 2 + 1;
    const [pos, deep, sea, nor] = [new Float32Array(w * w * 3), new Float32Array(w * w), new Float32Array(w * w), new Int8Array(w * w * 4)];
    for (let b = 0, o = 0; b < w; b++)
      for (let a = 0; a < w; a++, o++) {
        const [i, j] = [ci + a * 2, cj + b * 2];
        pos[o * 3] = i * cell - half;
        pos[o * 3 + 2] = j * cell - half;
        deep[o] = -at(i, j);
        sea[o] = this.land.paint(i * cell - half, j * cell - half, 2) > 0.02 || (this.land.zone.lake && j * cell - half < 880) ? 0 : 1;
        nor[o * 4 + 1] = 127;
      }
    if (!this.index.length) {
      const idx = new Uint16Array((w - 1) * (w - 1) * 6);
      for (let b = 0, o = 0; b < w - 1; b++) for (let a = 0; a < w - 1; a++, o += 6) idx.set([b * w + a, b * w + a + w, b * w + a + 1, b * w + a + 1, b * w + a + w, b * w + a + w + 1], o);
      this.index.push(new THREE.BufferAttribute(idx, 1));
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true));
    geo.setAttribute('deep', new THREE.BufferAttribute(deep, 1));
    geo.setAttribute('sea', new THREE.BufferAttribute(sea, 1));
    geo.setIndex(this.index[0].clone());
    // The water rises and falls in the shader, so its box has to be made taller here
    geo.computeBoundingSphere();
    geo.boundingSphere!.radius += this.land.zone.lake ? 20 : 0;
    const m = new THREE.Mesh(geo, this.water);
    m.receiveShadow = true;
    return m;
  }

  private makeRoad(line: Line): void {
    const land = this.land;
    const across = [-3.7, -1.2, 1.2, 3.7];
    const n = Math.floor(line.length / 2);
    // In lengths of 100 m, so that those out of view cost nothing
    for (let from = 0; from < n; from += 50) {
      const [pos, uv, nor, idx, fade]: number[][] = [[], [], [], [], []];
      const over = new Map<number, number[]>();
      let was = -1;
      for (let i = from; i <= Math.min(n, from + 50); i++) {
        const p = line.place(i * 2);
        const on = land.onBridge(p.x, p.z, 9);
        const deck = on?.y ?? -9;
        const now = on ? land.bridges.indexOf(on as (typeof land.bridges)[0]) : -1;
        // Both ends of a piece must be on the bridge for it to fall with it
        if (now >= 0 && now === was && !over.has(now)) over.set(now, []);
        const list = now >= 0 && now === was ? over.get(now)! : idx;
        was = now;
        for (const a of across) {
          const [x, z] = [p.x - Math.cos(p.yaw) * a, p.z + Math.sin(p.yaw) * a];
          pos.push(x, Math.max(land.floor(x, z), deck) + 0.09, z);
          uv.push(a, i * 2);
          fade.push(Math.min(1, Math.min(i, n - i) / 5));
          nor.push(0, 1, 0);
        }
        if (i > from) for (let k = 0; k < 3; k++) {
          const b = (i - from) * 4 + k;
          list.push(b - 4, b - 3, b, b, b - 3, b + 1);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      geo.setAttribute('fade', new THREE.Float32BufferAttribute(fade, 1));
      geo.setIndex(idx);
      const m = new THREE.Mesh(geo, this.road);
      m.receiveShadow = true;
      this.group.add(m);
      for (const [i, l] of over) {
        const top = new THREE.BufferGeometry();
        for (const [name, a] of Object.entries(geo.attributes)) top.setAttribute(name, a);
        top.setIndex(l);
        const d = new THREE.Mesh(top, this.road);
        d.receiveShadow = true;
        this.group.add(d);
        this.decks.set(i, [...(this.decks.get(i) ?? []), d]);
      }
    }
  }
  /** Frees everything, before another map is shown. */
  dispose(): void {
    this.update(1e6, 1e6, true);
    for (const s of this.squares.values()) this.group.remove(s.group);
    this.group.removeFromParent();
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh && o.material === this.road) o.geometry.dispose();
    });
    for (const t of this.textures) t.dispose();
    for (const m of [this.ground, this.water, this.road]) m.dispose();
  }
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
  m.position.set(land.zone.home.x, land.floor(land.zone.home.x, land.zone.home.z) + 0.02, land.zone.home.z);
  m.receiveShadow = true;
  return m;
}

/** Whether a place belongs to your base, a town or a landmark. */
const zoneOpen = (zone: Zone) => {
  const l = zone.sites.filter((s) => OPEN.includes(s.kind));
  return (x: number, z: number) => l.some((s) => Math.hypot(s.x - x, s.z - z) < Math.hypot(s.w, s.d) + 25);
};
/** What anybody can see from far away. The rest belongs to the enemy. */
export const OPEN: SiteKind[] = ['home', 'town', 'landmark'];
/** A picture of the whole map, `step` cells to a pixel. With `secret` it leaves out what the enemy built. */
export function drawMap(land: Land, step: number, secret = false): HTMLCanvasElement {
  const { h, side, half, cell, zone } = land;
  const size = Math.floor((side - 1) / step);
  const shown = zoneOpen(land.zone);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const p = c.getContext('2d')!;
  const img = p.createImageData(size, size);
  for (let j = 0, o = 0; j < size; j++)
    for (let i = 0; i < size; i++, o += 4) {
      const k = Math.min(side - 2, Math.max(1, j * step)) * side + Math.min(side - 2, Math.max(1, i * step));
      const y = h[k];
      const [gx, gz] = [(h[k + 1] - h[k - 1]) / (2 * cell), (h[k + side] - h[k - side]) / (2 * cell)];
      let [r, g, b] = zone.green ? (y > 15 ? [92, 116, 58] : [124, 142, 70]) : y > 15 ? [176, 122, 80] : [192, 153, 105];
      const tint = (a: number, x: number, y: number, z: number) => {
        r += (x - r) * a;
        g += (y - g) * a;
        b += (z - b) * a;
      };
      const deep = land.water(i * step * cell - half, j * step * cell - half) - y;
      if (deep > 0) {
        tint(1, 86, 140, 134);
        tint(clamp(deep / 7), 30, 74, 94);
      } else {
        tint((zone.more[k * 4 + 1] / 255) * 0.7, 206, 184, 140);
        tint((zone.paint[k * 4 + 2] / 255) * 0.65, 112, 110, 60);
        const yard = zone.paint[k * 4 + 3];
        if (yard && (!secret || shown(i * step * cell - half, j * step * cell - half))) tint((yard / 255) * 0.7, 146, 120, 88);
        if (zone.more[k * 4] > 40) tint(0.8, 96, 114, 52);
        else if (zone.more[k * 4] && !zone.green) tint(0.6, 226, 180, 112);
        const steep = clamp((Math.hypot(gx, gz) - 0.4) * 2);
        if (zone.green) tint(steep, 122, 122, 108);
        else tint(steep, 146, 88, 55);
        const light = clamp(0.92 + gx * 0.7 + gz * 0.3, 0.45, 1.4) * (0.6 + 0.4 * (zone.more[k * 4 + 2] / 255));
        r *= light;
        g *= light;
        b *= light;
      }
      if (zone.night) [r, g, b] = [r * 0.46, g * 0.46, b * 0.58];
      img.data[o] = r;
      img.data[o + 1] = g;
      img.data[o + 2] = b;
      img.data[o + 3] = 255;
    }
  p.putImageData(img, 0, 0);
  const at = (v: number) => ((v + half) / (half * 2)) * size;
  const m = size / (half * 2);
  p.fillStyle = '#4a3324';
  for (const b of zone.blocks) {
    if (secret && !shown(b.x, b.z)) continue;
    p.save();
    p.translate(at(b.x), at(b.z));
    p.rotate(-b.yaw);
    p.fillRect(-b.w * m, -b.d * m, b.w * 2 * m, b.d * 2 * m);
    p.restore();
  }
  p.lineJoin = p.lineCap = 'round';
  for (const road of zone.roads) {
    p.strokeStyle = road.kind === 'road' ? '#3d3530' : 'rgba(92, 68, 46, .75)';
    p.lineWidth = Math.max(road.kind === 'road' ? 1.6 : 1, (road.kind === 'road' ? 7 : 4) * m);
    p.beginPath();
    road.points.forEach((q, i) => (i ? p.lineTo(at(q.x), at(q.z)) : p.moveTo(at(q.x), at(q.z))));
    p.stroke();
  }
  return c;
}
