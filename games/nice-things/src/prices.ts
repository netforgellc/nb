// Little price tags that pop up where something expensive breaks.
import { STUFF } from './room';
import type { Event } from './sim';

/** From this price on a piece gets a tag. A big one is for what sells for five times its price, and for the showpieces. */
export const DEAR = 200;
/** At most so many at once, this long, and with so much time between two of them, in seconds. */
const MOST = 6;
const LAST = 1.1;
const GAP = 0.09;

/** What to put on a tag for this, or null. */
export function tagOf(e: Event): { paid: number; big: boolean } | null {
  if (e.type === 'break') return e.paid && !e.giant && STUFF[e.kind].price >= DEAR ? { paid: e.paid, big: !!e.lot } : null;
  return e.type === 'crash' && e.paid ? { paid: e.paid, big: true } : null;
}

export class Prices {
  private tags: { el: HTMLElement; x: number; y: number; z: number; age: number }[];
  private wait = 0;

  constructor(host: HTMLElement, private text: (n: number) => string) {
    this.tags = Array.from({ length: MOST }, () => { const el = document.createElement('span'); el.className = 'price'; host.append(el); return { el, x: 0, y: 0, z: 0, age: LAST }; });
  }
  hear(e: Event): void {
    const tag = tagOf(e);
    if (!tag || (this.wait > 0 && !tag.big)) return;
    // The oldest makes room.
    const t = this.tags.reduce((a, b) => (b.age > a.age ? b : a));
    if (t.age < LAST * 0.6 && !tag.big) return;
    Object.assign(t, { x: e.x, y: ('y' in e ? e.y : 1) + 0.7, z: e.z, age: 0 });
    t.el.textContent = this.text(tag.paid);
    t.el.classList.toggle('big', tag.big);
    this.wait = GAP;
  }
  /** `place` says where a spot in the room is on the screen. */
  draw(dt: number, place: (x: number, y: number, z: number) => { x: number; y: number }, calm: boolean): void {
    this.wait -= dt;
    for (const t of this.tags) {
      if (t.age >= LAST) continue;
      t.age += dt;
      const k = Math.min(1, t.age / LAST), at = place(t.x, t.y, t.z), pop = calm ? 1 : k < 0.12 ? 0.6 + (k / 0.12) * 0.5 : Math.max(1, 1.1 - (k - 0.12)), up = calm ? 0 : 34 * k * (2 - k);
      t.el.style.opacity = String(k < 0.7 ? 1 : Math.max(0, (1 - k) / 0.3));
      t.el.style.transform = `translate(${at.x.toFixed(1)}px, ${(at.y - up).toFixed(1)}px) translate(-50%, -50%) scale(${pop.toFixed(3)})`;
    }
  }
  clear(): void { for (const t of this.tags) { t.age = LAST; t.el.style.opacity = '0'; } }
}
