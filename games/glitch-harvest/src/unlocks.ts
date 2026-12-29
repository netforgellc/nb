// What stands on the workbench and what each thing needs. Only for looks: every robot drives the same.
export const SLOTS = ['robot', 'basket', 'paint', 'top'] as const;
export type Slot = (typeof SLOTS)[number];
export type Look = Record<Slot, string>;

/** Added up over all runs, and the most in a single run. Practice doesn't count. */
export const SUMS = ['runs', 'fruit', 'laps', 'fed', 'loot'] as const;
export const MOSTS = ['best', 'line', 'time', 'crowns', 'lost'] as const;
export type Count = (typeof SUMS)[number] | (typeof MOSTS)[number];
export type Counts = Record<Count, number>;

export interface Item { slot: Slot; id: string; name: string; need?: [Count, number, string]; color?: string }
export const ITEMS: Item[] = [
  { slot: 'robot', id: 'own', name: 'Harvester' },
  { slot: 'robot', id: 'mower', name: 'Lawnmower', need: ['runs', 10, 'Finish 10 runs'] },
  { slot: 'robot', id: 'toaster', name: 'Toaster', need: ['time', 300, 'Last 5 minutes in one run'] },
  { slot: 'robot', id: 'cart', name: 'Hot dog cart', need: ['loot', 25, 'Win back 25 fruit from the hot dog snake'] },
  { slot: 'robot', id: 'plow', name: 'Snowplow', need: ['fed', 5, 'Fill up the yeti 5 times'] },
  { slot: 'basket', id: 'wicker', name: 'Wicker basket' },
  { slot: 'basket', id: 'cart', name: 'Shopping cart', need: ['line', 20, 'Haul a line of 20'] },
  { slot: 'basket', id: 'tophat', name: 'Top hat', need: ['crowns', 3, 'Deliver 3 crowns in one run'] },
  { slot: 'basket', id: 'bath', name: 'Bathtub', need: ['laps', 25, 'Drive over the edge 25 times during Wrap'] },
  { slot: 'paint', id: 'yellow', name: 'Yellow paint', color: '#ffb01f' },
  { slot: 'paint', id: 'lime', name: 'Lime paint', color: '#8fe01f', need: ['fruit', 50, 'Deliver 50 fruit'] },
  { slot: 'paint', id: 'grape', name: 'Grape paint', color: '#8a45e8', need: ['fruit', 200, 'Deliver 200 fruit'] },
  { slot: 'paint', id: 'chrome', name: 'Chrome', color: '#dfe7ef', need: ['fruit', 1000, 'Deliver 1,000 fruit'] },
  { slot: 'top', id: 'antenna', name: 'Antenna' },
  { slot: 'top', id: 'cone', name: 'Traffic cone', need: ['lost', 15, 'Lose 15 fruit at once'] },
];

export const key = (i: Item): string => `${i.slot}-${i.id}`;
export const find = (slot: Slot, id: string): Item | undefined => ITEMS.find((i) => i.slot === slot && i.id === id);
/** How much of what it needs is done, from 0 to 1. */
export const done = (i: Item, c: Counts): number => (i.need ? Math.min(1, c[i.need[0]] / i.need[1]) : 1);
export const isOpen = (i: Item, c: Counts): boolean => done(i, c) >= 1;
const minutes = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
/** Like "18 of 25". */
export function soFar(i: Item, c: Counts): string {
  if (!i.need) return '';
  const [what, most] = i.need;
  const show = what === 'time' ? minutes : (n: number) => Math.floor(n).toLocaleString('en-US');
  return `${show(Math.min(most, c[what]))} of ${show(most)}`;
}
/** The locked thing that is closest to being opened. */
export const next = (c: Counts): Item | undefined => ITEMS.filter((i) => !isOpen(i, c)).sort((a, b) => done(b, c) - done(a, c))[0];
