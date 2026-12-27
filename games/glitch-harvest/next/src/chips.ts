// Upgrades: chips picked after every third delivery. They last for one run. The more fruit those three deliveries
// brought in, the better the chips on offer.
import type { Rng } from './board';

export type Chip = 'magnet' | 'motor' | 'double' | 'crystal' | 'stems' | 'glue' | 'arm' | 'refund' | 'grip';
/** 0 copper, 1 silver, 2 gold. */
export type Tier = 0 | 1 | 2;
/** `from` is the fruit needed over the three deliveries. Points and seconds are what the fillers give. */
export const TIERS = [
  { name: 'Copper', from: 0, points: 250, seconds: 5 },
  { name: 'Silver', from: 15, points: 500, seconds: 10 },
  { name: 'Gold', from: 36, points: 1500, seconds: 15 },
] as const;
export const tierFor = (fruit: number): Tier => (fruit >= TIERS[2].from ? 2 : fruit >= TIERS[1].from ? 1 : 0);

/** `most` is how often each can be picked in one run, `tier` the lowest tier that offers it. */
export const CHIPS: Record<Chip, { name: string; what: string; most: number; tier: Tier }> = {
  magnet: { name: 'Magnet', what: 'Fruit joins from further away', most: 3, tier: 0 },
  motor: { name: 'Motor', what: 'A long line slows you less', most: 3, tier: 1 },
  double: { name: 'Double throw', what: 'One fruit makes two shots', most: 1, tier: 2 },
  crystal: { name: 'Clock crystal', what: '1 more second for every 4 fruit', most: 3, tier: 1 },
  stems: { name: 'Tough stems', what: 'The first cut after each delivery does nothing', most: 1, tier: 2 },
  glue: { name: 'Glue', what: 'Fruit you drop lies there longer', most: 2, tier: 0 },
  arm: { name: 'Spring arm', what: 'Throw faster and further', most: 2, tier: 0 },
  refund: { name: 'Refund', what: '1 in 3 hits gives the fruit back', most: 2, tier: 1 },
  grip: { name: 'Tread grip', what: 'Slide less on ice and slopes', most: 1, tier: 0 },
};
/** What fills the places when too few chips are left. */
export type Extra = 'points' | 'seconds';
export type Offer = Chip | Extra;
export const EVERY = 3;

export type Owned = Record<Chip, number>;
export const none = (): Owned => ({ magnet: 0, motor: 0, double: 0, crystal: 0, stems: 0, glue: 0, arm: 0, refund: 0, grip: 0 });

/** Picks at gold count double, where a chip can be had more than once. */
export const worth = (chip: Chip, tier: Tier, owned: Owned) => Math.min(tier === 2 ? 2 : 1, CHIPS[chip].most - owned[chip]);

export function deal(owned: Owned, rng: Rng, tier: Tier): Offer[] {
  const left = (Object.keys(CHIPS) as Chip[]).filter((c) => owned[c] < CHIPS[c].most && CHIPS[c].tier <= tier);
  const out: Offer[] = [];
  // At least one that only this tier or better can offer, while there are any.
  const best = left.filter((c) => CHIPS[c].tier === tier);
  if (best.length) out.push(...left.splice(left.indexOf(best[Math.floor(rng() * best.length)]), 1));
  while (out.length < 3 && left.length) out.push(left.splice(Math.floor(rng() * left.length), 1)[0]);
  if (out.length < 3) out.push('points');
  if (out.length < 3) out.push('seconds');
  return out;
}
