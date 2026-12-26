// The people across the lake, and the boats that came out to watch. They are too far away to hear.
import * as THREE from 'three';
import { model } from './models';

const FLASHES = 70;
interface Boat {
  group: THREE.Group;
  crew: THREE.Group | null;
  x: number;
  z: number;
  phase: number;
  size: number;
}
export class Crowd {
  readonly group = new THREE.Group();
  /** About 1 for each ordinary shell in the last few seconds. */
  private thrill = 0;
  private boats: Boat[] = [];
  private wheel = model('wheel');
  private flash: THREE.Points;
  private lit = new Float32Array(FLASHES);

  constructor(moored: { x: number; z: number }) {
    this.group.add(model('town'));
    this.wheel.position.set(-75, 20, -396);
    this.group.add(this.wheel);
    const add = (x: number, z: number, turn: number, sail = false, crew = true) => {
      const group = model(sail ? 'sail' : 'boat');
      const people = !sail && crew ? model('crew') : null;
      if (people) group.add(people);
      group.rotation.set(0, turn, 0, 'YXZ');
      this.group.add(group);
      this.boats.push({ group, crew: people, x, z, phase: x * 0.7, size: sail ? 0.6 : 1 });
    };
    add(moored.x, moored.z, 0.08, false, false);
    add(-30, -50, 0.9);
    add(24, -66, -0.7);
    add(47, -52, 2.2);
    add(-58, -105, 1.9, true);
    add(33, -122, -1.2, true);
    // Cameras flashing along the quay
    const g = new THREE.BufferGeometry();
    const at = new Float32Array(FLASHES * 3);
    for (let i = 0; i < FLASHES; i++) at.set([-180 + Math.random() * 290, 2.6 + Math.random() * 1.6, -397], i * 3);
    g.setAttribute('position', new THREE.BufferAttribute(at, 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(FLASHES * 3), 3));
    this.flash = new THREE.Points(
      g,
      new THREE.PointsMaterial({ size: 2.6 * Math.min(2, devicePixelRatio), sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    this.flash.frustumCulled = false;
    this.group.add(this.flash);
  }
  /** Something went off. Size is 1 for an ordinary shell. */
  burst(size: number): void {
    // Twenty little stars are nice, but they are not twenty shells
    this.thrill += size > 0.5 ? size : size * 0.35;
  }
  /** `soft` turns off the camera flashes. */
  update(dt: number, t: number, soft: boolean): void {
    this.thrill *= Math.exp(-0.16 * dt);
    this.wheel.rotation.z = t * 0.09;
    const c = this.flash.geometry.attributes.color as THREE.BufferAttribute;
    const eager = soft ? 0 : Math.min(1, this.thrill / 4) * 0.6;
    this.lit.forEach((v, i) => {
      this.lit[i] = Math.random() < eager * dt ? 1 : v * Math.exp(-dt * 11);
      const k = this.lit[i] * 2.4;
      c.setXYZ(i, k, k, k * 1.1);
    });
    c.needsUpdate = true;
    const hop = Math.min(1, this.thrill / 2);
    for (const b of this.boats) {
      const s = t * 0.9 + b.phase;
      b.group.position.set(b.x, 0.05 + Math.sin(s) * 0.05 * b.size, b.z);
      b.group.rotation.z = Math.sin(s * 0.8 + 1) * 0.035 * b.size;
      b.group.rotation.x = Math.sin(s * 0.63) * 0.02 * b.size;
      if (b.crew) b.crew.position.y = Math.abs(Math.sin(t * 7 + b.phase)) * 0.16 * hop;
    }
  }
}
