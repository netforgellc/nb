// The patterned papers you earn, drawn in code. The plain ones are just a color.
import * as THREE from 'three';
import type { PieceType } from './pieces';
import { PLAIN, WRAPS } from './recipe';

type Pen = CanvasRenderingContext2D;
const css = (hex: number) => '#' + hex.toString(16).padStart(6, '0');
const dot = (g: Pen, x: number, y: number, r: number) => {
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
};
const line = (g: Pen, ...at: number[]) => {
  g.beginPath();
  for (let i = 0; i < at.length; i += 2) g.lineTo(at[i], at[i + 1]);
  g.stroke();
};
const star = (g: Pen, x: number, y: number, r: number, points = 5, inner = 0.42) => {
  g.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = (i / points) * Math.PI - Math.PI / 2;
    const k = i % 2 ? r * inner : r;
    g.lineTo(x + Math.cos(a) * k, y + Math.sin(a) * k);
  }
  g.fill();
};
const heart = (g: Pen, x: number, y: number, r: number) => {
  g.beginPath();
  g.moveTo(x, y + r);
  g.bezierCurveTo(x - r * 1.7, y - r * 0.2, x - r * 0.8, y - r * 1.4, x, y - r * 0.4);
  g.bezierCurveTo(x + r * 0.8, y - r * 1.4, x + r * 1.7, y - r * 0.2, x, y + r);
  g.fill();
};
/** Each fills a tile 64 wide and 64 tall, and its edges match up. */
const TILES: { name: string; ink: string; draw: (g: Pen) => void }[] = [
  { name: 'Change of Heart', ink: '#7a3fd0', draw: (g) => (dot(g, 16, 16, 11), dot(g, 48, 48, 11), (g.fillStyle = '#fff3c4'), dot(g, 48, 16, 6), dot(g, 16, 48, 6)) },
  { name: 'Love Letters', ink: '#ffe3e6', draw: (g) => (heart(g, 18, 18, 11), heart(g, 50, 50, 11)) },
  { name: 'Loud', ink: '#ffd23a', draw: (g) => [0, 32].forEach((d) => (g.beginPath(), [20, 2, 6, 18, 15, 18, 9, 31, 26, 12, 16, 12].forEach((v, i, a) => i % 2 || g.lineTo(v + d, a[i + 1] + d)), g.fill())) },
  { name: 'Lullaby', ink: '#f2e6b0', draw: (g) => (dot(g, 20, 20, 12), (g.fillStyle = css(WRAPS[11])), dot(g, 26, 16, 11), (g.fillStyle = '#cfe0ff'), star(g, 48, 46, 6), star(g, 50, 12, 3), star(g, 14, 50, 3)) },
  { name: 'Wisteria', ink: '#c9a2ff', draw: (g) => [8, 24, 40, 56].forEach((x, i) => [0, 1, 2, 3, 4].forEach((k) => dot(g, x, ((i % 2) * 24 + 6 + k * 8) % 64, 5.4 - k)) ) },
  { name: 'Six Bangs', ink: '#ffe08a', draw: (g) => [[12, 12], [44, 12], [28, 33], [60, 33], [12, 54], [44, 54]].forEach(([x, y]) => star(g, x % 64, y, 10, 8, 0.45)) },
  { name: 'Tasteful', ink: '#b99a4a', draw: (g) => [8, 24, 40, 56].forEach((x, i) => ((g.lineWidth = i % 2 ? 1 : 3), line(g, x, 0, x, 64))) },
  {
    name: 'Very Sorry Ducks',
    ink: '#fff0a0',
    draw: (g) =>
      [[4, 6], [36, 38]].forEach(([x, y]) => {
        g.fillStyle = '#fff0a0';
        g.beginPath();
        g.ellipse(x + 11, y + 14, 10, 6.5, 0, 0, 7);
        g.fill();
        dot(g, x + 18, y + 5, 5);
        g.fillStyle = '#f08a2a';
        g.fillRect(x + 22, y + 4, 5, 3);
        g.fillStyle = '#26262e';
        dot(g, x + 19, y + 4, 1.2);
      }),
  },
  { name: 'Sprinkles', ink: '#ffffff', draw: (g) => ((g.lineWidth = 4), (g.lineCap = 'round'), [[8, 10, 60], [30, 6, 120], [52, 16, 10], [18, 32, 150], [42, 36, 80], [8, 54, 20], [32, 56, 100], [55, 55, 140]].forEach(([x, y, a], i) => ((g.strokeStyle = ['#d8344a', '#3a78d0', '#ffffff', '#7a4ac0'][i % 4]), line(g, x - 4 * Math.cos(a), y - 4 * Math.sin(a), x + 4 * Math.cos(a), y + 4 * Math.sin(a))))) },
  { name: 'Ferry Crossing', ink: '#bfeee6', draw: (g) => ((g.lineWidth = 4), [8, 24, 40, 56].forEach((y) => line(g, ...Array.from({ length: 34 }, (_, i) => (i % 2 ? y + Math.sin(((i - 1) / 32) * Math.PI * 4) * 4 : i * 2)))) ) },
  { name: 'Saturn', ink: '#f0b84a', draw: (g) => [[18, 18], [50, 50]].forEach(([x, y]) => (dot(g, x, y, 8), (g.strokeStyle = '#d9cfff'), (g.lineWidth = 2.5), g.beginPath(), g.ellipse(x, y, 14, 4.5, -0.4, 0, 7), g.stroke())) },
  { name: 'Fair Shares', ink: '#f4e6c8', draw: (g) => (g.fillRect(0, 0, 32, 32), g.fillRect(32, 32, 32, 32)) },
  { name: 'Bookworm', ink: '#bfe39a', draw: (g) => ((g.lineWidth = 5), [16, 48].forEach((y) => line(g, 0, y + 6, 16, y - 6, 32, y + 6, 48, y - 6, 64, y + 6))) },
  { name: 'All Sorts', ink: '#ffffff', draw: (g) => ['#ff4a3a', '#ffa63a', '#fff02e', '#3ae06a', '#3aa8ff', '#b05aff'].forEach((c, i) => ((g.fillStyle = c), dot(g, 11 + (i % 3) * 21, i < 3 ? 16 : 48, 7))) },
  { name: 'Seen Everything', ink: '#ffcf4a', draw: (g) => (star(g, 32, 32, 25, 12, 0.6), (g.fillStyle = css(WRAPS[22])), dot(g, 32, 32, 9), (g.fillStyle = '#ffcf4a'), dot(g, 32, 32, 5), dot(g, 0, 0, 5), dot(g, 64, 0, 5), dot(g, 0, 64, 5), dot(g, 64, 64, 5)) },
];
export const wrapName = (i: number) => TILES[i - PLAIN]?.name ?? `Paper ${i + 1}`;

const drawn = new Map<number, HTMLCanvasElement>();
/** One tile of a patterned paper, or null for a plain one. */
export function tile(i: number): HTMLCanvasElement | null {
  const t = TILES[i - PLAIN];
  if (!t) return null;
  let c = drawn.get(i);
  if (!c) {
    drawn.set(i, (c = document.createElement('canvas')));
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    g.scale(2, 2);
    g.fillStyle = css(WRAPS[i]);
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = g.strokeStyle = t.ink;
    t.draw(g);
  }
  return c;
}
/** How often the tile goes round and up, so that it is about the same size on every type. */
const REPEAT: Record<PieceType, [number, number]> = { shell: [4, 2], fountain: [4, 3], candle: [2, 6], cake: [3, 2], rocket: [3, 1] };
const maps = new Map<string, THREE.CanvasTexture>();
/** The look of wrapping paper number i. Materials are new each time, pictures are shared. */
export function wrapping(i: number, type: PieceType, more: THREE.MeshLambertMaterialParameters = {}): THREE.MeshLambertMaterial {
  const c = tile(i);
  if (!c) return new THREE.MeshLambertMaterial({ color: WRAPS[i], ...more });
  let map = maps.get(i + type);
  if (!map) {
    maps.set(i + type, (map = new THREE.CanvasTexture(c)));
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(...REPEAT[type]);
    map.anisotropy = 4;
  }
  return new THREE.MeshLambertMaterial({ map, ...more });
}
