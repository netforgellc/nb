/**
 * Seeded PRNG (mulberry32). Every random draw in the simulation goes through this so a
 * seed plus a scripted input stream reproduces a run exactly. State is readable and
 * restorable, which is what the determinism tests snapshot.
 */

export interface Rng {
  /** Uniform in [0, 1). */
  next(): number;
  /** Uniform integer in [0, maxExclusive). */
  int(maxExclusive: number): number;
  /** Uniform in [min, max). */
  range(min: number, max: number): number;
  /** Uniform in [-magnitude, magnitude). */
  spread(magnitude: number): number;
  /** Current internal state, for snapshots. */
  state(): number;
  /** Restore a previously captured state. */
  restore(state: number): void;
}

export function createRng(seed: number): Rng {
  let a = seed >>> 0;

  const next = (): number => {
    a = (a + 0x6d2b79f5) | 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  return {
    next,
    int: (maxExclusive: number): number => Math.floor(next() * maxExclusive),
    range: (min: number, max: number): number => min + next() * (max - min),
    spread: (magnitude: number): number => (next() * 2 - 1) * magnitude,
    state: (): number => a >>> 0,
    restore: (state: number): void => {
      a = state >>> 0;
    },
  };
}
