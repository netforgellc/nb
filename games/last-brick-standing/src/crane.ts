// The boss of the Timber Mill, the Log Crane. For now only its model: a timber tower, a jib that carries a load of logs, and a winch.
import * as THREE from 'three';
import { log } from './mill';
import { iron, linkShape, noise, tex } from './pieces';

export const CRANE = { x: -3.4, foot: 3.2, top: 13.2, reach: 7.6, back: 2.1 };

export class CraneModel {
  group = new THREE.Group();
  jib = new THREE.Group();
  load = new THREE.Group();
  drum: THREE.Group;

  constructor() {
    const { x, foot, top, reach, back } = CRANE,
      oak = new THREE.MeshStandardMaterial({ map: tex.wood, normalMap: tex.woodN, color: '#ffc285', roughness: 0.75 }),
      pale = new THREE.MeshStandardMaterial({ map: tex.wood, normalMap: tex.woodN, color: '#ffe0b0', roughness: 0.75 }),
      red = new THREE.MeshStandardMaterial({ color: '#a8321f', roughness: 0.5, metalness: 0.4 });
    /** A timber from one place to another. */
    const beam = (to: THREE.Object3D, a: [number, number], b: [number, number], wide: number, m = oak, z = 0, deep = wide) => {
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]),
        g = new THREE.BoxGeometry(wide, long, deep),
        uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * wide + noise(a[0] * 7 + b[1]), (uv.getY(i) * long) / 2.4);
      const o = new THREE.Mesh(g, m);
      o.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z);
      o.rotation.z = Math.atan2(b[1] - a[1], b[0] - a[0]) - Math.PI / 2;
      o.castShadow = o.receiveShadow = true;
      to.add(o);
    };
    const part = (to: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, px: number, py: number, z = 0) => {
      const o = new THREE.Mesh(g, m);
      o.position.set(px, py, z);
      o.castShadow = o.receiveShadow = true;
      to.add(o);
      return o;
    };
    const bolt = (to: THREE.Object3D, px: number, py: number, z = 0.42) => part(to, new THREE.CylinderGeometry(0.1, 0.1, 0.16, 6).rotateX(Math.PI / 2), iron, px, py, z);

    // The tower: two legs in three stories, crossed braces between them
    const half = 1.05,
      floors = 3,
      high = (top - foot) / floors;
    for (let i = 0; i < floors; i++) {
      const y = foot + i * high;
      for (const s of [-1, 1]) beam(this.group, [x + s * half, y + 0.16], [x + s * half, y + high - 0.16], 0.46, i % 2 ? pale : oak, 0, 0.8);
      beam(this.group, [x - half, y + 0.35], [x + half, y + high - 0.35], 0.24, pale, 0.24, 0.2);
      beam(this.group, [x + half, y + 0.35], [x - half, y + high - 0.35], 0.24, pale, -0.02, 0.2);
      beam(this.group, [x - half - 0.45, y], [x + half + 0.45, y], 0.34, oak, 0, 1);
      for (const s of [-1, 1]) {
        part(this.group, new THREE.BoxGeometry(0.62, 0.3, 1.06), iron, x + s * half, y + 0.02);
        bolt(this.group, x + s * half, y + 0.02, 0.56);
      }
      bolt(this.group, x, y + high / 2, 0.38);
    }
    part(this.group, new THREE.CylinderGeometry(1.25, 1.35, 0.34, 36), iron, x, top + 0.1);

    // It stands on a shelf that is braced against the post at the side
    beam(this.group, [-6.9, foot - 0.34], [x + half + 0.6, foot - 0.34], 0.4, oak, 0, 1.1);
    beam(this.group, [-6.6, foot - 1.35], [x - 0.9, foot - 0.45], 0.36, pale, 0, 0.6);
    part(this.group, new THREE.BoxGeometry(0.3, 0.8, 1.16), iron, -6.55, foot - 0.4);
    part(this.group, new THREE.BoxGeometry(0.3, 0.8, 0.8), iron, -6.55, foot - 1.3);

    // The jib, which turns on the ring: a long truss, a cabin, and a box of stones behind
    this.jib.position.set(x, top + 0.3, 0);
    const J = this.jib;
    beam(J, [-back, 0.2], [reach, 0.2], 0.32, oak, 0, 0.7);
    beam(J, [0.1, 1.75], [reach - 0.3, 0.5], 0.22, oak, 0, 0.5);
    beam(J, [0.1, 1.75], [-back, 0.35], 0.2, oak, 0, 0.5);
    beam(J, [0.1, 0.2], [0.1, 1.85], 0.34, pale, 0, 0.6);
    for (let i = 1; i < 6; i++) {
      const a = i * 1.2,
        y = 1.75 - (a / reach) * 1.28;
      beam(J, [a, 0.3], [a, y], 0.14, pale, 0, 0.36);
      beam(J, [a, 0.3], [a - 1.05, y + 0.12], 0.12, pale, 0.1, 0.16);
    }
    part(J, new THREE.BoxGeometry(1.05, 0.95, 0.95), oak, -back + 0.35, -0.35);
    for (const k of [-0.3, 0.3]) part(J, new THREE.BoxGeometry(0.1, 1, 1.02), iron, -back + 0.35 + k, -0.35);
    for (let i = 0; i < 7; i++) {
      const s = part(J, new THREE.IcosahedronGeometry(0.24 + noise(i) * 0.08, 1), new THREE.MeshStandardMaterial({ map: tex.stone, color: '#b3a897', roughness: 1 }), -back + 0.02 + (i % 4) * 0.24, 0.2 + noise(i + 4) * 0.12, (noise(i + 9) - 0.5) * 0.6);
      s.rotation.set(i, i * 2, 0);
    }

    // The winch on the tower, with a red wheel
    this.drum = new THREE.Group();
    this.drum.position.set(x, foot + high * 1.5, 0.55);
    part(this.drum, new THREE.CylinderGeometry(0.42, 0.42, 0.5, 24).rotateX(Math.PI / 2), oak, 0, 0);
    part(this.drum, new THREE.TorusGeometry(0.72, 0.075, 10, 36), red, 0, 0, 0.34);
    for (let i = 0; i < 3; i++) part(this.drum, new THREE.BoxGeometry(1.4, 0.09, 0.08), red, 0, 0, 0.34).rotation.z = (i / 3) * Math.PI;
    part(this.drum, new THREE.CylinderGeometry(0.13, 0.13, 0.9, 16).rotateX(Math.PI / 2), iron, 0, 0, 0.1);
    this.group.add(this.drum, J);

    // The load: three logs in chains, under a pulley
    const L = this.load;
    L.position.set(reach - 0.55, 0, 0);
    const links = (a: [number, number], b: [number, number]) => {
      const n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.2),
        m = new THREE.InstancedMesh(linkShape, iron, n),
        o = new THREE.Object3D();
      for (let i = 0; i < n; i++) {
        const k = (i + 0.5) / n;
        o.position.set(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, 0);
        o.rotation.set(0, i % 2 ? 1.35 : 0.25, Math.atan2(b[0] - a[0], a[1] - b[1]), 'ZYX');
        o.updateMatrix();
        m.setMatrixAt(i, o.matrix);
      }
      m.castShadow = true;
      L.add(m);
    };
    part(L, new THREE.CylinderGeometry(0.34, 0.34, 0.24, 24).rotateX(Math.PI / 2), red, 0, -0.1);
    links([0, -0.4], [0, -3.4]);
    part(L, new THREE.TorusGeometry(0.2, 0.06, 8, 20), iron, 0, -3.55);
    links([-0.1, -3.7], [-1.05, -4.75]);
    links([0.1, -3.7], [1.05, -4.75]);
    for (const [lx, ly] of [[-0.62, -5.2], [0.62, -5.2], [0, -4.14]]) {
      const l = log(0.6, 1.6);
      l.position.set(lx, ly - 0.05, 0);
      l.rotation.z = lx * 3;
      L.add(l);
    }
    for (const s of [-1, 1]) part(L, new THREE.BoxGeometry(0.12, 1.3, 1.7), iron, s * 1.24, -5.2);
    part(L, new THREE.BoxGeometry(2.6, 0.12, 1.7), iron, 0, -5.9);
    J.add(L);
  }
}
