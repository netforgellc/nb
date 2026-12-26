// The picture you send: a photo of the burst on a postcard made of the firework's own wrapping paper.
import { describePiece, type Piece } from './pieces';
import { portrait } from './portrait';
import { WRAPS } from './recipe';
import { tile } from './wraps';

const W = 1080;
const H = 1350;
/** What people see it called. One that was never launched is named after what it does. */
export const titleOf = (p: Piece) => (p.name === 'Untested' ? describePiece(p) : p.name);
/** Cut a square out of the game's picture, round x, y (0 to 1). Call it right after drawing a frame, or the picture is gone. */
export function photograph(view: HTMLCanvasElement, x = 0.5, y = 0.5, size = 1): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 960;
  const s = Math.min(view.width, view.height) * size;
  const from = (long: number, k: number) => Math.min(long - s, Math.max(0, long * k - s / 2));
  c.getContext('2d')!.drawImage(view, from(view.width, x), from(view.height, y), s, s, 0, 0, 960, 960);
  return c;
}
export function postcard(p: Piece, photo?: HTMLCanvasElement): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#' + WRAPS[p.wrap].toString(16).padStart(6, '0');
  g.fillRect(0, 0, W, H);
  const paper = tile(p.wrap);
  if (paper) {
    g.fillStyle = g.createPattern(paper, 'repeat')!;
    g.fillRect(0, 0, W, H);
  }
  g.fillStyle = '#f0dfba';
  g.fillRect(36, 36, W - 72, H - 72);
  g.drawImage(photo ?? portrait(p, 960), 60, 60, 960, 960);
  g.strokeStyle = '#3a2413';
  g.lineWidth = 4;
  g.strokeRect(60, 60, 960, 960);
  const line = (text: string, y: number, size: number, ink: string, style: string) => {
    g.font = `${style} ${size}px Georgia, serif`;
    const wide = g.measureText(text).width;
    if (wide > 920) g.font = `${style} ${(size * 920) / wide}px Georgia, serif`;
    g.fillStyle = ink;
    g.fillText(text, W / 2, y);
  };
  g.textAlign = 'center';
  const name = titleOf(p);
  const what = describePiece(p);
  line(name, 1126, 88, '#3a2413', '800');
  if (what !== name) line(what, 1186, 42, '#6b4a28', 'italic');
  line('SKYBURST', 1258, 44, '#a3211b', '800');
  line('Build it, light it, and run!', 1296, 28, '#6b4a28', 'italic');
  return c;
}
export const toFile = (c: HTMLCanvasElement, name: string) =>
  new Promise<File | null>((done) => c.toBlob((b) => done(b && new File([b], `${fileName(name)}.jpg`, { type: 'image/jpeg' })), 'image/jpeg', 0.9));
export const fileName = (name: string) =>
  name
    .normalize('NFKD')
    .replace(/[^\w]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase() || 'firework';
