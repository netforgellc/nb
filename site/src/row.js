// The sums behind the handheld's sliding row and the living room's drawer. No page in here, so it can be tested.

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

// ---------- the living room ----------
/** How many of the newest games stand on the rack. The drawer holds all of them. */
export const RACK = 7;
/** The desk only has a drawer once the rack can't hold every game. */
export const hasDrawer = (count) => count > RACK;
/** Rows in the drawer. There is always a spare one, or some space, so it looks ready for more. */
export const drawerRows = (count) => Math.max(2, Math.ceil(count / RACK));
/** Column and row of a game in the drawer. Newest at the back left, which is the top left on screen. */
export const drawerSpot = (i) => ({ column: i % RACK, row: Math.floor(i / RACK) });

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
