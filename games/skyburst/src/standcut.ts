// The sliced-open fountain and Roman candle on the bench. Both are upright tubes made of rooms stacked on
// top of each other, so they share everything but what goes in a room.
import * as THREE from 'three';
import { onFace, type Model } from './cutaway';
import { MOST_SHOTS, STAGES, type Candle, type Fountain, type Shot, type Stage, type Stand } from './pieces';
import { COLORS, WRAPS } from './recipe';
import { labelled, roundTube } from './label';
import { wrapping } from './wraps';
import { random } from './sim';

const lambert = (color: number, more: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ color, ...more });
const hex = (i: number) => COLORS[i].hex;

abstract class Stacked<P extends Stand> implements Model<P> {
  readonly group = new THREE.Group();
  spin = 0;
  abstract readonly anchors: Record<string, THREE.Vector3>;
  protected body = new THREE.Group();
  protected rooms: Record<string, THREE.Group> = {};
  protected rnd = random(5);
  private blinkers: THREE.MeshLambertMaterial[] = [];
  private dropped: { part: string; t: number } | null = null;
  private glow = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ color: 0xffd25e, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }),
  );

  /** `radius` of the tube; rooms from `top` downwards, each `tall`. */
  constructor(
    protected radius: number,
    protected top: number,
    protected tall: number,
    protected names: string[],
  ) {
    this.glow.position.z = -0.05;
    this.glow.scale.set(radius * 2 - 0.03, tall - 0.008, 1);
    this.glow.renderOrder = 3;
    this.group.add(this.body, this.glow);
  }
  protected abstract contents(piece: P, room: number, into: THREE.Group): void;
  protected abstract extras(piece: P): void;

  protected put(g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, into: THREE.Group = this.body): THREE.Mesh {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    into.add(o);
    return o;
  }
  protected floorOf(room: number): number {
    return this.top - (room + 1) * this.tall;
  }
  /** Grains filling part of a room from its floor up. */
  protected grains(into: THREE.Group, floor: number, high: number, size: number, paint: (i: number) => THREE.Color, blink = false): void {
    const m = lambert(0xffffff);
    if (blink) this.blinkers.push(m);
    const wide = this.radius - 0.018 - size;
    const cols = Math.floor((wide * 2) / (size * 2.05));
    const rows = Math.max(1, Math.floor(high / (size * 1.85)));
    const o = new THREE.InstancedMesh(new THREE.SphereGeometry(size, 9, 7), m, cols * rows);
    const at = new THREE.Matrix4();
    for (let i = 0; i < cols * rows; i++) {
      const row = Math.floor(i / cols);
      const x = -wide + ((i % cols) + (row % 2 ? 0.75 : 0.25)) * ((wide * 2) / cols);
      at.makeTranslation(x, floor + size + row * size * 1.85, (this.rnd() - 0.5) * size * 0.5);
      o.setMatrixAt(i, at);
      o.setColorAt(i, paint(i).clone().multiplyScalar(0.8));
    }
    into.add(o);
  }

  rebuild(piece: P): void {
    this.body.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    });
    this.body.clear();
    this.blinkers = [];
    this.rnd = random(5);
    const { radius: r, top, tall } = this;
    const long = tall * this.names.length;
    const mid = top - long / 2;
    const half = (rad: number, h: number) => new THREE.CylinderGeometry(rad, rad, h, 36, 1, true, -Math.PI / 2, Math.PI);
    this.put(half(r, long), lambert(0xb48a58, { side: THREE.DoubleSide }), 0, mid);
    this.put(half(r + 0.006, long + 0.004), wrapping(piece.wrap, piece.type, { side: THREE.DoubleSide }), 0, mid);
    this.put(roundTube(r + 0.009, 0.12), labelled(piece), 0, mid + long * 0.08);
    for (const s of [-1, 1]) {
      this.put(new THREE.BoxGeometry(0.018, long, 0.012), lambert(WRAPS[piece.wrap]), s * (r + 0.003), mid, -0.002);
      this.put(new THREE.BoxGeometry(0.01, long, 0.014), lambert(0xe3c28e), s * (r - 0.01), mid, -0.004);
    }
    this.names.forEach((name, i) => {
      const floor = this.floorOf(i);
      this.put(new THREE.PlaneGeometry(r * 2 - 0.02, tall), lambert(i % 2 ? 0x674b30 : 0x7a5a3a, { side: THREE.DoubleSide }), 0, floor + tall / 2, 0.03);
      if (i) this.put(new THREE.BoxGeometry(r * 2 - 0.02, 0.008, 0.03), lambert(0xf0d9a8), 0, floor + tall, -0.008);
      const room = (this.rooms[name] = new THREE.Group());
      this.body.add(room);
      this.contents(piece, i, room);
    });
    this.extras(piece);
  }
  drop(part: string): void {
    if (this.rooms[part]) this.dropped = { part, t: 0 };
  }
  update(dt: number, t: number, chosen: string): void {
    if (this.dropped) {
      const d = this.dropped;
      d.t = Math.min(1, d.t + dt * 2.6);
      const k = 1 - (1 - d.t) ** 3;
      this.rooms[d.part].position.set(0, (1 - k) * 0.12, (k - 1) * 0.2);
      if (d.t === 1) this.dropped = null;
    }
    const i = this.names.indexOf(chosen);
    if (i >= 0) this.glow.position.y = this.floorOf(i) + this.tall / 2;
    const goal = i >= 0 ? 0.07 + 0.04 * Math.sin(t * 4) : 0;
    this.glow.material.opacity += (goal - this.glow.material.opacity) * 0.25;
    for (const m of this.blinkers) m.emissive.setScalar(Math.sin(t * 9) > 0.5 ? 0.5 : 0);
    this.group.rotation.y += (this.spin - this.group.rotation.y) * 0.25;
  }
  pick(ray: THREE.Ray): string | null {
    const at = onFace(this.group, ray);
    if (!at || Math.abs(at.x) > this.radius + 0.06) return null;
    return this.partAt(at.x, at.y, at.behind);
  }
  protected roomAt(y: number): string | null {
    return this.names[Math.floor((this.top - y) / this.tall)] ?? null;
  }
  protected abstract partAt(x: number, y: number, behind: boolean): string | null;
}

export class FountainCut extends Stacked<Fountain> {
  readonly anchors = {
    top: new THREE.Vector3(0.1, 0.13, -0.04),
    middle: new THREE.Vector3(0.1, -0.035, -0.04),
    bottom: new THREE.Vector3(0.1, -0.2, -0.04),
    nozzle: new THREE.Vector3(-0.04, 0.27, -0.03),
    wrap: new THREE.Vector3(-0.15, -0.16, -0.01),
  };
  constructor() {
    super(0.15, 0.22, 0.165, [...STAGES]);
  }
  protected contents(p: Fountain, room: number, into: THREE.Group): void {
    const s: Stage | null = p[STAGES[room]];
    if (!s) return;
    const a = new THREE.Color(hex(s.color));
    const b = new THREE.Color(hex(s.to >= 0 ? s.to : s.color));
    const spice = new THREE.Color(s.effect === 'glitter' ? 0xffffff : 0xffe6a8);
    const star = s.stars >= 0 ? new THREE.Color(hex(s.stars)) : null;
    const floor = this.floorOf(room) + 0.006;
    // A layer that burns longer is packed deeper
    const high = (this.tall - 0.02) * (0.3 + 0.7 * ((s.burn - 1) / 7));
    this.grains(into, floor, high, 0.0105, (i) => (s.effect !== 'plain' && i % 4 === 0 ? spice : i % 2 ? b : a), s.effect === 'glitter');
    if (star)
      for (let i = 0; i < 5; i++) this.put(new THREE.SphereGeometry(0.021, 14, 10), lambert(star.getHex(), { emissive: star.getHex(), emissiveIntensity: 0.15 }), -0.092 + i * 0.046, floor + 0.024 + (i % 2) * Math.max(0, high - 0.05), -0.022, into);
  }
  protected extras(p: Fountain): void {
    this.group.scale.setScalar([0.86, 1, 1.1][p.size]);
    // The clay nozzle: two halves with a gap that shows how wide it is
    const gap = 0.012 + p.nozzle * 0.0062;
    const clay = lambert(0xc9b9a4, { side: THREE.DoubleSide });
    for (const s of [-1, 1]) {
      const shape = new THREE.Shape([[gap, 0], [0.142, 0], [0.142, 0.03], [gap + 0.035, 0.085], [gap, 0.085]].map(([x, y]) => new THREE.Vector2(x * s, y)));
      this.put(new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: false }), clay, 0, 0.222, -0.012);
    }
    this.put(new THREE.PlaneGeometry(gap * 2, 0.085), lambert(0x15110f, { side: THREE.DoubleSide }), 0, 0.264, 0.02);
    const cord = this.put(new THREE.CylinderGeometry(0.008, 0.008, 0.13, 8), lambert(0xf1e2ae), 0.02, 0.33, -0.004);
    cord.rotation.z = -0.35;
    this.put(new THREE.BoxGeometry(0.46, 0.04, 0.3), lambert(0x8a6a44), 0, -0.3, 0.08);
  }
  protected partAt(x: number, y: number, behind: boolean): string | null {
    if (y > 0.4 || y < -0.34) return null;
    if (y > 0.222) return 'nozzle';
    return behind || Math.abs(x) > this.radius - 0.012 || y < -0.275 ? 'wrap' : this.roomAt(y);
  }
}

export class CandleCut extends Stacked<Candle> {
  readonly anchors: Record<string, THREE.Vector3> = {
    wrap: new THREE.Vector3(-0.09, 0.3, -0.01),
    timing: new THREE.Vector3(-0.05, 0.004, -0.04),
  };
  constructor() {
    super(0.095, 0.37, 0.122, Array.from({ length: MOST_SHOTS }, (_, i) => `s${i}`));
    this.names.forEach((n, i) => (this.anchors[n] = new THREE.Vector3(i < 4 ? 0.03 : -0.03, this.floorOf(i) + 0.075, -0.05)));
  }
  protected contents(p: Candle, room: number, into: THREE.Group): void {
    const s: Shot | null = p.shots[room];
    if (!s) return;
    const floor = this.floorOf(room) + 0.004;
    const dark = new THREE.Color(0x35343a);
    const delay = new THREE.Color(0xb9ac98);
    // From the bottom: slow powder that keeps the time, black powder that throws, then the star
    const slow = 0.008 + p.gap * 0.0058;
    this.put(new THREE.BoxGeometry(this.radius * 2 - 0.024, slow, 0.02), lambert(delay.getHex()), 0, floor + slow / 2, -0.004, into);
    this.grains(into, floor + slow, 0.006 + p.lift * 0.0014, 0.0058, () => dark);
    const y = floor + 0.075;
    const a = hex(s.color);
    const b = hex(s.to >= 0 ? s.to : s.color);
    const m = (c: number) => lambert(c, { emissive: c, emissiveIntensity: 0.14 });
    if (s.kind === 'comet') {
      const o = this.put(new THREE.CylinderGeometry(0.036, 0.036, 0.066, 22), m(a), 0, y, -0.012, into);
      o.scale.x = 1.35;
      this.put(new THREE.CylinderGeometry(0.05, 0.05, 0.016, 22), m(b), 0, y - 0.024, -0.014, into);
    } else {
      this.put(new THREE.SphereGeometry(0.034, 20, 14), m(s.kind === 'burst' ? 0xb48a58 : a), 0, y, -0.012, into);
      const ring = this.put(new THREE.TorusGeometry(0.034, 0.007, 7, 26), m(s.kind === 'burst' ? a : b), 0, y, -0.012, into);
      ring.rotation.x = Math.PI / 2;
      if (s.kind === 'burst') this.put(new THREE.TorusGeometry(0.034, 0.007, 7, 26), m(b), 0, y, -0.012, into);
    }
    if (s.effect !== 'plain') for (const x of [-0.062, 0.062]) this.put(new THREE.OctahedronGeometry(0.012), m(s.effect === 'strobe' ? 0xffffff : 0xffc46a), x, y, -0.012, into);
  }
  protected extras(): void {
    this.group.scale.setScalar(1);
    const cord = this.put(new THREE.CylinderGeometry(0.008, 0.008, 0.1, 8), lambert(0xf1e2ae), 0.02, 0.41, -0.004);
    cord.rotation.z = -0.35;
    this.put(new THREE.BoxGeometry(0.3, 0.035, 0.24), lambert(0x8a6a44), 0, -0.382, 0.06);
  }
  protected partAt(x: number, y: number, behind: boolean): string | null {
    if (y > this.top || y < -0.4) return null;
    return behind || Math.abs(x) > this.radius - 0.008 ? 'wrap' : this.roomAt(y);
  }
}
