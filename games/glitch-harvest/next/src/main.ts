// Puts it together: the frame loop, the numbers on the screen and the cards.
import './style.css';
import { beep, mute, note, wake } from './beeps';
import { Controls } from './input';
import { CHIPS, EVERY, TIERS, tierFor, worth, type Chip, type Offer } from './chips';
import { Sim, T, lineBonus, type Event, type Practice } from './sim';
import { WHO, type Who } from './visitors';
import { G, RULES, type Rule } from './glitch';
import { loadModels } from './models';
import { TINT, View } from './view';

const $ = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E;
const query = new URLSearchParams(location.search);
await loadModels();
const view = new View($('view'));
const controls = new Controls($('view'), $('stick'), $('throw'));
const newSeed = () => Number(query.get('seed')) || Math.floor(Math.random() * 1e9);

let sim = new Sim(newSeed());
let mode: 'start' | 'play' | 'pause' | 'over' = 'start';
let practice: Practice | null = null;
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
const GUESTS: Record<Who, [string, string]> = {
  yeti: ['Yeti', 'He eats your line. Three throws fill him up'],
  heli: ['Helicopter', 'Stay off the red strip, or lure bugs onto it'],
  fireworks: ['Fireworks', 'Get out of the red circles'],
  snake: ['Hot dog snake', 'It steals fruit. Hit it to make it drop them'],
};
const FAKE = ['Fake fruit', 'Hit it and it drops a crown'];
const title = (p: Practice) => p === 'fake' ? FAKE[0] : (p in NAMES ? NAMES[p as Rule] : GUESTS[p as Who])[0];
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
const guest = make('arrow tear guest', '<span>➤</span><b></b>');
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
  // How far the next upgrade is, and how good it will be so far.
  const done = sim.deliveries % EVERY;
  $('next').hidden = !sim.deliveries;
  text($('next'), `${'●'.repeat(done)}${'○'.repeat(EVERY - done)} ${sim.haul} fruit`);
  $('next').style.color = METAL[tierFor(sim.haul)];
  $('throw').classList.toggle('none', !sim.line.length);
  const h = sim.board.hoppers[sim.open];
  arrow(home, h.x, h.y, `${Math.round(sim.dist(h, r))} m`);
  const after = sim.bugs.filter((s) => s.hunting).sort((a, b) => sim.dist(a, r) - sim.dist(b, r));
  threats.forEach((e, i) => (after[i] ? arrow(e, after[i].x, after[i].y) : (e.hidden = true)));
  tears.forEach((e, i) => {
    const t = sim.glitches.tears[i];
    if (!t || sim.dist(t, r) > 34) return void (e.hidden = true);
    e.style.color = TINT[t.rule];
    arrow(e, t.x, t.y, NAMES[t.rule][0]);
    (e.firstElementChild as HTMLElement).style.transform = '';
  });
  const v = sim.visitors.now;
  guest.hidden = !v || v.kind === 'fireworks';
  if (v && v.kind !== 'fireworks') arrow(guest, v.x, v.y, GUESTS[v.kind][0]);
  rules.forEach((e, i) => {
    const g = sim.glitches.board[i];
    e.hidden = !g;
    if (!g) return;
    e.style.color = TINT[g.rule];
    text(e.firstElementChild!, g.warn > 0 ? `${NAMES[g.rule][0]} in ${Math.ceil(g.warn)}` : NAMES[g.rule][0]);
    // Which way is down.
    const b = e.children[1] as HTMLElement;
    const { slope } = sim.glitches;
    // Only needed when the camera doesn't tip.
    b.hidden = g.rule !== 'tilt' || g.warn > 0 || !view.calm;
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

const met = new Set<Practice>();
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
      view.smash(e.x, e.y, e.fake);
      if (e.fake) pop(e.x, e.y, 'A crown!', '#ffd23a');
      return beep(240, 60, 0.2, 0.16, 'square');
    case 'fake':
      if (!met.has('fake')) say(`${FAKE[0]}! ${FAKE[1]}`, 4);
      else pop(e.x, e.y, 'Fake!', '#ff8a7a');
      met.add('fake');
      return beep(260, 720, 0.3, 0.14, 'square');
    case 'cut':
      view.jolt(0.25);
      pop(e.x, e.y, `Cut! ${e.n} loose`, '#ff8a7a');
      return beep(420, 110, 0.25, 0.12, 'sawtooth');
    case 'hit':
      view.jolt(0.5);
      pop(r.x, r.y, 'Hit! Grab them back', '#ff8a7a');
      return beep(200, 45, 0.4, 0.2, 'sawtooth');
    case 'deliver': {
      const h = sim.board.hoppers[sim.feed?.hopper ?? sim.open];
      view.deliver(h.x, h.y);
      return pop(r.x, r.y, `+${e.points.toLocaleString('en-US')}  +${Math.round(e.seconds)}s`, '#d8ff8a');
    }
    case 'feed':
      view.swallow();
      return beep(note(e.i), undefined, 0.12, 0.12);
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
    case 'visitor':
      if (!met.has(e.who)) say(GUESTS[e.who][1], 5);
      else say(`${GUESTS[e.who][0]}!`, 2);
      met.add(e.who);
      return beep(140, 420, 0.5, 0.14, 'sawtooth');
    case 'bye': return;
    case 'munch':
      view.burst(e.x, e.y, '#ff8aa0', 6);
      return beep(180, 120, 0.12, 0.14, 'square');
    case 'full':
      pop(r.x, r.y, 'Full! He left a crown', '#cfe4f5');
      return beep(200, 90, 0.6, 0.12);
    case 'strafe': return beep(90, 70, 1.3, 0.12, 'square');
    case 'burst':
      view.boom(e.x, e.y);
      return beep(160, 40, 0.45, 0.2, 'square');
    case 'drop':
      if (e.n) pop(e.x, e.y, `Dropped ${e.n}`, '#d8ff8a');
      return beep(500, 200, 0.2, 0.12, 'square');
    case 'saved':
      pop(e.x, e.y, 'Tough stems!', '#d8ff8a');
      return beep(600, 800, 0.12, 0.1);
    case 'refund': return beep(700, 1000, 0.1, 0.08);
    case 'offer': return beep(440, 880, 0.35, 0.12);
    case 'over': return beep(330, 55, 0.9, 0.18, 'sawtooth');
  }
}

// ---------- cards ----------
const touchy = () => document.body.classList.contains('touch');
const how = (): [string, string][] => [
  ['Drive', touchy() ? 'Left thumb' : 'Arrows, WASD, or hold the mouse button'],
  ['Throw last fruit', touchy() ? 'Throw button' : 'Space or right mouse button'],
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
  $<HTMLButtonElement>('go').disabled = false;
  $('again').hidden = mode !== 'pause';
  $('practice').hidden = mode === 'pause';
  $('card').hidden = false;
  controls.live = false;
  controls.clear();
  $('go').focus();
}

// ---------- upgrades ----------
const METAL = ['#e08a4a', '#d5dde6', '#ffd23a'];
/** Seconds until a pick counts, so that a throw pressed at the wrong moment doesn't choose. */
let offerWait = 0;
function showOffer(offer: Offer[]): void {
  offerWait = 0.5;
  controls.live = false;
  $('offer').replaceChildren(
    ...offer.map((o, i) => {
      const tier = TIERS[sim.tier];
      const b = document.createElement('button');
      const chip = o in CHIPS ? CHIPS[o as Chip] : null;
      const [name, what] = chip ? [chip.name, chip.what] : o === 'points' ? [`${tier.points} points`, 'Straight onto your score'] : [`${tier.seconds} seconds`, 'Straight onto the clock'];
      const n = chip ? worth(o as Chip, sim.tier, sim.owned) : 1;
      for (const [tag, words] of [['b', n > 1 ? `${name} ×${n}` : name], ['span', what], ['small', chip && chip.most > 1 ? `${sim.owned[o as Chip]} of ${chip.most} so far` : '']]) {
        const e = document.createElement(tag);
        e.textContent = words;
        if (words) b.append(e);
      }
      b.onclick = () => choose(i);
      return b;
    }),
  );
  const name = TIERS[sim.tier].name;
  text($('chips').querySelector('h1')!, `${name} upgrade`);
  const next = TIERS[sim.tier + 1];
  text($('why'), next ? `Bring ${next.from} fruit in ${EVERY} deliveries for ${next.name.toLowerCase()}` : 'Your haul was big enough for the best');
  $('chips').style.setProperty('--metal', METAL[sim.tier]);
  $('chips').hidden = false;
  document.body.classList.add('choosing');
  $('chips').classList.add('wait');
  ($('offer').firstElementChild as HTMLElement).focus();
}
function choose(i: number): void {
  if (offerWait > 0 || !sim.offer?.[i]) return;
  sim.choose(i);
  $('chips').hidden = true;
  document.body.classList.remove('choosing');
  (document.activeElement as HTMLElement | null)?.blur();
  controls.live = true;
  beep(660, 990, 0.15, 0.12);
}
const owned = (): [string, string][] => (Object.keys(CHIPS) as Chip[]).filter((c) => sim.owned[c]).map((c) => [CHIPS[c].name, CHIPS[c].most > 1 ? `×${sim.owned[c]}` : '✓']);

function fresh(): void {
  sim = new Sim(newSeed(), practice);
  $('chips').hidden = true;
  document.body.classList.remove('choosing');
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
  controls.live = !sim.offer;
  if (sim.offer) ($('offer').firstElementChild as HTMLElement).focus();
}
function pause(): void {
  if (mode !== 'play') return;
  mode = 'pause';
  card('Paused', '', owned().length ? owned() : how(), 'Resume');
}
function finish(): void {
  mode = 'over';
  const score = Math.round(sim.score);
  const best = store.best;
  if (score > best && !practice) store.best = score;
  const t = Math.floor(sim.time);
  card(sim.over === 'clock' ? 'Out of time' : 'Caught with no fruit', practice ? `Practice: ${title(practice)}. Not counted.` : score > best && best ? 'A new best!' : '', [
    ['Score', score.toLocaleString('en-US')],
    ['Best', store.best.toLocaleString('en-US')],
    ['Time', `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`],
    ['Fruit delivered', String(sim.delivered)],
    ['Longest line', String(sim.longest)],
    ['Bugs smashed', String(sim.smashed)],
  ], 'Again');
}

const begin = (rule: Practice | null) => {
  practice = rule;
  fresh();
  mode = 'start';
  play();
};
$('go').onclick = () => (mode === 'over' ? begin(null) : play());
$('again').onclick = () => begin(practice);
for (const rule of [...RULES, ...WHO, 'fake'] as Practice[]) {
  const b = document.createElement('button');
  b.textContent = title(rule);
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
  const box = !$('card').hidden ? $('card') : !$('chips').hidden ? $('chips') : null;
  if (!box) return;
  // The console's key presses don't click or move the focus by themselves.
  const all = [...box.querySelectorAll<HTMLElement>('button, input')].filter((b) => b.offsetParent);
  const at = all.indexOf(document.activeElement as HTMLElement);
  const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.code];
  if (step) {
    e.preventDefault();
    all[(at + step + all.length) % all.length].focus();
  } else if ((e.code === 'Space' || e.code === 'Enter') && !e.repeat) {
    e.preventDefault();
    (all[at] ?? all[0]).click();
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
    if (sim.offer && $('chips').hidden) showOffer(sim.offer);
    if (offerWait > 0 && (offerWait -= dt) <= 0) $('chips').classList.remove('wait');
    const s = Math.ceil(sim.clock);
    if (s <= 10 && s !== ticked && !sim.over) beep(s <= 3 ? 1200 : 900, undefined, 0.05, 0.1, 'square');
    ticked = s;
    // A moment to see what happened before the card covers it.
    overFor = sim.over ? overFor + dt : 0;
    if (overFor > 1.1) finish();
  }
  view.draw(sim, mode === 'pause' || sim.offer ? 0 : dt);
  hud(dt);
}

view.build(sim);
card('Glitch Harvest', 'Haul fruit to the open hopper before the clock runs out. Longer lines pay much more. Bugs cut your line, and a hit with no fruit ends the run.', how(), 'Start');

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
