import { CREW, hire } from './lines';
import { Flight } from './flight';
import { drill } from './drills';
import { fresh, again, EXPLORE, main, MAIN, gear, open as openSave, PLAIN, readAll, renewed, TIERS, write, type Save, type ZoneId, ZONES } from './campaign';
import { country, desk, look, looked, sketch, wild } from './screens';
import { drawMap } from './ground';
import { Land } from './land';
import { lampPosts } from './lamps';
import { hangar, type Bay } from './hangar';
import { Hud } from './hud';
import { controls, guard } from './controls';
import { Controls } from './input';
import { IDLE, Sim, STEP, type Command, type Happening } from './sim';
import { asset } from './asset';
import { Sound } from './sound';
import './style.css';
import './flight.css';
import { clamp, flat, seedFrom, type Point } from './util';
import { View } from './view';
import type { Zone } from './zone';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const KEY = 'apache-thunder.next';
const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as { soft?: boolean; rate?: boolean; hold?: boolean; vol?: number; music?: number; zone?: ZoneId; beaten?: ZoneId[] };
const query = new URLSearchParams(location.search);
/** With ?test the page can be driven step by step, for pictures and checks on machines without a graphics card. */
const test = query.has('test');
const phone = matchMedia('(pointer: coarse)').matches;

const view = new View($('view'));
const sound = new Sound();
const input = new Controls($('pad'), { fly: $('fly'), aim: $('aim'), rocket: $('rocket'), missile: $('missile') }, { flare: $('flare'), drop: $('drop') });
let sim: Sim;
/** The campaign being played, if any. */
let save: Save | null = null;
let settled = false;
let full = false;
let hud: Hud;
/** The picture of the whole map. */
let chart: HTMLCanvasElement;
let playing = false;
let started = false;
let bank = 0;
let last = 0;
let command: Command = IDLE;
let under: Point | null = null;
let slow = 1;
const rates: number[] = [];

$<HTMLImageElement>('face').src = asset('portrait.webp');
(document.querySelector('#country img') as HTMLImageElement).src = asset('country.webp');
document.body.classList.toggle('touch', phone);
input.touch = phone;
const flight = new Flight(view,input,sound);
const choice = query.get('flight');
const campaign = !phone && choice === 'campaign';
const practice = !phone && (choice==='convoy'||choice==='ridge'||choice==='rescue') ? choice : null;
const briefing=document.createElement('section');
if(practice){
  briefing.id='flightBrief';
  const notes={convoy:'Strafe with A / D. Keep the truck in the sight with the mouse. Fire the cannon with left click.',ridge:'Hold Shift to rise above the ridge. E opens the gunner sight. T toggles thermal. Release Shift to duck back down.',rescue:'Approach slowly. Let go of the movement keys to brake. Watch the left screen for the winch view.'};
  briefing.innerHTML=`<article><small>APACHE THUNDER  &nbsp; / &nbsp; DESERT COAST &nbsp; · &nbsp; PRACTICE</small>
  <h1>Flight test</h1><nav><a href="?flight=campaign">Campaign</a>${(['convoy','ridge','rescue'] as const).map(id=>`<a href="?flight=${id}" class="${id===practice?'chosen':''}">${id}</a>`).join('')}</nav>
  <p>${notes[practice]}</p><div>V &nbsp; Switch view &nbsp; · &nbsp; WASD &nbsp; Fly &nbsp; · &nbsp; Shift &nbsp; Climb &nbsp; · &nbsp; B &nbsp; Boost<br>E &nbsp; Gunner sight &nbsp; · &nbsp; T &nbsp; Thermal &nbsp; · &nbsp; Hold C &nbsp; Panel · Hold L &nbsp; Look<br>Mouse &nbsp; Left cannon / right rockets or locked missile (3 selects missiles)<br>F &nbsp; Flares &nbsp; · &nbsp; Esc &nbsp; Pause &nbsp; · &nbsp; H &nbsp; Return to drills</div>
  <button disabled>Preparing flight…</button><small>Practice does not save campaign progress.</small></article>`;
  document.body.append(briefing);
  addEventListener('keydown',e=>{if(e.code==='KeyH'&&!e.ctrlKey&&!e.metaKey&&!e.repeat&&playing){halt();location.reload();}});
}

function react(e: Happening): void {
  view.react(e, sim);
  const at = 'x' in e ? { far: flat({ x: e.x, z: e.z }, sim.me), pan: view.seat.active ? (Math.sin(view.seat.yaw)*(e.z-sim.me.z)-Math.cos(view.seat.yaw)*(e.x-sim.me.x))/90 : (e.x - sim.me.x) / 90 } : { far: 0, pan: 0 };
  if (e.k === 'spark' && e.mine) flight.recoil(0.003);
  if (e.k === 'puff' && e.cannon && !e.wet) flight.recoil(0.002);
  if (e.k === 'fire' && !e.mine && at.far < 150 && sim.foes.some((f) => f.alive && f.sees && flat(f, e) < 6)) flight.threat(sim, e, hud);
  if (e.k === 'boom') sound.boom(e.size, at.far, at.pan);
  else if (e.k === 'fire') {
    if (e.what === 'gun' && e.mine) flight.recoil(0.008);
    if (e.what === 'gun' || e.what === 'mg') sound.gun(e.mine, at.far, at.pan);
    else if (e.what === 'shell') sound.cannon(at.far, at.pan);
    else if (e.what === 'rocket') sound.rocket(at.far, at.pan);
    else sound.missile(at.far, at.pan);
  } else if (e.k === 'ouch') {
    flight.threat(sim,e,hud);
    flight.damage(sim);
    hud.ouch(e.harm, e.x, e.z);
    sound.hit(e.harm);
  } else if (e.k === 'say') hud.say(e.words, e.keep, e.now, e.who, e.wait);
  else if (e.k === 'orders') hud.command(e.lines);
  else if (e.k === 'aboard' || e.k === 'home' || e.k === 'hooked' || e.k === 'locked') sound.ping(true);
  else if (e.k === 'dropped' || e.k === 'saved') sound.ping(false);
  else if (e.k === 'slide') sound.boom(1.6, at.far, at.pan);
  else if (e.k === 'crumble') sound.crumble(e.t.make.light ? 0 : (e.t.make.w * e.t.make.d) ** 0.5 + e.t.make.tall * 0.8, at.far, at.pan);
  else if (e.k === 'cash') hud.cash(e.n, e.why);
  else if (e.k === 'horn') sound.horn(at.far, at.pan);
  else if (e.k === 'creak') sound.creak(at.far, at.pan);
  else if (e.k === 'flare' || e.k === 'boost') sound.puff();
  else if (e.k === 'cut') hud.cut(e.title, e.words);
  else if (e.k === 'empty') sound.click();
  else if (e.k === 'fall') slow = 0.35;
  else if (e.k === 'end') setTimeout(finish, sim.over === 'won' ? 2600 : 1800);
}

/** Pictures of the title scene so far. */
let drawn = 0;
function tick(dt: number): void {
  if (page === 'title' && view.staged) {
    // The camp goes about its business behind the name
    for (bank = Math.min(bank + dt, 0.1); bank >= STEP; bank -= STEP) {
      sim.step(IDLE);
      sim.events.length = 0;
      view.stepped(sim);
    }
    view.draw(sim, dt, bank / STEP, null);
    // The first pictures take a while. The still one covers for them
    if (++drawn === 4) document.body.classList.add('live');
    return;
  }
  // Nothing to be seen behind a full screen
  if (!playing && !test && ['world', 'random', 'settings', 'title'].includes(page)) return;
  if (playing) {
    bank = Math.min(bank + dt * slow, 0.1);
    slow = Math.min(1, slow + dt * 0.7);
    const pointer = input.mouse.on && !input.touch && !flight.enabled ? view.ray(input.mouse.x, input.mouse.y) : undefined;
    if (pointer) {
      under = sim.land.under(pointer.from, pointer.way);
    } else under = null;
    while (bank >= STEP) {
      // Back to the gun when the rest is spent
      const { me } = sim;
      if (input.weapon !== 'gun' && (input.weapon === 'rocket' ? me.rockets < 1 : me.missiles < 1 && me.air < 1)) {
        hud.say(`No ${input.weapon}s left. Back to the gun.`, 2.5, false);
        input.arm('gun');
        sound.click();
      }
      command = sim.over ? IDLE : flight.command(input.read(under),sim);
      if (command.missileSelect) command.missileRay = pointer;
      sim.step(command);
      view.stepped(sim);
      bank -= STEP;
      for (const e of sim.events.splice(0)) react(e);
    }
    record();
  }
  // Before takeoff the camp is alive behind the map. Paused in the air, everything stands still
  const lock = sim.foes.reduce((a, f) => (f.kind === 'sam' && f.alive ? Math.max(a, f.lock) : a), sim.far.lock);
  flight.prepare(sim,playing,hud,chart,lock);
  view.draw(sim, playing ? dt * slow : page === 'ops' && !started ? dt : 0, bank / STEP, playing ? under : null);
  if (playing) { hud.draw(sim, dt, input.touch, input.mouse); flight.draw(sim); }
  const m = sim.me;

  sound.fireRate(TIERS.gun[sim.gear.ups.gun] / 60);
  sound.steady({
    on: playing && m.state !== 'gone' ? (m.state === 'parked' ? 0.5 : 1) : 0, speed: Math.hypot(m.vx, m.vz), push: m.state === 'flying' ? Math.hypot(m.ax - m.vx * 0.22, m.az - m.vz * 0.22, m.vy) : 0, lock: playing && !flight.quiet ? lock : 0,
    chased: playing && !flight.quiet && m.state === 'flying' && sim.shots.some((s) => s.kind === 'sam'), winch: playing && m.cable > 0.02 && (m.cable < 0.97 || sim.crew.some((a) => a.state === 'lift')), hp: m.hp, siren: playing && sim.net ? sim.net.siren() : 9999,
    playing, fight: playing && !sim.over && (sim.foes.some((f) => f.alive && f.mode === 'fight') || (sim.last?.stage ?? 0) > (sim.train || sim.dam || sim.ace ? 0 : 1) || !!sim.ace?.out || !!sim.jobs?.jobs.some((j) => j.on && j.kind === 'protect' && j.foes.length)),
  });
}

/** Saves on every landing, and whenever something happens at base. */
function record(): void {
  const m = sim.jobs;
  if (!m || sim.over) return;
  const now = m.settled;
  if (!now) flight.saved = false;
  if (now && (!settled || m.dirty)) {
    m.dirty = false;
    keepGame(m.store());
  }
  settled = now;
}
function keepGame(s: Save): void {
  if (practice || test) return;
  flight.saved = write(localStorage, s);
  if (flight.saved || full) return;
  full = true;
  hud.say('This browser will not let me save. Leave the page open.', 6, true);
}

function frame(now: number): void {
  requestAnimationFrame(frame);
  const gap = now - last;
  last = now;
  if (!sim || busy) return;
  tick(Math.min(gap / 1000, 0.1));
  if (gap < 400) rates.push(gap);
  if (rates.length < 60) return;
  const mean = rates.reduce((a, b) => a + b) / rates.length;
  const worst = [...rates].sort((a, b) => b - a)[2];
  rates.length = 0;
  if (!$('fps').hidden) $('fps').textContent = `${Math.round(1000 / mean)} fps, dips ${Math.round(1000 / worst)}\n${view.renderer.domElement.width}x${view.renderer.domElement.height}, ${Math.round(view.renderer.info.render.triangles / 1000)}k, ${view.renderer.info.render.calls} draws`;
  // Lowers the sharpness if the device can't keep up, rather than letting it stutter
  if (playing && !test && mean > 21 && view.scale > 0.6) {
    view.scale = Math.max(0.6, view.scale - 0.12);
    view.size();
  }
}

type Page = 'title' | 'world' | 'random' | 'ops' | 'bay' | 'settings' | 'end';
const PAGES: Page[] = ['title', 'world', 'random', 'ops', 'bay', 'settings', 'end'];
let page: Page = 'title';
/** Where Back leads from the settings. */
let from: Page = 'title';
/** Shows one full screen and hides the others. */
function turn(to: Page): void {
  page = to;
  for (const p of PAGES) $(p).hidden = p !== to;
  $('card').hidden = false;
  document.body.dataset.page = to;
  const first = { title: 'start', world: 'deploy', random: 'land', ops: 'go', bay: 'bayDone', settings: 'setBack', end: 'retry' }[to];
  $(first).focus({ preventScroll: true });
}
function halt(): void {
  flight.stop();
  playing = false;
  input.live = false;
  input.clear();
  input.release();
  document.body.classList.remove('flying');
  $('hud').hidden = true;
}
/** The operations map: before takeoff, and whenever you pause. */
function pause(): void {
  halt();
  look(sim.jobs?.current?.id ?? '');
  tab(sim.jobs ? 'jobs' : 'parts');
  turn('ops');
  showMap();
  document.querySelector('#side .scroll')!.scrollTop = 0;
  document.querySelector('#jobs .picked')?.scrollIntoView({ block: 'nearest' });
}
function show(kind: 'pause' | 'end'): void {
  if (kind === 'pause') return pause();
  halt();
  turn('end');
}
function finish(): void {
  const s = sim.score;
  if (sim.jobs && save) return ended(sim.jobs.store());
  const won = sim.over === 'won';
  $('endName').textContent = won ? (sim.goals.crew === 'done' ? 'Mission complete' : 'Command post destroyed, but the airmen were lost') : 'All three helicopters lost';
  const t = Math.round(sim.t);
  report([['Time', `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`], ['Destroyed', s.kills], ['Accuracy', `${Math.round((100 * s.hits) / Math.max(1, s.shots))}%`], ['Radar', sim.goals.radar === 'done' ? 'Down' : 'Still turning'], ['Helicopters lost', s.deaths.length]], '');
  show('end');
}
function report(rows: [string, string | number][], words: string): void {
  const dl = document.createElement('dl');
  for (const [k, v] of rows) for (const [tag, text] of [['dt', k], ['dd', v]] as const) dl.append(Object.assign(document.createElement(tag), { textContent: String(text) }));
  $('result').replaceChildren(dl, Object.assign(document.createElement('p'), { textContent: words }));
}
/** The end of a zone: won, or out of helicopters. */
function ended(s: Save): void {
  const won = sim.over === 'won';
  const l = sim.jobs!.jobs;
  $('endName').textContent = won ? `Victory: ${sim.zone.name}` : 'All helicopters lost';
  $('retry').textContent = won ? 'Fly this map again' : 'Try again';
  const t = Math.round(s.time);
  report(
    [['Time', `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`], ['Jobs done', `${l.filter((j) => j.state === 'done').length} of ${l.length}`], ['Destroyed', s.kills], ['People home', l.reduce((a, j) => a + j.people.filter((p) => p.state === 'home').length, 0)], ['Helicopters lost', s.crashes], ['Civilians hit', s.civilians]],
    won ? `Your $${s.cash} and every upgrade go with you to the next war zone.` : 'The zone starts over on the same map. You keep your upgrades and half the money earned here.',
  );
  if (won && main(s) && !wins.includes(zoneId)) wins.push(zoneId);
  keep();
  // Won or lost, what waits here now is a new start with the same helicopter
  save = won ? { ...again(s), cash: s.cash, cash0: s.cash } : again(s);
  keepGame(save);
  show('end');
}
/** Somebody new for every campaign and every new try, the same one when you come back to a saved game. */
let pal = '';
function crewed(s: Sim): Sim {
  const known = save?.pal && save.pal in CREW ? save.pal : '';
  s.greet = !known || !save?.time;
  pal = known || hire(pal || readAll(localStorage).find((q) => q.pal)?.pal);
  if (save) save.pal = pal;
  s.pal = pal;
  return s;
}
function begin(zone: Zone): Sim {
  flight.saved = false;
  settled = false;
  if (!save) return crewed(new Sim(zone, PLAIN));
  return crewed(new Sim(zone, gear(save.slots, save.ups), save));
}
function restart(): void {
  sim = begin(sim.zone);
  view.reset(sim);
  hud.reset();
  options();
}
const showMap = () => desk(sim, { chart, started, save });
let which: Bay = 'weapons';
/** The two shops at your base. */
function shop(to: Bay): void {
  if (!save || !sim.jobs) return;
  halt();
  which = to;
  $('tabWeapons').ariaSelected = String(to === 'weapons');
  $('tabUpgrades').ariaSelected = String(to === 'upgrades');
  document.querySelector<HTMLElement>('#bay .panel')!.dataset.plate = to === 'weapons' ? 'Stores and pylons' : 'Workshop';
  turn('bay');
  $('hangar').scrollTop = 0;
  hangar($('hangar'), $('purse'), which, sim, save, refitted);
}
function refitted(): void {
  view.dress(sim);
  if (sim.jobs!.settled) keepGame(sim.jobs!.store());
  hangar($('hangar'), $('purse'), which, sim, save!, refitted);
}
function tab(to: 'jobs' | 'parts'): void {
  $('opsTabs').hidden = !sim.jobs;
  $('jobs').hidden = to !== 'jobs';
  $('parts').hidden = to !== 'parts';
  $('tabJobs').ariaSelected = String(to === 'jobs');
  $('tabParts').ariaSelected = String(to === 'parts');
}

let zoneId: ZoneId = ((query.get('zone') ?? saved.zone ?? '') in ZONES ? (query.get('zone') ?? saved.zone) : 'coast') as ZoneId;
/** Zones whose main map you have won. */
const wins: ZoneId[] = (saved.beaten ?? []).filter((z) => z in ZONES);
function world(): void {
  const all = readAll(localStorage);
  $('renewed').hidden = !renewed(localStorage);
  const mine = all.filter(main);
  country({ zone: zoneId, save: mine.find((s) => s.zone === zoneId), won: wins.includes(zoneId) }, mine, wins, (id) => {
    if (busy) return;
    zoneId = id;
    world();
  });
}
/** The random map that is being looked at. A link can bring one along. */
let seed = query.get('seed') || '';
if (main({ zone: zoneId, seed })) seed = '';
/** It, as soon as it is made. */
let ready: { zone: Zone; seed: string; id: ZoneId; chart: HTMLCanvasElement } | null = null;
const same = () => ready?.seed === seed && ready.id === zoneId;
function random(): void {
  seed ||= anySeed();
  $<HTMLInputElement>('seed').value = seed;
  const all = readAll(localStorage);
  wild(zoneId, all.find((s) => s.zone === zoneId && s.seed === seed), (id) => {
    if (busy || id === zoneId) return;
    zoneId = id;
    seed = '';
    random();
  });
  const l = all.filter((q) => q.time > 0 && !main(q));
  $<HTMLSelectElement>('saves').replaceChildren(new Option('Choose one', ''), ...l.map((q) => new Option(`${ZONES[q.zone].name} ${q.seed}: ${q.jobs.filter((j) => j.state === 'done').length} jobs done`, `${q.zone} ${q.seed}`)));
  $<HTMLSelectElement>('saves').value = l.some((q) => q.zone === zoneId && q.seed === seed) ? `${zoneId} ${seed}` : '';
  $('old').hidden = !l.length;
  void survey();
}
/** Makes the map and draws what you may know of it. */
async function survey(): Promise<void> {
  const pic = document.querySelector<HTMLCanvasElement>('#sketch canvas')!;
  if (same()) return sketch(pic, ready!.chart, ready!.zone);
  ready = null;
  const [id, words] = [zoneId, seed];
  pic.classList.add('old');
  $('drawing').textContent = 'Drawing the map';
  try {
    const zone = await makeZone(seedFrom(words), id);
    if (busy || id !== zoneId || words !== seed) return;
    ready = { zone, seed: words, id, chart: drawMap(new Land(zone), 2, true) };
    sketch(pic, ready.chart, zone);
    pic.classList.remove('old');
    $('drawing').textContent = '';
  } catch (e) {
    $('drawing').textContent = 'That map could not be made. Try another.';
    console.error(e);
  }
}
/** Asks for a map. A second request replaces the first. */
let worker: Worker | null = null;
function makeZone(seed: number, zoneId: ZoneId): Promise<Zone> {
  worker?.terminate();
  const here = async () => (zoneId === 'oil' ? (await import('./oil')).makeOil(seed) : zoneId === 'delta' ? (await import('./delta')).makeDelta(seed) : zoneId === 'canyon' ? (await import('./canyon')).makeCanyon(seed) : (await import('./coast')).makeCoast(seed));
  return new Promise((done, fail) => {
    try {
      worker = new Worker(new URL('./maker.ts', import.meta.url), { type: 'module' });
    } catch {
      here().then(done, fail);
      return;
    }
    worker.onmessage = (e: MessageEvent<Zone | string>) => {
      worker?.terminate();
      worker = null;
      if (typeof e.data === 'string') fail(new Error(e.data));
      else done(e.data);
    };
    // Where workers are not allowed, the page waits instead
    worker.onerror = () => here().then(done, fail);
    worker.postMessage({ zone: zoneId, seed });
  });
}
/** A map is being made or put on the screen. */
let busy = false;
let loaded: Promise<void> | null = null;
/** Puts a map on the screen. The first one also fetches the models. */
async function put(s: Sim): Promise<void> {
  if (loaded) {
    await loaded;
    sim = s;
    view.enter(s);
  } else {
    sim = s;
    await (loaded = view.load(s, phone));
    if (sim !== s) return;
  }
  view.fx.landed = (x, z) => sound.shell(flat({ x, z }, sim.me), (x - sim.me.x) / 90);
}
/** The scene behind the title. Dropped if you are faster. */
async function backdrop(): Promise<void> {
  try {
    const zone = await makeZone(seedFrom('2'), 'coast');
    if (page !== 'title' || busy) return;
    const s = new Sim(zone, gear(['rockets', 'missiles', 'missiles', 'rockets'], { ...EXPLORE.ups }));
    s.peace = true;
    await put(s);
    if (sim !== s) return;
    drawn = 0;
    view.staged = true;
  } catch (e) {
    // The name stands on its own
    console.error(e);
  }
}
async function enter(words: string): Promise<void> {
  const wild = page === 'random';
  const b = $<HTMLButtonElement>(wild ? 'land' : 'deploy');
  const wait = $(wild ? 'drawing' : 'wait');
  const made = wild && same() ? ready!.zone : null;
  ready = null;
  wait.textContent = 'Drawing the map';
  busy = b.disabled = true;
  document.body.classList.remove('live');
  try {
    const t = performance.now();
    const mission = !campaign && !practice && query.has('proof');
    const zone = mission ? (await import('./proof')).proof() : (made ?? (await makeZone(seedFrom(words), zoneId)));
    if (query.has('night')) zone.night = true;
    if (zone.night && !zone.props.lamp_post) lampPosts(zone);
    document.body.classList.toggle('night', !!zone.night);
    took = performance.now() - t;
    wait.textContent = 'Fueling the helicopter';
    save = mission ? null : practice ? fresh(words,'coast') : openSave(localStorage, zoneId, words);
    if (practice && save) {
      save.ups.flares = 1;
      if (practice !== 'rescue') save.ups.engines = 5;
    }
    const next=begin(zone);
    if(practice) drill(next,practice);
    await put(next);
    chart = drawMap(sim.land, zone.mission ? 1 : 2);
    hud ??= new Hud(view, () => sound.crackle());
    hud.reset(chart);
    started = false;
    options();
    if (!mission && !practice) {
      if (zoneId !== 'coast' || words !== MAIN.coast) query.delete('flight');
      query.set('seed', words);
      query.set('zone', zoneId);
      history.replaceState(null, '', `?${query}`);
      keep();
    }
    busy = false;
    wait.textContent = '';
    document.body.classList.add('game');
    pause();
    tick(0.001);
  } catch (e) {
    wait.textContent = 'That map could not be made. Try another.';
    console.error(e);
  }
  busy = b.disabled = false;
}
let took = 0;
const anySeed = () => String(1 + Math.floor(Math.random() * 99999));
function go(): void {
  sound.start();
  if (sim.over) restart();
  flight.start(sim);
  playing = started = true;
  input.live = true;
  slow = 1;
  $('card').hidden = true;
  $('hud').hidden = false;
  delete document.body.dataset.page;
  document.body.classList.add('flying');
  // On Esc the browser would let go again at once, so that waits until the key is up
  if (!esc && !document.body.classList.contains('touch')) input.grab();
  (document.activeElement as HTMLElement | null)?.blur();
}
/** Leaves for the campaign map. What happened since the last landing is lost, as when the page is closed. */
function leave(): void {
  if(practice){location.assign(location.pathname);return;}
  document.body.classList.remove('game');
  if (!view.staged) document.body.classList.remove('live');
  world();
  turn('world');
}

$('start').onclick = () => {
  sound.start();
  leave();
};
$('setup').onclick = $('opsSetup').onclick = () => {
  from = page;
  turn('settings');
};
$('setBack').onclick = () => turn(from);
$('worldBack').onclick = () => {
  turn('title');
  if (!view.staged && !busy) void backdrop();
};
$('deploy').onclick = () => {
  if (!busy) void enter(MAIN[zoneId]);
};
$('more').onclick = () => {
  if (busy) return;
  turn('random');
  random();
};
$('randomBack').onclick = () => {
  if (busy) return;
  // Next time there is another one
  seed = '';
  world();
  turn('world');
};
$('land').onclick = () => {
  if (!busy) void enter(seed);
};
$('go').onclick = () => {
  const id = looked();
  if (sim.jobs && id) sim.jobs.accept(id);
  go();
};
$('tabJobs').onclick = () => tab('jobs');
$('tabParts').onclick = () => tab('parts');
$('toWeapons').onclick = $('tabWeapons').onclick = () => shop('weapons');
$('toUpgrades').onclick = $('tabUpgrades').onclick = () => shop('upgrades');
$('bayDone').onclick = go;
$('retry').onclick = () => {
  if(practice){location.reload();return;}
  restart();
  started = false;
  pause();
};
// Only what is settled at the base is saved
const lost = () => (started && save && !sim.over && !sim.jobs!.settled ? 'You keep what you had at your last landing.' : 'Everything is saved.');
guard($('leave'), $('cost'), () => `Leave for the war zones? ${lost()}`, leave);
guard($('home'), $('cost'), () => `Leave for the main menu? ${lost()}`, () => {
  leave();
  $('worldBack').onclick!(new PointerEvent('click'));
});
guard($('again'), $('cost'), () => 'Start this map over? You lose your progress and half the money earned here.', () => {
  if (save) {
    save = again(sim.jobs!.store());
    keepGame(save);
  }
  restart();
  started = false;
  pause();
});
$('endWorld').onclick = leave;
$('saves').onchange = () => {
  const s = $<HTMLSelectElement>('saves').value;
  if (!s || busy) return random();
  // The map's name may have spaces in it, the zone's doesn't
  zoneId = s.slice(0, s.indexOf(' ')) as ZoneId;
  seed = s.slice(s.indexOf(' ') + 1);
  random();
};
$('menu').onclick = $('map').onclick = $('pick').onclick = pause;
$('seeds').onsubmit = (e) => {
  e.preventDefault();
  $('seed').blur();
};
$('seed').onchange = () => {
  if (!busy) seed = $<HTMLInputElement>('seed').value.trim();
  random();
};
$('dice').onclick = () => {
  if (busy) return;
  seed = anySeed();
  random();
};
$('big').onclick = (e) => {
  if (!sim || busy || sim.zone.mission || sim.over) return;
  const r = $('big').getBoundingClientRect();
  const at = (v: number) => (v * 2 - 1) * sim.land.half;
  const p = { x: at((e.clientX - r.x) / r.width), z: at((e.clientY - r.y) / r.height) };
  if (sim.jobs) {
    const j = sim.jobs.jobs.filter((q) => q.state === 'open').sort((a, b) => flat(a.spot, p) - flat(b.spot, p))[0];
    if (j) look(j.id);
    tab('jobs');
    showMap();
    document.querySelector('#jobs .picked')?.scrollIntoView({ block: 'nearest' });
    return;
  }
  sim.jump(p);
  view.moved(sim);
  go();
};
// Inside the arcade the game fills the window and has to offer the way out itself
$('exit').hidden = parent === window;
$('exit').onclick = () => parent.postMessage('nb:exit', location.origin);
let esc = false;
let lostAt = -1e9;
input.lost = () => {
  lostAt = performance.now();
  if (playing) pause();
};
addEventListener('keyup', (e) => {
  if (e.code !== 'Escape' || !esc) return;
  esc = false;
  if (e.isTrusted && !document.body.classList.contains('touch')) setTimeout(() => playing && input.grab(), 120);
});
addEventListener('keydown', (e) => {
  esc = e.code === 'Escape';
  if (e.target instanceof HTMLInputElement && e.target.type === 'text') return;
  // Some browsers let go of the mouse on Esc and then report the key too. That is one press, not two
  if (esc && performance.now() - lostAt < 300) return;
  // Tab opens the map and puts it away. Everywhere else, and with Shift, it still walks through the buttons
  if (e.code === 'Tab' && !e.altKey && !e.ctrlKey && !e.metaKey && (playing || (page === 'ops' && started && !sim.over && !e.shiftKey))) {
    e.preventDefault();
    if (e.repeat) return;
    if (playing) pause();
    else go();
  } else if (e.code === 'Escape' || e.code === 'KeyP' || e.code === 'KeyM') {
    if (playing) pause();
    else if (page === 'settings') $('setBack').click();
    else if (page === 'bay' || (page === 'ops' && started && !sim.over)) go();
    else if (page === 'world' && e.code === 'Escape' && !busy) $('worldBack').click();
    else if (page === 'random' && e.code === 'Escape') $('randomBack').click();
  } else if ((e.code === 'KeyR' || e.code === 'KeyU') && playing && !$('bays').hidden) shop(e.code === 'KeyR' ? 'weapons' : 'upgrades');
  // The arcade's made-up presses don't click a focused button by themselves
  else if (!playing && !e.isTrusted && (e.code === 'Enter' || e.code === 'Space')) (document.activeElement as HTMLElement)?.click?.();
});
addEventListener('pointermove', (e) => $('pad').classList.toggle('mouse', e.pointerType === 'mouse'));
addEventListener('pointerdown', (e) => {
  document.body.classList.toggle('touch', e.pointerType !== 'mouse');
}, true);
document.addEventListener('visibilitychange', () => {
  if (document.hidden && playing) pause();
  sound.hush(document.hidden);
});
addEventListener('resize', () => {
  view.size();
  // The map isn't there yet while the game loads
  if (page === 'ops' && chart && !$('card').hidden) showMap();
  if (page === 'random' && same()) void survey();
});
document.addEventListener('gesturestart', (e) => e.preventDefault());

const keep = () => !practice && localStorage.setItem(KEY, JSON.stringify({ soft: $<HTMLInputElement>('soft').checked, rate: $<HTMLInputElement>('rate').checked, hold: $<HTMLInputElement>('hold').checked, vol: +$<HTMLInputElement>('vol').value, music: +$<HTMLInputElement>('music').value, zone: zoneId, beaten: wins }));
function options(): void {
  input.keep = $<HTMLInputElement>('hold').checked;
  view.calm = $<HTMLInputElement>('soft').checked;
  document.body.classList.toggle('soft', view.calm);
  $('fps').hidden = !$<HTMLInputElement>('rate').checked;
  sound.setVolume(+$<HTMLInputElement>('vol').value, +$<HTMLInputElement>('music').value);
}
$<HTMLInputElement>('soft').checked = saved.soft ?? matchMedia('(prefers-reduced-motion: reduce)').matches;
$<HTMLInputElement>('rate').checked = saved.rate ?? false;
$<HTMLInputElement>('hold').checked = saved.hold ?? true;
$<HTMLInputElement>('vol').value = String(clamp(saved.vol ?? 0.8));
$<HTMLInputElement>('music').value = String(clamp(saved.music ?? 0.5));
for (const id of ['soft', 'rate', 'hold', 'vol', 'music']) $(id).oninput = () => (options(), keep());
controls((n) => sound.panel(n));

options();
// Checks and the old mission go straight to a map
if (campaign || practice) zoneId = 'coast';
if (campaign) {
  world();
  turn('world');
  $('wait').textContent = 'Loading Desert Coast';
}
if (test || practice || campaign || query.has('proof'))
  void enter(practice || campaign ? MAIN.coast : query.get('seed') || anySeed()).then(() => {
    if(practice){
      const b=briefing.querySelector('button')!;
      if(!sim || !chart){b.textContent='Unable to load — refresh to retry';return;}
      b.disabled=false;b.textContent='Fly  /  '+(flight.enabled?'cockpit':'overhead · V for cockpit');
      b.onclick=()=>{briefing.remove();go();};
      b.focus();
    }
    if (test) Object.assign(window, { game: { flight, get sim() { return sim; }, get took() { return took; }, get save() { return save; }, get chart() { return chart; }, view, input, tick, go, react, sound, enter, pause, shop, leave, turn, backdrop } });
    else requestAnimationFrame(frame);
  });
else {
  turn('title');
  void backdrop();
  requestAnimationFrame(frame);
}