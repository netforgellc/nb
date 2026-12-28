// Zone 4, the oil fields at night. The land comes from the desert coast's recipe, with its own places on it.
import { attempt as coast } from './coast';
import { check } from './check';
import { lampPosts, searchlights } from './lamps';
import type { Zone } from './zone';

export const attempt = (seed: number, tries: number): ReturnType<typeof coast> => {
  const made = coast(seed ^ 0x0179, tries, true);
  made.zone.seed = seed;
  return {
    zone: made.zone,
    finish: () => {
      made.finish();
      searchlights(made.zone);
      lampPosts(made.zone);
    },
  };
};

/** Makes maps from one seed until one passes every check. */
export function makeOil(seed: number, most = 14): Zone {
  let best: ReturnType<typeof attempt> | null = null;
  for (let tries = 0; tries < most; tries++) {
    let made: ReturnType<typeof attempt>;
    try {
      made = attempt(seed, tries);
    } catch (e) {
      if (e instanceof TypeError || e instanceof RangeError) throw e;
      continue;
    }
    made.zone.faults = check(made.zone);
    if (!best || made.zone.faults.length < best.zone.faults.length) best = made;
    if (!made.zone.faults.length) break;
  }
  if (!best) throw new Error(`Seed ${seed} makes no map`);
  best.finish();
  return best.zone;
}
