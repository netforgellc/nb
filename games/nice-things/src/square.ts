// Draws the street: fronts, signs, damage, passersby and the time of day. The rules are in street.ts.
import * as THREE from 'three';
import { HOURS } from './court';
import { Corner } from './bandstand';
import { board } from './board';
import { chinaLook, chinaShape, LOOKS, model } from './models';
import type { Kind } from './room';
import { drawn } from './shop';
import { cobbles } from './court';
import { HEAD } from './doll';
import { Figure } from './figure';
import { Bandstand, poster } from './plaza';
import { before, FOUNTAIN, RING, type Door, type Street } from './street';
import { TINTS } from './tints';

/** What is known about each door: its stars, or null where there are none to earn, and whether it is open. */
export interface Town { doors: Record<Door, { stars: number | null; shut: boolean }>; evening: boolean }
/** Text, how high, how far out, how wide, its color, and for some how far along the front and how tall. */
const SIGNS: Record<Door, [text: string, up: number, out: number, wide: number, color: string, along?: number, tall?: number]> = {
  tailor: ['Tailor', 2.95, 0.25, 4.4, '#ffe6a8'], front: ['Nice Things', 3.05, 0.25, 6, '#ffe6a8'], tea: ['Tea Room', 2.95, 0.25, 5, '#ffe6a8'],
  store: ['Warehouse', 3.55, 0.24, 4.6, '#ffe6a8'], hall: ['Auction Hall', 5.25, 1.1, 5.6, '#8a5a1c'], yard: ['Deliveries', 3.4, 0.28, 3.6, '#8f2640'],
  square: ['To the Square', 4.42, 0.2, 4, '#ffe6a8'], crescent: ['To the Crescent', 4.42, 0.2, 4, '#ffe6a8'],
  grocery: ['Fine Foods', 3.72, 0.53, 5.4, '#ffe6a8', 0, 0.95], museum: ['Museum', 5.2, 0.23, 5.6, '#7a5230'], garden: ['Botanical Garden', 4.15, 0.44, 4.5, '#ffe6a8'], lab: ['Science Lab', 3.42, 0.2, 3.6, '#eaf6ff', -1.5, 0.6],
};
/** China in the windows: front, along, up, back from the glass, and what. */
const SHOWN: [Door, number, number, number, Kind[]][] = [
  ['front', -2.3, 0.8, 0.36, ['teapot', 'swan', 'urn', 'bigpot']], ['front', -2.3, 1.6, 0.2, ['cup', 'vase', 'teapot', 'jug', 'cup']], ['front', 2.3, 0.8, 0.36, ['bust', 'vase', 'tureen', 'piggy']], ['front', 2.3, 1.6, 0.2, ['jug', 'cup', 'swan', 'cup', 'vase']],
  ['tea', -1.35, 0.8, 0.36, ['cakestand', 'teapot', 'cake', 'teapot']], ['tea', -1.35, 1.6, 0.2, ['cup', 'cup', 'teapot', 'cup', 'cup']],
];
const DROPS = 60;

export class Square {
  private people: Figure[] = [];
  /** Stars round dizzy heads, signs in the doors, and splashes from the fountain. */
  private dizzy: THREE.Group[] = [];
  private signs = new Map<Door, THREE.Group>();
  /** What turns when a door opens: how it stands closed, and how far it goes. */
  private wings: { id: Door; g: THREE.Group; shut: number; by: number }[] = [];
  private drops = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.07, 0), new THREE.MeshStandardMaterial({ color: 0xbfe6f2, roughness: 0.1, envMapIntensity: 1.2 }), DROPS);
  private band: Bandstand | null = null;
  private wet: { p: THREE.Vector3; v: THREE.Vector3 }[] = [];
  private m = new THREE.Matrix4();
  private lamps = new THREE.MeshBasicMaterial({ color: 0xffca78, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });

  constructor(scene: THREE.Scene, sim: Street, town: Town, sun: THREE.DirectionalLight, sky: THREE.HemisphereLight) {
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(110, 100).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: cobbles(), roughness: 0.85, envMapIntensity: 0.35, color: 0xd8c8d0 }));
    const { map } = ground.material as THREE.MeshStandardMaterial;
    map!.wrapS = map!.wrapT = THREE.RepeatWrapping;
    map!.repeat.set(110 / 5, 100 / 5);
    ground.position.set(0, -0.02, 0);
    ground.receiveShadow = true;
    scene.add(ground);

    // ---------- the fronts ----------
    const put = (name: string, h: { a: number }, to: THREE.Object3D = scene) => { const g = model(name, to), { x, z } = before(h.a, 0, 0); g.position.set(x, 0, z); g.rotation.y = -h.a; return g; };
    const on = (o: THREE.Object3D, a: number, along: number, up: number, out: number) => { const { x, z } = before(a, along, out); o.position.set(x, up, z); o.rotation.y = -a; scene.add(o); };
    const { houses, fixed } = sim.town;
    for (const h of houses) {
      put(`house_${h.model}`, h);
      put(`pave_${h.arch ? 'arch' : h.model}`, h);
      const [text, up, out, wide, color, along = 0, tall = 0.72] = SIGNS[h.id];
      on(board(wide, tall, 128, (c, w, hi) => { c.font = `${hi * 0.8}px Playball, Georgia, serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#0005'; c.fillText(text, w / 2 + 2, hi * 0.54 + 3, w); c.fillStyle = color; c.fillText(text, w / 2, hi * 0.54, w); }), h.a, along, up, out);
      const { stars, shut } = town.doors[h.id];
      if (h.boards) { put(`hoard_${h.model}`, h); const o = poster(); on(o, h.a, h.boards.x - 0.5, 1.62, h.boards.out - 0.01); o.rotateZ(h.id === 'garden' ? -0.05 : 0.04); continue; }
      for (let k = 1; k <= Math.min(2, stars ?? 0); k++) put(`harm${k}_${h.model}`, h);
      const wing = (name: string, x: number, out: number, up: number, shut: number, by: number) => { const g = model(name, scene), p = before(h.a, h.door + x, out); g.position.set(p.x, up, p.z); this.wings.push({ id: h.id, g, shut: shut - h.a, by }); };
      // Two leaves, hinged at the frame, that open into the house. With three stars there is a hole in his shape through them.
      if (h.arch) { if (shut) for (const q of [-1, 1]) { wing('gate_door', q * 1.53, -0.3, 0, q < 0 ? 0.02 : Math.PI - 0.02, 0); this.wings.at(-1)!.g.scale.setScalar(0.9); } }
      else if (h.id !== 'yard') for (const q of [-1, 1]) wing(stars === 3 ? `leaf3_${h.model}_${q < 0 ? 'l' : 'r'}` : `leaf_${h.model}`, (q * h.way) / 2, h.id === 'store' ? 0.12 : 0.1, h.id === 'hall' ? 0.48 : 0, q < 0 ? 0 : Math.PI, -q * 1.62);
      // A little slate beside the door: its stars, or that it is closed.
      const at = h.id === 'hall' ? 1.75 : h.id === 'store' ? 2.2 : h.id === 'tea' ? 2.75 : h.id === 'grocery' ? 1.42 : h.id === 'front' ? 0.98 : h.id === 'yard' ? 2.55 : 2.46;
      if (shut) on(board(1.25, 0.5, 160, (c, w, hi) => { c.fillStyle = '#8f2640'; c.beginPath(); c.roundRect(4, 4, w - 8, hi - 8, 10); c.fill(); c.strokeStyle = '#e3b64f'; c.lineWidth = 5; c.stroke(); c.fillStyle = '#fff3dc'; c.font = `${hi * 0.62}px Playball, Georgia, serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('Closed', w / 2, hi * 0.54); }), h.a, h.id === 'tea' ? 1.7 : h.id === 'tailor' ? 1.65 : 0, 1.55, h.arch ? 0.05 : 0.5);
      else if (stars !== null) on(board(0.78, 0.36, 160, (c, w, hi) => { c.fillStyle = '#2f3b45'; c.beginPath(); c.roundRect(2, 2, w - 4, hi - 4, 8); c.fill(); c.strokeStyle = '#a8703f'; c.lineWidth = 6; c.stroke(); c.font = `${hi * 0.62}px system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; for (let k = 0; k < 3; k++) { c.fillStyle = k < stars ? '#ffcf4a' : '#5d6c78'; c.fillText('★', w * (0.22 + k * 0.28), hi * 0.54); } }), h.a, at, 1.75, h.id === 'front' ? 0.75 : h.id === 'grocery' ? 0.56 : 0.3);
    }
    for (const f of fixed) if (f.model) { const g = model(f.model, scene, f.x, 0, f.z); g.rotation.y = -f.a; g.scale.setScalar(f.size ?? 1); }
    if (sim instanceof Corner) this.band = new Bandstand(scene, sim);
    else {
      // The yard behind its gate.
      const gate = houses.find((h) => h.id === 'yard')!, inner = new THREE.Group(), g0 = before(gate.a, 0, 0);
      inner.position.set(g0.x, 0, g0.z);
      inner.rotation.y = -gate.a;
      scene.add(inner);
      model('gate_frame', inner);
      model('ivy', inner, 2.6, 0, 0.2);
      model('van', inner, 0, 0, -3.2);
      for (const q of [-1, 1]) { const d = model('gate_door', inner, q * 1.69); this.wings.push({ id: 'yard', g: d, shut: q < 0 ? 0.12 : Math.PI - 0.12, by: -q * 1.3 }); model('lantern', inner, q * 2.55, 2.5, 0.2); }

      model('fountain', scene, FOUNTAIN.x, 0, FOUNTAIN.z);
      const pot = model('fountain_pot', scene, FOUNTAIN.x, 1.5, FOUNTAIN.z);
      pot.scale.setScalar(1.5);
      pot.rotation.y = -0.7;

      // ---------- china in the windows ----------
      const all = new Map<Kind, { x: number; y: number; z: number; a: number; tint: number }[]>();
      SHOWN.forEach(([id, along, up, back, kinds], row) => kinds.forEach((kind, k) => {
        const h = houses.find((q) => q.id === id)!, wide = id === 'tea' ? 2.7 : 2.2, p = before(h.a, along - wide / 2 + ((k + 0.5) * wide) / kinds.length, back);
        all.set(kind, [...(all.get(kind) ?? []), { ...p, y: up, a: Math.PI / 2 - h.a - Math.PI + Math.sin(k * 7) * 0.5, tint: (k * 2 + row * 3) % TINTS.length }]);
      }));
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), size = new THREE.Vector3(1.3, 1.3, 1.3);
      for (const [kind, list] of all) {
        const mesh = new THREE.InstancedMesh(chinaShape(kind), chinaLook(), list.length);
        list.forEach((o, i) => { mesh.setMatrixAt(i, m.compose(new THREE.Vector3(o.x, o.y, o.z), q.setFromAxisAngle(UP, o.a), size)); mesh.setColorAt(i, TINTS[o.tint]!); });
        scene.add(mesh);
      }
    }

    const { x: mx, z: mz } = before(0, 0, 0), town_ = model(this.band ? 'town2' : 'town', scene, mx, 0, mz + RING);
    town_.traverse((o) => { o.castShadow = o.receiveShadow = false; });
    for (const p of sim.people) {
      this.people.push(new Figure(p.look, scene));
      const ring = new THREE.Group();
      for (let k = 0; k < 3; k++) { const s = model('star', ring), t = (k / 3) * Math.PI * 2; s.position.set(Math.cos(t) * 0.36, 0, Math.sin(t) * 0.36); s.rotation.y = -t; }
      ring.visible = false;
      scene.add(ring);
      this.dizzy.push(ring);
      if (!p.keeper?.id || p.keeper.id === 'tailor') continue;
      // Open on one side, closed on the other.
      const { id } = p.keeper, h = houses.find((o) => o.id === id)!, sign = new THREE.Group();
      for (const [text, turn] of [['Open', 0], ['Closed', Math.PI]] as const) {
        const f = board(0.78, 0.36, 160, (c, w, hi) => { c.fillStyle = turn ? '#8f2640' : '#fdf5e6'; c.beginPath(); c.roundRect(3, 3, w - 6, hi - 6, 8); c.fill(); c.strokeStyle = '#e3b64f'; c.lineWidth = 5; c.stroke(); c.fillStyle = turn ? '#fff3dc' : '#2f6b60'; c.font = `${hi * 0.62}px Playball, Georgia, serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, w / 2, hi * 0.54); });
        f.rotation.y = turn;
        f.position.z = turn ? -0.01 : 0.01;
        sign.add(f);
      }
      on(sign, h.a, ({ front: -0.98, tea: 0.55, store: -2.2, hall: -1.75, grocery: -1.42 } as Partial<Record<Door, number>>)[id] ?? 0, 1.75, id === 'front' ? 0.75 : id === 'grocery' ? 0.57 : 0.34);
      this.signs.set(id, sign);
    }
    this.drops.count = 0;
    this.drops.frustumCulled = false;
    scene.add(this.drops);

    // ---------- the time of day ----------
    const [back, sunny, strong, over, under, soft] = HOURS[town.evening ? 2 : 0];
    scene.background = new THREE.Color(back);
    sun.color.setHex(sunny); sun.intensity = strong;
    sky.color.setHex(over); sky.groundColor.setHex(under); sky.intensity = soft;
    if (town.evening) sun.position.set(-9, 11, 7);
    const panes = LOOKS.pane as THREE.MeshStandardMaterial;
    panes.emissive.setHex(town.evening ? 0xffa21a : 0);
    panes.color.setHex(town.evening ? 0x6a5a40 : 0xffffff);
    panes.emissiveIntensity = town.evening ? 0.85 : 0;
    this.lamps.opacity = town.evening ? 0.34 : 0;
    if (!town.evening) return;
    // Pools of light under the lamps, and in front of the lit windows.
    const pool = drawn(128, 128, (c) => { const f = c.createRadialGradient(64, 64, 2, 64, 64, 64); f.addColorStop(0, '#ffffff'); f.addColorStop(0.4, '#ffffff80'); f.addColorStop(1, '#ffffff00'); c.fillStyle = f; c.fillRect(0, 0, 128, 128); });
    this.lamps.map = pool;
    const lay = (x: number, z: number, r: number) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2).rotateX(-Math.PI / 2), this.lamps); o.position.set(x, 0.05, z); o.renderOrder = 1; scene.add(o); };
    for (const f of fixed) if (f.model === 'lamp') { lay(f.x, f.z, 3); const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: pool, color: 0xffca78, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending })); halo.position.set(f.x, 3.3, f.z); halo.scale.setScalar(1.7); scene.add(halo); }
    if (this.band) lay(0, 0, 4.6);
    for (const [id, along] of [['front', -2.3], ['front', 2.3], ['tea', -1.35], ['tailor', -0.85], ['grocery', -2.6], ['grocery', 2.6]] as const) { const h = houses.find((q) => q.id === id); if (h) { const p = before(h.a, along, 2); lay(p.x, p.z, 2.4); } }
  }

  splash(x: number, z: number): void {
    for (let k = 0; k < 28; k++) {
      const a = Math.random() * 6.3, v = 0.6 + Math.random() * 2.2;
      this.wet.push({ p: new THREE.Vector3(x, 0.5, z), v: new THREE.Vector3(Math.cos(a) * v, 3 + Math.random() * 3.5, Math.sin(a) * v) });
    }
    this.wet.splice(0, this.wet.length - DROPS);
  }

  draw(sim: Street, dt: number, calm: boolean): void {
    for (const d of this.wings) { const k = sim.ajar[d.id] ?? 0; d.g.rotation.y = d.shut + d.by * k * k * (3 - 2 * k); }
    sim.people.forEach((p, i) => {
      const f = this.people[i]!, k = p.keeper, on = p.doll && p.sat > 0.2;
      f.mesh.visible = !k || k.inside < 0.95;
      if (f.mesh.visible) f.draw(p.points, p.doll?.hatSpin ?? 0);
      const s = this.dizzy[i]!;
      s.visible = !!on && p.sat < 1.8;
      if (s.visible) { s.position.set(p.points[HEAD * 3]!, p.points[HEAD * 3 + 1]! + 0.42, p.points[HEAD * 3 + 2]!); s.rotation.y = calm ? 0 : sim.time * 4; }
      const sign = k && this.signs.get(k.id);
      if (sign) { const h = sim.town.houses.find((o) => o.id === k.id)!, to = k.inside > 0.3 ? Math.PI : 0, now = sign.rotation.y + h.a; sign.rotation.y = -h.a + now + (to - now) * (1 - Math.exp(-14 * dt)); }
    });
    if (sim instanceof Corner) this.band!.draw(sim, dt);
    this.wet = this.wet.filter((d) => { d.v.y -= 11 * dt; d.p.addScaledVector(d.v, dt); return d.p.y > 0.02; });
    this.wet.forEach((d, i) => this.drops.setMatrixAt(i, this.m.makeTranslation(d.p)));
    this.drops.count = this.wet.length;
    this.drops.instanceMatrix.needsUpdate = true;
  }
}
