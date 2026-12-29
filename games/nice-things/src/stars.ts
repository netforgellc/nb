// The three stars of a room, and what is kept between goes.
import type { Sim } from './sim';

export const TARGET = { combo: 200 };
export type Stars = [combo: boolean, challenge: boolean, secret: boolean];
export const NAMES = [`Combo of ${TARGET.combo}`, 'Bring the tower down with a flying stool', 'The secret'];

export const earned = (s: Pick<Sim, 'best' | 'stool' | 'secret'>): Stars => [s.best >= TARGET.combo, s.stool, s.secret];

/** Raised when a star comes to mean something else, so that the old one isn't counted for it. */
const STARS_NO = 2;
export interface Saved { no: number; stars: Stars; combo: number; bill: number }
/** Whatever is in the browser's storage, made safe to use. */
export function clean(raw: unknown): Saved {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof Saved, unknown>>;
  const stars = Array.isArray(r.stars) ? r.stars : [];
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
  return { no: STARS_NO, stars: [stars[0] === true, r.no === STARS_NO && stars[1] === true, stars[2] === true], combo: num(r.combo), bill: num(r.bill) };
}
/** A finished go added to what was there. Stars from different goes add up. */
export function add(old: Saved, s: Pick<Sim, 'best' | 'bill' | 'stool' | 'secret'>): Saved {
  const now = earned(s);
  return { no: STARS_NO, stars: old.stars.map((v, i) => v || now[i]) as Stars, combo: Math.max(old.combo, s.best), bill: Math.max(old.bill, s.bill) };
}
