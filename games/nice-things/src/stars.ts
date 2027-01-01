// The three stars of each room, and what is kept between goes.
import { ROOMS, type First, type Level, type Room } from './room';
import type { Sim } from './sim';
import type { Door } from './street';

export type Stars = [combo: boolean, challenge: boolean, secret: boolean];
export const names = (r: Room): [string, string, string] => [`Combo of ${r.combo}`, r.feat, 'The secret'];

/** The same in few words, for the bill. */
export const brief = (r: Room): [string, string, string] => [`Combo of ${r.combo}`, { front: 'Flying stool', tea: 'Slung table', store: 'Forklift', hall: 'Belly flop', grocery: 'Cart ride', yard: '', street: '', square: '' }[r.id], 'The secret'];

export const earned = (s: Pick<Sim, 'best' | 'feat' | 'secret' | 'room'>): Stars => [s.best >= s.room.combo, s.feat, s.secret];

export interface Best { stars: Stars; combo: number; bill: number }
/** `no` is raised when a star comes to mean something else, so that the old one isn't counted for it. */
const STARS_NO = 3;
export type Saved = { no: number } & Record<Level, Best> & { yard: Visit };
/** The best visits to the yard. Each number is the best there has been, maybe on different days. */
export interface Visit { bill: number; combo: number; deliveries: number }

const thing = (v: unknown) => (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
/** Whatever is in the browser's storage, made safe to use. */
export function clean(raw: unknown): Saved {
  const all = thing(raw), num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
  const one = (v: unknown, challenge = true): Best => {
    const r = thing(v), stars = Array.isArray(r.stars) ? (r.stars as unknown[]) : [];
    return { stars: [stars[0] === true, challenge && stars[1] === true, stars[2] === true], combo: num(r.combo), bill: num(r.bill) };
  };
  const visit = (v: unknown): Visit => { const r = thing(v); return { bill: num(r.bill), combo: num(r.combo), deliveries: num(r.deliveries) }; };
  // Before there was a second room, the front shop had it all to itself. In the first version its second star was for the bill.
  const old = !('front' in all);
  return { no: STARS_NO, front: old ? one(all, all.no === 2) : one(all.front), tea: one(all.tea), store: one(all.store), hall: one(all.hall), grocery: one(all.grocery), yard: visit(all.yard) };
}
/** A finished go added to what was there. Stars from different goes add up. */
export function add(old: Saved, s: Pick<Sim, 'best' | 'bill' | 'feat' | 'secret' | 'room'>): Saved {
  const now = earned(s), id = s.room.id as Level, was = old[id];
  return { ...old, [id]: { stars: was.stars.map((v, i) => v || now[i]) as Stars, combo: Math.max(was.combo, s.best), bill: Math.max(was.bill, s.bill) } };
}
/** A visit to the yard added to the records. */
export function visited(old: Saved, s: { best: number; bill: number; deliveries: number }): Saved {
  const was = old.yard;
  return { ...old, yard: { bill: Math.max(was.bill, Math.floor(s.bill)), combo: Math.max(was.combo, s.best), deliveries: Math.max(was.deliveries, s.deliveries) } };
}
/** One star in a room opens the next. The yard opens with the first bill from the front shop. */
export function open(saved: Saved, id: Room['id']): boolean {
  if (id === 'street' || id === 'square') return true;
  // The yard and the square around the corner open with the first bill.
  if (id === 'yard' || id === 'grocery') return saved.front.bill > 0;
  const order = Object.keys(ROOMS) as First[], before = order[order.indexOf(id) - 1];
  return !before || saved[before].stars.some(Boolean);
}
/** May he go through this door of the street? The tailor always has time, and some places are still being built. */
export function opened(saved: Saved, id: Door): boolean {
  if (id === 'tailor' || id === 'crescent') return true;
  if (id === 'museum' || id === 'garden' || id === 'lab') return false;
  // The archway opens with the first bill.
  return id === 'square' ? saved.front.bill > 0 : open(saved, id);
}
/** How well he is known, from 0 to 1, and whether every room has a star: then it is evening in the street. */
export function fame(saved: Saved): { known: number; evening: boolean } {
  const all = (Object.keys(ROOMS) as First[]).map((id) => saved[id].stars.filter(Boolean).length);
  return { known: all.reduce((a, b) => a + b, 0) / (all.length * 3), evening: all.every((n) => n > 0) };
}
