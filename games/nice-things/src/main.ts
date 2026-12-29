import { Controls } from './input';
import { STUFF, type Kind } from './room';
import { GAP, IDLE, multiplier, READY_AT, Sim, STEP } from './sim';
import './style.css';
import { View, VIEWS } from './view';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const money = (n: number) => '$' + n.toLocaleString('en-US');
const phone = matchMedia('(pointer: coarse)').matches;
const BEST = 'nice-things-test';

let sim = new Sim(1);
const view = new View($('view'), sim, phone);
const controls = new Controls($('view'), $('stick'), { charge: $('charge'), kick: $('kick'), toss: $('toss') });
let state: 'start' | 'play' | 'pause' | 'done' = 'start';
let stress = false, spare = 0, last = 0, freeze = 0;
let hint = 0, news = 0, stuck = 0, lastBroken = 0;
const rate = { frames: 0, since: 0, now: 0, low: 0, skip: 0 };

// ---------- one go ----------
function begin(test = false): void {
  sim = new Sim(1 + Math.floor(Math.random() * 1e6));
  view.reset(sim);
  controls.fresh();
  stress = test;
  spare = freeze = news = stuck = lastBroken = 0;
  hint = test ? 9 : 0;
  Object.assign(rate, { frames: 0, since: 0, low: 0, skip: 2 });
  show('play');
  say('');
  if (test) sim.collapse();
}

function show(next: typeof state): void {
  state = next;
  controls.live = next === 'play';
  if (next !== 'play') controls.clear();
  $('card').hidden = next === 'play';
  document.body.classList.toggle('playing', next === 'play');
  if (next === 'play') return;
  $('title').textContent = next === 'done' ? (stress ? 'Speed test' : 'The bill') : next === 'pause' ? 'Paused' : 'Nice Things';
  $('info').textContent = next === 'start' ? 'Test room, simple shapes, no sound. Wreck the place. When the ring under the tower glows, bring the tower down.' : next === 'done' && stress ? 'Everything came down at once.' : '';
  $('how').hidden = next === 'done';
  $('bill').hidden = next !== 'done';
  $('go').textContent = next === 'pause' ? 'Resume' : next === 'start' ? 'Start' : 'Again';
  $('leave').hidden = next !== 'pause' || stress;
  $('test').hidden = next === 'pause';
  if (next === 'done') bill();
  $('go').focus({ preventScroll: true });
}

function bill(): void {
  const names: Record<string, string> = { cup: 'Teacups', plate: 'Plates', bowl: 'Bowls', teapot: 'Teapots', vase: 'Vases', shelf: 'Shelves', table: 'Tables' };
  const rows = Object.entries(sim.counts).map(([k, c]) => [names[k]!, String(c!.n), money(c!.cost)]);
  const table = $('rows');
  table.replaceChildren(...rows.map((r) => { const tr = document.createElement('tr'); for (const c of r) { const td = document.createElement('td'); td.textContent = c; tr.append(td); } return tr; }));
  const t = Math.round(sim.time);
  $('sum').textContent = money(sim.bill);
  const old = Number(localStorage.getItem(BEST) ?? 0);
  if (!stress && sim.bill > old) localStorage.setItem(BEST, String(sim.bill));
  const facts = [`Best combo ${sim.best}`, `Time ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`, `Lowest frame rate ${rate.low || rate.now || '?'}`];
  if (!stress) facts.push(sim.bill > old ? 'Your biggest bill yet' : `Your biggest: ${money(old)}`);
  $('facts').textContent = facts.join(' · ');
}

// ---------- messages ----------
function say(text: string): void { const e = $('say'); if (e.textContent !== text) e.textContent = text; e.hidden = !text; }
function hints(dt: number): void {
  const touch = document.body.classList.contains('touch');
  if (news > 0) { news -= dt; if (news <= 0) say(''); return; }
  // Nobody should wander about wondering what is left.
  stuck = sim.broken === lastBroken ? stuck + dt : 0;
  lastBroken = sim.broken;
  if (hint === 0) say(touch ? 'Hold Charge, turn with the circle, let go' : 'Hold the left button or Space, aim, let go');
  else if (hint === 1) say(touch ? 'Kick: things behind you fly across the room' : 'E kicks what is behind you across the room');
  else if (hint === 2) say(touch ? 'Toss: throw what is in front up to the high shelves' : 'Right button or Q tosses what is in front up high');
  else if (sim.ready && sim.tower.state === 'stand') say(stuck > 6 ? 'The tower is ready when you are' : '');
  else if (stuck > 9 && sim.tower.state === 'stand') say('Kick or toss stools, china or wreckage at what is left');
  else say('');
}

function events(): void {
  for (const e of sim.events) {
    view.take(e);
    if (e.type === 'charge' && hint === 0) hint = 1;
    else if (e.type === 'kick' && hint === 1) hint = 2;
    else if (e.type === 'toss' && hint === 2) hint = 3;
    else if (e.type === 'ready' && !stress) { say('The tower is ready!'); news = 3; }
    else if (e.type === 'fall') { say(''); news = 0.1; hint = 9; }
    else if (e.type === 'done') show('done');
    // A split second of stillness on a big hit.
    if (!view.calm && ((e.type === 'break' && STUFF[e.kind as Kind].price > 30 && e.y > 1) || e.type === 'wood')) freeze = Math.max(freeze, 0.035);
  }
  sim.events.length = 0;
}

function hud(): void {
  $('money').textContent = money(sim.bill);
  const c = $('combo');
  c.classList.toggle('on', sim.combo > 1);
  if (sim.combo > 1) {
    $('count').textContent = String(sim.combo);
    $('times').textContent = `prices x${multiplier(sim.combo)}`;
    c.style.setProperty('--k', String(sim.gap / GAP));
  }
  const k = Math.min(1, sim.spoiled / (sim.stock * READY_AT));
  $('until').style.setProperty('--k', String(k));
  $('until').classList.toggle('full', sim.ready);
}

function pace(dt: number): void {
  rate.frames++;
  rate.since += dt;
  if (rate.since < 0.5) return;
  rate.now = Math.round(rate.frames / rate.since);
  rate.frames = rate.since = 0;
  if (rate.skip > 0) rate.skip--;
  else if (state === 'play' && (!rate.low || rate.now < rate.low)) rate.low = rate.now;
  $('fps').textContent = `${rate.now} fps, low ${rate.low || '-'}`;
}

// ---------- the loop ----------
function advance(dt: number): void {
  if (state === 'play') {
    if (freeze > 0) freeze -= dt;
    else {
      const input = stress ? IDLE : controls.read(sim.bull, (x, y) => view.ground(x, y), (x, y) => view.turned(x, y));
      spare = Math.min(spare + dt, 0.1);
      let first = true;
      while (spare >= STEP && state === 'play') {
        spare -= STEP;
        sim.step(input);
        events();
        first = false;
      }
      // Nothing was stepped, so a short press must wait for the next frame.
      if (first) keep(input);
    }
    hints(dt);
    hud();
  }
}
function keep(i: { charge: boolean; kick: boolean; toss: boolean }): void { controls.again(i); }

function frame(now: number): void {
  const real = (now - last) / 1000;
  last = now;
  if (!paused) {
    const dt = Math.min(real, 0.1);
    pace(real);
    advance(dt);
    view.draw(state === 'pause' || freeze > 0 ? 0 : dt);
  }
  requestAnimationFrame(frame);
}
let paused = false;

$('go').onclick = () => (state === 'pause' ? show('play') : begin());
$('test').onclick = () => begin(true);
$('leave').onclick = () => show('done');
$('pause').onclick = () => { if (state === 'play') show('pause'); };
const LOOK = 'nice-things-view';
function look(n: number): void {
  view.look(n);
  localStorage.setItem(LOOK, String(view.angle));
  $('look').textContent = 'View ' + 'ABCD'[view.angle];
  if (state === 'play') { say(VIEWS[view.angle]!.name); news = 1.5; }
}
$('look').onclick = (e) => { look(view.angle + 1); (e.currentTarget as HTMLElement).blur(); };
look(Number(localStorage.getItem(LOOK)) || 0);
addEventListener('keydown', (e) => {
  if (e.code === 'KeyC' && !e.repeat) return look(view.angle + 1);
  if (e.code !== 'Escape' && e.code !== 'KeyP') return;
  if (state === 'play') show('pause');
  else if (state === 'pause') show('play');
});
addEventListener('blur', () => { if (state === 'play') show('pause'); });
document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'play') show('pause'); });

// For the scripted checks: hold the clock, step the room, and draw only the frames that are looked at.
if (new URLSearchParams(location.search).has('test'))
  Object.assign(window, {
    room: {
      get sim() { return sim; },
      get state() { return state; },
      view, controls, begin, look,
      hold: (on: boolean) => (paused = on),
      run: (seconds: number) => { for (let t = 0; t < seconds; t += STEP) { advance(STEP); view.shards.scatter(sim.bull.x, sim.bull.z, sim.bull.vx, sim.bull.vz, 0.6); view.shards.step(STEP); view.follow(STEP); } },
      draw: () => view.draw(STEP),
    },
  });

view.warm();
show('start');
requestAnimationFrame((t) => { last = t; frame(t); });
