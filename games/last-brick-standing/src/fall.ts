// Falling pieces: boxes that tip, slide and land on things, in the flat plane of play.
import { massOf, type Block, type Chain } from './structure';

export const GRAVITY = 17;
export const HALF = 6.75; // half the width of the field

interface Touch {
  a: Block;
  b: Block | null; // null is a side wall
  nx: number; // from b toward a
  ny: number;
  x: number;
  y: number;
  depth: number;
  push: number;
  rub: number;
  /** What stays the same for the whole step: how hard each side is to move and to turn, and where it is touched. */
  ia: number;
  sa: number;
  ib: number;
  sb: number;
  hard: number; // to push apart
  slow: number; // to rub
}
/** Two things met, at this speed. */
export type Bump = { a: Block; b: Block | null; speed: number; x: number; y: number };

export function corners(b: Block): [number, number][] {
  const c = Math.cos(b.a),
    s = Math.sin(b.a),
    w = b.w / 2,
    h = b.h / 2;
  return [
    [b.x - c * w + s * h, b.y - s * w - c * h],
    [b.x + c * w + s * h, b.y + s * w - c * h],
    [b.x + c * w - s * h, b.y + s * w + c * h],
    [b.x - c * w - s * h, b.y - s * w + c * h],
  ];
}

/** Where two boxes overlap. Tries the four face directions and clips along the one that separates best. */
export function meet(a: Block, b: Block): { nx: number; ny: number; points: [number, number, number][] } | null {
  const reach = (Math.hypot(a.w, a.h) + Math.hypot(b.w, b.h)) / 2;
  const dx = a.x - b.x,
    dy = a.y - b.y;
  if (dx * dx + dy * dy > reach * reach) return null;
  let best = -Infinity,
    face = a,
    nx = 0,
    ny = 0;
  for (const f of [b, a])
    for (const turned of [0, 1]) {
      const c = Math.cos(f.a + (turned * Math.PI) / 2),
        s = Math.sin(f.a + (turned * Math.PI) / 2);
      const half = (q: Block) => {
        const u = Math.abs(Math.cos(q.a) * c + Math.sin(q.a) * s),
          v = Math.abs(-Math.sin(q.a) * c + Math.cos(q.a) * s);
        return (q.w * u + q.h * v) / 2;
      };
      const d = dx * c + dy * s,
        gap = Math.abs(d) - half(a) - half(b);
      if (gap > 0) return null;
      if (gap > best + 0.005) {
        best = gap;
        face = f;
        const g = d < 0 ? -1 : 1;
        nx = c * g;
        ny = s * g;
      }
    }
  const other = face === a ? b : a,
    sign = face === a ? -1 : 1, // the face looks toward the other box
    fx = nx * sign,
    fy = ny * sign;
  // The other box's edge that looks back at the face
  const p = corners(other);
  let edge = 0,
    least = Infinity;
  for (let i = 0; i < 4; i++) {
    const q = p[(i + 1) % 4],
      ex = q[1] - p[i][1],
      ey = p[i][0] - q[0],
      d = (ex * fx + ey * fy) / Math.hypot(ex, ey);
    if (d < least) {
      least = d;
      edge = i;
    }
  }
  const along = Math.abs(Math.cos(face.a) * fx + Math.sin(face.a) * fy) > 0.7,
    side = (along ? face.h : face.w) / 2,
    deep = (along ? face.w : face.h) / 2,
    tx = -fy,
    ty = fx;
  let ends = [p[edge], p[(edge + 1) % 4]];
  for (const g of [1, -1]) {
    const d = ends.map((e) => side - g * ((e[0] - face.x) * tx + (e[1] - face.y) * ty));
    if (d[0] < 0 && d[1] < 0) return null;
    const cut = d[0] * d[1] < 0 ? d[0] / (d[0] - d[1]) : 0;
    const mid: [number, number] = [ends[0][0] + (ends[1][0] - ends[0][0]) * cut, ends[0][1] + (ends[1][1] - ends[0][1]) * cut];
    ends = [d[0] < 0 ? mid : ends[0], d[1] < 0 ? mid : ends[1]];
  }
  const points: [number, number, number][] = [];
  for (const e of ends) {
    const depth = deep - ((e[0] - face.x) * fx + (e[1] - face.y) * fy);
    if (depth > 0) points.push([e[0], e[1], depth]);
  }
  return points.length ? { nx, ny, points } : null;
}

/** Move everything that falls by one small step. Returns what bumped into what. */
export function stepFalling(blocks: Block[], chains: Chain[], dt: number): Bump[] {
  const falling = blocks.filter((b) => b.state === 'fall');
  if (!falling.length) return [];
  const bumps: Bump[] = [];
  for (const b of falling) b.vy -= GRAVITY * dt;

  const touches: Touch[] = [];
  const speedAt = (b: Block | null, x: number, y: number): [number, number] =>
    b && b.state === 'fall' ? [b.vx - b.va * (y - b.y), b.vy + b.va * (x - b.x)] : [0, 0];
  const touch = (a: Block, b: Block | null, nx: number, ny: number, points: [number, number, number][]) => {
    let hard = 0,
      at = points[0];
    for (const q of points) {
      const [ax, ay] = speedAt(a, q[0], q[1]),
        [bx, by] = speedAt(b, q[0], q[1]),
        v = -((ax - bx) * nx + (ay - by) * ny);
      if (v > hard) {
        hard = v;
        at = q;
      }
      touches.push({ a, b, nx, ny, x: q[0], y: q[1], depth: q[2], push: 0, rub: 0, ia: 0, sa: 0, ib: 0, sb: 0, hard: 0, slow: 0 });
    }
    if (hard > 1.5) bumps.push({ a, b, speed: hard, x: at[0], y: at[1] });
  };
  const near = blocks.filter((b) => b.state !== 'gone'),
    reach = new Map(near.map((b) => [b, Math.hypot(b.w, b.h) / 2]));
  for (let i = 0; i < falling.length; i++) {
    const a = falling[i],
      far = reach.get(a)!;
    if (Math.abs(a.x) + far > HALF)
      for (const g of [1, -1]) {
        const over = corners(a)
          .map((c): [number, number, number] => [c[0], c[1], g * -c[0] - HALF])
          .filter((c) => c[2] > 0);
        if (over.length) touch(a, null, g, 0, over);
      }
    for (const b of near) {
      const r = far + reach.get(b)!;
      if (Math.abs(a.x - b.x) > r || Math.abs(a.y - b.y) > r) continue;
      if (b === a || (b.state === 'fall' && b.id < a.id)) continue;
      // A cannonball flies in front of the building it comes from
      if ((a.part === 'shot' || a.part === 'icicle' || a.part === 'maul') && b.state === 'up') continue;
      const m = meet(a, b);
      // A hammer goes straight through whatever stands below it, a little slower each time
      if (m && a.part === 'hammer' && b.state === 'up' && b.kind !== 'ledge') {
        if (-a.vy > 1.5) bumps.push({ a, b, speed: -a.vy, x: b.x, y: b.y + b.h / 2 });
        a.vy *= 0.94;
        continue;
      }
      if (m) touch(a, b, m.nx, m.ny, m.points);
    }
  }

  const inv = (b: Block | null) => (b && b.state === 'fall' ? 1 / massOf(b) : 0);
  const spin = (b: Block | null) => (b && b.state === 'fall' ? 12 / (massOf(b) * (b.w * b.w + b.h * b.h)) : 0);
  const shove = (b: Block | null, x: number, y: number, px: number, py: number) => {
    if (!b || b.state !== 'fall') return;
    b.vx += px * inv(b);
    b.vy += py * inv(b);
    b.va += ((x - b.x) * py - (y - b.y) * px) * spin(b);
  };
  for (const t of touches) {
    const { a, b, nx, ny } = t,
      ra = (t.x - a.x) * ny - (t.y - a.y) * nx,
      rb = b ? (t.x - b.x) * ny - (t.y - b.y) * nx : 0,
      ua = (t.x - a.x) * nx + (t.y - a.y) * ny,
      ub = b ? (t.x - b.x) * nx + (t.y - b.y) * ny : 0;
    t.ia = inv(a);
    t.sa = spin(a);
    t.ib = inv(b);
    t.sb = spin(b);
    t.hard = t.ia + t.sa * ra * ra + (t.ib + t.sb * rb * rb);
    t.slow = t.ia + t.sa * ua * ua + (t.ib + t.sb * ub * ub);
  }
  /** Push a touch apart, or rub it: opposite ways for the two sides. */
  const both = (t: Touch, px: number, py: number) => {
    const { a, b } = t;
    a.vx += px * t.ia;
    a.vy += py * t.ia;
    a.va += ((t.x - a.x) * py - (t.y - a.y) * px) * t.sa;
    if (!b || !t.ib) return;
    b.vx -= px * t.ib;
    b.vy -= py * t.ib;
    b.va -= ((t.x - b.x) * py - (t.y - b.y) * px) * t.sb;
  };
  const held = chains.filter((c) => c.state === 'up' && c.block.state === 'fall');
  for (let round = 0; round < 8; round++) {
    for (const t of touches) {
      const { a, b, nx, ny } = t,
        moves = b && t.ib > 0,
        vx = a.vx - a.va * (t.y - a.y) - (moves ? b.vx - b.va * (t.y - b.y) : 0),
        vy = a.vy + a.va * (t.x - a.x) - (moves ? b.vy + b.va * (t.x - b.x) : 0);
      const push = Math.max(0, t.push + (-(vx * nx + vy * ny) + Math.min(3, (0.15 / dt) * Math.max(0, t.depth - 0.01))) / t.hard);
      const d = push - t.push;
      t.push = push;
      both(t, nx * d, ny * d);
      const tx = -ny,
        ty = nx,
        grip = (a.kind === 'ice' || b?.kind === 'ice' ? 0.05 : 0.45) * t.push,
        rub = Math.max(-grip, Math.min(grip, t.rub - (vx * tx + vy * ty) / t.slow));
      const e = rub - t.rub;
      t.rub = rub;
      both(t, tx * e, ty * e);
    }
    // A chain that still holds lets its block swing, but not get further away
    for (const c of held) {
      const [x, y] = hook(c),
        dx = x - c.x,
        dy = y - c.y,
        far = Math.hypot(dx, dy);
      if (far < c.length) continue;
      const nx = dx / far,
        ny = dy / far,
        b = c.block,
        r = (x - b.x) * ny - (y - b.y) * nx,
        [vx, vy] = speedAt(b, x, y),
        v = vx * nx + vy * ny + Math.min(3, (0.2 / dt) * (far - c.length));
      if (v > 0) shove(b, x, y, (-nx * v) / (inv(b) + spin(b) * r * r), (-ny * v) / (inv(b) + spin(b) * r * r));
    }
  }
  for (const b of falling) {
    b.va = Math.max(-9, Math.min(9, b.va * (1 - 0.3 * dt)));
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.a += b.va * dt;
    b.fell += dt;
    b.still = Math.hypot(b.vx, b.vy) < 0.6 && Math.abs(b.va) < 0.6 ? b.still + dt : 0;
  }
  return bumps;
}

/** Where a chain is fixed to its block right now. */
export function hook(c: Chain): [number, number] {
  const b = c.block,
    k = Math.cos(b.a),
    s = Math.sin(b.a);
  return [b.x + k * c.lx - s * c.ly, b.y + s * c.lx + k * c.ly];
}
