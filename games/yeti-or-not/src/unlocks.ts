// What there is to wear and to be, and what each thing needs. Only for looks: everyone skis the same.
import type { Save } from './save';

export const SLOTS = ['who', 'coat', 'hat', 'ski', 'neck'] as const;
export type Slot = (typeof SLOTS)[number];
/**
 * Things the game counts over all runs. `total` is metres skied, `flight` the longest single flight. From the ski
 * jump: `spills` are crashes and `glide` metres flown as Superman, `jumpBest` the best score.
 */
export const COUNTS = ['trees', 'lamps', 'snowmen', 'saves', 'crashes', 'caught', 'out', 'flight', 'spills', 'glide'] as const;
export type Count = (typeof COUNTS)[number];

export interface Item {
  slot: Slot;
  id: string;
  name: string;
  /** What it takes, how often, and how to say so. `total` is in kilometres. Nothing: there from the start. */
  need?: [Count | 'total' | 'jumpBest', number, string];
  /** What it took before: kilometres in total or score in one run. Nobody loses what they had. */
  was?: { km?: number; score?: number };
  color?: number;
  /** A jacket of its own shape, or skis of their own shape. */
  shape?: string;
  /** Won at the ski jump, and kept on the stand by the fire. */
  prize?: boolean;
  /** What it is called as a scarf, for those whose shape no jacket fits. */
  scarf?: string;
}
const km = (n: number): Item['need'] => ['total', n, `Ski ${n} km in total`];

export const ITEMS: Item[] = [
  { slot: 'who', id: 'girl', name: 'Girl' },
  { slot: 'who', id: 'boy', name: 'Boy' },
  { slot: 'who', id: 'penguin', name: 'Penguin', need: km(16) },
  { slot: 'who', id: 'snowman', name: 'Snowman', need: ['snowmen', 3, 'Ski into 3 snowmen'], was: { score: 15000 } },
  { slot: 'who', id: 'hotdog', name: 'Hot dog', need: km(36) },
  { slot: 'who', id: 'imp', name: 'Yeti', need: ['out', 10, 'Escape the yeti 10 times'], was: { score: 60000 } },
  { slot: 'coat', id: 'own', name: 'Usual jacket', scarf: 'Usual scarf' },
  { slot: 'coat', id: 'lime', name: 'Lime jacket', scarf: 'Lime scarf', need: km(1), color: 0x9be22d },
  { slot: 'coat', id: 'rain', name: 'Raincoat', scarf: 'Yellow scarf', need: km(4), color: 0xffd21f, shape: 'rain' },
  { slot: 'coat', id: 'candy', name: 'Candy jacket', scarf: 'Candy scarf', need: km(8), color: 0xff5fa8 },
  { slot: 'coat', id: 'wool', name: 'Yeti sweater', scarf: 'Holiday scarf', need: ['caught', 5, 'Get caught 5 times'], color: 0xc4242e, shape: 'wool' },
  { slot: 'coat', id: 'midnight', name: 'Midnight jacket', scarf: 'Midnight scarf', need: km(28), color: 0x3b3f9e },
  { slot: 'hat', id: 'own', name: 'No extra hat' },
  { slot: 'hat', id: 'propeller', name: 'Propeller hat', need: ['flight', 20, 'Fly 20 m in one crash'], was: { km: 5 } },
  { slot: 'hat', id: 'cone', name: 'Traffic cone', need: ['lamps', 3, 'Hit 3 lamp posts'], was: { km: 15 } },
  { slot: 'hat', id: 'viking', name: 'Viking helmet', need: ['trees', 25, 'Hit 25 trees'] },
  { slot: 'hat', id: 'wizard', name: 'Wizard hat', need: ['saves', 5, 'Save 5 spins'] },
  { slot: 'hat', id: 'crown', name: 'Crown', need: km(60) },
  { slot: 'hat', id: 'daredevil', name: 'Daredevil helmet', need: ['spills', 5, 'Crash 5 ski jumps'], prize: true },
  { slot: 'neck', id: 'own', name: 'Nothing extra' },
  { slot: 'neck', id: 'cape', name: 'Superman cape', need: ['glide', 1000, 'Fly 1,000 m as Superman'], prize: true },
  { slot: 'neck', id: 'medal', name: 'Gold medal', need: ['jumpBest', 3000, 'Score 3,000 in a ski jump'], prize: true },
  { slot: 'ski', id: 'own', name: 'Usual skis' },
  { slot: 'ski', id: 'banana', name: 'Bananas', need: ['crashes', 20, 'Crash 20 times'], shape: 'banana_ski' },
  { slot: 'ski', id: 'bread', name: 'Baguettes', need: km(12), shape: 'bread_ski' },
  { slot: 'ski', id: 'neon', name: 'Neon skis', need: km(22), color: 0x38ffb0 },
  { slot: 'ski', id: 'gold', name: 'Gold skis', need: km(44), was: { km: 20 }, color: 0xffb400 },
];

export type Progress = Pick<Save, 'total' | 'best' | 'jumpBest' | Count>;
const have = (i: Item, s: Progress): number => (!i.need ? 0 : i.need[0] === 'total' ? s.total / 1000 : s[i.need[0]]);
/** Open because of the rules it used to have. */
export const kept = (i: Item, s: Progress): boolean => !!i.was && ((!!i.was.km && s.total >= i.was.km * 1000) || (!!i.was.score && s.best >= i.was.score));
/** How much of what it needs is done, from 0 to 1. */
export const done = (i: Item, s: Progress): number => (!i.need || kept(i, s) ? 1 : Math.min(1, have(i, s) / i.need[1]));
export const isOpen = (i: Item, s: Progress): boolean => done(i, s) >= 1;
export const needs = (i: Item): string => i.need?.[2] ?? '';
/** How far along, like "18 of 25 km". */
export const soFar = (i: Item, s: Progress): string => {
  if (!i.need) return '';
  const n = Math.min(i.need[1], have(i, s));
  const unit = { total: ' km', flight: ' m', glide: ' m' }[i.need[0] as 'total'] ?? '';
  return `${i.need[0] === 'total' && n < 10 ? Math.floor(n * 10) / 10 : Math.floor(n).toLocaleString('en')} of ${i.need[1].toLocaleString('en')}${unit}`;
};
export const key = (i: Item): string => `${i.slot}-${i.id}`;
export const find = (slot: Slot, id: string): Item | undefined => ITEMS.find((i) => i.slot === slot && i.id === id);

/** The locked thing that is closest to being opened. */
export function next(s: Progress): Item | undefined {
  return ITEMS.filter((i) => !isOpen(i, s)).sort((a, b) => done(b, s) - done(a, s))[0];
}
