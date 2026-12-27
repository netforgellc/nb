import { COUNTS, find, isOpen, ITEMS, key, kept, SLOTS, type Count, type Slot } from './unlocks';

// What the game remembers on this device. Saved data can be old, damaged or edited, so every value is checked.
export interface Save extends Record<Count, number> {
  best: number;
  furthest: number;
  /** Metres skied in all runs. This and the counts unlock outfits. */
  total: number;
  combo: number;
  escapes: number;
  runs: number;
  /** The ski jump: best score, longest landed jump, and rounds finished. */
  jumpBest: number;
  jumpFar: number;
  rounds: number;
  /** What they are wearing, by slot. */
  wear: Record<Slot, string>;
  /** Things that have been unwrapped in the wardrobe, and those that have been tried on. */
  shown: string[];
  tried: string[];
  /** Volumes from 0 to 1. */
  effects: number;
  music: number;
  /** Comfort settings. */
  steady: boolean;
  big: boolean;
  lefty: boolean;
  fps: boolean;
}
const KEY = 'yeti-or-not.save';
const EMPTY: Save = { best: 0, furthest: 0, total: 0, combo: 1, escapes: 0, runs: 0, jumpBest: 0, jumpFar: 0, rounds: 0,
  trees: 0, lamps: 0, snowmen: 0, saves: 0, crashes: 0, caught: 0, out: 0, flight: 0, spills: 0, glide: 0, shown: [], tried: [],
  wear: { who: 'girl', coat: 'own', hat: 'own', ski: 'own', neck: 'own' }, effects: 0.8, music: 0.6, steady: false, big: false, lefty: false, fps: false,
};

export function parse(text: string | null): Save {
  const out: Save = { ...EMPTY, wear: { ...EMPTY.wear }, shown: [], tried: [] };
  try {
    const d = JSON.parse(text ?? '{}');
    for (const k of ['best', 'furthest', 'total', 'combo', 'escapes', 'runs', 'jumpBest', 'jumpFar', 'rounds', ...COUNTS] as const)
      if (Number.isFinite(d?.[k]) && d[k] >= 0) out[k] = Math.min(1e9, Math.floor(d[k]));
    if (d?.out === undefined) out.out = out.escapes; // from before these were counted
    for (const k of ['effects', 'music'] as const) if (Number.isFinite(d?.[k])) out[k] = Math.min(1, Math.max(0, d[k]));
    if (d?.muted === true) out.effects = out.music = 0; // from before there were two volumes
    for (const k of ['steady', 'big', 'lefty', 'fps'] as const) out[k] = d?.[k] === true;
    if (d?.who === 'boy') out.wear.who = 'boy'; // from before there was a wardrobe
    for (const slot of SLOTS) {
      const item = find(slot, String(d?.wear?.[slot]));
      if (item && isOpen(item, out)) out.wear[slot] = item.id;
    }
    // Before things were unwrapped, whatever was open had already been seen.
    const known = (list: unknown) => ITEMS.map(key).filter((k) => Array.isArray(list) && list.includes(k));
    const old = ITEMS.filter((i) => !i.need || kept(i, out)).map(key);
    out.shown = Array.isArray(d?.shown) ? known(d.shown) : old;
    out.tried = Array.isArray(d?.tried) ? known(d.tried) : old;
  } catch {
    // Not readable: start fresh.
  }
  return out;
}

/** What happened in one run, for the counts. */
export type Tally = Record<Count, number>;
export const tally = (): Tally => ({ trees: 0, lamps: 0, snowmen: 0, saves: 0, crashes: 0, caught: 0, out: 0, flight: 0, spills: 0, glide: 0 });
/** Adds a finished run. Returns true if the score is a new best. */
export function record(s: Save, run: { score: number; metres: number; combo: number; escapes: number }, count = tally()): boolean {
  const best = run.score > s.best;
  s.best = Math.max(s.best, run.score);
  s.furthest = Math.max(s.furthest, run.metres);
  s.combo = Math.max(s.combo, run.combo);
  s.escapes = Math.max(s.escapes, run.escapes);
  s.total += run.metres;
  s.runs++;
  for (const k of COUNTS) s[k] = k === 'flight' ? Math.max(s[k], count[k]) : s[k] + count[k];
  return best;
}

export function load(): Save {
  try {
    return parse(localStorage.getItem(KEY));
  } catch {
    return parse(null); // Private browsing can forbid saving. The game works without it.
  }
}

export function store(s: Save): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // See above.
  }
}
