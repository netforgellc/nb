// Draws flights. Every spark's position is worked out on the graphics chip from its launch speed and
// the time, so nothing is stored or updated per spark and slow motion is free.
import * as THREE from 'three';
import { jetHeight, READY, SPARK_DRAG, toJets, toRocket, toShots, type Jet, type Piece, type Stand } from './pieces';
import { toShell } from './recipe';
import { swing } from './launchpad';
import { flightAt, fly, pathAt, SHELL_DRAG, type Burst, type Flight, type ShellDesign, type Motor, type StarLayer, type Vec } from './sim';

const VERT = `
attribute vec4 aRnd;   // x is shared by a star and all its sparks
attribute float aEmit; // -1 for the star itself, otherwise when along its life the spark fell off
uniform float uT, uBurn, uDrag, uTrail, uSize, uPx, uStrobe, uCrackle, uJitter, uGain, uScale;
uniform vec3 uOrigin, uA, uB;
#ifdef INKS // each star has its own color
attribute vec3 aInk;
#define A aInk
#else
#define A uA
#endif
#if defined(INKS) && !defined(TURNS)
#define B aInk
#else
#define B uB
#endif
varying vec3 vCol;
varying float vCore;
vec3 path(float t) {
  float e = (1. - exp(-uDrag * t)) / uDrag;
  return uOrigin + position * e - vec3(0., 9.81 * (t - e) / uDrag, 0.);
}
void main() {
  float burn = uBurn * (.88 + .24 * aRnd.x), a = 0., size = uSize;
  vec3 p, off = aRnd.yzw * 2. - 1.;
  vCore = 1.;
  if (uCrackle > .5) {
    float age = uT - burn * .92 - aRnd.y * 1.1;
    p = path(burn * .92) + off * vec3(3.5, 2.5, 3.5);
    a = age < 0. ? 0. : exp(-age * 20.) * 2.6;
    vCol = vec3(1., .82, .52);
  } else if (aEmit < 0.) {
    p = path(uT);
    a = 1. - smoothstep(burn * .78, burn, uT);
    float blink = step(.62, fract(uT * (5. + 3. * aRnd.y) + aRnd.z));
    a *= mix(1., mix(.12, 2.2, blink), uStrobe * smoothstep(.25, .6, uT));
    vCol = mix(A, B, smoothstep(.4, .6, uT / burn + (aRnd.y - .5) * .12));
    vCol = mix(vCol, vec3(1.6, 1.35, 1.), exp(-uT * 8.));
  } else {
    float s = aEmit * burn, age = uT - s, life = uTrail * (.45 + aRnd.y);
    p = path(s) + off * uJitter * (.25 + age) - vec3(0., 1.1 * age * age, 0.);
    float k = age < 0. ? 0. : max(0., 1. - age / life);
    float ember = smoothstep(.3, 1.2, uTrail); // long trails cool to orange, short ones keep their color
    a = k * k * mix(1.1, 2.6, ember) * (1. - ember * (.45 - .45 * sin(uT * (22. + 30. * aRnd.z) + aRnd.w * 6.3)));
    vCol = mix(mix(A, B, smoothstep(.4, .6, aEmit)), vec3(1., .42, .1), ember * (.35 + .5 * (1. - k)));
    size *= .6;
    vCore = .5;
  }
  if (p.y < .02) a = 0.; // the lake puts stars out
  vec4 mv = modelViewMatrix * vec4(p, 1.);
  if (a < .004 || mv.z > -.5 * uScale) { gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 0.; return; }
  gl_Position = projectionMatrix * mv;
  float px = size * uScale * 2. * projectionMatrix[1][1] * uPx * .5 / -mv.z;
  gl_PointSize = clamp(px, 2., 200.);
  vCol *= uGain * a * min(1., px / 2. + .2);
}`;
const FRAG = `
varying vec3 vCol;
varying float vCore;
void main() {
  float r = length(gl_PointCoord * 2. - 1.);
  if (r > 1.) discard;
  float core = exp(-r * r * 26.), halo = exp(-r * r * 9.) * (1. - r);
  float lum = max(vCol.r, max(vCol.g, vCol.b));
  gl_FragColor = vec4(vCol * (halo * .55 + core * 2.2) + mix(vCol, vec3(lum), .5) * core * .9 * vCore, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
// Fountain sparks. Each point is thrown out again and again until its layer has burned away.
// aRnd.w tells the points of one short streak apart: they are the same spark, moments earlier.
const JET_VERT = `
attribute vec4 aRnd;
attribute float aLag;
uniform float uT, uDur, uLife, uDrag, uSize, uPx, uGain, uScale, uFloor, uKind;
uniform vec3 uOrigin, uA, uB;
varying vec3 vCol;
varying float vCore;
float hash(float n) { return fract(sin(n * 127.1) * 43758.5); }
void main() {
  float life = uLife * (.6 + .5 * aRnd.x), period = uLife * 1.15;
  float cycle = floor(uT / period - aRnd.y);
  float born = (cycle + aRnd.y) * period, h = hash(cycle + aRnd.z * 91.);
  float age = uT - born - aLag, q = age / life, a = 1.;
  if (born < 0. || born > uDur || age < 0. || q > 1.) a = 0.;
  // Coughs into life, and sinks at the end
  float push = min(1., .3 + born * 2.) * (1. - .55 * smoothstep(uDur - .7, uDur, born)) * (.78 + .3 * h);
  float e = (1. - exp(-uDrag * age)) / uDrag;
  vec3 p = uOrigin + position * push * e - vec3(0., 9.81 * (age - e) / uDrag, 0.);
  if (p.y < uFloor) { p.y = uFloor + .01; a *= .35; }
  float s = uSize;
  vCol = mix(uA, uB, smoothstep(.4, .7, q));
  vCore = 1.;
  if (uKind > 2.5) { // a colored star
    a *= 1.3 * (1. - smoothstep(.8, 1., q));
  } else {
    vCol = mix(vec3(1.7, 1.35, .9), vCol, smoothstep(0., .22, q));
    a *= (1.35 - q) * (1. - smoothstep(.75, 1., q)) * (.75 + .25 * sin(uT * 40. + aRnd.x * 50.));
    float when = .4 + .5 * hash(h * 7. + aRnd.x);
    if (uKind > 1.5) { // crackle: pops into white at the end of its life
      float pop = step(.86, q) * step(.45, h);
      p += (aRnd.xyz - .5) * .35 * pop;
      a = mix(a, a > 0. ? 2.6 * (1. - (q - .86) * 7.) : 0., pop);
      vCol = mix(vCol, vec3(1.5, 1.25, .9), pop);
    } else if (uKind > .5) { // glitter: dim, then one bright flash
      float flash = exp(-pow((q - when) * 26., 2.));
      a *= .35 + 2.8 * flash;
      s *= 1. + .35 * flash;
    }
  }
  vec4 mv = modelViewMatrix * vec4(p, 1.);
  if (a < .01 || mv.z > -.25 * uScale) { gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 0.; return; }
  gl_Position = projectionMatrix * mv;
  float px = s * uScale * 2. * projectionMatrix[1][1] * uPx * .5 / -mv.z;
  gl_PointSize = clamp(px, 2., 90.);
  vCol *= uGain * a * min(1., px / 2. + .2);
}`;
// Sparks that stay roughly where a rocket left them. `position` is where each was born.
const TRACK_VERT = `
attribute vec3 aVel;
attribute vec3 aLife; // born, how long it lasts, 1 for the bright head
uniform float uT, uSize, uPx, uGain, uScale;
uniform vec3 uA;
varying vec3 vCol;
varying float vCore;
void main() {
  float age = uT - aLife.x, q = age / aLife.y;
  float a = age < 0. || q > 1. ? 0. : (1. - q) * (1. - q);
  vec3 p = position + aVel * (1. - exp(-2.5 * age)) / 2.5 - vec3(0., 1.4 * age * age, 0.);
  if (p.y < .02) a = 0.;
  vCol = mix(mix(vec3(1.8, 1.45, .95), uA, smoothstep(0., .3, q)), vec3(1., .4, .1), .45 * smoothstep(.55, 1., q));
  vCore = aLife.z;
  a *= mix(2.1 + .8 * sin(uT * 45. + aLife.x * 900.), 1.6, aLife.z);
  vec4 mv = modelViewMatrix * vec4(p, 1.);
  if (a < .01 || mv.z > -.25 * uScale) { gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 0.; return; }
  gl_Position = projectionMatrix * mv;
  float px = uSize * (1. + aLife.z) * uScale * 2. * projectionMatrix[1][1] * uPx * .5 / -mv.z;
  gl_PointSize = clamp(px, 2., 120.);
  vCol *= uGain * a * min(1., px / 2. + .2);
}`;
const SMOKE_VERT = `
attribute vec4 aRnd;
uniform float uT, uPx, uSpread, uSize;
uniform vec3 uOrigin;
varying float vA, vTurn;
void main() {
  float grow = 1. - exp(-uT * 1.6);
  vec3 p = uOrigin + position * uSpread * grow + vec3(1.5, .25, -.4) * uT;
  vec4 mv = modelViewMatrix * vec4(p, 1.);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = min(480., uSize * (.5 + aRnd.x) * (.35 + grow + uT * .09) * projectionMatrix[1][1] * uPx * .5 / -mv.z);
  vA = smoothstep(0., .5, uT) * (1. - smoothstep(4., 9., uT)) * smoothstep(1.5, 6., -mv.z);
  vTurn = aRnd.y * 6.28;
}`;
const SMOKE_FRAG = `
uniform vec3 uLit;
varying float vA, vTurn;
void main() {
  vec2 q = gl_PointCoord * 2. - 1.;
  q = mat2(cos(vTurn), sin(vTurn), -sin(vTurn), cos(vTurn)) * q;
  float r = length(q) + .16 * sin(q.x * 5. + vTurn) * cos(q.y * 6.);
  float a = 1. - smoothstep(0., 1., r);
  gl_FragColor = vec4(vec3(.028, .032, .05) + uLit, a * a * vA * .2);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const size = new THREE.Vector2();
/** Sprites must shrink when drawn into the smaller reflection picture, so ask how tall the target is. */
function trackHeight(o: THREE.Points, m: THREE.ShaderMaterial): void {
  o.onBeforeRender = (r) => {
    const t = r.getRenderTarget();
    m.uniforms.uPx.value = t ? t.height : r.getDrawingBufferSize(size).y;
    m.uniformsNeedUpdate = true;
  };
  o.frustumCulled = false;
}

interface Part {
  start: number;
  end: number;
  points: THREE.Points;
  material: THREE.ShaderMaterial;
}

function starPoints(origin: Vec, velocities: Vec[], l: StarLayer, sparks: number, jitter: number, crackle = false): Part {
  const per = crackle ? 12 : 1 + sparks;
  const n = velocities.length * per;
  const vel = new Float32Array(n * 3);
  const rnd = new Float32Array(n * 4);
  const emit = new Float32Array(n);
  velocities.forEach((v, i) => {
    const shared = velocities.length === 1 ? 0.5 : Math.random();
    for (let j = 0; j < per; j++) {
      const k = i * per + j;
      vel.set(v, k * 3);
      rnd.set([shared, Math.random(), Math.random(), Math.random()], k * 4);
      emit[k] = j === 0 ? -1 : (j - 1 + Math.random()) / sparks;
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(vel, 3));
  g.setAttribute('aRnd', new THREE.BufferAttribute(rnd, 4));
  g.setAttribute('aEmit', new THREE.BufferAttribute(emit, 1));
  const inks = !crackle && l.spots;
  if (inks) {
    const ink = new Float32Array(n * 3);
    const c = new THREE.Color();
    inks.forEach(([, , hex], i) => {
      c.set(hex);
      for (let j = 0; j < per; j++) ink.set([c.r, c.g, c.b], (i * per + j) * 3);
    });
    g.setAttribute('aInk', new THREE.BufferAttribute(ink, 3));
  }
  const material = new THREE.ShaderMaterial({
    vertexShader: VERT,
    defines: { ...(inks && { INKS: 1 }), ...(l.colorTo !== undefined && { TURNS: 1 }) },
    fragmentShader: FRAG,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    uniforms: {
      uT: { value: 0 },
      uPx: { value: 1 },
      uBurn: { value: l.burn },
      uDrag: { value: l.drag },
      uTrail: { value: Math.max(0.01, l.trail) },
      uSize: { value: l.size },
      uStrobe: { value: l.strobe ? 1 : 0 },
      uCrackle: { value: crackle ? 1 : 0 },
      uJitter: { value: jitter },
      uGain: { value: 1 },
      uScale: { value: 1 },
      uOrigin: { value: new THREE.Vector3(...origin) },
      uA: { value: new THREE.Color(l.color) },
      uB: { value: new THREE.Color(l.colorTo ?? l.color) },
    },
  });
  const points = new THREE.Points(g, material);
  trackHeight(points, material);
  return { start: 0, end: l.burn * 1.12 + Math.max(l.trail * 1.5, crackle ? 1.4 : 0), points, material };
}

/** One layer of a fountain: its sparks, and its stars if it throws any. */
function jetPoints(at: Vec, aim: Vec, j: Jet, floor: number, detail: number): Part[] {
  const up = new THREE.Vector3(...aim);
  const side = new THREE.Vector3(1, 0, 0).cross(up).normalize();
  const other = side.clone().cross(up);
  const make = (count: number, streak: number, kind: number, size: number, slow: number, colors: [number, number]): Part => {
    const n = count * streak;
    const vel = new Float32Array(n * 3);
    const rnd = new Float32Array(n * 4);
    const lag = new Float32Array(n);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const out = Math.tan(j.spread) * Math.sqrt(Math.random());
      const v = up.clone().addScaledVector(side, Math.cos(a) * out).addScaledVector(other, Math.sin(a) * out).normalize();
      v.multiplyScalar(j.speed * slow * (0.82 + Math.random() * 0.22));
      const same = [Math.random(), Math.random(), Math.random(), 0];
      for (let k = 0; k < streak; k++) {
        vel.set([v.x, v.y, v.z], (i * streak + k) * 3);
        rnd.set(same, (i * streak + k) * 4);
        lag[i * streak + k] = k * 0.007;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(vel, 3));
    g.setAttribute('aRnd', new THREE.BufferAttribute(rnd, 4));
    g.setAttribute('aLag', new THREE.BufferAttribute(lag, 1));
    const material = new THREE.ShaderMaterial({
      vertexShader: JET_VERT,
      fragmentShader: FRAG,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      uniforms: {
        uT: { value: 0 },
        uPx: { value: 1 },
        uDur: { value: j.burn },
        uLife: { value: j.life },
        uDrag: { value: SPARK_DRAG },
        uSize: { value: size },
        uKind: { value: kind },
        uGain: { value: 1 },
        uScale: { value: 1 },
        uFloor: { value: floor },
        uOrigin: { value: new THREE.Vector3(...at) },
        uA: { value: new THREE.Color(colors[0]) },
        uB: { value: new THREE.Color(colors[1]) },
      },
    });
    const points = new THREE.Points(g, material);
    trackHeight(points, material);
    return { start: 0, end: j.burn + j.life * 1.1, points, material };
  };
  const out = [make(Math.round(760 * detail), 5, { plain: 0, glitter: 1, crackle: 2 }[j.effect], 0.05, 1, [j.color, j.colorTo])];
  if (j.stars >= 0) out.push(make(Math.round(26 * Math.max(0.6, detail)), 3, 3, 0.17, 0.95, [j.stars, j.stars]));
  return out;
}

/** A rocket's sparks, thick while the motor burns and thin while it coasts, with a bright point at the front. */
function trackPoints(f: Flight, motor: Motor, detail: number): Part {
  const last = f.lands?.time ?? f.fuse;
  const pos: number[] = [];
  const vel: number[] = [];
  const life: number[] = [];
  const add = (t: number, spread: number, long: number, head: number) => {
    const p = flightAt(f, t);
    const q = flightAt(f, t + 0.03);
    pos.push(...p);
    // Sparks are blown backwards out of the motor
    vel.push(...p.map((x, i) => (x - q[i]) * 5 + (Math.random() - 0.5) * spread));
    life.push(t, long, head);
  };
  const hot = Math.min(motor.burn, last);
  for (let i = 0; i < 1900 * detail; i++) add(Math.random() * hot, 2.4, 0.7 + Math.random() * 1.7, 0);
  for (let i = 0; i < 520 * detail * (last - hot); i++) add(hot + Math.random() * (last - hot), 0.9, 0.5 + Math.random() * 1.1, 0);
  for (let t = 0; t < last; t += 0.008) add(t, 0, t < hot ? 0.07 : 0.04, 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aVel', new THREE.Float32BufferAttribute(vel, 3));
  g.setAttribute('aLife', new THREE.Float32BufferAttribute(life, 3));
  const material = new THREE.ShaderMaterial({
    vertexShader: TRACK_VERT,
    fragmentShader: FRAG,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    uniforms: { uT: { value: 0 }, uPx: { value: 1 }, uSize: { value: 0.42 }, uGain: { value: 1 }, uScale: { value: 1 }, uA: { value: new THREE.Color(motor.color) } },
  });
  const points = new THREE.Points(g, material);
  trackHeight(points, material);
  return { start: 0, end: last + 2.4, points, material };
}
/**
 * One invisible speck of every kind of spark. The browser throws a shader away when the last thing using it is gone, and
 * building it again at the next launch stops the game for a moment. These stay in the scene, so nothing is thrown away.
 */
function specks(): THREE.Object3D[] {
  const layer: StarLayer = { count: 1, layout: 'sphere', speed: 0, drag: 1, burn: 0.01, color: 0, trail: 0, size: 0.01 };
  const spots: Vec[] = [[0, 0, 0]];
  const down: Vec = [0, -50, 0]; // under the lake, where stars are put out
  const jet: Jet = { ...toJets(READY.find((p) => p.type === 'fountain') as Extract<Piece, { type: 'fountain' }>)[0], burn: 0.01, stars: -1 };
  const parts = [
    starPoints(down, spots, layer, 0, 0),
    starPoints(down, spots, { ...layer, colorTo: 1 }, 0, 0),
    starPoints(down, spots, { ...layer, spots }, 0, 0),
    starPoints(down, spots, { ...layer, spots, colorTo: 1 }, 0, 0),
    ...jetPoints(down, [0, 1, 0], jet, -60, 0.002),
    trackPoints({ start: down, velocity: spots[0], fuse: 0.01, bursts: [], dud: false, lands: null, end: 0 }, { accel: 0, burn: 0, drag: 1, wobble: 0, color: 0 }, 0),
  ];
  for (const p of parts) p.material.uniforms.uT.value = 99; // burnt out long ago
  return parts.map((p) => p.points);
}
/** What a shell, or a candle's shot, looks like on its way up. */
function tailPoints(design: ShellDesign, flight: Flight, detail: number, soft: boolean): Part {
  const t = design.tail;
  const fat = !!t && t.size > 1;
  const layer: StarLayer = {
    count: 1,
    layout: 'sphere',
    speed: 0,
    drag: SHELL_DRAG,
    burn: Math.min(flight.fuse, flight.lands?.time ?? 99),
    color: t?.color ?? 0x8a5a30,
    colorTo: t?.colorTo,
    trail: t?.trail ?? (t ? (fat ? 1.9 : 1.3) : 0.12),
    size: t?.size ?? 0.22,
    strobe: !!t?.strobe && !soft,
  };
  const sparks = design.mini ? 90 + layer.trail * (layer.size > 1 ? 460 : 240) : t ? (fat ? 620 : 420) : 60;
  const jitter = design.mini ? 0.04 + layer.trail * 0.2 : fat ? 0.95 : 0.55;
  return starPoints(flight.start, [flight.velocity], layer, Math.round(sparks * detail), jitter);
}

/** The stars, streaks and crackle of one layer of a burst. */
function layerPoints(at: Vec, layer: StarLayer, velocities: Vec[], soft: boolean, detail: number): Part[] {
  // Even a star with no trail leaves a short streak, the way eyes and cameras see fast lights
  const shown = { ...layer, strobe: !!layer.strobe && !soft, trail: layer.trail || 0.16 };
  const sparks = layer.strobe ? 0 : Math.round(Math.min(110, 28 * layer.burn) * detail);
  const out = [starPoints(at, velocities, shown, sparks, layer.trail ? 0.12 + layer.trail * 0.22 : 0.04)];
  if (layer.crackle) out.push(starPoints(at, velocities, { ...layer, size: 0.5 }, 0, 0, true));
  return out;
}

interface Smoke extends Part {
  color: THREE.Color;
}
interface Live {
  flight: Flight;
  t: number;
  parts: Part[];
  smoke: Smoke[];
  next: number;
  down: boolean;
  /** Too small to thud, splash or fill the sky. */
  mini: boolean;
  wet: boolean;
}

/** A fountain that is burning. */
interface Burning extends Pick<Live, 't' | 'parts' | 'smoke'> {
  at: Vec;
  jets: Jet[];
  end: number;
  puffIn: number;
}

export interface FxEvents {
  splash(at: Vec): void;
  /** It hit dry land. `left` is how long until it bursts, or null if it never will. */
  thud(at: Vec, left: number | null): void;
  burst(at: Vec, size: number, crackles: boolean, crackleIn: number): void;
}

export class Fireworks {
  readonly group = new THREE.Group();
  /** Cut on slower devices. */
  detail = 1;
  /** The "reduce flashing" setting. */
  soft = false;
  private live: Live[] = [];
  private fountains: Burning[] = [];
  /** Shared by every fountain that is burning. */
  private glow = new THREE.PointLight(0xffffff, 0, 0, 2);
  private lights: { light: THREE.PointLight; power: number; fade: number }[] = [];

  constructor(
    private events: FxEvents,
    private ground: (x: number, z: number) => number,
  ) {
    // A fixed set of lights: adding lights later would make the browser rebuild every material.
    this.group.add(this.glow, ...specks());
    // The same for smoke, which never fades in
    const smoke: Pick<Live, 'smoke'> = { smoke: [] };
    this.puff(smoke, [0, -50, 0], 0, 1, 0, 0.01, 0);
    for (let i = 0; i < 3; i++) {
      const light = new THREE.PointLight(0xffffff, 0, 0, 2);
      this.lights.push({ light, power: 0, fade: 1 });
      this.group.add(light);
    }
  }

  /** Bright bursts, for the colored path they throw across the water. */
  glints(pos: THREE.Vector3[], col: THREE.Color[]): void {
    this.lights.forEach(({ light }, i) => {
      pos[i].copy(light.position);
      col[i].copy(light.color).multiplyScalar(light.intensity / 42000);
    });
  }

  get busy(): number {
    return this.live.length + this.fountains.length;
  }

  /** Seconds since the newest launch. */
  get age(): number {
    return this.live.at(-1)?.t ?? 0;
  }

  launch(design: ShellDesign, start: Vec, aim: Vec): Flight {
    const flight = fly(design, start, aim, (Math.random() * 2 ** 32) >>> 0, this.ground);
    const l: Live = { flight, t: 0, parts: [], smoke: [], next: 0, down: false, mini: !!design.mini, wet: false };
    this.add(l, design.motor && flight.track ? trackPoints(flight, design.motor, this.detail) : tailPoints(design, flight, this.detail, this.soft), 0);
    if (l.mini) {
      this.puff(l, start, 0, 3, 0.5, 0.9, 0xffa040);
      this.flash(start, design.tail?.color ?? 0xffa040, 160, 6);
    } else {
      this.puff(l, start, 0, 14, 2, 3, 0xffa040);
      this.flash(start, 0xffa040, 900, 7);
    }
    this.live.push(l);
    return flight;
  }

  /** Light a fountain. The jets are its layers, in order. */
  fountain(jets: Jet[], at: Vec, aim: Vec): void {
    const b: Burning = { at, jets, t: 0, parts: [], smoke: [], end: 0, puffIn: 0 };
    const floor = Math.max(0, this.ground(at[0], at[2]));
    const crowd = Math.min(1, 5 / (this.fountains.length + 1));
    for (const j of jets) {
      for (const p of jetPoints(at, aim, j, floor, this.detail * Math.max(0.45, crowd))) this.add(b, p, j.start);
      b.end = Math.max(b.end, j.start + j.burn);
    }
    this.fountains.push(b);
  }

  private add(l: Pick<Live, 't' | 'parts'>, p: Part, start: number): void {
    p.start = start;
    p.end += start;
    p.material.uniforms.uT.value = l.t - start;
    this.group.add(p.points);
    l.parts.push(p);
  }

  private puff(l: Pick<Live, 'smoke'>, at: Vec, start: number, count: number, spread: number, puffSize: number, color: number): void {
    const n = Math.round(count * this.detail);
    const pos = new Float32Array(n * 3);
    const rnd = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3().randomDirection().multiplyScalar(0.3 + Math.random() * 0.7);
      pos.set([v.x, v.y, v.z], i * 3);
      rnd.set([Math.random(), Math.random(), 0, 0], i * 4);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aRnd', new THREE.BufferAttribute(rnd, 4));
    const material = new THREE.ShaderMaterial({
      vertexShader: SMOKE_VERT,
      fragmentShader: SMOKE_FRAG,
      depthWrite: false,
      transparent: true,
      uniforms: {
        uT: { value: 0 },
        uPx: { value: 1 },
        uSpread: { value: spread },
        uSize: { value: puffSize },
        uOrigin: { value: new THREE.Vector3(...at) },
        uLit: { value: new THREE.Color(0) },
      },
    });
    const points = new THREE.Points(g, material);
    points.renderOrder = -1;
    trackHeight(points, material);
    this.group.add(points);
    l.smoke.push({ start, end: start + 9, points, material, color: new THREE.Color(color) });
  }

  private flash(at: Vec, color: number, power: number, fade: number): void {
    const slot = this.lights.reduce((a, b) => (a.light.intensity < b.light.intensity ? a : b));
    slot.light.position.set(...at);
    slot.light.color.set(color).lerp(new THREE.Color(0xffffff), 0.2);
    slot.power = power * (this.soft ? 0.35 : 1);
    slot.fade = fade;
    slot.light.intensity = slot.power;
  }

  private open(l: Live, b: Burst): void {
    // A wildly packed shell gets fewer sparks behind each star, so it still runs smoothly
    const wanted = b.layers.reduce((n, x) => n + x.velocities.length * Math.min(110, 28 * x.layer.burn), 0);
    // and a big volley shares out what one very busy sky can hold.
    const crowd = Math.min(1, 2.5 / Math.max(1, this.live.filter((x) => !x.mini).length));
    const busy = Math.min(1, 12 / Math.max(1, this.live.filter((x) => x.mini).length));
    const budget = b.size === 1 ? 17000 : b.size > 0.7 ? 11000 : b.size > 0.5 ? 7000 : (b.size > 0.4 ? 2200 : 900) * busy;
    const share = Math.min(1, (budget * (b.size > 0.5 ? crowd : 1)) / Math.max(1, wanted));
    for (const { layer, velocities } of b.layers) {
      for (const p of layerPoints(b.at, layer, velocities, this.soft, this.detail * share)) this.add(l, p, b.time);
    }
    const main = b.layers[0]?.layer ?? { color: 0xfff0d0, burn: 1 };
    this.puff(l, b.at, b.time, b.size > 0.5 ? 26 : 5, 15 * b.size, 17 * b.size, main.color);
    this.flash(b.at, main.color, 42000 * b.size, 1.5 / main.burn + 0.35);
    const crackling = b.layers.find((x) => x.layer.crackle);
    this.events.burst(b.at, b.size, !!crackling, (crackling?.layer.burn ?? 0) * 0.9);
  }

  update(dt: number): void {
    this.burnFountains(dt);
    for (const s of this.lights) s.light.intensity *= Math.exp(-dt * s.fade);
    for (const l of this.live) {
      l.t += dt;
      const { bursts } = l.flight;
      while (l.next < bursts.length && l.t >= bursts[l.next].time) this.open(l, bursts[l.next++]);
      const { lands } = l.flight;
      if (lands && !l.down && l.t >= lands.time) {
        l.down = true;
        if (!lands.wet && !l.mini) this.events.thud(lands.at, l.flight.dud ? null : l.flight.fuse - lands.time);
      }
      if (lands?.wet && l.down && !l.wet && !l.mini) {
        l.wet = true;
        this.puff(l, [lands.at[0], 0.4, lands.at[2]], l.t, 16, 3.5, 4, 0xffa040);
        this.flash([lands.at[0], 0.6, lands.at[2]], 0xff8a30, 260, 2.5);
        this.events.splash(lands.at);
      }
      this.grow(l);
    }
    this.live = this.live.filter((l) => l.t < l.flight.fuse || l.next < l.flight.bursts.length || l.parts.length || l.smoke.length);
  }

  private grow(l: Pick<Live, 't' | 'parts' | 'smoke'>): void {
    for (const p of l.parts) {
      p.material.uniforms.uT.value = l.t - p.start;
      p.points.visible = l.t >= p.start;
    }
    for (const x of l.smoke) {
      const age = l.t - x.start;
      x.material.uniforms.uT.value = age;
      (x.material.uniforms.uLit.value as THREE.Color).copy(x.color).multiplyScalar(0.55 * Math.exp(-age * 1.1) * (this.soft ? 0.4 : 1));
    }
    l.parts = l.parts.filter((p) => this.keep(p, l.t));
    l.smoke = l.smoke.filter((p) => this.keep(p, l.t));
  }
  private burnFountains(dt: number): void {
    let power = 0;
    const at = new THREE.Vector3();
    const color = new THREE.Color(0);
    for (const b of this.fountains) {
      b.t += dt;
      const j = b.jets.find((x) => b.t >= x.start && b.t < x.start + x.burn);
      if (j) {
        const w = j.speed * (0.8 + 0.4 * Math.random() * (this.soft ? 0.3 : 1));
        power += w;
        at.add(new THREE.Vector3(b.at[0], b.at[1] + 2.4, b.at[2]).multiplyScalar(w));
        color.add(new THREE.Color(j.color).lerp(new THREE.Color(0xffd9a0), 0.35).multiplyScalar(w));
        if ((b.puffIn -= dt) <= 0) {
          b.puffIn = 1.1;
          this.puff(b, [b.at[0], b.at[1] + 0.8, b.at[2]], b.t, 5, 0.7, 2.2, j.color);
        }
      }
      this.grow(b);
    }
    this.fountains = this.fountains.filter((b) => b.t < b.end || b.parts.length || b.smoke.length);
    // Eased, so it doesn't snap when a layer changes
    this.glow.intensity += (Math.min(420, power * 8) - this.glow.intensity) * Math.min(1, dt * 14);
    if (power) {
      this.glow.position.copy(at.divideScalar(power));
      this.glow.color.copy(color.multiplyScalar(1 / power));
    }
  }

  private keep(p: Part, t: number): boolean {
    if (t <= p.end) return true;
    this.group.remove(p.points);
    p.points.geometry.dispose();
    p.material.dispose();
    return false;
  }
}

/** A small copy of the burst, opening out of the shell on the bench. Same rules, same shader. */
export class Preview {
  readonly group = new THREE.Group();
  soft = false;
  private parts: Part[] = [];
  private t = 0;
  private end = 0;
  private wait = -1;
  private next: (() => void) | null = null;
  private dark = new THREE.Mesh(
    new THREE.PlaneGeometry(12, 12),
    new THREE.MeshBasicMaterial({ color: 0x04050c, transparent: true, opacity: 0, depthTest: false, depthWrite: false, side: THREE.DoubleSide }),
  );
  private stars = new THREE.Group();

  constructor() {
    this.dark.renderOrder = 5;
    // At the bench you look the other way than from the shore. Turned round, so that nothing is back to front.
    this.stars.rotation.y = Math.PI;
    this.group.add(this.dark, this.stars);
  }

  get showing(): boolean {
    return this.parts.length > 0;
  }

  private show(p: Part, start: number, scale: number, gain: number): void {
    p.start = start;
    p.end += start;
    p.material.depthTest = false;
    p.material.uniforms.uScale.value = scale;
    p.material.uniforms.uGain.value = gain;
    p.points.renderOrder = 6;
    this.stars.add(p.points);
    this.parts.push(p);
    this.end = Math.max(this.end, p.end);
  }
  private frame(scale: number, y: number): void {
    this.stars.scale.setScalar(scale);
    this.stars.position.set(0, y, 0);
  }
  /** The whole trip of a rocket, or just its burst when `spot` is a part of the payload. */
  private playRocket(piece: Extract<Piece, { type: 'rocket' }>, spot: string | null): void {
    const design = toRocket(piece);
    const HIGH = 300;
    if (spot) {
      const f = fly({ ...design, motor: undefined, dud: false, lift: 0, fuse: 0.01 }, [0, HIGH, 0], [0, 1, 0], 7);
      const fastest = Math.max(20, ...design.layers.map((l) => l.speed / l.drag));
      const scale = 0.44 / (35 * (fastest / 35) ** 0.75);
      this.frame(scale, 0.07 - HIGH * scale);
      for (const b of f.bursts)
        for (const { layer, velocities } of b.layers) for (const p of layerPoints(b.at, layer, velocities, this.soft, 0.45)) this.show(p, b.time, scale * 1.5, spot === 'all' ? 0.6 : layer.from === spot ? 1 : 0.04);
      return;
    }
    // A different seed each time, because a wobbly rocket never does the same thing twice
    const f = fly({ ...design, fuse: Math.min(piece.fuse, 5) }, [0, HIGH, 0], [0, 1, 0], Math.floor(Math.random() * 1e6));
    const scale = 0.5 / 105;
    this.frame(scale, -0.36 - HIGH * scale);
    this.show(trackPoints(f, design.motor!, 0.7), 0, scale * 4.5, 0.45);
    for (const b of f.bursts) for (const { layer, velocities } of b.layers) for (const p of layerPoints(b.at, layer, velocities, this.soft, 0.3)) this.show(p, b.time, scale * 2.2, 0.5);
  }
  /** Fountains, candles and cakes: each layer or shot in turn, cut short. With `spot`, only that one. */
  private playStand(piece: Stand, spot: string | null): void {
    if (piece.type === 'rocket') return this.playRocket(piece, spot);
    if (piece.type === 'fountain') {
      const jets = toJets(piece).filter((j) => !spot || j.from === spot);
      // Small and large ones look small and large, but always fit the stage
      const scale = 0.56 / (4 + 0.62 * Math.max(3, ...toJets(piece).map(jetHeight)));
      this.frame(scale, -0.34);
      let start = 0;
      for (const j of jets) {
        const burn = Math.min(j.burn, 2.6);
        for (const p of jetPoints([0, 0, 0], [0, 1, 0], { ...j, burn }, -0.2, 0.6)) this.show(p, start, scale * 1.6, 0.75);
        start += burn;
      }
      return;
    }
    const HIGH = 100;
    const all = toShots(piece);
    const cake = piece.type === 'cake';
    const shots = spot ? all.filter((x) => `${cake ? 'r' : 's'}${x.from}` === spot).slice(0, cake ? 5 : 1) : cake ? all : all.slice(0, 8);
    const began = shots[0]?.time ?? 0;
    // Squeeze a long show into a few seconds, keeping its rhythm
    const pace = cake ? Math.min(1, 4 / Math.max(0.1, (shots[shots.length - 1]?.time ?? 0) - began)) : Math.min(1, 0.75 / piece.gap);
    const top = all.length ? pathAt([0, 0, 0], [0, all[0].design.lift, 0], SHELL_DRAG, all[0].design.fuse)[1] : 1;
    const scale = 0.58 / Math.max(22, top);
    this.frame(scale, -0.36 - HIGH * scale);
    shots.forEach(({ design, time, side, off }, i) => {
      const f = fly(design, [off, HIGH, 0], swing([0, 1, 0], 0, side), i + 3);
      const start = (time - began) * pace;
      this.show(tailPoints(design, f, cake ? 0.4 : 0.7, this.soft), start, scale * (cake ? 2 : 3.4), cake ? 0.4 : 1);
      for (const b of f.bursts)
        for (const { layer, velocities } of b.layers) for (const p of layerPoints(b.at, layer, velocities, this.soft, 0.3)) this.show(p, start + b.time, scale * (cake ? 2 : 2.6), cake ? 0.45 : 0.9);
    });
  }

  /** `spot` lights up only what came from that layer and leaves the rest as a faint ghost. */
  play(piece: Piece, spot: string | null, delay = 0.12): void {
    this.wait = delay;
    this.next = () => {
      if (piece.type !== 'shell') return this.playStand(piece, spot);
      const design = toShell(piece);
      // High above the lake, so nothing is put out by the water
      const HIGH = 300;
      const f = fly({ ...design, lift: 0, fuse: 0.01 }, [0, HIGH, 0], [0, 1, 0], 7);
      const fastest = Math.max(20, ...design.layers.map((l) => l.speed / l.drag), ...design.inserts.map((i) => i.speed + 12));
      // Bigger bursts look bigger, but always fit the stage
      const scale = 0.44 / (35 * (fastest / 35) ** 0.75);
      this.frame(scale, 0.07 - HIGH * scale);
      // Chunky, so shapes read at this size
      for (const b of f.bursts)
        for (const { layer, velocities } of b.layers)
          for (const p of layerPoints(b.at, layer, velocities, this.soft, 0.45)) this.show(p, b.time, scale * 1.5, spot && layer.from !== spot ? 0.04 : spot ? 1 : 0.6);
    };
  }

  stop(): void {
    for (const p of this.parts) {
      this.stars.remove(p.points);
      p.points.geometry.dispose();
      p.material.dispose();
    }
    this.parts = [];
    this.t = this.end = 0;
    this.wait = -1;
    this.next = null;
  }

  update(dt: number): void {
    if (this.next && (this.wait -= dt) <= 0) {
      const go = this.next;
      this.stop();
      go();
    }
    this.t += dt * 1.5;
    if (this.parts.length && this.t > this.end) this.stop();
    for (const p of this.parts) {
      p.material.uniforms.uT.value = this.t - p.start;
      p.points.visible = this.t >= p.start && this.t <= p.end;
    }
    const m = this.dark.material;
    const goal = this.parts.length && this.t < this.end - 0.5 ? 0.985 : 0;
    m.opacity += (goal - m.opacity) * (1 - Math.exp(-dt * 11));
    this.dark.visible = m.opacity > 0.01;
  }
}
