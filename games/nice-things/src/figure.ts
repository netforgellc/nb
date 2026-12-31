// Draws somebody from the points in doll.ts: one mesh, with a bone for each part.
import * as THREE from 'three';
import { EL, ER, FL, FR, HAT, HEAD, HL, HR, KL, KR, SL, SR, WL, WR } from './doll';
import { LOOKS, skin } from './models';

const PARTS = ['body', 'head', 'hat', 'arm', 'arm', 'fore', 'fore', 'thigh', 'thigh', 'shin', 'shin'];
/** The limbs: from which point to which. Same order as in PARTS, from the fourth on. */
const LIMBS: [number, number][] = [[SL, EL], [SR, ER], [EL, WL], [ER, WR], [HL, KL], [HR, KR], [KL, FL], [KR, FR]];
const DOWN = new THREE.Vector3(0, -1, 0), ONE = new THREE.Vector3(1, 1, 1);
const shapes = new Map<string, THREE.BufferGeometry>();
const a = new THREE.Vector3(), b = new THREE.Vector3(), x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3(), hip = new THREE.Vector3(), neck = new THREE.Vector3(), q = new THREE.Quaternion(), trunk = new THREE.Quaternion(), back = new THREE.Quaternion(), m = new THREE.Matrix4();

export class Figure {
  readonly mesh: THREE.SkinnedMesh;
  private bones = PARTS.map(() => new THREE.Bone());

  constructor(look: string, scene: THREE.Scene) {
    let g = shapes.get(look);
    if (!g) shapes.set(look, (g = skin(PARTS.map((p) => `${look}_${p}`))));
    this.mesh = new THREE.SkinnedMesh(g, LOOKS.toy);
    this.mesh.bind(new THREE.Skeleton(this.bones, PARTS.map(() => new THREE.Matrix4())), new THREE.Matrix4());
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    // Its real place is only known to the bones.
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  /** `spin`: how far the hat has turned in the air. 0 while it is on the head. */
  draw(p: Float32Array, spin: number): void {
    const at = (v: THREE.Vector3, i: number) => v.fromArray(p, i * 3), set = (i: number, v: THREE.Vector3, r: THREE.Quaternion) => this.bones[i]!.matrixWorld.compose(v, r, ONE);
    const middle = (v: THREE.Vector3, i: number, j: number) => at(v, i).add(at(b, j)).multiplyScalar(0.5);
    middle(hip, HL, HR);
    middle(neck, SL, SR);
    y.copy(neck).sub(hip).normalize();
    z.copy(at(a, SR)).sub(at(b, SL)).add(at(a, HR)).sub(at(b, HL));
    z.addScaledVector(y, -z.dot(y)).normalize();
    x.crossVectors(y, z);
    trunk.setFromRotationMatrix(m.makeBasis(x, y, z));
    set(0, hip, trunk);
    neck.addScaledVector(y, 0.1);
    // The head follows its own point, and otherwise faces the way the trunk does.
    y.copy(at(a, HEAD)).sub(neck).normalize();
    z.addScaledVector(y, -z.dot(y)).normalize();
    x.crossVectors(y, z);
    q.setFromRotationMatrix(m.makeBasis(x, y, z));
    set(1, neck, q);
    if (spin) set(2, at(a, HAT), q.setFromAxisAngle(b.set(0.12, 1, 0.05).normalize(), spin));
    else set(2, a.copy(neck).addScaledVector(y, 0.47), q);
    back.copy(trunk).invert();
    LIMBS.forEach(([i, j], k) => {
      at(a, i);
      z.copy(at(b, j)).sub(a).normalize().applyQuaternion(back);
      set(3 + k, a, q.setFromUnitVectors(DOWN, z).premultiply(trunk));
    });
  }
}
