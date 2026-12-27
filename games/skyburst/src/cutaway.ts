// The shell on the bench, sliced in half so you can see what is packed inside.
// The open side faces -z, towards the player.
import * as THREE from 'three';
import { COLORS, inksOf, SLOTS, type Recipe, type Slot } from './recipe';
import { labelled, roundBall, roundTube } from './label';
import { wrapping } from './wraps';
import { random } from './sim';

export type Part = 'tail' | 'wrap' | Slot | 'burst' | 'fuse' | 'lift';
/** A sliced model on the bench. Parts are named by strings, because each type of firework has its own. */
export interface Model<P> {
  readonly group: THREE.Group;
  spin: number;
  /** Where each label's line ends, on the cut face. Screen left is +x. */
  readonly anchors: Record<string, THREE.Vector3>;
  rebuild(piece: P): void;
  drop(part: string): void;
  update(dt: number, t: number, chosen: string): void;
  pick(ray: THREE.Ray): string | null;
}
/** Where a ray meets the cut face, in the model's own measurements. */
export function onFace(group: THREE.Group, ray: THREE.Ray): { x: number; y: number; behind: boolean } | null {
  const inv = group.matrixWorld.clone().invert();
  const o = ray.origin.clone().applyMatrix4(inv);
  const d = ray.direction.clone().transformDirection(inv);
  if (Math.abs(d.z) < 0.05) return null;
  const t = -o.z / d.z;
  return { x: o.x + d.x * t, y: o.y + d.y * t, behind: o.z > 0 };
}
const R = 0.25;
/** Where one layer ends and the next begins, for picking. */
const EDGE = { core: 0.086, middle: 0.158, outer: 0.236 };
const GAP = { outer: [EDGE.middle, EDGE.outer], middle: [EDGE.core, EDGE.middle], core: [0, EDGE.core] };

const lambert = (color: number, more: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ color, ...more });

export class Cutaway implements Model<Recipe> {
  readonly group = new THREE.Group();
  /** Turned by swiping. */
  spin = 0;
  private body = new THREE.Group();
  private rings = {} as Record<Slot, THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>>;
  private blinkers: THREE.MeshLambertMaterial[] = [];
  private can = false;
  private rooms = {} as Record<Slot, THREE.Group>;
  private dropped: { slot: Slot; t: number } | null = null;
  /** Where each label's line ends, on the cut face. Screen left is +x. */
  readonly anchors: Record<Part, THREE.Vector3> = {
    tail: new THREE.Vector3(0.03, R + 0.05, 0),
    outer: new THREE.Vector3(0.155, 0.125, -0.03),
    middle: new THREE.Vector3(0.122, -0.01, -0.03),
    core: new THREE.Vector3(0.045, -0.035, -0.03),
    wrap: new THREE.Vector3(-0.18, 0.18, -0.01),
    burst: new THREE.Vector3(-EDGE.middle, 0.01, -0.03),
    fuse: new THREE.Vector3(-0.012, -0.15, -0.03),
    lift: new THREE.Vector3(-0.09, -R - 0.05, -0.01),
  };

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

  /** Neat rows of stars that fill one layer from edge to edge, and nothing else. */
  private rows(slot: Slot, star: number): [number, number][] {
    const [a, b] = GAP[slot];
    const lo = a ? a + 0.007 : 0;
    const hi = b - 0.007;
    const n = Math.max(1, Math.floor((hi - lo) / (star * 1.9)));
    const out: [number, number][] = [];
    for (let i = 0; i < n; i++) {
      const r = a ? lo + ((i + 0.5) * (hi - lo)) / n : hi - star - i * star * 2;
      if (r < star) {
        out.push([0, 0]);
        break;
      }
      const around = Math.floor((this.can ? 8 : Math.PI * 2) * (r / (star * 2.08)));
      for (let k = 0; k < around; k++) out.push(this.along((k + (i % 2) / 2) / around, r));
    }
    return out;
  }
  /** A point part of the way (0 to 1) around a layer: a circle, or a square in a cylinder. */
  private along(u: number, r: number): [number, number] {
    if (!this.can) return [Math.cos(u * Math.PI * 2) * r, Math.sin(u * Math.PI * 2) * r];
    const side = Math.floor(u * 4) % 4;
    const d = ((u * 4) % 1) * 2 * r - r;
    return ([[r, d], [-d, r], [-r, -d], [d, -r]] as [number, number][])[side];
  }
  /** A flat shape filling a layer. */
  private pane(a: number, b: number): THREE.BufferGeometry {
    if (!this.can) return a ? new THREE.RingGeometry(a, b, 64) : new THREE.CircleGeometry(b, 48);
    const s = new THREE.Shape([[-b, -b], [b, -b], [b, b], [-b, b]].map(([x, y]) => new THREE.Vector2(x, y)));
    if (a) s.holes.push(new THREE.Path([[-a, -a], [-a, a], [a, a], [a, -a]].map(([x, y]) => new THREE.Vector2(x, y))));
    return new THREE.ShapeGeometry(s);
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
    const paper = wrapping(r.wrap, 'shell', { side: THREE.DoubleSide });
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
    band.visible = !this.can;
    this.add(this.can ? roundTube(R + 0.009, 0.17) : roundBall(R + 0.015, 0.17), labelled(r));

    // Three rooms, each with its own floor, so an empty one looks empty
    const m4 = new THREE.Matrix4();
    for (const slot of SLOTS) {
      const [lo, hi] = GAP[slot];
      const floor = { outer: 0x8d6a45, middle: 0x7a5a3a, core: 0x674b30 }[slot];
      this.add(this.pane(lo, hi), lambert(floor, { side: THREE.DoubleSide }), 0, 0, 0.012);
      this.add(this.pane(hi - 0.0035, hi + 0.0035), lambert(0xf0d9a8, { side: THREE.DoubleSide }), 0, 0, -0.012);
      const glow = this.rings[slot];
      glow.geometry.dispose();
      glow.geometry = this.pane(lo, hi);
      const f = r[slot];
      const own = f?.layout === 'hand' ? inksOf(f).map((c) => new THREE.Color(COLORS[c].hex)) : null;
      const room = (this.rooms[slot] = new THREE.Group());
      this.body.add(room);
      if (!f || own?.length === 0) continue;
      const a = new THREE.Color(COLORS[f.color].hex);
      const b = new THREE.Color(COLORS[f.to >= 0 ? f.to : f.color].hex);
      if (f.kind === 'shells') {
        const size = slot === 'core' ? 0.066 : 0.03;
        for (let i = 0; i < f.count; i++) {
          const [x, y] = slot === 'core' ? [0, 0] : this.along((i + 0.5) / f.count, (lo + hi) / 2);
          const ball = new THREE.Mesh(new THREE.SphereGeometry(size, 20, 14), lambert(a.getHex()));
          const tie = new THREE.Mesh(new THREE.TorusGeometry(size, size * 0.11, 6, 24), lambert(b.getHex()));
          ball.position.set(x, y, -0.004);
          tie.position.copy(ball.position);
          tie.rotation.x = Math.PI / 2;
          room.add(ball, tie);
        }
        continue;
      }
      const star = [0.0105, 0.0145, 0.025][f.size];
      const spots = this.rows(slot, star);
      const m = lambert(0xffffff);
      if (f.effect === 'strobe') this.blinkers.push(m);
      const ball = new THREE.InstancedMesh(new THREE.SphereGeometry(star, 10, 7), m, spots.length);
      spots.forEach(([x, y], i) => {
        ball.setMatrixAt(i, m4.makeTranslation(x, y, 0));
        const c = (own ? own[i % own.length] : i % 2 ? b : a).clone();
        if (f.effect === 'crackle' && i % 4 === 0) c.set(0xffe6a8);
        ball.setColorAt(i, c);
      });
      room.add(ball);
    }

    // Burst charge: a band of dark grains around the core and around the middle
    const grains = Math.round(r.burst * 15);
    if (grains) {
      const g = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0068, 7, 5), lambert(0x3a3536), grains);
      for (let i = 0; i < grains; i++) {
        const [x, y] = this.along(rnd(), (i % 5 < 2 ? EDGE.core : EDGE.middle) + (rnd() - 0.5) * 0.008);
        g.setMatrixAt(i, m4.makeTranslation(x, y, -0.014 - rnd() * 0.006));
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

  /** Show a layer landing in its room. */
  drop(slot: string): void {
    this.dropped = { slot: slot as Slot, t: 0 };
  }

  update(dt: number, t: number, chosen: string): void {
    if (this.dropped) {
      const d = this.dropped;
      d.t = Math.min(1, d.t + dt * 2.6);
      const k = 1 - (1 - d.t) ** 3;
      this.rooms[d.slot].position.set(0, (1 - k) * 0.16, (k - 1) * 0.2);
      this.rooms[d.slot].scale.setScalar(0.7 + 0.3 * k);
      if (d.t === 1) this.dropped = null;
    }
    for (const slot of SLOTS) {
      const goal = chosen === slot ? 0.05 + 0.03 * Math.sin(t * 4) : 0;
      const m = this.rings[slot].material;
      m.opacity += (goal - m.opacity) * 0.25;
      this.rings[slot].visible = m.opacity > 0.01;
    }
    for (const m of this.blinkers) m.emissive.setScalar(Math.sin(t * 9) > 0.5 ? 0.55 : 0);
    this.group.rotation.y += (this.spin - this.group.rotation.y) * 0.25;
  }

  pick(ray: THREE.Ray): Part | null {
    const at = onFace(this.group, ray);
    if (!at) return null;
    const { x, y } = at;
    if (y > R + 0.005) return y < R + 0.2 && Math.abs(x) < 0.12 ? 'tail' : null;
    if (y < -R - 0.005) return y > -R - 0.24 && Math.abs(x) < 0.17 ? 'lift' : null;
    if (at.behind) return Math.hypot(x, y) < R + 0.04 ? 'wrap' : null; // looking at the back
    if (Math.abs(x) < 0.024 && y < -0.12) return 'fuse';
    const r = this.can ? Math.max(Math.abs(x), Math.abs(y)) : Math.hypot(x, y);
    if (r < EDGE.core) return 'core';
    if (r < EDGE.middle) return 'middle';
    if (r < EDGE.outer) return 'outer';
    return r < R + 0.04 ? 'wrap' : null;
  }
}
