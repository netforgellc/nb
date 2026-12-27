// What happens to a body that runs into something. The same rule for the player, everyone else and the yeti:
// dead centre stops you, the edge whips you round it, and low things trip you.
import type { Obstacle } from './mountain';

export type How = 'splat' | 'bounce' | 'whip' | 'glance' | 'trip';
export interface Knock {
  how: How;
  into: Obstacle;
  /** Which side of it you are on, seen the way you were going: -1 left, 1 right. */
  side: number;
  /** The way you were going, and how fast. */
  from: number;
  power: number;
  /** Seconds stuck to it, or swinging round it, before anything else happens. */
  hold: number;
  /** How you leave: direction, speed, and upwards. */
  going: number;
  speed: number;
  up: number;
  /** Spin on leaving, in radians per second: positive turns you right. */
  twist: number;
  /** The thing was hit a moment ago, and has already reacted. */
  late?: boolean;
}

/** Below this share of the way from the middle to the edge a hit is head-on. */
export const HEAD_ON = 0.4;
/** Above this it is only a light clip. */
export const LIGHT = 0.72;

/** Too wide to spin off: houses and cave walls throw you aside. */
export const wide = (o: Obstacle): boolean => o.r > 1.3;

const LOW = new Set(['rock', 'fence', 'block']);
export const trips = (o: Obstacle): boolean => LOW.has(o.kind);

/** How far off centre something is hit: 0 is dead centre, 1 the very edge. */
export function offCentre(o: Obstacle, x: number, y: number, going: number): { off: number; side: number } {
  const mid = o.x + Math.max(-o.half, Math.min(o.half, x - o.x));
  const across = (x - mid) * Math.cos(going) - (y - o.y) * Math.sin(going);
  return { off: Math.min(1, Math.abs(across) / (o.r + 0.3)), side: across < 0 ? -1 : 1 };
}

/** How hard a clip is, from 0 for a light one to 1 for nearly head-on. */
export const force = (off: number): number => Math.max(0, Math.min(1, (LIGHT - off) / (LIGHT - HEAD_ON)));

/** Spun off the side of something. The harder the clip, the further. */
export function thrown(o: Obstacle, side: number, from: number, power: number, hard: number): Knock {
  return { how: 'glance', into: o, side, from, power, hold: 0, going: from + side * 0.5, speed: power * (0.45 + 0.25 * hard), up: 2.5 + power * (0.06 + 0.1 * hard), twist: -side * (7 + 5 * hard) };
}

export function knock(o: Obstacle, x: number, y: number, from: number, power: number): Knock {
  const { off, side } = offCentre(o, x, y, from);
  const k = { into: o, side, from, power, hold: 0, twist: 0 };
  if (trips(o)) return { ...k, how: 'trip', going: from, speed: power * 0.85, up: 3 + power * 0.28 };
  if (off < HEAD_ON) {
    // Now and then you bounce off instead. Always the same for the same tree, so that runs can be repeated.
    const odd = Math.abs(o.x * 7.31 + o.y * 3.17) % 1;
    if (odd > 0.7) return { ...k, how: 'bounce', going: from + Math.PI, speed: power * 0.28, up: 3.5 };
    return { ...k, how: 'splat', hold: 0.55, going: side * 1.1, speed: 3.5, up: 0 };
  }
  // Only a lamp post is thin enough to hold on to and swing round. Anything else spins you off to the side.
  if (o.kind !== 'lamp') return thrown(o, side, from, power, wide(o) ? 1 : force(off));
  const round = (2 * Math.PI * (o.r + 0.6)) / Math.max(8, power * 0.9);
  return { ...k, how: 'whip', hold: Math.max(0.35, Math.min(0.65, round)), going: from + side * 0.35, speed: power * 0.72, up: 3.5 + power * 0.12 };
}
