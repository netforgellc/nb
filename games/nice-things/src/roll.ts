// How round things lie and turn while they roll. Only for the eye: the rules know nothing of it.
import * as THREE from 'three';
import { STUFF } from './room';
import type { Piece } from './sim';

/** These roll on their side, the others like a ball. */
const TINS: ReadonlySet<string> = new Set(['can', 'dented']);
const BALLS: ReadonlySet<string> = new Set(['melon', 'orange']);
const UP = new THREE.Vector3(0, 1, 0);

interface Roll { q: THREE.Quaternion; x: number; z: number; /** From 0, standing, to 1, on its side. */ lie: number; /** Which way a can's long side points, and how far it has rolled. */ along: number; turn: number }

export class Rolls {
  private all = new WeakMap<Piece, Roll>();
  private v = new THREE.Vector3();
  private step = new THREE.Quaternion();

  /** Puts its place and turn into `at` and `q`. Comes with the turn it has on the shelf. False: it never rolled, and stands as it was put. */
  place(p: Piece, at: THREE.Vector3, q: THREE.Quaternion, dt: number): boolean {
    const tin = TINS.has(p.kind);
    if (!tin && !BALLS.has(p.kind)) return false;
    let o = this.all.get(p);
    if (!o) {
      if (p.state !== 'loose') return false;
      this.all.set(p, (o = { q: q.clone(), x: p.x, z: p.z, lie: 0, along: Math.atan2(-p.vx, p.vz), turn: 0 }));
    }
    const { r, h } = STUFF[p.kind], dx = p.x - o.x, dz = p.z - o.z, far = Math.hypot(dx, dz), by = far / (r * p.size);
    o.x = p.x; o.z = p.z;
    if (tin) {
      if (p.state === 'loose') o.lie = Math.min(1, o.lie + dt * 5);
      if (far > 1e-4) {
        // It swings round until it lies across its way. Which end is which doesn't matter, so never by more than a quarter turn.
        const off = Math.atan2(-dx, dz) - o.along;
        o.along += (off - Math.round(off / Math.PI) * Math.PI) * (1 - Math.exp(-10 * dt));
        o.turn += by * ((Math.cos(o.along) * dz - Math.sin(o.along) * dx) / far);
      }
      const c = Math.cos(o.along), s = Math.sin(o.along);
      o.q.setFromAxisAngle(this.v.set(c, 0, s), o.turn).multiply(this.step.setFromAxisAngle(this.v.set(s, 0, -c), (o.lie * Math.PI) / 2));
    } else if (far > 1e-4) o.q.premultiply(this.step.setFromAxisAngle(this.v.set(dz / far, 0, -dx / far), by)).normalize();
    q.copy(o.q);
    // It turns about its middle, and the models stand on their foot.
    const lean = (o.lie * Math.PI) / 2, high = tin ? (h / 2) * Math.cos(lean) + r * Math.sin(lean) : h / 2;
    at.set(p.x, p.y + high * p.size, p.z).sub(this.v.copy(UP).multiplyScalar((h / 2) * p.size).applyQuaternion(q));
    return true;
  }
}
