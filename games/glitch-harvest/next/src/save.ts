// What the game remembers on this device. Saved data can be old, damaged or edited, so every value is checked.
import { ITEMS, MOSTS, SLOTS, SUMS, find, isOpen, key, type Counts, type Item, type Look } from './unlocks';

export interface Save extends Counts {
  wear: Look;
  /** Opened things that have been looked at on the workbench. */
  seen: string[];
}
const KEY = 'glitch-harvest:save';
export const counts = (): Counts => ({ runs: 0, fruit: 0, laps: 0, fed: 0, loot: 0, best: 0, line: 0, time: 0, crowns: 0, lost: 0 });

export function parse(text: string | null): Save {
  const out: Save = { ...counts(), wear: { robot: 'own', basket: 'wicker', paint: 'yellow', top: 'antenna' }, seen: [] };
  try {
    const d = JSON.parse(text ?? '{}');
    for (const k of [...SUMS, ...MOSTS]) if (Number.isFinite(d?.[k]) && d[k] >= 0) out[k] = Math.min(1e9, Math.floor(d[k]));
    for (const slot of SLOTS) {
      const item = find(slot, String(d?.wear?.[slot]));
      if (item && isOpen(item, out)) out.wear[slot] = item.id;
    }
    if (Array.isArray(d?.seen)) out.seen = ITEMS.map(key).filter((k) => d.seen.includes(k));
  } catch {
    // Not readable: start fresh.
  }
  return out;
}

/** Adds a finished run. Returns what is new. */
export function record(s: Save, run: Counts): { records: string[]; opened: Item[] } {
  const before = ITEMS.filter((i) => isOpen(i, s));
  // The first run sets the marks, it doesn't break them.
  const records = MOSTS.filter((k) => s[k] > 0 && Math.floor(run[k]) > s[k]);
  for (const k of MOSTS) s[k] = Math.max(s[k], Math.floor(run[k]));
  for (const k of SUMS) s[k] += run[k];
  return { records, opened: ITEMS.filter((i) => isOpen(i, s) && !before.includes(i)) };
}

/** Opened, but not looked at yet. */
export const fresh = (s: Save): Item[] => ITEMS.filter((i) => i.need && isOpen(i, s) && !s.seen.includes(key(i)));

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
