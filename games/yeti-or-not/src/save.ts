import { find, isOpen, type Slot } from './unlocks';

// What the game remembers on this device. Saved data can be old, damaged or edited, so every value is checked.
export interface Save {
  best: number;
  furthest: number;
  /** Metres skied in all runs. Later this unlocks outfits. */
  total: number;
  combo: number;
  escapes: number;
  runs: number;
  /** What they are wearing, by slot. */
  wear: Record<Slot, string>;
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
const EMPTY: Save = { best: 0, furthest: 0, total: 0, combo: 1, escapes: 0, runs: 0,
  wear: { who: 'girl', coat: 'own', hat: 'own', ski: 'own' }, effects: 0.8, music: 0.6, steady: false, big: false, lefty: false, fps: false,
};

export function parse(text: string | null): Save {
  const out: Save = { ...EMPTY, wear: { ...EMPTY.wear } };
  try {
    const d = JSON.parse(text ?? '{}');
    for (const k of ['best', 'furthest', 'total', 'combo', 'escapes', 'runs'] as const)
      if (Number.isFinite(d?.[k]) && d[k] >= 0) out[k] = Math.min(1e9, Math.floor(d[k]));
    for (const k of ['effects', 'music'] as const) if (Number.isFinite(d?.[k])) out[k] = Math.min(1, Math.max(0, d[k]));
    if (d?.muted === true) out.effects = out.music = 0; // from before there were two volumes
    for (const k of ['steady', 'big', 'lefty', 'fps'] as const) out[k] = d?.[k] === true;
    if (d?.who === 'boy') out.wear.who = 'boy'; // from before there was a wardrobe
    for (const slot of ['who', 'coat', 'hat', 'ski'] as const) {
      const item = find(slot, String(d?.wear?.[slot]));
      if (item && isOpen(item, out)) out.wear[slot] = item.id;
    }
  } catch {
    // Not readable: start fresh.
  }
  return out;
}

/** Adds a finished run. Returns true if the score is a new best. */
export function record(s: Save, run: { score: number; metres: number; combo: number; escapes: number }): boolean {
  const best = run.score > s.best;
  s.best = Math.max(s.best, run.score);
  s.furthest = Math.max(s.furthest, run.metres);
  s.combo = Math.max(s.combo, run.combo);
  s.escapes = Math.max(s.escapes, run.escapes);
  s.total += run.metres;
  s.runs++;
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
