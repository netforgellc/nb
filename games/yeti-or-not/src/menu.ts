// The parts of the lodge menu that are made from lists, and moving through it with the arrow keys or D-pad.
import { CAVE, ZONE } from './mountain';
import { T } from './sim';

const PLACES: [string, number][] = [
  ['The top', 0],
  ['Just before the yeti', ZONE - T.hunt[0] - T.warn - 40],
  ['Ski village', ZONE + 5],
  ['Frozen lake', ZONE * 2 + 5],
  ['Ice cave', ZONE * 2 + CAVE - 40],
  ['Night ridge', ZONE * 3 + 5],
  ['Second time round', ZONE * 4 + 5],
];

export const fillMenu = {
  places(from: HTMLSelectElement): void {
    from.append(...PLACES.map(([name, y]) => new Option(name, String(y))));
  },
};

/** Moves to the nearest button in the direction of an arrow key. */
export function move(e: KeyboardEvent, host: HTMLElement): void {
  const now = document.activeElement as HTMLElement;
  const side = e.code === 'ArrowLeft' || e.code === 'ArrowRight';
  if (side && (now instanceof HTMLInputElement && now.type === 'range')) return; // moves the slider
  e.preventDefault();
  const all = [...host.querySelectorAll<HTMLElement>('button, input, select')].filter((b) => b.getClientRects().length && !(b as HTMLButtonElement).disabled);
  if (!host.contains(now) || now === document.body || !all.includes(now)) return all[0]?.focus();
  const a = now.getBoundingClientRect();
  const [dx, dy] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.code as 'ArrowLeft'] ?? [0, 0];
  let best: HTMLElement | null = null;
  let least = Infinity;
  for (const b of all) {
    const r = b.getBoundingClientRect();
    const [x, y] = [r.x + r.width / 2 - a.x - a.width / 2, r.y + r.height / 2 - a.y - a.height / 2];
    const along = x * dx + y * dy;
    if (b === now || along < 6) continue;
    const far = along + Math.abs(x * dy + y * dx) * (side ? 4 : 0.4);
    if (far < least) [best, least] = [b, far];
  }
  best?.focus({ preventScroll: true });
  if (host.scrollHeight > host.clientHeight || best?.closest('.sign')) best?.scrollIntoView({ block: 'nearest' });
}
