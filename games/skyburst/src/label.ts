// The paper label on the outside of whatever is on the bench. There is only one bench, so there is only one label.
import * as THREE from 'three';
import type { Piece } from './pieces';
import { titleOf } from './postcard';

const TYPES = { shell: 'AERIAL SHELL', fountain: 'FOUNTAIN', candle: 'ROMAN CANDLE', cake: 'CAKE', rocket: 'STICK ROCKET' };
let canvas: HTMLCanvasElement | null = null;
let map: THREE.CanvasTexture;
let shown = '';
/** The label as a material, twice as wide as it is high. */
export function labelled(p: Piece): THREE.MeshLambertMaterial {
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
  }
  const name = titleOf(p);
  if (name + p.type !== shown) {
    shown = name + p.type;
    const g = canvas.getContext('2d')!;
    g.fillStyle = '#efe0b8';
    g.fillRect(0, 0, 512, 256);
    g.strokeStyle = '#a3211b';
    g.lineWidth = 10;
    g.strokeRect(14, 14, 484, 228);
    g.lineWidth = 3;
    g.strokeRect(27, 27, 458, 202);
    g.textAlign = 'center';
    g.fillStyle = '#a3211b';
    g.font = '800 30px Georgia, serif';
    g.fillText(TYPES[p.type], 256, 70);
    // One line if it fits, two if it does not
    g.fillStyle = '#2c1a0e';
    const font = (size: number) => (g.font = `800 ${size}px Georgia, serif`);
    const words = name.split(' ');
    font(58);
    let lines = [name];
    if (words.length > 1 && g.measureText(name).width > 430) {
      const cuts = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')]);
      const wide = (l: string[]) => Math.max(...l.map((x) => g.measureText(x).width));
      lines = cuts.sort((a, b) => wide(a) - wide(b))[0];
    }
    const most = Math.max(...lines.map((x) => g.measureText(x).width));
    const size = Math.min(lines.length > 1 ? 50 : 58, (58 * 430) / most);
    font(size);
    lines.forEach((l, i) => g.fillText(l, 256, 142 + size * 0.3 + (i - (lines.length - 1) / 2) * size * 1.05));
    g.fillStyle = '#6b4a28';
    g.font = 'italic 24px Georgia, serif';
    g.fillText('Light fuse. Get away.', 256, 214);
    map.needsUpdate = true;
  }
  // Darker than real paper, or the lamp over the bench makes it glow too much to read
  return new THREE.MeshLambertMaterial({ map, color: 0x9a9a9a });
}
/** A label bent round an upright tube, on the side facing away from the player. */
export const roundTube = (radius: number, high: number) => {
  const turn = Math.min(2.4, (high * 2) / radius);
  return new THREE.CylinderGeometry(radius, radius, (turn * radius) / 2, 24, 1, true, -turn / 2, turn);
};
/** The same on a ball. */
export const roundBall = (radius: number, high: number) => {
  const [across, up] = [(high * 2) / radius, high / radius];
  return new THREE.SphereGeometry(radius, 24, 12, (Math.PI - across) / 2, across, (Math.PI - up) / 2, up);
};
