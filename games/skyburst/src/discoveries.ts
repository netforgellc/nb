// The discovery book, open in your hands. Its pages turn the same way as the catalog's.
import { inWords, page, pagesFor, TITLE } from './book';
import { OpenBook, TAB, type BookHooks, type Pen } from './openbook';
import type { Shelf } from './shelf';

export class DiscoveryView extends OpenBook {
  /** Pages side by side, and effects on each. */
  private across = 1;
  private per = 3;
  constructor(
    private shelf: Shelf,
    touch: boolean,
    hooks: BookHooks,
  ) {
    super(touch, hooks, 'book', '#7a1a16');
  }
  get words(): string {
    const first = this.page * this.across;
    return Array.from({ length: this.across }, (_, i) => (first + i < pagesFor(this.per) ? inWords(first + i, this.shelf, this.per) : '')).join(' ');
  }
  protected look(): string {
    return Object.entries(this.shelf.firsts).map(([k, v]) => k + v.name).join() + this.shelf.found.size;
  }
  protected tabs(g: Pen, w: number): string {
    this.tab(g, TITLE, { x: 8, y: 0, w: Math.min(260, w - 3), h: TAB }, '#a3211b', true, 17);
    return '#a3211b';
  }
  protected print(g: Pen, w: number, h: number, both: boolean): number {
    this.across = both ? 2 : 1;
    // Upright phones get fewer effects on a page, in bigger letters
    this.per = both ? Math.min(4, Math.max(2, Math.floor(h / 92))) : 3;
    const all = pagesFor(this.per);
    const turns = Math.ceil(all / this.across);
    this.page = Math.min(this.page, turns - 1);
    const wide = w / this.across;
    for (let i = 0; i < this.across; i++) {
      const n = this.page * this.across + i;
      if (n >= all) break;
      g.save();
      g.translate(i * wide, TAB + 10);
      page(g, n, wide, h - 4, this.shelf, this.per);
      g.restore();
    }
    return turns;
  }
}
