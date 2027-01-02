import './trouble';
import { Ground } from './ground';
import { Sim, still } from './sim';
import { View } from './view';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const ask = new URLSearchParams(location.search), testing = ask.has('test') && ask.get('test') !== 'live';
const touch = matchMedia('(pointer: coarse)').matches || ask.has('touch');
const kept = (() => { try { return JSON.parse(localStorage.getItem('voxel-space') ?? '{}') as { steady?: boolean; rate?: boolean }; } catch { return {}; } })();
const keep = () => { try { localStorage.setItem('voxel-space', JSON.stringify({ steady: view.steady, rate: !$('fps').hidden })); } catch { /* private browsing */ } };

const given = Number(ask.get('seed'));
let seed = Number.isSafeInteger(given) && given > 0 ? given : 1 + Math.floor(Math.random() * 99999);
let sim = new Sim(new Ground(seed));
const small = Math.min(screen.width, screen.height) < 700;
const view = new View($('view'), sim, small);
const by = still();
by.yaw = sim.ship.yaw;
let playing = false, seen = false;

// ---------- picture size: drops a step when the device can't keep up ----------
const steps = [Math.min(devicePixelRatio, 2), 1.5, 1.2, 1].filter((r, i) => i === 0 || r < Math.min(devicePixelRatio, 2));
let step = 0, slow = 0;
const size = () => view.size(innerWidth, innerHeight, steps[step]!);
addEventListener('resize', size);
size();

// ---------- menu ----------
$('how').textContent = touch
  ? 'Green stains lead to ore. Plant charges, back off, then Boom. Too close shatters the ore. Hold Beam to pull it in.\n\nLeft thumb flies. Drag on the right to aim.'
  : 'Green stains lead to ore. Plant charges, back off, then set them off. Too close shatters the ore.\n\nWASD fly · Mouse aim · Left click plant · E boom\nHold right click for the beam · Space rise · Shift sink';
const told = () => { $('seed').textContent = `Map ${seed}`; };
function show(open: boolean): void {
  playing = !open;
  $('card').hidden = !open; $('hud').hidden = open;
  letGo();
  if (open) { $('go').textContent = seen ? 'Resume' : 'Play'; if (document.pointerLockElement) document.exitPointerLock(); $('go').focus(); }
  else { seen = true; ($('go')).blur(); grab(); }
}
function map(next: number): void {
  seed = next;
  sim = new Sim(new Ground(seed)); view.use(sim); view.fx.shake = 0;
  by.yaw = sim.ship.yaw; by.pitch = -0.35;
  told(); tally(); lesson = 0; show(false);
}
const grab = () => { if (!touch && !testing) { try { void Promise.resolve(view.gl.domElement.requestPointerLock()).catch(() => {}); } catch { /* drag to look instead */ } } };
$('go').onclick = () => show(false);
$('fresh').onclick = () => map(1 + Math.floor(Math.random() * 99999));
$('reset').onclick = () => map(seed);
$('pause').onclick = () => show(true);
const steady = $<HTMLInputElement>('steady'), rate = $<HTMLInputElement>('rate');
steady.checked = view.steady = kept.steady ?? matchMedia('(prefers-reduced-motion: reduce)').matches;
rate.checked = kept.rate ?? true; $('fps').hidden = !rate.checked;
steady.onchange = () => { view.steady = steady.checked; keep(); };
rate.onchange = () => { $('fps').hidden = !rate.checked; keep(); };

// ---------- what the player does ----------
const keys = new Set<string>();
let stickX = 0, stickY = 0, holdBeam = false, holdUp = false, holdDown = false;
function letGo(): void {
  keys.clear(); stickX = stickY = 0; holdBeam = holdUp = holdDown = false; mouse = 0;
  thumb = look = null; $('ring').querySelector('i')!.style.transform = '';
  for (const b of document.querySelectorAll('#touch button')) b.classList.remove('on');
}
const plant = () => { if (playing && sim.plant(by.yaw, by.pitch)) learn(0); };
let lastBlast = 0;
const boom = () => {
  if (!playing) return;
  const t = performance.now();
  if (sim.boom()) { lastBlast = performance.now() - t; learn(1); }
};
const turn = (dx: number, dy: number, k: number) => {
  by.yaw -= dx * k; by.pitch = Math.min(0.55, Math.max(-1.25, by.pitch - dy * k));
};

addEventListener('keydown', (e) => {
  if (e.code === 'Escape') { if (!document.pointerLockElement) show(playing); return; }
  if (!playing) return;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'KeyE') boom();
  if (e.code === 'KeyF') plant();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { if (playing && !testing) show(true); });
addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && playing && !touch) show(true); });

// Mouse. The buttons are read on every event, because a second button pressed arrives only as a move.
let mouse = 0;
const canvas = view.gl.domElement;
function press(e: PointerEvent): void {
  const was = mouse; mouse = e.buttons;
  if (mouse & 1 && !(was & 1)) plant();
  holdBeam = (mouse & 2) > 0;
}
for (const t of ['pointerdown', 'pointermove', 'pointerup'] as const) addEventListener(t, (e) => {
  if (e.pointerType !== 'mouse' || !playing || (e.target instanceof HTMLButtonElement)) return;
  if (t === 'pointerdown' && !document.pointerLockElement) grab();
  press(e);
  if (t === 'pointermove' && (document.pointerLockElement || e.buttons || testing)) {
    // Browsers sometimes report one huge jump when the mouse is caught
    if (Math.hypot(e.movementX, e.movementY) < 260) turn(e.movementX, e.movementY, 0.0023);
  }
});

// Touch: the left side flies, everywhere else aims
let thumb: { id: number; x: number; y: number } | null = null, look: { id: number; x: number; y: number } | null = null;
$('touch').hidden = !touch;
canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' || !playing) return;
  const r = $('ring').getBoundingClientRect();
  if (!thumb && e.clientX < innerWidth * 0.45 && e.clientY > r.top - 90) { thumb = { id: e.pointerId, x: r.x + r.width / 2, y: r.y + r.height / 2 }; steer(e); }
  else if (!look) look = { id: e.pointerId, x: e.clientX, y: e.clientY };
});
function steer(e: PointerEvent): void {
  const dx = e.clientX - thumb!.x, dy = e.clientY - thumb!.y, l = Math.hypot(dx, dy) || 1, k = Math.min(1, l / 52);
  const f = k < 0.12 ? 0 : k;
  stickX = dx / l * f; stickY = -dy / l * f;
  ($('ring').firstElementChild as HTMLElement).style.transform = `translate(${dx / l * k * 44}px, ${dy / l * k * 44}px)`;
}
addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse') return;
  if (thumb?.id === e.pointerId) steer(e);
  else if (look?.id === e.pointerId) { turn(e.clientX - look.x, e.clientY - look.y, 0.0062); look.x = e.clientX; look.y = e.clientY; }
});
for (const t of ['pointerup', 'pointercancel'] as const) addEventListener(t, (e) => {
  if (thumb?.id === e.pointerId) { thumb = null; stickX = stickY = 0; ($('ring').firstElementChild as HTMLElement).style.transform = ''; }
  if (look?.id === e.pointerId) look = null;
});
// Every button also aims when the finger slides, so the right thumb never has to let go
const button = (id: string, down: () => void, up = () => {}) => {
  const b = $(id);
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add('on'); if (id !== 'up' && id !== 'down') look ??= { id: e.pointerId, x: e.clientX, y: e.clientY }; down(); });
  for (const t of ['pointerup', 'pointercancel'] as const) b.addEventListener(t, () => { b.classList.remove('on'); up(); });
};
button('plant', plant);
button('boom', boom);
button('beam', () => { holdBeam = true; }, () => { holdBeam = false; });
button('up', () => { holdUp = true; }, () => { holdUp = false; });
button('down', () => { holdDown = true; }, () => { holdDown = false; });

function read(): void {
  const k = (...c: string[]) => +c.some((x) => keys.has(x));
  by.side = stickX + k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft');
  by.ahead = stickY + k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown');
  by.lift = +holdUp + k('Space') - +holdDown - k('ShiftLeft', 'ShiftRight', 'KeyC');
  by.beam = holdBeam || k('KeyQ') > 0;
}

// ---------- on the screen ----------
let last = '';
function tally(): void {
  const t = `${sim.whole} ${sim.bits} ${sim.charges.length}`;
  if (t === last) return;
  last = t;
  $('tally').innerHTML = `<b>${sim.whole}</b> whole · ${sim.bits} bits`;
  $('boom').classList.toggle('ready', sim.charges.length > 0);
  if (sim.whole + sim.bits) learn(2);
}
// One hint at a time, each until it has been done once
const hints = touch
  ? ['Green rock hides ore. Aim there and tap Plant', 'Back off, then tap Boom', 'Hold Beam to pull the ore in']
  : ['Green rock hides ore. Aim there and left click', 'Back off, then press E', 'Hold right click to pull the ore in'];
let lesson = 0;
function learn(n: number): void { if (n === lesson) lesson++; }

let then = 0, frames = 0, since = 0, worst = 0, low = 0, lowAt = 0;
function meter(ms: number, now: number): void {
  frames++; worst = Math.max(worst, ms);
  if (now - since < 500) return;
  const f = frames * 1000 / (now - since);
  if (worst > low || now - lowAt > 6000) { low = worst; lowAt = now; }
  $('fps').textContent = `${f.toFixed(0)} fps · slowest frame ${low.toFixed(0)} ms\nlast blast ${(lastBlast + view.spent).toFixed(0)} ms · picture x${steps[step]}`;
  slow = playing && f < 45 ? slow + 1 : 0;
  if (slow >= 4 && step < steps.length - 1 && !testing) { step++; slow = 0; size(); }
  frames = 0; worst = 0; since = now;
}
function advance(dt: number, paint = true): void {
  read();
  if (playing) sim.step(dt, by);
  view.draw(playing ? dt : 0, by, paint);
  tally();
  $('hint').hidden = lesson > 2;
  if (lesson <= 2) $('hint').textContent = hints[lesson]!;
}
function loop(now: number): void {
  requestAnimationFrame(loop);
  const ms = now - then; then = now;
  if (testing) return;
  advance(Math.min(1 / 30, Math.max(0.001, ms / 1000)));
  if (ms < 1000) meter(ms, now);
}
told(); tally(); view.draw(0.016, by);
$('load').remove();
show(true);
requestAnimationFrame(loop);

/** For scripted checks. `?test` steps the game without waiting for the screen, `?test=live` leaves it running. */
if (ask.has('test')) Object.assign(window, { vox: {
  get sim() { return sim; }, view, by, get playing() { return playing; },
  run(sec: number) { for (let t = 0; t < sec; t += 1 / 60) advance(1 / 60, false); view.draw(0, by); },
} });
