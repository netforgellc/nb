// What there is to wear and to be, and what each thing needs. Only for looks: everyone skis the same.
import type { Save } from './save';

export type Slot = 'who' | 'coat' | 'hat' | 'ski';
export interface Item {
  slot: Slot;
  id: string;
  name: string;
  /** Needs this many kilometres in total, or this score in one run. Neither: there from the start. */
  km?: number;
  score?: number;
  color?: number;
}
export const ITEMS: Item[] = [
  { slot: 'who', id: 'girl', name: 'Girl' },
  { slot: 'who', id: 'boy', name: 'Boy' },
  { slot: 'who', id: 'snowman', name: 'Snowman', score: 15000 },
  { slot: 'who', id: 'penguin', name: 'Penguin', km: 25 },
  { slot: 'who', id: 'hotdog', name: 'Hot dog', km: 75 },
  { slot: 'who', id: 'imp', name: 'Yeti', score: 60000 },
  { slot: 'coat', id: 'own', name: 'Usual' },
  { slot: 'coat', id: 'lime', name: 'Lime', km: 2, color: 0x9be22d },
  { slot: 'coat', id: 'candy', name: 'Candy', km: 10, color: 0xff5fa8 },
  { slot: 'coat', id: 'midnight', name: 'Midnight', km: 35, color: 0x3b3f9e },
  { slot: 'hat', id: 'own', name: 'None' },
  { slot: 'hat', id: 'propeller', name: 'Propeller', km: 5 },
  { slot: 'hat', id: 'cone', name: 'Traffic cone', km: 15 },
  { slot: 'hat', id: 'crown', name: 'Crown', km: 60 },
  { slot: 'ski', id: 'own', name: 'Usual' },
  { slot: 'ski', id: 'gold', name: 'Gold', km: 20, color: 0xffb400 },
  { slot: 'ski', id: 'neon', name: 'Neon', km: 45, color: 0x38ffb0 },
];
export const SLOTS: [Slot, string][] = [['who', 'Skier'], ['coat', 'Jacket or scarf'], ['hat', 'Extra hat'], ['ski', 'Skis']];

type Progress = Pick<Save, 'total' | 'best'>;
/** How much of what it needs is done, from 0 to 1. */
export const done = (i: Item, s: Progress): number => (i.km ? Math.min(1, s.total / (i.km * 1000)) : i.score ? Math.min(1, s.best / i.score) : 1);
export const isOpen = (i: Item, s: Progress): boolean => done(i, s) >= 1;
export const needs = (i: Item): string => (i.km ? `${i.km} km in total` : i.score ? `Score ${i.score.toLocaleString('en')}` : '');
export const find = (slot: Slot, id: string): Item | undefined => ITEMS.find((i) => i.slot === slot && i.id === id);

/** The locked thing that is closest to being opened. */
export function next(s: Progress): Item | undefined {
  return ITEMS.filter((i) => !isOpen(i, s)).sort((a, b) => done(b, s) - done(a, s))[0];
}
