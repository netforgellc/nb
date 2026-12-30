import './trouble';
import { Grip } from './grip';
import { Controls } from './input';
import { Owner } from './owner';
import { loadModels } from './models';
import { lines, money } from './receipt';
import { ROOMS, YARD, type Level, type Room } from './room';
import { GAP, IDLE, multiplier, READY_AT, Sim, STEP } from './sim';
import { frantic, type Mood } from './music';
import { roam } from './roam';
import { Sound } from './sound';
import { add, clean, earned, names, open, visited, type Saved } from './stars';
import './style.css';
import { View } from './view';
import { Yard } from './yard';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const phone = matchMedia('(pointer: coarse)').matches;
const ask = new URLSearchParams(location.search), checking = ask.has('test');
/** Scripted checks keep their own progress, and never touch a player's. */
const KEY = 'nice-things' + (checking ? '-test' : '');
/** Frame rates are only shown to someone who asked: add ?speed to the address. */
const speed = checking || ask.has('speed');
/** How slowly the tower falls, and how long the owner is watched at the end, in seconds. */
const SLOW = 0.42;
const FAINT = 1.9;

let saved: Saved = clean(null);
try { saved = clean(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { /* nothing usable was kept */ }

// Kept apart from the stars, so that neither can spoil the other.
let levels = { effects: 0.7, tunes: 0.7 };
try {
  const l = JSON.parse(localStorage.getItem(`${KEY}-sound`) ?? 'null') as Partial<typeof levels> | null, ok = (v: unknown): v is number => typeof v === 'number' && v >= 0 && v <= 1;
  if (l) levels = { effects: ok(l.effects) ? l.effects : 0.7, tunes: ok(l.tunes) ? l.tunes : 0.7 };
} catch { /* nothing usable was kept */ }
const sound = new Sound(levels.effects, levels.tunes);
let racing = false, woken = false, streak = 0;

const asked = checking ? ask.get('room') : null;
/** The room chosen on the start card. A check can ask for one. */
const PLACES: Room[] = [...Object.values(ROOMS), YARD];
let room = PLACES.find((r) => r.id === asked) ?? ROOMS.front;
const make = (seed: number): Sim => (room.yard ? new Yard(seed) : new Sim(seed, room));
let sim = make(1);
let owner = new Owner();
await loadModels();
const view = new View($('view'), sim, phone);
$('card').dataset.ready = 'yes';
try { const c = localStorage.getItem(`${KEY}-calm`); if (c) view.calm = c === 'yes'; } catch { /* the device's own setting it is */ }
const grip = new Grip($('view'), () => { if (state === 'play') show('pause'); });
const controls = new Controls($('view'), $('stick'), { charge: $('charge'), kick: $('kick'), toss: $('toss') }, grip);
/** finale: the tower is down and the owner is on screen. */
let state: 'start' | 'play' | 'pause' | 'finale' | 'done' = 'start';
let stress = false, spare = 0, last = 0, slow = 1, after = 0;
let hint = 0, news = 0, stuck = 0, lastBroken = 0;
let told = [false, false, false];
const rate = { frames: 0, since: 0, now: 0, low: 0, skip: 0 };

// ---------- one go ----------
function begin(test = false): void {
  sim = make(1 + Math.floor(Math.random() * 1e6));
  owner = new Owner();
  view.reset(sim);
  sound.fresh();
  racing = false;
  streak = 0;
  controls.fresh();
  stress = test;
  spare = news = stuck = lastBroken = after = 0;
  slow = 1;
  told = [false, false, false];
  // The three moves are explained in the front shop. Later rooms only name what is new.
  hint = test ? 9 : room.yard ? (saved.yard.bill ? 9 : 10) : room.hint ? (saved[room.id as Level].bill ? 9 : 5) : saved.front.bill ? 3 : 0;
  Object.assign(rate, { frames: 0, since: 0, low: 0, skip: 2 });
  show('play');
  say('');
  stars($('got'), told);
  hud();
  if (test) sim.collapse();
}

function show(next: typeof state): void {
  state = next;
  controls.live = next === 'play';
  if (next !== 'play') controls.clear();
  $('card').hidden = next !== 'start' && next !== 'pause';
  $('bill').hidden = next !== 'done';
  document.body.classList.toggle('playing', next === 'play');
  if (next === 'done') return bill(!sim.over);
  if ($('card').hidden) return;
  $('title').textContent = next === 'pause' ? 'Paused' : 'Nice Things';
  $('info').textContent = next === 'start' && room.yard ? 'New stock keeps coming, each load dearer than the last. Leave through the gate when you have had enough.' : next === 'start' ? 'Wreck the place. When the ring under the tower glows, bring it down.' : '';
  goals();
  $('go').textContent = next === 'pause' ? 'Resume' : 'Start';
  $('leave').hidden = next !== 'pause';
  $('test').hidden = next === 'pause' || !speed;
  $('exit').hidden = parent === window;
  $('go').focus({ preventScroll: true });
}

/** The doors to choose from, and what there is to do behind this one. */
function goals(): void {
  $('rooms').hidden = state === 'pause';
  $('rooms').replaceChildren(...PLACES.map((r) => {
    const b = document.createElement('button'), row = document.createElement('span'), shut = !open(saved, r.id) && asked !== r.id;
    b.textContent = r.name;
    b.disabled = shut;
    b.setAttribute('aria-pressed', String(r === room));
    if (r.yard) row.textContent = shut ? 'Needs a bill from the front shop' : saved.yard.bill ? `Best ${money(saved.yard.bill)}` : 'New';
    else if (shut) row.textContent = 'Needs 1 star';
    else stars(row, saved[r.id as Level].stars);
    b.append(row);
    b.onclick = () => { if (r !== room) { room = r; fresh(); } };
    return b;
  }));
  if (room.yard) {
    const y = saved.yard;
    return $('goals').replaceChildren(...(y.bill ? [`Biggest bill ${money(y.bill)}`, `Longest combo ${y.combo}`, `Most deliveries ${y.deliveries}`] : ['There is no end and there are no stars, only the bill']).map((t) => { const li = document.createElement('li'); li.textContent = t; return li; }));
  }
  $('goals').replaceChildren(...names(room).map((name, i) => {
    const li = document.createElement('li'), star = document.createElement('span'), have = saved[room.id as Level].stars[i];
    star.className = 'star' + (have ? ' on' : '');
    star.textContent = '★';
    li.append(star, name + (i === 2 && !have ? ': watch the owner' : ''));
    return li;
  }));
}

function stars(el: HTMLElement, on: boolean[]): void {
  el.replaceChildren(...on.map((v) => { const s = document.createElement('span'); s.className = 'star' + (v ? ' on' : ''); s.textContent = v ? '★' : '☆'; return s; }));
  el.setAttribute('aria-label', `${on.filter(Boolean).length} of 3 stars this time`);
}

// ---------- the bill ----------
let printing = 0;
function bill(left: boolean): void {
  clearTimeout(printing);
  const cell = (t: string) => { const td = document.createElement('td'); td.textContent = t; return td; };
  const rows: HTMLElement[] = [];
  for (const l of lines(sim)) {
    const tr = document.createElement('tr');
    tr.append(cell(`${l.n} ${l.name}`), cell(l.cost));
    rows.push(tr);
    if (l.note) { const td = cell(l.note), note = document.createElement('tr'); td.colSpan = 2; note.className = 'note'; note.append(td); rows.push(note); }
  }
  $('rows').replaceChildren(...rows);
  $('sum').textContent = money(sim.bill);
  // Nobody leaves the yard too early.
  const counts = (!left || !!room.yard) && !stress, yard = sim instanceof Yard ? sim : null, now = earned(sim), was = saved[room.id], had = yard ? [] : saved[room.id as Level].stars, shut = PLACES.filter((r) => !open(saved, r.id));
  const marks = (yard ? [] : names(room)).map((name, i) => {
    const d = document.createElement('div'), b = document.createElement('b');
    b.textContent = '★';
    b.className = had[i] ? 'had' : '';
    d.append(b, name);
    return { d, b, fresh: counts && now[i]! };
  });
  $('stamps').replaceChildren(...marks.map((m) => m.d));
  $('stamps').hidden = stress || !!yard;
  const t = Math.round(sim.time), facts = [...(yard ? [`Deliveries ${yard.deliveries}`] : []), `Best combo ${sim.best}`, ...(sim.juggle > 1 ? [`Best juggle ${sim.juggle}`] : []), ...(sim.sold ? [`Lots sold ${sim.sold}`] : []), `Time ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`, ...(speed ? [`Lowest frame rate ${rate.low || rate.now || '?'}`] : [])];
  if (left && !yard) facts.push('Left early: no stars');
  else if (counts && was.bill) facts.push(sim.bill > was.bill ? 'Your biggest bill yet' : `Your biggest: ${money(was.bill)}`);
  if (counts) { saved = yard ? visited(saved, yard) : add(saved, sim); for (const r of shut) if (open(saved, r.id)) facts.push(r.yard ? 'Deliveries have started in the yard: see the start screen' : `The ${r.name.toLowerCase()} is open now`); try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* full or forbidden: play on */ } }
  $('facts').textContent = facts.join(' · ');

  // A line at a time, then the total, then the stamps. A tap or a key shows the rest at once.
  const steps: { el: HTMLElement; wait: number; then?: () => unknown }[] = [...rows.map((el) => ({ el, wait: 150, then: () => sound.play('tick', { loud: el.className ? 0.6 : 1 }) })), { el: $('sum'), wait: 450, then: () => sound.play('ching') }, ...marks.map((m) => ({ el: m.d, wait: m.fresh ? 420 : 120, then: () => { if (m.fresh) { m.b.className = 'new'; sound.play('stamp', { wait: 0.2 }); } } })), { el: $('facts'), wait: 0 }];
  for (const s of steps) s.el.classList.add('late');
  let i = 0;
  const next = (): void => {
    const s = steps[i++];
    if (!s) return;
    s.el.classList.remove('late');
    s.then?.();
    printing = window.setTimeout(next, s.wait);
  };
  hurry = () => { clearTimeout(printing); while (i < steps.length) { const s = steps[i++]!; s.el.classList.remove('late'); s.then?.(); } };
  $('bill').scrollTop = 0;
  if (view.calm) hurry(); else next();
  $('again').focus({ preventScroll: true });
}
let hurry = (): void => {};

// ---------- messages ----------
function say(text: string): void { const e = $('say'); if (e.textContent !== text) e.textContent = text; e.hidden = !text; }
function hints(dt: number): void {
  const touch = document.body.classList.contains('touch');
  if (sim.tower.state !== 'stand') return say('');
  if (news > 0) { news -= dt; if (news <= 0) say(''); return; }
  // Nobody should wander about wondering what is left.
  stuck = sim.broken === lastBroken ? stuck + dt : 0;
  lastBroken = sim.broken;
  if (sim instanceof Yard) {
    if (sim.leaving > 0.1) say('Keep walking to go home');
    else if (hint === 10 && sim.deliveries > 1) say(touch ? 'Toss something at the balloons: ten times the price' : 'Left click or Q: toss something at the balloons. Ten times the price');
    else if (hint === 11 && sim.progress() > 0.35) say('In a hurry? Ring the bell beside the gate');
    else say('');
    return;
  }
  if (hint === 0) say(touch ? 'Hold Charge, point with your other thumb, let go' : 'Hold the left button or Space, aim, let go');
  else if (hint === 1) say(touch ? 'Toss: throw what is in front up to the high shelves' : 'Left click or Q: toss what is in front up high');
  else if (hint === 2) say(touch ? 'Kick: things behind you fly across the room' : 'Right click or E: kick what is behind you across the room');
  else if (hint === 3 && (sim.pieces.some((p) => p.back) || sim.tables.some((t) => t.back))) say(touch ? 'It comes back! Get under it and toss or kick it again' : 'It comes back! Get under it and click again');
  else if (hint === 5) say(room.hint!);
  else if (hint === 6 && sim.tow) say('It came along! Turn him to aim, and off it flies');
  else if (hint === 7 && sim.lot) say('Under the spotlight: it sells for five times its price');
  else if (sim.ready) say(stuck > 6 ? 'The tower is ready when you are' : '');
  else if (stuck > 9 && !sim.idle) say('Toss or kick stools, china or wreckage at what is left');
  else say('');
}

/** Counts a juggle beside the combo. */
let popped = 0;
function pop(n: number): void {
  const j = $('juggle');
  j.textContent = `Juggle ${n}`;
  j.hidden = false;
  if (!view.calm) j.animate([{ transform: 'scale(1.5)' }, { transform: 'scale(1)' }], 160);
  clearTimeout(popped);
  popped = window.setTimeout(() => (j.hidden = true), 1600);
  if (hint < 4 && n === 1) hint = 4;
}

function events(): void {
  for (const e of sim.events) {
    view.take(e);
    owner.hear(e, sim);
    sound.hear(e, sim);
    if (e.type === 'charge' && hint === 0) hint = 1;
    else if (e.type === 'toss' && hint === 1) hint = 2;
    else if (e.type === 'kick' && hint === 2) hint = 3;
    else if (e.type === 'cloth' && hint === 5) hint = 6;
    else if (e.type === 'drive' && hint === 5) hint = 9;
    else if (e.type === 'leap' && hint === 5) hint = 7;
    else if (e.type === 'sold' && !stress) { if (sim.tower.state === 'stand') { say(`Sold for ${money(e.power)}!`); news = 1.3; } if (hint === 7) hint = 9; }
    else if (e.type === 'dead' && !stress) { say('Out of fuel'); news = 1.5; }
    else if (e.type === 'delivery' && sim instanceof Yard && !stress) { say(`Delivery ${sim.deliveries}: ${sim.title}`); news = 3; }
    else if (e.type === 'full') { say('The yard is full enough'); news = 1.5; }
    else if (e.type === 'bell' && hint >= 10) hint = 12;
    else if (e.type === 'break' && hint === 10 && e.kind === 'crate' && e.y > 2) hint = 11;
    else if (e.type === 'juggle') pop(e.power);
    else if (e.type === 'ready' && !stress) { say(saved[room.id as Level].stars[1] ? 'The tower is ready!' : `The tower is ready! Now, where is ${room.need}?`); news = 3; }
    else if (e.type === 'fall' && !stress) { document.body.classList.remove('playing'); if (!view.calm) view.shot = 'tower'; }
    else if (e.type === 'done') finish();
  }
  sim.events.length = 0;
  if (stress || room.yard) return;
  earned(sim).forEach((v, i) => {
    if (!v || told[i]) return;
    told[i] = true;
    stars($('got'), told);
    if (i === 2) sound.play('secret');
    if (sim.tower.state === 'stand') { say(`★ ${i === 2 ? 'You found the secret!' : names(room)[i]}`); news = 2.5; }
  });
}

function finish(): void {
  if (stress) return show('done');
  after = 0;
  $('combo').classList.remove('on');
  if (!view.calm) view.shot = 'window';
  show('finale');
}

function hud(): void {
  $('money').textContent = money(sim.bill);
  // Millions have to fit beside the counter on a phone.
  $('money').classList.toggle('long', sim.bill >= 1e6 || (!!room.yard && sim.bill >= 1e5));
  $('money').classList.toggle('huge', sim.bill >= 1e7);
  const c = $('combo');
  c.classList.toggle('on', sim.combo > 1);
  if (sim.combo > 1) {
    $('count').textContent = String(sim.combo);
    $('times').textContent = `prices x${multiplier(sim.combo)}`;
    c.style.setProperty('--k', String(sim.gap / GAP));
  }
  const next = sim instanceof Yard;
  $('until').lastChild!.textContent = next ? 'Next delivery' : 'Tower';
  $('got').hidden = next;
  $('until').style.setProperty('--k', String(sim instanceof Yard ? sim.progress() : Math.min(1, sim.spoiled / (sim.stock * READY_AT))));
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
  if (speed) $('fps').textContent = `${rate.now} fps, low ${rate.low || '-'}`;
}

// ---------- the loop ----------
/** Moves everything on by dt seconds. Returns how many seconds passed in the room. */
function advance(dt: number): number {
  if (state === 'finale') { owner.step(sim, dt); if ((after += dt) > FAINT) show('done'); return dt; }
  if (state !== 'play') return state === 'pause' ? 0 : dt;
  // Slow while the tower goes, with steps just as short, so it stays smooth.
  const want = sim.tower.state === 'fall' && !view.calm && !stress ? SLOW : 1;
  slow += (want - slow) * (1 - Math.exp(-(want < slow ? 9 : 2.5) * dt));
  const falling = sim.tower.state !== 'stand';
  const input = stress || falling ? IDLE : controls.read(sim.bull, (x, y) => view.ground(x, y));
  spare = Math.min(spare + dt, 0.1);
  let first = true;
  while (spare >= STEP && state === 'play') {
    spare -= STEP;
    sim.step(input, STEP * slow);
    events();
    first = false;
  }
  // Nothing was stepped, so a short press must wait for the next frame.
  if (first && !falling) controls.again(input);
  streak = sim.combo ? streak + dt : 0;
  racing = frantic(racing, sim.combo, streak);
  owner.step(sim, dt);
  hints(dt);
  hud();
  return dt * slow;
}

/** The owner's own little picture, while his window is out of sight. */
function face(): void {
  const on = state === 'play' && view.shot === 'play' && !stress && !view.seesWindow();
  $('face').hidden = !on;
  if (!on) return;
  const r = $('face').getBoundingClientRect();
  view.inset({ x: r.x, y: r.y, size: r.width });
}

function frame(now: number): void {
  const real = (now - last) / 1000;
  last = now;
  if (!held) {
    const dt = Math.min(real, 0.1);
    pace(real);
    view.draw(advance(dt), owner, dt);
    face();
  }
  grip.want(controls.live);
  // A locked mouse has no arrow, so the game draws one.
  $('pointer').hidden = !grip.locked || !controls.pointing;
  $('pointer').style.transform = `translate(${grip.x}px, ${grip.y}px)`;
  sound.update(sim, mood(), state === 'play' ? view.crunched : 0);
  requestAnimationFrame(frame);
}
/** The quartet falls silent for the tower, and comes back for the bill. */
function mood(): Mood {
  if (state === 'finale' || (state === 'play' && sim.tower.state !== 'stand')) return 'off';
  return state !== 'play' ? 'quiet' : racing ? 'frantic' : 'polite';
}
let held = false;

const go = $<HTMLButtonElement>('go');
go.disabled = false;
go.onclick = () => (state === 'pause' ? show('play') : begin());
$('test').onclick = () => begin(true);
$('leave').onclick = () => show('done');
$('again').onclick = () => begin(stress);
/** Back to a whole room, and the start card. */
function fresh(): void {
  sim = make(1);
  owner = new Owner();
  view.reset(sim);
  stars($('got'), [false, false, false]);
  hud();
  show('start');
}
$('home').onclick = () => fresh();
$('exit').onclick = () => parent.postMessage('nb:exit', location.origin);
const still = $<HTMLInputElement>('calm');
still.checked = view.calm;
still.onchange = () => { view.calm = still.checked; try { localStorage.setItem(`${KEY}-calm`, still.checked ? 'yes' : 'no'); } catch { /* full or forbidden: play on */ } };
const hold = $<HTMLInputElement>('hold');
try { hold.checked = localStorage.getItem(`${KEY}-hold`) !== 'no'; } catch { /* on, then */ }
grip.set(hold.checked);
hold.onchange = () => { grip.set(hold.checked); try { localStorage.setItem(`${KEY}-hold`, hold.checked ? 'yes' : 'no'); } catch { /* full or forbidden: play on */ } };
$('bill').addEventListener('pointerdown', () => hurry());
$('pause').onclick = () => { if (state === 'play') show('pause'); };
// The end can be skipped once it has begun.
const skip = () => { if (state === 'finale' && after > 0.3) show('done'); };
$('view').addEventListener('pointerdown', skip);
addEventListener('keydown', (e) => {
  if (state === 'finale' && !e.repeat) return skip();
  if (state === 'done') hurry();
  // Menus with the arrow keys or the console's buttons.
  if (state !== 'play' && !e.repeat && roam(e, $(state === 'done' ? 'bill' : 'card'))) return e.preventDefault();
  if (e.code !== 'Escape' && e.code !== 'KeyP') return;
  if (state === 'play') show('pause');
  else if (state === 'pause') show('play');
});
addEventListener('blur', () => { if (state === 'play') show('pause'); });
document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'play') show('pause'); if (document.hidden) sound.rest(); else if (woken) sound.wake(); });
for (const n of ['pointerup', 'keydown'] as const) addEventListener(n, () => { woken = true; sound.wake(); }, true);
for (const id of ['effects', 'tunes'] as const) {
  const el = $<HTMLInputElement>(id);
  el.value = String(levels[id]);
  el.oninput = () => { levels[id] = +el.value; sound.volume(levels.effects, levels.tunes); };
  el.onchange = () => {
    if (id === 'effects') sound.play('small_break');
    try { localStorage.setItem(`${KEY}-sound`, JSON.stringify(levels)); } catch { /* full or forbidden: play on */ }
  };
}

// For the scripted checks: hold the clock, step the room, and draw only the frames that are looked at.
if (checking)
  Object.assign(window, {
    room: {
      get sim() { return sim; },
      get state() { return state; },
      get owner() { return owner; },
      get slow() { return slow; },
      view, controls, begin, sound,
      hold: (on: boolean) => (held = on),
      run: (seconds: number) => { for (let t = 0; t < seconds; t += STEP) { const d = advance(STEP); view.shards.scatter(sim.bull.x, sim.bull.z, sim.bull.vx, sim.bull.vz, 0.6); view.shards.step(d); view.drawMan(owner, STEP); view.follow(STEP); } },
      draw: () => { view.draw(0, owner, 0); face(); },
    },
  });

view.warm();
show('start');
requestAnimationFrame((t) => { last = t; frame(t); });
