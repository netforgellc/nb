// The yard behind the building, and what only it has: gate, bell, balloons, giant plates, showpieces and the evening.
import * as THREE from 'three';
import { chinaLook, chinaShape, model } from './models';
import type { Room } from './room';
import { brick, dice, drawn } from './shop';
import { ARM, PLATE_H, ROLLER_HITS, type Yard } from './yard';

const HIGH = 4.1;
/** Afternoon turns to dusk in this many seconds. */
const DAY = 420;
/** Afternoon, sunset and dusk: sky, sun, how strong it is, light from above, from below, and how strong. */
const HOURS = [
  [0x8fc4dd, 0xfff0d8, 2.5, 0xeaf4ff, 0x8a7a6a, 1.35],
  [0xe8a06c, 0xffb877, 2.3, 0xffd9c0, 0x7a5a5a, 1.2],
  [0x3a3560, 0xa9b4ff, 1.35, 0x9fa6e8, 0x4a3a55, 1.25],
] as const;
const BALLOONS = [0xe64a3e, 0xffc736, 0x58c9a2, 0x5b8fe0, 0xff86a4].map((c) => new THREE.Color(c));

const cobbles = () => drawn(1024, 1024, (c) => {
  const r = dice(31), n = 16, s = 1024 / n;
  c.fillStyle = '#231f25';
  c.fillRect(0, 0, 1024, 1024);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const w = s - 7 - r() * 5, h = s - 7 - r() * 5, l = 24 + r() * 9, x = i * s + (j % 2) * (s / 2) + 3, y = j * s + 3;
    for (const off of [0, -1024]) {
      c.fillStyle = `hsl(${250 + r() * 40} 7% ${l}%)`;
      c.beginPath(); c.roundRect(x + off, y, w, h, 15); c.fill();
      c.fillStyle = `hsl(260 8% ${l + 6}% / .5)`;
      c.beginPath(); c.roundRect(x + off + 6, y + 5, w - 18, h * 0.4, 10); c.fill();
    }
  }
});

export class Court {
  private doors: THREE.Group[] = [];
  private bell = new THREE.Group();
  private plates: THREE.InstancedMesh;
  private balloons: THREE.InstancedMesh;
  private strings: THREE.InstancedMesh;
  private shows: Record<'piano' | 'chandelier' | 'roller', THREE.Group>;
  private arm = new THREE.Group();
  private lamps = new THREE.MeshBasicMaterial({ color: 0xffd890, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  private panes = new THREE.MeshBasicMaterial({ color: 0x6d5a48 });
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private q2 = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private one = new THREE.Vector3(1, 1, 1);
  private a = new THREE.Color();
  private b = new THREE.Color();

  constructor(private scene: THREE.Scene, room: Room, private sun: THREE.DirectionalLight, private sky: THREE.HemisphereLight) {
    const { w: W, d: D } = room, { gate, bell } = room.yard!;
    const plain = (color: number, roughness = 0.8) => new THREE.MeshStandardMaterial({ color, roughness, envMapIntensity: 0.4 });
    const slab = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, to: THREE.Object3D = scene) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      b.position.set(x, y, z);
      b.castShadow = b.receiveShadow = true;
      to.add(b);
      return b;
    };
    // ---------- ground and walls ----------
    const flat = (w: number, d: number, x: number, z: number, y = 0) => {
      const map = cobbles();
      map.repeat.set(w / 4, d / 4);
      const f = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map, roughness: 0.8, envMapIntensity: 0.3 }));
      f.position.set(x, y, z);
      f.receiveShadow = true;
      scene.add(f);
    };
    flat(W * 2, D * 2, 0, 0);
    flat(12, 5, gate.x, -D - 2.5, -0.01);
    slab(W * 2 + 0.4, 0.3, D * 2 + 0.2, 0, -0.17, 0, plain(0x2a2529));
    // In front of the yard, where only an upright phone looks.
    slab(60, 0.1, 14, 0, -0.42, D + 7, plain(0x1d1a20)).castShadow = false;
    const walls = new THREE.MeshStandardMaterial({ map: brick(['#a86f52', '#965f46', '#b98263']), roughness: 0.92, envMapIntensity: 0.25 });
    const wall = (w: number, h: number, x: number, y: number, z: number, turn = 0) => {
      const g = new THREE.PlaneGeometry(w, h), uv = g.getAttribute('uv'), p = g.getAttribute('position');
      for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) + (turn ? -z : x), p.getY(i) + y);
      const m = new THREE.Mesh(g, walls);
      m.position.set(x, y, z);
      m.rotation.y = turn;
      m.receiveShadow = true;
      scene.add(m);
    };
    const { x, y, w, h } = room.window, left = x - w / 2, right = x + w / 2, low = y - h / 2, top = y + h / 2, L = gate.x - gate.hw, R = gate.x + gate.hw, arch = 3.1;
    const part = (x0: number, x1: number, y0: number, y1: number) => wall(x1 - x0, y1 - y0, (x0 + x1) / 2, (y0 + y1) / 2, -D);
    part(-W, L, 0, HIGH); part(L, R, arch, HIGH); part(R, left, 0, HIGH); part(left, right, 0, low); part(left, right, top, HIGH); part(right, W, 0, HIGH);
    wall(D * 2, 2.9, -W, 1.45, 0, Math.PI / 2);
    const stone = plain(0xcdbfae, 0.85), green = plain(0x3f6f62, 0.6);
    slab(W * 2 + 0.5, 0.16, 0.5, 0, HIGH + 0.05, -D - 0.12, stone);
    slab(0.5, 0.16, D * 2 + 0.3, -W - 0.12, 2.95, 0, stone);
    for (const [x0, x1] of [[-W, L], [R, W]] as const) slab(x1 - x0, 0.3, 0.07, (x0 + x1) / 2, 0.15, -D + 0.03, stone);
    slab(0.07, 0.3, D * 2, -W + 0.03, 0.15, 0, stone);
    slab(0.3, 0.75, D * 2 + 0.2, W + 0.15, 0.37, 0, walls);
    slab(0.44, 0.12, D * 2 + 0.3, W + 0.15, 0.8, 0, stone);
    // ---------- the gate ----------
    for (const e of [-1, 1]) {
      slab(0.42, arch + 0.25, 0.5, gate.x + e * (gate.hw + 0.18), (arch + 0.25) / 2, -D - 0.02, stone);
      const door = new THREE.Group();
      door.position.set(gate.x + e * gate.hw, 0, -D - 0.12);
      slab(gate.hw - 0.02, arch - 0.06, 0.1, (-e * gate.hw) / 2, arch / 2, 0, green, door);
      for (const yy of [0.5, 1.55, 2.6]) slab(gate.hw - 0.1, 0.14, 0.05, (-e * gate.hw) / 2, yy, 0.07, plain(0x2f554b, 0.6), door);
      this.doors.push(door);
      scene.add(door);
    }
    slab(gate.hw * 2 + 0.8, 0.3, 0.52, gate.x, arch + 0.2, -D - 0.02, stone);
    // The other side of the street.
    const street = new THREE.Mesh(new THREE.PlaneGeometry(12, 4), new THREE.MeshStandardMaterial({ color: 0x7d6a62, roughness: 1, envMapIntensity: 0.1 }));
    street.position.set(gate.x, 2, -D - 5);
    scene.add(street);
    // ---------- the window he looks out of ----------
    for (const yy of [low, top]) slab(w + 0.34, 0.13, yy === low ? 0.36 : 0.24, x, yy, -D + 0.02, stone);
    for (const xx of [left, right]) slab(0.15, h, 0.22, xx, y, -D, stone);
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(w + 1, h + 1), this.panes);
    pane.position.set(x, y, -D - 1.6);
    scene.add(pane);
    // Windows further along, with nobody in them.
    for (const wx of [-9.4, -6.2]) {
      slab(1.5, 1.25, 0.1, wx, 2.9, -D + 0.01, stone);
      const g = new THREE.Mesh(new THREE.PlaneGeometry(1.24, 1), this.panes);
      g.position.set(wx, 2.9, -D + 0.07);
      scene.add(g);
      slab(0.07, 1, 0.05, wx, 2.9, -D + 0.09, stone);
    }
    // ---------- lamps ----------
    const round = drawn(64, 64, (c) => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(0.4, '#777'); g.addColorStop(1, '#000'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); });
    this.lamps.map = round;
    const iron = plain(0x22262c, 0.5), bulb = new THREE.MeshBasicMaterial({ color: 0xffe2a0 });
    for (const [lx, lz, side] of [[-3.4, -D, 0], [4.9, -D, 0], [-11, -D, 0], [11, -D, 0], [-W, -2.4, 1], [-W, 3.6, 1]] as const) {
      const at = side ? [lx + 0.28, 2.35, lz] as const : [lx, 2.75, lz + 0.28] as const;
      slab(0.2, 0.32, 0.2, at[0], at[1], at[2], bulb).castShadow = false;
      slab(0.28, 0.06, 0.28, at[0], at[1] + 0.2, at[2], iron);
      slab(0.28, 0.05, 0.28, at[0], at[1] - 0.18, at[2], iron);
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(6.5, 5).rotateX(-Math.PI / 2), this.lamps), halo = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4), this.lamps);
      pool.position.set(at[0] + (side ? 1.6 : 0), 0.03, at[2] + (side ? 0 : 1.6));
      halo.position.set(at[0], at[1], at[2] + 0.25);
      pool.renderOrder = halo.renderOrder = 3;
      scene.add(pool, halo);
    }
    // ---------- the bell ----------
    const brass = new THREE.MeshStandardMaterial({ color: 0xe0a030, roughness: 0.22, metalness: 0.6, envMapIntensity: 1.8 });
    slab(0.16, 2.5, 0.16, bell.x, 1.25, bell.z - 0.12, green);
    slab(0.12, 0.12, 0.75, bell.x, 2.45, bell.z + 0.16, green);
    const cup = new THREE.Mesh(new THREE.LatheGeometry([[0, 0.5], [0.1, 0.5], [0.17, 0.42], [0.2, 0.2], [0.27, 0.05], [0.33, 0], [0.29, 0]].map(([a, b]) => new THREE.Vector2(a, b)), 28), brass);
    cup.position.y = -0.55;
    cup.castShadow = true;
    const tongue = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), iron);
    tongue.position.y = -0.55;
    this.bell.add(cup, tongue);
    this.bell.position.set(bell.x, 2.42, bell.z + 0.36);
    scene.add(this.bell);
    // ---------- plates and balloons ----------
    const many = (g: THREE.BufferGeometry, m: THREE.Material, n: number) => { const i = new THREE.InstancedMesh(g, m, n); i.castShadow = true; i.frustumCulled = false; i.count = 0; i.setColorAt(0, BALLOONS[0]!); scene.add(i); return i; };
    this.plates = many(chinaShape('plate'), chinaLook(), 70);
    this.balloons = many(new THREE.SphereGeometry(0.42, 20, 16).scale(1, 1.18, 1), new THREE.MeshStandardMaterial({ roughness: 0.22, envMapIntensity: 0.9 }), 16);
    this.strings = many(new THREE.CylinderGeometry(0.012, 0.012, 0.6, 5).translate(0, 0.3, 0), plain(0xefe6d8), 16);
    // ---------- showpieces, still in simple shapes ----------
    this.shows = { piano: this.piano(slab, plain), chandelier: this.chandelier(slab, plain, brass), roller: this.roller(slab, plain, brass) };
    for (const g of Object.values(this.shows)) { g.visible = false; scene.add(g); }
  }

  private piano(slab: Slab, plain: Plain): THREE.Group {
    const g = new THREE.Group(), black = plain(0x1a1620, 0.12), s = new THREE.Shape();
    black.envMapIntensity = 1.3;
    s.moveTo(-0.95, 0.7); s.lineTo(0.95, 0.7); s.lineTo(0.95, 0.1); s.bezierCurveTo(0.95, -0.5, 0.35, -0.35, 0.25, -0.8); s.bezierCurveTo(0.1, -1.25, -0.95, -1.2, -0.95, -0.7); s.closePath();
    const body = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.36, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03 }).rotateX(Math.PI / 2), black);
    body.position.y = 1.05;
    const lid = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0.95, 0, 0), black);
    lid.position.set(-0.95, 1.12, 0);
    lid.rotation.z = 0.75;
    for (const m of [body, lid]) { m.castShadow = m.receiveShadow = true; g.add(m); }
    slab(1.8, 0.1, 0.34, 0, 0.9, 0.88, black, g);
    slab(1.66, 0.05, 0.26, 0, 0.97, 0.88, plain(0xfffaf0, 0.3), g);
    for (let k = 0; k < 16; k++) if (k % 7 !== 2 && k % 7 !== 6) slab(0.05, 0.05, 0.15, -0.76 + k * 0.1, 1, 0.82, black, g);
    for (const [x, z] of [[-0.8, 0.6], [0.8, 0.6], [-0.35, -0.8]] as const) slab(0.12, 0.7, 0.12, x, 0.35, z, black, g);
    // The cups on top of the strings.
    const cups = new THREE.InstancedMesh(chinaShape('teaset'), chinaLook(), 14), m = new THREE.Matrix4();
    for (let k = 0; k < 14; k++) { const a = k * 2.4, r = 0.14 * Math.sqrt(k); cups.setMatrixAt(k, m.makeTranslation(-0.2 + Math.cos(a) * r, 1.06, -0.1 + Math.sin(a) * r)); cups.setColorAt(k, BALLOONS[k % 5]!); }
    g.add(cups);
    return g;
  }
  private chandelier(slab: Slab, plain: Plain, brass: THREE.Material): THREE.Group {
    const g = new THREE.Group(), wood = plain(0x7a3f2a, 0.6), glass = new THREE.MeshStandardMaterial({ color: 0xeaf6ff, roughness: 0.05, envMapIntensity: 2 });
    slab(0.95, 0.12, 0.95, 0, 0.26, 0, wood, g);
    for (const x of [-0.38, 0.38]) for (const z of [-0.38, 0.38]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.07, 16).rotateX(Math.PI / 2), brass); w.position.set(x, 0.13, z); g.add(w); }
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 2.5, 12), brass);
    pole.position.y = 1.5;
    pole.castShadow = true;
    g.add(pole);
    slab(ARM, 0.09, 0.09, ARM / 2, 2.7, 0, brass, this.arm);
    const drop = new THREE.OctahedronGeometry(0.085).scale(0.7, 1.5, 0.7), lights = new THREE.MeshBasicMaterial({ color: 0xffe9b0 }), crystals = new THREE.InstancedMesh(drop, glass, 60), m = new THREE.Matrix4();
    let n = 0;
    for (const [r, y, k] of [[0.62, 1.95, 22], [0.42, 1.68, 16], [0.2, 1.42, 9]] as const) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.035, 8, 28).rotateX(Math.PI / 2), brass);
      ring.position.set(ARM, y, 0);
      ring.castShadow = true;
      this.arm.add(ring);
      for (let i = 0; i < k; i++) { const a = (i / k) * 6.283; crystals.setMatrixAt(n++, m.makeTranslation(ARM + Math.cos(a) * r, y - 0.13, Math.sin(a) * r)); }
      if (r > 0.3) for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283, c = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.17, 8), lights); c.position.set(ARM + Math.cos(a) * r, y + 0.14, Math.sin(a) * r); this.arm.add(c); }
    }
    crystals.count = n;
    crystals.castShadow = true;
    crystals.frustumCulled = false;
    slab(0.05, 1.2, 0.05, ARM, 2.1, 0, brass, this.arm);
    this.arm.add(crystals);
    g.add(this.arm);
    return g;
  }
  private roller(slab: Slab, plain: Plain, brass: THREE.Material): THREE.Group {
    const g = new THREE.Group(), red = plain(0xb8323a, 0.45), body = new THREE.InstancedMesh(chinaShape('elephant'), chinaLook(), 1);
    slab(1.7, 0.14, 0.95, 0, 0.36, 0, red, g);
    for (const x of [-0.6, 0.6]) for (const z of [-0.52, 0.52]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.1, 20).rotateX(Math.PI / 2), brass); w.position.set(x, 0.22, z); w.castShadow = true; g.add(w); }
    // It looks towards the camera on its plinth, and ahead when it rolls.
    body.setMatrixAt(0, new THREE.Matrix4().compose(new THREE.Vector3(0, 0.43, 0), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2), new THREE.Vector3(1.15, 1.15, 1.15)));
    body.setColorAt(0, new THREE.Color(0x2f6fd6));
    body.castShadow = true;
    body.frustumCulled = false;
    g.add(body);
    return g;
  }

  draw(sim: Yard, calm: boolean): void {
    // ---------- the hour ----------
    const day = Math.min(1, sim.time / DAY) * 2, i = Math.min(1, Math.floor(day)), k = day - i, [p, n] = [HOURS[i]!, HOURS[i + 1]!];
    const mix = (to: THREE.Color, j: 0 | 1 | 3 | 4) => to.copy(this.a.setHex(p[j])).lerp(this.b.setHex(n[j]), k);
    mix(this.scene.background as THREE.Color, 0); mix(this.sun.color, 1); mix(this.sky.color, 3); mix(this.sky.groundColor, 4);
    this.sun.intensity = p[2] + (n[2] - p[2]) * k;
    this.sky.intensity = p[5] + (n[5] - p[5]) * k;
    // Low in the evening, so that the shadows grow long.
    this.sun.position.set(-6 - day * 2.5, 13 - day * 2.6, 8 - day);
    const dark = Math.max(0, Math.min(1, day - 0.7));
    this.lamps.opacity = dark * 0.55;
    this.panes.color.setHex(0x6d5a48).lerp(this.b.setHex(0xffcf7a), dark);
    // ---------- gate and bell ----------
    const open = sim.gate * sim.gate * (3 - 2 * sim.gate);
    this.doors[0]!.rotation.y = open * 1.75;
    this.doors[1]!.rotation.y = -open * 1.75;
    this.bell.rotation.z = Math.sin(sim.time * 13) * sim.bell.swing * (calm ? 0.2 : 0.65);
    // ---------- plates ----------
    let c = 0;
    const tall = this.one.clone(), s = PLATE_H / 0.3;
    for (const o of sim.plates) {
      if (o.state === 'gone' || c >= 70) continue;
      this.q.setFromAxisAngle(this.v.set(0, 1, 0), Math.PI / 2 - o.a);
      if (o.lean) { const ux = Math.cos(o.a) * o.way, uz = Math.sin(o.a) * o.way; this.q.premultiply(this.q2.setFromAxisAngle(this.v.set(uz, 0, -ux), o.lean)); }
      this.plates.setMatrixAt(c, this.m.compose(this.v.set(o.x, o.state === 'roll' ? 0.02 : 0, o.z), this.q, tall.setScalar(s)));
      this.plates.setColorAt(c++, BALLOONS[o.tint % 5]!);
    }
    this.plates.count = c;
    this.plates.instanceMatrix.needsUpdate = this.plates.instanceColor!.needsUpdate = true;
    // ---------- balloons ----------
    let b = 0;
    for (const o of sim.pieces) {
      if (o.state !== 'still' || o.y < 2 || o.on !== null || o.kind !== 'crate' || b >= 16) continue;
      this.m.makeTranslation(o.x, o.y + 0.66, o.z);
      this.strings.setMatrixAt(b, this.m);
      this.m.makeTranslation(o.x + (calm ? 0 : Math.sin(sim.time * 1.3 + o.slip * 50) * 0.06), o.y + 1.62, o.z);
      this.balloons.setMatrixAt(b, this.m);
      this.balloons.setColorAt(b++, BALLOONS[o.tint % 5]!);
    }
    this.balloons.count = this.strings.count = b;
    this.balloons.instanceMatrix.needsUpdate = this.strings.instanceMatrix.needsUpdate = this.balloons.instanceColor!.needsUpdate = true;
    // ---------- showpieces ----------
    for (const [type, g] of Object.entries(this.shows)) {
      const o = sim.shows.find((q) => q.type === type);
      g.visible = !!o;
      if (!o) continue;
      const rock = calm ? 0 : Math.sin(sim.time * 34) * o.jolt * 0.07;
      g.position.set(o.x, 0, o.z);
      g.rotation.set(rock, -o.a, rock * 0.6);
      if (type === 'chandelier') { g.rotation.y = 0; this.arm.rotation.y = -o.arm; }
      // The more it has been through, the more it leans.
      if (type === 'roller') g.rotation.z += (ROLLER_HITS - o.hits) * 0.025;
    }
  }
}
type Slab = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, to?: THREE.Object3D) => THREE.Mesh;
type Plain = (color: number, roughness?: number) => THREE.MeshStandardMaterial;

/** Racks on wheels, and tables like the ones indoors. */
export function yardFurniture(): { shelf: () => THREE.Group; table: (r: number) => THREE.Group } {
  const shapes = new Map<string, THREE.Group>(), copy = (name: string) => { if (!shapes.has(name)) shapes.set(name, model(name)); return shapes.get(name)!.clone(); };
  return { shelf: () => copy('rack'), table: (r) => { const g = copy(r > 0.5 ? 'table' : 'stand'); if (r > 0.5) g.scale.set(r / 0.95, 1, r / 0.95); return g; } };
}
