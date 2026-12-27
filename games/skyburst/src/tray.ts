// The round tray for placing stars by hand. It covers the picture on the bench while it is open.
import { COLORS } from './recipe';
import { line, MID, near, put, take, type Spot } from './spots';

/** The rim, as a share of the tray's radius. */
const FELT = 0.88;
const css = (hex: number) => '#' + hex.toString(16).padStart(6, '0');

export class Tray {
  readonly canvas = document.querySelector<HTMLCanvasElement>('#tray canvas')!;
  color = 0;
  mirror = false;
  /** Star size, 0 to 2. */
  size = 1;
  /** Asked before every touch. Return false to ignore it. */
  ready: () => boolean = () => true;
  /** A star was placed or taken, or a line is finished. */
  changed: (list: Spot[]) => void = () => {};
  private list: Spot[] = [];
  private drag: { id: number; at: [number, number]; x: number; y: number; on: number; moved: boolean } | null = null;
  /** For arrow keys. Hidden until they are used. */
  private cursor: [number, number] = [MID, MID];
  private keys = false;
  private drawn = '';

  constructor() {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => {
      if (this.drag || e.button || !this.ready()) return;
      e.preventDefault();
      c.focus({ preventScroll: true });
      this.keys = false;
      const at = this.where(e);
      if (Math.hypot(at[0] - MID, at[1] - MID) > MID / FELT) return;
      c.setPointerCapture(e.pointerId);
      const on = near(this.list, ...at);
      this.drag = { id: e.pointerId, at, x: e.clientX, y: e.clientY, on, moved: false };
      // A new star appears at once. One that is there waits, because this may be the start of a line.
      if (on < 0) this.list = put(this.list, ...at, this.color, this.mirror);
    });
    c.addEventListener('pointermove', (e) => {
      const d = this.drag;
      if (d?.id !== e.pointerId) return;
      if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 8) return;
      d.moved = true;
      const at = this.where(e);
      this.list = line(this.list, d.at, at, this.color, this.mirror);
      d.at = at;
    });
    const up = (e: PointerEvent) => {
      const d = this.drag;
      if (d?.id !== e.pointerId) return;
      this.drag = null;
      if (!d.moved && d.on >= 0 && e.type === 'pointerup') this.list = take(this.list, d.on, this.mirror);
      this.changed(this.list);
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
  }
  /** Show this picture, unless a line is being drawn right now. */
  show(list: Spot[]): void {
    if (!this.drag) this.list = list;
  }
  drop(): void {
    this.drag = null;
    this.keys = false;
    this.cursor = [MID, MID];
  }
  private where(e: PointerEvent): [number, number] {
    const r = this.canvas.getBoundingClientRect();
    const k = (MID * 2) / (r.width * FELT);
    return [MID + (e.clientX - r.left - r.width / 2) * k, MID - (e.clientY - r.top - r.height / 2) * k];
  }
  /** Arrow keys. False when that would leave the tray. */
  nudge(dx: number, dy: number): boolean {
    if (!this.keys) return (this.keys = true);
    const [x, y] = [this.cursor[0] + dx * 3, this.cursor[1] - dy * 3];
    if (Math.hypot(x - MID, y - MID) > MID) return false;
    this.cursor = [x, y];
    return true;
  }
  press(): void {
    if (!this.ready()) return;
    this.keys = true;
    const on = near(this.list, ...this.cursor, 1.6);
    this.list = on >= 0 ? take(this.list, on, this.mirror) : put(this.list, ...this.cursor, this.color, this.mirror);
    this.changed(this.list);
  }

  /** Call every frame. It only draws when something is different. */
  render(): void {
    const c = this.canvas;
    const px = Math.round(c.clientWidth * Math.min(2, devicePixelRatio));
    if (!px) return;
    const cursor = this.keys && document.activeElement === c ? this.cursor : null;
    const now = JSON.stringify([px, this.list, this.mirror, this.size, cursor, cursor && this.color]);
    if (now === this.drawn) return;
    this.drawn = now;
    if (c.width !== px) c.width = c.height = px;
    const g = c.getContext('2d')!;
    const R = px / 2;
    const u = (R * FELT) / MID;
    g.clearRect(0, 0, px, px);
    const disc = (r: number, fill: string | CanvasGradient) => {
      g.fillStyle = fill;
      g.beginPath();
      g.arc(R, R, r, 0, 7);
      g.fill();
    };
    const wood = g.createLinearGradient(0, 0, px, px);
    wood.addColorStop(0, '#c98f52');
    wood.addColorStop(0.5, '#8a5a30');
    wood.addColorStop(1, '#5f3b1d');
    disc(R - 1, wood);
    disc(R * 0.945, '#4a2d16');
    const felt = g.createRadialGradient(R, R * 0.8, 0, R, R, R * 0.93);
    felt.addColorStop(0, '#26305c');
    felt.addColorStop(1, '#121731');
    disc(R * 0.93, felt);
    // Faint rings and a cross, to help you find the middle
    g.strokeStyle = '#ffffff1f';
    g.lineWidth = Math.max(1, px / 500);
    for (const r of [1 / 3, 2 / 3, 1]) {
      g.beginPath();
      g.arc(R, R, r * MID * u, 0, 7);
      g.stroke();
    }
    g.beginPath();
    g.moveTo(R - MID * u, R);
    g.lineTo(R + MID * u, R);
    g.moveTo(R, R - MID * u);
    g.lineTo(R, R + MID * u);
    g.stroke();
    if (this.mirror) {
      g.strokeStyle = '#ffc64a';
      g.lineWidth = px / 250;
      g.setLineDash([px / 60, px / 80]);
      g.beginPath();
      g.moveTo(R, R - MID * u);
      g.lineTo(R, R + MID * u);
      g.stroke();
      g.setLineDash([]);
    }
    const star = [1.05, 1.35, 1.75][this.size] * u;
    for (const [sx, sy, color] of this.list) {
      const [x, y] = [R + (sx - MID) * u, R - (sy - MID) * u];
      const hex = css(COLORS[color].hex);
      const glow = g.createRadialGradient(x, y, 0, x, y, star * 2.1);
      glow.addColorStop(0, hex + '70');
      glow.addColorStop(1, hex + '00');
      g.fillStyle = glow;
      g.fillRect(x - star * 2.1, y - star * 2.1, star * 4.2, star * 4.2);
      const ball = g.createRadialGradient(x - star * 0.35, y - star * 0.4, star * 0.05, x, y, star);
      ball.addColorStop(0, '#ffffff');
      ball.addColorStop(0.35, hex);
      ball.addColorStop(1, hex);
      g.fillStyle = ball;
      g.beginPath();
      g.arc(x, y, star, 0, 7);
      g.fill();
    }
    if (!cursor) return;
    g.strokeStyle = '#fff';
    g.lineWidth = px / 200;
    g.beginPath();
    g.arc(R + (cursor[0] - MID) * u, R - (cursor[1] - MID) * u, 2.2 * u, 0, 7);
    g.stroke();
    g.strokeStyle = css(COLORS[this.color].hex);
    g.beginPath();
    g.arc(R + (cursor[0] - MID) * u, R - (cursor[1] - MID) * u, 1.6 * u, 0, 7);
    g.stroke();
  }
}
