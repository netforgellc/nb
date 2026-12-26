// Paper things you can pick up: the notes on the corkboard and the discovery book on the crates.
import * as THREE from 'three';
import { flow, inWords, page, pagesFor } from './book';
import { SHED } from './land';
import type { Note, Orders } from './orders';
import type { Shelf } from './shelf';
import { tile, wrapName } from './wraps';

const HAND = '"Segoe Print", "Bradley Hand", Noteworthy, "Comic Sans MS", cursive';
const picture = (c: HTMLCanvasElement) => {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
};

/** Write a note. When it is done, it is stamped, with the reply and your new wrapper underneath. */
function write(c: HTMLCanvasElement, n: Note, done: boolean): void {
  const g = c.getContext('2d')!;
  const [w, h] = [c.width, c.height];
  g.fillStyle = n.paper;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#3a508022';
  g.lineWidth = w * 0.004;
  for (let y = h * 0.16; y < h; y += h * 0.075) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(w, y);
    g.stroke();
  }
  g.fillStyle = '#2a2a3a';
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  const size = Math.min(w * 0.082, (w * 0.75) / Math.sqrt(n.text.length)) * (done ? 0.82 : 1.15);
  g.font = `700 ${size}px ${HAND}`;
  let y = flow(g, n.text, w * 0.07, h * 0.16, w * 0.86, size * 1.35);
  // Once it is done, the signature moves over to make room for the stamp
  g.textAlign = done ? 'left' : 'right';
  g.font = `700 ${size * 0.88}px ${HAND}`;
  g.fillText(`- ${n.from}`, w * (done ? 0.07 : 0.93), y + size * 0.15, w * (done ? 0.56 : 0.86));
  const sign = y;
  if (!done) return;
  g.textAlign = 'left';
  g.fillStyle = '#a3211b';
  y = Math.max(sign + w * 0.175, h * 0.5);
  g.font = `700 ${w * 0.066}px ${HAND}`;
  flow(g, n.thanks, w * 0.07, y, w * 0.86, w * 0.088);
  // The wrapper, taped to the bottom
  const s = w * 0.2;
  g.save();
  g.translate(w * 0.2, h * 0.88);
  g.rotate(-0.06);
  g.fillStyle = g.createPattern(tile(n.wrap)!, 'repeat')!;
  g.beginPath();
  g.rect(-s / 2, -s / 2, s, s);
  g.scale(w / 700, w / 700);
  g.fill();
  g.restore();
  g.fillStyle = '#fff9';
  g.fillRect(w * 0.15, h * 0.88 - s * 0.6, w * 0.1, s * 0.2);
  g.fillStyle = '#2a2a3a';
  g.font = `700 ${w * 0.05}px Georgia, serif`;
  g.fillText('New wrapper', w * 0.34, h * 0.87);
  g.fillText(wrapName(n.wrap), w * 0.34, h * 0.93, w * 0.6);
  g.save();
  g.translate(w * 0.81, sign);
  g.rotate(-0.22);
  g.strokeStyle = g.fillStyle = '#b3261ecc';
  g.lineWidth = w * 0.011;
  g.strokeRect(-w * 0.15, -w * 0.06, w * 0.3, w * 0.12);
  g.textAlign = 'center';
  g.font = `900 ${w * 0.085}px Georgia, serif`;
  g.fillText('DONE', 0, w * 0.03);
  g.restore();
}

const PLACES = [-0.61, -0.2, 0.21, 0.61];
const W = 0.36;
const H = 0.46;
/** The corkboard on the left wall of the shed. */
export class BoardView {
  readonly group = new THREE.Group();
  private sheets: THREE.Group[] = [];
  private drawn: string[] = [];
  private rim: THREE.Mesh;
  constructor(private orders: Orders) {
    this.group.position.set(SHED.x - 2.885, SHED.floor + 1.65, SHED.z + 0.3);
    this.group.rotation.y = Math.PI / 2;
    this.rim = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.03, H + 0.03), new THREE.MeshBasicMaterial({ color: 0xffc64a }));
    this.rim.visible = false;
    const pin = new THREE.SphereGeometry(0.013, 10, 8);
    PLACES.forEach((x, i) => {
      const c = document.createElement('canvas');
      c.width = 360;
      c.height = 460;
      const s = new THREE.Group();
      s.position.set(x, [0.03, -0.04, 0.02, -0.02][i], 0.004);
      s.rotation.z = [0.05, -0.04, 0.03, -0.06][i];
      const p = new THREE.Mesh(pin, new THREE.MeshLambertMaterial({ color: [0xd8443a, 0x3a78d0, 0xe0ad3c, 0x3a9a5a][i], emissive: 0x201008 }));
      p.position.set(0, H * 0.46, 0.012);
      s.add(new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshLambertMaterial({ map: picture(c) })), p);
      this.group.add(s);
      this.sheets.push(s);
    });
    this.group.add(this.rim);
    this.group.traverse((o) => o.layers.set(1));
    this.refresh();
  }
  /** Rewrite the notes that changed. `away` is the one in your hands. */
  refresh(away = -1): void {
    this.sheets.forEach((s, i) => {
      const n = this.orders.at(i);
      s.visible = !!n && i !== away;
      const look = n ? n.id + this.orders.done.has(n.id) : '';
      if (!n || this.drawn[i] === look) return;
      this.drawn[i] = look;
      const map = ((s.children[0] as THREE.Mesh).material as THREE.MeshLambertMaterial).map as THREE.CanvasTexture;
      write(map.image as HTMLCanvasElement, n, this.orders.done.has(n.id));
      map.needsUpdate = true;
    });
  }
  /** Which note you look at: -1 is the bare board, null is not the board at all. */
  aimedAt(cam: THREE.Camera): number | null {
    const eye = cam.getWorldPosition(new THREE.Vector3());
    const dir = cam.getWorldDirection(new THREE.Vector3());
    const far = (this.group.position.x - eye.x) / dir.x;
    if (!(far > 0 && far < 2.9)) return null;
    const at = this.group.worldToLocal(eye.addScaledVector(dir, far));
    if (Math.abs(at.x) > 0.95 || Math.abs(at.y) > 0.8) return null;
    let best = -1;
    PLACES.forEach((x, i) => {
      if (this.orders.at(i) && (best < 0 || Math.abs(x - at.x) < Math.abs(PLACES[best] - at.x))) best = i;
    });
    return best;
  }
  outline(i: number): void {
    const s = this.sheets[i];
    this.rim.visible = !!s?.visible;
    if (!s) return;
    this.rim.position.copy(s.position);
    this.rim.position.z -= 0.002;
    this.rim.rotation.copy(s.rotation);
  }
}

/** Where the discovery book lies: on top of the crates. */
export const BOOK = { x: SHED.x + 2.53, z: SHED.z - 1.58 };
export function bookMesh(): THREE.Group {
  const g = new THREE.Group();
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 340;
  const p = c.getContext('2d')!;
  p.fillStyle = '#7a1a16';
  p.fillRect(0, 0, 256, 340);
  p.strokeStyle = p.fillStyle = '#ffd25e';
  p.lineWidth = 6;
  p.strokeRect(16, 16, 224, 308);
  p.textAlign = 'center';
  p.font = '800 40px Georgia, serif';
  ['Things', 'That', 'Went Up'].forEach((t, i) => p.fillText(t, 128, 84 + i * 46));
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * 6.283;
    p.beginPath();
    p.moveTo(128 + Math.cos(a) * 14, 258 + Math.sin(a) * 14);
    p.lineTo(128 + Math.cos(a) * 42, 258 + Math.sin(a) * 42);
    p.stroke();
  }
  const red = new THREE.MeshLambertMaterial({ color: 0x7a1a16 });
  const pages = new THREE.Mesh(new THREE.BoxGeometry(0.235, 0.05, 0.325), new THREE.MeshLambertMaterial({ color: 0xe9dcb8 }));
  pages.position.y = 0.033;
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.008, 0.34), red);
  back.position.y = 0.004;
  const front = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.008, 0.34), [red, red, new THREE.MeshLambertMaterial({ map: picture(c) }), red, red, red]);
  front.position.y = 0.062;
  const spine = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.066, 0.34), red);
  spine.position.set(-0.125, 0.033, 0);
  g.add(pages, back, front, spine);
  g.position.set(BOOK.x, SHED.floor + 1.045, BOOK.z);
  g.rotation.y = -Math.PI / 2 - 0.15; // the title faces whoever stands in the shed
  g.traverse((o) => o.layers.set(1));
  return g;
}

export type Reading = { kind: 'note'; note: Note; done: boolean } | { kind: 'book'; page: number };
const AWAY = 0.2;
/** Whatever you are reading, held up in front of you. Its group belongs to the camera. */
export class Reader {
  readonly group = new THREE.Group();
  private canvas = document.createElement('canvas');
  private sheet: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private thumbs: THREE.Mesh[] = [];
  private up = 0;
  private drawn = '';
  private last: Reading | null = null;
  constructor(
    private shelf: Shelf,
    private touch: boolean,
  ) {
    this.sheet = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xc0c0c0, toneMapped: false }));
    this.group.add(this.sheet);
    const glove = new THREE.MeshLambertMaterial({ color: 0x7d5529, emissive: 0x7d5529, emissiveIntensity: 0.12 });
    for (const s of [-1, 1]) {
      const t = new THREE.Mesh(new THREE.CapsuleGeometry(1, 3, 6, 14), glove);
      t.userData.side = s;
      this.thumbs.push(t);
      this.group.add(t);
    }
    this.group.traverse((o) => o.layers.set(1));
    this.group.visible = false;
  }
  /** Two pages side by side, unless the window is too narrow. */
  get pagesShown(): number {
    return innerWidth > innerHeight ? 2 : 1;
  }
  /** Upright phones get fewer effects on a page, in bigger letters. */
  private get per(): number {
    return this.pagesShown === 2 ? 4 : 3;
  }
  /** The book opens at page 0. Two at a time, the last pair may have an empty right side. */
  after(p: number): number | null {
    const next = p + this.pagesShown;
    return next < pagesFor(this.per) ? next : null;
  }
  update(dt: number, now: Reading | null, fov: number, calm: boolean): void {
    if (now) this.last = now;
    this.up = calm ? (now ? 1 : 0) : THREE.MathUtils.clamp(this.up + (now ? dt : -dt) * 5, 0, 1);
    this.group.visible = this.up > 0;
    if (!this.up || !this.last) return;
    const r = this.last;
    const [W, H] = [innerWidth, innerHeight];
    const tall = H > W;
    // Keep clear of the action buttons: below on a computer or upright phone, to the right on a phone held sideways
    const box = this.touch ? (tall ? [10, 66, W - 20, H - 66 - 176] : [12, 10, W - 24 - 236, H - 20]) : [20, 14, W - 40, H - 14 - 78];
    const both = r.kind === 'book' && this.pagesShown === 2;
    const shape = r.kind === 'note' ? W_H : both ? 1.42 : Math.min(0.92, box[2] / box[3]);
    const h = Math.min(box[3], box[2] / shape, r.kind === 'note' ? 560 : 680);
    const w = h * shape;
    this.draw(r, w, h, both);
    const unit = (2 * AWAY * Math.tan((fov * Math.PI) / 360)) / H;
    const k = 1 - (1 - this.up) ** 3;
    const x = box[0] + box[2] / 2;
    const y = box[1] + box[3] / 2 + (1 - k) * H;
    this.group.position.set((x - W / 2) * unit, (H / 2 - y) * unit, -AWAY);
    this.group.rotation.set((1 - k) * -0.5, 0, r.kind === 'note' ? 0.015 : 0);
    this.sheet.scale.set(w * unit, h * unit, 1);
    for (const t of this.thumbs) {
      const s = t.userData.side as number;
      t.visible = r.kind === 'book' || s < 0;
      const size = Math.min(26, h * 0.055) * unit;
      t.scale.set(size, size, size * 0.5);
      // Only the tip lies on the paper, in the margin
      const out = Math.min(26, h * 0.055) * 1.75;
      t.position.set(s * (w / 2 + out) * unit, -h * 0.4 * unit, size * 0.3);
      t.rotation.z = s * 1.2;
    }
  }
  private draw(r: Reading, w: number, h: number, both: boolean): void {
    const px = Math.min(2, Math.max(1, devicePixelRatio));
    const look = [r.kind, r.kind === 'note' ? r.note.id + r.done : r.page, this.shelf.found.size, Math.round(w * px), both].join();
    if (look === this.drawn) return;
    this.drawn = look;
    const c = this.canvas;
    c.width = Math.round(w * px);
    c.height = Math.round(h * px);
    if (r.kind === 'note') write(c, r.note, r.done);
    else {
      const g = c.getContext('2d')!;
      g.fillStyle = '#f0dfba';
      g.fillRect(0, 0, c.width, c.height);
      const one = both ? c.width / 2 : c.width;
      for (let i = 0; i < (both ? 2 : 1); i++) {
        g.save();
        g.translate(i * one, 0);
        if (r.page + i < pagesFor(this.per)) page(g, r.page + i, one, c.height, this.shelf, this.per);
        g.restore();
      }
      // The fold
      const mid = both ? one : 0;
      const fold = g.createLinearGradient(mid - one * 0.09, 0, mid + one * 0.09, 0);
      fold.addColorStop(0, '#3a241300');
      fold.addColorStop(0.5, '#3a241366');
      fold.addColorStop(1, '#3a241300');
      g.fillStyle = fold;
      g.fillRect(mid - one * 0.09, 0, one * 0.18, c.height);
    }
    // A changed size needs a new texture, not an update
    this.sheet.material.map?.dispose();
    this.sheet.material.map = picture(c);
    this.sheet.material.needsUpdate = true;
  }
  words(r: Reading): string {
    if (r.kind === 'note') return `${r.note.text} From ${r.note.from}.${r.done ? ` Done! ${r.note.thanks} New wrapper: ${wrapName(r.note.wrap)}.` : ''}`;
    return Array.from({ length: this.pagesShown }, (_, i) => (r.page + i < pagesFor(this.per) ? inWords(r.page + i, this.shelf, this.per) : '')).join(' ');
  }
}
const W_H = W / H;
