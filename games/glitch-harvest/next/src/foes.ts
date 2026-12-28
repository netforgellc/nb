// MOCKUP: two candidates to take the skull's place. Add ?foe=bug, ?foe=rot or ?foe=all to the address.
import * as THREE from 'three';
import { TornKit } from './torn';

const place = new THREE.Matrix4();
const local = new THREE.Matrix4();
const e = new THREE.Euler();
const q = new THREE.Quaternion();
const v = new THREE.Vector3();
const size = new THREE.Vector3();
const MOST = 64;

class Eyes {
  private n = 0;
  readonly mesh: THREE.InstancedMesh;
  constructor(r: number) {
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(r, 10, 8), new THREE.MeshBasicMaterial({ toneMapped: false }), MOST * 2);
    this.mesh.frustumCulled = false;
    this.mesh.setColorAt(0, new THREE.Color());
  }
  add(x: number, y: number, z: number, color: THREE.Color): void {
    if (this.n >= MOST * 2) return;
    this.mesh.setMatrixAt(this.n, local.makeTranslation(x, y, z).premultiply(place));
    this.mesh.setColorAt(this.n++, color);
  }
  done(): void {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
    this.n = 0;
  }
}

/** A beetle. It scuttles, and opens its wing cases when it hunts. */
export class Bugs {
  private kit = new TornKit({ bands: 4.2, shift: 0.1, chunk: 4.6, holes: 0.02 });
  private body = this.kit.swarm('bug_body', MOST);
  private wings = [this.kit.swarm('bug_wing_l', MOST), this.kit.swarm('bug_wing_r', MOST)];
  private legs = this.kit.swarm('bug_leg', MOST * 6);
  private eyes = new Eyes(0.1);

  constructor(scene: THREE.Scene) {
    scene.add(...[this.body, ...this.wings, this.legs].flatMap((s) => s.meshes), this.eyes.mesh);
  }

  add(x: number, y: number, z: number, face: number, angry: number, seed: number, color: THREE.Color, t: number, dazed: boolean): void {
    const step = t * (angry > 0.5 ? 26 : 13) + seed;
    // Dazed: on its back, legs in the air
    place.compose(v.set(x, y + (dazed ? 0.75 : Math.abs(Math.sin(step)) * 0.04), z), q.setFromEuler(e.set(dazed ? Math.PI : 0, -face, dazed ? 0 : 0.1, 'YXZ')), size.setScalar(1.12));
    this.body.add(place, seed);
    const open = angry * (0.85 + 0.15 * Math.sin(t * 40 + seed));
    this.wings.forEach((w, i) => {
      const s = i ? 1 : -1;
      w.add(local.makeRotationFromEuler(e.set(0, s * open * 0.7, -open * 0.45, 'YXZ')).setPosition(0.3, 0.8, 0).premultiply(place), seed);
    });
    for (let i = 0; i < 6; i++) {
      const [row, right] = [i % 3, i > 2];
      const phase = step + (((row + (right ? 1 : 0)) % 2) * Math.PI);
      const swing = Math.sin(phase) * 0.32 + (row - 1) * -0.5;
      local.makeRotationFromEuler(e.set(Math.max(0, Math.cos(phase)) * 0.25 * (right ? -1 : 1), (right ? Math.PI : 0) + (right ? -swing : swing) * -1, 0, 'YXZ'));
      this.legs.add(local.setPosition(0.36 - row * 0.34, 0.33, right ? 0.26 : -0.26).premultiply(place), seed);
    }
    for (const s of [-1, 1]) this.eyes.add(0.765, 0.7, s * 0.205, color);
  }
  done(): void {
    for (const s of [this.body, ...this.wings, this.legs, this.eyes]) s.done();
  }
}

/** A rotten fruit with teeth. It hops along, snapping. */
export class Rots {
  private kit = new TornKit({ bands: 4.2, shift: 0.1, chunk: 4.6, holes: 0.02 });
  private top = this.kit.swarm('rot_top', MOST);
  private jaw = this.kit.swarm('rot_jaw', MOST);
  private eyes = new Eyes(0.095);

  constructor(scene: THREE.Scene) {
    scene.add(...this.top.meshes, ...this.jaw.meshes, this.eyes.mesh);
  }

  add(x: number, y: number, z: number, face: number, angry: number, seed: number, color: THREE.Color, t: number, dazed: boolean): void {
    const beat = t * (angry > 0.5 ? 11 : 6) + seed;
    const hop = dazed ? 0 : Math.abs(Math.sin(beat));
    const squash = 1 - 0.14 * (1 - Math.min(1, hop * 3));
    place.compose(v.set(x, y + 0.58 + hop * 0.32, z), q.setFromEuler(e.set(0, -face, 0.42, 'YXZ')), size.set(1.12 / Math.sqrt(squash), 1.12 * squash, 1.12 / Math.sqrt(squash)));
    this.top.add(place, seed);
    const gape = angry > 0.5 ? 0.25 + Math.abs(Math.cos(beat)) * 0.45 : 0.16;
    this.jaw.add(local.makeRotationZ(-gape).setPosition(-0.5, 0, 0).premultiply(place), seed);
    for (const s of [-1, 1]) this.eyes.add(0.565, 0.3, s * 0.235, color);
  }
  done(): void {
    for (const s of [this.top, this.jaw, this.eyes]) s.done();
  }
}
