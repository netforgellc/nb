// The board: where the hoppers and the electronic parts stand. Made from a seed, with no drawing code.

/** Half the width and height of the board. x runs right, y runs down the screen. */
export const HALF_W = 32;
export const HALF_H = 24;
/** The narrowest gap between two solid things. The robot is 1.4 wide. */
export const GAP = 3;
export const PAD_R = 2;

export interface Point { x: number; y: number }
/** Something solid: a box with half sizes, or a round part with r. */
export interface Part extends Point { kind: 'chip' | 'resistor' | 'capacitor' | 'hopper'; hw: number; hh: number; r?: number }
/** x and y are the middle of the pad you drive onto. The hopper itself stands just above it. */
export interface Hopper extends Point { body: Part }
export interface Board { parts: Part[]; hoppers: Hopper[]; start: Point }

export type Rng = () => number;
export function rngFrom(seed: number): Rng {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeBoard(rng: Rng): Board {
  const jitter = (v: number) => (rng() * 2 - 1) * v;
  const spots: [number, number][] = [[0, -3], [-22, -13], [22, -13], [-22, 15], [22, 15]];
  const hoppers = spots.map(([x, y]) => {
    x += jitter(3);
    y += jitter(2);
    return { x, y, body: { kind: 'hopper' as const, x, y: y - 3, hw: 1.6, hh: 1.1 } };
  });
  const start = { x: hoppers[0].x, y: hoppers[0].y + 10 };
  const parts: Part[] = hoppers.map((h) => h.body);
  for (let tries = 0; tries < 400 && parts.length < 5 + 24; tries++) {
    const roll = rng();
    let p: Part;
    if (roll < 0.4) p = { kind: 'chip', x: 0, y: 0, hw: 1.2 + rng() * 1.6, hh: 1 + rng() };
    else if (roll < 0.7) p = { kind: 'capacitor', x: 0, y: 0, hw: 0.9, hh: 0.9, r: 0.9 };
    else p = rng() < 0.5 ? { kind: 'resistor', x: 0, y: 0, hw: 1.7, hh: 0.5 } : { kind: 'resistor', x: 0, y: 0, hw: 0.5, hh: 1.7 };
    p.x = jitter(HALF_W - p.hw - GAP);
    p.y = jitter(HALF_H - p.hh - GAP);
    const free = (q: Point, r: number) => Math.abs(q.x - p.x) > p.hw + r || Math.abs(q.y - p.y) > p.hh + r;
    // Room for the robot, and for the game's name printed below it
    const title = Math.abs(p.x - start.x) < p.hw + 10 && Math.abs(p.y - start.y - 4.8) < p.hh + 1.8;
    if (title || !free(start, 3.5) || hoppers.some((h) => !free(h, PAD_R + 2))) continue;
    if (parts.some((q) => Math.abs(q.x - p.x) < p.hw + q.hw + GAP && Math.abs(q.y - p.y) < p.hh + q.hh + GAP)) continue;
    parts.push(p);
  }
  return { parts, hoppers, start };
}

/** Moves a circle out of the parts, and of the walls unless they are down. True if it touched something. */
export function pushOut(board: Board, c: Point, r: number, walls = true): boolean {
  let hit = false;
  for (const p of board.parts) {
    const dx = c.x - p.x;
    const dy = c.y - p.y;
    if (Math.abs(dx) > p.hw + r || Math.abs(dy) > p.hh + r) continue;
    // The nearest point of the part, then straight away from it.
    const nx = p.r ? 0 : Math.max(-p.hw, Math.min(p.hw, dx));
    const ny = p.r ? 0 : Math.max(-p.hh, Math.min(p.hh, dy));
    const reach = r + (p.r ?? 0);
    const ox = dx - nx;
    const oy = dy - ny;
    const d = Math.hypot(ox, oy);
    if (d >= reach) continue;
    hit = true;
    if (d > 1e-6) {
      c.x = p.x + nx + (ox / d) * reach;
      c.y = p.y + ny + (oy / d) * reach;
    } else if (p.hw - Math.abs(dx) < p.hh - Math.abs(dy)) c.x = p.x + Math.sign(dx || 1) * (p.hw + r);
    else c.y = p.y + Math.sign(dy || 1) * (p.hh + r);
  }
  if (!walls) return hit;
  const [x, y] = [c.x, c.y];
  c.x = Math.max(r - HALF_W, Math.min(HALF_W - r, x));
  c.y = Math.max(r - HALF_H, Math.min(HALF_H - r, y));
  return hit || c.x !== x || c.y !== y;
}

/** The same place, brought back onto the board from beyond an edge. */
export const wrapX = (x: number) => x - HALF_W * 2 * Math.round(x / (HALF_W * 2));
export const wrapY = (y: number) => y - HALF_H * 2 * Math.round(y / (HALF_H * 2));

/** True if nothing solid stands between two points. `b` may lie beyond an edge. */
export function clearLine(board: Board, a: Point, b: Point): boolean {
  const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.4);
  for (let i = 1; i < n; i++) {
    const x = wrapX(a.x + ((b.x - a.x) * i) / n);
    const y = wrapY(a.y + ((b.y - a.y) * i) / n);
    if (board.parts.some((p) => (p.r ? Math.hypot(x - p.x, y - p.y) < p.r : Math.abs(x - p.x) < p.hw && Math.abs(y - p.y) < p.hh))) return false;
  }
  return true;
}
