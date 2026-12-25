/**
 * Seeded, deterministic PRNG (mulberry32) plus spatial hashing.
 *
 * HARD RULE (IMPLEMENTATION_PLAN §0): no bare `Math.random()` anywhere in
 * `world/`, `systems/`, or `entities/`. Every world/gameplay draw comes from
 * here so a seed fully reproduces a world.
 *
 * Implemented inline rather than depending on `alea`: zero deps, no typing
 * gaps, and a known-stable bit pattern we control across versions.
 */

export interface Rng {
  /** Uniform float in [0, 1). */
  next(): number;
  /** Uniform float in [lo, hi). */
  range(lo: number, hi: number): number;
  /** Uniform integer in [lo, hi] inclusive. */
  int(lo: number, hi: number): number;
  /** Random element. Throws on an empty array (fail loud, not silently). */
  pick<T>(items: readonly T[]): T;
  /** True with probability `p`. */
  chance(p: number): boolean;
  /** Signed float in [-mag, mag). */
  spread(mag: number): number;
  /** Uniform angle in [0, TAU). */
  angle(): number;
  /** Fisher-Yates shuffle, in place. */
  shuffle<T>(items: T[]): T[];
}

/** Forces a value into a well-mixed 32-bit unsigned integer seed. */
export function toSeed(value: number): number {
  let h = Math.imul(value ^ 0x9e3779b9, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/** Hashes a string (e.g. a user-typed seed) into a numeric seed. */
export function seedFromString(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return toSeed(h);
}

export function makeRng(seed: number): Rng {
  let state = toSeed(seed);

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  return {
    next,
    range: (lo, hi) => lo + next() * (hi - lo),
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    pick<T>(items: readonly T[]): T {
      if (items.length === 0) throw new Error('rng.pick: empty array');
      // Index is provably in range, but noUncheckedIndexedAccess needs the assert.
      return items[Math.floor(next() * items.length)] as T;
    },
    chance: (p) => next() < p,
    spread: (mag) => (next() * 2 - 1) * mag,
    angle: () => next() * Math.PI * 2,
    shuffle<T>(items: T[]): T[] {
      for (let i = items.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        const a = items[i] as T;
        const b = items[j] as T;
        items[i] = b;
        items[j] = a;
      }
      return items;
    },
  };
}

/**
 * Deterministic 32-bit hash of a 2D integer coordinate under a seed.
 * Chunk/region generation keys off this so results never depend on visit order.
 */
export function hash2i(seed: number, x: number, y: number): number {
  let h = seed >>> 0;
  h = (Math.imul(h ^ (x | 0), 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1)) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x2545f491) >>> 0;
  return (h ^ (h >>> 13)) >>> 0;
}

/** A fresh, independent RNG for a spatial cell — the workhorse for chunked gen. */
export function hash2(seed: number, x: number, y: number): Rng {
  return makeRng(hash2i(seed, x, y));
}

/** Deterministic float in [0,1) for a cell, when a full Rng is overkill. */
export function hash2f(seed: number, x: number, y: number): number {
  return hash2i(seed, x, y) / 4294967296;
}
