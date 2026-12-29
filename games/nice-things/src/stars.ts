// The three stars of a room, and what is kept between goes.
import type { Sim } from './sim';

export const TARGET = { combo: 200, bill: 250000 };
export type Stars = [combo: boolean, bill: boolean, secret: boolean];
export const NAMES = [`Combo of ${TARGET.combo}`, `Bill of $${TARGET.bill.toLocaleString('en-US')}`, 'The secret'];

export const earned = (s: Pick<Sim, 'best' | 'bill' | 'secret'>): Stars => [s.best >= TARGET.combo, s.bill >= TARGET.bill, s.secret];

export interface Saved { stars: Stars; combo: number; bill: number }
/** Whatever is in the browser's storage, made safe to use. */
export function clean(raw: unknown): Saved {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof Saved, unknown>>;
  const stars = Array.isArray(r.stars) ? r.stars : [];
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
  return { stars: [stars[0] === true, stars[1] === true, stars[2] === true], combo: num(r.combo), bill: num(r.bill) };
}
/** A finished go added to what was there. Stars from different goes add up. */
export function add(old: Saved, s: Pick<Sim, 'best' | 'bill' | 'secret'>): Saved {
  const now = earned(s);
  return { stars: old.stars.map((v, i) => v || now[i]) as Stars, combo: Math.max(old.combo, s.best), bill: Math.max(old.bill, s.bill) };
}
