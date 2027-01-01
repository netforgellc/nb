// The shop around the action: floor, walls, window and furniture.
import * as THREE from 'three';
import { model } from './models';
import type { Level, Room } from './room';

const HIGH = 4.1;
interface Theme { paper: [ground: string, stripe: string, sprig: string]; panel: number; pale: number; rug: [string, string, string]; floor: 'boards' | 'tiles' | 'concrete'; /** Names of the models. */ shelf: string; table: string; stand: string }
const THEMES: Record<Level, Theme> = {
  front: { paper: ['#ecd6b2', '#e3c89d', '#d8b585'], panel: 0x4f8f86, pale: 0x67a89d, rug: ['#c99a55', '#6e2433', '#7d2b3a'], floor: 'boards', shelf: 'shelf', table: 'table', stand: 'stand' },
  tea: { paper: ['#efcfc0', '#e6bcae', '#d79c90'], panel: 0x5f4670, pale: 0x7a5e8c, rug: ['#d8a95c', '#23504d', '#2d625d'], floor: 'tiles', shelf: 'shelf', table: 'teatable', stand: 'stand' },
  store: { paper: ['#9c6a52', '#8c5b46', '#a97a60'], panel: 0x3d5a63, pale: 0x4c6f79, rug: ['#e0a92e', '#2b2f36', '#3a4048'], floor: 'concrete', shelf: 'rack', table: 'drum', stand: 'post' },
  grocery: { paper: ['#cfe6dc', '#c2ddd1', '#b2d2c4'], panel: 0xd9776a, pale: 0xe89a8c, rug: ['#f3e2c0', '#a83c34', '#c9564b'], floor: 'tiles', shelf: 'shelf', table: 'table', stand: 'stand' },
  hall: { paper: ['#7d8f78', '#72856d', '#8c9d84'], panel: 0x5a2630, pale: 0x6d323c, rug: ['#d8a94a', '#27305a', '#333e70'], floor: 'boards', shelf: 'shelf', table: 'table', stand: 'plinth' },
};
export function drawn(w: number, h: number, paint: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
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
export function dice(seed: number): () => number { return () => ((seed = (seed * 16807) % 2147483647) / 2147483647); }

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
/** Dark tiles laid corner to corner, 2 metres by 2. */
const tiles = () => drawn(512, 512, (c) => {
  const r = dice(5);
  c.fillStyle = '#1b1019';
  c.fillRect(0, 0, 512, 512);
  c.translate(256, 256);
  c.rotate(Math.PI / 4);
  // Four across the diagonal of the picture, so that it goes on at its edges.
  const s = 512 / Math.SQRT2 / 2, tint = [0, 0].map(() => [r(), r()]);
  for (let i = -3; i < 3; i++) for (let j = -3; j < 3; j++) {
    const odd = (i + j) & 1, l = (odd ? 25 : 16) + tint[i & 1]![j & 1]! * 2.5;
    c.fillStyle = odd ? `hsl(338 24% ${l}%)` : `hsl(318 26% ${l}%)`;
    c.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
  }
});
/** Worn concrete in slabs, 4 metres by 4. */
const concrete = () => drawn(1024, 1024, (c) => {
  const r = dice(23);
  c.fillStyle = '#343a43';
  c.fillRect(0, 0, 1024, 1024);
  for (let k = 0; k < 90; k++) {
    const x = r() * 1024, y = r() * 1024, big = 50 + r() * 130, light = r() < 0.5;
    // Stains that run over the edge go on at the other side.
    for (const dx of [-1024, 0, 1024]) for (const dy of [-1024, 0, 1024]) {
      const g = c.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, big);
      g.addColorStop(0, light ? '#46505a30' : '#1f242b38');
      g.addColorStop(1, '#0000');
      c.fillStyle = g;
      c.fillRect(x + dx - big, y + dy - big, big * 2, big * 2);
    }
  }
  c.fillStyle = '#22262d';
  for (const at of [0, 512]) { c.fillRect(at, 0, 5, 1024); c.fillRect(0, at, 1024, 5); }
});
/** Brick, 1 metre by 1. */
export const brick = ([ground, dark, light]: Theme['paper']) => drawn(256, 256, (c) => {
  const r = dice(9);
  c.fillStyle = '#6d4a3c';
  c.fillRect(0, 0, 256, 256);
  for (let j = 0; j < 8; j++) for (let i = -1; i < 4; i++) {
    c.fillStyle = [ground, dark, light, ground][(i * 3 + j * 5 + 8) % 4]!;
    c.globalAlpha = 0.8 + r() * 0.2;
    c.fillRect(i * 64 + (j % 2) * 32 + 2, j * 32 + 2, 60, 28);
    // The half brick at one edge goes on at the other.
    if (i === 3 && j % 2) c.fillRect(-32 + 2, j * 32 + 2, 60, 28);
  }
});
/** Soft damask, 1 metre by 1. Quieter than the china in front of it. */
const paper = ([ground, stripe, leaf]: Theme['paper']) => drawn(256, 256, (c) => {
  c.fillStyle = ground;
  c.fillRect(0, 0, 256, 256);
  c.fillStyle = stripe;
  c.fillRect(0, 0, 128, 256);
  const sprig = (x: number, y: number, s: number) => {
    c.save(); c.translate(x, y); c.scale(s, s); c.fillStyle = leaf;
    for (const m of [-1, 1]) for (const [px, py, a, l] of [[7, 8, 0.6, 20], [9, -12, 0.95, 17], [5, -30, 0.5, 14]] as const) { c.beginPath(); c.ellipse(m * px * 1.5, py, 6, l, m * a, 0, 6.3); c.fill(); }
    c.beginPath(); c.ellipse(0, -38, 7, 14, 0, 0, 6.3); c.fill();
    c.fillRect(-1.5, -30, 3, 62);
    c.restore();
  };
  sprig(64, 70, 1); sprig(192, 198, 1);
});

export function buildShop(scene: THREE.Scene, room: Room): { shelf: (long: number, free: boolean) => THREE.Group; table: (r: number) => THREE.Group } {
  const theme = THEMES[room.id as Level], { w: W, d: D } = room;
  const slab = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    b.position.set(x, y, z);
    b.castShadow = b.receiveShadow = true;
    scene.add(b);
    return b;
  };
  const plain = (color: number, roughness = 0.8) => new THREE.MeshStandardMaterial({ color, roughness, envMapIntensity: 0.4 });
  // ---------- floor and rug ----------
  const wood = { boards, tiles, concrete }[theme.floor](), size = theme.floor === 'tiles' ? 2 : 4;
  wood.repeat.set((W * 2) / size, (D * 2) / size);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, D * 2).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: wood, roughness: 0.55, envMapIntensity: 0.35 }));
  floor.receiveShadow = true;
  scene.add(floor);
  slab(W * 2 + 0.4, 0.3, D * 2 + 0.2, 0, -0.16, 0, plain(0x3a2014));
  const rug = new THREE.Mesh(new THREE.CircleGeometry(room.tower.r + 1.25, 56).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ roughness: 0.95, envMapIntensity: 0.2, map: drawn(512, 512, (c) => {
    const ring = (r: number, color: string) => { c.fillStyle = color; c.beginPath(); c.arc(256, 256, r, 0, 6.3); c.fill(); };
    const [gold, rim, middle] = theme.rug;
    ring(256, gold); ring(244, rim); ring(200, gold); ring(193, middle);
    if (room.id === 'store') {
      // Keep clear: black and yellow, painted on the floor.
      c.save();
      c.beginPath(); c.arc(256, 256, 256, 0, 6.3); c.arc(256, 256, 206, 0, 6.3, true); c.clip();
      c.fillStyle = rim;
      for (let k = 0; k < 24; k++) { c.save(); c.translate(256, 256); c.rotate((k / 24) * 6.2832); c.transform(1, 0, 0.6, 1, 0, 0); c.fillRect(-16, 190, 32, 80); c.restore(); }
      c.restore();
      return;
    }
    c.fillStyle = gold;
    for (let k = 0; k < 28; k++) { const a = (k / 28) * 6.2832; c.beginPath(); c.arc(256 + Math.cos(a) * 222, 256 + Math.sin(a) * 222, k % 2 ? 6 : 11, 0, 6.3); c.fill(); }
  }) }));
  rug.position.set(room.tower.x, 0.012, room.tower.z);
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
  const covering = new THREE.MeshStandardMaterial({ map: (room.id === 'store' ? brick : paper)(theme.paper), roughness: 0.9, envMapIntensity: 0.3 });
  const { x, y, w, h } = room.window, back = -D, left = x - w / 2, right = x + w / 2, low = y - h / 2, top = y + h / 2;
  const part = (x0: number, x1: number, y0: number, y1: number) => wall(x1 - x0, y1 - y0, (x0 + x1) / 2, (y0 + y1) / 2, back);
  part(-W, left, 0, HIGH); part(right, W, 0, HIGH); part(left, right, 0, low); part(left, right, top, HIGH);
  wall(D * 2, 3.7, -W, 1.85, 0, Math.PI / 2);
  const cream = plain(0xf7ead2, 0.6), green = plain(theme.panel, 0.7), pale = plain(theme.pale, 0.7);
  slab(W * 2 + 0.4, 0.14, 0.34, 0, HIGH + 0.04, back - 0.1, cream);
  slab(0.34, 0.14, D * 2 + 0.2, -W - 0.1, 3.74, 0, cream);
  // panelling, a rail on top and a skirting board below
  slab(W * 2, 0.95, 0.04, 0, 0.475, back + 0.02, green);
  slab(0.04, 0.95, D * 2, -W + 0.02, 0.475, 0, green);
  for (let k = 0; k < W * 2; k++) slab(0.78, 0.6, 0.03, k + 0.5 - W, 0.52, back + 0.045, pale);
  for (let k = 0; k < D * 2; k++) slab(0.03, 0.6, 0.78, -W + 0.045, 0.52, k + 0.5 - D, pale);
  for (const [yy, t] of [[0.98, 0.08], [0.07, 0.14]] as const) { slab(W * 2, t, 0.09, 0, yy, back + 0.045, cream); slab(0.09, t, D * 2, -W + 0.045, yy, 0, cream); }
  // the side nobody looks through stays low
  slab(0.2, 0.9, D * 2 + 0.2, W + 0.1, 0.45, 0, green);
  slab(0.32, 0.09, D * 2 + 0.2, W + 0.1, 0.94, 0, cream);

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
  for (const s of room.highs) {
    slab(s.alongX ? s.len : 0.44, 0.06, s.alongX ? 0.44 : s.len, s.x, s.y - 0.035, s.z, board);
    for (let u = 0.5; u < s.len; u += 1.55) {
      const b = model('bracket', scene, s.alongX ? s.x - s.len / 2 + u : -W + 0.03, s.y - 0.06, s.alongX ? back + 0.03 : s.z - s.len / 2 + u);
      if (!s.alongX) b.rotation.y = Math.PI / 2;
    }
  }
  for (const c of room.counters) {
    // The soda display looks after itself.
    if (c.h > 1.5) continue;
    const long = c.hw > c.hd, m = model('counter', scene, c.x, 0, c.z), n = Math.max(c.hw, c.hd) * 2;
    m.scale.set(n, 1, (Math.min(c.hw, c.hd) * 2) / 0.6);
    if (!long) m.rotation.y = -Math.PI / 2;
    slab(c.hw * 2 + 0.12, 0.1, c.hd * 2 + 0.12, c.x, c.h - 0.05, c.z, new THREE.MeshStandardMaterial({ color: 0xf3e6d6, roughness: 0.18, envMapIntensity: 0.9 }));
  }
  const front = room.counters[0]!;
  model('till', scene, front.x + front.hw - 0.9, 1, front.z - 0.02);

  if (room.belt) for (let u = 0; u < room.belt.len; u += 0.95) {
    const b = model('belt', scene, room.belt.x - 0.475 - u, 0, room.belt.z);
    b.scale.x = 0.95;
  }

  if (room.stage) {
    const { x, z, hw, hd, h, ramp } = room.stage, deck = boards();
    deck.repeat.set(hw / 2, hd / 2);
    const top = slab(hw * 2, 0.08, hd * 2, x, h - 0.04, z, new THREE.MeshStandardMaterial({ map: deck, color: 0xffc890, roughness: 0.45, envMapIntensity: 0.5 }));
    top.castShadow = false;
    const front = z + hd, velvet = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, envMapIntensity: 0.25, side: THREE.DoubleSide }), gilt = new THREE.MeshStandardMaterial({ color: 0xe0a030, roughness: 0.25, metalness: 0.55, envMapIntensity: 1.6 });
    /** Cloth in folds, hanging from y. */
    const drape = (w: number, tall: number, at: number, y: number, deep: number, folds: number, color: number) => {
      const g = new THREE.PlaneGeometry(w, tall, Math.ceil(folds * 8), 1), p = g.getAttribute('position');
      for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin((p.getX(i) / w) * folds * 6.2832) * (p.getY(i) < 0 ? 0.075 : 0.04));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, velvet(color));
      m.position.set(at, y - tall / 2, deep);
      m.castShadow = m.receiveShadow = true;
      scene.add(m);
    };
    drape(hw * 2, h - 0.1, x, h - 0.06, front - 0.06, 26, 0x9c2434);
    slab(hw * 2 + 0.1, 0.09, 0.09, x, h - 0.03, front, gilt);
    // The curtain behind it, and its rail.
    drape(hw * 2 + 0.6, 2.9, x, 3.85, back + 0.2, 17, 0x8a1f30);
    drape(hw * 2 + 0.9, 0.55, x, 3.98, back + 0.32, 9, 0xa92c3c);
    slab(hw * 2 + 1, 0.08, 0.1, x, 4, back + 0.32, gilt);
    // A carpet up each ramp, across the stage and down again.
    const carpet = velvet(0xa52c3a);
    slab(hw * 2, 0.02, 1.5, x, h + 0.01, z + 0.15, carpet);
    for (const e of [-1, 1]) {
      const shape = new THREE.Shape([[0, 0], [ramp, 0], [0, h]].map(([u, v]) => new THREE.Vector2(u, v))), g = new THREE.ExtrudeGeometry(shape, { depth: hd * 2, bevelEnabled: false });
      g.translate(0, 0, -hd);
      if (e < 0) g.rotateY(Math.PI);
      const m = new THREE.Mesh(g, plain(0x6b3a24, 0.6));
      m.position.set(x + e * hw, 0, z);
      m.castShadow = m.receiveShadow = true;
      scene.add(m);
      const strip = slab(Math.hypot(ramp, h), 0.02, 1.5, x + e * (hw + ramp / 2), h / 2 + 0.012, z + 0.15, carpet);
      strip.rotation.z = -e * Math.atan2(h, ramp);
    }
    // Footlights
    for (let k = 0; k < 9; k++) {
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffe2a0 }));
      lamp.position.set(x - hw + 0.5 + (k * (hw * 2 - 1)) / 8, h + 0.04, front - 0.1);
      scene.add(lamp);
    }
  }

  const shapes = new Map<string, THREE.Group>();
  /** Several of the same share their shapes. */
  const copy = (name: string) => { if (!shapes.has(name)) shapes.set(name, model(name)); return shapes.get(name)!.clone(); };
  return {
    shelf: (long, free) => {
      const g = copy(theme.shelf + (free ? '' : long < 2 ? '_short' : '_wall'));
      // Wall shelves face the room.
      if (!free) g.rotation.y = -Math.PI / 2;
      return g;
    },
    table: (r) => { const g = copy(r > 0.5 ? theme.table : theme.stand); if (r > 0.5) g.scale.set(r / 0.95, 1, r / 0.95); return g; },
  };
}
