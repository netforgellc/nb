// The refit page: what hangs on the wings, and what money can buy.
import { buy, gear, price, SLOTS, UPGRADES, type Save, type SlotItem, type UpgradeId } from './campaign';
import type { Sim } from './sim';

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, words = '', cls = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  e.textContent = words;
  e.className = cls;
  return e;
};
/** `changed` is called after every change, with the helicopter already refitted. */
export function hangar(el: HTMLElement, sim: Sim, save: Save, changed: () => void): void {
  const m = sim.jobs!;
  const home = sim.me.state === 'parked';
  // Keeps the keyboard's place when the page is drawn again
  const at = (document.activeElement as HTMLElement | null)?.dataset?.key;
  const apply = () => {
    sim.refit(gear(save.slots, save.ups));
    changed();
  };
  el.replaceChildren();
  if (!home) el.append(make('p', 'Land at your base to change the load or buy upgrades.', 'note'));
  const wings = make('div', '', 'wings');
  save.slots.forEach((s, i) => {
    const b = make('button', '', 'slot');
    b.type = 'button';
    b.disabled = !home;
    b.dataset.key = `s${i}`;
    b.append(make('i', ['Left tip', 'Left', 'Right', 'Right tip'][i]), make('b', SLOTS[s].name), make('span', SLOTS[s].each));
    b.title = SLOTS[s].good;
    b.onclick = () => {
      const l = Object.keys(SLOTS) as SlotItem[];
      save.slots[i] = l[(l.indexOf(s) + 1) % l.length];
      apply();
    };
    wings.append(b);
  });
  const g = sim.gear;
  const sum = `${g.rockets} rockets, ${g.missiles} guided, ${g.air} air-to-air, ${g.seats} seats, ${Math.round(g.fuel / 60)} min of fuel`;
  el.append(wings, make('p', home ? `Tap a slot to change it. Now: ${sum}.` : `Now: ${sum}.`, 'note'));
  const bad = m.warn(m.current, save.slots);
  if (bad) el.append(make('p', bad, 'warn'));
  const list = make('ul', '', 'ups');
  for (const id of Object.keys(UPGRADES) as UpgradeId[]) {
    const u = UPGRADES[id];
    const n = save.ups[id];
    const cost = price(save, id);
    const li = make('li');
    const words = make('div');
    const name = make('b', u.name);
    const dots = make('i', '\u25CF'.repeat(n) + '\u25CB'.repeat(3 - n));
    dots.ariaLabel = `level ${n} of 3`;
    name.append(dots);
    words.append(name, make('span', cost === null ? u.levels[2] : u.levels[n]));
    const b = make('button', cost === null ? 'Full' : `$${cost}`);
    b.type = 'button';
    b.dataset.key = id;
    b.ariaLabel = cost === null ? `${u.name} complete` : `Buy ${u.name} level ${n + 1} for ${cost} dollars`;
    b.disabled = !home || cost === null || cost > save.cash;
    b.onclick = () => {
      if (!buy(save, id)) return;
      m.cash = save.cash;
      apply();
    };
    li.append(words, b);
    list.append(li);
  }
  el.append(list);
  if (at) (el.querySelector(`[data-key="${at}"]`) as HTMLElement | null)?.focus({ preventScroll: true });
}
