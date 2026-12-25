/**
 * Head-position history as a ring of points, sampled at a fixed arc distance.
 *
 * Segment `i` sits at arc length `(i + 1) * spacing` behind the head, so body spacing is
 * independent of frame rate and speed. Points are only stored once the head has travelled
 * `sampleDistance`, which keeps the ring short; sampling interpolates between stored points
 * so the body stays smooth at any spacing.
 */
export class PathBuffer {
  readonly capacity: number;

  private readonly xs: Float32Array;
  private readonly ys: Float32Array;
  /** Index of the most recently stored point, or -1 when empty. */
  private newest = -1;
  private stored = 0;
  private pending = 0;
  private lastX = 0;
  private lastY = 0;

  constructor(capacity: number) {
    if (capacity < 2) throw new Error(`PathBuffer needs capacity >= 2, got ${capacity}`);
    this.capacity = capacity;
    this.xs = new Float32Array(capacity);
    this.ys = new Float32Array(capacity);
  }

  get pointCount(): number {
    return this.stored;
  }

  /** Drop all history and re-anchor at a position. */
  reset(x: number, y: number): void {
    this.newest = 0;
    this.stored = 1;
    this.pending = 0;
    this.lastX = x;
    this.lastY = y;
    this.xs[0] = x;
    this.ys[0] = y;
  }

  /**
   * Record head travel. Stores a point once accumulated travel reaches `sampleDistance`.
   * Returns true when a point was stored.
   */
  push(x: number, y: number, sampleDistance: number): boolean {
    if (this.stored === 0) {
      this.reset(x, y);
      return true;
    }
    const dx = x - this.lastX;
    const dy = y - this.lastY;
    this.pending += Math.sqrt(dx * dx + dy * dy);
    this.lastX = x;
    this.lastY = y;
    if (this.pending < sampleDistance) return false;

    this.pending = 0;
    this.newest = (this.newest + 1) % this.capacity;
    this.xs[this.newest] = x;
    this.ys[this.newest] = y;
    if (this.stored < this.capacity) this.stored += 1;
    return true;
  }

  /**
   * Fill `out` with `count` xy pairs spaced `spacing` apart, walking back from the head.
   * When history runs short the remaining segments pin to the oldest point, so a young dog
   * stacks its tail instead of teleporting it.
   */
  sampleSegments(
    headX: number,
    headY: number,
    spacing: number,
    count: number,
    out: Float32Array,
  ): void {
    if (count <= 0) return;
    if (spacing <= 0) throw new Error(`Segment spacing must be positive, got ${spacing}`);

    let written = 0;
    let target = spacing;
    let travelled = 0;
    let px = headX;
    let py = headY;

    for (let n = 0; n < this.stored && written < count; n += 1) {
      const index = (this.newest - n + this.capacity) % this.capacity;
      const qx = this.xs[index] ?? px;
      const qy = this.ys[index] ?? py;
      const segment = Math.sqrt((qx - px) * (qx - px) + (qy - py) * (qy - py));

      while (written < count && travelled + segment >= target) {
        const t = segment === 0 ? 0 : (target - travelled) / segment;
        out[written * 2] = px + (qx - px) * t;
        out[written * 2 + 1] = py + (qy - py) * t;
        written += 1;
        target += spacing;
      }

      travelled += segment;
      px = qx;
      py = qy;
    }

    while (written < count) {
      out[written * 2] = px;
      out[written * 2 + 1] = py;
      written += 1;
    }
  }
}
