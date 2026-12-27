// Moving through the lodge menu with the arrow keys or D-pad.
/** Moves to the nearest button in the direction of an arrow key. */
export function move(e: KeyboardEvent, host: HTMLElement): void {
  const now = document.activeElement as HTMLElement;
  const side = e.code === 'ArrowLeft' || e.code === 'ArrowRight';
  if (side && (now instanceof HTMLInputElement && now.type === 'range')) return; // moves the slider
  e.preventDefault();
  const all = [...host.querySelectorAll<HTMLElement>('button:not([tabindex="-1"]), input')].filter((b) => b.getClientRects().length && !(b as HTMLButtonElement).disabled);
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
