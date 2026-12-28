// The bugs, and the fake fruit. They all face +x until turned.
import * as THREE from 'three';
import { TornKit } from './torn';

const place = new THREE.Matrix4();
const local = new THREE.Matrix4();
const e = new THREE.Euler();
const q = new THREE.Quaternion();
const v = new THREE.Vector3();
const size = new THREE.Vector3();
const MOST = 64;
const [CALM, ANGRY] = ['#0c1024', '#ff2038'].map((c) => new THREE.Color(c));

/** Pupils: dark when calm, and glowing red on the hunt. */
class Pupils {
  private n = 0;
  readonly mesh: THREE.InstancedMesh;
  constructor(r: number, private most: number) {
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(r, 12, 10), new THREE.MeshBasicMaterial({ toneMapped: false }), most * 2);
    this.mesh.frustumCulled = false;
    this.mesh.setColorAt(0, CALM);
  }
  add(x: number, y: number, z: number, angry: boolean): void {
    if (this.n + 2 > this.most * 2) return;
    for (const s of [-1, 1]) {
      this.mesh.setMatrixAt(this.n, local.makeTranslation(x, y, z * s).premultiply(place));
      this.mesh.setColorAt(this.n++, angry ? ANGRY : CALM);
    }
  }
  done(): void {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
    this.n = 0;
  }
}

/** Little beetles. They scuttle, and throw their wing cases open when they hunt. */
export class Bugs {
  private kit = new TornKit({ bands: 4.2, shift: 0.1, chunk: 4.6, holes: 0.015 });
  private body = this.kit.swarm('bug_body', MOST);
  private brows = this.kit.swarm('bug_brows', MOST);
  private wings = [this.kit.swarm('bug_wing_l', MOST), this.kit.swarm('bug_wing_r', MOST)];
  private legs = this.kit.swarm('bug_leg', MOST * 6);
  private pupils = new Pupils(0.13, MOST);

  constructor(scene: THREE.Scene) {
    scene.add(...[this.body, this.brows, ...this.wings, this.legs].flatMap((s) => s.meshes), this.pupils.mesh);
  }

  add(x: number, y: number, z: number, face: number, angry: boolean, seed: number, t: number, dazed: boolean): void {
    const step = t * (angry ? 26 : 13) + seed;
    // Dazed: on its back, legs in the air, rocking
    place.compose(v.set(x, y + (dazed ? 0.8 : Math.abs(Math.sin(step)) * 0.05), z), q.setFromEuler(e.set(dazed ? Math.PI + Math.sin(t * 7) * 0.2 : Math.sin(step) * 0.05, -face, dazed ? 0 : 0.12, 'YXZ')), size.setScalar(1.12));
    this.body.add(place, seed);
    if (angry) this.brows.add(place, seed);
    const open = angry ? 0.85 + 0.15 * Math.sin(t * 40 + seed) : 0;
    this.wings.forEach((w, i) => {
      const s = i ? 1 : -1;
      w.add(local.makeRotationFromEuler(e.set(0, s * open * 0.7, -open * 0.45, 'YXZ')).setPosition(0.2, 0.82, 0).premultiply(place), seed);
    });
    for (let i = 0; i < 6; i++) {
      const [row, right] = [i % 3, i > 2];
      const phase = step + ((row + (right ? 1 : 0)) % 2) * Math.PI;
      const swing = Math.sin(phase) * 0.32 - (row - 1) * 0.5;
      local.makeRotationFromEuler(e.set(Math.max(0, Math.cos(phase)) * 0.25 * (right ? -1 : 1), right ? Math.PI + swing : -swing, 0, 'YXZ'));
      this.legs.add(local.setPosition(0.28 - row * 0.32, 0.33, right ? 0.22 : -0.22).premultiply(place), seed);
    }
    this.pupils.add(0.765, 0.835, 0.2, angry);
  }
  done(): void {
    for (const s of [this.body, this.brows, ...this.wings, this.legs, this.pupils]) s.done();
  }
}

/** The fake fruit, once it has shown its teeth. It hops along, snapping. */
export class Fakes {
  private kit = new TornKit({ bands: 4.2, shift: 0.1, chunk: 4.6, holes: 0.015 });
  private top = this.kit.swarm('fake_top', 2);
  private jaw = this.kit.swarm('fake_jaw', 2);
  private pupils = new Pupils(0.115, 2);

  constructor(scene: THREE.Scene) {
    scene.add(...this.top.meshes, ...this.jaw.meshes, this.pupils.mesh);
  }

  add(x: number, z: number, face: number, angry: boolean, seed: number, t: number, dazed: boolean, big: number): void {
    const beat = t * 11 + seed;
    const hop = dazed ? 0 : Math.abs(Math.sin(beat));
    const squash = 1 - 0.16 * (1 - Math.min(1, hop * 3));
    const wide = (1.15 * big) / Math.sqrt(squash);
    place.compose(v.set(x, 0.58 * big + hop * 0.34, z), q.setFromEuler(e.set(dazed ? Math.sin(t * 9) * 0.3 : 0, -face, 0.42, 'YXZ')), size.set(wide, 1.15 * big * squash, wide));
    this.top.add(place, seed);
    const gape = dazed ? 0.12 : 0.25 + Math.abs(Math.cos(beat)) * 0.4;
    this.jaw.add(local.makeRotationZ(-gape).setPosition(-0.5, 0, 0).premultiply(place), seed);
    this.pupils.add(0.535, 0.45, 0.215, angry);
  }
  done(): void {
    for (const s of [this.top, this.jaw, this.pupils]) s.done();
  }
}
