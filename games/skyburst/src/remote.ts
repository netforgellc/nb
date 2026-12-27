// The remote control: a chunky box you hold up in one gloved hand, with buttons you can really press.
import * as THREE from 'three';

export interface RemoteKey {
  text: string;
  /** It does nothing right now. */
  off: boolean;
  /** Color of the stripe on a numbered button. */
  color?: string;
  /** Its fuse is burning. */
  hot?: boolean;
  /** The set showing: lit up in this color. */
  lit?: string;
}
/** Button places on a face 1.1 wide and 1 tall, measured from its middle: x, y, width, height. */
const PLACES: [number, number, number, number][] = [
  ...Array.from({ length: 10 }, (_, i) => [(i % 5) * 0.2 - 0.4, i < 5 ? 0.115 : -0.06, 0.18, 0.163] as [number, number, number, number]),
  [-0.25, -0.232, 0.48, 0.155],
  [0.25, -0.232, 0.48, 0.155],
  [0, -0.4, 0.98, 0.155],
  // A, B and C, like tabs above the numbers they change
  [-0.33, 0.272, 0.32, 0.128],
  [0, 0.272, 0.32, 0.128],
  [0.33, 0.272, 0.32, 0.128],
  // The drone, then the button that puts the remote away
  [0.205, 0.415, 0.22, 0.13],
  [0.41, 0.415, 0.16, 0.13],
];
const SCREEN: [number, number, number, number] = [-0.205, 0.415, 0.57, 0.13];
/** The button that starts and lands the drone. */
export const DRONE = PLACES.length - 2;
/** The button that puts the remote away. */
export const OFF = PLACES.length - 1;
const PX = 900;
const AWAY = 0.42;

export class RemoteView {
  readonly group = new THREE.Group();
  /** 0 = in your pocket, 1 = held up. */
  up = 0;
  private canvas = document.createElement('canvas');
  private map: THREE.CanvasTexture;
  private keys: THREE.Group[] = [];
  private body: THREE.Mesh;
  private sunk: number[] = PLACES.map(() => 0);
  private drawn = '';

  constructor() {
    this.canvas.width = PX * 1.1;
    this.canvas.height = PX;
    this.map = new THREE.CanvasTexture(this.canvas);
    this.map.colorSpace = THREE.SRGBColorSpace;
    this.map.anisotropy = 4;
    const lit = (color: number, glow = 0.35) => new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: glow });
    const box = (w: number, h: number, r: number, d: number) => {
      const s = new THREE.Shape();
      const [x, y] = [w / 2, h / 2];
      s.moveTo(-x + r, -y).lineTo(x - r, -y).quadraticCurveTo(x, -y, x, -y + r).lineTo(x, y - r).quadraticCurveTo(x, y, x - r, y);
      s.lineTo(-x + r, y).quadraticCurveTo(-x, y, -x, y - r).lineTo(-x, -y + r).quadraticCurveTo(-x, -y, -x + r, -y);
      return new THREE.ExtrudeGeometry(s, { depth: d, bevelSize: 0.018, bevelThickness: 0.018, bevelSegments: 3 });
    };
    this.body = new THREE.Mesh(box(1.1, 1.02, 0.09, 0.14), lit(0xa3231b, 0.22));
    this.body.position.z = -0.19;
    const plate = new THREE.Mesh(box(1.04, 0.96, 0.06, 0.01), lit(0x17171c, 0.3));
    plate.position.z = -0.025;
    const face = new THREE.MeshBasicMaterial({ map: this.map, color: 0x8c8c8c, toneMapped: false });
    /** A flat piece showing its own part of the drawing. */
    const panel = ([x, y, w, h]: [number, number, number, number]) => {
      const g = new THREE.PlaneGeometry(w, h);
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (x - w / 2 + uv.getX(i) * w) / 1.1 + 0.5, y - h / 2 + uv.getY(i) * h + 0.5);
      return new THREE.Mesh(g, face);
    };
    const screen = panel(SCREEN);
    screen.position.set(SCREEN[0], SCREEN[1], 0.01);
    this.group.add(this.body, plate, screen);
    PLACES.forEach((at, i) => {
      const k = new THREE.Group();
      const cap = panel(at);
      cap.position.z = 0.036;
      const side = new THREE.Mesh(new THREE.BoxGeometry(at[2], at[3], 0.035), lit(i === OFF ? 0x7a1a14 : 0x3c3c44, 0.3));
      side.position.z = 0.017;
      k.add(cap, side);
      k.position.set(at[0], at[1], 0);
      k.userData.key = i;
      this.group.add(k);
      this.keys.push(k);
    });
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.02, 0.5, 8), lit(0x8a8a92, 0.2));
    mast.position.set(-0.42, 0.76, -0.12);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 8), lit(0xc0241b, 0.4));
    knob.position.set(-0.42, 1.02, -0.12);
    this.group.add(mast, knob);

    // A work glove: fingers come round from behind on the left, the thumb rests along the right edge
    const glove = lit(0xa9783f, 0.16);
    const cuff = lit(0x5a3c22, 0.16);
    const limb = (r: number, long: number, x: number, y: number, z: number, rx: number, rz: number, m = glove) => {
      const o = new THREE.Mesh(new THREE.CapsuleGeometry(r, long, 6, 14), m);
      o.position.set(x, y, z);
      o.rotation.set(rx, 0, rz);
      this.group.add(o);
    };
    for (let i = 0; i < 4; i++) limb(0.062, 0.12, -0.575, -0.02 - i * 0.128, -0.07, 0, Math.PI / 2 - 0.12);
    limb(0.075, 0.26, 0.605, -0.2, -0.03, 0.1, 0.1);
    limb(0.2, 0.55, 0.08, -0.34, -0.36, 0, Math.PI / 2);
    limb(0.2, 0.3, 0.3, -0.66, -0.36, 0.1, 0.35);
    limb(0.23, 0.9, 0.62, -1.3, -0.42, 0.1, 0.42, cuff);
    this.group.traverse((o) => o.layers.set(1)); // not reflected in the lake
    this.group.visible = false;
  }

  /** Draw the buttons. `line` is the text on the little screen, `chosen` the button picked with keys or the mouse. */
  draw(keys: RemoteKey[], line: string, chosen: number): void {
    const look = JSON.stringify([keys, line, chosen]);
    if (look === this.drawn) return;
    this.drawn = look;
    const g = this.canvas.getContext('2d')!;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const area = ([x, y, w, h]: [number, number, number, number]) => [(x - w / 2 + 0.55) * PX, (0.5 - y - h / 2) * PX, w * PX, h * PX] as const;
    const fit = (text: string, size: number, x: number, y: number, room: number, font: string) => {
      g.font = `700 ${size}px ${font}`;
      const wide = g.measureText(text).width;
      if (wide > room) g.font = `700 ${(size * room) / wide}px ${font}`;
      g.fillText(text, x, y);
    };
    const [sx, sy, sw, sh] = area(SCREEN);
    g.fillStyle = '#26361f';
    g.fillRect(sx, sy, sw, sh);
    g.fillStyle = '#b9e38a';
    fit(line, 52, sx + sw / 2, sy + sh / 2 + 3, sw - 36, 'ui-monospace, monospace');
    PLACES.forEach((at, i) => {
      const [x, y, w, h] = area(at);
      const k = i === OFF ? { text: '✕', off: false } : keys[i];
      const big = i >= 10;
      g.fillStyle = i === OFF ? '#8c2119' : k.lit ?? (k.off ? '#26262b' : i === DRONE ? '#2d5c70' : i > 12 ? '#3a3a44' : k.hot ? '#c9651a' : i === 12 ? '#28507a' : big ? '#8c2119' : '#d8c49a');
      g.fillRect(x, y, w, h);
      if (k.color) {
        g.globalAlpha = k.off ? 0.35 : 1;
        g.fillStyle = k.color;
        g.fillRect(x, y + h - 30, w, 30);
        g.globalAlpha = 1;
      }
      g.fillStyle = k.off ? '#8c8c96' : big && !k.lit ? '#fff0cf' : '#2a1a10';
      fit(k.text, big ? 66 : 92, x + w / 2, y + h / 2 + (k.color ? -10 : 4), w - 24, big ? 'system-ui, sans-serif' : 'Georgia, serif');
      if (i === chosen) {
        g.strokeStyle = '#ffc64a';
        g.lineWidth = 14;
        g.strokeRect(x + 7, y + 7, w - 14, h - 14);
      }
    });
    this.map.needsUpdate = true;
  }

  /** Push a button in for a moment. */
  push(i: number): void {
    this.sunk[i] = 1;
  }

  /** Which button is under this point of the window? -1 is the case itself, null is nothing. */
  hit(x: number, y: number, cam: THREE.Camera): number | null {
    if (this.up < 0.6) return null;
    const ray = new THREE.Raycaster();
    ray.layers.set(1);
    ray.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), cam);
    const got = ray.intersectObject(this.group, true)[0];
    if (!got) return null;
    return (got.object.parent?.userData.key as number | undefined) ?? -1;
  }

  /** Keep it the same size on screen, whatever the window is. The group belongs to the camera. */
  update(dt: number, open: boolean, fov: number, calm: boolean): void {
    this.up = calm ? (open ? 1 : 0) : THREE.MathUtils.clamp(this.up + (open ? dt : -dt) * 4.5, 0, 1);
    this.group.visible = this.up > 0;
    if (!this.up) return;
    const w = innerWidth;
    const h = innerHeight;
    const upright = w < h;
    const tall = Math.min(upright ? 310 : THREE.MathUtils.clamp(h * 0.52, Math.min(300, h - 84), 430), (w - 44) / 1.24);
    const unit = (2 * AWAY * Math.tan((fov * Math.PI) / 360)) / h;
    const k = 1 - (1 - this.up) ** 3;
    const x = upright ? w / 2 : Math.max(w * 0.64, Math.min(w * 0.76, w - tall * 0.7));
    const y = h - tall * 0.55 - (upright ? 34 : 16) + (1 - k) * (tall + 80);
    this.group.scale.setScalar(tall * unit);
    this.group.position.set((x - w / 2) * unit, (h / 2 - y) * unit, -AWAY);
    this.group.rotation.set(-0.16, upright ? 0 : -0.1, (1 - k) * -0.4);
    this.sunk.forEach((s, i) => {
      this.sunk[i] = Math.max(0, s - dt * 5);
      this.keys[i].position.z = -0.024 * Math.min(1, s * 1.6);
    });
  }
}
