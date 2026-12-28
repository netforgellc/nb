// The last boss, the Blast Furnace. For now only its model: a banded brick stack that rests on two arms, with a hammer over each arm.
import * as THREE from 'three';
import { FLAT } from './air';
import { iron, linkShape, noise, tex } from './pieces';
import { cloth, melt } from './works';

export const FURNACE = { foot: 5.5, top: 12.5, arm: 7.9, reach: 4.45, rail: 15.2 };
/** The outline of the stack: how wide it is at each height. */
const OUTLINE: [r: number, y: number][] = [[1.55, 5.5], [1.62, 6.9], [2.3, 8.3], [2.36, 8.9], [1.5, 12.2], [1.5, 12.5]];
const radius = (y: number) => {
  for (let i = 1; i < OUTLINE.length; i++) {
    const [r0, y0] = OUTLINE[i - 1],
      [r1, y1] = OUTLINE[i];
    if (y <= y1) return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
  }
  return 1.5;
};

export class FurnaceModel {
  group = new THREE.Group();
  private time = { value: 0 };
  private glow: THREE.MeshStandardMaterial;
  private streams: THREE.Mesh[] = [];
  private flame: THREE.ShaderMaterial;
  private light: THREE.PointLight;

  constructor() {
    const { foot, top, arm, reach, rail } = FURNACE,
      brick = new THREE.MeshStandardMaterial({ map: cloth(tex.brick, 4, 1), normalMap: cloth(tex.brickN, 4, 1), color: '#e8a884', roughness: 1 }),
      plate = new THREE.MeshStandardMaterial({ map: tex.rust, normalMap: tex.rustN, color: '#a59c98', roughness: 0.65, metalness: 0.5, envMapIntensity: 1.5 }),
      dark = new THREE.MeshStandardMaterial({ map: tex.rust, normalMap: tex.rustN, color: '#5a5250', roughness: 0.8, metalness: 0.45 }),
      brass = new THREE.MeshStandardMaterial({ color: '#c98f45', roughness: 0.32, metalness: 0.9, envMapIntensity: 2.4 }),
      bolts: THREE.Vector3[] = [];
    this.glow = new THREE.MeshStandardMaterial({ color: '#1a0d08', emissive: new THREE.Color(3.2, 1.05, 0.18), roughness: 1 });
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, to: THREE.Object3D = this.group) => {
      const o = new THREE.Mesh(g, m);
      o.position.set(x, y, z);
      o.castShadow = o.receiveShadow = true;
      to.add(o);
      return o;
    };
    const box = (x: number, y: number, z: number, w: number, h: number, d: number, m: THREE.Material = plate) => {
      const g = new THREE.BoxGeometry(w, h, d),
        p = g.attributes.position,
        n = g.attributes.normal,
        uv = g.attributes.uv;
      for (let i = 0; i < p.count; i++) {
        const [a, b, c] = [p.getX(i), p.getY(i), p.getZ(i)],
          [u, v] = Math.abs(n.getZ(i)) > 0.5 ? [a, b] : Math.abs(n.getX(i)) > 0.5 ? [c, b] : [a, c];
        uv.setXY(i, u / 2.2 + noise(x + y), v / 2.2 + noise(y * 3 + x));
      }
      return add(g, m, x, y, z);
    };
    const Z = -0.9; // the stack is round, and its front is a little ahead of the blocks

    // ---------- the stack ----------
    const fine: THREE.Vector2[] = [];
    for (let i = 0; i <= 40; i++) fine.push(new THREE.Vector2(radius(foot + ((top - foot) * i) / 40), foot + ((top - foot) * i) / 40));
    const body = new THREE.LatheGeometry(fine, 56),
      uv = body.attributes.uv,
      at = body.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setY(i, at.getY(i) / 3.4);
    add(body, brick, 0, 0, Z);
    // Iron hoops with bolted ends, closer together where the heat is
    for (const y of [5.62, 6.3, 6.95, 7.6, 8.25, 8.95, 9.8, 10.7, 11.6, 12.4]) {
      const r = radius(y) + 0.03;
      const hoop = add(new THREE.CylinderGeometry(r + 0.04, r + 0.04, 0.17, 56, 1, true), plate, 0, y, Z);
      hoop.material = plate;
      for (let k = -3; k <= 3; k++) bolts.push(new THREE.Vector3(Math.sin(k * 0.38) * (r + 0.06), y, Z + Math.cos(k * 0.38) * (r + 0.06)));
    }
    // Upright straps
    for (const a of [-1.05, 1.05]) for (let i = 0; i < 12; i++) {
      const y = foot + 0.3 + i * 0.58,
        r = radius(y) + 0.05,
        next = radius(y + 0.58) + 0.05,
        s = add(new THREE.BoxGeometry(0.24, 0.62, 0.07), plate, Math.sin(a) * r, y, Z + Math.cos(a) * r);
      s.rotation.set(-Math.atan2(next - r, 0.58) * -1, a, 0, 'YXZ');
    }

    // ---------- the hearth ----------
    // A round-topped tap hole with a stone surround, and the metal behind it
    const hole = new THREE.Shape();
    hole.moveTo(-0.46, 0);
    hole.lineTo(0.46, 0);
    hole.lineTo(0.46, 0.5);
    hole.absarc(0, 0.5, 0.46, 0, Math.PI);
    hole.lineTo(-0.46, 0);
    const rim = new THREE.Shape();
    rim.moveTo(-0.78, -0.1);
    rim.lineTo(0.78, -0.1);
    rim.lineTo(0.78, 0.5);
    rim.absarc(0, 0.5, 0.78, 0, Math.PI);
    rim.lineTo(-0.78, -0.1);
    rim.holes.push(hole);
    add(new THREE.ExtrudeGeometry(rim, { depth: 0.4, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2, curveSegments: 18 }), dark, 0, foot + 0.32, Z + 1.35);
    const inside = add(new THREE.ShapeGeometry(hole, 18), melt(this.time, 0.35, [3, 3]), 0, foot + 0.32, Z + 1.7);
    inside.castShadow = false;
    for (let k = 0; k < 7; k++) bolts.push(new THREE.Vector3(Math.cos((k / 6) * Math.PI) * 0.63, foot + 0.82 + Math.sin((k / 6) * Math.PI) * 0.63, Z + 1.8));
    // Two spouts that throw metal to the sides
    for (const s of [-1, 1]) {
      const trough = add(new THREE.CylinderGeometry(0.34, 0.3, 1.5, 18, 1, true, Math.PI * 0.5, Math.PI), plate, s * 2.05, foot + 0.72, 0.15);
      trough.rotation.set(0, 0, s * (Math.PI / 2 - 0.42), 'ZYX');
      const run = add(new THREE.PlaneGeometry(1.45, 0.42, 1, 1), melt(this.time, 0, [6, 2]), s * 2.05, foot + 0.72, 0.28);
      run.rotation.set(-0.7, 0, -s * 0.42, 'ZXY');
      run.castShadow = false;
      // The stream, drawn only while it pours
      const g = new THREE.CylinderGeometry(0.15, 0.09, 4.2, 12, 14, true),
        p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const down = 0.5 - p.getY(i) / 4.2;
        p.setX(i, p.getX(i) + s * 0.85 * Math.sqrt(down));
      }
      const stream = add(g, melt(this.time, 5, [2, 7], 1.1), s * 2.72, foot + 0.42 - 2.1, 0.2);
      stream.castShadow = stream.receiveShadow = stream.visible = false;
      this.streams.push(stream);
    }

    // ---------- the ring of air pipes ----------
    const ry = 9.35;
    add(new THREE.TorusGeometry(2.72, 0.27, 16, 60).rotateX(Math.PI / 2), dark, 0, ry, Z);
    for (let k = -3; k <= 3; k++) {
      const a = k * 0.48,
        [x, z] = [Math.sin(a), Math.cos(a)];
      add(new THREE.TorusGeometry(0.29, 0.05, 8, 18), iron, x * 2.72, ry, Z + z * 2.72).rotation.y = a + Math.PI / 2;
      if (k % 2 === 0) continue;
      // Each nozzle bends down and in, to a sight glass that shows the fire
      const curve = new THREE.CatmullRomCurve3([[2.72, ry - 0.2], [2.78, ry - 0.75], [2.6, ry - 1.1], [2.1, ry - 1.35]].map(([r, y]) => new THREE.Vector3(x * r, y, Z + z * r)));
      add(new THREE.TubeGeometry(curve, 18, 0.13, 10), brass);
      const eye = add(new THREE.CircleGeometry(0.15, 18), this.glow, x * 2.74, ry - 0.98, Z + z * 2.74 + 0.05);
      eye.rotation.y = a;
      add(new THREE.TorusGeometry(0.17, 0.04, 8, 20), brass, x * 2.75, ry - 0.98, Z + z * 2.75 + 0.05).rotation.y = a;
    }
    // Glowing seams between the bricks, where it is hottest
    for (let i = 0; i < 9; i++) {
      const a = (noise(i * 5) - 0.5) * 2,
        y = 7.1 + noise(i * 7) * 1.5,
        r = radius(y) + 0.012;
      add(new THREE.BoxGeometry(0.2 + noise(i) * 0.3, 0.035, 0.02), this.glow, Math.sin(a) * r, y, Z + Math.cos(a) * r).rotation.y = a;
    }

    // ---------- the top ----------
    add(new THREE.CylinderGeometry(1.95, 1.62, 0.32, 40), plate, 0, top + 0.14, Z);
    add(new THREE.CylinderGeometry(1.15, 1.7, 0.75, 40, 1, true), dark, 0, top + 0.66, Z);
    add(new THREE.TorusGeometry(1.15, 0.09, 10, 40).rotateX(Math.PI / 2), iron, 0, top + 1.04, Z);
    for (let k = -4; k <= 4; k++) bolts.push(new THREE.Vector3(Math.sin(k * 0.3) * 1.9, top + 0.16, Z + Math.cos(k * 0.3) * 1.9));
    // Two gas pipes that bend over and go up
    for (const s of [-1, 1]) {
      const c = new THREE.CatmullRomCurve3([[1.2, 11.5], [2, 12], [2.35, 12.9], [2.35, 14.4], [2.35, 20]].map(([x, y]) => new THREE.Vector3(s * x, y, Z - 0.9)));
      add(new THREE.TubeGeometry(c, 40, 0.34, 16), dark);
      for (const y of [13.1, 14.3]) add(new THREE.CylinderGeometry(0.44, 0.44, 0.16, 18), iron, s * 2.35, y, Z - 0.9);
    }
    this.flame = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: this.time, uA: { value: 0.5 } }, vertexShader: FLAT,
      fragmentShader: `varying vec2 vU; uniform float uT, uA;
        void main() { vec2 p = vec2((vU.x - 0.5) * 2.0, vU.y);
          float w = sin(p.y * 9.0 - uT * 7.0) * 0.13 + sin(p.y * 17.0 - uT * 11.0) * 0.07;
          float d = 1.0 - abs(p.x + w * p.y) / (0.75 * (1.0 - p.y * 0.8));
          float a = clamp(d, 0.0, 1.0) * (1.0 - smoothstep(0.25 + uA * 0.6, 0.4 + uA * 0.6, p.y));
          gl_FragColor = vec4(mix(vec3(1.0, 0.22, 0.03), vec3(2.2, 1.2, 0.4), a) * a * (0.5 + uA), 1.0); }`,
    });
    add(new THREE.PlaneGeometry(2.6, 2.4), this.flame, 0, top + 2.1, Z + 0.3).castShadow = false;

    // ---------- the arms it rests on ----------
    for (const s of [-1, 1]) {
      // A girder out to the knee, a strut under it, and a leg down to a bracket on the column
      box(s * 3.55, arm, 0, 2.9, 0.42, 0.8);
      for (const y of [-0.24, 0.24]) box(s * 3.55, arm + y, 0, 2.96, 0.1, 1.05, dark);
      const strut = box(s * 3.05, arm - 1.02, 0, 0.34, 2.5, 0.6);
      strut.rotation.z = -s * 0.86;
      const leg = box(s * 5.5, arm - 1.35, 0, 0.42, 3.1, 0.75);
      leg.rotation.z = s * 0.66;
      // The knee: a big pin, right under the hammer
      add(new THREE.CylinderGeometry(0.52, 0.52, 1.1, 28).rotateX(Math.PI / 2), dark, s * reach, arm, 0);
      add(new THREE.CylinderGeometry(0.34, 0.34, 1.24, 24).rotateX(Math.PI / 2), brass, s * reach, arm, 0);
      add(new THREE.CylinderGeometry(0.13, 0.13, 1.34, 6).rotateX(Math.PI / 2), iron, s * reach, arm, 0);
      box(s * 6.42, arm - 2.62, 0, 0.6, 0.36, 1, dark);
      for (let k = 0; k < 6; k++) bolts.push(new THREE.Vector3(s * (2.4 + k * 0.32), arm, 0.42));

      // ---------- its hammer ----------
      const hx = s * reach,
        hy = 11.6;
      box(hx, hy, 0, 1.5, 1.25, 1.05, dark);
      box(hx, hy - 0.62, 0, 1.64, 0.22, 1.18);
      for (const k of [-0.42, 0.42]) box(hx + k, hy + 0.04, 0, 0.14, 1.2, 1.12);
      add(new THREE.TorusGeometry(0.2, 0.07, 8, 20), iron, hx, hy + 0.78, 0);
      const n = Math.round((rail - hy - 0.95) / 0.3),
        links = new THREE.InstancedMesh(linkShape, iron, n),
        o = new THREE.Object3D();
      for (let i = 0; i < n; i++) {
        o.position.set(hx, hy + 1.05 + i * 0.3, 0);
        o.rotation.y = i % 2 ? 1.35 : 0.25;
        o.scale.setScalar(1.6);
        o.updateMatrix();
        links.setMatrixAt(i, o.matrix);
      }
      links.castShadow = true;
      this.group.add(links);
    }

    const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.055, 8, 6), iron, bolts.length),
      m = new THREE.Matrix4();
    bolts.forEach((v, i) => heads.setMatrixAt(i, m.makeTranslation(v)));
    this.group.add(heads);
    this.light = new THREE.PointLight('#ff7a2a', 20, 8, 1.6);
    this.light.position.set(0, foot + 0.6, 2.2);
    this.group.add(this.light);
  }

  /** `heat` is how angry it is, 0 to 1. `pour` says which spouts run. */
  draw(t: number, heat: number, pour: [boolean, boolean]) {
    this.time.value = t;
    const k = 0.45 + heat * 0.75 + Math.sin(t * 5) * 0.08;
    this.glow.emissive.setRGB(3.2 * k, 1.05 * k, 0.18 * k);
    this.flame.uniforms.uA.value = 0.25 + heat * 0.7;
    this.light.intensity = 14 + heat * 16 + Math.sin(t * 9) * 2;
    this.streams.forEach((s, i) => (s.visible = pour[i]));
  }
}
