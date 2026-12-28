// The boss of the Castle, the Gatehouse. For now only its model: two round towers with a mortar each, and an iron gate on chains between them.
import * as THREE from 'three';
import { FLAT } from './air';
import { iron, linkShape, noise, tex } from './pieces';

export const GATE = { tower: 4.75, r: 1.7, foot: 5, top: 12.6, wide: 5.6, spring: 9.2 };

export class GateModel {
  group = new THREE.Group();
  gate = new THREE.Group();
  mortars: THREE.Group[] = [];
  drums: THREE.Group[] = [];
  private chains: THREE.InstancedMesh[] = [];

  constructor() {
    const { tower, r, foot, top, wide, spring } = GATE,
      stone = new THREE.MeshStandardMaterial({ map: tex.stone, normalMap: tex.stoneN, normalScale: new THREE.Vector2(1.2, 1.2), roughness: 1 }),
      oak = new THREE.MeshStandardMaterial({ map: tex.wood, normalMap: tex.woodN, color: '#a9764c', roughness: 0.8 }),
      dark = new THREE.MeshStandardMaterial({ color: '#0c0a09', roughness: 1 }),
      bronze = new THREE.MeshStandardMaterial({ color: '#b0743a', roughness: 0.34, metalness: 0.9, envMapIntensity: 2.4 });
    const stones: { m: THREE.Matrix4; c: THREE.Color }[] = [];
    const lay = (x: number, y: number, z: number, w: number, h: number, d: number, turnY = 0, turnZ = 0, tone = 1, tint = '#b8a88e') => {
      const k = stones.length;
      stones.push({
        m: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, turnY, turnZ, 'ZYX')), new THREE.Vector3(w - 0.035, h - 0.035, d)),
        c: new THREE.Color(tint).multiplyScalar(tone * (0.72 + noise(k * 3 + 1) * 0.42)),
      });
    };
    const part = (to: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
      const o = new THREE.Mesh(g, m);
      o.position.set(x, y, z);
      o.castShadow = o.receiveShadow = true;
      to.add(o);
      return o;
    };

    const rows = 15,
      h = (top - foot) / rows,
      port = 8.7;
    /** One ring of a tower: only the side that can be seen. */
    const ring = (cx: number, y: number, radius: number, high: number, n: number, shift: number, skip = (_: number) => false, tint?: string) => {
      const wideOne = (2 * Math.PI * radius) / n;
      for (let i = 0; i < n; i++) {
        const a = ((i + shift) / n) * Math.PI * 2;
        if (Math.cos(a) < -0.25 || skip(i)) continue;
        lay(cx + Math.sin(a) * (radius - 0.2), y, Math.cos(a) * (radius - 0.2) - 0.7, wideOne, high, 0.45, a, 0, 1, tint);
      }
    };
    for (const s of [-1, 1]) {
      const cx = s * tower;
      part(this.group, new THREE.CylinderGeometry(r - 0.3, r - 0.3, top - foot + 1, 28), dark, cx, (top + foot) / 2 + 0.2, -0.7);
      for (let i = 0; i < rows; i++) ring(cx, foot + (i + 0.5) * h, r, h, 14, i % 2 ? 0.5 : 0);
      // A wider foot, a ledge on brackets, and battlements
      ring(cx, foot - 0.12, r + 0.16, 0.36, 14, 0.25, undefined, '#978a78');
      // Below it the tower narrows to a point, like a turret built out from a wall
      for (const [i, q] of [1.42, 1.12, 0.78, 0.42].entries()) ring(cx, foot - 0.46 - i * 0.32, q, 0.32, 14 - i * 2, i % 2 ? 0.5 : 0, undefined, '#a4937d');
      part(this.group, new THREE.SphereGeometry(0.22, 16, 12), bronze, cx, foot - 1.72, -0.7);
      part(this.group, new THREE.CylinderGeometry(1.2, 0.1, 1.4, 20), dark, cx, foot - 0.8, -0.7);
      ring(cx, top + 0.16, r + 0.26, 0.34, 16, 0, undefined, '#978a78');
      ring(cx, top + 0.55, r + 0.26, 0.44, 16, 0.5);
      ring(cx, top + 1.02, r + 0.26, 0.5, 16, 0, (i) => i % 2 === 1);
      // A slit window
      part(this.group, new THREE.BoxGeometry(0.2, 1, 0.1), dark, cx, 11.35, r - 0.63);
      part(this.group, new THREE.BoxGeometry(0.5, 0.18, 0.2), iron, cx, 10.78, r - 0.68);

      // The mortar in its opening
      const m = new THREE.Group();
      m.position.set(cx, port, 0.45);
      part(m, new THREE.TorusGeometry(0.62, 0.15, 10, 28), iron, 0, 0, 0.5);
      part(m, new THREE.CircleGeometry(0.62, 28), dark, 0, 0, 0.5);
      const barrel = new THREE.Group();
      part(barrel, new THREE.LatheGeometry([[0.36, -0.7], [0.42, -0.2], [0.38, 0.3], [0.38, 0.62], [0.48, 0.68], [0.48, 0.84], [0.32, 0.86], [0.28, 0.5]].map(([a, b]) => new THREE.Vector2(a, b)), 28), bronze);
      part(barrel, new THREE.CircleGeometry(0.3, 24).rotateX(-Math.PI / 2), dark, 0, 0.6);
      part(barrel, new THREE.TorusGeometry(0.42, 0.05, 8, 28).rotateX(Math.PI / 2), bronze, 0, 0.12);
      barrel.position.z = 0.55;
      // It points down at the bat, and a little toward the viewer
      barrel.rotation.set(0.75, 0, Math.PI - s * 0.35, 'ZXY');
      m.add(barrel);
      this.group.add(m);
      this.mortars.push(barrel as THREE.Group);
    }

    // The wall between the towers, above the arch
    const half = wide / 2,
      rise = 1.75;
    for (let y = spring; y < top - 0.01; y += h)
      for (let i = 0; i < 8; i++) {
        const w = wide / 8,
          x = -half + (i + 0.5) * w,
          inside = (x / (half + 0.35)) ** 2 + ((y + h / 2 - spring) / (rise + 0.4)) ** 2;
        if (inside > 0.8) lay(x, y + h / 2, -0.55, w, h, 1);
      }
    // The arch stones, with a larger one in the middle
    const n = 13;
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * Math.PI,
        key = i === (n - 1) / 2;
      lay(Math.cos(a) * (half + 0.02), spring + Math.sin(a) * (rise + 0.15), -0.32, key ? 0.72 : 0.62, key ? 0.95 : 0.66, 1.3, 0, Math.atan2(Math.sin(a) * half, Math.cos(a) * rise) - Math.PI / 2, 1, key ? '#d6b98a' : '#a4937d');
    }
    for (let i = 0; i < 9; i++) if (i % 2 === 0) lay(-half + (i + 0.5) * (wide / 9), top + 0.28, -0.5, wide / 9, 0.56, 0.9);
    const all = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), stone, stones.length);
    stones.forEach(({ m, c }, i) => {
      all.setMatrixAt(i, m);
      all.setColorAt(i, c);
    });
    all.castShadow = all.receiveShadow = true;
    this.group.add(all);
    // The dark passage behind the gate
const dim = new THREE.ShaderMaterial({
      transparent: true, vertexShader: FLAT,
      fragmentShader: 'varying vec2 vU; void main() { gl_FragColor = vec4(vec3(0.004), smoothstep(0.0, 0.35, vU.y) * 0.94); }',
    });
    part(this.group, new THREE.PlaneGeometry(wide + 1.4, top - foot + 0.8), dim, 0, (top + foot) / 2 - 0.4, -1.1).castShadow = false;

    // The gate: iron bars with points, on an oak frame
    const bars = 9;
    for (let i = 0; i < bars; i++) {
      const x = -half + 0.35 + (i / (bars - 1)) * (wide - 0.7);
      part(this.gate, new THREE.BoxGeometry(0.17, 3.7, 0.17), iron, x, 1.85);
      part(this.gate, new THREE.ConeGeometry(0.15, 0.5, 4).rotateX(Math.PI), iron, x, -0.24);
    }
    for (const y of [0.35, 1.2, 2.05, 2.9]) {
      part(this.gate, new THREE.BoxGeometry(wide - 0.3, 0.15, 0.13), iron, 0, y, 0.09);
      for (let i = 0; i < bars; i++) part(this.gate, new THREE.SphereGeometry(0.075, 8, 6), bronze, -half + 0.35 + (i / (bars - 1)) * (wide - 0.7), y, 0.18);
    }
    part(this.gate, new THREE.BoxGeometry(wide - 0.2, 0.4, 0.4), oak, 0, 3.7);
    for (const x of [-1.7, 1.7]) {
      part(this.gate, new THREE.BoxGeometry(0.4, 0.5, 0.5), iron, x, 3.72);
      part(this.gate, new THREE.TorusGeometry(0.16, 0.05, 8, 18), iron, x, 4.05);
      // Its chain runs up over a drum in front of the wall
      const d = new THREE.Group();
      d.position.set(x, top - 0.35, 0.42);
      part(d, new THREE.CylinderGeometry(0.36, 0.36, 0.42, 22).rotateX(Math.PI / 2), oak);
      for (const z of [-0.23, 0.23]) part(d, new THREE.CylinderGeometry(0.47, 0.47, 0.07, 22).rotateX(Math.PI / 2), iron, 0, 0, z);
      part(d, new THREE.BoxGeometry(0.7, 0.08, 0.05), bronze, 0, 0, 0.28);
      part(d, new THREE.BoxGeometry(0.08, 0.7, 0.05), bronze, 0, 0, 0.28);
      this.group.add(d);
      this.drums.push(d);
      const c = new THREE.InstancedMesh(linkShape, iron, 50);
      c.frustumCulled = false;
      c.castShadow = true;
      this.chains.push(c);
      this.group.add(c);
    }
    this.gate.position.z = 0.3;
    this.group.add(this.gate);
    this.lift(1);
  }

  /** 0 is down, 1 is up. */
  lift(k: number) {
    const y = GATE.foot + 0.2 + k * 1.9,
      o = new THREE.Object3D();
    this.gate.position.y = y;
    this.chains.forEach((c, j) => {
      const from = y + 4.15,
        to = GATE.top - 0.6,
        n = Math.max(0, Math.min(50, Math.round((to - from) / 0.24)));
      for (let i = 0; i < n; i++) {
        o.position.set(j ? 1.7 : -1.7, from + ((i + 0.5) / n) * (to - from), 0.42);
        o.rotation.set(0, i % 2 ? 1.35 : 0.25, 0);
        o.scale.setScalar(1.35);
        o.updateMatrix();
        c.setMatrixAt(i, o.matrix);
      }
      c.count = n;
      c.instanceMatrix.needsUpdate = true;
    });
    this.drums.forEach((d, i) => (d.rotation.z = (i ? -1 : 1) * k * 3));
  }
}
