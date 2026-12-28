// The boss of the Glasshouse, the Great Dome. For now only its model: three iron ribs behind mirrored panes that can swing.
import * as THREE from 'three';
import { noise } from './pieces';

export const DOME = { x: 0, y: 8.1, r: 5.5, panes: 11 };
export const RIBS = [0.25, 0.5, 0.75].map((k) => k * Math.PI);

export class DomeModel {
  group = new THREE.Group();
  panes: THREE.Group[] = [];

  constructor() {
    const iron = new THREE.MeshStandardMaterial({ color: '#8fae9c', roughness: 0.5, metalness: 0.4 }),
      brass = new THREE.MeshStandardMaterial({ color: '#d79a3e', roughness: 0.3, metalness: 0.9, envMapIntensity: 3 }),
      mirror = new THREE.MeshStandardMaterial({ color: '#6f868d', roughness: 0.42, metalness: 1, envMapIntensity: 1.6, emissive: '#1d363b' }),
      glass = ['#a8ece6', '#ffab3d', '#b57aff', '#58d27c'].map(
        (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.08, transparent: true, opacity: 0.55, envMapIntensity: 4, emissive: c, emissiveIntensity: 0.14, side: THREE.DoubleSide }),
      );
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z = 0, turn = 0, to: THREE.Object3D = this.group) => {
      const o = new THREE.Mesh(g, m);
      o.position.set(x, y, z);
      o.rotation.z = turn;
      o.castShadow = o.receiveShadow = true;
      to.add(o);
      return o;
    };
    const { r, panes } = DOME;
    // Sill, hub and the lantern on top
    add(new THREE.BoxGeometry(r * 2 + 1.1, 0.42, 1.3), iron, 0, -0.2);
    add(new THREE.BoxGeometry(r * 2 + 0.7, 0.14, 1.42), brass, 0, 0.06);
    add(new THREE.CylinderGeometry(0.85, 0.85, 0.7, 32, 1, false, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2), brass, 0, 0.12, 0.2);
    // Stained glass between the ribs, in rings
    for (let ring = 0; ring < 3; ring++) {
      const a = 1.15 + ring * 1.2,
        n = 4 + ring * 4;
      for (let i = 0; i < n; i++) {
        const from = (i / n) * Math.PI + 0.03,
          s = new THREE.Shape();
        s.absarc(0, 0, a + 1.08, from, from + Math.PI / n - 0.05, false);
        s.absarc(0, 0, a, from + Math.PI / n - 0.05, from, true);
        add(new THREE.ExtrudeGeometry(s, { depth: 0.24, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 1, curveSegments: 8 }), glass[(ring + Math.floor(noise(ring * 9 + Math.min(i, n - 1 - i)) * 4)) % 4], 0, 0, -0.5);
      }
    }
    // The three ribs, which hold it all up
    for (const a of RIBS) {
      const mid = (r - 0.7) / 2 + 0.6,
        rib = new THREE.Group();
      rib.position.set(Math.cos(a) * mid, Math.sin(a) * mid, 0.1);
      rib.rotation.z = a;
      add(new THREE.BoxGeometry(r - 1.3, 0.34, 0.62), iron, 0, 0, 0, 0, rib);
      add(new THREE.BoxGeometry(r - 1.3, 0.12, 0.8), brass, 0, 0, 0, 0, rib);
      for (const k of [-0.5, 0, 0.5]) add(new THREE.CylinderGeometry(0.3, 0.3, 0.86, 20).rotateX(Math.PI / 2), brass, k * (r - 1.9), 0, 0, 0, rib);
      this.group.add(rib);
    }
    // Mirrored panes round the outside, each on its own pin
    for (let i = 0; i < panes; i++) {
      const a = ((i + 0.5) / panes) * Math.PI,
        p = new THREE.Group(),
        wide = (Math.PI * r) / panes - 0.16;
      p.position.set(Math.cos(a) * r, Math.sin(a) * r, 0.1);
      p.rotation.z = a + Math.PI / 2;
      add(new THREE.BoxGeometry(wide, 0.2, 1), mirror, 0, 0, 0, 0, p);
      for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.09, 0.3, 1.08), brass, s * (wide / 2), 0, 0, 0, p);
      add(new THREE.CylinderGeometry(0.17, 0.17, 1.2, 16).rotateX(Math.PI / 2), brass, 0, 0, 0, 0, p);
      this.group.add(p);
      this.panes.push(p);
    }
    this.group.position.set(DOME.x, DOME.y, 0);
  }
}
