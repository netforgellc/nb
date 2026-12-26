// Stars placed by hand on the round tray. A spot is [across, up, color] on a 63 by 63 grid, so that a whole picture
// stays small enough for a link. No drawing in here, so it can all be tested.

export type Spot = [x: number, y: number, color: number];
/** The middle of the tray, and how far it is from there to the rim. */
export const MID = 31;
/** How far apart the stars of a drawn line are. */
export const GAP = 3;
/** Pointing this close to a star means that star. */
export const TOUCH = 2.2;
export const MOST_SPOTS = 120;

const round = (x: number, y: number): [number, number] => {
  const near: [number, number] = [Math.round(x), Math.round(y)];
  if (inside(...near)) return near;
  // Off the rim: back to the edge, rounding towards the middle
  const k = Math.min(1, MID / Math.hypot(x - MID, y - MID));
  return [MID + Math.trunc((x - MID) * k), MID + Math.trunc((y - MID) * k)];
};
const inside = (x: number, y: number) => Math.hypot(x - MID, y - MID) <= MID + 0.01;
/** The star nearest to a place, if there is one within `reach`. */
export function near(list: readonly Spot[], x: number, y: number, reach = TOUCH): number {
  let best = -1;
  let least = reach;
  list.forEach((s, i) => {
    const d = Math.hypot(s[0] - x, s[1] - y);
    if (d < least) [least, best] = [d, i];
  });
  return best;
}
/** The place itself and, with the mirror on, its twin on the other side. */
function places(x: number, y: number, mirror: boolean): [number, number][] {
  if (!mirror) return [[x, y]];
  // Too close to the fold for two, so one star goes right on it
  return Math.abs(x - MID) * 2 < GAP ? [[MID, y]] : [[x, y], [MID * 2 - x, y]];
}
/** Put a star down. One that is already there takes the new color. Nothing happens if there is no room. */
export function put(list: readonly Spot[], x: number, y: number, color: number, mirror: boolean, gap = TOUCH): Spot[] {
  const out = list.map((s): Spot => [...s]);
  const [gx, gy] = round(x, y);
  for (const [px, py] of places(gx, gy, mirror)) {
    const on = near(out, px, py, 1.6);
    if (on >= 0) out[on][2] = color;
    else if (near(out, px, py, gap) < 0 && out.length < MOST_SPOTS) out.push([px, py, color]);
  }
  return out;
}
/** A line of evenly spaced stars. */
export function line(list: readonly Spot[], from: [number, number], to: [number, number], color: number, mirror: boolean): Spot[] {
  const n = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) * 2));
  let out = [...list];
  for (let i = 1; i <= n; i++) out = put(out, from[0] + ((to[0] - from[0]) * i) / n, from[1] + ((to[1] - from[1]) * i) / n, color, mirror, GAP);
  return out;
}
export function take(list: readonly Spot[], i: number, mirror: boolean): Spot[] {
  const s = list[i];
  if (!s) return [...list];
  const twin = mirror ? near(list, MID * 2 - s[0], s[1], 1.6) : -1;
  return list.filter((_, n) => n !== i && n !== twin);
}
/** Copy the left half to the right, wherever there is room. */
export function reflect(list: readonly Spot[]): Spot[] {
  let out = [...list];
  for (const [x, y, c] of list) if (x < MID) out = put(out, MID * 2 - x, y, c, false);
  return out;
}
/** The colors in a picture, most used first. */
export function inks(list: readonly Spot[]): number[] {
  const n = new Map<number, number>();
  for (const [, , c] of list) n.set(c, (n.get(c) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([c]) => c);
}
/** Rebuild a picture from data we don't trust. */
export function cleanSpots(raw: unknown, colors: number): Spot[] {
  const seen = new Set<number>();
  const out: Spot[] = [];
  for (const s of Array.isArray(raw) ? raw : []) {
    if (out.length >= MOST_SPOTS) break;
    if (!Array.isArray(s) || s.length !== 3 || !s.every(Number.isInteger)) continue;
    const [x, y, c] = s as Spot;
    if (!inside(x, y) || c < 0 || c >= colors || seen.has(x * 64 + y)) continue;
    seen.add(x * 64 + y);
    out.push([x, y, c]);
  }
  return out;
}
