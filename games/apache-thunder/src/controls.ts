// The cockpit controls of the menus. They are ordinary buttons, sliders and check boxes, so keyboards and screen readers know
// them. Here is the rest: a heavier press for the big buttons, knobs that turn, and what all of them sound like.
import type { Panel } from './sound';

/** Seconds a big button takes to go down before anything happens. */
const TRAVEL = 0.18;
/** Degrees either side of straight up. */
const TURN = 135;
const MARKS = 20;

/** Seconds between two clicks of a knob, at least. */
const CLICKS = 0.06;

/** Seconds an open guard waits, and how long you see the switch before it does its work. */
const WAITS = 5;
const THROWN = 0.35;
let play: (n: Panel) => void = () => {};

export function controls(sound: (n: Panel) => void): void {
  play = sound;
  let through = false;
  const at = (e: Event) => (e.target as Element).closest<HTMLButtonElement>('button:not(:disabled, .guard)');
  /** The button that has clicked already, on the way down. */
  let heard: HTMLElement | null = null;
  const down = (b: HTMLElement) => play(b.matches('.main') ? 'main' : 'key_down');
  const up = (b: HTMLElement) => b.matches('.main') || play('key_up');
  document.addEventListener(
    'pointerdown',
    (e) => {
      const b = at(e);
      heard = null;
      // A finger on a list may only want to scroll it
      if (!b || e.button || (e.pointerType !== 'mouse' && b.closest('.scroll'))) return;
      down((heard = b));
      addEventListener('pointerup', () => up(b), { once: true });
    },
    true,
  );
  document.addEventListener(
    'click',
    (e) => {
      const b = at(e);
      if (!b || through) return;
      // From the keyboard, the arcade's buttons or a list
      if (heard !== b && !b.matches('.down')) {
        down(b);
        setTimeout(() => up(b), 80);
      }
      heard = null;
    },
    true,
  );
  document.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.type === 'checkbox') play(t.checked ? 'switch_on' : 'switch_off');
  });
  document.addEventListener(
    'click',
    (e) => {
      const b = (e.target as Element).closest<HTMLButtonElement>('.key.main');
      if (!b || through) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      // While one goes down, the others wait
      if (document.querySelector('.key.main.down')) return;
      b.classList.add('down');
      setTimeout(() => {
        b.classList.remove('down');
        through = true;
        b.click();
        through = false;
      }, TRAVEL * 1000);
    },
    true,
  );
  // The frame round the chosen button is for those who use keys. The page moves the choice along by itself, which showed it to all
  addEventListener('keydown', () => document.body.classList.add('keys'), true);
  addEventListener('pointerdown', () => document.body.classList.remove('keys'), true);
  // Without a listener an iPhone doesn't show that a button is pressed
  document.addEventListener('touchstart', () => {}, { passive: true });
  for (const k of document.querySelectorAll<HTMLElement>('.knob')) knob(k);
}
/** A switch under a red cover, for what can't be undone. The first press lifts the cover, the second throws the switch. */
export function guard(b: HTMLButtonElement, note: HTMLElement, warn: () => string, act: () => void): void {
  // Drawn by the styles, not text: the arcade presses whatever button says Start
  b.dataset.label = b.ariaLabel!;
  b.ariaExpanded = 'false';
  let timer = 0;
  let said = '';
  let warned = '';
  const shut = () => {
    clearTimeout(timer);
    if (b.ariaExpanded === 'false') return;
    b.ariaExpanded = 'false';
    // Once it's thrown, the page it is on goes away
    if (!b.matches('.thrown')) play('cover_shut');
    b.classList.remove('thrown');
    note.classList.remove('warn');
    // Unless the page has been drawn again meanwhile
    if (note.textContent === warned) note.textContent = said;
  };
  b.addEventListener('click', () => {
    if (b.matches('.thrown')) return;
    clearTimeout(timer);
    if (b.ariaExpanded === 'false') {
      said = note.textContent!;
      note.textContent = warned = warn();
      note.classList.add('warn');
      b.ariaExpanded = 'true';
      play('cover_open');
      timer = window.setTimeout(shut, WAITS * 1000);
      return;
    }
    b.classList.add('thrown');
    play('switch_on');
    timer = window.setTimeout(() => {
      // You may have flown on in the meantime
      const here = b.getClientRects().length > 0;
      shut();
      if (here) act();
    }, THROWN * 1000);
  });
  // Anything else you do closes it again
  document.addEventListener('click', (e) => b.contains(e.target as Node) || shut(), true);
  addEventListener('keydown', (e) => ['Enter', 'Space', 'Tab'].includes(e.code) || shut(), true);
}
/** The slider lies unseen over the picture and keeps the value. */
function knob(el: HTMLElement): void {
  const input = el.querySelector('input')!;
  const line = el.querySelector('i')!;
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '-63 -63 126 126');
  const marks = Array.from({ length: MARKS + 1 }, (_, i) => {
    const l = document.createElementNS(NS, 'line');
    const a = ((i / MARKS) * 2 - 1) * TURN;
    const long = i % 5 === 0;
    for (const [k, v] of Object.entries({ y1: long ? -47 : -50, y2: -57, 'stroke-width': long ? 3 : 2, transform: `rotate(${a})` })) l.setAttribute(k, String(v));
    svg.append(l);
    return l;
  });
  el.prepend(svg);
  const draw = () => {
    line.style.transform = `rotate(${(+input.value * 2 - 1) * TURN}deg)`;
    marks.forEach((l, i) => l.classList.toggle('on', +input.value > 0 && i / MARKS <= +input.value + 1e-6));
    input.ariaValueText = `${Math.round(+input.value * 100)}%`;
  };
  const set = (v: number) => {
    input.value = String(v);
    input.dispatchEvent(new Event('input'));
  };
  const mark = () => Math.round(+input.value * MARKS);
  let was = mark();
  let last = 0;
  input.addEventListener('input', () => {
    draw();
    const now = performance.now();
    if (mark() === was || now - last < CLICKS * 1000) return;
    [was, last] = [mark(), now];
    play((['knob_1', 'knob_2', 'knob_3'] as const)[Math.floor(Math.random() * 3)]);
  });
  let from: { x: number; y: number; v: number } | null = null;
  input.addEventListener('pointerdown', (e) => {
    // Or the slider underneath would jump to where you pressed
    e.preventDefault();
    input.focus({ preventScroll: true });
    input.setPointerCapture(e.pointerId);
    from = { x: e.clientX, y: e.clientY, v: +input.value };
  });
  input.addEventListener('pointermove', (e) => from && set(from.v + (e.clientX - from.x + from.y - e.clientY) * 0.007));
  for (const n of ['pointerup', 'pointercancel'] as const) input.addEventListener(n, () => (from = null));
  input.addEventListener('wheel', (e) => (e.preventDefault(), set(+input.value - Math.sign(e.deltaY) * 0.05)), { passive: false });
  input.addEventListener('keydown', (e) => {
    const step = { ArrowUp: 0.05, ArrowRight: 0.05, ArrowDown: -0.05, ArrowLeft: -0.05 }[e.code];
    if (!step) return;
    e.preventDefault();
    set(+input.value + step);
  });
  draw();
}
