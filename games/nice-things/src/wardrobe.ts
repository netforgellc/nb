// The outfits: how each is earned, and what is kept in the browser. They change nothing but his looks.
import type { Saved } from './stars';

export type OutfitId = 'cosy' | 'gentleman' | 'foreman' | 'lord' | 'bonnet' | 'chandelier' | 'king' | 'pirate' | 'ballerina' | 'wrap' | 'bee' | 'bath' | 'astronaut' | 'matador' | 'hero';
/** What he has done. Sums over all goes, except `air`, `juggle` and `careful`: those are the best there has been. */
export interface Counts { flown: number; rammed: number; wet: number; pots: number; air: number; juggle: number; careful: number }
const BEST: ReadonlySet<keyof Counts> = new Set(['air', 'juggle', 'careful']);
export interface Outfit { id: OutfitId; name: string; /** What it takes. */ need: string; /** What is said about it once it is his. */ says: string; of: number; have: (s: Saved, c: Counts) => number }

const stars = (s: Saved) => (['front', 'tea', 'store', 'hall'] as const).reduce((n, id) => n + s[id].stars.filter(Boolean).length, 0);
const any = (id: 'front' | 'tea' | 'store' | 'hall') => (s: Saved) => Number(s[id].stars.some(Boolean));
/** In the order they stand at the tailor's. First what stars bring, then the silly things. */
export const OUTFITS: Outfit[] = [
  { id: 'gentleman', name: 'The gentleman', need: 'Earn a star in the front shop', says: 'With a monocle, for a closer look at the damage.', of: 1, have: any('front') },
  { id: 'cosy', name: 'Tea cosy', need: 'Earn a star in the tea room', says: 'Keeps his ears at serving temperature.', of: 1, have: any('tea') },
  { id: 'foreman', name: 'The foreman', need: 'Earn a star in the warehouse', says: 'Safety first. Everything else later.', of: 1, have: any('store') },
  { id: 'lord', name: "M'lud", need: 'Earn a star in the auction hall', says: 'Going, going, gone.', of: 1, have: any('hall') },
  { id: 'bonnet', name: 'Sunday bonnet', need: 'Earn 6 stars', says: 'He only came in to look.', of: 6, have: stars },
  { id: 'chandelier', name: 'The chandelier', need: 'Earn 9 stars', says: 'He wondered where that went.', of: 9, have: stars },
  { id: 'king', name: 'His Majesty', need: 'Earn all 12 stars', says: 'All this used to be china.', of: 12, have: stars },
  { id: 'pirate', name: 'The pirate', need: 'Run up a $20,000,000 bill in endless deliveries', says: 'The parrot keeps the books.', of: 20e6, have: (s) => s.yard.bill },
  { id: 'ballerina', name: 'Prima ballerina', need: 'Juggle something 5 times before it lands', says: 'So light on his feet. The floor disagrees.', of: 5, have: (_, c) => c.juggle },
  { id: 'wrap', name: 'Handle with care', need: 'Spend 20 seconds in a shop before you break anything', says: 'Finally something in here is well packed.', of: 20, have: (_, c) => c.careful },
  { id: 'bee', name: 'Bumblebee', need: 'Break 15 flowerpots in the street', says: 'He just loves flowers.', of: 15, have: (_, c) => c.pots },
  { id: 'bath', name: 'Bath day', need: 'Land 5 people in the fountain', says: 'It seemed only fair to join them.', of: 5, have: (_, c) => c.wet },
  { id: 'astronaut', name: 'The astronaut', need: 'Hit the same person 3 times before they land', says: 'One small step for a bull.', of: 3, have: (_, c) => c.air },
  { id: 'matador', name: 'The matador', need: 'Charge into 20 people', says: 'He has no idea what the outfit is for.', of: 20, have: (_, c) => c.rammed },
  { id: 'hero', name: 'Superbull', need: 'Send 60 people flying', says: 'Is it a bird? Is it a plane? Mind the shelves.', of: 60, have: (_, c) => c.flown },
];
export const outfit = (id: OutfitId): Outfit => OUTFITS.find((o) => o.id === id)!;

/** `had` holds everything ever earned, so that a change to the rules takes nothing away. `seen`: tried on or looked at. */
export interface Kept { wear: OutfitId | null; had: OutfitId[]; seen: OutfitId[]; counts: Counts }
/** Whatever is in the browser's storage, made safe to use. */
export function cleanKept(raw: unknown): Kept {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>, c = (r.counts && typeof r.counts === 'object' ? r.counts : {}) as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0), list = (v: unknown) => OUTFITS.map((o) => o.id).filter((id) => Array.isArray(v) && v.includes(id));
  const had = list(r.had);
  return {
    // Nothing is worn that isn't his.
    wear: had.find((id) => id === r.wear) ?? null, had, seen: list(r.seen).filter((id) => had.includes(id)),
    counts: { flown: num(c.flown), rammed: num(c.rammed), wet: num(c.wet), pots: num(c.pots), air: num(c.air), juggle: num(c.juggle), careful: num(c.careful) },
  };
}
/** Something he did. Says whether that changed anything. */
export function count(k: Kept, what: keyof Counts, n: number): boolean {
  const to = BEST.has(what) ? Math.max(k.counts[what], Math.floor(n)) : k.counts[what] + n;
  if (to === k.counts[what]) return false;
  k.counts[what] = to;
  return true;
}
/** Hands out whatever he has earned by now. Returns what is new. */
export function hand(k: Kept, saved: Saved): Outfit[] {
  const fresh = OUTFITS.filter((o) => !k.had.includes(o.id) && o.have(saved, k.counts) >= o.of);
  k.had.push(...fresh.map((o) => o.id));
  return fresh;
}
/** How far along he is, in words. Nothing for what is simply done or not. */
export function progress(o: Outfit, k: Kept, saved: Saved): { part: number; text: string } {
  const have = Math.min(o.of, o.have(saved, k.counts)), n = (v: number) => (o.of >= 1e6 ? `$${Math.floor(v / 1e5) / 10} million` : String(v));
  return { part: have / o.of, text: o.of > 1 ? `${n(have)} of ${n(o.of)}` : '' };
}
/** What to say about new ones. */
export const news = (fresh: Outfit[]): string => (fresh.length > 2 ? `${fresh.length} new outfits at the tailor's` : `New at the tailor's: ${fresh.map((o) => o.name).join(' and ')}`);
