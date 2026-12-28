// The path something has driven, so that a line or a body can follow it exactly, also through edges and wrap tears.
import type { Point } from './board';

const CRUMB = 0.1;
/** `jump` if it got here from somewhere else at once. */
type Crumb = Point & { jump?: boolean };

export class Trail {
  /** Oldest first, one point every CRUMB. */
  private points: Crumb[] = [];

  /** Starts with a straight path coming from (dx, dy). */
  constructor(at: Point, dx: number, dy: number) {
    for (let i = 1200; i >= 0; i--) this.points.push({ x: at.x + dx * i * CRUMB, y: at.y + dy * i * CRUMB });
  }

  go(to: Point, jump = false): void {
    if (jump) this.points.push({ x: to.x, y: to.y, jump: true });
    for (;;) {
      const last = this.points[this.points.length - 1];
      const d = Math.hypot(to.x - last.x, to.y - last.y);
      if (d < CRUMB) break;
      this.points.push({ x: last.x + ((to.x - last.x) / d) * CRUMB, y: last.y + ((to.y - last.y) / d) * CRUMB });
    }
    if (this.points.length > 3000) this.points.splice(0, 1500);
  }

  /** The place on the path this far back. */
  behind(d: number): Point {
    const at = this.points.length - 1 - d / CRUMB;
    const i = Math.max(0, Math.floor(at));
    const a = this.points[i];
    const b = this.points[Math.min(this.points.length - 1, i + 1)];
    const k = Math.max(0, at) - i;
    if (b.jump) return k < 0.5 ? { x: a.x, y: a.y } : { x: b.x, y: b.y };
    return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
  }
}
