// A link that gives a friend the same mountain and a score to beat. Everything in it can be edited by whoever sends
// it, so each part is checked, and the score is only a friendly claim.
import { WORLD } from './mountain';

export interface Challenge {
  seed: number;
  score: number;
}
const MOST = 1e8;

export const toHash = (c: Challenge): string => `#c=${WORLD}.${(c.seed >>> 0).toString(36)}.${Math.min(MOST, Math.max(0, Math.floor(c.score))).toString(36)}`;

/** Raised whenever the ramp, the hill or the scoring changes, so that old links say so instead of being unfair. */
export const RAMP = 1;
/** The same for the ski jump: three jumps with the same winds, and the best score to beat. */
export const toJumpHash = (c: Challenge): string => toHash(c).replace(/^#c=\d+/, `#j=${RAMP}`);
export function fromJumpHash(hash: string): Challenge | 'old' | null {
  const version = /^#j=(\d{1,4})\./.exec(hash);
  if (!version) return null;
  const c = fromHash(hash.replace(/^#j=\d+/, `#c=${WORLD}`));
  return c && Number(version[1]) !== RAMP ? 'old' : c;
}

/** The challenge in a link, 'old' if it was made for a different version of the mountain, or null. */
export function fromHash(hash: string): Challenge | 'old' | null {
  const m = /^#c=(\d{1,4})\.([0-9a-z]{1,7})\.([0-9a-z]{1,6})$/.exec(hash);
  if (!m) return null;
  if (Number(m[1]) !== WORLD) return 'old';
  const [seed, score] = [parseInt(m[2], 36), parseInt(m[3], 36)];
  return seed > 0xffffffff || score > MOST ? null : { seed, score };
}
