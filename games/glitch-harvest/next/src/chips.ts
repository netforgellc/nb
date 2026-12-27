// Upgrades: chips picked after every third delivery. They last for one run.
import type { Rng } from './board';

export type Chip = 'magnet' | 'motor' | 'double' | 'crystal' | 'stems' | 'glue' | 'arm' | 'refund' | 'grip';
/** `most` is how often each can be picked in one run. */
export const CHIPS: Record<Chip, { name: string; what: string; most: number }> = {
  magnet: { name: 'Magnet', what: 'Fruit joins from further away', most: 3 },
  motor: { name: 'Motor', what: 'A long line slows you less', most: 3 },
  double: { name: 'Double throw', what: 'One fruit makes two shots', most: 1 },
  crystal: { name: 'Clock crystal', what: '1 more second for every 4 fruit', most: 3 },
  stems: { name: 'Tough stems', what: 'The first cut after each delivery does nothing', most: 1 },
  glue: { name: 'Glue', what: 'Fruit you drop lies there longer', most: 2 },
  arm: { name: 'Spring arm', what: 'Throw faster and further', most: 2 },
  refund: { name: 'Refund', what: '1 in 3 hits gives the fruit back', most: 2 },
  grip: { name: 'Tread grip', what: 'Slide less on ice and slopes', most: 1 },
};
/** What fills the places when too few chips are left. */
export type Extra = 'points' | 'seconds';
export type Offer = Chip | Extra;
export const EVERY = 3;

export type Owned = Record<Chip, number>;
export const none = (): Owned => ({ magnet: 0, motor: 0, double: 0, crystal: 0, stems: 0, glue: 0, arm: 0, refund: 0, grip: 0 });

export function deal(owned: Owned, rng: Rng): Offer[] {
  const left = (Object.keys(CHIPS) as Chip[]).filter((c) => owned[c] < CHIPS[c].most);
  const out: Offer[] = [];
  while (out.length < 3 && left.length) out.push(left.splice(Math.floor(rng() * left.length), 1)[0]);
  if (out.length < 3) out.push('points');
  if (out.length < 3) out.push('seconds');
  return out;
}
