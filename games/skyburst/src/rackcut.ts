// The cake and the stick rocket on the bench. The cake is a rack of tubes facing you, first row at the top.
import * as THREE from 'three';
import { onFace, type Model } from './cutaway';
import { ROWS, stickNeeded, toShots, type Cake, type Piece, type Rocket } from './pieces';
import { COLORS, inksOf, SLOTS, WRAPS, type Filling } from './recipe';
import { labelled, roundTube } from './label';
import { wrapping } from './wraps';
import { random } from './sim';

const lambert = (color: number, more: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ color, ...more });
/** A little of its own light, but not enough to glow. */
const lit = (color: number) => lambert(new THREE.Color(color).multiplyScalar(0.62).getHex(), { emissive: color, emissiveIntensity: 0.05 });
const hex = (i: number) => COLORS[i].hex;
const V = (x: number, y: number, z = -0.05) => new THREE.Vector3(x, y, z);

/** What both share: a body that is thrown away and rebuilt, a glow on the chosen part, and parts that drop in. */
abstract class Bench3D<P extends Piece> implements Model<P> {
  readonly group = new THREE.Group();
  spin = 0;
  abstract readonly anchors: Record<string, THREE.Vector3>;
  protected body = new THREE.Group();
  protected rooms: Record<string, THREE.Group> = {};
  /** Middle, width and height of each part that can glow. */
  protected areas: Record<string, [number, number, number, number]> = {};
  private dropped: { part: string; t: number } | null = null;
  private glow = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ color: 0xffd25e, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }),
  );
  constructor() {
    this.glow.position.z = -0.09;
    this.glow.renderOrder = 3;
    this.group.add(this.body, this.glow);
  }
  protected abstract build(piece: P): void;
  abstract partAt(x: number, y: number, behind: boolean): string | null;
  protected put(g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, into: THREE.Group = this.body): THREE.Mesh {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    into.add(o);
    return o;
  }
  rebuild(piece: P): void {
    this.body.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    });
    this.body.clear();
    this.rooms = {};
    this.build(piece);
  }
  drop(part: string): void {
    if (this.rooms[part]) this.dropped = { part, t: 0 };
  }
  update(dt: number, t: number, chosen: string): void {
    if (this.dropped) {
      const d = this.dropped;
      d.t = Math.min(1, d.t + dt * 2.6);
      this.rooms[d.part]?.position.set(0, 0, -0.25 * (1 - d.t) ** 3);
      if (d.t === 1) this.dropped = null;
    }
    const a = this.areas[chosen];
    if (a) {
      this.glow.position.x = a[0];
      this.glow.position.y = a[1];
      this.glow.scale.set(a[2], a[3], 1);
    }
    const goal = a ? 0.1 + 0.05 * Math.sin(t * 4) : 0;
    this.glow.material.opacity += (goal - this.glow.material.opacity) * 0.25;
    this.group.rotation.y += (this.spin - this.group.rotation.y) * 0.25;
  }
  pick(ray: THREE.Ray): string | null {
    const at = onFace(this.group, ray);
    return at && this.partAt(at.x, at.y, at.behind);
  }
}

const TALL = 0.132;
const TOP = 0.33;
const rowY = (i: number) => TOP - (i + 0.5) * TALL;
export class CakeCut extends Bench3D<Cake> {
  readonly anchors: Record<string, THREE.Vector3> = {
    wrap: V(-0.292, 0.3),
    fan: V(-0.2, 0.365),
    timing: V(-0.255, rowY(2) + 0.066),
  };
  constructor() {
    super();
    for (let i = 0; i < ROWS; i++) {
      this.anchors[`r${i}`] = V(i < 4 ? 0.255 : -0.255, rowY(i));
      this.areas[`r${i}`] = [0, rowY(i), 0.56, TALL - 0.008];
    }
  }
  protected build(p: Cake): void {
    const wide = 0.57;
    const high = ROWS * TALL;
    const mid = TOP - high / 2;
    this.put(new THREE.BoxGeometry(wide, high, 0.03), lambert(0x4a3524), 0, mid, 0.1);
    const paper = () => wrapping(p.wrap, 'cake');
    for (const s of [-1, 1]) {
      this.put(new THREE.BoxGeometry(0.03, high + 0.06, 0.2), paper(), s * (wide / 2 + 0.012), mid, 0.02);
      this.put(new THREE.BoxGeometry(wide, 0.03, 0.2), paper(), 0, mid + s * (high / 2 + 0.015), 0.02);
      this.put(new THREE.BoxGeometry(0.032, high + 0.062, 0.012), lambert(0xa07a2c), s * (wide / 2 + 0.012), mid, -0.084);
    }
    // The closed side: a wrapped board with a big label
    this.put(new THREE.BoxGeometry(wide + 0.05, high + 0.06, 0.012), paper(), 0, mid, 0.124);
    for (const s of [-1, 1]) this.put(new THREE.BoxGeometry(wide + 0.056, 0.022, 0.014), lambert(0xd9a83a), 0, mid + s * (high / 2 - 0.05), 0.125);
    this.put(new THREE.PlaneGeometry(0.44, 0.22), labelled(p), 0, mid + 0.04, 0.133);
    const kraft = lambert(0x9a784e, { side: THREE.DoubleSide });
    const hole = lambert(0x191210);
    const gap = 0.52 / p.across;
    const at = (row: number, place: number): [number, number] => [-((place - (p.across - 1) / 2) * gap), rowY(row)];
    p.rows.forEach((w, i) => {
      const room = (this.rooms[`r${i}`] = new THREE.Group());
      this.body.add(room);
      for (let k = 0; k < p.across; k++) {
        const [x, y] = at(i, k);
        const lean = ((k / (p.across - 1)) * 2 - 1) * p.fan * 0.05;
        const tube = this.put(new THREE.CylinderGeometry(0.05, 0.05, 0.13, 22, 1, true), kraft.clone(), x, y, 0.015);
        tube.rotation.set(Math.PI / 2, 0, 0);
        // Seen from the front, a fan shows as tubes pointing outwards
        const tilt = new THREE.Group();
        tilt.position.set(x, y, 0.08);
        tilt.rotation.y = lean;
        tube.position.set(0, 0, -0.065);
        tilt.add(tube);
        this.body.add(tilt);
        this.put(new THREE.CircleGeometry(0.047, 20), hole.clone(), 0, 0, 0.0, tilt).rotation.y = Math.PI;
        if (!w) continue;
        const inside = new THREE.Group();
        inside.position.copy(tilt.position);
        inside.rotation.copy(tilt.rotation);
        room.add(inside);
        const z = -0.11;
        if (w.kind === 'shell') {
          const s = w.shell;
          const stripe = s && SLOTS.map((q) => s[q]).find((f) => f);
          this.put(new THREE.SphereGeometry(0.043, 18, 12), lit(WRAPS[s?.wrap ?? 0]), 0, 0, z, inside);
          this.put(new THREE.TorusGeometry(0.042, 0.008, 7, 24), lit(stripe ? hex(stripe.color) : 0xffffff), 0, 0, z, inside).rotation.x = Math.PI / 2;
          continue;
        }
        const a = hex(w.color);
        const b = hex(w.to >= 0 ? w.to : w.color);
        this.put(new THREE.SphereGeometry(w.kind === 'star' ? 0.028 : 0.037, 16, 11), lit(w.kind === 'burst' ? 0xb48a58 : a), 0, 0, z, inside);
        if (w.kind !== 'star' || w.to >= 0) this.put(new THREE.TorusGeometry(w.kind === 'star' ? 0.028 : 0.037, 0.007, 7, 22), lit(w.kind === 'burst' ? a : b), 0, 0, z, inside).rotation.x = w.kind === 'burst' ? 0.5 : 0;
        if (w.effect !== 'plain') this.put(new THREE.OctahedronGeometry(0.012), lit(w.effect === 'strobe' ? 0xffffff : 0xffc46a), 0, 0, z - 0.04, inside);
      }
    });
    // The fuse, running through the tubes in the order they go off
    const cord: THREE.Vector3[] = [];
    if (p.order === 'together') for (let i = 0; i < ROWS; i++) cord.push(V(0.27, rowY(i), -0.02));
    else for (const s of toShots({ ...p, rows: p.rows.map((w) => w ?? { kind: 'star', color: 0, to: -1, effect: 'plain', shell: null }) })) cord.push(V(...at(s.from, Math.round(((s.off / 0.18 + 1) / 2) * (p.across - 1))), -0.02).add(V(0, -0.054, 0)));
    const line = lambert(0x7fae4a, { emissive: 0x2c4416 });
    for (let i = 1; i < cord.length; i++) {
      const [a, b] = [cord[i - 1], cord[i]];
      const o = this.put(new THREE.CylinderGeometry(0.005, 0.005, a.distanceTo(b), 6), line);
      o.position.copy(a).lerp(b, 0.5);
      o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    }
    kraft.dispose();
    hole.dispose();
  }
  partAt(x: number, y: number, behind: boolean): string | null {
    const i = Math.floor((TOP - y) / TALL);
    if (Math.abs(x) > 0.33 || y > TOP + 0.05 || y < TOP - ROWS * TALL - 0.05) return null;
    return behind || Math.abs(x) > 0.285 || i < 0 || i >= ROWS ? 'wrap' : `r${i}`;
  }
}

export class RocketCut extends Bench3D<Rocket> {
  readonly anchors = {
    outer: V(0.085, 0.2),
    core: V(0.02, 0.13),
    trail: V(0.02, -0.285),
    nose: V(0.03, 0.33),
    burst: V(-0.07, 0.056),
    fuse: V(-0.008, 0.018),
    motor: V(-0.045, -0.1),
    stick: V(-0.098, -0.33),
  };
  constructor() {
    super();
    this.areas = { outer: [0, 0.165, 0.2, 0.18], core: [0, 0.165, 0.085, 0.12], motor: [0, -0.1, 0.11, 0.19], burst: [0, 0.056, 0.2, 0.035] };
  }
  private half(r: number, h: number, y: number, m: THREE.Material): void {
    this.put(new THREE.CylinderGeometry(r, r, h, 32, 1, true, -Math.PI / 2, Math.PI), m, 0, y);
  }
  private grains(into: THREE.Group, spots: [number, number][], size: number, paint: (i: number) => THREE.Color): void {
    const o = new THREE.InstancedMesh(new THREE.SphereGeometry(size, 9, 7), lambert(0xffffff), Math.max(1, spots.length));
    const m = new THREE.Matrix4();
    spots.forEach(([x, y], i) => {
      o.setMatrixAt(i, m.makeTranslation(x, y, -0.004));
      o.setColorAt(i, paint(i));
    });
    into.add(o);
  }
  /** Rows of balls filling a box, leaving out another box in its middle. */
  private pack(w: number, y0: number, y1: number, size: number, hole = 0): [number, number][] {
    const out: [number, number][] = [];
    const across = Math.floor((w * 2) / (size * 2.05));
    for (let y = y0 + size; y <= y1 - size; y += size * 1.95)
      for (let i = 0; i < across; i++) {
        const x = -w + ((i + 0.5) * w * 2) / across;
        if (!hole || Math.abs(x) > hole || y < y0 + 0.028 || y > y1 - 0.028) out.push([x, y]);
      }
    return out;
  }
  protected build(p: Rocket): void {
    const dbl = { side: THREE.DoubleSide };
    const kraft = 0xb48a58;
    const rnd = random(4);
    // Payload case, split into the outer stars and a core
    this.half(0.115, 0.26, 0.15, lambert(kraft, dbl));
    this.half(0.12, 0.262, 0.15, wrapping(p.wrap, 'rocket', dbl));
    this.put(roundTube(0.123, 0.12), labelled(p), 0, 0.15);
    this.put(new THREE.PlaneGeometry(0.22, 0.26), lambert(0x7a5a3a, dbl), 0, 0.15, 0.03);
    this.put(new THREE.PlaneGeometry(0.095, 0.13), lambert(0x57402a, dbl), 0, 0.165, 0.014);
    for (const s of [-1, 1]) {
      this.put(new THREE.BoxGeometry(0.012, 0.262, 0.014), lambert(WRAPS[p.wrap]), s * 0.116, 0.15, -0.002);
      this.put(new THREE.BoxGeometry(0.006, 0.13, 0.016), lambert(0xb09a70), s * 0.047, 0.165, -0.004);
      this.put(new THREE.BoxGeometry(0.1, 0.006, 0.016), lambert(0xb09a70), 0, 0.165 + s * 0.065, -0.004);
    }
    const inks = (f: Filling) => {
      const a = new THREE.Color(hex(f.color)).multiplyScalar(0.85);
      const b = new THREE.Color(hex(f.to >= 0 ? f.to : f.color)).multiplyScalar(0.85);
      const own = f.layout === 'hand' ? inksOf(f).map((c) => new THREE.Color(hex(c)).multiplyScalar(0.85)) : null;
      const spice = new THREE.Color(f.effect === 'strobe' ? 0xffffff : 0xffe6a8);
      return (i: number) => (f.effect !== 'plain' && i % 4 === 0 ? spice : own ? own[i % own.length] : i % 2 ? b : a);
    };
    for (const slot of ['outer', 'core'] as const) {
      const room = (this.rooms[slot] = new THREE.Group());
      this.body.add(room);
      const f = p[slot];
      if (!f || !inksOf(f).length) continue;
      const size = [0.0085, 0.0115, 0.017][f.size];
      this.grains(room, slot === 'outer' ? this.pack(0.108, 0.075, 0.275, size, 0.052) : this.pack(0.042, 0.102, 0.228, size), size, inks(f));
    }
    // Burst powder: a dark band under the stars, deeper when there is more
    const dark = new THREE.Color(0x35343a);
    if (p.burst) this.grains(this.body, Array.from({ length: Math.round(p.burst * 14) }, () => [(rnd() - 0.5) * 0.2, 0.034 + rnd() * 0.004 * p.burst] as [number, number]), 0.0065, () => dark);
    // Timer between the motor and the payload
    const cord = 0.02 + p.fuse * 0.006;
    this.put(new THREE.CylinderGeometry(0.007, 0.007, cord, 8), lit(0xf1e2ae), 0, 0.012, -0.02);
    // Nose
    const cap = lambert(0xa8956e, dbl);
    if (p.nose === 'pointed') this.put(new THREE.ConeGeometry(0.12, 0.13, 32, 1, true, -Math.PI / 2, Math.PI), cap, 0, 0.345);
    else if (p.nose === 'round') this.put(new THREE.SphereGeometry(0.12, 30, 14, 0, Math.PI, 0, Math.PI / 2), cap, 0, 0.28).scale.y = 0.75;
    else this.put(new THREE.BoxGeometry(0.24, 0.02, 0.1), cap, 0, 0.29, 0.04);
    // Motor
    this.half(0.056, 0.2, -0.1, lambert(kraft, dbl));
    this.put(new THREE.PlaneGeometry(0.108, 0.2), lambert(0x57402a, dbl), 0, -0.1, 0.02);
    for (const s of [-1, 1]) this.put(new THREE.BoxGeometry(0.008, 0.2, 0.014), lambert(0xa88a5e), s * 0.055, -0.1, -0.002);
    this.grains(this.body, this.pack(0.049, -0.19, -0.175 + 0.017 * p.motor, 0.0068), 0.0068, () => dark);
    this.put(new THREE.CylinderGeometry(0.03, 0.05, 0.03, 20), lambert(0xc9b9a4), 0, -0.215);
    // The sparks it leaves
    const c = new THREE.Color(hex(p.trail));
    const chips = this.pack(0.034, -0.31, -0.235, 0.0085).map(([x, y]) => [x * (1 + (-0.235 - y) * 9), y] as [number, number]);
    this.grains(this.body, chips, 0.0085, () => c);
    // The stick, tied to the side. A mark shows how long it ought to be.
    const top = 0.02;
    const end = (v: number) => -0.2 - v * 0.021;
    this.put(new THREE.BoxGeometry(0.02, top - end(p.stick), 0.02), lambert(0xc79a5e), -0.092, (top + end(p.stick)) / 2, -0.01);
    const good = p.stick >= stickNeeded(p) - 0.01;
    this.put(new THREE.BoxGeometry(0.075, 0.007, 0.012), lit(good ? 0x58c070 : 0xff5a30), -0.092, end(stickNeeded(p)), -0.012);
    for (const y of [-0.03, -0.16]) this.put(new THREE.BoxGeometry(0.17, 0.012, 0.03), lambert(0xa89c74), -0.025, y, -0.012);
  }
  partAt(x: number, y: number, behind: boolean): string | null {
    if (Math.abs(x) > 0.17 || y > 0.43 || y < -0.43) return null;
    if (x < -0.065 && y < 0.02) return 'stick';
    if (y > 0.28) return 'nose';
    if (y > 0.075) return behind || (Math.abs(x) < 0.047 && y > 0.1 && y < 0.23) ? 'core' : 'outer';
    if (y > 0.03) return 'burst';
    if (y > 0) return 'fuse';
    return y > -0.23 ? 'motor' : 'trail';
  }
}
