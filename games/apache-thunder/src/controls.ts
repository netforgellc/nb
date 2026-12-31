// The cockpit controls of the menus. They are ordinary buttons, sliders and check boxes, so keyboards and screen readers know
// them. Here is what only the looks need: a heavier press for the big buttons, and knobs that turn.

/** Seconds a big button takes to go down before anything happens. */
const TRAVEL = 0.18;
/** Degrees either side of straight up. */
const TURN = 135;
const MARKS = 20;

/** `touched` is called at the start of a press on a big button. */
export function controls(touched: () => void): void {
  let through = false;
  document.addEventListener(
    'click',
    (e) => {
      const b = (e.target as Element).closest<HTMLButtonElement>('.key.main');
      if (!b || through) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      // While one goes down, the others wait
      if (document.querySelector('.key.main.down')) return;
      touched();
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
  input.addEventListener('input', draw);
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
