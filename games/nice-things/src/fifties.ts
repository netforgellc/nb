// Fine Foods, a 1950s market: waxed tiles, enamel, chrome, striped cloth and hand-painted signs.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { joined } from './goods';
import { SIGNS } from './grocery';
import type { Room } from './room';
import { dice, drawn } from './shop';

const l = { floor: ['#235a5f', '#34777a'], joint: '#1b464b', tile: '#f6dc8e', paint: '#a9dcd6', band: '#e8743b', main: '#1f9a9a', second: '#f2b632', cream: '#fff4d8' } as const;
/** The foot of the pyramid, and what broken shelves are made of. */
export const FOOT = 0xe8743b;
export const PANELS = [0x1f9a9a, 0xf2b632, 0xfff4d8, 0xfff4d8, 0xc98f55].map((c) => new THREE.Color(c));
const HIGH = 4.1;
const chrome = () => new THREE.MeshStandardMaterial({ color: 0xd5dde2, roughness: 0.16, metalness: 0.55, envMapIntensity: 1.7 });
const enamel = (color: string | number) => new THREE.MeshStandardMaterial({ color, roughness: 0.28, envMapIntensity: 0.6 });

/** Stripes that end in scallops. n stripes over the width. */
const cloth = (n: number, scallop: number, color: string = l.main) => {
  const t = drawn(64 * n, 256, (c) => {
    for (let k = 0; k < n; k++) {
      c.fillStyle = k % 2 ? l.cream : color;
      c.fillRect(k * 64, 0, 64, 256 - scallop);
      c.beginPath(); c.ellipse(k * 64 + 32, 256 - scallop - 1, 32, scallop, 0, 0, Math.PI); c.fill();
    }
  });
  t.wrapT = THREE.ClampToEdgeWrapping;
  return new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85, envMapIntensity: 0.3 });
};
/** Hand-painted words on a board. */
export function sign(text: string, w: number, h: number, back: string, ink: string, rim: string, font = 'Playball', size = 0.72): THREE.Mesh {
  const W = Math.round(w * 260), H = Math.round(h * 260), t = drawn(W, H, () => {});
  const paint = () => {
    const c = (t.image as HTMLCanvasElement).getContext('2d')!;
    c.clearRect(0, 0, W, H);
    c.fillStyle = rim; c.beginPath(); c.roundRect(0, 0, W, H, H * 0.28); c.fill();
    c.fillStyle = back; c.beginPath(); c.roundRect(H * 0.07, H * 0.07, W - H * 0.14, H * 0.86, H * 0.22); c.fill();
    c.strokeStyle = ink; c.lineWidth = H * 0.018; c.beginPath(); c.roundRect(H * 0.13, H * 0.13, W - H * 0.26, H * 0.74, H * 0.17); c.stroke();
    c.textAlign = 'center'; c.textBaseline = 'middle';
    let s = H * size;
    do { c.font = `700 ${s}px ${font}`; s *= 0.95; } while (c.measureText(text).width > W - H * 0.55);
    c.fillStyle = '#0003'; c.fillText(text, W / 2 + H * 0.025, H * 0.53 + H * 0.025);
    c.fillStyle = ink; c.fillText(text, W / 2, H * 0.53);
    t.needsUpdate = true;
  };
  paint();
  void document.fonts.load(`700 40px ${font}`).then(paint);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.5, roughness: 0.5, envMapIntensity: 0.3 }));
  m.castShadow = true;
  return m;
}

export function buildMarket(scene: THREE.Scene, room: Room): { shelf: (long: number, free: boolean) => THREE.Group; table: (r: number) => THREE.Group } {
  // What never moves is joined up at the end.
  const fixed = new THREE.Group(), { w: W, d: D } = room, back = -D, steel = chrome(), main = enamel(l.main), second = enamel(l.second), cream = enamel(l.cream), band = enamel(l.band);
  const box = (to: THREE.Object3D, w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, r = 0) => {
    const b = new THREE.Mesh(r ? new RoundedBoxGeometry(w, h, d, 3, r) : new THREE.BoxGeometry(w, h, d), m);
    b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; to.add(b);
    return b;
  };
  // ---------- floor: waxed tiles, half a meter each, slightly marbled ----------
  const r = dice(7), tiles = drawn(1024, 1024, (c) => {
    const s = 256;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      c.fillStyle = l.joint; c.fillRect(i * s, j * s, s, s);
      c.fillStyle = l.floor[(i + j) & 1]!; c.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
      c.save(); c.beginPath(); c.rect(i * s + 2, j * s + 2, s - 4, s - 4); c.clip();
for (let k = 0; k < 9; k++) { const x = i * s + r() * s, y = j * s + r() * s, big = 30 + r() * 70, g = c.createRadialGradient(x, y, 0, x, y, big); g.addColorStop(0, r() < 0.55 ? '#ffffff14' : '#00000014'); g.addColorStop(1, '#0000'); c.fillStyle = g; c.fillRect(i * s, j * s, s, s); }
      c.restore();
    }
  });
  // Tiles of 0.8 m: small ones flicker and distract.
  tiles.repeat.set((W * 2) / 3.2, (D * 2) / 3.2);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, D * 2).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: tiles, roughness: 0.34, envMapIntensity: 0.4 }));
  floor.receiveShadow = true;
  scene.add(floor);
  box(fixed, W * 2 + 0.4, 0.3, D * 2 + 0.2, 0, -0.16, 0, enamel(l.joint));
  const star3 = [l.tile, l.band, l.main] as const;
  // A star let into the floor under the pyramid.
  const star = new THREE.Mesh(new THREE.CircleGeometry(room.tower.r + 1.25, 56).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ roughness: 0.34, envMapIntensity: 0.4, map: drawn(512, 512, (c) => {
    const ring = (q: number, color: string) => { c.fillStyle = color; c.beginPath(); c.arc(256, 256, q, 0, 6.3); c.fill(); };
    ring(256, star3[1]); ring(244, star3[0]); ring(232, star3[2]);
    for (const [n, far, near, color, off] of [[16, 228, 120, star3[0], 0.5], [16, 228, 110, star3[1], 0]] as const) for (let k = 0; k < n; k++) { const a = ((k + off) / n) * 6.2832; c.fillStyle = color; c.beginPath(); c.moveTo(256 + Math.cos(a) * far, 256 + Math.sin(a) * far); c.lineTo(256 + Math.cos(a - 0.11) * near, 256 + Math.sin(a - 0.11) * near); c.lineTo(256 + Math.cos(a + 0.11) * near, 256 + Math.sin(a + 0.11) * near); c.fill(); }
    ring(124, star3[1]);
  }) }));
  star.position.set(room.tower.x, 0.012, room.tower.z);
  star.receiveShadow = true;
  scene.add(star);

  // ---------- walls: glazed tiles below, paint above ----------
  const q = dice(3), covering = new THREE.MeshStandardMaterial({ roughness: 0.45, envMapIntensity: 0.4, map: drawn(512, 1024, (c) => {
    const px = 1024 / HIGH, line = 1024 - 2.45 * px;
    c.fillStyle = l.paint; c.fillRect(0, 0, 512, 1024);
    c.fillStyle = '#ffffff30'; for (let k = 0; k < 4; k++) c.fillRect(k * 128, 0, 64, line);
    for (let j = 0; j * 51.2 < 1024 - line; j++) for (let i = 0; i < 10; i++) { c.fillStyle = l.cream; c.fillRect(i * 51.2, 1024 - (j + 1) * 51.2, 51.2, 51.2); c.fillStyle = l.tile; c.fillRect(i * 51.2 + 1.5, 1024 - (j + 1) * 51.2 + 1.5, 48.2, 48.2); c.fillStyle = q() < 0.5 ? `rgba(255,255,255,${q() * 0.16})` : `rgba(0,0,0,${q() * 0.05})`; c.fillRect(i * 51.2 + 1.5, 1024 - (j + 1) * 51.2 + 1.5, 48.2, 48.2); }
    c.fillStyle = l.band; c.fillRect(0, line - 16, 512, 30);
    c.fillStyle = l.cream; c.fillRect(0, line + 14, 512, 7); c.fillRect(0, line - 23, 512, 7);
  }) });
  const wall = (w: number, h: number, x: number, y: number, z: number, turn = 0) => {
    const g = new THREE.PlaneGeometry(w, h), uv = g.getAttribute('uv'), p = g.getAttribute('position');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (p.getX(i) + (turn ? -z : x)) / 2.05, (p.getY(i) + y) / HIGH);
    const m = new THREE.Mesh(g, covering);
    m.position.set(x, y, z); m.rotation.y = turn; m.receiveShadow = true; scene.add(m);
  };
  const { x, y, w, h } = room.window, left = x - w / 2, right = x + w / 2, low = y - h / 2, top = y + h / 2;
  const part = (a: number, b: number, c: number, e: number) => wall(b - a, e - c, (a + b) / 2, (c + e) / 2, back);
  part(-W, left, 0, HIGH); part(right, W, 0, HIGH); part(left, right, 0, low); part(left, right, top, HIGH);
  wall(D * 2, 3.7, -W, 1.85, 0, Math.PI / 2);
  box(fixed, W * 2 + 0.4, 0.14, 0.34, 0, HIGH + 0.04, back - 0.1, cream); box(fixed, 0.34, 0.14, D * 2 + 0.2, -W - 0.1, 3.74, 0, cream);
  box(fixed, W * 2, 0.16, 0.05, 0, 0.08, back + 0.03, band); box(fixed, 0.05, 0.16, D * 2, -W + 0.03, 0.08, 0, band);
  box(fixed, 0.2, 0.9, D * 2 + 0.2, W + 0.1, 0.45, 0, second); box(fixed, 0.3, 0.07, D * 2 + 0.2, W + 0.1, 0.93, 0, steel);

  // ---------- the manager's office: blinds and an awning ----------
  for (const yy of [low, top]) box(fixed, w + 0.3, 0.12, 0.3, x, yy, back + 0.02, cream, 0.03);
  for (const xx of [left, right]) box(fixed, 0.14, h, 0.22, xx, y, back, cream, 0.03);
  for (let k = 0; k < 2; k++) box(fixed, w - 0.16, 0.012, 0.09, x, top - 0.1 - k * 0.055, back + 0.06, cream).rotation.x = 0.5;
  const canopy = (at: THREE.Object3D, wide: number, out: number, drop: number, px: number, py: number, pz: number, n: number) => {
    const mat = cloth(n, 26), g = new THREE.PlaneGeometry(wide, Math.hypot(out, drop) + 0.16, 1, 8), p = g.getAttribute('position'), len = Math.hypot(out, drop), all = len + 0.16;
    // Sloping down, and the last bit hangs.
    for (let i = 0; i < p.count; i++) { const u = all / 2 - p.getY(i), s = Math.min(u, len) / len; p.setXYZ(i, p.getX(i), -drop * s - Math.max(0, u - len), out * s); }
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    m.position.set(px, py, pz); m.castShadow = m.receiveShadow = true; at.add(m);
  };
  canopy(fixed, w + 0.7, 0.55, 0.3, x, top + 0.42, back + 0.02, 13);

  // ---------- signs ----------
  const name = sign('Fine Foods', 3, 0.95, l.main, l.cream, l.cream);
  name.position.set(-11.35, 3.25, back + 0.09);
  scene.add(name);
  SIGNS.forEach(([t], i) => { const s = room.shelves.filter((o) => !o.free && !o.caged)[i]; if (!s) return; const b = sign(t, 1.7, 0.36, l.cream, i % 2 ? l.band : l.main, i % 2 ? l.band : l.main, 'Playball', 0.7); b.position.set(s.x, 2.42, s.z + 0.26); scene.add(b); });
  for (const [t, z, c] of [['Ripe today!', 1.4, l.main], ['Melons $90', -2.2, l.band], ['Soups, by appointment', 5, l.band]] as const) { const b = sign(t, 2.3, 0.7, l.cream, c, c, 'Playball', 0.62); b.position.set(-W + 0.06, 3.05, z); b.rotation.y = Math.PI / 2; scene.add(b); }

  // ---------- high shelves ----------
  for (const s of room.highs) {
    box(fixed, s.len, 0.045, 0.44, s.x, s.y - 0.03, s.z, cream); box(fixed, s.len, 0.06, 0.03, s.x, s.y - 0.03, s.z + 0.23, s === room.highs[0] ? main : second);
    for (let u = 0.5; u < s.len; u += 1.55) { const a = box(fixed, 0.035, 0.035, 0.5, s.x - s.len / 2 + u, s.y - 0.16, s.z - 0.02, steel); a.rotation.x = -0.5; }
  }

  // ---------- the checkout ----------
  const rubber = new THREE.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.85, envMapIntensity: 0.2 });
  room.counters.forEach((c, i) => {
    if (c.h > 1.5) return;
    const long = c.hw > c.hd, sx = c.hw * 2, sz = c.hd * 2;
    box(fixed, sx - 0.06, 0.8, sz - 0.06, c.x, 0.5, c.z, second, 0.06); box(fixed, sx - 0.16, 0.14, sz - 0.16, c.x, 0.07, c.z, rubber);
    for (const yy of [0.3, 0.42, 0.54]) box(fixed, sx, 0.035, sz, c.x, yy, c.z, steel, 0.012);
    box(fixed, sx + 0.12, 0.1, sz + 0.12, c.x, 0.93, c.z, cream, 0.04); box(fixed, sx + 0.14, 0.03, sz + 0.14, c.x, 0.93, c.z, steel, 0.012);
    if (long && !i) box(fixed, sx * 0.56, 0.02, sz - 0.14, c.x - sx * 0.18, 0.99, c.z, rubber);
  });
  const front = room.counters[0]!, till = new THREE.Group();
  box(till, 0.62, 0.2, 0.46, 0, 0.1, 0, main, 0.05); box(till, 0.56, 0.34, 0.3, 0, 0.32, -0.06, main, 0.1); box(till, 0.44, 0.2, 0.1, 0, 0.58, -0.08, cream, 0.04); box(till, 0.66, 0.03, 0.5, 0, 0.2, 0, steel, 0.01);
  for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) { const k = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.03, 10), cream); k.position.set(-0.18 + i * 0.09, 0.25 + j * 0.055, 0.19 - j * 0.045); k.rotation.x = 0.9; till.add(k); }
  const ring = sign('$ 0.00', 0.38, 0.15, '#2b3a33', '#ffe9a8', l.cream, 'Josefin', 0.62); ring.position.set(0, 0.58, -0.028); till.add(ring);
  till.position.set(front.x + front.hw - 0.7, 0.98, front.z); fixed.add(till);

  scene.add(joined(fixed));

  // ---------- furniture that gets wrecked ----------
  const valance = cloth(13, 70), skirt = cloth(24, 60, l.main), green = new THREE.MeshStandardMaterial({ color: 0x4f9a4c, roughness: 0.95, envMapIntensity: 0.2 }), wood = new THREE.MeshStandardMaterial({ color: 0xc98f55, roughness: 0.75, envMapIntensity: 0.3 });
  let aisle = 0;
  return {
    shelf: (long, free) => {
      const g = new THREE.Group(), inner = new THREE.Group(), H = 2.1, deep = 0.5, tint = free ? (aisle++ % 2 ? second : main) : second;
      // Built along x, facing z.
      for (const e of [-1, 1]) {
        const s = new THREE.Shape(); s.moveTo(-deep / 2, 0); s.lineTo(deep / 2, 0); s.lineTo(deep / 2, H - 0.2); s.quadraticCurveTo(deep / 2, H, deep / 2 - 0.2, H); s.lineTo(-deep / 2 + (free ? 0.2 : 0), H); if (free) s.quadraticCurveTo(-deep / 2, H, -deep / 2, H - 0.2); s.closePath();
        const end = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 8 }).rotateY(Math.PI / 2).translate(-0.03, 0, 0), tint);
        end.position.x = e * (long / 2 - 0.02); end.castShadow = end.receiveShadow = true; inner.add(end);
        for (const yy of [0.34, 0.44, 0.54]) box(inner, 0.016, 0.03, deep - 0.05, e * (long / 2 + 0.03), yy, 0, steel);
      }
      for (const b of [0.15, 0.65, 1.15, 1.65]) { box(inner, long - 0.1, 0.045, deep, 0, b - 0.026, 0, cream); for (const e of free ? [-1, 1] : [1]) box(inner, long - 0.1, 0.07, 0.022, 0, b - 0.03, e * (deep / 2 + 0.008), steel); }
      box(inner, long - 0.1, 0.1, deep - 0.06, 0, 0.05, 0, tint); box(inner, long - 0.06, 0.05, deep - 0.1, 0, H - 0.02, 0, cream, 0.02);
      if (free) box(inner, long - 0.1, H - 0.1, 0.02, 0, H / 2, 0, cream); else { box(inner, long - 0.06, H, 0.03, 0, H / 2, -deep / 2 + 0.02, cream); const v = new THREE.Mesh(new THREE.PlaneGeometry(long + 0.04, 0.24), valance); v.position.set(0, H - 0.03, deep / 2 + 0.07); v.rotation.x = -0.35; v.castShadow = true; inner.add(v); box(inner, long + 0.04, 0.035, 0.035, 0, H + 0.085, deep / 2 + 0.025, steel); }
      if (free) {
        const n = sign(String(aisle), 0.34, 0.34, l.cream, l.main, l.main, 'Josefin', 0.66); n.position.set(-long / 2 - 0.065, 1.45, 0); n.rotation.y = -Math.PI / 2; inner.add(n);
        inner.rotation.y = Math.PI / 2;
      }
      g.add(inner);
      return joined(g);
    },
    table: (size) => {
      const g = new THREE.Group(), round = (a: number, b: number, h: number, y: number, m: THREE.Material, open = false) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(a, b, h, 40, 1, open), m); c.position.y = y; c.castShadow = c.receiveShadow = true; g.add(c); };
      if (size > 0.5) {
        round(size - 0.02, size - 0.02, 0.06, 0.8, wood); round(size - 0.07, size - 0.07, 0.03, 0.835, green); round(size + 0.005, size + 0.005, 0.035, 0.83, steel, true);
        round(size - 0.005, size - 0.04, 0.42, 0.6, skirt, true); round(size - 0.14, size - 0.18, 0.72, 0.4, wood);
      } else {
        round(size, size, 0.05, 0.825, cream); round(size + 0.008, size + 0.008, 0.03, 0.825, steel, true); round(size - 0.05, 0.1, 0.06, 0.77, main); round(0.045, 0.045, 0.72, 0.42, steel); round(0.06, size - 0.08, 0.07, 0.045, steel);
      }
      return joined(g);
    },
  };
}

/** What is behind the manager's window. Drawn level, and as wide as the view through it ever gets. */
export const OFFICE = { w: 8, h: 8 };
export const office = () => drawn(1024, 1024, (c) => {
  const r = dice(19), put = (x: number, y: number, w: number, h: number, color: string, q = 6) => { c.fillStyle = color; c.beginPath(); c.roundRect(512 + x, 512 + y, w, h, q); c.fill(); };
  // 128 dots are a meter, and the middle is the middle of the window.
  c.fillStyle = '#e9b98a'; c.fillRect(0, 0, 1024, 1024);
  c.fillStyle = '#e2ae7c'; for (let x = 0; x < 1024; x += 48) c.fillRect(x, 0, 24, 1024);
  put(-512, 120, 1024, 400, '#9a5b3c', 0); put(-512, 112, 1024, 12, '#7c452d', 0);
  for (let x = -512; x < 512; x += 64) put(x + 6, 136, 52, 90, '#a8674a', 4);
  // A clock that says it is nearly closing time, and proud pictures: melon of the year, and himself.
  const clock = (x: number, y: number) => { c.fillStyle = '#c9d2d8'; c.beginPath(); c.arc(512 + x, 512 + y, 34, 0, 7); c.fill(); c.fillStyle = '#fff8e6'; c.beginPath(); c.arc(512 + x, 512 + y, 28, 0, 7); c.fill(); c.strokeStyle = '#3b2431'; c.lineWidth = 5; c.beginPath(); c.moveTo(512 + x - 12, 512 + y - 12); c.lineTo(512 + x, 512 + y); c.lineTo(512 + x + 2, 512 + y - 22); c.stroke(); };
  clock(108, -44);
  put(-170, -76, 84, 100, '#c98a2e'); put(-161, -67, 66, 82, '#fff4d8'); c.fillStyle = '#3f8f3c'; c.beginPath(); c.ellipse(512 - 128, 512 - 24, 24, 20, 0, 0, 7); c.fill(); c.strokeStyle = '#1f6a34'; c.lineWidth = 4; for (const k of [-10, 0, 10]) { c.beginPath(); c.ellipse(512 - 128 + k, 512 - 24, 3, 18, 0, 0, 7); c.stroke(); }
  // Files, a plant and a lamp along the wall.
  for (const x of [-190, 96]) { put(x, 70, 104, 250, '#5f8f8a'); for (let k = 0; k < 4; k++) { put(x + 7, 78 + k * 60, 90, 52, '#74a8a2', 4); put(x + 38, 98 + k * 60, 28, 7, '#dfe6e8', 3); } }
  put(118, 36, 46, 34, '#c9543c'); c.fillStyle = '#3f8f4c'; for (let k = 0; k < 9; k++) { const a = -Math.PI / 2 + (k - 4) * 0.33; c.beginPath(); c.ellipse(512 + 141 + Math.cos(a) * 30, 512 + 34 + Math.sin(a) * 32, 27, 8, a, 0, 7); c.fill(); }
  for (let k = 0; k < 7; k++) put(-178 + (k % 2) * 6, 62 - k * 8, 74 + r() * 10, 7, k % 2 ? '#fff4d8' : '#f2d9a8', 1);
  put(-512, 320, 1024, 200, '#5d3a30', 0);
});
