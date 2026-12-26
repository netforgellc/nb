// The shell on the bench, sliced in half so you can see what is packed inside.
// The open side faces -z, towards the player.
import * as THREE from 'three';
import { COLORS, SLOTS, WRAPS, type Filling, type Recipe, type Slot } from './recipe';
import { random } from './sim';

export type Part = 'tail' | 'wrap' | Slot | 'burst' | 'fuse' | 'lift';
const R = 0.25;
const RADIUS: Record<Slot, number> = { outer: 0.208, middle: 0.142, core: 0.075 };
/** Where one layer ends and the next begins, for picking. */
const EDGE = { core: 0.108, middle: 0.176, outer: 0.236 };
const GAP = { outer: [EDGE.middle, EDGE.outer], middle: [EDGE.core, EDGE.middle], core: [0, EDGE.core] };

const lambert = (color: number, more: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ color, ...more });

export class Cutaway {
  readonly group = new THREE.Group();
  /** Turned by swiping. */
  spin = 0;
  private body = new THREE.Group();
  private rings = {} as Record<Slot, THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>>;
  private blinkers: THREE.MeshLambertMaterial[] = [];
  private can = false;

  constructor() {
    this.group.add(this.body);
    for (const slot of SLOTS) {
      const [a, b] = GAP[slot];
      const m = new THREE.MeshBasicMaterial({ color: 0xffd25e, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
      const ring = new THREE.Mesh(a ? new THREE.RingGeometry(a + 0.002, b - 0.002, 48) : new THREE.CircleGeometry(b - 0.002, 40), m);
      ring.position.z = -0.03;
      ring.renderOrder = 3;
      this.rings[slot] = ring;
      this.group.add(ring);
    }
  }

  private add(g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    this.body.add(o);
    return o;
  }

  /** Move a point on a unit ball to where it belongs inside this casing. */
  private settle(v: THREE.Vector3, r: number): THREE.Vector3 {
    if (this.can) v.divideScalar(Math.max(Math.hypot(v.x, v.z), Math.abs(v.y)) || 1);
    return v.multiplyScalar(r);
  }

  private spots(f: Filling, r: number): THREE.Vector3[] {
    const out: THREE.Vector3[] = [];
    const small = [0.014, 0.0185, 0.03][f.size];
    if (f.kind === 'shells') {
      if (r < 0.1) return [new THREE.Vector3(0, 0, 0.01)];
      for (let i = 0; i < f.count; i++) {
        const a = (i / f.count) * Math.PI * 2 + 0.5;
        out.push(this.settle(new THREE.Vector3(Math.cos(a), Math.sin(a), 0.12), r));
      }
      return out;
    }
    if (f.layout === 'sphere') {
      const n = Math.round(((r * r) / (small * small)) * 2.6);
      for (let i = 0; i < n; i++) {
        const y = 1 - (2 * (i + 0.5)) / n;
        const q = Math.sqrt(1 - y * y);
        const a = i * 2.399963;
        if (Math.sin(a) * q > 0.06) out.push(this.settle(new THREE.Vector3(Math.cos(a) * q, y, Math.sin(a) * q), r));
      }
      // A neat row along the cut, so each layer reads clearly
      const edge = Math.floor((Math.PI * 2 * r) / (small * 2.15));
      for (let i = 0; i < edge; i++) {
        const a = (i / edge) * Math.PI * 2;
        out.push(this.settle(new THREE.Vector3(Math.cos(a), Math.sin(a), 0), r));
      }
      return out;
    }
    const n = Math.max(10, Math.floor((Math.PI * 2 * r) / (small * 2.3)));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      if (f.layout === 'ring') out.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r * 0.42, Math.abs(Math.sin(a)) * r * 0.3));
      else if (f.layout === 'heart') {
        const y = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a);
        out.push(new THREE.Vector3(Math.sin(a) ** 3 * r, ((y + 2.5) / 16) * r, 0));
      } else {
        const b = (i / n) * Math.PI * 4;
        const q = r * (0.72 + 0.32 * (i / n));
        out.push(new THREE.Vector3(Math.cos(b) * q, Math.sin(b) * q, 0));
      }
    }
    return out;
  }

  rebuild(r: Recipe): void {
    this.body.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
    this.body.clear();
    this.blinkers = [];
    this.can = r.shape === 'can';
    this.group.scale.setScalar([0.82, 1, 1.12][r.size]);
    const rnd = random(5);
    const kraft = lambert(0xb48a58, { side: THREE.DoubleSide });
    const paper = lambert(WRAPS[r.wrap], { side: THREE.DoubleSide });
    const rim = lambert(0xe3c28e, { side: THREE.DoubleSide });

    // Casing and wrapper
    if (this.can) {
      this.add(new THREE.CylinderGeometry(R, R, R * 2, 40, 1, true, -Math.PI / 2, Math.PI), kraft);
      this.add(new THREE.CylinderGeometry(R + 0.006, R + 0.006, R * 2 + 0.01, 40, 1, true, -Math.PI / 2, Math.PI), paper);
      for (const s of [-1, 1]) {
        const cap = this.add(new THREE.CircleGeometry(R, 40, 0, Math.PI), kraft, 0, s * R);
        cap.rotation.x = Math.PI / 2;
        this.add(new THREE.BoxGeometry(R * 2 + 0.012, 0.014, 0.008), rim, 0, s * R, -0.002);
        this.add(new THREE.BoxGeometry(0.014, R * 2, 0.008), rim, s * R, 0, -0.002);
      }
    } else {
      this.add(new THREE.SphereGeometry(R, 40, 26, 0, Math.PI), kraft);
      this.add(new THREE.SphereGeometry(R + 0.006, 40, 26, 0, Math.PI), paper);
      this.add(new THREE.RingGeometry(R - 0.012, R + 0.007, 64), rim, 0, 0, -0.002);
    }
    const band = this.add(new THREE.TorusGeometry(R + 0.007, 0.006, 6, 40, Math.PI), lambert(0xffd25e));
    band.rotation.x = Math.PI / 2;

    // Stars and small shells
    const m4 = new THREE.Matrix4();
    for (const slot of SLOTS) {
      const f = r[slot];
      if (!f) continue;
      const spots = this.spots(f, RADIUS[slot]);
      const a = new THREE.Color(COLORS[f.color].hex);
      const b = new THREE.Color(COLORS[f.to >= 0 ? f.to : f.color].hex);
      if (f.kind === 'shells') {
        const size = slot === 'core' ? 0.066 : slot === 'middle' ? 0.036 : 0.04;
        spots.forEach((p) => {
          this.add(new THREE.SphereGeometry(size, 18, 12), lambert(a.getHex()), p.x, p.y, p.z);
          const tie = this.add(new THREE.TorusGeometry(size, 0.004, 6, 20), lambert(b.getHex()), p.x, p.y, p.z);
          tie.rotation.x = Math.PI / 2;
        });
        continue;
      }
      const m = lambert(0xffffff);
      if (f.effect === 'strobe') this.blinkers.push(m);
      const ball = new THREE.InstancedMesh(new THREE.SphereGeometry([0.014, 0.0185, 0.03][f.size], 10, 7), m, spots.length);
      const dusty = new THREE.Color(0x2a2018);
      spots.forEach((p, i) => {
        ball.setMatrixAt(i, m4.makeTranslation(p.x, p.y, p.z));
        const c = (i % 2 ? b : a).clone().lerp(dusty, f.trail * 0.09); // trails come from charcoal
        if (f.effect === 'crackle' && i % 3 === 0) c.set(0xffe6a8);
        ball.setColorAt(i, c);
      });
      this.body.add(ball);
    }

    // Burst charge: dark grains filling the gaps
    const grains = Math.round(r.burst * 26);
    if (grains) {
      const g = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0085, 7, 5), lambert(0x4a4440), grains);
      for (let i = 0; i < grains; i++) {
        const a = rnd() * Math.PI * 2;
        const gap = [0.03, 0.108, 0.175][i % 3] + (rnd() - 0.5) * 0.02;
        const q = r.core || i % 3 ? gap : rnd() * 0.085;
        g.setMatrixAt(i, m4.makeTranslation(Math.cos(a) * q, Math.sin(a) * q, 0.004 + rnd() * 0.012));
      }
      this.body.add(g);
    }

    // Time fuse, up from the bottom. A longer fuse reaches further in.
    const long = 0.08 + (r.fuse / 6) * 0.17;
    this.add(new THREE.CylinderGeometry(0.011, 0.011, long, 10), lambert(0xf1e2ae), 0, -R + long / 2 - 0.01, -0.018);
    this.add(new THREE.SphereGeometry(0.015, 10, 8), lambert(0xff7a2a, { emissive: 0xff5a10, emissiveIntensity: 0.6 }), 0, -R + long - 0.01, -0.018);

    // Lift charge: a paper cup of black powder underneath
    const deep = 0.05 + r.lift * 0.012;
    this.add(new THREE.CylinderGeometry(0.13, 0.1, deep, 30, 1, true, -Math.PI / 2, Math.PI), kraft, 0, -R - 0.012 - deep / 2);
    const powder = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0105, 7, 5), lambert(0x35343a), Math.round(26 + r.lift * 15));
    for (let i = 0; i < powder.count; i++) {
      const y = rnd();
      const x = (rnd() * 2 - 1) * (0.088 + 0.028 * y);
      powder.setMatrixAt(i, m4.makeTranslation(x, -R - 0.012 - deep + 0.012 + y * (deep - 0.024), 0.002 + rnd() * 0.02));
    }
    this.body.add(powder);

    // Rising tail: a comet stuck on top
    if (r.tail !== 'none') {
      const fat = r.tail === 'thick' ? 0.055 : 0.034;
      const shade = { gold: 0xe0a040, thick: 0xe08a28, silver: 0xd5dbe6, whistle: 0x3f8fc0 }[r.tail];
      this.add(new THREE.CylinderGeometry(fat, fat, 0.075, 20), lambert(shade), 0, R + 0.046);
      if (r.tail === 'whistle') this.add(new THREE.CylinderGeometry(0.02, 0.02, 0.05, 14), lambert(0xf2ead6), 0, R + 0.1);
    }
  }

  /** `waiting`: a part is in hand, so every layer glows. `chosen`: the part being tuned. */
  update(t: number, waiting: boolean, chosen: Part): void {
    for (const slot of SLOTS) {
      const goal = waiting ? 0.26 + 0.14 * Math.sin(t * 5) : chosen === slot ? 0.16 : 0;
      const m = this.rings[slot].material;
      m.opacity += (goal - m.opacity) * 0.25;
      this.rings[slot].visible = m.opacity > 0.01;
    }
    for (const m of this.blinkers) m.emissive.setScalar(Math.sin(t * 9) > 0.5 ? 0.55 : 0);
    this.group.rotation.y += (this.spin - this.group.rotation.y) * 0.25;
  }

  pick(ray: THREE.Ray): Part | null {
    const inv = this.group.matrixWorld.clone().invert();
    const o = ray.origin.clone().applyMatrix4(inv);
    const d = ray.direction.clone().transformDirection(inv);
    if (Math.abs(d.z) < 0.05) return null;
    const t = -o.z / d.z;
    const x = o.x + d.x * t;
    const y = o.y + d.y * t;
    if (y > R + 0.005) return y < R + 0.2 && Math.abs(x) < 0.12 ? 'tail' : null;
    if (y < -R - 0.005) return y > -R - 0.24 && Math.abs(x) < 0.17 ? 'lift' : null;
    if (o.z > 0) return Math.hypot(x, y) < R + 0.04 ? 'wrap' : null; // looking at the back
    if (Math.abs(x) < 0.024 && y < -0.12) return 'fuse';
    const r = this.can ? Math.max(Math.abs(x), Math.abs(y)) : Math.hypot(x, y);
    if (r < EDGE.core) return 'core';
    if (r < EDGE.middle) return 'middle';
    if (r < EDGE.outer) return 'outer';
    return r < R + 0.04 ? 'wrap' : null;
  }
}
