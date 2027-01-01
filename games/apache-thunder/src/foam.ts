// White water round the warship: jets at its bow and stern while it is pushed off the quay, the wash of its propellers, two waves
// from the bow, and the trail. Foam stays where it was made, spreads and breaks up.
import * as THREE from 'three';
import type { Ship } from './ship';
import { clamp, mix, smooth } from './util';

interface Mark {
  x: number;
  z: number;
  /** Which way the ship was heading, as sine and cosine. */
  s: number;
  c: number;
  age: number;
  v: number;
}
/** Half its length, and half its width amidships. */
const LONG = 41;
const WIDE = 5.9;
/** Meters between two marks, and how many seconds the trail and the bow waves last. */
const GAP = 1.2;
const TRAIL = 28;
const BOW = 13;
const MARKS = 100;
const JET = 9;
/** Jets: along the ship, which side (0 is straight back), how far they reach, half their width at the hull and at the end. */
const JETS: [number, number, number, number, number][] = [[29, 1, 15, 2.2, 6.5], [-32, 1, 15, 2.2, 6.5], [29, -1, 9, 1.8, 4.5], [-32, -1, 9, 1.8, 4.5], [-LONG, 0, 24, 3.4, 5.5]];

export class Foam {
  readonly mesh: THREE.Mesh;
  private marks: Mark[] = [];
  private run = 0;
  /** How hard the jets and the propellers push, from 0 to 1. */
  private push = 0;
  private screw = 0;
  private at: THREE.BufferAttribute;
  private how: THREE.BufferAttribute;
  private n = 0;

  constructor(private ship: Ship, detail: THREE.Texture, time: { value: number }) {
    const strips = [MARKS, MARKS, MARKS, ...JETS.map(() => JET)];
    const size = strips.reduce((a, b) => a + b * 2, 0);
    const geo = new THREE.BufferGeometry();
    this.at = new THREE.BufferAttribute(new Float32Array(size * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.how = new THREE.BufferAttribute(new Float32Array(size * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.at);
    geo.setAttribute('how', this.how);
    const index: number[] = [];
    let o = 0;
    for (const n of strips) {
      for (let i = 0; i < n - 1; i++) index.push(o + i * 2, o + i * 2 + 1, o + i * 2 + 2, o + i * 2 + 1, o + i * 2 + 3, o + i * 2 + 2);
      o += n * 2;
    }
    geo.setIndex(index);
    const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uTime: time, uDetail: { value: detail } });
      // Across from -1 to 1, strength, how far a jet has run, and whether it is a jet
      s.vertexShader = `attribute vec4 how; varying vec4 vHow; varying vec3 vAt;\n${s.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvHow = how; vAt = position;');
      s.fragmentShader = `uniform float uTime; uniform sampler2D uDetail; varying vec4 vHow; varying vec3 vAt;\n${s.fragmentShader}`.replace(
        '#include <map_fragment>',
        `vec2 jet = vec2(vHow.x * .32, vHow.z * .085 - uTime * .55);
        vec2 still = vAt.xz / 8.5;
        float a = texture2D(uDetail, mix(still, jet, vHow.w)).g;
        float b = texture2D(uDetail, mix(vAt.zx / 3.6 + uTime * .015, jet * 2.3 + .4, vHow.w)).r;
        float thick = a * .55 + b * .6;
        float edge = 1. - smoothstep(.35, 1., abs(vHow.x) + (a - .5) * .5);
        float k = clamp(vHow.y, 0., 1.) * edge;
        // Solid white at first, then holes, then only threads
        float white = smoothstep(.92 - k * .78, 1.12 - k * .62, thick);
        // Under it the water is full of air, and pale
        float pale = k * .5;
        diffuseColor.rgb = mix(vec3(.16, .30, .29), vec3(.74, .78, .77), white);
        diffuseColor.a = clamp(max(pale, white * smoothstep(0., .12, k)), 0., .95);`,
      );
    };
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    // Over the water, under smoke
    this.mesh.renderOrder = 4;
    this.mesh.visible = false;
  }
  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
  /** One rung of a strip: both edges, and what is between them. */
  private rung(x: number, z: number, nx: number, nz: number, half: number, k: number, far = 0, jet = 0): void {
    for (const e of [-1, 1]) {
      this.at.setXYZ(this.n, x + nx * half * e, 0.14, z + nz * half * e);
      this.how.setXYZW(this.n++, e, k, far, jet);
    }
  }
  step(dt: number): void {
    const { ship, marks } = this;
    const pushed = ship.stage === 2 && ship.shove > 0.08;
    this.push = mix(this.push, pushed ? 1 : 0, 1 - Math.exp(-dt * (pushed ? 0.9 : 0.45)));
    this.screw = mix(this.screw, ship.stage === 2 && ship.shove < 0.16 ? 1 : 0, 1 - Math.exp(-dt * 0.5));
    const [s, c] = [Math.sin(ship.yaw), Math.cos(ship.yaw)];
    for (const m of marks) m.age += dt;
    while (marks.length && marks[marks.length - 1].age > TRAIL) marks.pop();
    this.run += ship.v * dt;
    if (this.run > GAP) {
      this.run = 0;
      marks.unshift({ x: ship.x, z: ship.z, s, c, age: 0, v: ship.v });
      if (marks.length > MARKS - 1) marks.pop();
    }
    this.mesh.visible = marks.length > 0 || this.push > 0.01 || this.screw > 0.01;
    if (!this.mesh.visible) return;
    this.n = 0;
    const now: Mark = { x: ship.x, z: ship.z, s, c, age: 0, v: ship.v };
    const all = [now, ...marks];
    const each = (f: (m: Mark) => void) => {
      for (let i = 0; i < MARKS; i++) f(all[Math.min(i, all.length - 1)]);
    };
    const fast = (m: Mark) => clamp(m.v / 2.6);
    each((m) => this.rung(m.x - m.s * LONG, m.z - m.c * LONG, m.c, -m.s, 4.2 + 5.5 * smooth(0, TRAIL, m.age), fast(m) * (1 - m.age / TRAIL) ** 1.25 * 0.95));
    for (const side of [-1, 1])
      each((m) => {
        // It hugs the hull until that is at its widest, then runs off at the usual angle
        const back = m.age * m.v;
        const out = Math.max(0.5 + (WIDE + 0.9) * smooth(-1, 19, back) ** 0.75, back * 0.36);
        this.rung(m.x + m.s * LONG + m.c * out * side, m.z + m.c * LONG - m.s * out * side, m.c, -m.s, 1.3 + m.age * 0.2, fast(m) * clamp(1 - m.age / BOW) ** 0.8 * 1.25);
      });
    for (const [along, side, reach, a, b] of JETS) {
      const k = side ? this.push * (side > 0 ? 1 : 0.6) : this.screw * 0.9;
      // The quay's side gets the full jet
      const to = side * ship.quay;
      const [dx, dz] = side ? [c * to, -s * to] : [-s, -c];
      const [x, z] = [ship.x + s * along + (side ? dx * WIDE * 0.72 : 0), ship.z + c * along + (side ? dz * WIDE * 0.72 : 0)];
      for (let i = 0; i < JET; i++) {
        const t = i / (JET - 1);
        this.rung(x + dx * reach * t, z + dz * reach * t, -dz, dx, mix(a, b, t ** 0.7), k * (1 - t) ** 0.55, reach * t, 1);
      }
    }
    this.at.needsUpdate = this.how.needsUpdate = true;
  }
  /** Spray now and then: where the jets come out, and where the bow cuts the water. */
  spray(splash: (x: number, z: number) => void): void {
    const { ship } = this;
    const [s, c] = [Math.sin(ship.yaw), Math.cos(ship.yaw)];
    const at = (x: number, z: number) => splash(ship.x + x * c + z * s, ship.z - x * s + z * c);
    const side = Math.random() < 0.5 ? -1 : 1;
    if (Math.random() < this.push * 0.5) at((WIDE + Math.random() * 3) * (Math.random() < 0.7 ? ship.quay : -ship.quay), (side > 0 ? 29 : -32) + (Math.random() - 0.5) * 5);
    if (ship.v > 1 && Math.random() < 0.5) {
      const back = Math.random() * 9;
      at((0.8 + back * 0.42) * side, LONG - back);
    }
    if (Math.random() < this.screw * 0.3) at((Math.random() - 0.5) * 7, -LONG - Math.random() * 4);
  }
}
