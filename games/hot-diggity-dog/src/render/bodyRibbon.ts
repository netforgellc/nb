/**
 * Geometry for the dog's body: one continuous ribbon along the spine.
 *
 * Pure math, so the shape can be tested without a renderer. Every cross-section is two vertices,
 * left and right of the spine, textured across with a sausage strip (outline, shading, topping)
 * that repeats along the length.
 */

/** Cross-sections per pair of spine points. Two keeps a thick dog's tight turns round. */
const SUBDIVISIONS = 2;
/** The strip art is 4 times as long as it is wide. */
const STRIP_ASPECT = 4;

export interface Ribbon {
  /** Cross-sections the buffers can hold. */
  capacity: number;
  /** Left and right xy per cross-section. */
  positions: Float32Array;
  uvs: Float32Array;
  indices: Uint32Array;
}

export function ribbonSections(spinePoints: number): number {
  return Math.max(0, spinePoints - 1) * SUBDIVISIONS + 1;
}

export function createRibbon(capacity: number): Ribbon {
  const indices = new Uint32Array((capacity - 1) * 6);
  // Tail first, so where a body crosses itself the part nearer the head is on top.
  for (let slice = 0; slice < capacity - 1; slice += 1) {
    const front = (capacity - 2 - slice) * 2;
    indices.set([front, front + 1, front + 2, front + 1, front + 3, front + 2], slice * 6);
  }
  return {
    capacity,
    positions: new Float32Array(capacity * 4),
    uvs: new Float32Array(capacity * 4),
    indices,
  };
}

/** A lump travelling down the body after a bite. */
export interface Gulp {
  /** Distance behind the head. */
  distance: number;
}

const GULP_SIZE = 0.26;

/** Body width multiplier at a distance behind the head. */
export function gulpWidth(gulps: readonly Gulp[], distance: number, radius: number): number {
  let width = 1;
  for (const gulp of gulps) {
    const offset = (distance - gulp.distance) / (radius * 1.2);
    width += GULP_SIZE * Math.exp(-offset * offset);
  }
  return Math.min(width, 1 + GULP_SIZE * 1.5);
}

/**
 * Fill the ribbon from `count` spine points (xy pairs, head first).
 *
 * Unused cross-sections collapse onto the last one, so the buffers never need trimming.
 */
export function fillRibbon(
  ribbon: Ribbon,
  spine: Float32Array,
  count: number,
  radius: number,
  gulps: readonly Gulp[] = [],
): void {
  const { positions, uvs, capacity } = ribbon;
  const sections = Math.min(capacity, ribbonSections(count));

  // Pass 1: smooth centre line, stored temporarily in the left vertex of each section.
  for (let section = 0; section < sections; section += 1) {
    const index = Math.floor(section / SUBDIVISIONS);
    const t = (section % SUBDIVISIONS) / SUBDIVISIONS;
    positions[section * 4] = curve(spine, count, index, t, 0);
    positions[section * 4 + 1] = curve(spine, count, index, t, 1);
  }

  // Pass 2: push the edges out sideways. Centres ahead are still intact; the one behind is
  // about to be overwritten, so carry it along.
  let backX = positions[0] ?? 0;
  let backY = positions[1] ?? 0;
  let distance = 0;
  let dirX = 1;
  let dirY = 0;
  for (let section = 0; section < sections; section += 1) {
    const at = section * 4;
    const x = positions[at] ?? 0;
    const y = positions[at + 1] ?? 0;
    const last = section === sections - 1;
    const nextX = last ? x : (positions[at + 4] ?? x);
    const nextY = last ? y : (positions[at + 5] ?? y);

    const inX = x - backX;
    const inY = y - backY;
    const outX = nextX - x;
    const outY = nextY - y;
    const inLength = Math.sqrt(inX * inX + inY * inY);
    const outLength = Math.sqrt(outX * outX + outY * outY);
    distance += inLength;

    const span = Math.hypot(inX + outX, inY + outY);
    if (span > 1e-4) {
      dirX = (inX + outX) / span;
      dirY = (inY + outY) / span;
    }

    const half = gulps.length === 0 ? radius : radius * gulpWidth(gulps, distance, radius);
    let left = half;
    let right = half;
    if (inLength > 1e-4 && outLength > 1e-4) {
      // On a bend tighter than the body is wide, stop the inner edge at the centre of the
      // bend. Past it the ribbon would fold over itself.
      const turn = Math.atan2(inX * outY - inY * outX, inX * outX + inY * outY);
      const bend = Math.abs(turn) > 1e-4 ? (inLength + outLength) / 2 / Math.abs(turn) : Infinity;
      if (turn > 0) right = Math.min(half, bend);
      else left = Math.min(half, bend);
    }

    positions[at] = x + dirY * left;
    positions[at + 1] = y - dirX * left;
    positions[at + 2] = x - dirY * right;
    positions[at + 3] = y + dirX * right;
    const u = distance / (radius * 2 * STRIP_ASPECT);
    uvs[at] = u;
    uvs[at + 1] = 0;
    uvs[at + 2] = u;
    uvs[at + 3] = 1;
    backX = x;
    backY = y;
  }

  const end = (sections - 1) * 4;
  for (let at = sections * 4; at < capacity * 4; at += 1) {
    positions[at] = positions[end + (at % 4)] ?? 0;
    uvs[at] = uvs[end + (at % 4)] ?? 0;
  }
}

/** Catmull-Rom point on one axis, `t` of the way from spine point `index` to the next. */
function curve(spine: Float32Array, count: number, index: number, t: number, axis: 0 | 1): number {
  const b = spine[index * 2 + axis] ?? 0;
  if (t === 0) return b;
  const a = spine[Math.max(index - 1, 0) * 2 + axis] ?? b;
  const c = spine[Math.min(index + 1, count - 1) * 2 + axis] ?? b;
  const d = spine[Math.min(index + 2, count - 1) * 2 + axis] ?? c;
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
}
