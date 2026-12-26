import './style.css';
import { Controls, way } from './input';
import { CAVE, level, ZONE, ZONES } from './mountain';
import { Sim, STEP, T, type Event, type Input } from './sim';
import { load, record, store } from './save';
import { Sound } from './sound';
import { loadModels, type Who } from './models';
import { View } from './view';

const $ = <E extends HTMLElement>(q: string) => document.querySelector<E>(q)!;
try {
  await loadModels();
} catch (e) {
  $('#info').textContent = 'The game could not load. Check your connection, then reload the page.';
  throw e;
}
const view = new View($('#view'));
const controls = new Controls($('#view'), $('.jump'), $('#stick'));
const sound = new Sound();

type Mode = 'ready' | 'play' | 'pause' | 'over';
let mode: Mode = 'ready';
let sim = new Sim(1);
const save = load();
let newBest = false;
let overFor = 0;
let frames = 0;
let played = 0;
let sayUntil = 0;

/** Trying out a place further down doesn't count towards the records. */
let practice = false;
function fresh(from = 0): void {
  practice = from > 0;
  sim = new Sim(Math.floor(Math.random() * 2 ** 31), from);
  view.reset(sim);
}

function say(text: string, seconds = 1.6): void {
  $('#say').textContent = text;
  $('#say').classList.add('on');
  sayUntil = performance.now() + seconds * 1000;
}

/** Small text beside the skier, for things too minor to shout about. */
function nudge(text: string): void {
  const at = view.project(sim.x, sim.y, 3);
  const el = document.createElement('b');
  el.className = 'nudge';
  el.textContent = text;
  el.style.left = at.x + 'px';
  el.style.top = at.y + 'px';
  $('#hud').append(el);
  setTimeout(() => el.remove(), 700);
}

function bump(): void {
  $('#combo').animate?.([{ transform: 'scale(1.5)' }, { transform: 'scale(1)' }], { duration: 250, easing: 'ease-out' });
}

function show(next: Mode): void {
  mode = next;
  controls.clear();
  $('#card').hidden = next === 'play';
  $('#hud').hidden = next === 'ready';
  view.title = next === 'ready';
  document.body.classList.toggle('ready', view.title);
  if (next === 'play') return;
  const touch = controls.touch;
  $('#help').hidden = next === 'over';
  $<HTMLDetailsElement>('#help').open = innerHeight > 600 && (next === 'pause' || (!save.runs && innerWidth > innerHeight));
  $('#result').hidden = next !== 'over';
  $('#start').hidden = next === 'pause';
  $('#who').hidden = next === 'pause';
  $('#go').textContent = { ready: 'Start', pause: 'Resume', over: 'Again', play: '' }[next];
  $('h1').textContent = { ready: 'Yeti or Not', pause: 'Paused', over: newBest ? 'New best!' : 'He got you!', play: '' }[next];
  const fps = played > 3 ? ` Average ${Math.round(frames / played)} frames per second.` : '';
  $('#info').textContent = next === 'over' ? `Score ${sim.score}.${practice ? ' Practice, so not saved.' : ''}${fps}` : save.runs ? `Best score ${save.best}` : controls.touch ? 'Push the circle where you want to ski. Jump, then push it again for tricks.' : 'Ski fast, land tricks, and listen for footsteps.';
  const rows = touch
    ? [
        ['Left circle', 'Ski the way you push it. Down is faster, up brakes'],
        ['In the air', 'Push the circle again: sideways to spin, up or down to flip'],
        ['Jump', 'Hold it again in the air to grab. Let go before you land'],
      ]
    : [
        ['Mouse', 'Ski towards the pointer. Further down is faster, behind you brakes'],
        ['Click', 'Jump. In the air, hold it beside the skier to spin, above or below to flip'],
        ['Right button', 'Grab in the air. Let go before you land'],
        ['Arrow keys', '← → turn, ↓ tuck, ↑ brake'],
        ['Space', 'Jump, then hold an arrow to spin or flip, or Space again to grab'],
      ];
  const result = [
    ['Reached', ZONES[level(sim.y) % 4] + (sim.level > 3 ? `, lap ${Math.floor(sim.level / 4) + 1}` : '')],
    ['Distance', `${Math.floor(sim.y)} (furthest ${save.furthest})`],
    ['Tricks', `${sim.won.tricks}, best combo ×${sim.bestCombo}`],
    ['Near misses', String(sim.won.near)],
    ['Yeti escapes', `${sim.won.yeti} (${sim.escapes === 1 ? 'once' : sim.escapes + ' times'})`],
    ['Best score', String(save.best)],
  ];
  $(next === 'over' ? '#result' : '#how').replaceChildren(
    ...(next === 'over' ? result : rows).flatMap(([a, b]) => {
      const k = document.createElement('b');
      const v = document.createElement('span');
      k.textContent = a;
      v.textContent = b;
      return [k, v];
    }),
  );
}

const PLACES: [string, number][] = [
  ['The top', 0],
  ['Just before the yeti', ZONE - T.hunt[0] - T.warn - 40],
  ['Ski village', ZONE + 5],
  ['Frozen lake', ZONE * 2 + 5],
  ['Ice cave', ZONE * 2 + CAVE - 40],
  ['Night ridge', ZONE * 3 + 5],
  ['Second time round', ZONE * 4 + 5],
];
const from = $<HTMLSelectElement>('#from');
from.append(...PLACES.map(([name, y]) => new Option(name, String(y))));

function go(): void {
  sound.start();
  if (mode !== 'pause') {
    fresh(Number(from.value));
    frames = played = 0;
    $('#say').classList.remove('on');
    newBest = false;
  }
  show('play');
  (document.activeElement as HTMLElement | null)?.blur();
}

const LINES = {
  beginner: ['“Sorry! Sorry! Sorry!”', '“How do I stop?”', '“It’s my first day!”'],
  boarder: ['“Dude! My line!”', '“Nice parking spot!”', '“Did you even look?”'],
  dog: ['The dog licks your face ♥', 'Woof! ♥'],
};
function react(e: Event): void {
  const snow = (n: number, power: number) => view.burst(sim.x, sim.y, 0, n, power);
  switch (e.type) {
    case 'ramp':
      return snow(8, 2);
    case 'land':
      snow(12, 2.5);
      sound.thump(0.35);
      if (e.points) say(`${e.trick} +${e.points}`);
      if (e.points && sim.combo > 1) bump();
      return;
    case 'wobble':
      sound.thump(0.4);
      return say(e.points ? `${e.trick} +${e.points}, wobble!` : 'Wobble!', 1.1);
    case 'near':
      return nudge('Close! +25');
    case 'crash':
      snow(45, 6);
      sound.thump(1, 90);
      view.hit(0.7);
      if (sim.yeti.state === 'hunt') say(controls.touch ? 'Tap fast to get up!' : 'Press fast to get up!', 1.2);
      return;
    case 'up':
      sayUntil = 0;
      return;
    case 'warn':
      sound.rumble();
      view.omen(sim);
      return say('Something is following you…', 2.5);
    case 'hunt':
      sound.thump(1, 60);
      view.hit(0.8);
      return say('YETI! Tuck!', 2);
    case 'stagger':
      view.burst(sim.yeti.x, sim.yeti.y, 1, 20, 5);
      sound.thump(0.7, 100);
      return say('He hit something!', 1);
    case 'drop':
      return snow(10, 2);
    case 'bowled':
      return sound.thump(0.8, 90);
    case 'clip':
      view.smash(e.hit);
      sound.thump(0.4, 160);
      return nudge(e.hit.kind === 'snowman' ? 'Sorry, snowman!' : 'Clipped a flag');
    case 'bump':
      return say(LINES[e.who][Math.floor(Math.random() * LINES[e.who].length)], 1.8);
    case 'gate':
      sound.thump(0.5, 200);
      return say((sim.escapes && sim.yeti.state === 'sulk' && sim.y - sim.yeti.y < 60 ? 'Escaped! ' : '') + ZONES[e.level % 4], 2.8);
    case 'escape':
      return say(`Escaped! +${1000 * sim.escapes}`, 2.5);
    case 'caught':
      snow(40, 6);
      sound.thump(1, 60);
      view.hit(1);
      overFor = 0;
      if (practice) return;
      newBest = record(save, { score: sim.score, metres: Math.floor(sim.y), combo: sim.bestCombo, escapes: sim.escapes });
      store(save);
  }
}

/** Ski towards the mouse. Far down the screen tucks, behind the skier brakes. Hold a button in the air for tricks. */
function steer(): Partial<Input> {
  const m = controls.mouse;
  if (controls.touch) return controls.steer();
  if (!m.on) return {};
  const me = view.project(sim.x, sim.y, sim.z);
  const dx = m.x - me.x;
  const dy = m.y - me.y;
  if (sim.state === 'air') {
    if (!m.held || !m.inAir) return {};
    return { [way(dx, dy)]: true };
  }
  const to = view.ground(m.x, m.y);
  const x = to.x - sim.x;
  const y = to.y - sim.y;
  if (y < -1) return { brake: true, aim: Math.abs(x) < 2 ? 0 : Math.sign(x) * T.maxHeading };
  return { aim: Math.hypot(x, y) < 1.5 ? 0 : Math.atan2(x, Math.max(y, 0.01)), tuck: dy > (innerHeight - me.y) * 0.5 };
}

function tick(seconds: number): void {
  controls.fly(sim.state === 'air');
  const mouse = steer();
  for (const q of ['#aim', '#stick']) $(q).classList.toggle('fast', !!mouse.tuck);
  for (let t = 0; t < seconds; t += STEP) {
    const i = controls.read(sim.state === 'down');
    // A trick must not carry on as a tuck or turn (or the other way round) if the skier lands or takes off mid-frame.
    sim.step((sim.state === 'air') === controls.flying ? { ...i, ...mouse, jump: i.jump, grab: i.grab } : i);
  }
  for (const e of sim.events.splice(0)) react(e);
}

function hud(): void {
  $('#score b').textContent = String(sim.score);
  $('#score small').textContent = `${Math.max(0, Math.floor(sim.y))} m · ${Math.round(sim.speed * 3.6)} km/h`;
  const label = sim.state === 'air' ? 'Grab' : sim.state === 'down' ? 'Get up' : 'Jump';
  if ($('.jump').textContent !== label) $('.jump').textContent = label;
  $('#combo').hidden = sim.combo < 2;
  $('#combo b').textContent = '×' + sim.combo;
  $('#combo i').style.transform = `scaleX(${Math.max(0, sim.comboLeft / T.combo)})`;
  if (performance.now() > sayUntil) $('#say').classList.remove('on');
  const hunted = sim.yeti.state === 'hunt' && sim.state !== 'caught';
  const near = hunted ? Math.max(0, 1 - sim.gap / 32) : 0;
  $('#edge').style.opacity = String(near * 0.75);
  const him = $('#him');
  const at = view.project(sim.yeti.x, sim.yeti.y, 2);
  him.hidden = !hunted || mode !== 'play' || (at.y > 20 && at.x > 0 && at.x < innerWidth);
  if (!him.hidden) {
    him.style.left = Math.max(60, Math.min(innerWidth - 60, at.x)) + 'px';
    him.style.top = 'max(12px, env(safe-area-inset-top))';
    him.querySelector('b')!.textContent = Math.round(sim.gap) + ' m';
  }
  const far = sim.yeti.state === 'near' ? 0.08 : 0;
  sound.update(mode === 'play' ? sim.speed : 0, sim.state === 'ski' && mode === 'play' ? Math.abs(sim.heading - sim.going) * sim.speed : 0, mode === 'play' ? Math.max(near, far) : 0);
}

let last = performance.now();
let left = 0;
let shownAt = last;
let shownFrames = 0;
function frame(now: number): void {
  requestAnimationFrame(frame);
  const real = Math.max(0, (now - last) / 1000);
  last = now;
  const dt = Math.min(real, 0.05);
  if (mode === 'play') {
    frames++;
    played += real;
    left += dt;
    const whole = Math.floor(left / STEP);
    left -= whole * STEP;
    tick((whole - 0.5) * STEP);
    // Any press skips the ending, but not in the first moment, when you are still trying to get away.
    if (sim.state === 'caught' && ((overFor += dt) > 1.4 || (overFor > 0.45 && Object.values(controls.read(true)).includes(true)))) show('over');
  }
  shownFrames++;
  if (now - shownAt > 500) {
    $('#fps').textContent = Math.round((shownFrames * 1000) / (now - shownAt)) + ' fps';
    shownAt = now;
    shownFrames = 0;
  }
  document.body.classList.toggle('touch', controls.touch);
  document.body.classList.toggle('dark', view.dark);
  const pointing = mode === 'play' && controls.mouse.on && !controls.touch;
  document.body.classList.toggle('mouse', pointing);
  $('#aim').hidden = !pointing;
  $('#aim').style.transform = `translate(${controls.mouse.x}px, ${controls.mouse.y}px)`;
  view.draw(sim, mode === 'pause' ? 0 : dt);
  hud();
}

$('#go').onclick = () => go();
const who = document.querySelectorAll<HTMLButtonElement>('#who button');
function choose(name: Who): void {
  view.wear(name);
  for (const b of who) b.setAttribute('aria-pressed', String(b.value === name));
}
for (const b of who)
  b.onclick = () => {
    save.who = b.value as Who;
    choose(save.who);
    store(save);
  };
$('#menu').onclick = () => show('pause');
$('#mute').onclick = () => {
  setSound(!sound.muted);
  save.muted = sound.muted;
  store(save);
};
function setSound(muted: boolean): void {
  sound.mute(muted);
  $('#mute').textContent = 'Sound: ' + (sound.muted ? 'off' : 'on');
  $('#mute').setAttribute('aria-pressed', String(sound.muted));
}
if (parent !== window) $('#exit').hidden = false;
$('#exit').onclick = () => parent.postMessage('nb:exit', location.origin);
addEventListener('keydown', (e) => {
  if (e.repeat) return;
  if (e.code === 'Escape') mode === 'play' ? show('pause') : mode === 'pause' && go();
  else if ((e.code === 'Space' || e.code === 'Enter') && mode !== 'play' && !(e.target as HTMLElement).closest('button')) {
    e.preventDefault();
    go();
  }
});
addEventListener('resize', () => view.resize());
document.addEventListener('visibilitychange', () => document.hidden && mode === 'play' && show('pause'));

setSound(save.muted);
choose(save.who);
fresh();
$<HTMLButtonElement>('#go').disabled = false;
show('ready');
requestAnimationFrame(frame);

// For automated checks: run the game forward without waiting for it.
Object.assign(window, {
  __yeti: {
    get sim() { return sim; },
    get mode() { return mode; },
    set(seed: number, y: number) {
      sim = new Sim(seed, y);
      view.reset(sim);
    },
    view,
    tick,
  },
});
