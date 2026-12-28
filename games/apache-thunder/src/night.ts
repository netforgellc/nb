// What shines at night. Every light sits on something: a lamp post, a headlight, a wing tip, a mast, or a fire. Real lights are
// dear, so a few of them go to whatever is closest. All lamps and headlights also brighten the ground in front of them, which
// costs next to nothing. Headlights and the helicopter's own lights show as a small bright bulb; the shade hides a lamp's.
import * as THREE from 'three';
import type { Effects } from './fx';
import { LANTERN } from './lamps';
import { flies, type Foe, type Kind, type Sim } from './sim';
import { clamp, ease, flat, mix, type Point } from './util';

const MOST = 160;
/** Headlights as modeled: how far forward, how high, how far to each side. */
const HEADS: Partial<Record<Kind, [number, number, number]>> = { tank: [2.85, 1.1, 1.15], pickup: [2.58, 0.95, 0.65], lorry: [3.62, 1.15, 0.76], tanker: [3.62, 1.15, 0.76], staff: [2.46, 0.74, 0.59], car: [2.16, 0.64, 0.51] };
/** How high the red light on top of the radio mast is. */
const MAST = 21.3;
const UP = new THREE.Vector3(0, 1, 0);

interface Source extends Point {
  id: string;
  color: number;
  power: number;
  reach: number;
}
interface Lamp extends Source {
  /** Its number among the scenery, or -1 at home, where nothing breaks. */
  thing: number;
  /** Whose it is, for power cuts, or -1. */
  site: number;
  /** How the ground lies under it. */
  lie: THREE.Matrix4;
}

export class Night {
  readonly group = new THREE.Group();
  private pool: { light: THREE.PointLight; id: string; want: number }[];
  private own = new THREE.PointLight(0xb9ccff, 0, 34, 1.5);
  private dots: THREE.Points;
  private at = new THREE.BufferAttribute(new Float32Array(MOST * 3), 3);
  private size = new THREE.BufferAttribute(new Float32Array(MOST), 1);
  private tint = new THREE.BufferAttribute(new Float32Array(MOST * 3), 3);
  private n = 0;
  /** Lit ground. */
  private pools: THREE.InstancedMesh;
  private p = 0;
  private lamps: Lamp[] = [];
  private color = new THREE.Color();
  private lie = new THREE.Matrix4();
  /** Searchlight beams: cones one meter long, stretched to fit. */
  private beams: THREE.InstancedMesh;
  /** For each site, when its power went. */
  private cut = new Map<number, number>();

  constructor(phone: boolean) {
    this.pool = Array.from({ length: phone ? 5 : 7 }, () => ({ light: new THREE.PointLight(0xffffff, 0, 60, 1.5), id: '', want: 0 }));
    const geo = new THREE.BufferGeometry();
    for (const a of [this.at, this.size, this.tint]) a.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.at);
    geo.setAttribute('size', this.size);
    geo.setAttribute('tint', this.tint);
    const bulbs = new THREE.ShaderMaterial({
      uniforms: { uTall: { value: 800 } },
      // Half a meter nearer than it is, so that its own glass doesn't cover it
      vertexShader: `attribute vec3 tint; attribute float size; varying vec3 vTint; uniform float uTall;
        void main() { vec4 e = viewMatrix * vec4(position, 1.); vTint = tint; gl_PointSize = max(2.5, size * uTall * projectionMatrix[1][1] * .5 / -e.z); e.z += .5; gl_Position = projectionMatrix * e; }`,
      // A hard little bulb with hardly any haze
      fragmentShader: `varying vec3 vTint;
        void main() { float d = length(gl_PointCoord - .5) * 2.; if (d > 1.) discard; float core = smoothstep(.55, .3, d); float haze = pow(1. - d, 2.) * .3; gl_FragColor = vec4(mix(vTint * haze, mix(vTint, vec3(1.), .4 * min(vTint.r, min(vTint.g, vTint.b))), core), 1.);
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.dots = new THREE.Points(geo, bulbs);
    this.dots.frustumCulled = false;
    this.dots.renderOrder = 9;
    // Warm light added to the ground: only a little, so that sand and road still show through
    const lit = new THREE.ShaderMaterial({
      vertexShader: 'varying vec2 u; varying vec3 c; void main() { u = position.xz; c = instanceColor; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec2 u; varying vec3 c; void main() { float d = length(u); if (d > 1.) discard; float k = 1. - d; gl_FragColor = vec4(c * k * k * (3. - 2. * k), 1.); }',
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5,
      blending: THREE.AdditiveBlending,
    });
    this.pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), lit, MOST);
    this.pools.setColorAt(0, new THREE.Color());
    this.pools.frustumCulled = false;
    this.pools.renderOrder = 2;
    const cone = new THREE.CylinderGeometry(1, 0.06, 1, 20, 1, true).translate(0, 0.5, 0);
    const haze = new THREE.ShaderMaterial({
      vertexShader: `varying float vFar; varying float vEdge; varying vec3 c;
        void main() { vFar = position.y; c = instanceColor; vec4 e = viewMatrix * instanceMatrix * vec4(position, 1.);
          vec3 n = normalize(mat3(viewMatrix) * mat3(instanceMatrix) * vec3(normal.x, 0., normal.z)); vEdge = abs(dot(n, normalize(-e.xyz))); gl_Position = projectionMatrix * e; }`,
      // Thick near the lamp, soft at the sides, gone before it reaches the ground
      fragmentShader: 'varying float vFar; varying float vEdge; varying vec3 c; void main() { gl_FragColor = vec4(c * pow(vEdge, 1.6) * (.14 + .26 * pow(1. - vFar, 2.)) * (1. - smoothstep(.75, 1., vFar)), 1.); }',
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    });
    this.beams = new THREE.InstancedMesh(cone, haze, 12);
    this.beams.setColorAt(0, new THREE.Color());
    this.beams.frustumCulled = false;
    this.beams.renderOrder = 8;
    this.group.add(this.beams, this.pools, this.dots, this.own, ...this.pool.map((q) => q.light));
  }

  /** Learns where the lamps of another map are. */
  enter({ zone, land }: Sim): void {
    for (const q of this.pool) [q.id, q.want, q.light.intensity] = ['', 0, 0];
    this.cut.clear();
    const at = zone.props.lamp_post ?? new Float32Array();
    const whose = (x: number, z: number) => zone.sites.findIndex((s) => s.kind !== 'town' && s.kind !== 'home' && flat(s, { x, z }) < Math.hypot(s.w, s.d));
    this.lamps = Array.from({ length: at.length / 5 }, (_, i) => {
      const [x0, y, z0, yaw] = at.subarray(i * 5, i * 5 + 4);
      const [x, z] = [x0 + Math.sin(yaw) * LANTERN.z, z0 + Math.cos(yaw) * LANTERN.z];
      return { id: `lamp ${i}`, x, y: y + LANTERN.y, z, color: 0xffcf8a, power: 48, reach: 26, thing: land.things.ids.lamp_post?.[i] ?? -1, site: whose(x, z), lie: this.flatOn(land, x, z, 0, 10.5, 10.5, new THREE.Matrix4()) };
    });
  }
  /** A patch that lies on the ground, however that slopes. */
  private flatOn(land: Sim['land'], x: number, z: number, yaw: number, wide: number, long: number, to: THREE.Matrix4): THREE.Matrix4 {
    const s = land.slope(x, z);
    const q = new THREE.Quaternion().setFromUnitVectors(UP, new THREE.Vector3(-s.x, 1, -s.z).normalize()).multiply(new THREE.Quaternion().setFromAxisAngle(UP, yaw));
    return to.compose(new THREE.Vector3(x, land.floor(x, z) + 0.12, z), q, new THREE.Vector3(wide, 1, long));
  }

  private dot(x: number, y: number, z: number, size: number, r: number, g: number, b: number): void {
    if (this.n >= MOST) return;
    this.at.setXYZ(this.n, x, y, z);
    this.size.setX(this.n, size);
    this.tint.setXYZ(this.n++, r, g, b);
  }
  private brighten(lie: THREE.Matrix4, r: number, g: number, b: number): void {
    if (this.p >= MOST) return;
    this.pools.setMatrixAt(this.p, lie);
    this.pools.setColorAt(this.p++, this.color.setRGB(r, g, b));
  }

  update(sim: Sim, fx: Effects, heli: THREE.Object3D, tall: number, t: number, dt: number): void {
    const { me, land } = sim;
    [this.n, this.p] = [0, 0];
    const l: Source[] = [];
    for (const f of [...fx.fires, ...fx.steady]) {
      const hot = f.jet ? 1 : clamp(1.15 - f.t / 26);
      if (hot > 0) l.push({ id: `fire ${f.x} ${f.z}`, x: f.x, y: f.y + (f.jet ? 2.4 * f.jet : 3) + f.size * 1.6, z: f.z, color: 0xffb03a, power: 210 * f.size * hot * (0.86 + 0.09 * Math.sin(t * 13 + f.x) + 0.05 * Math.sin(t * 29 + f.z)), reach: 45 + f.size * 17 });
    }
    for (const q of this.lamps) {
      if (flat(q, me) > 150 || (q.thing >= 0 && !land.things.stands(q.thing))) continue;
      const k = this.current(sim, q.site, t);
      if (!k) continue;
      this.brighten(q.lie, 0.4 * k, 0.235 * k, 0.06 * k);
      l.push(q);
    }
    for (const f of sim.foes) {
      if (!f.alive || f.away || f.hidden || flat(f, me) > 150) continue;
      if (f.kind === 'mast' && t % 1.6 < 0.9) this.dot(f.x, f.y + MAST, f.z, 1.1, 1, 0.08, 0.04);
      if (flies(f.kind)) this.wings(f, t);
      this.heads(f, land);
    }
    this.search(sim, dt);
    this.share(l, me, dt);
    this.mine(sim, heli, t);
    (this.dots.material as THREE.ShaderMaterial).uniforms.uTall.value = tall;
    this.dots.geometry.setDrawRange(0, this.n);
    this.at.needsUpdate = this.size.needsUpdate = this.tint.needsUpdate = true;
    this.pools.count = this.p;
    this.pools.instanceMatrix.needsUpdate = this.pools.instanceColor!.needsUpdate = true;
  }
  /** 1 with power, 0 without. When it goes, the lamps flicker first. */
  private current(sim: Sim, site: number, t: number): number {
    if (site < 0 || !sim.net || sim.net.powered(site)) return 1;
    // Out already when the game was opened
    if (!this.cut.has(site)) this.cut.set(site, sim.t < 1 ? -9 : t);
    const s = t - this.cut.get(site)!;
    return s > 1.5 || Math.sin(s * 47) + Math.sin(s * 23) < s - 0.8 ? 0 : 1;
  }
  /** Red and green on a helicopter's wings, and a red one on its tail. */
  private wings(f: Foe, t: number): void {
    const [s, c] = [Math.sin(f.yaw), Math.cos(f.yaw)];
    const at = (x: number, y: number, z: number, size: number, r: number, g: number, b: number) => this.dot(f.x + c * x + s * z, f.y + y, f.z - s * x + c * z, size, r, g, b);
    if (f.kind === 'viper') {
      // Red on both sides: he wants to be known
      for (const x of [3.33, -3.33]) at(x, -0.3, -0.7, 1.2, 1, 0.02, 0);
      if (t % 0.9 < 0.1) at(0, 3.3, -9.9, 2, 1, 0.1, 0.05);
      return;
    }
    at(3.1, 0.2, -0.4, 1.1, 1, 0, 0);
    at(-3.1, 0.2, -0.4, 1.1, 0, 1, 0.08);
    if ((t + f.id) % 1.1 < 0.12) at(0, 3, -9, 2, 1, 0.15, 0.1);
  }
  private search(sim: Sim, dt: number): void {
    const { me, land, lights } = sim;
    let n = 0;
    const held = lights?.holder ?? null;
    for (const b of lights?.beams ?? []) {
      if (!b.on || n >= 12 || flat(b.from, me) > 190) continue;
      const ground = land.floor(b.spot.x, b.spot.z);
      const a = new THREE.Vector3(b.from.x, b.from.y, b.from.z);
      // When it has you it points at you, not at the ground below
      const k = clamp(b.hold);
      const to = new THREE.Vector3(mix(b.spot.x, me.x, k), mix(ground, me.y, k), mix(b.spot.z, me.z, k)).sub(a);
      const long = to.length() || 1;
      this.lie.compose(a, new THREE.Quaternion().setFromUnitVectors(UP, to.divideScalar(long)), new THREE.Vector3(b.wide * 0.62, long * (1 + k * 0.25), b.wide * 0.62));
      this.beams.setMatrixAt(n, this.lie);
      this.beams.setColorAt(n++, this.color.setRGB(0.62, 0.7, 0.85));
      this.brighten(this.flatOn(land, b.spot.x, b.spot.z, 0, b.wide * 1.5, b.wide * 1.5, this.lie), 0.62, 0.66, 0.7);
      this.dot(b.from.x, b.from.y, b.from.z, b.f.kind === 'hind' ? 1.2 : 1.7, 1, 1, 0.95);
    }
    this.beams.count = n;
    this.beams.instanceMatrix.needsUpdate = this.beams.instanceColor!.needsUpdate = true;
    // It shines on you too
    this.glare += ((held ? 1 : 0) - this.glare) * ease(8, dt);
  }
  private glare = 0;
  private heads(f: Foe, land: Sim['land']): void {
    const h = HEADS[f.kind];
    if (!h) return;
    const [s, c] = [Math.sin(f.yaw), Math.cos(f.yaw)];
    for (const k of [-1, 1]) this.dot(f.x + s * h[0] + c * k * h[2], f.y + h[1], f.z + c * h[0] - s * k * h[2], 0.55, 1, 0.9, 0.68);
    this.brighten(this.flatOn(land, f.x + s * (h[0] + 8), f.z + c * (h[0] + 8), f.yaw, 3.8, 8.5, this.lie), 0.34, 0.26, 0.13);
  }
  /** The nearest sources get the real lights. One that changes hands goes dark first, so that nothing jumps. */
  private share(l: Source[], me: Point, dt: number): void {
    const near = l.map((q) => ({ q, d: flat(q, me) - q.reach })).filter((q) => q.d < 75).sort((a, b) => a.d - b.d).slice(0, this.pool.length).map((q) => q.q);
    for (const p of this.pool) if (!near.some((q) => q.id === p.id)) p.want = 0;
    for (const q of near) {
      let p = this.pool.find((o) => o.id === q.id);
      if (!p) {
        p = this.pool.find((o) => !near.some((s) => s.id === o.id) && o.light.intensity < 1);
        if (!p) continue;
        p.id = q.id;
        p.light.color.set(q.color);
        p.light.intensity = 0;
      }
      p.light.position.set(q.x, q.y, q.z);
      p.light.distance = q.reach;
      p.want = q.power;
    }
    for (const p of this.pool) p.light.intensity += (p.want - p.light.intensity) * ease(9, dt);
  }
  /** Red on the left wing tip, green on the right one, and a white flash on the tail. */
  private mine(sim: Sim, heli: THREE.Object3D, t: number): void {
    const on = heli.visible && sim.me.state !== 'falling';
    this.own.intensity = on ? 95 + 330 * this.glare : 0;
    if (!on) return;
    heli.updateMatrixWorld();
    const p = new THREE.Vector3();
    const at = (x: number, y: number, z: number) => heli.localToWorld(p.set(x, y, z));
    this.own.position.copy(at(0, 7, 0));
    const beat = t % 1.3;
    const lit = beat < 0.65 ? 1 : 0.45;
    at(2.68, -0.14, 0.5);
    this.dot(p.x, p.y, p.z, 1.25, lit, 0, 0);
    at(-2.68, -0.14, 0.5);
    this.dot(p.x, p.y, p.z, 1.25, 0, lit, 0.08 * lit);
    if (beat < 0.09 || (beat > 0.2 && beat < 0.29)) {
      at(0, 2.75, -8.8);
      this.dot(p.x, p.y, p.z, 2.6, 1, 1, 1);
    }
  }
  dispose(): void {
    for (const o of [this.dots, this.pools, this.beams]) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
    this.pools.dispose();
    this.beams.dispose();
  }
}
