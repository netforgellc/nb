// The yard behind the building, and what only it has: gate, bell, balloons, giant plates, showpieces and the evening.
import * as THREE from 'three';
import { DEEP, type Heaps } from './heaps';
import { chinaLook, chinaShape, model } from './models';
import type { Room } from './room';
import { brick, dice, drawn } from './shop';
import { TINTS } from './tints';
import { ARM, PIANO_HITS, PLATE_H, ROLLER_HITS, type Yard } from './yard';

const HIGH = 4.1;
/** Afternoon turns to dusk in this many seconds. */
const DAY = 420;
/** Afternoon, sunset and dusk: sky, sun, how strong it is, light from above, from below, and how strong. */
export const HOURS = [
  [0x8fc4dd, 0xfff0d8, 2.5, 0xeaf4ff, 0x8a7a6a, 1.35],
  [0xe8a06c, 0xffb877, 2.3, 0xffd9c0, 0x7a5a5a, 1.2],
  [0x3a3560, 0xa9b4ff, 1.35, 0x9fa6e8, 0x4a3a55, 1.25],
] as const;
const BALLOONS = [0xe64a3e, 0xffc736, 0x58c9a2, 0x5b8fe0, 0xff86a4].map((c) => new THREE.Color(c));

export const cobbles = () => drawn(1024, 1024, (c) => {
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
  private heap: THREE.Mesh;
  private heaps: Heaps | null = null;
  private drawn = -1;
  private sweeper = new THREE.Group();
  private brush: THREE.Group;
  private balloons: THREE.InstancedMesh;
  private shows: Record<'piano' | 'chandelier' | 'roller', THREE.Group>;
  private arm = new THREE.Group();
  /** The chandelier itself, hanging from the end of the arm. */
  private lights = new THREE.Group();
  private lid = new THREE.Group();
  private prop!: THREE.Group;
  private wheels: THREE.Group[] = [];
  private was = { x: 0, z: 0 };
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
    const stone = plain(0xcdbfae, 0.85);
    slab(W * 2 + 0.5, 0.16, 0.5, 0, HIGH + 0.05, -D - 0.12, stone);
    slab(0.5, 0.16, D * 2 + 0.3, -W - 0.12, 2.95, 0, stone);
    for (const [x0, x1] of [[-W, L], [R, W]] as const) slab(x1 - x0, 0.3, 0.07, (x0 + x1) / 2, 0.15, -D + 0.03, stone);
    slab(0.07, 0.3, D * 2, -W + 0.03, 0.15, 0, stone);
    slab(0.3, 0.75, D * 2 + 0.2, W + 0.15, 0.37, 0, walls);
    slab(0.44, 0.12, D * 2 + 0.3, W + 0.15, 0.8, 0, stone);
    // ---------- the gate ----------
    model('gate_frame', scene, gate.x, 0, -D);
    for (const e of [-1, 1]) {
      const door = new THREE.Group();
      door.position.set(gate.x + e * gate.hw, 0, -D - 0.12);
      // The same on both sides, so the right one is the left one turned round.
      model('gate_door', door).rotation.y = e > 0 ? Math.PI : 0;
      this.doors.push(door);
      scene.add(door);
    }
    model('sign', scene, gate.x, arch + 0.72, -D + 0.12);
    const words = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.42), new THREE.MeshStandardMaterial({ transparent: true, roughness: 0.7, envMapIntensity: 0.3, map: drawn(768, 134, (c) => {
      c.fillStyle = '#ffe9b8';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.letterSpacing = '10px';
      c.font = 'bold 84px Georgia, "Times New Roman", serif';
      c.fillText('DELIVERIES', 389, 72, 720);
    }) }));
    words.position.set(gate.x, arch + 0.72, -D + 0.175);
    scene.add(words);
    model('van', scene, gate.x, 0, -D - 2.45);
    // The other side of the street.
    const street = new THREE.Mesh(new THREE.PlaneGeometry(12, 4), new THREE.MeshStandardMaterial({ color: 0x7d6a62, roughness: 1, envMapIntensity: 0.1 }));
    street.position.set(gate.x, 2, -D - 5.2);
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
      model('flowerbox', scene, wx, 2.2, -D);
    }
    // ---------- lamps ----------
    const round = drawn(64, 64, (c) => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(0.4, '#777'); g.addColorStop(1, '#000'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); });
    this.lamps.map = round;
    for (const [lx, lz, side] of [[-3.4, -D, 0], [4.9, -D, 0], [-11, -D, 0], [11, -D, 0], [-W, -2.4, 1], [-W, 3.6, 1]] as const) {
      const at = side ? [lx + 0.28, 2.35, lz] as const : [lx, 2.75, lz + 0.28] as const;
      const lamp = model('lantern', scene, side ? lx : at[0], at[1], side ? lz : -D);
      if (side) lamp.rotation.y = Math.PI / 2;
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(6.5, 5).rotateX(-Math.PI / 2), this.lamps), halo = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4), this.lamps);
      pool.position.set(at[0] + (side ? 1.6 : 0), 0.03, at[2] + (side ? 0 : 1.6));
      halo.position.set(at[0], at[1], at[2] + 0.25);
      pool.renderOrder = halo.renderOrder = 3;
      scene.add(pool, halo);
    }
    // ---------- the bell ----------
    model('bell_post', scene, bell.x, 0, bell.z - 0.12);
    model('yard_bell', this.bell);
    this.bell.position.set(bell.x, 2.42, bell.z + 0.36);
    scene.add(this.bell);
    // ---------- what grows here ----------
    for (const [x, z, side, big] of [[-11.3, -D, 0, 1.1], [6, -D, 0, 0.8], [-W, 6.2, 1, 0.8], [-W, -5.6, 1, 0.85]] as const) {
      const g = model('ivy', scene, x, 0, z);
      g.scale.set(1, big, 1);
      if (side) g.rotation.y = Math.PI / 2;
    }
    // ---------- the heaps and the sweeper ----------
    this.heap = this.mound(W, D);
    scene.add(this.heap);
    model('sweeper', this.sweeper);
    this.brush = model('sweeper_brush', this.sweeper, 0.85, 0.2, 0);
    this.sweeper.visible = false;
    scene.add(this.sweeper);
    // ---------- plates and balloons ----------
    const many = (g: THREE.BufferGeometry, m: THREE.Material, n: number) => { const i = new THREE.InstancedMesh(g, m, n); i.castShadow = true; i.frustumCulled = false; i.count = 0; i.setColorAt(0, BALLOONS[0]!); scene.add(i); return i; };
    this.plates = many(chinaShape('giantplate'), chinaLook(), 70);
    this.balloons = many(chinaShape('balloons'), chinaLook(), 16);
    // ---------- showpieces ----------
    this.shows = { piano: this.piano(), chandelier: this.chandelier(), roller: this.roller() };
    for (const g of Object.values(this.shows)) { g.visible = false; scene.add(g); }
  }

  /** A strip along each wall, flat until something lies there. What is under the top layer is only painted. */
  private mound(W: number, D: number): THREE.Mesh {
    const at: number[] = [], uv: number[] = [], index: number[] = [], across = 6;
    for (const [n, place] of [[W * 4, (a: number, o: number) => [a - W, o - D]], [D * 4, (a: number, o: number) => [o - W, D - a]], [D * 4, (a: number, o: number) => [W - o, a - D]], [W * 4, (a: number, o: number) => [W - a, D - o]]] as [number, (a: number, o: number) => [number, number]][]) {
      const first = at.length / 3;
      for (let i = 0; i <= n; i++) for (let k = 0; k <= across; k++) { const [x, z] = place(i / 2, (k / across) * DEEP); at.push(x, -0.05, z); uv.push(x / 1.6, z / 1.6); }
      for (let i = 0; i < n; i++) for (let k = 0; k < across; k++) { const a = first + i * (across + 1) + k, b = a + across + 1; index.push(a, a + 1, b, b, a + 1, b + 1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    g.computeVertexNormals();
    const bits = drawn(1024, 1024, (c) => {
      const r = dice(77), colors = ['#e9e2d6', '#d8d0c4', '#f2ece2', '#c9c2ba', '#2f6fd6', '#1f3f8f', '#e98aa2', '#58b99a', '#e2b448', '#cf5248', '#e6ded2', '#dcd4c8'];
      c.fillStyle = '#5d5560';
      c.fillRect(0, 0, 1024, 1024);
      for (let k = 0; k < 2600; k++) {
        const x = r() * 1024, y = r() * 1024, s = 13 + r() * 20, a = r() * 6.28, col = colors[Math.floor(r() * colors.length)]!, light = r(), pts = Array.from({ length: 5 }, (_, i) => [Math.cos(a + i * 1.256) * s * (0.55 + r() * 0.5), Math.sin(a + i * 1.256) * s * (0.4 + r() * 0.4)] as const);
        for (const dx of x < 40 ? [0, 1024] : x > 984 ? [0, -1024] : [0]) for (const dy of y < 40 ? [0, 1024] : y > 984 ? [0, -1024] : [0]) {
          const path = (o: number) => { c.beginPath(); pts.forEach(([px, py], i) => (i ? c.lineTo(x + dx + px + o, y + dy + py + o) : c.moveTo(x + dx + px + o, y + dy + py + o))); c.closePath(); c.fill(); };
          c.fillStyle = '#1d182470'; path(5);
          c.fillStyle = col; path(0);
          c.fillStyle = light > 0.5 ? '#ffffff2e' : '#2018302e'; path(0);
        }
      }
    });
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: bits, roughness: 0.5, envMapIntensity: 0.5 }));
    m.receiveShadow = true;
    m.frustumCulled = false;
    return m;
  }
  /** A new visit: the walls are bare again. */
  fresh(heaps: Heaps): void { this.heaps = heaps; this.drawn = -1; }
  private pile(): void {
    const { heaps } = this;
    if (!heaps || this.drawn === heaps.version) return;
    const p = this.heap.geometry.getAttribute('position') as THREE.BufferAttribute, all = this.drawn < 0;
    // It swells gently. In steps it would twitch.
    let off = 0;
    for (let i = 0; i < p.count; i++) { const to = heaps.height(p.getX(i), p.getZ(i)) - 0.03, d = to - p.getY(i); off = Math.max(off, Math.abs(d)); p.setY(i, all || Math.abs(d) < 0.003 ? to : p.getY(i) + d * 0.12); }
    if (off < 0.003 || all) this.drawn = heaps.version;
    p.needsUpdate = true;
    this.heap.geometry.computeVertexNormals();
  }

  private piano(): THREE.Group {
    const g = model('piano');
    this.lid.position.set(-0.95, 1.115, 0);
    model('piano_lid', this.lid);
    this.prop = model('piano_prop', g, 0.3, 1.08, -0.05);
    // The cups on top of the strings, dearest in the middle.
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), big = new THREE.Vector3(1.05, 1.05, 1.05);
    const cups = new THREE.InstancedMesh(chinaShape('teaset'), chinaLook(), 20), at: [number, number, number][] = [];
    for (let k = 0; k < 15; k++) { const a = k * 2.4, r = 0.155 * Math.sqrt(k); at.push([-0.36 + Math.cos(a) * r, 1, -0.34 + Math.sin(a) * r * 1.05]); }
    // A second layer on top of them.
    for (let k = 0; k < 5; k++) at.push([-0.36 + Math.cos(k * 1.257) * 0.16, 1.2, -0.34 + Math.sin(k * 1.257) * 0.16]);
    at.forEach((p, k) => { cups.setMatrixAt(k, m.compose(this.v.set(...p), q.setFromAxisAngle(up, k * 1.7), big)); cups.setColorAt(k, BALLOONS[k % 5]!); });
    cups.castShadow = true;
    g.add(this.lid, cups);
    return g;
  }
  private chandelier(): THREE.Group {
    const g = model('chandelier_cart');
    this.arm.position.y = 2.7;
    model('chandelier_arm', this.arm);
    this.lights.position.set(ARM, -0.06, 0);
    model('chandelier', this.lights);
    this.arm.add(this.lights);
    g.add(this.arm);
    return g;
  }
  private roller(): THREE.Group {
    const g = model('elephant_cart'), body = new THREE.InstancedMesh(chinaShape('elephant'), chinaLook(), 1);
    for (const x of [-0.6, 0.6]) for (const z of [-0.5, 0.5]) this.wheels.push(model('cart_wheel', g, x, 0.22, z));
    body.setMatrixAt(0, new THREE.Matrix4().compose(new THREE.Vector3(0, 0.43, 0), new THREE.Quaternion(), new THREE.Vector3(1.15, 1.15, 1.15)));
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
    // ---------- the heaps and the sweeper ----------
    this.pile();
    const w = sim.sweeper;
    this.sweeper.visible = !!w;
    if (w) {
      this.sweeper.position.set(w.x, calm ? 0 : Math.abs(Math.sin(w.run * 5)) * 0.03, w.z);
      this.sweeper.rotation.y = -w.a;
      this.brush.rotation.z = -w.run * 3;
    }
    // ---------- plates ----------
    let c = 0;
    const tall = this.one.clone(), s = PLATE_H / 1.25;
    for (const o of sim.plates) {
      if (o.state === 'gone' || c >= 70) continue;
      this.q.setFromAxisAngle(this.v.set(0, 1, 0), Math.PI / 2 - o.a);
      if (o.lean) { const ux = Math.cos(o.a) * o.way, uz = Math.sin(o.a) * o.way; this.q.premultiply(this.q2.setFromAxisAngle(this.v.set(uz, 0, -ux), o.lean)); }
      this.plates.setMatrixAt(c, this.m.compose(this.v.set(o.x, o.state === 'roll' ? 0.02 : 0, o.z), this.q, tall.setScalar(s)));
      this.plates.setColorAt(c++, TINTS[o.tint]!);
    }
    this.plates.count = c;
    this.plates.instanceMatrix.needsUpdate = this.plates.instanceColor!.needsUpdate = true;
    // ---------- balloons ----------
    let b = 0;
    for (const o of sim.pieces) {
      if (o.state !== 'still' || o.y < 2 || o.on !== null || o.kind !== 'crate' || b >= 16) continue;
      // They nod a little on their strings.
      const t = calm ? 0 : sim.time * 1.3 + o.slip * 50;
      this.q.setFromAxisAngle(this.v.set(Math.cos(t * 0.6), 0, Math.sin(t * 0.6)), Math.sin(t) * 0.06).multiply(this.q2.setFromAxisAngle(this.v.set(0, 1, 0), o.slip * 9));
      this.balloons.setMatrixAt(b, this.m.compose(this.v.set(o.x, o.y + 0.68, o.z), this.q, this.one));
      this.balloons.setColorAt(b++, TINTS[o.tint]!);
    }
    this.balloons.count = b;
    this.balloons.instanceMatrix.needsUpdate = this.balloons.instanceColor!.needsUpdate = true;
    // ---------- showpieces ----------
    for (const [type, g] of Object.entries(this.shows)) {
      const o = sim.shows.find((q) => q.type === type);
      g.visible = !!o;
      if (!o) continue;
      const rock = calm ? 0 : Math.sin(sim.time * 34) * o.jolt * 0.07;
      g.position.set(o.x, 0, o.z);
      g.rotation.set(rock, -o.a, rock * 0.6);
      if (type === 'piano') {
        // The lid flaps at every hit, and the legs give way one after the other.
        const up = 0.72 + (calm ? 0 : Math.abs(Math.sin(sim.time * 11)) * o.jolt * 0.75);
        this.lid.rotation.z = up;
        // The prop reaches from its foot to the lid.
        this.prop.scale.y = Math.max(0.05, 1.25 * Math.tan(Math.min(1.2, up)));
        g.rotation.z += (PIANO_HITS - o.hits) * 0.022;
        g.rotation.x += (PIANO_HITS - o.hits) * 0.012;
      } else if (type === 'chandelier') {
        g.rotation.y = 0;
        this.arm.rotation.y = -o.arm;
        // It hangs outwards while it is flung round.
        const out = o.swing > 0 ? Math.min(1, o.swing) : 0;
        this.lights.rotation.set(calm ? 0 : Math.sin(sim.time * 9) * out * 0.12, 0, out * 0.42);
      } else {
        // The more it has been through, the more it leans.
        g.rotation.z += (ROLLER_HITS - o.hits) * 0.025;
        const gone = Math.hypot(o.x - this.was.x, o.z - this.was.z);
        if (gone < 1) for (const w of this.wheels) w.rotation.z -= gone / 0.22;
        this.was = { x: o.x, z: o.z };
      }
    }
  }
}
/** Racks on wheels, and tables like the ones indoors. */
export function yardFurniture(): { shelf: () => THREE.Group; table: (r: number) => THREE.Group } {
  const shapes = new Map<string, THREE.Group>(), copy = (name: string) => { if (!shapes.has(name)) shapes.set(name, model(name)); return shapes.get(name)!.clone(); };
  return { shelf: () => copy('trolley'), table: (r) => { const g = copy(r > 0.5 ? 'table' : 'stand'); if (r > 0.5) g.scale.set(r / 0.95, 1, r / 0.95); return g; } };
}
