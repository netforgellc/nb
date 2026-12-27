import { BAT, BAT_Y, Game, STEP } from './game';
import { HALF } from './fall';
import { loading } from './pieces';
import { Sound } from './sound';
import { View, type Quality } from './view';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const ask = new URLSearchParams(location.search);
const touch = matchMedia('(pointer: coarse)').matches;
const wanted = ask.get('q');
const quality: Quality = wanted === '0' ? 0 : wanted === '1' ? 1 : wanted === '2' ? 2 : touch ? 1 : 2;

const view = new View($('view'), quality);
const sound = new Sound();
let game = new Game();
let paused = false,
  ended = 0,
  last = 0,
  owed = 0;
view.steady = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- starting and stopping ----------
function fresh() {
  game = new Game();
  view.start(game);
  ended = 0;
  held.clear();
  showing = 0;
  open(null);
  balls();
  hint();
}
function open(card: 'pause' | 'end' | null) {
  paused = card === 'pause';
  $('card').hidden = !card;
  $('pause').hidden = !!card;
  if (card === 'pause') {
    $('title').textContent = 'Paused';
    $('info').textContent = 'Get the ball in behind the wall. Every block in a row makes it faster and is worth more.';
    $('go').textContent = 'Resume';
    sound.hush();
  }
  $('again').hidden = card !== 'pause';
  if (card) $('go').focus({ preventScroll: true });
}
function end() {
  const won = game.phase === 'won',
    s = Math.round(game.time);
  $('title').textContent = won ? 'All down!' : 'Out of balls';
  $('info').innerHTML = '';
  const rows: [string, string][] = [
    ['Score', game.score.toLocaleString('en-US')],
    ['Best streak', `${game.best} blocks`],
    ['Bat hits', String(game.batHits)],
    ['Time', `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`],
  ];
  for (const [a, b] of rows) {
    const r = document.createElement('span'),
      v = document.createElement('b');
    r.textContent = a;
    v.textContent = b;
    $('info').append(r, v);
  }
  $('info').className = 'rows';
  $('go').textContent = 'Play again';
  open('end');
}
$('go').onclick = () => {
  sound.wake();
  $('info').className = '';
  if (paused) open(null);
  else fresh();
};
$('again').onclick = () => {
  sound.wake();
  fresh();
};
$('pause').onclick = () => open('pause');
$('leave').hidden = parent === window;
$('leave').onclick = () => parent.postMessage('nb:exit', location.origin);
const fps = $<HTMLInputElement>('fpsbox');
fps.onchange = () => ($('fps').hidden = !fps.checked);
const steady = $<HTMLInputElement>('steady');
steady.checked = view.steady;
steady.onchange = () => (view.steady = steady.checked);
const volume = $<HTMLInputElement>('volume');
volume.oninput = () => sound.setVolume(+volume.value);

// ---------- controls ----------
const held = new Set<string>();
const reach = HALF - BAT.half;
const clamp = (x: number) => Math.max(-reach, Math.min(reach, x));
let finger: { id: number; x: number; from: number; far: number } | null = null;
const screen = $('view');
screen.addEventListener('pointerdown', (e) => {
  sound.wake();
  if (paused || !$('card').hidden) return;
  if (e.pointerType === 'mouse') {
    game.want = clamp(view.across(e.clientX));
    game.launch();
    return hint();
  }
  if (!finger) finger = { id: e.pointerId, x: e.clientX, from: game.want, far: 0 };
});
addEventListener('pointermove', (e) => {
  if (paused) return;
  if (e.pointerType === 'mouse') game.want = clamp(view.across(e.clientX));
  else if (finger?.id === e.pointerId) {
    // The bat follows the thumb by the same distance, wherever the thumb is
    const by = (view.across(e.clientX) - view.across(finger.x)) * 1.15;
    finger.far = Math.max(finger.far, Math.abs(e.clientX - finger.x));
    game.want = clamp(finger.from + by);
    if (game.want !== finger.from + by) finger = { ...finger, x: e.clientX, from: game.want };
  }
});
const lift = (e: PointerEvent) => {
  if (finger?.id !== e.pointerId) return;
  if (finger.far < 10 && e.type === 'pointerup') {
    game.launch();
    hint();
  }
  finger = null;
};
addEventListener('pointerup', lift);
addEventListener('pointercancel', lift);
const LEFT = ['ArrowLeft', 'KeyA'],
  RIGHT = ['ArrowRight', 'KeyD'];
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  sound.wake();
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (e.repeat) return;
    if (paused) open(null);
    else if ($('card').hidden) open('pause');
    return;
  }
  if (!$('card').hidden) return;
  if ([...LEFT, ...RIGHT, 'Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
  held.add(e.code);
  if (e.code === 'Space' && !e.repeat) {
    game.launch();
    hint();
  }
});
addEventListener('keyup', (e) => held.delete(e.code));
addEventListener('blur', () => held.clear());
document.addEventListener('visibilitychange', () => {
  if (document.hidden && $('card').hidden) open('pause');
});
let push = 0;
/** With keys, start slowly for small corrections and speed up while held. */
function keys(dt: number) {
  const way = +RIGHT.some((k) => held.has(k)) - +LEFT.some((k) => held.has(k));
  push = way ? Math.min(1, push + dt * 4) : 0;
  if (way) game.want = clamp(game.bat.x + way * (5 + 13 * push) * dt);
}

// ---------- words on screen ----------
function balls() {
  $('balls').textContent = '';
  for (let i = 0; i < 3; i++) {
    const b = document.createElement('i');
    b.className = i < game.balls ? 'on' : '';
    $('balls').append(b);
  }
  $('balls').setAttribute('aria-label', `${game.balls} balls left`);
}
function hint() {
  const t = game.phase !== 'ready' ? '' : game.balls < 3 ? 'Launch again' : touch ? 'Slide to move, tap to launch' : 'Move the mouse, click to launch';
  $('hint').textContent = t;
}
/** The streak, counting up under the wall. When the ball comes back to the bat, it shows what it was worth. */
let showing = 0;
function streak(count: number, points: number, done: boolean) {
  const el = $('streak');
  if (count < 5) return;
  el.innerHTML = done ? `<b>+${points.toLocaleString('en-US')}</b><small>${count} in a row</small>` : `<b>${count}</b><small>in a row</small>`;
  el.style.setProperty('--big', String(Math.min(1.9, 0.9 + count * 0.022)));
  el.className = done ? 'done' : count >= 20 ? 'hot' : '';
  if (!done) {
    el.getAnimations().forEach((a) => a.cancel());
    if (!view.steady) el.animate([{ scale: count % 10 ? 1.12 : 1.5 }, { scale: 1 }], { duration: count % 10 ? 140 : 380, easing: 'ease-out' });
  }
  el.style.top = `${view.spot(0, 4.3)[1]}px`;
  showing = done ? 1.5 : 9;
}

// ---------- the loop ----------
let slow = 0,
  frames = 0,
  since = 0,
  worst = 0;
function frame(now: number) {
  requestAnimationFrame(frame);
  const gap = (now - last) / 1000;
  last = now;
  if (gap > 0.5) return;
  const dt = Math.min(0.05, gap);
  frames++;
  since += gap;
  worst = Math.max(worst, gap);
  if (since > 0.5) {
    $('fps').textContent = `${Math.round(frames / since)} fps, slowest ${Math.round(1 / worst)}`;
    // Steadily under about 48 frames a second: draw less
    slow = frames / since < 48 && !paused && !wanted ? slow + since : 0;
    if (slow > 2.5) {
      view.ease();
      slow = 0;
    }
    frames = since = worst = 0;
  }
  if (!paused) advance(dt);
  view.draw(game, paused ? 0 : dt);
}
function advance(dt: number) {
  keys(dt);
  owed += dt;
  while (owed >= STEP) {
    owed -= STEP;
    game.step();
  }
  const list = game.happened.splice(0);
  view.show(list, game);
  sound.hear(list);
  for (const h of list) {
    if (h.t === 'streak') streak(h.count, h.points, false);
    if (h.t === 'ended') streak(h.count, h.points, true);
    if (h.t === 'lost') {
      balls();
      hint();
    }
  }
  showing -= dt;
  $('streak').style.opacity = showing > 0 ? '' : '0';
  $('score').textContent = game.score ? game.score.toLocaleString('en-US') : '';
  if (game.phase === 'won' || game.phase === 'over') {
    ended += dt;
    if (ended > 1.8 && $('card').hidden) end();
  }
}
addEventListener('resize', () => view.resize());

void Promise.all(loading).then(() => {
  fresh();
  view.warm(game);
  $('load').remove();
  if (ask.has('test')) {
    // For checks: step the game by hand and draw only when asked, or with `live` watch a real game
    Object.assign(window, { lbs: { get game() { return game; }, view, sound, advance, draw: (dt = 0.016) => view.draw(game, dt), BAT_Y } });
    if (ask.get('test') !== 'live') return;
  }
  requestAnimationFrame((t) => {
    last = t;
    frame(t);
  });
});
