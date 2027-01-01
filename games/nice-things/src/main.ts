import './trouble';
import { Doorstep } from './doorstep';
import { Grip } from './grip';
import { Controls } from './input';
import { Owner } from './owner';
import { loadCorner, loadModels, loadOutfits } from './models';
import { lines, money } from './receipt';
import { GROCERY, ROOMS, YARD, type Level, type Room } from './room';
import { Market } from './grocery';
import { GAP, IDLE, multiplier, READY_AT, Sim, STEP } from './sim';
import { frantic, type Mood } from './music';
import { Prices } from './prices';
import { roam } from './roam';
import { Sound } from './sound';
import { add, brief, clean, earned, fame, names, open, opened, visited, type Saved } from './stars';
import { HOUSES, route, Street, type Door, type House } from './street';
import { Corner, PLAZA } from './bandstand';
import './style.css';
import { Tailor } from './tailor';
import { View } from './view';
import { cleanKept, count, hand, news as fresh, outfit, OUTFITS, progress, type Counts, type OutfitId } from './wardrobe';
import { Yard } from './yard';

const WORN = import.meta.glob<string>('../assets/outfits/*.webp', { query: '?url', import: 'default', eager: true });
const PICTURES = import.meta.glob<string>('../assets/rooms/*.webp', { query: '?url', import: 'default', eager: true });
const TASK = 'Wreck the place. When the ring under the tower glows, bring it down.';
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

let kept = cleanKept(null);
try { kept = cleanKept(JSON.parse(localStorage.getItem(`${KEY}-outfits`) ?? 'null')); } catch { /* nothing usable was kept */ }
const keep = (): void => { try { localStorage.setItem(`${KEY}-outfits`, JSON.stringify(kept)); } catch { /* full or forbidden: play on */ } };
// The stars he has already count.
/** New outfits that have not been celebrated yet. */
const waiting = hand(kept, saved);
if (waiting.length) keep();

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
const PLACES: Room[] = [...Object.values(ROOMS), YARD, GROCERY];
/** What is round the corner. Its models are only fetched for whoever goes there. */
const CORNER: ReadonlySet<Door> = new Set(PLAZA.houses.map((h) => h.id));
let room = PLACES.find((r) => r.id === asked) ?? ROOMS.front;
const make = (seed: number): Sim => (room.yard ? new Yard(seed) : room.carts ? new Market(seed) : new Sim(seed, room));
/** Back in front of the shops, at the door of this room. */
const outside = (at: Door): Street => {
  const { known, evening } = fame(saved);
  sound.hour = evening ? 'evening' : 'day';
  // Read by early.js the next time, before any of this has loaded.
  try { localStorage.setItem(`${KEY}-evening`, evening ? 'yes' : 'no'); } catch { /* then it opens on the day */ }
  const { houses } = CORNER.has(at) ? PLAZA : { houses: HOUSES }, rated = (id: Door): id is Level => id in ROOMS || id === 'grocery';
  view.town = { evening, doors: Object.fromEntries(houses.map(({ id }) => [id, { stars: rated(id) ? saved[id].stars.filter(Boolean).length : null, shut: !opened(saved, id) }])) as Record<Door, { stars: number | null; shut: boolean }> };
  // Every open shop has somebody at the door. Where he has earned a star, they know better by now.
  const keepers: Partial<Record<Door, boolean>> = { tailor: false };
  for (const { id } of houses) if (rated(id) && opened(saved, id)) keepers[id] = saved[id].stars.some(Boolean);
  const s = new (CORNER.has(at) ? Corner : Street)(1 + Math.floor(Math.random() * 1e6), at, known, keepers);
  s.unlocked = new Set(houses.map((h) => h.id).filter((id) => opened(saved, id)));
  return s;
};
document.documentElement.classList.toggle('evening', fame(saved).evening);
let sim = make(1);
let owner = new Owner();
// The signs are painted with it. Without it they are still readable.
await Promise.all([loadModels(), document.fonts.load('40px Playball').catch(() => []), kept.wear ? loadOutfits().catch(() => { /* then he goes without */ }) : null]);
const view = new View($('view'), sim, phone);
view.dress(kept.wear);
$('card').dataset.ready = 'yes';
try { const c = localStorage.getItem(`${KEY}-calm`); if (c) view.calm = c === 'yes'; } catch { /* the device's own setting it is */ }
const grip = new Grip($('view'), () => { if (state === 'play') show('pause'); });
const controls = new Controls($('view'), $('stick'), { charge: $('charge'), kick: $('kick'), toss: $('toss') }, grip);
const prices = new Prices($('prices'), money);
/** street: he walks from door to door. tailor: he tries things on. finale: the tower is down and the owner is on screen. */
let state: 'street' | 'tailor' | 'start' | 'play' | 'pause' | 'finale' | 'done' = 'start';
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
  prices.clear();
  stress = test;
  spare = news = stuck = lastBroken = after = careful = 0;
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
  since = 0;
  if (prize) shutPrize();
  $('view').classList.remove('in');
  controls.live = next === 'play';
  if (next !== 'play') controls.clear();
  $('card').hidden = next !== 'start' && next !== 'pause';
  const out = next === 'street';
  controls.live ||= out;
  controls.busy = out ? reaching : () => false;
  controls.steady = out;
  if (out) controls.wait();
  controls.route = out ? (from, to) => route(from, to, (sim as Street).town) : (_, to) => to;
  document.body.classList.toggle('street', out);
  $('map').hidden = !out;
  door(out && sim instanceof Street ? sim.at : null);
  $('bill').hidden = next !== 'done';
  $('tailor').hidden = next !== 'tailor';
  sound.indoors = next === 'tailor';
  document.body.classList.toggle('playing', next === 'play' || next === 'street');
  if (next === 'done') return bill(!sim.over);
  if ($('card').hidden) return;
  $('title').textContent = next === 'pause' ? 'Paused' : 'Nice Things';
  $('card').className = next;
  goals();
  $('go').textContent = next === 'pause' ? 'Resume' : 'Start';
  $('leave').hidden = next !== 'pause';
  $('test').hidden = next === 'pause' || !speed;
  $('walk').hidden = next === 'pause' || !(sim instanceof Street);
  $('exit').hidden = parent === window;
  turn('main');
}

/** The pages of the card. Back leads to the button that opened this one. */
let page = 'main';
function turn(to: string): void {
  const from = page;
  page = to;
  for (const id of ['main', 'how', 'settings']) $(id).hidden = id !== to;
  $('card').classList.toggle('page', to !== 'main');
  $('title').textContent = to === 'how' ? 'How to play' : to === 'settings' ? 'Settings' : state === 'pause' ? 'Paused' : 'Nice Things';
  $('card').scrollTop = 0;
  const at = to !== 'main' ? $(to).querySelector<HTMLElement>('.back') : document.querySelector<HTMLElement>(`[data-page=${from}]`);
  (at ?? $('go')).focus({ preventScroll: true });
}

const build = (tag: string, text = '', kind = ''): HTMLElement => { const e = document.createElement(tag); e.textContent = text; e.className = kind; return e; };
/** The doors to choose from, and what there is to do behind this one. */
function goals(): void {
  $('rooms').replaceChildren(...PLACES.map((r) => {
    const b = build('button') as HTMLButtonElement, row = build('small'), pic = document.createElement('img'), shut = !open(saved, r.id) && asked !== r.id;
    pic.src = PICTURES[`../assets/rooms/${r.id}.webp`]!;
    pic.alt = '';
    pic.draggable = false;
    b.disabled = shut;
    b.setAttribute('aria-pressed', String(r === room));
    if (shut) row.textContent = r.yard || r.carts ? 'Play the front shop' : 'Needs 1 star';
    else if (r.yard) row.textContent = saved.yard.bill ? `Best ${money(saved.yard.bill)}` : 'New';
    else stars(row, saved[r.id as Level].stars);
    b.append(pic, ...(shut ? [build('i', 'Closed')] : []), build('b', r.name), row);
    b.onclick = () => { if (r !== room) { room = r; goals(); $('rooms').querySelectorAll('button')[PLACES.indexOf(r)]!.focus({ preventScroll: true }); } };
    return b;
  }));
  $('place').textContent = room.name;
  const { task, list } = todo(room);
  $('task').textContent = task;
  $('goals').replaceChildren(...list);
}
/** What there is to do in a room, and what has been done. */
function todo(r: Room): { task: string; list: HTMLElement[] } {
  if (r.yard) {
    const y = saved.yard;
    return { task: 'New stock keeps coming, and each load costs more. Leave through the gate when you have had enough.', list: (y.bill ? [`Biggest bill ${money(y.bill)}`, `Longest combo ${y.combo}`, `Most deliveries ${y.deliveries}`] : []).map((t) => build('li', t)) };
  }
  return {
    task: saved.front.bill ? '' : TASK,
    list: names(r).map((name, i) => {
      const li = build('li'), have = saved[r.id as Level].stars[i] || (state === 'pause' && told[i]);
      li.append(build('span', '★', 'star' + (have ? ' on' : '')), i === 2 ? (have ? 'The secret' : `Find the secret: watch the ${r.carts ? 'manager' : 'owner'}`) : name);
      return li;
    }),
  };
}

// ---------- the street ----------
let shown: House | null = null;
/** Has anybody been sent flying yet? */
let launched = false;
try { launched = localStorage.getItem(`${KEY}-flew`) === 'yes'; } catch { /* then it is told again */ }
/** The card of the door he stands at. */
function door(h: House | null): void {
  $('door').hidden = !h;
  if (h === shown && h) return;
  shown = h;
  if (!h) return;
  const r = PLACES.find((q) => q.id === h.id), on = opened(saved, h.id), { task, list } = r && on ? todo(r) : { task: '', list: [] };
  $('name').textContent = r?.name ?? { square: 'The square', crescent: 'The Crescent', museum: 'Museum', garden: 'Botanical Garden', lab: 'Science Lab' }[h.id as string] ?? 'Tailor';
  $('enter').textContent = r ? 'Start' : h.arch ? 'Go through' : 'Go in';
  $('notice').textContent = h.boards ? 'Opening soon' : on ? (r ? task : h.arch ? (h.id === 'square' ? 'Fine Foods, and more to come' : 'The shops round the fountain') : inStock()) : !r || r.yard ? 'Closed. Visit the front shop first.' : `Closed. One star in the ${PLACES[PLACES.indexOf(r) - 1]!.name.toLowerCase()} opens it.`;
  $('todo').replaceChildren(...list);
  $('enter').hidden = !on;
  // Both are fetched as soon as he stops at the door.
  if (h.id === 'tailor' || (on && h.id === 'square')) (h.arch ? loadCorner : loadOutfits)().catch(() => { /* tried again on the way in */ });
}
/** Is the mouse after a button? The card of a door goes when he does, so he waits for it. */
const doorstep = new Doorstep();
function reaching(x: number, y: number): boolean {
  const card = $('door'), rooms = $('map').getBoundingClientRect();
  const waits = doorstep.waits(x, y, performance.now() / 1000, card.hidden ? null : card.getBoundingClientRect());
  return waits || (x >= rooms.left && x <= rooms.right && y >= rooms.top && y <= rooms.bottom);
}
function enter(h = shown): void {
  if (h?.id === 'tailor') return void visit();
  if (h?.arch) return opened(saved, h.id) ? void goTo(h.id === 'square' ? 'crescent' : 'square') : undefined;
  const r = h && PLACES.find((q) => q.id === h.id);
  if (!r || !open(saved, r.id)) return;
  room = r;
  // He comes out there again.
  if (r.carts) loadCorner().catch(() => { /* tried again on the way out */ });
  begin();
}
/** Seconds since he went through a door, and how long it takes until he is in. */
let threshold = 0;
const INDOORS = 0.34;
/** To this door, wherever it is. For the first time round the corner its models have to be there. */
async function goTo(at: Door): Promise<void> {
  if (!CORNER.has(at)) return stroll(at);
  if (going) return;
  going = true;
  const was = sim;
  try { await loadCorner(); if (sim === was) stroll(at); } catch (e) {
    console.warn('The square:', e);
    if (await outdated()) { try { sessionStorage.setItem(BACK, `to ${at}`); location.reload(); return; } catch { /* then only the message */ } }
    stroll('square');
    say('The way round the corner is blocked. Try again in a moment');
    news = 3;
  } finally { going = false; }
}
function stroll(at: Door): void {
  sim = outside(at);
  owner = new Owner();
  view.reset(sim);
  controls.fresh();
  prices.clear();
  spare = news = 0;
  counted = { flown: 0, rammed: 0, wet: 0, air: 0 };
  shown = null;
  threshold = 0;
  Object.assign(rate, { frames: 0, since: 0, low: 0, skip: 2 });
  if (!view.calm) $('view').animate([{ opacity: 0 }, { opacity: 1 }], 350);
  // Only until he has been somewhere.
  say(PLACES.some((r) => saved[r.id as Level | 'yard'].bill) ? '' : document.body.classList.contains('touch') ? 'Tap a door and he walks there' : 'He follows your mouse. Point at a door');
  $('juggle').hidden = true;
  show('street');
}

// ---------- the tailor ----------
let tailor: Tailor | null = null, picked: OutfitId | null = null, going = false;
const inStock = (): string => { const n = kept.had.filter((id) => !kept.seen.includes(id)).length; return `${kept.had.length} of ${OUTFITS.length} outfits${n ? `, ${n} new` : ''}`; };
/** Is there a newer release than the one in this tab? Then files that are only fetched later may be gone. */
async function outdated(): Promise<boolean> {
  const mine = document.querySelector('script[type=module][src]')?.getAttribute('src');
  try { const r = await fetch('./', { cache: 'no-store' }); return !!mine && r.ok && !(await r.text()).includes(mine); } catch { return false; }
}
/** Set before a reload that leads back to the tailor, with what he was about to try on. */
const BACK = `${KEY}-back`;
/** `want`: what he puts on once he is in. */
async function visit(want?: OutfitId): Promise<void> {
  if (going) return;
  going = true;
  const at = sim;
  try {
    await loadOutfits();
    if (state !== 'street' || sim !== at) return;
    if (!tailor) { tailor = new Tailor(view.glints, phone); shelves(); }
    picked = kept.wear;
    tailor.wear(kept.wear);
    tailor.show(kept.had, kept.wear);
    show('tailor');
    say('');
    fit();
    tailor.warm(view.gl);
    tag();
    if (!view.calm) for (const id of ['view', 'tailor']) $(id).animate([{ opacity: 0 }, { opacity: 1 }], 350);
    $('stands').querySelectorAll('button')[Math.max(0, OUTFITS.findIndex((o) => o.id === kept.wear))]!.focus({ preventScroll: true });
    if (want) window.setTimeout(() => { if (state === 'tailor' && kept.wear !== want) pick(want); }, view.calm ? 0 : 450);
  } catch (e) {
    console.warn('The tailor:', e);
    // Everything is saved, so a new release can simply be fetched. He comes back to the same spot.
    if (await outdated()) { try { sessionStorage.setItem(BACK, want ?? ''); location.reload(); return; } catch { /* then only the message */ } }
    // Back out in front of the door, if he had walked in.
    if ((sim as Street).entered) stroll('tailor');
    say('The tailor is out. Try again in a moment');
    news = 3;
  }
  finally { going = false; }
}
/** A button lies over each dummy, so that keys, thumbs and screen readers all find it. */
function shelves(): void {
  $('stands').replaceChildren(...OUTFITS.map((o) => { const b = build('button') as HTMLButtonElement; b.onclick = () => pick(o.id); return b; }));
}
/** Lays the shop out for this screen, and the buttons over it. */
function fit(): void {
  if (!tailor || state !== 'tailor') return;
  const { cell, spots } = tailor.lay(innerWidth, innerHeight, $('outside').getBoundingClientRect().bottom + 6, innerHeight - $('tag').getBoundingClientRect().top + 8);
  $('stands').querySelectorAll('button').forEach((b, i) => { const s = spots[i]!; b.style.cssText = `left:${s.x - cell / 2 + 2}px;top:${s.y - cell * 0.98}px;width:${cell - 4}px;height:${cell}px`; });
}
function pick(id: OutfitId): void {
  picked = id;
  if (!kept.had.includes(id)) { tailor!.refuse(id); sound.play('lever', { loud: 0.6, pitch: 1.3 }); return tag(); }
  // Tapped again, it comes off.
  put(kept.wear === id ? null : id);
}
function put(id: OutfitId | null): void {
  kept.wear = id;
  if (id && !kept.seen.includes(id)) kept.seen.push(id);
  keep();
  view.dress(id);
  tailor!.dress(id);
  tailor!.show(kept.had, id);
  sound.play('cloth');
  tag();
}
/** The label below: what it is, or what it takes. */
function tag(): void {
  const o = picked && outfit(picked), own = !!o && kept.had.includes(o.id), { part, text } = o ? progress(o, kept, saved) : { part: 0, text: '' };
  $('outfit').textContent = o?.name ?? 'Your usual, sir?';
  $('line').textContent = !o ? inStock() : own ? o.says : o.need;
  $('far').hidden = !o || own || !text;
  $('far').style.setProperty('--k', String(part));
  $('much').textContent = text;
  $('off').hidden = !kept.wear || kept.wear !== picked;
  $('stands').querySelectorAll('button').forEach((b, i) => {
    const { id, name, need } = OUTFITS[i]!, his = kept.had.includes(id);
    b.className = [his ? '' : 'locked', his && !kept.seen.includes(id) ? 'new' : '', id === kept.wear ? 'worn' : '', id === picked ? 'picked' : ''].join(' ').trim();
    b.setAttribute('aria-label', his ? name : `${name}, locked. ${need}. ${progress(OUTFITS[i]!, kept, saved).text}`);
    b.setAttribute('aria-pressed', String(id === kept.wear));
  });
}
/** He did something that counts towards an outfit. */
function did(what: keyof Counts, n: number): void {
  if (!n || !count(kept, what, n)) return;
  waiting.push(...hand(kept, saved));
  keep();
}
/** What of the street has been counted already. */
let counted = { flown: 0, rammed: 0, wet: 0, air: 0 };
function tallies(s: Street, pots: number): void {
  const t = s.tally;
  did('flown', t.flown - counted.flown);
  did('rammed', t.rammed - counted.rammed);
  did('wet', t.wet - counted.wet);
  did('air', t.air);
  did('pots', pots);
  counted = { ...t };
}

// ---------- a new outfit: everything stops for it ----------
/** Which ones are being celebrated, for how long nothing else has happened, and when the first of them was earned. */
let prize: ReturnType<typeof outfit>[] | null = null, since = 0, ripe = 0;
/** After the splash or the crash that earned it, and not before the bill has been read out. */
function celebrate(dt: number): void {
  since += dt;
  ripe = waiting.length ? ripe + dt : 0;
  if (prize || !waiting.length || title !== 'gone' || going) return;
  if (state === 'street' ? ripe > 0.8 && since > 0.6 && !(sim as Street).entered : state === 'done' && printed && ripe > 0.5) openPrize(waiting.splice(0));
}
function openPrize(list: typeof waiting): void {
  prize = list;
  controls.clear();
  const n = list.length;
  $('fresh').textContent = n > 1 ? `${n} new outfits!` : 'New outfit!';
  $('won').textContent = n > 1 ? list.map((o) => o.name).join(', ') : list[0]!.name;
  $('won').classList.toggle('many', n > 1);
  $('pics').replaceChildren(...list.slice(0, 6).map((o) => { const i = document.createElement('img'); i.src = WORN[`../assets/outfits/${o.id}.webp`]!; i.alt = ''; i.draggable = false; return i; }));
  $('pics').className = n > 3 ? 'many' : n > 1 ? 'some' : '';
  $('confetti').replaceChildren(...(view.calm ? [] : Array.from({ length: 90 }, (_, k) => { const i = build('i'); i.style.cssText = `left:${Math.random() * 100}%;background:${['#e3b64f', '#8f2640', '#58b99a', '#4a8be0', '#ff9dbc', '#fdf5e6'][k % 6]};--d:${(Math.random() * 1.4).toFixed(2)}s;--t:${(2.2 + Math.random() * 1.8).toFixed(2)}s;--x:${Math.round((Math.random() - 0.5) * 240)}px;--r:${Math.round(Math.random() * 1400 - 700)}deg`; return i; })));
  document.body.classList.add('prize');
  $('prize').hidden = false;
  // The console would press Again underneath it.
  for (const id of ['again', 'go']) $<HTMLButtonElement>(id).disabled = true;
  // Whoever is still clicking away should not click it away.
  for (const id of ['try', 'later']) $<HTMLButtonElement>(id).disabled = true;
  setTimeout(() => { for (const id of ['try', 'later']) $<HTMLButtonElement>(id).disabled = false; if (prize) $('try').focus({ preventScroll: true }); }, 650);
  sound.play('secret');
  sound.play('ching', { wait: 0.12 });
  if (!view.calm) for (let k = 0; k < 3; k++) sound.play('pop', { wait: 0.2 + k * 0.16, loud: 0.8 });
}
function shutPrize(): void {
  prize = null;
  $('prize').hidden = true;
  document.body.classList.remove('prize');
  for (const id of ['again', 'go']) $<HTMLButtonElement>(id).disabled = false;
  if (state === 'street') controls.wait();
  if (state === 'done') $($('next').hidden ? 'again' : 'next').focus({ preventScroll: true });
}
/** Straight to the tailor, and into the first of them. */
async function tryOn(): Promise<void> {
  const id = prize?.[0]?.id;
  shutPrize();
  stroll('tailor');
  await visit(id);
}

function stars(el: HTMLElement, on: boolean[]): void {
  el.replaceChildren(...on.map((v) => build('span', '★', 'star' + (v ? ' on' : ''))));
  el.setAttribute('aria-label', `${on.filter(Boolean).length} of 3 stars this time`);
}

// ---------- the bill ----------
let printing = 0, printed = false;
function bill(left: boolean): void {
  clearTimeout(printing);
  const rows: HTMLElement[] = [];
  for (const l of lines(sim)) {
    const line = build('div', `${l.n} ${l.name}`);
    line.append(build('span', l.cost));
    rows.push(line);
    if (l.note) rows.push(build('p', l.note));
  }
  $('rows').replaceChildren(...rows);
  $('sum').textContent = money(sim.bill);
  $('sum').classList.toggle('long', sim.bill >= 1e8);
  const counts = (!left || !!room.yard) && !stress, yard = sim instanceof Yard ? sim : null, now = earned(sim), was = saved[room.id as Level | 'yard'], had = yard ? [] : saved[room.id as Level].stars, shut = PLACES.filter((r) => !open(saved, r.id));
  const marks = (yard ? [] : brief(room)).map((name, i) => {
    const d = build('div'), b = build('b', '★', had[i] ? 'had' : '');
    d.append(b, name);
    return { d, b, fresh: counts && now[i]! };
  });
  $('stamps').replaceChildren(...marks.map((m) => m.d));
  $('stamps').hidden = stress || !!yard;
  const t = Math.round(sim.time), facts = [...(yard ? [`Deliveries ${yard.deliveries}`] : []), `Best combo ${sim.best}`, ...(sim.juggle > 1 ? [`Best juggle ${sim.juggle}`] : []), ...(sim.sold ? [`Lots sold ${sim.sold}`] : []), `Time ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`, ...(speed ? [`Lowest frame rate ${rate.low || rate.now || '?'}`] : [])];
  if (left && !yard) facts.push('Left early: no stars');
  const ribbons: string[] = [];
  if (counts && was.bill) { if (sim.bill > was.bill) ribbons.push('Your biggest bill yet'); else facts.push(`Your biggest: ${money(was.bill)}`); }
  if (counts) { saved = yard ? visited(saved, yard) : add(saved, sim); for (const r of shut) if (open(saved, r.id)) ribbons.push(r.yard ? 'Endless deliveries are open now' : r.carts ? 'The archway to the square is open now' : `The ${r.name.toLowerCase()} is open now`); try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* full or forbidden: play on */ } }
  if (!stress) { const got = hand(kept, saved); if (got.length) keep(); waiting.push(...got); }
  if (waiting.length) ribbons.push(fresh(waiting));
  $('facts').textContent = facts.join(' · ');
  const tags = ribbons.map((t) => build('span', t));
  $('ribbons').replaceChildren(...tags);
  // The room after this one, once it is open. Then that is what the big button is for.
  const next = PLACES[PLACES.indexOf(room) + 1], on = !!next && !stress && open(saved, next.id);
  $('next').hidden = !on;
  if (on) { $('next').textContent = `Next: ${next.name}`; $('next').onclick = () => { room = next; begin(); }; }
  $('again').className = on ? 'second' : 'first';

  // A line at a time, then the total, then the stamps. A tap or a key shows the rest at once.
  const steps: { el: HTMLElement; wait: number; then?: () => unknown }[] = [...rows.map((el) => ({ el, wait: 150, then: () => sound.play('tick', { loud: el.tagName === 'P' ? 0.6 : 1 }) })), { el: $('sum'), wait: 450, then: () => sound.play('ching') }, ...marks.map((m) => ({ el: m.d, wait: m.fresh ? 420 : 120, then: () => { if (m.fresh) { m.b.className = 'new'; sound.play('stamp', { wait: 0.2 }); } } })), ...tags.map((el) => ({ el, wait: 200 })), { el: $('facts'), wait: 0 }];
  for (const s of steps) s.el.classList.add('late');
  let i = 0;
  printed = false;
  const print = (): void => {
    const s = steps[i++];
    if (!s) { printed = true; return; }
    s.el.classList.remove('late');
    s.then?.();
    printing = window.setTimeout(print, s.wait);
  };
  hurry = () => { clearTimeout(printing); while (i < steps.length) { const s = steps[i++]!; s.el.classList.remove('late'); s.then?.(); } printed = true; };
  $('bill').scrollTop = 0;
  if (view.calm) hurry(); else print();
  $(on ? 'next' : 'again').focus({ preventScroll: true });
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

/** For how many seconds nothing was broken at the start of this go. */
let careful = 0;
function events(): void {
  for (const e of sim.events) {
    view.take(e);
    if (!stress && sim.tower.state === 'stand') prices.hear(e);
    owner.hear(e, sim);
    sound.hear(e, sim);
    if (e.type === 'charge' && hint === 0) hint = 1;
    else if (e.type === 'toss' && hint === 1) hint = 2;
    else if (e.type === 'kick' && hint === 2) hint = 3;
    else if (e.type === 'cloth' && hint === 5) hint = 6;
    else if (e.type === 'drive' && hint === 5) hint = 9;
    else if (e.type === 'ride' && hint === 5) { say(document.body.classList.contains('touch') ? 'Steer! Toss or Kick hops out' : 'Steer! A click hops out'); news = 2.5; hint = 9; }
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
  if (stress) return;
  // Said on the bill: in the middle of a room there is enough going on.
  did('juggle', sim.juggle);
  if (!sim.broken && !room.yard && sim.time > careful + 1) did('careful', (careful = Math.floor(sim.time)));
  if (room.yard) return;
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
    $('count').classList.toggle('long', sim.combo > 999);
    $('times').textContent = `Prices ×${multiplier(sim.combo)}`;
    c.style.setProperty('--k', String(sim.gap / GAP));
  }
  const next = sim instanceof Yard;
  $('what').textContent = next ? 'Next delivery' : 'Tower';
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
  else if ((state === 'play' || state === 'street') && (!rate.low || rate.now < rate.low)) rate.low = rate.now;
  if (speed) $('fps').textContent = `${rate.now} fps, low ${rate.low || '-'}`;
}

// ---------- the loop ----------
/** Moves everything on by dt seconds. Returns how many seconds passed in the room. */
function advance(dt: number): number {
  if (state === 'finale') { owner.step(sim, dt); if ((after += dt) > FAINT) show('done'); return dt; }
  if (state === 'street') {
    const { entered } = sim as Street;
    if (entered && (threshold += dt) > (view.calm ? 0 : INDOORS)) { threshold = -9; if (!entered.arch) sound.play(entered.id === 'tailor' ? 'shop_door' : 'bell', { loud: entered.id === 'tailor' ? 1 : 0.45 }); enter(entered); return dt; }
    // Once he is through the door he goes on by himself, while it gets dark.
    if (entered && !$('view').classList.contains('in')) $('view').classList.add('in');
    const input = entered ? { ...IDLE, x: Math.sin(entered.a) * 0.6, z: -Math.cos(entered.a) * 0.6 } : prize ? IDLE : controls.read(sim.bull, (x, y) => view.ground(x, y));
    let first = true, pots = 0;
    for (spare = Math.min(spare + dt, 0.1); spare >= STEP; spare -= STEP) {
      sim.step(input, STEP);
      for (const e of sim.events) { view.take(e); sound.hear(e, sim); if (e.type === 'juggle') pop(e.power); if (e.type === 'break' && e.kind === 'pot') pots++; }
      sim.events.length = 0;
      first = false;
    }
    if (first) controls.again(input);
    if (news > 0 && (news -= dt) <= 0) say('');
    tallies(sim as Street, pots);
    // Nobody expects this in a menu, so it is said once. Once somebody has flown, he knows.
    const { people, bull: me } = sim as Street;
    if (!launched && people.some((p) => p.doll)) { launched = true; if (news <= 0) say(''); try { localStorage.setItem(`${KEY}-flew`, 'yes'); } catch { /* full or forbidden: play on */ } }
    else if (!launched && news <= 0 && saved.front.bill && !document.body.classList.contains('touch')) say(people.some((p) => !p.keeper && Math.hypot(p.x - me.x, p.z - me.z) < 3.2) ? 'Click to toss people, right click to kick them' : '');
    door(entered || prize ? null : (sim as Street).at);
    return dt;
  }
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

// ---------- the title, over a blurred picture of the street until the real one is there ----------
/** Seconds: the street clears, the title stays, and then it goes while the camera comes down to him. */
const CLEARS = 0.9, STAYS = 2, GOES = 1.15, QUICK = 0.33;
let title: 'loading' | 'up' | 'going' | 'gone' = 'loading', shows = 0;
function opening(dt: number): void {
  if (title === 'gone') return;
  shows += dt;
  if (title === 'loading') {
    // The very first frames are the slow ones.
    if (++frames < 3) return;
    title = 'up';
    shows = 0;
    $('opening').classList.add('ready');
  } else if (title === 'up' && shows > CLEARS + STAYS) lift(GOES);
  else if (title === 'going' && shows > leaves && view.opened) curtain();
}
let frames = 0, leaves = 0;
function lift(seconds: number): void {
  if (title === 'going' && seconds >= leaves) return;
  title = 'going';
  shows = 0;
  leaves = seconds;
  $('opening').style.setProperty('--goes', `${seconds}s`);
  $('opening').classList.add('ready', 'going');
  view.descend(seconds);
}
function curtain(): void {
  title = 'gone';
  $('opening').hidden = true;
  document.body.classList.remove('opening');
}

/** The label grows and shrinks with what it says, and the window with the hand that drags it. */
let size = '';
function fitted(): void { const now = `${innerWidth} ${innerHeight} ${$('tag').offsetHeight}`; if (now !== size) { size = now; fit(); } }
function frame(now: number): void {
  const real = (now - last) / 1000;
  last = now;
  if (!held) {
    const dt = Math.min(real, 0.1);
    pace(real);
    if (state === 'tailor') { fitted(); tailor!.draw(view.gl, dt, view.calm); } else view.draw(advance(dt), owner, dt);
    opening(dt);
    celebrate(dt);
    face();
    if (state === 'play') prices.draw(dt, (x, y, z) => view.place(x, y, z), view.calm);
  }
  // In the street the mouse is free: there are cards to click.
  grip.want(controls.live && state === 'play');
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
$('home').onclick = () => void goTo(room.id as Door);
$('outside').onclick = () => stroll('tailor');
$('off').onclick = () => { if (kept.wear) put(null); };
$('enter').onclick = () => enter();
$('map').onclick = () => show('start');
$('walk').onclick = () => show('street');
for (const b of document.querySelectorAll<HTMLElement>('[data-page]')) b.onclick = () => turn(b.dataset.page!);
for (const b of document.querySelectorAll<HTMLElement>('.back')) b.onclick = () => turn('main');
// Keys of the cash register, and the shop bell for going in.
for (const id of ['card', 'bill', 'door', 'map', 'outside', 'prize']) $(id).addEventListener('click', (e) => { const b = (e.target as Element).closest('button'); if (!b) return; if (b.id === 'enter' && shown?.id === 'tailor') sound.play('shop_door'); else if ((b.id === 'go' || b.id === 'enter') && state === 'play' && sim.time < 0.1) sound.play('bell', { loud: 0.45 }); else sound.play('tick'); });
$('exit').onclick = () => parent.postMessage('nb:exit', location.origin);
const still = $<HTMLInputElement>('calm');
still.checked = view.calm;
const calm = () => document.body.classList.toggle('calm', view.calm);
calm();
still.onchange = () => { view.calm = still.checked; calm(); try { localStorage.setItem(`${KEY}-calm`, still.checked ? 'yes' : 'no'); } catch { /* full or forbidden: play on */ } };
const hold = $<HTMLInputElement>('hold');
try { hold.checked = localStorage.getItem(`${KEY}-hold`) !== 'no'; } catch { /* on, then */ }
grip.set(hold.checked);
hold.onchange = () => { grip.set(hold.checked); try { localStorage.setItem(`${KEY}-hold`, hold.checked ? 'yes' : 'no'); } catch { /* full or forbidden: play on */ } };
$('bill').addEventListener('pointerdown', () => hurry());
$('pause').onclick = () => { if (state === 'play') show('pause'); };
// The end can be skipped once it has begun.
const skip = () => { if (state === 'finale' && after > 0.3) show('done'); };
$('view').addEventListener('pointerdown', skip);
// At the tailor's a finger or the mouse turns him round.
let turning: { id: number; x: number; from: number } | null = null;
$('tailor').addEventListener('pointerdown', (e) => { if (e.target === $('tailor') && tailor) { turning = { id: e.pointerId, x: e.clientX, from: tailor.spin }; $('tailor').setPointerCapture(e.pointerId); } });
$('tailor').addEventListener('pointermove', (e) => { if (turning?.id === e.pointerId) tailor!.spin = turning.from - (e.clientX - turning.x) * 0.012; });
for (const n of ['pointerup', 'pointercancel'] as const) $('tailor').addEventListener(n, () => { turning = null; });
$('try').onclick = () => void tryOn();
$('later').onclick = shutPrize;
addEventListener('keydown', (e) => {
  if (prize) { if (e.code === 'Escape') { if (!$<HTMLButtonElement>('later').disabled) shutPrize(); } else if (!e.repeat && roam(e, $('prize'))) e.preventDefault(); return; }
  if (state === 'finale' && !e.repeat) return skip();
  if (state === 'done') hurry();
  // Menus with the arrow keys or the console's buttons.
  if (state === 'street' && e.code === 'Enter' && !e.repeat && !$('enter').hidden) { e.preventDefault(); return enter(); }
  // On the console A is Space, and it opens every other door too.
  if (state === 'street' && shown?.id === 'tailor' && e.code === 'Space' && !e.isTrusted && !$('door').hidden) { controls.clear(); return enter(); }
  if (state !== 'play' && state !== 'street' && !e.repeat && roam(e, $(state === 'done' ? 'bill' : state === 'tailor' ? 'tailor' : 'card'))) return e.preventDefault();
  if (e.code !== 'Escape' && e.code !== 'KeyP') return;
  if (page !== 'main' && (state === 'start' || state === 'pause')) turn('main');
  else if (state === 'play') show('pause');
  else if (state === 'pause') show('play');
  else if (state === 'street') show('start');
  else if (state === 'tailor') stroll('tailor');
  else if (state === 'start' && sim instanceof Street) show('street');
});
addEventListener('blur', () => { if (state === 'play') show('pause'); });
document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'play') show('pause'); if (document.hidden) sound.rest(); else if (woken) sound.wake(); });
for (const n of ['pointerup', 'keydown'] as const) addEventListener(n, () => { woken = true; sound.wake(); }, true);
// The first press only skips the title. Walking keys walk right away.
for (const n of ['pointerdown', 'keydown'] as const)
  addEventListener(n, (e) => {
    if (title === 'gone' || title === 'loading') return;
    if (title === 'up' && e instanceof KeyboardEvent && !/^(Key[WASD]|Arrow)/.test(e.code)) { e.preventDefault(); e.stopImmediatePropagation(); }
    lift(QUICK);
  }, true);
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
      get title() { return title; },
      get kept() { return kept; },
      get tailor() { return tailor; },
      visit, pick,
      get prize() { return prize; },
      view, controls, begin, sound, stroll, curtain, houses: HOUSES, goTo, get door() { return shown?.id ?? null; },
      hold: (on: boolean) => (held = on),
      run: (seconds: number) => { for (let t = 0; t < seconds; t += STEP) { const d = advance(STEP); view.shards.scatter(sim.bull.x, sim.bull.z, sim.bull.vx, sim.bull.vz, 0.6); view.shards.step(d); view.drawMan(owner, STEP); view.follow(STEP); } },
      draw: () => { view.draw(0, owner, 0); face(); prices.draw(0.2, (x, y, z) => view.place(x, y, z), view.calm); },
    },
  });

view.warm();
// A check can ask for a room, and gets its card straight away.
let back: string | null = null;
try { back = sessionStorage.getItem(BACK); sessionStorage.removeItem(BACK); } catch { /* then he starts at the title */ }
if (asked) { show('start'); curtain(); } else if (back?.startsWith('to ')) { stroll('square'); curtain(); void goTo(back.slice(3) as Door); } else if (back !== null) { stroll('tailor'); curtain(); void visit(kept.had.find((id) => id === back)); } else { stroll('front'); view.open(); }
requestAnimationFrame((t) => { last = t; frame(t); });
