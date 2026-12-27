// What the drone looks like, its landing pad, and the small figure of you that is left standing on the shore.
import * as THREE from 'three';
import { PAD } from './flyer';
import { floorAt } from './land';

const lambert = (color: number, glow = 0) => new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: glow });
const HOME = 2.2;

export class DroneView {
  /** The drone and its pad, for finding out what was tapped. */
  readonly group = new THREE.Group();
  readonly you = new THREE.Group();
  /** Out flying, so there is nothing on the pad. */
  out = false;
  private craft = new THREE.Group();
  private blades: THREE.Mesh[] = [];
  private blurs: THREE.Mesh[] = [];
  private lamps: THREE.MeshBasicMaterial[] = [];
  private ring = new THREE.MeshBasicMaterial({ color: 0x9a4a10 });
  private rest: THREE.Vector3;
  private from = new THREE.Vector3();
  /** Seconds into flying itself home. -1 when it is not. */
  private back = -1;

  constructor() {
    const y = floorAt(PAD.x, PAD.z) ?? 0;
    this.rest = new THREE.Vector3(PAD.x, y + 0.27, PAD.z);
    const put = (into: THREE.Group, g: THREE.BufferGeometry, m: THREE.Material, x = 0, y0 = 0, z = 0) => {
      const o = new THREE.Mesh(g, m);
      o.position.set(x, y0, z);
      into.add(o);
      return o;
    };
    // The pad: a board with a ring and an H on it
    const pad = new THREE.Group();
    pad.position.set(PAD.x, y, PAD.z);
    put(pad, new THREE.CylinderGeometry(0.66, 0.7, 0.12, 36), lambert(0x33353c, 0.12), 0, 0.03, 0);
    put(pad, new THREE.TorusGeometry(0.56, 0.022, 6, 48).rotateX(Math.PI / 2), this.ring, 0, 0.09, 0);
    const paint = new THREE.MeshBasicMaterial({ color: 0x5a3a1c });
    for (const s of [-1, 1]) put(pad, new THREE.BoxGeometry(0.06, 0.01, 0.42), paint, s * 0.15, 0.092, 0);
    put(pad, new THREE.BoxGeometry(0.26, 0.01, 0.06), paint, 0, 0.092, 0);

    // The drone faces the lake, -z
    const shell = lambert(0xe9ecf2, 0.28);
    const dark = lambert(0x2b2d34, 0.15);
    const body = put(this.craft, new THREE.SphereGeometry(0.17, 20, 12), shell);
    body.scale.set(0.85, 0.42, 1.25);
    put(this.craft, new THREE.BoxGeometry(0.17, 0.05, 0.24), lambert(0xd8481c, 0.3), 0, 0.055, 0.01);
    put(this.craft, new THREE.SphereGeometry(0.048, 14, 10), dark, 0, -0.055, -0.17);
    put(this.craft, new THREE.CircleGeometry(0.024, 14).rotateY(Math.PI), new THREE.MeshBasicMaterial({ color: 0x4a86c0 }), 0, -0.055, -0.219);
    const blur = new THREE.MeshBasicMaterial({ color: 0xaab4c8, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide });
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const arm = put(this.craft, new THREE.BoxGeometry(0.29, 0.024, 0.034), shell, x * 0.19, 0.015, z * 0.17);
      arm.rotation.y = -Math.atan2(z * 0.17, x * 0.19);
      const [ax, az] = [x * 0.3, z * 0.265];
      put(this.craft, new THREE.CylinderGeometry(0.03, 0.034, 0.07, 14), dark, ax, 0.035, az);
      put(this.craft, new THREE.CylinderGeometry(0.009, 0.014, 0.12, 8), dark, ax, -0.065, az);
      this.blades.push(put(this.craft, new THREE.BoxGeometry(0.34, 0.006, 0.026), dark, ax, 0.078, az));
      this.blurs.push(put(this.craft, new THREE.CircleGeometry(0.17, 26).rotateX(-Math.PI / 2), blur, ax, 0.08, az));
      const lamp = new THREE.MeshBasicMaterial({ color: z < 0 ? 0xff3020 : 0x30ff60 });
      this.lamps.push(lamp);
      put(this.craft, new THREE.SphereGeometry(0.014, 8, 6), lamp, ax, -0.005, az);
    }
    this.craft.position.copy(this.rest);
    this.craft.scale.setScalar(1.25);
    this.group.add(pad, this.craft);

    // You: a coat, a cap, and both hands on the controls
    const coat = lambert(0x9a3324, 0.1);
    const skin = lambert(0xc98f68, 0.08);
    const jeans = lambert(0x2c3a58, 0.1);
    const glove = lambert(0xa9783f, 0.1);
    for (const s of [-1, 1]) {
      put(this.you, new THREE.CapsuleGeometry(0.085, 0.62, 4, 10), jeans, s * 0.1, 0.42, 0);
      put(this.you, new THREE.BoxGeometry(0.13, 0.09, 0.27), dark, s * 0.1, 0.045, -0.04);
      const upper = put(this.you, new THREE.CapsuleGeometry(0.06, 0.24, 4, 8), coat, s * 0.25, 1.2, -0.04);
      upper.rotation.set(0.35, 0, s * 0.2);
      const lower = put(this.you, new THREE.CapsuleGeometry(0.052, 0.24, 4, 8), coat, s * 0.2, 1.06, -0.2);
      lower.rotation.set(-1.25, 0, s * 0.35);
      put(this.you, new THREE.SphereGeometry(0.058, 10, 8), glove, s * 0.12, 1.1, -0.35);
    }
    put(this.you, new THREE.CapsuleGeometry(0.19, 0.42, 6, 14), coat, 0, 1.1, 0).scale.z = 0.78;
    put(this.you, new THREE.SphereGeometry(0.125, 16, 12), skin, 0, 1.6, 0);
    put(this.you, new THREE.SphereGeometry(0.135, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), jeans, 0, 1.62, 0);
    put(this.you, new THREE.CylinderGeometry(0.1, 0.1, 0.015, 14), jeans, 0, 1.63, -0.12);
    put(this.you, new THREE.BoxGeometry(0.2, 0.05, 0.13), lambert(0x3a3a44, 0.2), 0, 1.13, -0.38);
    this.you.visible = false;
  }
  /** Light up the ring when you look at it. */
  glow(on: boolean): void {
    this.ring.color.set(on ? 0xffc64a : 0x9a4a10);
  }
  /** Let it find its own way back to the pad. */
  home(from: readonly number[], calm: boolean): void {
    this.out = false;
    this.from.set(from[0], from[1], from[2]);
    this.back = calm ? -1 : 0;
  }
  leave(): void {
    this.out = true;
    this.back = -1;
  }
  update(dt: number, t: number, turning: boolean): void {
    const { craft } = this;
    if (this.back >= 0) {
      this.back += dt;
      const k = Math.min(1, this.back / HOME);
      const e = k * k * (3 - 2 * k);
      craft.position.lerpVectors(this.from, this.rest, e);
      // Over the top of things, not through them
      craft.position.y += Math.sin(e * Math.PI) * 5;
      craft.rotation.x = Math.sin(k * Math.PI) * 0.25;
      if (k === 1) this.back = -1;
    } else {
      craft.position.copy(this.rest);
      craft.rotation.x = 0;
    }
    craft.visible = !this.out;
    const spin = turning || this.back >= 0;
    for (const b of this.blades) b.visible = !spin;
    for (const b of this.blurs) b.visible = spin;
    const lit = Math.sin(t * 3) > -0.4 ? 1 : 0.25;
    this.lamps.forEach((m, i) => m.color.set(i < 2 ? 0xff3020 : 0x30ff60).multiplyScalar(lit));
  }
}

/** Interference on the drone's picture after a knock. `k` is 0 to 1. `soft` leaves out the flicker. */
export function interference(c: HTMLCanvasElement, k: number, soft: boolean): void {
  c.style.opacity = String(Math.min(0.75, k * (soft ? 0.35 : 0.85)));
  if (!k) return;
  const [w, h] = [160, 90];
  if (c.width !== w) [c.width, c.height] = [w, h];
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, w, h);
  if (soft) {
    g.fillStyle = '#9aa6b8';
    g.fillRect(0, 0, w, h);
    return;
  }
  // Torn lines and specks, with a few hot sparks flying past the lens
  for (let i = 0; i < 34 * k; i++) {
    g.fillStyle = `rgba(190,205,225,${0.15 + Math.random() * 0.5})`;
    g.fillRect(0, Math.random() * h, w, Math.random() * 2.2);
  }
  for (let i = 0; i < 420 * k; i++) {
    g.fillStyle = Math.random() < 0.5 ? '#dfe8f6' : '#10131c';
    g.fillRect(Math.random() * w, Math.random() * h, 1.5, 1);
  }
  g.strokeStyle = '#ffb030';
  for (let i = 0; i < 12 * k; i++) {
    const a = Math.random() * 7;
    const r = 20 + Math.random() * 60;
    g.beginPath();
    g.moveTo(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r);
    g.lineTo(w / 2 + Math.cos(a) * (r + 9), h / 2 + Math.sin(a) * (r + 9));
    g.stroke();
  }
}
