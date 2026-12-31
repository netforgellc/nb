// In the street he follows the mouse, and the card of a door has a button to click. So he waits while the mouse is on
// the card or on its way there. Otherwise he would walk off, and the card with him.

export interface Box { left: number; top: number; right: number; bottom: number }
/** How far back to look for the way the mouse is going, and how long it may rest before he follows it again, in seconds. */
const LOOK = 0.12;
const REST = 0.3;
/** Room round the card, in pixels. */
const EDGE = 14;

export class Doorstep {
  private trail: { x: number; y: number; t: number }[] = [];
  private headed = -1e9;

  /** Call every frame with the time in seconds. `card` is null while there is none. */
  waits(x: number, y: number, t: number, card: Box | null): boolean {
    this.trail.push({ x, y, t });
    while (this.trail.length > 2 && this.trail[1]!.t <= t - LOOK) this.trail.shift();
    if (!card) return false;
    const box = { left: card.left - EDGE, top: card.top - EDGE, right: card.right + EDGE, bottom: card.bottom + EDGE };
    if (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) return true;
    const from = this.trail[0]!, dx = x - from.x, dy = y - from.y;
    if (Math.hypot(dx, dy) > 3) this.headed = meets(x, y, dx, dy, box) ? t : -1e9;
    return t - this.headed < REST;
  }
}
/** Does the line from here in this direction run into the box? */
function meets(x: number, y: number, dx: number, dy: number, b: Box): boolean {
  let near = 0, far = Infinity;
  for (const [p, d, low, high] of [[x, dx, b.left, b.right], [y, dy, b.top, b.bottom]] as const) {
    if (Math.abs(d) < 1e-6) { if (p < low || p > high) return false; continue; }
    const one = (low - p) / d, two = (high - p) / d;
    near = Math.max(near, Math.min(one, two));
    far = Math.min(far, Math.max(one, two));
  }
  return near <= far;
}
