// The sums behind the handheld's sliding row and the living room's carry case. No page in here, so it can be tested.

/**
 * How wide to make the cartridges. If they all fit, as wide as wanted. If not, a little narrower or
 * wider, so that the last one on screen is cut about in half. That shows there are more to swipe to.
 * `room` is the width from the first cartridge's left edge to the edge of the screen.
 */
export function cartWidth(want, gap, room, count) {
  if (count * (want + gap) - gap <= room) return want;
  const showing = (room + gap) / (want + gap);
  const part = showing % 1;
  if (part >= 0.35 && part <= 0.65) return want;
  return (room + gap) / (Math.floor(showing) + 0.5) - gap;
}

/** Where the row comes to rest: a cartridge at the left edge, or the very end. */
export function restAt(x, step, max) {
  if (x >= max - step / 2) return max;
  return Math.max(0, Math.min(max, Math.round(x / step) * step));
}

/** Pulling past either end gets harder and harder. */
export function stretch(x, max) {
  const past = x < 0 ? x : x > max ? x - max : 0;
  return x - past + (past * 60) / (60 + Math.abs(past));
}

// ---------- the living room ----------
/** How many of the newest games stand on the rack. */
export const RACK = 7;
/** The carry case, with every game in it, arrives once the rack can't hold them all. */
export const hasCase = (count) => count > RACK;
/** Cartridges in the case, counted with both halves open side by side. */
export const CASE = { ACROSS: 6, ROWS: 4 };
/** Where a game lies in the case. Newest at the top left. */
export const caseSpot = (i) => ({ column: i % CASE.ACROSS, row: Math.floor(i / CASE.ACROSS) });
