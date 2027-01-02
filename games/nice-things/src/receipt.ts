// What the bill says. The lines, apart from the page that prints them.
import type { Sim } from './sim';

const NAMES: Record<string, string> = { cup: 'Teacups', plate: 'Plates', bowl: 'Bowls', teapot: 'Teapots', vase: 'Vases', table: 'Tables', shelf: 'Shelves', platter: 'Platters', tureen: 'Tureens', bigpot: 'Giant teapots', urn: 'Urns', jug: 'Jugs', swan: 'Swans', piggy: 'Piggy banks', cakestand: 'Cake stands', bust: 'Busts of the owner', poodle: 'Porcelain poodles', floorvase: 'Floor vases', teaset: 'Cups with saucers', caddy: 'Tea caddies', samovar: 'Samovars', cake: 'Porcelain cakes', flamingo: 'Porcelain flamingos', gnome: 'Porcelain gnomes', throne: 'Porcelain thrones', bath: 'Bathtubs', elephant: 'Porcelain elephants', egg: 'Jeweled eggs', clock: 'Mantel clocks', lion: 'Guardian lions', likeness: 'Statues of a bull', crate: 'Crates, unopened', piano: 'Grand pianos', chandelier: 'Chandeliers', roller: 'Elephants on wheels', giantplate: 'Giant plates', broom: 'Sweepers', can: 'Soup cans', cereal: 'Cereal, hand-rolled', jam: 'Heirloom jam', milk1: 'Milk, single cow', soda: 'Vintage sodas', eggs: 'Eggs, by the half dozen', melon: 'Hand-raised melons', orange: 'Oranges, polished', shopper: 'Shoppers' };
const NOTES: Record<string, string[]> = {
  cup: ['One was only looked at.', 'The saucers are heartbroken.'],
  plate: ['Dinner is cancelled.', 'It was a set. Was.'],
  bowl: ['Soup will be served in hats.', 'Now mostly rims.'],
  teapot: ['Short, stout, gone.', "Grandmother's. All of them."],
  vase: ['The flowers send their regards.', 'Insured until this morning.'],
  table: ['They only stood there.', 'Tablecloths: slightly creased.'],
  platter: ['Each one took a week to paint.', 'They fed forty.'],
  tureen: ['Whoever ordered it can stop waiting.', 'The lid survived. No, it did not.'],
  bigpot: ['Tea for thirty, now for none.', 'There was only one like it. Several times.'],
  urn: ['It was empty. We hope.', 'Older than the shop.'],
  jug: ['The milk is on its own now.', 'Handles sold separately.'],
  swan: ['They used to mate for life.', 'Not a feather left in place.'],
  piggy: ['They were saving for a rainy day.', 'Contents: one button.'],
  cakestand: ['The cakes were porcelain too.', 'Let them eat crumbs.'],
  bust: ['A speaking likeness. It said crash.', 'He sat eleven weeks for it.'],
  poodle: ['Very good dogs. Were.', 'Best in show, until today.'],
  floorvase: ['Umbrellas will have to go elsewhere.', 'Somebody was hiding in one. Kidding.'],
  teaset: ['Milk in first, then the bull.', 'Pinkies were out at the time.'],
  caddy: ['Now it is loose leaf.', 'Earl Grey is all over the place.'],
  samovar: ['It had just come to the boil.', 'A gift from a grand duchess.'],
  cake: ['Nobody had saved room for it.', 'Three layers. Then one.'],
  flamingo: ['Neither had a leg to stand on.', 'They came as a pair. They left as gravel.'],
  gnome: ['They saw nothing. They will say nothing.', 'The garden is unguarded.'],
  throne: ['Out of order.', 'Please use the one upstairs.'],
  bath: ['The plug survived.', 'It held water until noon.'],
  elephant: ['It would have remembered this.', 'Everybody had been talking about it.'],
  egg: ['Nobody could put it together again.', 'Made for an empress. Over easy.'],
  clock: ['Right twice a day, until today.', 'Time of breakage: approximately now.'],
  lion: ['Guarded the hall for 300 years. Not from bulls.', 'Neither of them moved.'],
  likeness: ['A striking resemblance.', 'He did not recognize himself.'],
  crate: ['Marked FRAGILE on six sides.', 'This way up, it said.'],
  piano: ['Slightly out of tune.', 'It played itself. Once.'],
  chandelier: ['It lit up the whole yard, briefly.', '4,000 crystals. Now 40,000.'],
  roller: ['The wheels are fine.', 'It never forgot how to brake. It never knew.'],
  broom: ['It was only trying to help.', 'It had nearly finished.'],
  giantplate: ['For giant sandwiches.', 'Lovely row. Was.'],
  can: ['Dented. Half price, he was told.', 'They were alphabetical.'],
  cereal: ['Now with extra crunch.', 'The toy inside survived.'],
  jam: ['Everybody was in it.', 'Spread a little thin.'],
  milk1: ['Nobody cried.', 'Best before: just now.'],
  soda: ['Do not shake, it said.', 'Launched successfully.'],
  eggs: ['He did walk on them.', 'Scrambled, on the house.'],
  melon: ['Each had its own name.', 'They were on a roll.'],
  orange: ['Freshly squeezed.', 'Nothing rhymes with what he did.'],
  shopper: ['Slightly rearranged.', 'Express lane.'],
  shelf: ['They leaned on each other.', 'Some assembly required.'],
};
/** From a billion on it is shortened, or it would run off a phone. */
export const money = (n: number) => (n >= 1e9 ? `$${(Math.floor(n / 1e6) / 1e3).toLocaleString('en-US', { minimumFractionDigits: 3 })} billion` : '$' + Math.round(n).toLocaleString('en-US'));
export interface Line { name: string; n: number; cost: string; note?: string }

/** Two or three of the lines carry a remark, so that it stays short enough for a phone. */
export function lines(sim: Pick<Sim, 'counts'>, pick: (n: number) => number = (n) => Math.floor(Math.random() * n)): Line[] {
  const rows = Object.keys(NAMES).filter((k) => sim.counts[k as keyof Sim['counts']]);
  // The dearest eight. The rest goes on one line, or the bill outgrows a phone.
  const cost = (k: string) => sim.counts[k as keyof Sim['counts']]!.cost;
  const top = [...rows].sort((a, b) => cost(b) - cost(a)).slice(0, rows.length > 9 ? 8 : 9), rest = rows.filter((k) => !top.includes(k)), at = pick(3);
  const out: Line[] = rows.filter((k) => top.includes(k)).map((k, i) => { const c = sim.counts[k as keyof Sim['counts']]!; return { name: NAMES[k]!, n: c.n, cost: money(c.cost), note: i % 3 === at ? NOTES[k]![pick(NOTES[k]!.length)] : undefined }; });
  if (rest.length) out.push({ name: 'Odds and ends', n: rest.reduce((n, k) => n + sim.counts[k as keyof Sim['counts']]!.n, 0), cost: money(rest.reduce((n, k) => n + cost(k), 0)) });
  return out;
}
