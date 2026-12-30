// Puts it together: the frame loop, the numbers on the screen and the cards.
import './trouble';
import './style.css';
import { Grip } from './grip';
import { Controls } from './input';
import { CHIPS, EVERY, TIERS, tierFor, worth, type Chip, type Offer } from './chips';
import { Sim, T, lineBonus, type Event, type Practice } from './sim';
import { WHO, type Who } from './visitors';
import { G, RULES, type Rule } from './glitch';
import { Bench } from './bench';
import { fromHash, toHash, type Challenge } from './challenge';
import { counts, fresh as unseen, load as loadSave, record, store } from './save';
import { done, isOpen, key, next, soFar, type Count, type Item } from './unlocks';
import { SegmentClock, icon } from './screen';
import { Sound } from './sound';
import { loadModels } from './models';
import { TINT, View } from './view';

const $ = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E;
const query = new URLSearchParams(location.search);
await loadModels();
const save = loadSave();
const view = new View($('view'), save.wear);
const grip = new Grip($('view'), () => pause());
const controls = new Controls($('view'), $('stick'), $('throw'), grip);
/** A friend's board and score, from a link. */
let challenge: Challenge | null = null;
let oldLink = false;
{
  const c = fromHash(location.hash);
  if (c === 'old') oldLink = true;
  else challenge = c;
}
const newSeed = () => (challenge && !practice ? challenge.seed : Number(query.get('seed')) || 1 + Math.floor(Math.random() * 1e9));

let practice: Practice | null = null;
let sim = new Sim(newSeed());
let mode: 'start' | 'play' | 'pause' | 'over' = 'start';
/** What this run adds to the totals. */
let tally = counts();
const saved = (key: string, or: number) => { try { return Number(localStorage.getItem(`glitch-harvest:${key}`) ?? or); } catch { return or; } };
const sound = new Sound(saved('effects', 8) / 10, saved('tunes', 7) / 10);
/** Seen from the robot, for how loud something is and from which side. */
const from = (p: { x: number; y: number }) => sim.delta(sim.robot, p);
let left = 0;
let ripFor = 0;
let sayFor = 0;
/** The bottom of the message, so that arrows stay below it. */
let sayEnds = 0;
let overFor = 0;
let ticked = 0;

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
  const at = view.edge(x, y, { top: Math.max(sim.glitches.board.length ? 162 : 144, sayFor > 0 ? sayEnds + 34 : 0), side: touch && !tall ? 170 : 36, bottom: touch && tall ? 190 : 60 });
  e.hidden = !at;
  if (!at) return;
  put(e, at.x, at.y - 22);
  (e.firstElementChild as HTMLElement).style.transform = `rotate(${at.angle}rad)`;
  if (label) text(e.lastElementChild!, label);
}

const digits = new SegmentClock($('digits'));
function hud(dt: number): void {
  const r = sim.robot;
  // Rounded up, so that it says 0 only when time is really out.
  text($('clock').firstElementChild!, String(Math.ceil(sim.clock)));
  digits.set(Math.ceil(sim.clock));
  ($('clock').lastElementChild as HTMLElement).style.setProperty('--k', (sim.clock / T.clockMax).toFixed(3));
  $('clock').classList.toggle('low', sim.clock <= 10);
  text($('score'), Math.round(sim.score).toLocaleString('en-US'));
  // How far the next upgrade is, and how good it will be so far.
  const done = sim.deliveries % EVERY;
  $('next').hidden = !sim.deliveries;
  [...$('next').children].forEach((e, i) => (i < EVERY ? e.classList.toggle('on', i < done) : text(e, `${sim.haul} fruit`)));
  $('target').hidden = !challenge || !!practice;
  if (challenge) text($('target'), sim.score > challenge.score ? 'You are ahead!' : `Beat ${challenge.score.toLocaleString('en-US')}`);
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
  const tip = hint();
  $('hint').hidden = !tip;
  if (tip) text($('hint'), tip);
}

/** In the first runs: one hint at a time, until it is done. */
let thrown = false;
function hint(): string {
  if (mode !== 'play' || practice || save.runs >= 3 || sim.over || sim.offer || sayFor > 0) return '';
  if (!sim.deliveries && sim.line.length < 3) return 'Drive over fruit. It follows you.';
  if (!sim.deliveries && !sim.feed) return 'Follow the green arrow to the hopper.';
  if (!thrown && sim.line.length && sim.bugs.some((b) => b.hunting && sim.dist(b, sim.robot) < 9))
    return `A bug! ${touchy() ? 'Tap Throw' : 'Press Space'} to throw fruit at it.`;
  return '';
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
    case 'pick': return sound.pick(e.n, e.kind);
    case 'throw':
      thrown = true;
      return sound.throw();
    case 'empty': return sound.empty();
    case 'splat':
      view.splat(e.x, e.y, e.kind);
      return sound.splat(from(e));
    case 'smash':
      view.smash(e.x, e.y, e.fake);
      if (e.fake) pop(e.x, e.y, 'A crown!', '#ffd23a');
      return sound.smash(from(e), e.fake);
    case 'fake':
      if (!met.has('fake')) say(`${FAKE[0]}! ${FAKE[1]}`, 4);
      else pop(e.x, e.y, 'Fake!', '#ff8a7a');
      met.add('fake');
      return sound.fake(from(e));
    case 'cut':
      tally.lost = Math.max(tally.lost, e.n);
      view.jolt(0.25);
      pop(e.x, e.y, `Cut! ${e.n} loose`, '#ff8a7a');
      return sound.cut();
    case 'hit':
      tally.lost = Math.max(tally.lost, e.n);
      view.jolt(0.5);
      pop(r.x, r.y, 'Hit! Grab them back', '#ff8a7a');
      return sound.hit();
    case 'deliver': {
      const h = sim.board.hoppers[sim.feed?.hopper ?? sim.open];
      view.deliver(h.x, h.y);
      sound.deliver(e.n);
      tally.crowns += e.crowns;
      return pop(r.x, r.y, `+${e.points.toLocaleString('en-US')}  +${Math.round(e.seconds)}s`, '#d8ff8a');
    }
    case 'feed':
      view.swallow();
      return sound.feed(e.i);
    case 'warp':
      view.burst(r.x, r.y, TINT.wrap, 10);
      return sound.warp();
    case 'tear':
      // The first of each kind says what it does.
      if (!met.has(e.tear.rule)) say(TEARS[e.tear.rule], 4);
      met.add(e.tear.rule);
      return sound.tear();
    case 'warn':
      say(NAMES[e.rule][1], 4);
      return sound.warn(e.rule);
    case 'glitch':
      rip();
      return sound.glitch();
    case 'tip': return sound.tip();
    case 'calm': return sound.calm();
    case 'visitor':
      if (!met.has(e.who)) say(GUESTS[e.who][1], 5);
      else say(`${GUESTS[e.who][0]}!`, 2);
      met.add(e.who);
      return sound.visitor(e.who);
    case 'bye': return;
    case 'munch':
      view.burst(e.x, e.y, '#ff8aa0', 6);
      return sound.munch(from(e), sim.visitors.now?.kind === 'snake');
    case 'full':
      tally.fed++;
      pop(r.x, r.y, 'Full! He left a crown', '#cfe4f5');
      return sound.full();
    case 'strafe': {
      const v = sim.visitors.now;
      return sound.strafe(v ? from(v) : { x: 0, y: 0 });
    }
    case 'burst':
      view.boom(e.x, e.y);
      return sound.burst(from(e));
    case 'drop':
      tally.loot += e.n;
      if (e.n) pop(e.x, e.y, `Dropped ${e.n}`, '#d8ff8a');
      return sound.drop(from(e));
    case 'saved':
      pop(e.x, e.y, 'Tough stems!', '#d8ff8a');
      return sound.saved();
    case 'refund': return sound.refund();
    case 'offer': return sound.offer(sim.tier);
    case 'over': return sound.over(e.why);
  }
}

// ---------- cards ----------
const touchy = () => document.body.classList.contains('touch');
const how = (): [string, string][] => [
  ['Drive', touchy() ? 'Left thumb' : 'Arrows, WASD, or hold the mouse button'],
  ['Throw last fruit', touchy() ? 'Throw button' : 'Space or right mouse button'],
];
let heading = '';
function card(title: string, info: string, rows: [string, string, boolean?][], go: string): void {
  heading = title;
  text($('info'), info);
  $('rows').replaceChildren(...rows.flatMap(([a, b, isNew]) => {
    const [x, y] = [document.createElement('span'), document.createElement('b')];
    [x.textContent, y.textContent] = [a, b];
    if (isNew) x.append(Object.assign(document.createElement('em'), { textContent: 'Record!' }));
    return [x, y];
  }));
  $('go').textContent = go;
  $<HTMLButtonElement>('go').disabled = false;
  $('again').hidden = mode !== 'pause';
  $('total').hidden = mode !== 'over';
  document.querySelector<HTMLElement>('[data-page="practice"]')!.hidden = mode === 'pause';
  $('tobench').hidden = mode === 'pause';
  badge();
  if (mode !== 'over') $('news').hidden = $('soon').hidden = true;
  $('share').hidden = mode !== 'over' || !!practice || !sim.score;
  text($('share'), 'Challenge a friend');
  $('normal').hidden = !challenge || mode === 'pause';
  text($('keys'), how().map(([a, b]) => `${a}: ${b}.`).join(' '));
  $('card').dataset.at = mode;
  $('card').hidden = false;
  controls.live = false;
  controls.clear();
  page('main');
}
/** How many new things wait on the workbench. */
function badge(): void {
  const n = unseen(save).length;
  $('tobench').classList.toggle('new', n > 0);
  $('tobench').dataset.new = String(n);
}
const minutes = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const welcome = (): void => {
  const facts: [string, string][] = save.runs
    ? [['Best score', save.best.toLocaleString('en-US')], ['Longest line', String(save.line)], ['Longest run', minutes(save.time)]]
    : how();
  const words = challenge
    ? `A friend scored ${challenge.score.toLocaleString('en-US')} on this board. Beat it!`
    : `${oldLink ? 'That challenge was made for an older version. ' : ''}Haul the fruit to the open hopper before the clock runs out. Mind the bugs.`;
  card(challenge ? 'Challenge' : 'Glitch Harvest', words, facts, 'Start');
};
const PAGES = { main: '', how: 'How to play', practice: 'Practice', settings: 'Settings' };
type Page = keyof typeof PAGES;
function page(to: Page): void {
  const from = $('card').dataset.page as Page;
  $('card').dataset.page = to;
  for (const p of Object.keys(PAGES)) $(p).hidden = p !== to;
  $('back').hidden = to === 'main';
  text($('title'), PAGES[to] || heading);
  $('title').dataset.t = $('title').textContent!;
  $('card').scrollTop = 0;
  // Back on the button that led there
  const came = to === 'main' && from !== 'main' ? document.querySelector<HTMLElement>(`#main [data-page="${from}"]`) : null;
  (to === 'main' ? came ?? $('go') : $('back')).focus();
}
for (const b of document.querySelectorAll<HTMLElement>('#main [data-page]')) b.onclick = () => page(b.dataset.page as Page);
$('back').onclick = () => page('main');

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
      b.innerHTML = icon(o);
      for (const [tag, words] of [['b', n > 1 ? `${name} ×${n}` : name], ['span', what]]) {
        const e = document.createElement(tag);
        e.textContent = words;
        b.append(e);
      }
      // One light for each time it can be picked: those you have, and what this pick adds.
      const lights = document.createElement('em');
      if (chip && chip.most > 1) {
        const have = sim.owned[o as Chip];
        for (let k = 0; k < chip.most; k++) lights.append(Object.assign(document.createElement('i'), { className: k < have ? 'on' : k < have + n ? 'new' : '' }));
        lights.setAttribute('aria-label', `${have} of ${chip.most} so far`);
      }
      b.append(lights);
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
  const from = $('offer').children[i].getBoundingClientRect();
  const what = sim.offer[i];
  sim.choose(i);
  board();
  plug(what, from);
  $('chips').hidden = true;
  document.body.classList.remove('choosing');
  (document.activeElement as HTMLElement | null)?.blur();
  controls.live = true;
  sound.plug();
}
/** The upgrades you have, as small chips under the score. */
function board(): void {
  $('owned').replaceChildren(...(Object.keys(CHIPS) as Chip[]).filter((c) => sim.owned[c]).map((c) => {
    const e = document.createElement('div');
    e.innerHTML = icon(c) + (sim.owned[c] > 1 ? `<small>${sim.owned[c]}</small>` : '');
    e.dataset.chip = c;
    e.title = CHIPS[c].name;
    return e;
  }));
}
/** The chosen chip flies to its place. Points and seconds fly to the score and the clock. */
function plug(o: Offer, from: DOMRect): void {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const to = (o === 'points' ? $('score') : o === 'seconds' ? $('clock') : document.querySelector(`#owned [data-chip="${o}"]`)!).getBoundingClientRect();
  const e = document.createElement('div');
  e.className = 'plug';
  e.innerHTML = icon(o);
  e.style.cssText = `left:${from.x}px;top:${from.y}px;width:${from.width}px;height:${from.height}px;--metal:${$('chips').style.getPropertyValue('--metal')}`;
  document.body.append(e);
  const [dx, dy] = [to.x + to.width / 2 - from.x - from.width / 2, to.y + to.height / 2 - from.y - from.height / 2];
  e.animate([{ transform: 'none' }, { transform: `translate(${dx}px, ${dy}px) scale(${28 / from.width})`, opacity: 0.9 }], { duration: 380, easing: 'cubic-bezier(.5,0,.8,.6)' }).onfinish = () => e.remove();
}
const owned = (): [string, string][] => (Object.keys(CHIPS) as Chip[]).filter((c) => sim.owned[c]).map((c) => [CHIPS[c].name, CHIPS[c].most > 1 ? `×${sim.owned[c]}` : '✓']);

function fresh(): void {
  sim = new Sim(newSeed(), practice);
  tally = counts();
  $('chips').hidden = true;
  document.body.classList.remove('choosing');
  met.clear();
  board();
  view.build(sim);
  sound.music?.restart();
  ticked = 0;
  for (const o of pops) o.age = 9;
}
function play(): void {
  void sound.start();
  if (mode === 'over') fresh();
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
  let records: string[] = [];
  let opened: Item[] = [];
  if (!practice) {
    ({ records, opened } = record(save, { ...tally, runs: 1, fruit: sim.delivered, laps: sim.laps, best: score, line: sim.longest, time: sim.time }));
    store(save);
  }
  const isNew = (k: Count) => records.includes(k);
  text($('total').querySelector('b')!, score.toLocaleString('en-US'));
  $('total').querySelector('em')!.hidden = !isNew('best');
  const beat = challenge && !practice ? (score > challenge.score ? `You beat your friend's ${challenge.score.toLocaleString('en-US')}!` : `${(challenge.score - score + 1).toLocaleString('en-US')} more would have beaten your friend.`) : '';
  card(sim.over === 'clock' ? 'Out of time' : 'Caught with no fruit', practice ? `Practice: ${title(practice)}. Not counted.` : beat, [
    ['Best', save.best.toLocaleString('en-US')],
    ['Time', minutes(sim.time), isNew('time')],
    ['Longest line', String(sim.longest), isNew('line')],
    ['Fruit delivered', String(sim.delivered)],
    ['Bugs smashed', String(sim.smashed)],
  ], 'Again');
  $('news').hidden = !opened.length;
  text($('news'), `New on the workbench: ${opened.map((i) => i.name).join(', ')}`);
  const goal = next(save);
  $('soon').hidden = !!practice || !!opened.length || !goal;
  if (goal) text($('soon'), `Next: ${goal.name}. ${goal.need![2]} (${soFar(goal, save)})`);
  if (opened.length) sound.offer(2);
}

// ---------- the workbench ----------
let bench: Bench | null = null;
let benching = false;
const isMine = (i: Item) => isOpen(i, save);
const isNew = (i: Item) => !!i.need && isOpen(i, save) && !save.seen.includes(key(i));
function shelves(): void {
  bench!.show(isMine, save.wear, isNew);
  const i = bench!.item;
  const wears = save.wear[i.slot] === i.id;
  text($('what'), i.name);
  text($('need'), wears ? 'In use' : isMine(i) ? (touchy() ? 'Tap to use' : 'Click or press Space to use') : `${i.need![2]} (${soFar(i, save)})`);
  $('bar').classList.toggle('none', isMine(i));
  ($('bar').firstElementChild as HTMLElement).style.width = `${100 * done(i, save)}%`;
}
function toBench(first?: Item): void {
  bench ??= new Bench(view.renderer, view.scene.environment, save.wear);
  benching = true;
  $('card').hidden = true;
  $('bench').hidden = false;
  document.body.classList.add('benching');
  (document.activeElement as HTMLElement | null)?.blur();
  if (first) bench.pick(first);
  shelves();
}
function use(i: Item): void {
  bench!.pick(i);
  if (!save.seen.includes(key(i)) && isMine(i)) save.seen.push(key(i));
  if (isMine(i) && save.wear[i.slot] !== i.id) {
    save.wear[i.slot] = i.id;
    view.wear(save.wear);
    bench!.happy();
    sound.plug();
  } else if (isMine(i)) sound.press();
  else sound.empty();
  store(save);
  shelves();
}
function leave(): void {
  benching = false;
  $('bench').hidden = true;
  $('card').hidden = false;
  document.body.classList.remove('benching');
  badge();
  $('news').hidden = true;
  $('go').focus();
}
$('tobench').onclick = () => toBench(unseen(save)[0]);
$('news').onclick = () => toBench(unseen(save)[0]);
$('leave').onclick = leave;
$('bench').onclick = (e) => {
  if ((e.target as Element).closest('#label')) return;
  const i = bench!.touch(e.clientX, e.clientY);
  if (i) use(i);
};
/** Keys on the workbench. Below the last shelf is the Back button. */
function benchKey(e: KeyboardEvent): void {
  const back = document.activeElement === $('leave');
  const [x, y] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.code] ?? [0, 0];
  if (x || y) {
    e.preventDefault();
    if (back) return void (y !== 1 && $('leave').blur());
    if (!bench!.move(x, y)) $('leave').focus();
    sound.press();
    shelves();
  } else if ((e.code === 'Space' || e.code === 'Enter') && !e.repeat) {
    e.preventDefault();
    if (back) leave();
    else use(bench!.item);
  }
}

// ---------- sending a challenge ----------
$('share').onclick = async () => {
  const url = `${location.origin}${location.pathname}${toHash({ seed: sim.seed, score: Math.round(sim.score) })}`;
  const words = `I scored ${Math.round(sim.score).toLocaleString('en-US')} in Glitch Harvest. Same board, can you beat it?`;
  try {
    if (touchy() && navigator.share) return void (await navigator.share({ text: words, url }));
  } catch (e) {
    if ((e as Error).name === 'AbortError') return;
  }
  // Works without https too, unlike navigator.clipboard
  const box = Object.assign(document.createElement('textarea'), { value: url });
  box.style.cssText = 'position:fixed;opacity:0';
  document.body.append(box);
  box.select();
  const ok = document.execCommand('copy');
  box.remove();
  $('share').focus();
  text($('share'), ok ? 'Link copied. Send it to a friend!' : url);
};
$('normal').onclick = () => {
  challenge = null;
  history.replaceState(null, '', location.pathname + location.search);
  begin(null);
};

const begin = (rule: Practice | null) => {
  practice = rule;
  fresh();
  mode = 'start';
  play();
};
$('go').onclick = () => (mode === 'over' ? begin(null) : play());
$('again').onclick = () => begin(practice);
const meet = document.createElement('div');
for (const rule of [...RULES, ...WHO, 'fake'] as Practice[]) {
  const b = document.createElement('button');
  b.textContent = title(rule);
  b.style.setProperty('--dot', rule in TINT ? TINT[rule as Rule] : rule === 'fake' ? '#ff7fa0' : '#ff5a4d');
  b.onclick = () => begin(rule);
  meet.append(b);
}
$('practice').append(meet);
const calm = $<HTMLInputElement>('calm');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
try { calm.checked = (localStorage.getItem('glitch-harvest:calm') ?? (still ? '1' : '0')) === '1'; } catch { calm.checked = still; }
view.calm = calm.checked;
calm.onchange = () => {
  view.calm = calm.checked;
  try { localStorage.setItem('glitch-harvest:calm', calm.checked ? '1' : '0'); } catch { /* private window */ }
};
const hold = $<HTMLInputElement>('hold');
hold.checked = saved('hold', 1) !== 0;
grip.set(hold.checked);
hold.onchange = () => {
  grip.set(hold.checked);
  try { localStorage.setItem('glitch-harvest:hold', hold.checked ? '1' : '0'); } catch { /* private window */ }
};
$('pause').onclick = pause;
for (const id of ['tunes', 'effects'] as const) {
  const e = $<HTMLInputElement>(id);
  e.value = String(saved(id, id === 'tunes' ? 7 : 8));
  const show = () => e.style.setProperty('--v', e.value);
  show();
  e.oninput = () => {
    show();
    sound.volume($<HTMLInputElement>('effects').valueAsNumber / 10, $<HTMLInputElement>('tunes').valueAsNumber / 10);
    if (id === 'effects') sound.press();
    try { localStorage.setItem(`glitch-harvest:${id}`, e.value); } catch { /* private window */ }
  };
}
// The first press of any kind turns the sound on, and the first one after coming back.
for (const what of ['pointerdown', 'pointerup', 'keydown'] as const) addEventListener(what, () => void sound.start(), true);
addEventListener('click', (e) => {
  if ((e.target as Element).closest('#card button, #pause, #leave')) sound.press();
});
$('showfps').onchange = () => ($('fps').hidden = !$<HTMLInputElement>('showfps').checked);
$('exit').hidden = parent === window;
$('exit').onclick = () => parent.postMessage('nb:exit', location.origin);
addEventListener('resize', () => view.resize());
const away = () => {
  pause();
  sound.rest();
};
addEventListener('blur', away);
document.addEventListener('visibilitychange', () => document.hidden && away());
addEventListener('keydown', (e) => {
  if (benching) return e.code === 'Escape' || e.code === 'KeyP' ? (e.preventDefault(), leave()) : benchKey(e);
  if (e.code === 'Escape' || e.code === 'KeyP') {
    e.preventDefault();
    if (!$('card').hidden && $('card').dataset.page !== 'main') page('main');
    else if (mode === 'play') pause();
    else if (mode === 'pause') play();
    return;
  }
  const box = !$('card').hidden ? $('card') : !$('chips').hidden ? $('chips') : null;
  if (!box) return;
  // The console's key presses don't click or move the focus by themselves.
  const all = [...box.querySelectorAll<HTMLElement>('button, input')].filter((b) => b.offsetParent);
  const at = all.indexOf(document.activeElement as HTMLElement);
  const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.code];
  const slider = all[at] as HTMLInputElement | undefined;
  if (step && slider?.type === 'range' && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) {
    e.preventDefault();
    slider.valueAsNumber += step;
    slider.oninput!(e);
    return;
  }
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

// ---------- what the sound needs to know ----------
const falling = new WeakSet<object>();
function listen(dt: number): void {
  const { robot, visitors, glitches } = sim;
  const v = visitors.now;
  const live = mode === 'play' && !sim.offer && !sim.over;
  if (v?.kind === 'fireworks')
    for (const m of v.marks) {
      if (falling.has(m)) continue;
      falling.add(m);
      sound.shell(from(m), m.left);
    }
  let hunter: { x: number; y: number } | null = null;
  if (live)
    for (const b of sim.bugs) {
      if (!b.hunting || b.stun > 0 || b.rise > 0) continue;
      const p = from(b);
      if (!hunter || Math.hypot(p.x, p.y) < Math.hypot(hunter.x, hunter.y)) hunter = p;
    }
  sound.update({
    line: sim.line.length,
    rule: glitches.board.find((g) => g.warn <= 0)?.rule ?? null,
    slope: glitches.slope.x || glitches.slope.y ? Math.max(-1, Math.min(1, glitches.slope.x + glitches.slope.y)) : 0,
    hurry: sim.clock <= 10,
    as: mode === 'play' && sim.over ? 'off' : live ? 'full' : 'quiet',
    speed: live ? Math.hypot(robot.vx, robot.vy) : 0,
    hunter,
    heli: live && v?.kind === 'heli' ? from(v) : null,
  }, dt);
}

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
    if (s <= 10 && s !== ticked && !sim.over) sound.tick(s <= 3);
    ticked = s;
    // A moment to see what happened before the card covers it.
    overFor = sim.over ? overFor + dt : 0;
    if (overFor > 1.1) finish();
  }
  if (benching) {
    bench!.draw(dt, $('bench').querySelector('h1')!.getBoundingClientRect().bottom + 4, innerHeight - $('label').getBoundingClientRect().top + 8);
    return listen(dt);
  }
  view.draw(sim, mode === 'pause' || sim.offer ? 0 : dt);
  listen(dt);
  hud(dt);
}

view.build(sim);
welcome();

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
  grip.want(controls.live);
  // A locked mouse has no arrow, so the game draws one
  const arrow = $('pointer');
  arrow.hidden = !grip.locked || !controls.pointing;
  arrow.style.transform = `translate(${grip.x}px, ${grip.y}px)`;
  if (!query.has('test')) frame(Math.min(dt, 0.1));
};
requestAnimationFrame(loop);

// With ?test in the address a script moves time along instead.
if (query.has('test')) Object.assign(window, { gh: { get sim() { return sim; }, get mode() { return mode; }, frame, view, controls, sound, Sound, save, get bench() { return bench; } } });
