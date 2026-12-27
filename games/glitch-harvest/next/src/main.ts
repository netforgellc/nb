// Puts it together: the frame loop, the numbers on the screen and the cards.
import './style.css';
import { beep, mute, note, wake } from './beeps';
import { Controls } from './input';
import { Sim, T, lineBonus, type Event } from './sim';
import { G, RULES, type Rule } from './glitch';
import { TINT, View } from './view';

const $ = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E;
const query = new URLSearchParams(location.search);
const view = new View($('view'));
const controls = new Controls($('view'), $('stick'), $('throw'));
const newSeed = () => Number(query.get('seed')) || Math.floor(Math.random() * 1e9);

let sim = new Sim(newSeed());
let mode: 'start' | 'play' | 'pause' | 'over' = 'start';
let practice: Rule | null = null;
let left = 0;
let ripFor = 0;
let sayFor = 0;
/** The bottom of the message, so that arrows stay below it. */
let sayEnds = 0;
let overFor = 0;
let ticked = 0;

const store = {
  get best() { try { return Number(localStorage.getItem('glitch-harvest:rough-best')) || 0; } catch { return 0; } },
  set best(v: number) { try { localStorage.setItem('glitch-harvest:rough-best', String(v)); } catch { /* private window */ } },
};

const NAMES: Record<Rule, [string, string]> = {
  ice: ['Ice', 'Everything slides'],
  wrap: ['Wrap', 'The edges of the board are joined'],
  dark: ['Low battery', 'Watch for the eyes'],
  tilt: ['Tilt', 'Everything slides downhill'],
};
const TEARS: Record<Rule, string> = {
  ice: 'Ice tear: good fruit, but you slide',
  wrap: 'Linked tears: in one, out of the other',
  dark: 'Dark tear: good fruit, watch for eyes',
  tilt: 'Pit: everything slides to the middle',
};

// ---------- the numbers and marks on the screen ----------
const marks = $('marks');
const make = (name: string, html = '') => {
  const e = document.createElement('div');
  e.className = name;
  e.innerHTML = html;
  e.hidden = true;
  marks.append(e);
  return e;
};
const home = make('arrow home', '<span>➤</span><b></b>');
const threats = Array.from({ length: 5 }, () => make('arrow threat', '<span>➤</span>'));
const tears = Array.from({ length: 4 }, () => make('arrow tear', '<span>◆</span><b></b>'));
const rules = Array.from({ length: 2 }, () => {
  const e = document.createElement('div');
  e.innerHTML = '<span></span><b>➤</b><i></i>';
  $('rules').append(e);
  return e;
});
const load = make('');
load.id = 'load';
const pops = Array.from({ length: 8 }, () => ({ e: make('pop'), x: 0, y: 0, age: 9 }));

const text = (e: Element, t: string) => { if (e.textContent !== t) e.textContent = t; };
const put = (e: HTMLElement, x: number, y: number) => { e.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`; };

function pop(x: number, y: number, words: string, color: string): void {
  const o = pops.reduce((a, b) => (b.age > a.age ? b : a));
  Object.assign(o, { x, y, age: 0 });
  o.e.textContent = words;
  o.e.style.color = color;
}
function say(words: string, seconds = 3): void {
  $('say').textContent = words;
  $('say').classList.add('on');
  sayFor = seconds;
  sayEnds = $('say').offsetTop + $('say').offsetHeight;
}

function arrow(e: HTMLElement, x: number, y: number, label?: string): void {
  // Below: clear of the thumbs on a phone.
  const touch = document.body.classList.contains('touch');
  const tall = view.high > view.wide;
  const at = view.edge(x, y, { top: Math.max(sim.glitches.board.length ? 150 : 136, sayFor > 0 ? sayEnds + 34 : 0), side: touch && !tall ? 170 : 36, bottom: touch && tall ? 190 : 60 });
  e.hidden = !at;
  if (!at) return;
  put(e, at.x, at.y - 22);
  (e.firstElementChild as HTMLElement).style.transform = `rotate(${at.angle}rad)`;
  if (label) text(e.lastElementChild!, label);
}

function hud(dt: number): void {
  const r = sim.robot;
  // Rounded up, so that it says 0 only when time is really out.
  text($('clock').firstElementChild!, String(Math.ceil(sim.clock)));
  ($('clock').lastElementChild as HTMLElement).style.transform = `scaleX(${sim.clock / T.clockMax})`;
  $('clock').classList.toggle('low', sim.clock <= 10);
  text($('score'), Math.round(sim.score).toLocaleString('en-US'));
  $('throw').classList.toggle('none', !sim.line.length);
  const h = sim.board.hoppers[sim.open];
  arrow(home, h.x, h.y, `${Math.round(sim.dist(h, r))} m`);
  const after = sim.skulls.filter((s) => s.hunting).sort((a, b) => sim.dist(a, r) - sim.dist(b, r));
  threats.forEach((e, i) => (after[i] ? arrow(e, after[i].x, after[i].y) : (e.hidden = true)));
  tears.forEach((e, i) => {
    const t = sim.glitches.tears[i];
    if (!t || sim.dist(t, r) > 34) return void (e.hidden = true);
    e.style.color = TINT[t.rule];
    arrow(e, t.x, t.y, NAMES[t.rule][0]);
    (e.firstElementChild as HTMLElement).style.transform = '';
  });
  rules.forEach((e, i) => {
    const g = sim.glitches.board[i];
    e.hidden = !g;
    if (!g) return;
    e.style.color = TINT[g.rule];
    text(e.firstElementChild!, g.warn > 0 ? `${NAMES[g.rule][0]} in ${Math.ceil(g.warn)}` : NAMES[g.rule][0]);
    // Which way is down.
    const b = e.children[1] as HTMLElement;
    const { slope } = sim.glitches;
    b.hidden = g.rule !== 'tilt' || g.warn > 0;
    b.style.transform = `rotate(${Math.atan2(slope.y, slope.x)}rad)`;
    (e.lastElementChild as HTMLElement).style.transform = `scaleX(${g.warn > 0 ? 1 - g.warn / G.boardWarn : g.left / G.boardLife})`;
  });
  if (ripFor > 0) {
    ripFor -= dt;
    $('rip').classList.toggle('on', ripFor > 0);
  }
  const n = sim.line.length;
  load.hidden = !n;
  if (n) {
    text(load, `${n}  ×${lineBonus(n)}`);
    const at = view.toScreen(r.x, r.y, 2.6);
    put(load, at.x - 26, at.y - 24);
  }
  for (const o of pops) {
    o.age += dt;
    o.e.hidden = o.age > 1.3;
    if (o.e.hidden) continue;
    const at = view.toScreen(o.x, o.y, 1.5 + o.age * 1.6);
    put(o.e, Math.max(8, Math.min(view.wide - 190, at.x - 60)), at.y - 26);
    o.e.style.opacity = String(Math.min(1, (1.3 - o.age) * 3));
  }
  if ((sayFor -= dt) <= 0) $('say').classList.remove('on');
}

const met = new Set<Rule>();
/** One short tear across the picture. Never repeats, so it can't flicker. */
function rip(): void {
  if (view.calm) return;
  view.jolt(0.4);
  ripFor = 0.22;
  for (const b of $('rip').children as HTMLCollectionOf<HTMLElement>) b.style.cssText = `top:${Math.random() * 92}%;height:${2 + Math.random() * 7}%`;
}

function tell(e: Event): void {
  const r = sim.robot;
  switch (e.is) {
    case 'pick': return beep(note(e.n - 1), undefined, 0.09, 0.08);
    case 'throw': return beep(700, 220, 0.12, 0.08);
    case 'empty': return beep(120, 100, 0.08, 0.06, 'square');
    case 'splat': return view.splat(e.x, e.y, e.kind);
    case 'smash':
      view.burst(e.x, e.y, '#f6f0dc', 14);
      return beep(240, 60, 0.2, 0.16, 'square');
    case 'cut':
      view.jolt(0.25);
      pop(e.x, e.y, `Cut! ${e.n} loose`, '#ff8a7a');
      return beep(420, 110, 0.25, 0.12, 'sawtooth');
    case 'hit':
      view.jolt(0.5);
      pop(r.x, r.y, 'Hit! Grab them back', '#ff8a7a');
      return beep(200, 45, 0.4, 0.2, 'sawtooth');
    case 'deliver': return pop(r.x, r.y, `+${e.points.toLocaleString('en-US')}  +${Math.round(e.seconds)}s`, '#d8ff8a');
    case 'feed': return beep(note(e.i), undefined, 0.12, 0.12);
    case 'warp':
      view.burst(r.x, r.y, TINT.wrap, 10);
      return beep(300, 1200, 0.18, 0.1);
    case 'tear':
      // The first of each kind says what it does.
      if (!met.has(e.tear.rule)) say(TEARS[e.tear.rule], 4);
      met.add(e.tear.rule);
      return beep(180, 90, 0.25, 0.08, 'sawtooth');
    case 'warn':
      say(NAMES[e.rule][1], 4);
      return beep(520, 260, 0.35, 0.14, 'square');
    case 'glitch':
      rip();
      return beep(90, 700, 0.3, 0.14, 'sawtooth');
    case 'tip': return beep(150, 75, 0.45, 0.12, 'sawtooth');
    case 'calm': return beep(700, 350, 0.2, 0.08);
    case 'over': return beep(330, 55, 0.9, 0.18, 'sawtooth');
  }
}

// ---------- cards ----------
const touchy = () => document.body.classList.contains('touch');
const how = (): [string, string][] => [
  ['Drive', touchy() ? 'Left thumb' : 'Arrows, WASD, or hold the mouse button'],
  ['Throw your last fruit', touchy() ? 'Throw button' : 'Space or right mouse button'],
];
function card(title: string, info: string, rows: [string, string][], go: string): void {
  text($('title'), title);
  text($('info'), info);
  $('rows').replaceChildren(...rows.flatMap(([a, b]) => {
    const [x, y] = [document.createElement('span'), document.createElement('b')];
    [x.textContent, y.textContent] = [a, b];
    return [x, y];
  }));
  $('go').textContent = go;
  $('again').hidden = mode !== 'pause';
  $('practice').hidden = mode === 'pause';
  $('card').hidden = false;
  controls.live = false;
  controls.clear();
  $('go').focus();
}

function fresh(): void {
  sim = new Sim(newSeed(), practice);
  met.clear();
  view.build(sim);
  ticked = 0;
  for (const o of pops) o.age = 9;
}
function play(): void {
  wake();
  if (mode === 'over') fresh();
  if (mode !== 'pause' && !practice) say('Pick up fruit, then follow the arrow', 5);
  mode = 'play';
  $('card').hidden = true;
  (document.activeElement as HTMLElement | null)?.blur();
  controls.live = true;
}
function pause(): void {
  if (mode !== 'play') return;
  mode = 'pause';
  card('Paused', '', how(), 'Resume');
}
function finish(): void {
  mode = 'over';
  const score = Math.round(sim.score);
  const best = store.best;
  if (score > best && !practice) store.best = score;
  const t = Math.floor(sim.time);
  card(sim.over === 'clock' ? 'Out of time' : 'Caught with no fruit', practice ? `Practice: ${NAMES[practice][0]}. Not counted.` : score > best && best ? 'A new best!' : '', [
    ['Score', score.toLocaleString('en-US')],
    ['Best', store.best.toLocaleString('en-US')],
    ['Time', `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`],
    ['Fruit delivered', String(sim.delivered)],
    ['Longest line', String(sim.longest)],
    ['Skulls smashed', String(sim.smashed)],
  ], 'Again');
}

const begin = (rule: Rule | null) => {
  practice = rule;
  fresh();
  mode = 'start';
  play();
};
$('go').onclick = () => (mode === 'over' ? begin(null) : play());
$('again').onclick = () => begin(practice);
for (const rule of RULES) {
  const b = document.createElement('button');
  b.textContent = NAMES[rule][0];
  b.onclick = () => begin(rule);
  $('practice').append(b);
}
const calm = $<HTMLInputElement>('calm');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
try { calm.checked = (localStorage.getItem('glitch-harvest:calm') ?? (still ? '1' : '0')) === '1'; } catch { calm.checked = still; }
view.calm = calm.checked;
calm.onchange = () => {
  view.calm = calm.checked;
  try { localStorage.setItem('glitch-harvest:calm', calm.checked ? '1' : '0'); } catch { /* private window */ }
};
$('pause').onclick = pause;
$('mute').onchange = () => mute($<HTMLInputElement>('mute').checked);
$('showfps').onchange = () => ($('fps').hidden = !$<HTMLInputElement>('showfps').checked);
$('exit').hidden = parent === window;
$('exit').onclick = () => parent.postMessage('nb:exit', location.origin);
addEventListener('resize', () => view.resize());
addEventListener('blur', pause);
document.addEventListener('visibilitychange', () => document.hidden && pause());
addEventListener('keydown', (e) => {
  if (e.code === 'Escape' || e.code === 'KeyP') {
    e.preventDefault();
    if (mode === 'play') pause();
    else if (mode === 'pause') play();
    return;
  }
  if ($('card').hidden) return;
  // The console's key presses don't click or move the focus by themselves.
  const all = [...$('card').querySelectorAll<HTMLElement>('button, input')].filter((b) => b.offsetParent);
  const at = all.indexOf(document.activeElement as HTMLElement);
  const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.code];
  if (step) {
    e.preventDefault();
    all[(at + step + all.length) % all.length].focus();
  } else if ((e.code === 'Space' || e.code === 'Enter') && !e.repeat) {
    e.preventDefault();
    (all[at] ?? $('go')).click();
  }
});
// Some browsers click a focused button when Space is let go. It has already been pressed above.
addEventListener('keyup', (e) => e.code === 'Space' && e.preventDefault());

// ---------- the frame loop ----------
const frames = { n: 0, t: 0 };
function frame(dt: number, input = controls.read(view.toScreen(sim.robot.x, sim.robot.y))): void {
  if (mode === 'play') {
    left += dt;
    while (left >= T.step) {
      left -= T.step;
      sim.step(input);
    }
    for (const e of sim.events.splice(0)) tell(e);
    const s = Math.ceil(sim.clock);
    if (s <= 10 && s !== ticked && !sim.over) beep(s <= 3 ? 1200 : 900, undefined, 0.05, 0.1, 'square');
    ticked = s;
    // A moment to see what happened before the card covers it.
    overFor = sim.over ? overFor + dt : 0;
    if (overFor > 1.1) finish();
  }
  view.draw(sim, mode === 'pause' ? 0 : dt);
  hud(dt);
}

view.build(sim);
card('Glitch Harvest', 'Rough version. Haul fruit to the open hopper before the clock runs out. Longer lines pay much more. Skulls cut your line, and a hit with no fruit ends the run. Tears in the board hold the best fruit, but break the rules.', how(), 'Start');

let last = performance.now();
const loop = (now: number) => {
  requestAnimationFrame(loop);
  const dt = (now - last) / 1000;
  last = now;
  frames.n++;
  frames.t += dt;
  if (frames.t > 0.5) {
    text($('fps'), `${Math.round(frames.n / frames.t)} fps`);
    frames.n = frames.t = 0;
  }
  if (!query.has('test')) frame(Math.min(dt, 0.1));
};
requestAnimationFrame(loop);

// With ?test in the address a script moves time along instead.
if (query.has('test')) Object.assign(window, { gh: { get sim() { return sim; }, get mode() { return mode; }, frame, view, controls } });
