// The three stars of each room, and what is kept between goes.
import { ROOMS, type Room } from './room';
import type { Sim } from './sim';

export type Stars = [combo: boolean, challenge: boolean, secret: boolean];
export const names = (r: Room): [string, string, string] => [`Combo of ${r.combo}`, r.feat, 'The secret'];

export const earned = (s: Pick<Sim, 'best' | 'feat' | 'secret' | 'room'>): Stars => [s.best >= s.room.combo, s.feat, s.secret];

export interface Best { stars: Stars; combo: number; bill: number }
/** `no` is raised when a star comes to mean something else, so that the old one isn't counted for it. */
const STARS_NO = 3;
export type Saved = { no: number } & Record<Room['id'], Best>;

const thing = (v: unknown) => (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
/** Whatever is in the browser's storage, made safe to use. */
export function clean(raw: unknown): Saved {
  const all = thing(raw), num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
  const one = (v: unknown, challenge = true): Best => {
    const r = thing(v), stars = Array.isArray(r.stars) ? (r.stars as unknown[]) : [];
    return { stars: [stars[0] === true, challenge && stars[1] === true, stars[2] === true], combo: num(r.combo), bill: num(r.bill) };
  };
  // Before there was a second room, the front shop had it all to itself. In the first version its second star was for the bill.
  const old = !('front' in all);
  return { no: STARS_NO, front: old ? one(all, all.no === 2) : one(all.front), tea: one(all.tea), store: one(all.store), hall: one(all.hall) };
}
/** A finished go added to what was there. Stars from different goes add up. */
export function add(old: Saved, s: Pick<Sim, 'best' | 'bill' | 'feat' | 'secret' | 'room'>): Saved {
  const now = earned(s), was = old[s.room.id];
  return { ...old, [s.room.id]: { stars: was.stars.map((v, i) => v || now[i]) as Stars, combo: Math.max(was.combo, s.best), bill: Math.max(was.bill, s.bill) } };
}
/** One star in a room opens the next. */
export function open(saved: Saved, id: Room['id']): boolean {
  const order = Object.keys(ROOMS) as Room['id'][], before = order[order.indexOf(id) - 1];
  return !before || saved[before].stars.some(Boolean);
}
