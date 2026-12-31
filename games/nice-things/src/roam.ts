// Menus with the arrow keys, and with the buttons of the arcade console, which sends made-up key presses. A browser
// does nothing with those by itself, so choosing is done here too.
const WAYS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** Move to the nearest thing in that direction, or choose the one we are on. Says whether it did something. */
export function roam(e: KeyboardEvent, within: HTMLElement): boolean {
  const all = [...within.querySelectorAll<HTMLButtonElement | HTMLInputElement>('button, input')].filter((q) => q.getClientRects().length && !q.disabled),
    at = all.find((q) => q === document.activeElement),
    way = WAYS[e.code];
  // B on the console is the toss in the game. On a card it chooses, because A always presses Start.
  const choose = e.code === 'Enter' || e.code === 'Space' || (e.code === 'KeyQ' && !e.isTrusted);
  if (!way) {
    const box = at instanceof HTMLInputElement && at.type === 'checkbox';
    // Real key presses already work on buttons
    if (!at || !choose || (e.isTrusted && !(box && e.code === 'Enter'))) return false;
    at.click();
    return true;
  }
  document.body.classList.add('keys');
  if (at instanceof HTMLInputElement && at.type === 'range' && way[0]) {
    if (e.isTrusted) return false;
    at[way[0] > 0 ? 'stepUp' : 'stepDown']();
    at.dispatchEvent(new Event('input'));
    at.dispatchEvent(new Event('change'));
    return true;
  }
  if (!at) {
    // The big button first, wherever it is.
    (all.find((q) => q.classList.contains('first')) ?? all[0])?.focus({ preventScroll: true });
    return true;
  }
  const a = at.getBoundingClientRect(),
    far = (q: HTMLElement) => {
      const b = q.getBoundingClientRect(),
        x = (b.left + b.right - a.left - a.right) / 2,
        y = (b.top + b.bottom - a.top - a.bottom) / 2,
        ahead = x * way[0] + y * way[1],
        // Things beside each other don't count as below or above
        gap = way[0] ? Math.max(0, Math.abs(y) - (a.height + b.height) / 2) : Math.max(0, Math.abs(x) - (a.width + b.width) / 2),
        off = Math.abs(way[0] ? y : x);
      return ahead < 5 || (way[0] && off > a.height / 2 && off > b.height / 2) ? Infinity : ahead + gap * 3 + off * 0.3;
    },
    next = all.filter((q) => q !== at).reduce<HTMLElement | null>((best, q) => (far(q) < (best ? far(best) : Infinity) ? q : best), null);
  next?.focus();
  return true;
}
addEventListener('keydown', (e) => { if (e.code === 'Tab') document.body.classList.add('keys'); });
addEventListener('pointerdown', () => document.body.classList.remove('keys'));
