// The shop around the action: floor, walls, window and furniture.
import * as THREE from 'three';
import { model } from './models';
import { COUNTERS, HALF_D, HALF_W, HIGHS, WINDOW } from './room';

const HIGH = 4.1;
function drawn(w: number, h: number, paint: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const el = document.createElement('canvas');
  [el.width, el.height] = [w, h];
  paint(el.getContext('2d')!);
  const t = new THREE.CanvasTexture(el);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
/** The same numbers every time, so the floor doesn't change between visits. */
function dice(seed: number): () => number { return () => ((seed = (seed * 16807) % 2147483647) / 2147483647); }

/** Dark boards, 4 metres by 4. */
const boards = () => drawn(1024, 1024, (c) => {
  const r = dice(11), rows = 11, h = 1024 / rows;
  for (let k = 0; k < rows; k++) {
    let x = -r() * 400;
    while (x < 1024) {
      const w = 330 + r() * 330, l = 21 + r() * 7;
      // A board that runs over the edge goes on at the other side.
      for (const off of [0, -1024]) {
        c.fillStyle = `hsl(${17 + r() * 5} 42% ${l}%)`;
        c.fillRect(x + off, k * h, w, h);
        for (let g = 0; g < 9; g++) { c.strokeStyle = `hsl(16 45% ${l - 4 + r() * 6}% / .55)`; c.lineWidth = 1 + r() * 2; const y = k * h + r() * h; c.beginPath(); c.moveTo(x + off, y); c.bezierCurveTo(x + off + w / 3, y + r() * 9 - 4, x + off + w / 1.5, y + r() * 9 - 4, x + off + w, y); c.stroke(); }
        c.fillStyle = '#1d0f09';
        c.fillRect(x + off, k * h, 3, h);
      }
      x += w;
    }
    c.fillStyle = '#1d0f09';
    c.fillRect(0, k * h, 1024, 3);
  }
});
/** Soft damask on warm cream, 1 metre by 1. Quieter than the china in front of it. */
const paper = () => drawn(256, 256, (c) => {
  c.fillStyle = '#ecd6b2';
  c.fillRect(0, 0, 256, 256);
  c.fillStyle = '#e3c89d';
  c.fillRect(0, 0, 128, 256);
  const sprig = (x: number, y: number, s: number) => {
    c.save(); c.translate(x, y); c.scale(s, s); c.fillStyle = '#d8b585';
    for (const m of [-1, 1]) for (const [px, py, a, l] of [[7, 8, 0.6, 20], [9, -12, 0.95, 17], [5, -30, 0.5, 14]] as const) { c.beginPath(); c.ellipse(m * px * 1.5, py, 6, l, m * a, 0, 6.3); c.fill(); }
    c.beginPath(); c.ellipse(0, -38, 7, 14, 0, 0, 6.3); c.fill();
    c.fillRect(-1.5, -30, 3, 62);
    c.restore();
  };
  sprig(64, 70, 1); sprig(192, 198, 1);
});

export function buildShop(scene: THREE.Scene): { shelf: (long: number, free: boolean) => THREE.Group; table: (r: number) => THREE.Group; ladder: () => THREE.Group } {
  const slab = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    b.position.set(x, y, z);
    b.castShadow = b.receiveShadow = true;
    scene.add(b);
    return b;
  };
  const plain = (color: number, roughness = 0.8) => new THREE.MeshStandardMaterial({ color, roughness, envMapIntensity: 0.4 });
  // ---------- floor and rug ----------
  const wood = boards();
  wood.repeat.set((HALF_W * 2) / 4, (HALF_D * 2) / 4);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, HALF_D * 2).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: wood, roughness: 0.55, envMapIntensity: 0.35 }));
  floor.receiveShadow = true;
  scene.add(floor);
  slab(HALF_W * 2 + 0.4, 0.3, HALF_D * 2 + 0.2, 0, -0.16, 0, plain(0x3a2014));
  const rug = new THREE.Mesh(new THREE.CircleGeometry(2.1, 56).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ roughness: 0.95, envMapIntensity: 0.2, map: drawn(512, 512, (c) => {
    const ring = (r: number, color: string) => { c.fillStyle = color; c.beginPath(); c.arc(256, 256, r, 0, 6.3); c.fill(); };
    ring(256, '#c99a55'); ring(244, '#6e2433'); ring(200, '#c99a55'); ring(193, '#7d2b3a');
    c.fillStyle = '#c99a55';
    for (let k = 0; k < 28; k++) { const a = (k / 28) * 6.2832; c.beginPath(); c.arc(256 + Math.cos(a) * 222, 256 + Math.sin(a) * 222, k % 2 ? 6 : 11, 0, 6.3); c.fill(); }
  }) }));
  rug.position.set(0.4, 0.012, -1.2);
  rug.receiveShadow = true;
  scene.add(rug);

  // ---------- walls ----------
  const wall = (w: number, h: number, x: number, y: number, z: number, turn = 0) => {
    const g = new THREE.PlaneGeometry(w, h), uv = g.getAttribute('uv'), p = g.getAttribute('position');
    // One metre of paper is one metre of wall, and it goes on round the window.
    for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) + (turn ? -z : x), p.getY(i) + y);
    const m = new THREE.Mesh(g, covering);
    m.position.set(x, y, z);
    m.rotation.y = turn;
    m.receiveShadow = true;
    scene.add(m);
  };
  const covering = new THREE.MeshStandardMaterial({ map: paper(), roughness: 0.9, envMapIntensity: 0.3 });
  const { x, y, w, h } = WINDOW, back = -HALF_D, left = x - w / 2, right = x + w / 2, low = y - h / 2, top = y + h / 2;
  const part = (x0: number, x1: number, y0: number, y1: number) => wall(x1 - x0, y1 - y0, (x0 + x1) / 2, (y0 + y1) / 2, back);
  part(-HALF_W, left, 0, HIGH); part(right, HALF_W, 0, HIGH); part(left, right, 0, low); part(left, right, top, HIGH);
  wall(HALF_D * 2, 3.7, -HALF_W, 1.85, 0, Math.PI / 2);
  const cream = plain(0xf7ead2, 0.6), green = plain(0x4f8f86, 0.7), pale = plain(0x67a89d, 0.7);
  slab(HALF_W * 2 + 0.4, 0.14, 0.34, 0, HIGH + 0.04, back - 0.1, cream);
  slab(0.34, 0.14, HALF_D * 2 + 0.2, -HALF_W - 0.1, 3.74, 0, cream);
  // panelling, a rail on top and a skirting board below
  slab(HALF_W * 2, 0.95, 0.04, 0, 0.475, back + 0.02, green);
  slab(0.04, 0.95, HALF_D * 2, -HALF_W + 0.02, 0.475, 0, green);
  for (let k = 0; k < 16; k++) slab(0.78, 0.6, 0.03, k + 0.5 - HALF_W, 0.52, back + 0.045, pale);
  for (let k = 0; k < 11; k++) slab(0.03, 0.6, 0.78, -HALF_W + 0.045, 0.52, k + 0.5 - HALF_D, pale);
  for (const [yy, t] of [[0.98, 0.08], [0.07, 0.14]] as const) { slab(HALF_W * 2, t, 0.09, 0, yy, back + 0.045, cream); slab(0.09, t, HALF_D * 2, -HALF_W + 0.045, yy, 0, cream); }
  // the side nobody looks through stays low
  slab(0.2, 0.9, HALF_D * 2 + 0.2, HALF_W + 0.1, 0.45, 0, green);
  slab(0.32, 0.09, HALF_D * 2 + 0.2, HALF_W + 0.1, 0.94, 0, cream);

  // ---------- the window ----------
  for (const yy of [low, top]) slab(w + 0.34, 0.13, yy === low ? 0.36 : 0.24, x, yy, back + 0.02, cream);
  for (const xx of [left, right]) slab(0.15, h, 0.22, xx, y, back, cream);
  for (const e of [-1, 1]) {
    const c = model('curtain', scene, x + e * (w / 2 + 0.28), top + 0.24, back + 0.16);
    c.rotation.y = e > 0 ? Math.PI : 0;
    // Turned round, the folds would face the wall.
    if (e > 0) c.position.z += -0.06;
  }
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, w + 0.95, 10).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xe0a030, roughness: 0.25, metalness: 0.55, envMapIntensity: 1.6 }));
  rod.position.set(x, top + 0.27, back + 0.16);
  scene.add(rod);

  // ---------- high shelves, counter ----------
  const board = plain(0x9a6238, 0.7);
  for (const s of HIGHS) {
    slab(s.alongX ? s.len : 0.44, 0.06, s.alongX ? 0.44 : s.len, s.x, s.y - 0.035, s.z, board);
    for (let u = 0.5; u < s.len; u += 1.55) {
      const b = model('bracket', scene, s.alongX ? s.x - s.len / 2 + u : -HALF_W + 0.03, s.y - 0.06, s.alongX ? back + 0.03 : s.z - s.len / 2 + u);
      if (!s.alongX) b.rotation.y = Math.PI / 2;
    }
  }
  for (const c of COUNTERS) {
    const long = c.hw > c.hd, m = model('counter', scene, c.x, 0, c.z), n = Math.max(c.hw, c.hd) * 2;
    m.scale.set(n, 1, (Math.min(c.hw, c.hd) * 2) / 0.6);
    if (!long) m.rotation.y = -Math.PI / 2;
    slab(c.hw * 2 + 0.12, 0.1, c.hd * 2 + 0.12, c.x, c.h - 0.05, c.z, new THREE.MeshStandardMaterial({ color: 0xf3e6d6, roughness: 0.18, envMapIntensity: 0.9 }));
  }
  model('till', scene, 7.1, 1, -2.72);

  const shapes = new Map<string, THREE.Group>();
  /** Several of the same share their shapes. */
  const copy = (name: string) => { if (!shapes.has(name)) shapes.set(name, model(name)); return shapes.get(name)!.clone(); };
  return {
    shelf: (long, free) => {
      const g = copy(free ? 'shelf' : long < 2 ? 'shelf_short' : 'shelf_wall');
      // Wall shelves face the room.
      if (!free) g.rotation.y = -Math.PI / 2;
      return g;
    },
    table: (r) => { const g = copy(r > 0.5 ? 'table' : 'stand'); if (r > 0.5) g.scale.set(r / 0.95, 1, r / 0.95); return g; },
    ladder: () => copy('ladder'),
  };
}
