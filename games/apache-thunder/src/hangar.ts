// Two screens at your base: what hangs on the wings, and what money can buy.
import { studio } from './booth';
import { buy, gear, price, SLOTS, UPGRADES, type Save, type SlotItem, type UpgradeId } from './campaign';
import type { Sim } from './sim';

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, words = '', cls = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  e.textContent = words;
  e.className = cls;
  return e;
};
/** The wing slot that is being changed, or -1. */
let open = -1;
const WHERE = ['Left tip', 'Left inner', 'Right inner', 'Right tip'];
const button = (cls: string, key: string, off: boolean, f: () => void): HTMLButtonElement => {
  const b = make('button', '', cls);
  b.type = 'button';
  b.dataset.key = key;
  b.disabled = off;
  b.onclick = f;
  return b;
};
const photo = (id: SlotItem | UpgradeId): HTMLImageElement => {
  const i = make('img');
  i.alt = '';
  i.src = studio()?.part(id) ?? '';
  return i;
};
export type Bay = 'weapons' | 'upgrades';
/** `changed` is called after every change, with the helicopter already refitted. */
export function hangar(el: HTMLElement, purse: HTMLElement, which: Bay, sim: Sim, save: Save, changed: () => void): void {
  const m = sim.jobs!;
  const home = sim.me.state === 'parked';
  // The saved game waits while a job is running against the clock, but the money is yours already
  save.cash = m.cash;
  if (!home) open = -1;
  // Keeps the keyboard's place, and how far you have scrolled, when the page is drawn again
  const at = (document.activeElement as HTMLElement | null)?.dataset?.key;
  const again = (key = at) => {
    draw();
    if (key) (el.querySelector(`[data-key="${key}"]`) as HTMLElement | null)?.focus({ preventScroll: true });
  };
  const apply = () => {
    sim.refit(gear(save.slots, save.ups));
    changed();
  };
  const draw = () => {
    purse.replaceChildren(make('b', `$${save.cash}`), make('span', home ? 'to spend' : 'Land at your base to change anything'));

    el.replaceChildren(...(which === 'weapons' ? weapons() : upgrades()));
  };
  const weapons = (): HTMLElement[] => {
    const g = sim.gear;
    // The close-ups first: they are taken with the same camera as the big picture
    for (const id of Object.keys(SLOTS) as SlotItem[]) studio()?.part(id);
    const bench = make('div', '', 'bench');
    const spots = studio()?.helicopter(save.slots, save.ups, open, innerHeight < 500) ?? save.slots.map((_, i) => ({ x: 14 + i * 24, y: 50 }));
    const pic = studio()?.canvas;
    if (pic) {
      pic.ariaHidden = 'true';
      bench.append(pic);
    }
    spots.forEach((p, i) => {
      const dot = make('i', '', open === i ? 'spot on' : 'spot');
      dot.style.left = `${p.x}%`;
      dot.style.top = `${p.y}%`;
      bench.append(dot);
    });
    const wings = make('div', '', 'wings');
    save.slots.forEach((s, i) => {
      const b = button('slot', `s${i}`, !home, () => {
        open = open === i ? -1 : i;
        again(`s${i}`);
        el.querySelector('.choose')?.scrollIntoView({ block: 'center' });
      });
      b.ariaExpanded = String(open === i);
      b.append(make('i', WHERE[save.slots.length > 2 ? i : i + 1]), photo(s), make('b', SLOTS[s].name), make('span', home ? (open === i ? 'Choosing' : 'Change') : SLOTS[s].each, 'key'));
      wings.append(b);
    });
    const parts: HTMLElement[] = [bench, wings];
    if (open >= 0) {
      const box = make('div', '', 'choose');
      box.append(make('p', `${WHERE[save.slots.length > 2 ? open : open + 1]} wing: pick what hangs there`));
      const list = make('div');
      for (const id of Object.keys(SLOTS) as SlotItem[]) {
        const now = save.slots[open] === id;
        const b = button('pick', `p${id}`, false, () => {
          const key = `s${open}`;
          save.slots[open] = id;
          open = -1;
          apply();
          (el.querySelector(`[data-key="${key}"]`) as HTMLElement | null)?.focus({ preventScroll: true });
        });
        b.ariaPressed = String(now);
        const words = make('div');
        words.append(make('b', SLOTS[id].name), make('em', `+ ${SLOTS[id].each.replace(' more', '')}`), make('span', SLOTS[id].good));
        b.append(photo(id), words);
        b.append(make('span', now ? 'On now' : 'Fit', 'key'));
        list.append(b);
      }
      box.append(list);
      parts.push(box);
    }
    const sums = make('p', '', 'sums');
    for (const [n, words] of [[g.rockets, 'rockets'], [g.missiles, 'guided'], [g.air, 'air-to-air'], [g.seats, 'seats'], [Math.round(g.fuel / 60), 'min of fuel']] as const) {
      const s = make('span', words);
      s.prepend(make('b', String(n)));
      sums.append(s);
    }
    parts.push(sums);
    const bad = m.warn(m.current, save.slots);
    if (bad) parts.push(make('p', bad, 'warn'));
    return parts;
  };
  const upgrades = (): HTMLElement[] => {
    const list = make('ul', '', 'ups');
    for (const id of Object.keys(UPGRADES) as UpgradeId[]) {
      const u = UPGRADES[id];
      const n = save.ups[id];
      const cost = price(save, id);
      const short = cost === null ? 0 : cost - save.cash;
      const li = make('li', '', cost === null ? 'full' : '');
      const bars = make('i', '', 'bars');
      bars.role = 'img';
      bars.ariaLabel = `Level ${n} of ${u.levels.length}`;
      for (let k = 0; k < u.levels.length; k++) bars.append(make('i', '', k < n ? 'on' : ''));
      const head = make('div', '', 'head');
      head.append(make('b', u.name), bars);
      const words = make('div', '', 'words');
      words.append(head);
      if (n) words.append(make('span', u.levels[n - 1], 'have'));
      if (cost !== null) words.append(make('span', u.levels[n], 'next'));
      const b = button('buy key', id, !home || cost === null || short > 0, () => {
        if (!buy(save, id)) return;
        m.cash = save.cash;
        apply();
      });
      b.append(make('b', cost === null ? 'Complete' : `$${cost}`), make('span', cost === null ? '' : short > 0 ? `$${short} short` : 'Buy'));
      b.ariaLabel = cost === null ? `${u.name} complete` : `Buy ${u.name} level ${n + 1} for ${cost} dollars`;
      const glass = make('div', '', 'glass');
      glass.append(photo(id), words);
      li.append(glass, b);
      list.append(li);
    }
    return [list];
  };
  again();
}
