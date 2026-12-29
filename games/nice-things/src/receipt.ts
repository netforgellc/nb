// What the bill says. The lines, apart from the page that prints them.
import type { Sim } from './sim';

const NAMES: Record<string, string> = { cup: 'Teacups', plate: 'Plates', bowl: 'Bowls', teapot: 'Teapots', vase: 'Vases', table: 'Tables', shelf: 'Shelves' };
const NOTES: Record<string, string[]> = {
  cup: ['One was only looked at.', 'The saucers are heartbroken.'],
  plate: ['Dinner is cancelled.', 'It was a set. Was.'],
  bowl: ['Soup will be served in hats.', 'Now mostly rims.'],
  teapot: ['Short, stout, gone.', "Grandmother's. All of them."],
  vase: ['The flowers send their regards.', 'Insured until this morning.'],
  table: ['They only stood there.', 'Tablecloths: slightly creased.'],
  shelf: ['They leaned on each other.', 'Some assembly required.'],
};
export const money = (n: number) => '$' + Math.round(n).toLocaleString('en-US');
export interface Line { name: string; n: number; cost: string; note?: string }

/** Two or three of the lines carry a remark, so that it stays short enough for a phone. */
export function lines(sim: Pick<Sim, 'counts'>, pick: (n: number) => number = (n) => Math.floor(Math.random() * n)): Line[] {
  const rows = Object.keys(NAMES).filter((k) => sim.counts[k as keyof Sim['counts']]);
  const at = pick(3);
  return rows.map((k, i) => { const c = sim.counts[k as keyof Sim['counts']]!; return { name: NAMES[k]!, n: c.n, cost: money(c.cost), note: i % 3 === at ? NOTES[k]![pick(NOTES[k]!.length)] : undefined }; });
}
