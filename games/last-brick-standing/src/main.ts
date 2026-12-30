import './trouble';
import { BAT, BAT_Y, Game, STEP } from './game';
import { EACH, floorOf, placeOf } from './tower';
import { build, GOALS, NAMES, PAR, PLACE, TRIAL } from './level';
import { CRANE, Crane, Furnace, Gatehouse } from './boss';
import { HALF } from './fall';
import { loading, POWER, sign } from './pieces';
import type { Power } from './structure';
import { Grip } from './grip';
import { Replay, SLOW } from './replay';
import { Sound } from './sound';
import { View, type Quality } from './view';
import { BALLS, BATS, TAILS } from './gear';
import { isNew, isOpen, keyOf, need, nextUp as nextThing, read, starsFor, THINGS, total, Watch, type Earned, type Thing } from './unlocks';
import { Building, ENDLESS, labelOf } from './building';
import { demo, title } from './title';
import { roam } from './roam';
import { Workshop } from './workshop';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const ask = new URLSearchParams(location.search);
const touch = matchMedia('(pointer: coarse)').matches;
const wanted = ask.get('q');
const quality: Quality = wanted === '0' ? 0 : wanted === '1' ? 1 : wanted === '2' ? 2 : touch ? 1 : 2;

const view = new View($('view'), quality);
const sound = new Sound();
const replay = new Replay();
let shown = false; // the replay of this level
/** The endless tower, or one of the walls. Every tower is a different one. */
let tower = ask.get('wall') === 'tower';
const newTower = () => {
  const seed = +(ask.get('seed') ?? 0) || 1 + Math.floor(Math.random() * 1e6);
  return new Game(floorOf(seed, 1), (n) => floorOf(seed, n));
};
let wall = Math.max(0, Math.min((ask.has('test') ? NAMES.length : TRIAL) - 1, Math.floor(+(ask.get('wall') ?? 1)) - 1)) || 0;
let game = new Game(build(wall));
let nextUp = false;
/** Relaxed speed. */
let calm = false;
/** The start screen, where the game plays by itself. */
let home = false;
let paused = false,
  ended = 0,
  last = 0,
  owed = 0;
/** Settings are remembered. A browser that forbids it just forgets them. */
const SAVE = 'last-brick-standing' + (ask.has('test') ? '-test' : ''); // checks never touch a player's own save
const saved: { sound?: number; music?: number; steady?: boolean; clear?: boolean; calm?: boolean; hold?: boolean; last?: string; tower?: { walls: number; score: number; streak: number }; earned?: unknown } = (() => {
  try {
    return JSON.parse(localStorage.getItem(SAVE) ?? '{}') ?? {};
  } catch {
    return {};
  }
})();
const earned: Earned = read(saved.earned);
earned.walls = Math.max(earned.walls, saved.tower?.walls ?? 0);
const has = (t: Thing) => isOpen(earned, t);
const nameOf = (t: Thing) => (t.kind === 'bat' ? BATS[t.id].name : t.kind === 'ball' ? BALLS[t.id].name : TAILS[t.id]().name);
const grip = new Grip($('view'), () => (replay.on ? skip() : playing() && open('pause')));
grip.set(saved.hold !== false);
let watch = new Watch(earned, null);
/** What was already open when this go began. */
let before = new Set<Thing>();
const keep = () => {
  try {
    localStorage.setItem(SAVE, JSON.stringify({ ...saved, earned, sound: sound.volume, music: sound.music, steady: view.steady, clear: view.clear, calm, hold: grip.keep }));
  } catch {
    // Private windows may refuse
  }
};
view.clear = saved.clear === true;
calm = saved.calm === true;
view.steady = saved.steady ?? matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- starting and stopping ----------
function fresh() {
  leaveHome();
  game = tower ? newTower() : new Game(build(wall));
  game.calm = calm ? 0.75 : 1;
  if (!tower && wall < TRIAL) saved.last = NAMES[wall];
  const place = tower ? placeOf(1) : PLACE[wall];
  view.start(game, place);
  sound.go(place);
  $('floor').textContent = '';
  ended = 0;
  replay.clear();
  watch = new Watch(earned, tower ? null : wall);
  before = new Set(THINGS.filter(has));
  shown = false;
  document.body.classList.remove('replay');
  held.clear();
  showing = 0;
  finger = null;
  open(null);
  balls();
  hint();
}
// ---------- the start screen ----------
let quiet = 0;
function goHome(focus = true) {
  home = true;
  paused = false;
  nextUp = false;
  replay.clear();
  shown = false;
  document.body.classList.remove('replay');
  document.body.classList.add('home');
  $('card').hidden = true;
  $('start').hidden = false;
  newTitle(1.6);
  const at = onward(),
    small = document.createElement('small');
  small.textContent = labelOf(at);
  $('play').replaceChildren('Play', small);
  novelties();
  if (focus) $('play').focus({ preventScroll: true });
}
function leaveHome() {
  home = false;
  document.body.classList.remove('home');
  $('start').hidden = true;
}
function newTitle(wait: number) {
  game = new Game(title());
  quiet = wait;
  const place = PLACE[onward()];
  view.start(game, place);
  sound.go(place);
}
/** Where Play goes: the last level, or the one after it if that has been beaten. */
function onward() {
  const last = Math.max(0, NAMES.indexOf(saved.last ?? NAMES[0]));
  if (!earned.stars[NAMES[last]]) return last;
  for (let i = 1; i < TRIAL; i++) if (!earned.stars[NAMES[(last + i) % TRIAL]]) return (last + i) % TRIAL;
  return (last + 1) % TRIAL;
}
function attract(dt: number) {
  quiet -= dt;
  owed += dt;
  while (owed >= STEP) {
    owed -= STEP;
    demo(game, quiet);
    game.step();
  }
  view.show(game.happened.splice(0), game);
  sound.follow(0, dt);
  // All down: after a moment, the name stands there again
  if (game.phase !== 'won') quiet = Math.min(quiet, 1.6);
  else if (quiet < -1.5) quiet = 2.5;
  else if (quiet < 0.1 && quiet > 0) newTitle(3);
}
/** Is a ball in play, or ready to be? */
const playing = () => !paused && !home && !inside && $('card').hidden;

function open(card: 'pause' | 'end' | 'settings' | null) {
  paused = card === 'pause';
  $('card').hidden = !card;
  $('pause').hidden = !!card;
  if (card === 'pause') {
    $('title').textContent = 'Paused';
    $('info').textContent = tower
      ? 'Clear one wall and the next comes down. Every third wall gives you an extra ball.'
      : 'Get the ball in behind the wall. Every block in a row makes it faster and is worth more. Few bat hits earn stars.';
    $('again').textContent = tower ? 'Start a new tower' : 'Restart this wall';
    $('go').textContent = 'Resume';
    $('info').className = '';
    $('stars').textContent = '';
    sound.hush();
  }
  if (card === 'settings') {
    $('title').textContent = 'Settings';
    $('info').textContent = $('stars').textContent = '';
    $('go').textContent = 'Done';
  }
  if (home) $('start').hidden = card === 'settings';
  $('settings').hidden = card === 'end';
  $('ways').hidden = $('exits').hidden = card === 'settings';
  $('again').hidden = card !== 'pause';
  const fresh = THINGS.filter((t) => has(t) && !before.has(t)),
    next = nextThing(earned);
  $('earned').textContent = card !== 'end' ? '' : fresh.length ? `New in the workshop: ${fresh.map(nameOf).join(', ')}` : next && !tower && game.phase === 'won' ? `${next.stars! - total(earned)} more ${next.stars! - total(earned) === 1 ? 'star' : 'stars'} for something new` : '';
  $('earned').hidden = !$('earned').textContent;
  novelties();
  if (card) $('go').focus({ preventScroll: true });
}
function end() {
  const won = game.phase === 'won',
    s = Math.round(game.time),
    stars = !won ? 0 : starsFor(wall, game.batHits);
  $('stars').textContent = won ? '★'.repeat(stars) + '☆'.repeat(3 - stars) : '';
  $('stars').setAttribute('aria-label', `${stars} of 3 stars`);
  $('title').textContent = won ? 'All down!' : 'Out of balls';
  $('info').innerHTML = '';
  const clock = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  if (tower) return endTower(clock);
  rows([
    ['Score', game.score.toLocaleString('en-US')],
    ['Best streak', `${game.best} blocks`],
    ['Bat hits', won && stars < 3 ? `${game.batHits} (${PAR[wall][stars === 2 ? 0 : 1]} for ${'★'.repeat(stars + 1)})` : String(game.batHits)],
    ['Time', clock],
  ]);
  nextUp = won && wall < TRIAL - 1;
  $('go').textContent = nextUp ? 'Play the next wall' : 'Play again';
  open('end');
}
/** The best of each is kept, even if they come from different towers. */
function endTower(clock: string) {
  const walls = game.floor! - 1,
    was = saved.tower ?? { walls: 0, score: 0, streak: 0 },
    many = (n: number) => `${n} ${n === 1 ? 'wall' : 'walls'}`;
  $('title').textContent = walls > was.walls ? `New best: ${many(walls)}` : `${many(walls)} cleared`;
  saved.tower = { walls: Math.max(walls, was.walls), score: Math.max(game.score, was.score), streak: Math.max(game.best, was.streak) };
  keep();
  const best = saved.tower;
  rows([
    ['Score', game.score.toLocaleString('en-US')],
    ['Best streak', `${game.best} blocks`],
    ['Time', clock],
    ['Your best tower', many(best.walls)],
    ['Your best score', best.score.toLocaleString('en-US')],
    ['Your best streak', `${best.streak} blocks`],
  ]);
  nextUp = false;
  $('go').textContent = 'Climb again';
  open('end');
}
function rows(list: [string, string][]) {
  for (const [a, b] of list) {
    const r = document.createElement('span'),
      v = document.createElement('b');
    r.textContent = a;
    v.textContent = b;
    $('info').append(r, v);
  }
  $('info').className = 'rows';
}
$('go').onclick = () => {
  sound.wake();
  $('info').className = '';
  if (paused || home) {
    open(null);
    if (home) $('set').focus({ preventScroll: true });
    return;
  }
  if (nextUp) wall++;
  nextUp = false;
  fresh();
};
$('again').onclick = () => {
  sound.wake();
  fresh();
};
// ---------- the two rooms: the workshop, and the building with the levels ----------
let shop: Workshop | null = null,
  map: Building | null = null,
  inside: 'shop' | 'map' | null = null;
const FREE = { shop: { top: 50, low: 78 }, map: { top: 48, low: 108 } };
/** On a phone held sideways the words stand beside the building. */
const flat = () => innerHeight <= 460;
function novelties() {
  const n = THINGS.filter((t) => isNew(earned, t)).length;
  $('shop').textContent = $('shop2').textContent = n ? `Workshop (${n} new)` : 'Workshop';
}
function goIn(room: 'shop' | 'map') {
  sound.wake();
  inside = room;
  $('card').hidden = $('start').hidden = true;
  $('room').hidden = false;
  $('room').className = room;
  $('room').setAttribute('aria-label', room === 'shop' ? 'Workshop' : 'Levels');
  $('choose').hidden = room === 'shop';
  document.body.classList.add('inside');
  $('things').textContent = '';
  $('total').textContent = `★ ${total(earned)} of 120`;
}
function enter() {
  goIn('shop');
  shop ??= new Workshop(view.scene.environment);
  shop.slots.forEach((s) => {
    const b = document.createElement('button');
    b.onclick = () => take(s.thing);
    b.onfocus = () => tell(s.thing);
    b.onpointerenter = (e) => e.pointerType === 'mouse' && tell(s.thing);
    $('things').append(b);
  });
  arrange();
  const novel = shop.slots.find((s) => isNew(earned, s.thing));
  tell(novel?.thing ?? THINGS.find((t) => t.kind === 'bat' && t.id === earned.wear.bat)!);
  $('back').focus({ preventScroll: true });
}
/** The level picked on the building. */
let chosen = 0;
function showLevels() {
  goIn('map');
  map ??= new Building(view.scene.environment);
  let before = 0;
  map.cells.forEach((_, i) => {
    const b = document.createElement('button');
    const n = document.createElement('span');
    n.textContent = i === ENDLESS ? '' : String(i + 1);
    b.append(n);
    const s = earned.stars[NAMES[i]] ?? 0;
    b.setAttribute('aria-label', i === ENDLESS ? labelOf(i) : `${labelOf(i)}, ${s} of 3 stars`);
    // The first tap picks a level, the second plays it. A mouse picks by pointing.
    b.onpointerenter = (e) => e.pointerType === 'mouse' && pick(i);
    b.onpointerdown = () => (before = chosen);
    b.onfocus = () => pick(i);
    b.onclick = (e) => {
      if (e.detail === 0 || before === i) return play(i);
      pick(i);
    };
    $('things').append(b);
  });
  arrange();
  // What was beaten since the last visit falls down now
  const stars = NAMES.slice(0, TRIAL).map((n) => earned.stars[n] ?? 0),
    fell = stars.flatMap((s, i) => (s && !earned.seen.includes(`level:${NAMES[i]}`) ? [i] : []));
  map.dress(stars, fell);
  if (fell.length) {
    earned.seen.push(...fell.map((i) => `level:${NAMES[i]}`));
    sound.play('collapse', 0.7);
    keep();
  }
  pick(tower ? ENDLESS : onward());
  $('choose').focus({ preventScroll: true });
}
function pick(i: number) {
  chosen = i;
  map!.choose(i);
  const big = document.createElement('b'),
    small = document.createElement('span'),
    s = earned.stars[NAMES[i]] ?? 0;
  big.textContent = labelOf(i);
  small.textContent =
    i === ENDLESS
      ? saved.tower?.walls ? `Your best: ${saved.tower.walls} ${saved.tower.walls === 1 ? 'wall' : 'walls'}` : 'How many walls can you clear?'
      : `${'★'.repeat(s)}${'☆'.repeat(3 - s)}  ${s === 3 ? 'All three stars!' : s ? `${PAR[i][s === 2 ? 0 : 1]} bat hits or fewer for ${'★'.repeat(s + 1)}` : WORLDS[PLACE[i]]}`;
  $('tag').replaceChildren(big, small);
}
function play(i: number) {
  tower = i === ENDLESS;
  if (!tower) wall = i;
  nextUp = false;
  leaveRoom();
  fresh();
}
/** Put the buttons over the real things. */
function arrange() {
  if (inside === 'map') {
    map!.resize(innerWidth, innerHeight, flat() ? 6 : FREE.map.top, flat() ? 6 : FREE.map.low);
    [...$('things').children].forEach((el, i) => {
      const q = map!.spot(i, innerWidth, innerHeight);
      Object.assign((el as HTMLElement).style, { left: `${q.x}px`, top: `${q.y}px`, width: `${q.w}px`, height: `${q.h}px` });
    });
    return;
  }
  if (!shop || !inside) return;
  shop.resize(innerWidth, innerHeight, FREE.shop.top, FREE.shop.low);
  shop.dress(has, earned.wear);
  [...$('things').children].forEach((el, i) => {
    const s = shop!.slots[i],
      b = el as HTMLButtonElement,
      q = shop!.spot(s, innerWidth, innerHeight),
      open = has(s.thing);
    Object.assign(b.style, { left: `${q.x}px`, top: `${q.y}px`, width: `${q.w}px`, height: `${q.h}px` });
    b.className = isNew(earned, s.thing) ? 'new' : '';
    b.setAttribute('aria-label', open ? nameOf(s.thing) : `Locked: ${need(earned, s.thing).text}`);
    b.setAttribute('aria-pressed', String(earned.wear[s.thing.kind] === s.thing.id));
  });
}
/** The name of a thing, or what it takes to get it. */
function tell(t: Thing) {
  const tag = $('tag'),
    big = document.createElement('b'),
    small = document.createElement('span'),
    open = has(t),
    n = need(earned, t);
  big.textContent = open ? nameOf(t) : 'Locked';
  small.textContent = open ? (earned.wear[t.kind] === t.id ? 'In use' : touch ? 'Tap to use it' : 'Click to use it') : n.text + (n.of ? ` (${n.have} of ${n.of})` : '');
  tag.replaceChildren(big, small);
  if (open || !n.of) return;
  const bar = document.createElement('i');
  bar.style.setProperty('--k', `${(n.have! / n.of) * 100}%`);
  tag.append(bar);
}
function take(t: Thing) {
  if (has(t)) {
    earned.wear[t.kind] = t.id;
    if (!earned.seen.includes(keyOf(t))) earned.seen.push(keyOf(t));
    view.wear(earned.wear.bat, earned.wear.ball, earned.wear.tail);
    shop!.take(shop!.slots.find((s) => s.thing === t)!);
    sound.play(t.kind === 'bat' ? 'bat' : 'catch', 0.7);
    keep();
    arrange();
  }
  tell(t);
}
function leaveRoom() {
  inside = null;
  $('room').hidden = true;
  document.body.classList.remove('inside');
}
function out() {
  const was = inside;
  leaveRoom();
  $(home ? 'start' : 'card').hidden = false;
  novelties();
  if (paused) sound.hush();
  $((was === 'map' ? 'levels' : 'shop') + (home ? '2' : '')).focus({ preventScroll: true });
}
$('shop').onclick = $('shop2').onclick = enter;
$('levels').onclick = $('levels2').onclick = showLevels;
$('choose').onclick = () => play(chosen);
$('back').onclick = out;
$('play').onclick = () => {
  sound.wake();
  play(onward());
};
$('endless').onclick = () => {
  sound.wake();
  play(ENDLESS);
};
$('set').onclick = () => {
  sound.wake();
  open('settings');
};
$('home').onclick = () => {
  sound.wake();
  goHome();
};

$('pause').onclick = () => {
  skip();
  open('pause');
};
$('leave').hidden = $('quit').hidden = parent === window;
$('quit').setAttribute('aria-label', 'Back to the console');
$('leave').onclick = $('quit').onclick = () => parent.postMessage('nb:exit', location.origin);
const WORLDS = { glasshouse: 'The Glasshouse', mill: 'The Timber Mill', castle: 'The Castle', cavern: 'The Ice Cavern', foundry: 'The Foundry' };
const fps = $<HTMLInputElement>('fpsbox');
fps.onchange = () => ($('fps').hidden = !fps.checked);
const steady = $<HTMLInputElement>('steady');
steady.checked = view.steady;
steady.onchange = () => {
  view.steady = steady.checked;
  keep();
};
const clear = $<HTMLInputElement>('clear');
clear.checked = view.clear;
clear.onchange = () => {
  view.clear = clear.checked;
  keep();
};
const slower = $<HTMLInputElement>('calm');
slower.checked = calm;
slower.onchange = () => {
  calm = slower.checked;
  if (!home) game.calm = calm ? 0.75 : 1;
  keep();
};
const hold = $<HTMLInputElement>('hold');
hold.checked = grip.keep;
hold.parentElement!.hidden = touch;
hold.onchange = () => {
  grip.set(hold.checked);
  keep();
};
const volume = $<HTMLInputElement>('volume');
const music = $<HTMLInputElement>('music');
const level = (v: unknown, or: number) => (typeof v === 'number' && v >= 0 && v <= 1 ? v : or);
sound.setVolume(level(saved.sound, sound.volume));
sound.setMusic(level(saved.music, sound.music));
volume.value = String(sound.volume);
music.value = String(sound.music);
volume.oninput = () => sound.setVolume(+volume.value);
music.oninput = () => sound.setMusic(+music.value);
volume.onchange = music.onchange = keep;
/** Any tap or key ends the replay. */
const skip = () => {
  if (replay.on) replay.stop(game);
};

// ---------- controls ----------
const held = new Set<string>();
const reach = HALF - BAT.half;
const clamp = (x: number) => Math.max(-reach, Math.min(reach, x));
let finger: { id: number; x: number; now: number; from: number; aim: number; far: number } | null = null;
/** Point a held ball at this place. */
const pointAt = (x: number) => game.turnAim(Math.atan2(x - game.bat.x, 5));
/** The thumb starts again from here: after a catch, and after letting go. */
const rebase = () => {
  if (finger) finger = { ...finger, x: finger.now, from: game.want, aim: game.aim, far: 0 };
};
const screen = $('view');
screen.addEventListener('pointerdown', (e) => {
  sound.wake();
  if (replay.on) return skip();
  if (!playing()) return;
  if (e.pointerType === 'mouse') {
    if (game.isHeld) pointAt(view.across(grip.x));
    else game.want = clamp(view.across(grip.x));
    game.launch();
    return hint();
  }
  if (!finger) finger = { id: e.pointerId, x: e.clientX, now: e.clientX, from: game.want, aim: game.aim, far: 0 };
});
addEventListener('pointermove', (e) => {
  if (!playing()) return;
  if (e.pointerType === 'mouse') {
    if (game.isHeld) pointAt(view.across(grip.x));
    else game.want = clamp(view.across(grip.x));
  } else if (finger?.id === e.pointerId) {
    finger.now = e.clientX;
    // The bat follows the thumb by the same distance, wherever the thumb is, and a little more
    const by = (view.across(e.clientX) - view.across(finger.x)) * 1.35;
    finger.far = Math.max(finger.far, Math.abs(e.clientX - finger.x));
    if (game.isHeld) return game.turnAim(finger.aim + by * 0.2);
    game.want = clamp(finger.from + by);
    if (game.want !== finger.from + by) finger = { ...finger, x: e.clientX, from: game.want };
  }
});
const lift = (e: PointerEvent) => {
  // An iPhone allows sound when the finger comes up, not when it goes down
  sound.wake();
  if (finger?.id !== e.pointerId) return;
  // A tap launches. Letting go after aiming does too.
  if ((finger.far < 10 || game.isHeld) && e.type === 'pointerup') {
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
  if (inside) {
    if (e.code === 'Escape') return e.repeat ? undefined : out();
    if (roam(e, $('room'))) e.preventDefault();
    return;
  }
  if (replay.on) return e.repeat ? undefined : skip();
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (e.repeat) return;
    if (paused || (home && !$('card').hidden)) open(null);
    else if (playing()) open('pause');
    return;
  }
  if (!playing()) {
    // A key still held down from the game doesn't count
    if (!e.repeat && !replay.on && roam(e, $($('card').hidden ? 'start' : 'card'))) e.preventDefault();
    return;
  }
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
  if (document.hidden && playing()) open('pause');
});
let push = 0;
/** With keys, start slowly for small corrections and speed up while held. */
function keys(dt: number) {
  const way = +RIGHT.some((k) => held.has(k)) - +LEFT.some((k) => held.has(k));
  push = way ? Math.min(1, push + dt * 4) : 0;
  if (way && game.isHeld) game.turnAim(game.aim + way * 1.5 * dt);
  else if (way) game.want = clamp(game.bat.x + way * (5 + 13 * push) * dt);
}

// ---------- words on screen ----------
function balls() {
  $('balls').textContent = '';
  for (let i = 0; i < Math.max(3, game.lives); i++) {
    const b = document.createElement('i');
    b.className = i < game.lives ? 'on' : '';
    $('balls').append(b);
  }
  $('balls').setAttribute('aria-label', `${game.lives} balls left`);
}
/** A new wall in the tower. */
function climb(floor: number, extra: boolean) {
  const place = placeOf(floor),
    moved = (floor - 1) % EACH === 0;
  view.start(game, place);
  sound.go(place);
  if (moved && !view.steady) $('view').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 700, easing: 'ease-out' });
  sound.play('gate_move', 0.8, 0, 1.15);
  landed = false;
  $('floor').textContent = `Wall ${floor}`;
  balls();
  hint();
  $('goal').textContent = extra ? `Wall ${floor}: an extra ball!` : `Wall ${floor}`;
  rebase();
}
let landed = true;
function hint() {
  if (game.lowering > 0) return void ($('hint').textContent = '');
  $('goal').textContent = game.phase === 'ready' && game.boss && game.boss.stage < 3 ? (game.boss.stage < 2 ? GOALS[wall] : game.boss instanceof Gatehouse ? 'Now break the glowing stone in the arch' : game.boss instanceof Furnace ? 'Now break the glowing collar at the top' : GOALS[wall]) ?? '' : '';
  const t = game.isHeld ? (touch ? 'Slide to aim, let go to fire' : 'Aim, then click') : game.phase !== 'ready' ? '' : (game.floor ?? 1) > 1 ? (touch ? 'Tap to launch' : 'Click to launch') : game.lives < 3 ? 'Launch again' : touch ? 'Slide to move, tap to launch' : 'Move the mouse, click to launch';
  $('hint').textContent = t;
}
/** What is switched on, and how much of it is left. */
const icons = new Map<Power, { el: HTMLElement; n: HTMLElement }>();
for (const p of Object.keys(POWER) as Power[]) {
  const el = document.createElement('div'),
    n = document.createElement('b');
  el.append(sign(p, 64), n);
  el.hidden = true;
  $('powers').append(el);
  icons.set(p, { el, n });
}
function powers() {
  for (const [p, { el, n }] of icons) {
    const left = game.power[p];
    el.hidden = left <= 0;
    if (left > 0) n.textContent = String(Math.ceil(left));
  }
}
let named = 0;
function name(p: Power) {
  $('named').textContent = POWER[p].name;
  $('named').style.color = POWER[p].color;
  named = 1.4;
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
  grip.want(playing());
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
  if (inside) return (inside === 'shop' ? shop! : map!).draw(view.gl, dt, view.steady);
  if (home) attract(dt);
  else if (!paused) advance(dt);
  view.draw(game, paused ? 0 : replay.on ? dt * SLOW : dt);
}
/** One step of the slow-motion replay. The camera glides in, and back again at the end. */
function again(dt: number) {
  const list = replay.step(game, dt);
  view.show(list, game);
  sound.hear(list, 0.62);
  const k = Math.min(1, replay.done * 4, (1 - replay.done) * 6);
  view.look.k = replay.on ? k * k * (3 - 2 * k) : 0;
  if (replay.on) return;
  document.body.classList.remove('replay');
  hint();
  ended = 1.5;
}
function advance(dt: number) {
  if (shown && document.body.classList.contains('replay')) return again(dt);
  keys(dt);
  owed += dt;
  while (owed >= STEP) {
    owed -= STEP;
    game.step();
  }
  const list = game.happened.splice(0);
  view.show(list, game);
  sound.hear(list);
  if (game.boss instanceof Crane) sound.winch(game.boss.phase === 'lift', CRANE.x + CRANE.reach);
  if (game.boss instanceof Gatehouse) sound.gate(game.boss.phase);
  sound.follow(game.phase === 'play' ? game.streak : 0, dt);
  if (!shown && !tower) replay.record(game, list, dt);
  if (!landed && game.lowering <= 0) {
    landed = true;
    sound.play('gate_slam', 0.7, 0, 0.8);
    const goal = $('goal').textContent;
    hint();
    if (game.phase === 'ready') $('goal').textContent = goal;
    // The next world, while this one is still being played
    if (tower && placeOf(game.floor! + 1) !== placeOf(game.floor!)) void view.prepare(placeOf(game.floor! + 1));
  }
  if (watch.see(game, list, dt)) keep();
  for (const h of list) {
    if (h.t === 'streak') streak(h.count, h.points, false);
    if (h.t === 'ended') streak(h.count, h.points, true);
    if (h.t === 'power') name(h.power);
    if (h.t === 'held') {
      rebase();
      hint();
    }
    if (h.t === 'bat' && $('hint').textContent) {
      hint();
      rebase();
    }
    if (h.t === 'climb') climb(h.floor, h.extra);
    if (h.t === 'lost') {
      balls();
      hint();
    }
  }
  powers();
  named -= dt;
  $('named').style.opacity = named > 0 ? '1' : '0';
  showing -= dt;
  $('streak').style.opacity = showing > 0 ? '' : '0';
  $('score').textContent = game.score ? game.score.toLocaleString('en-US') : '';
  if (game.phase === 'won' || game.phase === 'over') {
    ended += dt;
    if (game.phase === 'won' && !shown && ended > 0.6) {
      shown = true;
      const at = view.steady ? null : replay.start(game);
      if (at) {
        Object.assign(view.look, at);
        document.body.classList.add('replay');
        $('hint').textContent = touch ? 'Tap to skip' : 'Click to skip';
        showing = 0;
        $('streak').style.opacity = '0';
      }
    }
    if (ended > 1.8 && $('card').hidden) end();
  }
}
addEventListener('resize', () => {
  view.resize();
  arrange();
});

void Promise.all(loading).then(() => {
  view.wear(earned.wear.bat, earned.wear.ball, earned.wear.tail);
  // A level in the address starts at once
  if (ask.has('wall') || (ask.has('test') && !ask.has('start'))) fresh();
  else goHome(false);
  view.warm(game);
  $('load').remove();
  if (ask.has('test')) {
    // For checks: step the game by hand and draw only when asked, or with `live` watch a real game
    Object.assign(window, { lbs: { earned, attract, get shop() { return shop; }, get map() { return map; }, go: (n: number | 'tower') => play(n === 'tower' ? ENDLESS : n), replay, get game() { return game; }, view, sound, advance, draw: (dt = 0.016) => view.draw(game, dt), BAT_Y } });
    if (ask.get('test') !== 'live') return;
  }
  requestAnimationFrame((t) => {
    last = t;
    frame(t);
  });
});
