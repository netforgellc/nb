// What shines at night: fires, lamps, headlights, and the lights on your helicopter. Real lights are dear, so a few of them go
// to whatever burns closest. Everything else is only a glowing dot, and all dots are drawn at once.
import * as THREE from 'three';
import type { Effects } from './fx';
import type { Foe, Kind, Sim } from './sim';
import { Line } from './land';
import { clamp, ease, flat, type Point } from './util';

/** Dots at most. */
const MOST = 160;
/** Lamps on buildings: how high, and how far to the side. */
const LAMPS: Partial<Record<Kind, [number, number]>> = { command: [8, 7], barracks: [6, 6], warehouse: [8, 8], power: [8, 7], tower: [9, 1], mast: [5, 4], radar: [6, 4] };
/** Vehicles with headlights: how far forward, how high, how far apart. */
const HEADS: Partial<Record<Kind, [number, number, number]>> = { tank: [3.6, 1.5, 1.2], pickup: [2.6, 1.1, 0.8], lorry: [3.8, 1.4, 1], tanker: [4, 1.4, 1], staff: [2.3, 1, 0.7], car: [2.2, 0.9, 0.7], sam: [3.6, 1.5, 1.1], flak: [1.5, 1.2, 0.4], hind: [5, 0, 0.3] };

interface Source extends Point {
  id: string;
  color: number;
  power: number;
  reach: number;
}

export class Night {
  readonly group = new THREE.Group();
  private pool: { light: THREE.PointLight; id: string; want: number }[];
  private own = new THREE.PointLight(0xb9ccff, 0, 40, 1.4);
  private dots: THREE.Points;
  private at = new THREE.BufferAttribute(new Float32Array(MOST * 3), 3);
  private size = new THREE.BufferAttribute(new Float32Array(MOST), 1);
  private tint = new THREE.BufferAttribute(new Float32Array(MOST * 3), 3);
  private n = 0;
  /** Street lamps, and the lights round your own pad. */
  private street: Source[] = [];

  constructor(phone: boolean) {
    this.pool = Array.from({ length: phone ? 5 : 7 }, () => ({ light: new THREE.PointLight(0xffffff, 0, 60, 1.5), id: '', want: 0 }));
    const geo = new THREE.BufferGeometry();
    for (const a of [this.at, this.size, this.tint]) a.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.at);
    geo.setAttribute('size', this.size);
    geo.setAttribute('tint', this.tint);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTall: { value: 800 } },
      vertexShader: `attribute vec3 tint; attribute float size; varying vec3 vTint; uniform float uTall;
        void main() { vec4 e = viewMatrix * vec4(position, 1.); vTint = tint; gl_Position = projectionMatrix * e; gl_PointSize = size * uTall * projectionMatrix[1][1] * .5 / -e.z; }`,
      fragmentShader: `varying vec3 vTint;
        void main() { float d = length(gl_PointCoord - .5) * 2.; if (d > 1.) discard; float soft = pow(1. - d, 2.4); float core = smoothstep(.22, .05, d); gl_FragColor = vec4(vTint * (soft * .75 + core), 1.);
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.dots = new THREE.Points(geo, mat);
    this.dots.frustumCulled = false;
    this.dots.renderOrder = 11;
    this.group.add(this.dots, this.own, ...this.pool.map((p) => p.light));
  }

  /** Hangs up the lamps of another map. */
  enter({ zone, land }: Sim): void {
    for (const p of this.pool) [p.id, p.want, p.light.intensity] = ['', 0, 0];
    this.street = [];
    const hang = (x: number, z: number, up: number, color: number, power: number, reach: number) => this.street.push({ id: `street ${this.street.length}`, x, y: land.floor(x, z) + up, z, color, power, reach });
    for (const k of [0, 1, 2, 3]) hang(zone.home.x + (k % 2 ? 15 : -15), zone.home.z + (k > 1 ? 15 : -15), 2.2, 0xcfe0ff, 45, 30);
    for (const s of zone.sites) {
      if (s.kind !== 'town') continue;
      const from = this.street.length;
      for (const road of zone.roads) {
        const line = new Line(road.points);
        for (let d = 8; d < line.length && this.street.length < from + 16; d += 12) {
          const p = line.place(d);
          const [x, z] = [p.x + Math.cos(p.yaw) * 4.5, p.z - Math.sin(p.yaw) * 4.5];
          if (flat(s, p) < s.w * 0.95 && !this.street.slice(from).some((q) => flat(q, { x, z }) < 32)) hang(x, z, 5.5, 0xffc27a, 80, 34);
        }
      }
    }
  }

  private dot(x: number, y: number, z: number, size: number, r: number, g: number, b: number): void {
    if (this.n >= MOST) return;
    this.at.setXYZ(this.n, x, y, z);
    this.size.setX(this.n, size);
    this.tint.setXYZ(this.n++, r, g, b);
  }

  update(sim: Sim, fx: Effects, heli: THREE.Object3D, tall: number, t: number, dt: number): void {
    const { me } = sim;
    this.n = 0;
    const l: Source[] = [];
    for (const f of fx.fires) {
      const hot = clamp(1.15 - f.t / 26);
      if (hot > 0) l.push({ id: `fire ${f.x} ${f.z}`, x: f.x, y: f.y + 3 + f.size * 1.6, z: f.z, color: 0xff7a2a, power: 270 * f.size * hot * (0.86 + 0.09 * Math.sin(t * 13 + f.x) + 0.05 * Math.sin(t * 29 + f.z)), reach: 45 + f.size * 17 });
    }
    for (const f of sim.foes) {
      if (!f.alive || f.away || f.hidden || flat(f, me) > 170) continue;
      this.lamp(f, l);
      this.heads(f);
    }
    for (const q of this.street) {
      if (flat(q, me) > 170) continue;
      const cold = q.color === 0xcfe0ff;
      this.dot(q.x, q.y, q.z, cold ? 2.4 : 3.6, cold ? 0.7 : 1, cold ? 0.85 : 0.68, cold ? 1 : 0.34);
      l.push(q);
    }
    this.share(l, me, dt);
    this.mine(sim, heli, t);
    const mat = this.dots.material as THREE.ShaderMaterial;
    mat.uniforms.uTall.value = tall;
    this.dots.geometry.setDrawRange(0, this.n);
    this.at.needsUpdate = this.size.needsUpdate = this.tint.needsUpdate = true;
  }
  private lamp(f: Foe, l: Source[]): void {
    const at = LAMPS[f.kind];
    if (!at) return;
    const [x, y, z] = [f.x + Math.sin(f.yaw) * at[1], f.y + at[0], f.z + Math.cos(f.yaw) * at[1]];
    this.dot(x, y, z, 4.2, 1, 0.72, 0.38);
    l.push({ id: `lamp ${f.id}`, x, y, z, color: 0xffd9a0, power: 95, reach: 38 });
  }
  private heads(f: Foe): void {
    const h = HEADS[f.kind];
    if (!h) return;
    const [s, c] = [Math.sin(f.yaw), Math.cos(f.yaw)];
    for (const k of [-1, 1]) this.dot(f.x + s * h[0] + c * k * h[2], f.y + h[1], f.z + c * h[0] - s * k * h[2], 1.9, 1, 0.86, 0.6);
    // Red at the back
    this.dot(f.x - s * h[0], f.y + h[1], f.z - c * h[0], 1.5, 1, 0.1, 0.05);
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
  /** Red on the left, green on the right, a white flash at the tail, and a soft glow so that you never lose yourself. */
  private mine(sim: Sim, heli: THREE.Object3D, t: number): void {
    const { me } = sim;
    const on = heli.visible && me.state !== 'falling';
    this.own.intensity = on ? 85 : 0;
    if (!on) return;
    const p = new THREE.Vector3();
    const at = (x: number, y: number, z: number) => heli.localToWorld(p.set(x, y, z));
    this.own.position.copy(at(0, 7, 0));
    const beat = t % 1.3;
    const blink = beat < 0.65 ? 1 : 0.35;
    at(3.5, 1.5, 0.3);
    this.dot(p.x, p.y, p.z, 3 * (0.7 + 0.3 * blink), blink, 0.07 * blink, 0.04 * blink);
    at(-3.5, 1.5, 0.3);
    this.dot(p.x, p.y, p.z, 3 * (0.7 + 0.3 * blink), 0.05 * blink, blink, 0.25 * blink);
    if (beat < 0.09 || (beat > 0.2 && beat < 0.29)) {
      at(0, 2.6, -8.3);
      this.dot(p.x, p.y, p.z, 5, 1, 1, 1);
    }
    // Behind and below, so that the helicopter stands in front of it
    this.dot(heli.position.x, heli.position.y - 4, heli.position.z - 3, 27, 0.1, 0.15, 0.27);
  }
  dispose(): void {
    this.dots.geometry.dispose();
    (this.dots.material as THREE.Material).dispose();
  }
}
