// Draws the square round the corner: its fronts, the boards round what isn't open yet, and the bandstand.
import * as THREE from 'three';
import { LOOKS, model } from './models';
import { drawn } from './shop';
import { before, RING } from './street';

/** From left to right. Widths as in tools/corner.py. */
const FRONTS: [model: string, wide: number, sign: string, up: number, out: number, size: number, color: string, soon?: number][] = [
  ['arch2', 5.4, 'To the Crescent', 4.42, 0.2, 4, '#ffe6a8'], ['grocer', 8.4, 'Fine Foods', 3.72, 0.53, 6, '#ffe6a8'], ['museum', 9, 'Museum', 5.2, 0.23, 5.6, '#7a5230', 0], ['garden', 7.8, 'Botanical Garden', 4.15, 0.44, 4.7, '#ffe6a8', 0], ['lab', 7.4, 'Science Lab', 3.42, 0.2, 3.8, '#eaf6ff', -0.9],
];
const HALF = FRONTS.map(([, w]) => Math.atan(w / 2 / RING));
export const PLACED = FRONTS.map(([name], i) => ({ name, a: HALF.slice(0, i).reduce((x, y) => x + y * 2, 0) + HALF[i]! - HALF.reduce((x, y) => x + y, 0) }));

function board(w: number, h: number, px: number, paint: (c: CanvasRenderingContext2D, w: number, h: number) => void): THREE.Mesh {
  const map = drawn(Math.round(w * px), Math.round(h * px), (c) => paint(c, w * px, h * px));
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
}
const words = (text: string, color: string) => (c: CanvasRenderingContext2D, w: number, h: number) => {
  let s = h * 0.8;
  c.textAlign = 'center'; c.textBaseline = 'middle';
  do { c.font = `${s}px Playball, Georgia, serif`; s *= 0.96; } while (c.measureText(text).width > w * 0.96);
  c.fillStyle = '#0005'; c.fillText(text, w / 2 + 2, h * 0.54 + 3);
  c.fillStyle = color; c.fillText(text, w / 2, h * 0.54);
};
/** A bill pasted on the boards, a little crooked. */
const poster = (c: CanvasRenderingContext2D, w: number, h: number) => {
  c.fillStyle = '#fff6e2'; c.fillRect(6, 6, w - 12, h - 12);
  c.strokeStyle = '#8f2640'; c.lineWidth = 7; c.strokeRect(18, 18, w - 36, h - 36);
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#8f2640';
  c.font = `${h * 0.34}px Playball, Georgia, serif`; c.fillText('Opening', w / 2, h * 0.34); c.fillText('soon', w / 2, h * 0.67);
};

export function plaza(scene: THREE.Scene, evening: boolean): { roof: THREE.Object3D } {
  const on = (o: THREE.Object3D, a: number, along: number, up: number, out: number) => { const { x, z } = before(a, along, out); o.position.set(x, up, z); o.rotation.y = -a; scene.add(o); return o; };
  FRONTS.forEach(([name, , text, up, out, size, color, soon], i) => {
    const { a } = PLACED[i]!;
    on(model(`house_${name}`), a, 0, 0, 0);
    on(model(`pave_${name === 'arch2' ? 'arch' : name}`), a, 0, 0, 0);
    on(board(size, name === 'grocer' ? 0.95 : 0.6, 150, words(text, color)), a, name === 'lab' ? -1.5 : 0, up, out);
    if (soon !== undefined) {
      on(model(`hoard_${name}`), a, 0, 0, 0);
      const o = on(board(1.7, 1.15, 180, poster), a, soon - 0.5, 1.62, (name === 'museum' ? 1.75 : 1.15) + 0.085);
      o.rotateZ(name === 'garden' ? -0.05 : 0.04);
    } else if (name === 'grocer') {
      for (const q of [-1, 1]) { const g = on(model('leaf_grocer'), a, q, 0, 0.1); g.rotation.y = (q < 0 ? 0 : Math.PI) - a; }
      on(board(0.78, 0.36, 160, (c, w, h) => { c.fillStyle = '#2f3b45'; c.beginPath(); c.roundRect(2, 2, w - 4, h - 4, 8); c.fill(); c.font = `${h * 0.62}px system-ui`; c.textAlign = 'center'; c.textBaseline = 'middle'; for (let k = 0; k < 3; k++) { c.fillStyle = k < 1 ? '#ffcf4a' : '#5d6c78'; c.fillText('★', w * (0.22 + k * 0.28), h * 0.54); } }), a, 1.4, 1.5, 0.56);
    }
  });
  // Lamps between the fronts, and strings of lights from them to the bandstand.
  const glow = new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), 200), dark = new THREE.LineBasicMaterial({ color: 0x3a3440 }), m = new THREE.Matrix4(), tints = [0xffe08a, 0xff9a5a, 0xfff1c4, 0x8fe0d4].map((c) => new THREE.Color(c));
  let n = 0;
  const spots = PLACED.slice(1).map(({ a }, i) => before(a - HALF[i + 1]!, 0, 2.05));
  spots.forEach((p, i) => {
    const g = model('lamp', scene, p.x, 0, p.z);
    g.rotation.y = -PLACED[i + 1]!.a;
    const from = new THREE.Vector3(p.x, 3.75, p.z), t = Math.atan2(p.z, p.x), to = new THREE.Vector3(Math.cos(t) * 2.3, 2.75, Math.sin(t) * 2.3), pts: THREE.Vector3[] = [];
    for (let k = 0; k <= 30; k++) { const u = k / 30, q = from.clone().lerp(to, u); q.y -= Math.sin(u * Math.PI) * 0.75; pts.push(q); if (k % 2 && n < 200) { glow.setMatrixAt(n, m.makeTranslation(q.x, q.y - 0.09, q.z)); glow.setColorAt(n, tints[n % 4]!); n++; } }
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), dark));
  });
  glow.count = n;
  glow.frustumCulled = false;
  scene.add(glow);
  model('bandstand', scene);
  const roof = model('bandroof', scene);
  for (const [a, along, out] of [[PLACED[1]!.a, -3.6, 1.7], [PLACED[1]!.a, 3.6, 1.7]] as const) { const p = before(a, along, out); model('tree', scene, p.x, 0, p.z).scale.setScalar(0.9); }
  for (const t of [0.35, Math.PI - 0.35]) { const g = model('bench', scene, Math.cos(t) * 4.1, 0, Math.sin(t) * 4.1); g.rotation.y = -t - Math.PI / 2; }
  for (const t of [-0.55, Math.PI + 0.55]) { const g = model('bench', scene, Math.cos(t) * 4.1, 0, Math.sin(t) * 4.1); g.rotation.y = -t - Math.PI / 2; }
  const back = model('town2', scene, 0, 0, before(0, 0, 0).z + RING);
  back.traverse((o) => { o.castShadow = o.receiveShadow = false; });
  const panes = LOOKS.pane as THREE.MeshStandardMaterial;
  panes.emissive.setHex(evening ? 0xffa21a : 0);
  panes.color.setHex(evening ? 0x6a5a40 : 0xffffff);
  panes.emissiveIntensity = evening ? 0.85 : 0;
  return { roof };
}
