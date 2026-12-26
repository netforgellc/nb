// What the game remembers on this device. Saved data can be old, damaged or edited, so every value is checked.
export interface Save {
  best: number;
  furthest: number;
  /** Metres skied in all runs. Later this unlocks outfits. */
  total: number;
  combo: number;
  escapes: number;
  runs: number;
  muted: boolean;
  who: 'girl' | 'boy';
}
const KEY = 'yeti-or-not.save';
const EMPTY: Save = { best: 0, furthest: 0, total: 0, combo: 1, escapes: 0, runs: 0, muted: false, who: 'girl' };

export function parse(text: string | null): Save {
  const out = { ...EMPTY };
  try {
    const d = JSON.parse(text ?? '{}');
    for (const k of ['best', 'furthest', 'total', 'combo', 'escapes', 'runs'] as const)
      if (Number.isFinite(d?.[k]) && d[k] >= 0) out[k] = Math.min(1e9, Math.floor(d[k]));
    out.muted = d?.muted === true;
    if (d?.who === 'boy') out.who = 'boy';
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
    return { ...EMPTY }; // Private browsing can forbid saving. The game works without it.
  }
}

export function store(s: Save): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // See above.
  }
}
