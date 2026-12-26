// Draws flights. Every spark's position is worked out on the graphics chip from its launch speed and
// the time, so nothing is stored or updated per spark and slow motion is free.
import * as THREE from 'three';
import { fly, SHELL_DRAG, type Burst, type Flight, type ShellDesign, type StarLayer, type Vec } from './sim';

const VERT = `
attribute vec4 aRnd;   // x is shared by a star and all its sparks
attribute float aEmit; // -1 for the star itself, otherwise when along its life the spark fell off
uniform float uT, uBurn, uDrag, uTrail, uSize, uPx, uStrobe, uCrackle, uJitter, uGain, uScale;
uniform vec3 uOrigin, uA, uB;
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
    vCol = mix(uA, uB, smoothstep(.4, .6, uT / burn + (aRnd.y - .5) * .12));
    vCol = mix(vCol, vec3(1.6, 1.35, 1.), exp(-uT * 8.));
  } else {
    float s = aEmit * burn, age = uT - s, life = uTrail * (.45 + aRnd.y);
    p = path(s) + off * uJitter * (.25 + age) - vec3(0., 1.1 * age * age, 0.);
    float k = age < 0. ? 0. : max(0., 1. - age / life);
    float ember = smoothstep(.3, 1.2, uTrail); // long trails cool to orange, short ones keep their color
    a = k * k * mix(1.1, 2.6, ember) * (1. - ember * (.45 - .45 * sin(uT * (22. + 30. * aRnd.z) + aRnd.w * 6.3)));
    vCol = mix(mix(uA, uB, smoothstep(.4, .6, aEmit)), vec3(1., .42, .1), ember * (.35 + .5 * (1. - k)));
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
  const material = new THREE.ShaderMaterial({
    vertexShader: VERT,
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
  wet: boolean;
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
  private lights: { light: THREE.PointLight; power: number; fade: number }[] = [];

  constructor(
    private events: FxEvents,
    private ground: (x: number, z: number) => number,
  ) {
    // A fixed set of lights: adding lights later would make the browser rebuild every material.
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
    return this.live.length;
  }

  /** Seconds since the newest launch. */
  get age(): number {
    return this.live.at(-1)?.t ?? 0;
  }

  launch(design: ShellDesign, start: Vec, aim: Vec): Flight {
    const flight = fly(design, start, aim, (Math.random() * 2 ** 32) >>> 0, this.ground);
    const l: Live = { flight, t: 0, parts: [], smoke: [], next: 0, down: false, wet: false };
    const t = design.tail;
    const tail: StarLayer = {
      count: 1,
      layout: 'sphere',
      speed: 0,
      drag: SHELL_DRAG,
      burn: Math.min(flight.fuse, flight.lands?.time ?? 99),
      color: t?.color ?? 0x8a5a30,
      trail: t ? (t.size > 1 ? 1.9 : 1.3) : 0.12,
      size: t?.size ?? 0.22,
    };
    this.add(l, starPoints(start, [flight.velocity], tail, Math.round((t ? (t.size > 1 ? 620 : 420) : 60) * this.detail), t && t.size > 1 ? 0.95 : 0.55), 0);
    this.puff(l, start, 0, 14, 2, 3, 0xffa040);
    this.flash(start, 0xffa040, 900, 7);
    this.live.push(l);
    return flight;
  }

  private add(l: Live, p: Part, start: number): void {
    p.start = start;
    p.end += start;
    p.material.uniforms.uT.value = l.t - start;
    this.group.add(p.points);
    l.parts.push(p);
  }

  private puff(l: Live, at: Vec, start: number, count: number, spread: number, puffSize: number, color: number): void {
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
    const crowd = Math.min(1, 2.5 / this.live.length);
    const share = Math.min(1, ((b.size === 1 ? 17000 : 7000) * crowd) / Math.max(1, wanted));
    for (const { layer, velocities } of b.layers) {
      for (const p of layerPoints(b.at, layer, velocities, this.soft, this.detail * share)) this.add(l, p, b.time);
    }
    const main = b.layers[0]?.layer ?? { color: 0xfff0d0, burn: 1 };
    this.puff(l, b.at, b.time, 26, 15 * b.size, 17 * b.size, main.color);
    this.flash(b.at, main.color, 42000 * b.size, 1.5 / main.burn + 0.35);
    const crackling = b.layers.find((x) => x.layer.crackle);
    this.events.burst(b.at, b.size, !!crackling, (crackling?.layer.burn ?? 0) * 0.9);
  }

  update(dt: number): void {
    for (const s of this.lights) s.light.intensity *= Math.exp(-dt * s.fade);
    for (const l of this.live) {
      l.t += dt;
      const { bursts } = l.flight;
      while (l.next < bursts.length && l.t >= bursts[l.next].time) this.open(l, bursts[l.next++]);
      const { lands } = l.flight;
      if (lands && !l.down && l.t >= lands.time) {
        l.down = true;
        if (!lands.wet) this.events.thud(lands.at, l.flight.dud ? null : l.flight.fuse - lands.time);
      }
      if (lands?.wet && l.down && !l.wet) {
        l.wet = true;
        this.puff(l, [lands.at[0], 0.4, lands.at[2]], l.t, 16, 3.5, 4, 0xffa040);
        this.flash([lands.at[0], 0.6, lands.at[2]], 0xff8a30, 260, 2.5);
        this.events.splash(lands.at);
      }
      for (const p of l.parts) p.material.uniforms.uT.value = l.t - p.start;
      for (const s of l.smoke) {
        const age = l.t - s.start;
        s.material.uniforms.uT.value = age;
        (s.material.uniforms.uLit.value as THREE.Color)
          .copy(s.color)
          .multiplyScalar(0.55 * Math.exp(-age * 1.1) * (this.soft ? 0.4 : 1));
      }
      l.parts = l.parts.filter((p) => this.keep(p, l.t));
      l.smoke = l.smoke.filter((p) => this.keep(p, l.t));
    }
    this.live = this.live.filter((l) => l.t < l.flight.fuse || l.next < l.flight.bursts.length || l.parts.length || l.smoke.length);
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
    this.group.add(this.dark, this.stars);
  }

  get showing(): boolean {
    return this.parts.length > 0;
  }

  /** `spot` lights up only what came from that layer and leaves the rest as a faint ghost. */
  play(design: ShellDesign, spot: string | null, delay = 0.12): void {
    this.wait = delay;
    this.next = () => {
      // High above the lake, so nothing is put out by the water
      const HIGH = 300;
      const f = fly({ ...design, lift: 0, fuse: 0.01 }, [0, HIGH, 0], [0, 1, 0], 7);
      const fastest = Math.max(20, ...design.layers.map((l) => l.speed / l.drag), ...design.inserts.map((i) => i.speed + 12));
      // Bigger bursts look bigger, but always fit the stage
      const scale = 0.44 / (35 * (fastest / 35) ** 0.75);
      this.stars.scale.setScalar(scale);
      this.stars.position.set(0, 0.07 - HIGH * scale, 0);
      for (const b of f.bursts)
        for (const { layer, velocities } of b.layers)
          for (const p of layerPoints(b.at, layer, velocities, this.soft, 0.45)) {
            p.start = b.time;
            p.end += b.time;
            p.material.depthTest = false;
            p.material.uniforms.uScale.value = scale * 1.5; // chunky, so shapes read at this size
            p.material.uniforms.uGain.value = spot && layer.from !== spot ? 0.04 : spot ? 1 : 0.6;
            p.points.renderOrder = 6;
            this.stars.add(p.points);
            this.parts.push(p);
            this.end = Math.max(this.end, p.end);
          }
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
