import { CREW, hire } from './lines';
import { again, EXPLORE, gear, open as openSave, PLAIN, readAll, write, type Save, type ZoneId, ZONES } from './campaign';
import { drawMap } from './ground';
import { lampPosts } from './lamps';
import { hangar } from './hangar';
import { bigMap, Hud, jobList, partList } from './hud';
import { Controls } from './input';
import { IDLE, Sim, STEP, type Command, type Happening } from './sim';
import { Sound } from './sound';
import './style.css';
import { clamp, flat, seedFrom, type Point } from './util';
import { View } from './view';
import type { Zone } from './zone';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const KEY = 'apache-thunder.next';
const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as { soft?: boolean; rate?: boolean; vol?: number; music?: number; quiet?: boolean; free?: boolean; seed?: string; zone?: ZoneId };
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

document.body.classList.toggle('touch', phone);
input.touch = phone;

function react(e: Happening): void {
  view.react(e, sim);
  const at = 'x' in e ? { far: flat({ x: e.x, z: e.z }, sim.me), pan: (e.x - sim.me.x) / 90 } : { far: 0, pan: 0 };
  if (e.k === 'boom') sound.boom(e.size, at.far, at.pan);
  else if (e.k === 'fire') {
    if (e.what === 'gun' || e.what === 'mg') sound.gun(e.mine, at.far, at.pan);
    else if (e.what === 'shell') sound.cannon(at.far, at.pan);
    else if (e.what === 'rocket') sound.rocket(at.far, at.pan);
    else sound.missile(at.far, at.pan);
  } else if (e.k === 'ouch') {
    hud.ouch(e.harm, e.x, e.z);
    sound.hit(e.harm);
  } else if (e.k === 'say') hud.say(e.words, e.keep, e.now, e.who);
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

function tick(dt: number): void {
  if (playing) {
    bank = Math.min(bank + dt * slow, 0.1);
    slow = Math.min(1, slow + dt * 0.7);
    if (input.mouse.on && !input.touch) {
      const r = view.ray(input.mouse.x, input.mouse.y);
      under = sim.land.under(r.from, r.way);
    } else under = null;
    while (bank >= STEP) {
      // Back to the gun when the rest is spent
      const { me } = sim;
      if (input.weapon !== 'gun' && (input.weapon === 'rocket' ? me.rockets < 1 : me.missiles < 1 && me.air < 1)) {
        hud.say(`No ${input.weapon}s left. Back to the gun.`, 2.5, false);
        input.arm('gun');
        sound.click();
      }
      command = sim.over ? IDLE : input.read(under);
      sim.step(command);
      view.stepped(sim);
      bank -= STEP;
      for (const e of sim.events.splice(0)) react(e);
    }
    record();
  }
  view.draw(sim, playing ? dt * slow : 0, bank / STEP, playing ? under : null);
  if (playing) hud.draw(sim, dt, input.touch, input.mouse);
  const m = sim.me;
  const lock = sim.foes.reduce((a, f) => (f.kind === 'sam' && f.alive ? Math.max(a, f.lock) : a), sim.far.lock);
  sound.fireRate(sim.gear.ups.gun ? 4 / 60 : 5 / 60);
  sound.steady({
    on: playing && m.state !== 'gone' ? (m.state === 'parked' ? 0.5 : 1) : 0, speed: Math.hypot(m.vx, m.vz), push: m.state === 'flying' ? Math.hypot(m.ax - m.vx * 0.22, m.az - m.vz * 0.22, m.vy) : 0, lock: playing ? lock : 0,
    chased: playing && m.state === 'flying' && sim.shots.some((s) => s.kind === 'sam'), winch: playing && m.cable > 0.02 && (m.cable < 0.97 || sim.crew.some((a) => a.state === 'lift')), hp: m.hp, siren: playing && sim.net ? sim.net.siren() : 9999,
    playing, fight: playing && !sim.over && (sim.foes.some((f) => f.alive && f.mode === 'fight') || (sim.last?.stage ?? 0) > (sim.train || sim.dam || sim.ace ? 0 : 1) || !!sim.ace?.out || !!sim.jobs?.jobs.some((j) => j.on && j.kind === 'protect' && j.foes.length)),
  });
}

/** Saves on every landing, and whenever something happens at base. */
function record(): void {
  const m = sim.jobs;
  if (!m || sim.over) return;
  const now = m.settled;
  if (now && (!settled || m.dirty)) {
    m.dirty = false;
    keepGame(m.store());
  }
  settled = now;
}
function keepGame(s: Save): void {
  if (write(localStorage, s) || full) return;
  full = true;
  hud.say('This browser will not let me save. Leave the page open.', 6, true);
}

function frame(now: number): void {
  requestAnimationFrame(frame);
  const gap = now - last;
  last = now;
  if (!sim) return;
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

function show(kind: 'pause' | 'end'): void {
  playing = false;
  input.live = false;
  input.clear();
  document.body.classList.remove('flying');
  $('card').hidden = false;
  $('hud').hidden = kind === 'end';
  $('again').hidden = kind === 'end';
  $('again').textContent = save ? 'Start this zone over' : 'Start again from base';
  $('how').hidden = kind === 'end';
  $('seeds').hidden = kind === 'end' && sim.zone.mission;
  if (kind === 'pause' && sim.jobs) tab('jobs');
  saves();
  showMap();
  $('result').hidden = kind !== 'end';
  $('go').textContent = kind === 'end' ? 'Play again' : 'Resume';
  $('go').focus({ preventScroll: true });
  $('side').scrollTop = 0;
}
function finish(): void {
  const s = sim.score;
  if (sim.jobs && save) return ended(sim.jobs.store());
  const won = sim.over === 'won';
  $('tag').textContent = won ? (sim.goals.crew === 'done' ? 'Mission complete' : 'Command post destroyed, but the airmen were lost') : 'All three helicopters lost';
  const t = Math.round(sim.t);
  $('result').innerHTML = `<dl style="display:grid"><dt>Time</dt><dd>${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}</dd><dt>Destroyed</dt><dd>${s.kills}</dd><dt>Accuracy</dt><dd>${Math.round((100 * s.hits) / Math.max(1, s.shots))}%</dd><dt>Radar</dt><dd>${sim.goals.radar === 'done' ? 'Down' : 'Still turning'}</dd><dt>Lost</dt><dd>${s.deaths.length} helicopter${s.deaths.length === 1 ? '' : 's'}</dd></dl>`;
  show('end');
}
/** The end of a zone: won, or out of helicopters. */
function ended(s: Save): void {
  const won = sim.over === 'won';
  const l = sim.jobs!.jobs;
  $('tag').textContent = won ? `${sim.zone.name} is ours` : 'All helicopters lost';
  const t = Math.round(s.time);
  const rows = [['Time', `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`], ['Jobs done', `${l.filter((j) => j.state === 'done').length} of ${l.length}`], ['Destroyed', s.kills], ['People home', l.reduce((a, j) => a + j.people.filter((p) => p.state === 'home').length, 0)], ['Helicopters lost', s.crashes], ['Civilians hit', s.civilians]];
  const dl = document.createElement('dl');
  for (const [k, v] of rows) for (const [tag, words] of [['dt', k], ['dd', v]] as const) dl.append(Object.assign(document.createElement(tag), { textContent: String(words) }));
  dl.style.display = 'grid';
  const p = document.createElement('p');
  p.textContent = won ? `Your $${s.cash} and every upgrade go with you to ${zoneId === 'coast' ? `${ZONES.canyon.name}, or to another map` : 'every other map'}. More war zones are being built.` : 'The zone starts over on the same map. You keep your upgrades, but not the money earned here.';
  $('result').replaceChildren(dl, p);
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
  s.pal = $('pal').textContent = pal;
  return s;
}
function begin(zone: Zone): Sim {
  settled = false;
  if (zone.mission) return crewed(new Sim(zone, PLAIN));
  if (!save) return crewed(new Sim(zone, EXPLORE));
  return crewed(new Sim(zone, gear(save.slots, save.ups), save));
}
function restart(): void {
  sim = begin(sim.zone);
  view.reset(sim);
  hud.reset();
  options();
  title();
}
function title(): void {
  const { zone } = sim;
  const towns = zone.sites.filter((s) => s.kind === 'town').length;
  $('tag').textContent = zone.mission ? 'The step 1 mission' : `${zone.name}, ${towns} towns, ${zone.sites.filter((s) => s.kind === 'checkpoint').length} checkpoints`;
  $('job').textContent = save && !zone.mission ? (save.time ? `Welcome back. ${save.lives} helicopters, $${save.cash}.` : 'Finish four main jobs in any order and the last target opens. You have three helicopters.') : zone.mission ? 'Destroy the command post and winch up two downed airmen. Take out the radar first and the missiles go half blind.' : 'Their targets lean on each other: break one and another gets weaker. Pick a spot on the map to jump there.';
}
const showMap = () => {
  bigMap($<HTMLCanvasElement>('big'), chart, sim);
  partList($('parts'), sim);
  jobList($('jobs'), sim, showMap);
  if (sim.jobs && save) hangar($('hangar'), sim, save, refitted);
};
function refitted(): void {
  view.dress(sim);
  if (sim.jobs!.settled) keepGame(sim.jobs!.store());
  hangar($('hangar'), sim, save!, refitted);
}
const TABS = { jobs: 'tabJobs', hangar: 'tabHangar', parts: 'tabParts', keys: 'tabKeys' } as const;
function tab(to: keyof typeof TABS): void {
  for (const [panel, id] of Object.entries(TABS)) {
    $(panel).hidden = panel !== to;
    $(id).ariaSelected = String(panel === to);
  }
  // The refit page needs the whole card
  document.querySelector('.paper')!.classList.toggle('bay', to === 'hangar');
}
/** Other maps with a campaign under way. */
function saves(): void {
  const l = readAll(localStorage).filter((q) => q.seed !== save?.seed || q.zone !== zoneId);
  const s = $<HTMLSelectElement>('saves');
  s.replaceChildren(new Option('Choose a map', ''), ...l.map((q) => new Option(`${ZONES[q.zone].name} ${q.seed}: ${q.jobs.filter((j) => j.state === 'done').length} jobs done`, `${q.zone} ${q.seed}`)));
  $('old').hidden = l.length < 1 || sim.zone.mission || $<HTMLInputElement>('free').checked;
}

let zoneId: ZoneId = ((query.get('zone') ?? saved.zone ?? '') in ZONES ? (query.get('zone') ?? saved.zone) : 'coast') as ZoneId;
/** Pick a war zone. They are all open. */
function zones(): void {
  $('zones').replaceChildren(...(Object.keys(ZONES) as ZoneId[]).map((id) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.ariaChecked = String(id === zoneId);
    b.append(ZONES[id].name, Object.assign(document.createElement('span'), { textContent: ZONES[id].hard }));
    b.onclick = () => {
      if (id === zoneId || $<HTMLButtonElement>('go').disabled) return;
      zoneId = id;
      zones();
      void enter($<HTMLInputElement>('seed').value.trim() || anySeed());
    };
    return b;
  }));
}
/** Asks for a map. A second request replaces the first. */
let worker: Worker | null = null;
function makeZone(seed: number): Promise<Zone> {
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
async function enter(words: string): Promise<void> {
  const b = $<HTMLButtonElement>('go');
  $('wait').hidden = false;
  $('wait').textContent = 'Making the map';
  b.disabled = true;
  try {
    const t = performance.now();
    const mission = query.has('proof');
    const zone = mission ? (await import('./proof')).proof() : await makeZone(seedFrom(words));
    // Any zone by night, until the oil fields are there
    if (query.has('night')) zone.night = true;
    if (zone.night && !zone.props.lamp_post) lampPosts(zone);
    document.body.classList.toggle('night', !!zone.night);
    took = performance.now() - t;
    save = mission || $<HTMLInputElement>('free').checked ? null : openSave(localStorage, zoneId, words);
    sim = begin(zone);
    if (!view.fx) await view.load(sim, phone);
    else view.enter(sim);
    view.fx.landed = (x, z) => sound.shell(flat({ x, z }, sim.me), (x - sim.me.x) / 90);
    chart = drawMap(sim.land, zone.mission ? 1 : 2);
    hud ??= new Hud(view, () => sound.crackle());
    hud.reset(chart);
    started = false;
    $('again').hidden = true;
    options();
    title();
    if (!mission) {
      $<HTMLInputElement>('seed').value = words;
      query.set('seed', words);
      query.set('zone', zoneId);
      history.replaceState(null, '', `?${query}`);
      keep();
    }
    modes();
    $('wait').hidden = true;
    showMap();
    b.disabled = false;
    b.textContent = 'Fly';
    b.focus({ preventScroll: true });
    $('side').scrollTop = 0;
    tick(0.001);
  } catch (e) {
    $('wait').textContent = 'That map could not be made. Try another.';
    console.error(e);
  }
}
let took = 0;
const anySeed = () => String(1 + Math.floor(Math.random() * 99999));
function go(): void {
  sound.start();
  if (sim.over) restart();
  playing = started = true;
  input.live = true;
  slow = 1;
  $('card').hidden = true;
  $('hud').hidden = false;
  document.body.classList.add('flying');
  ($('go') as HTMLButtonElement).blur();
}

$('go').onclick = go;
for (const [panel, id] of Object.entries(TABS)) $(id).onclick = () => tab(panel as keyof typeof TABS);
/** Campaign, free flight and the old mission show different things on the card. */
function modes(): void {
  const { mission } = sim.zone;
  $('zones').hidden = $('seeds').hidden = $('tabs').hidden = $('free').parentElement!.hidden = mission;
  $('quiet').parentElement!.hidden = mission || !!save;
  $('tabJobs').hidden = $('tabHangar').hidden = !save;
  tab(mission ? 'keys' : save ? 'jobs' : 'parts');
  saves();
}
$('free').onchange = () => {
  keep();
  void enter($<HTMLInputElement>('seed').value.trim() || anySeed());
};
$('saves').onchange = () => {
  const s = $<HTMLSelectElement>('saves').value;
  if (!s) return;
  // The map's name may have spaces in it, the zone's doesn't
  zoneId = s.slice(0, s.indexOf(' ')) as ZoneId;
  zones();
  void enter(s.slice(s.indexOf(' ') + 1));
};
$('refit').onclick = () => {
  show('pause');
  tab('hangar');
};
let sure = 0;
$('again').onclick = () => {
  // Throwing away a campaign takes two presses
  if (save && performance.now() - sure > 4000) {
    sure = performance.now();
    $('again').textContent = 'Sure? This zone starts over';
    return;
  }
  sure = 0;
  if (save) {
    save = again(sim.jobs!.store());
    keepGame(save);
  }
  restart();
  go();
};
$('menu').onclick = $('map').onclick = () => show('pause');
$('seeds').onsubmit = (e) => {
  e.preventDefault();
  void enter($<HTMLInputElement>('seed').value.trim() || anySeed());
};
$('dice').onclick = () => void enter(anySeed());
$('big').onclick = (e) => {
  if (!sim || $<HTMLButtonElement>('go').disabled || sim.zone.mission || sim.over) return;
  const r = $('big').getBoundingClientRect();
  const at = (v: number) => (v * 2 - 1) * sim.land.half;
  if (sim.jobs) {
    // The nearest job becomes the one the arrow points to
    const p = { x: at((e.clientX - r.x) / r.width), z: at((e.clientY - r.y) / r.height) };
    const j = sim.jobs.jobs.filter((q) => q.state === 'open').sort((a, b) => flat(a.spot, p) - flat(b.spot, p))[0];
    if (j) sim.jobs.track(j.id);
    tab('jobs');
    showMap();
    return;
  }
  sim.jump({ x: at((e.clientX - r.x) / r.width), z: at((e.clientY - r.y) / r.height) });
  view.moved(sim);
  go();
};
// Inside the arcade the game fills the window and has to offer the way out itself
$('exit').hidden = parent === window;
$('exit').onclick = () => parent.postMessage('nb:exit', location.origin);
addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement && e.target.type === 'text') return;
  if (e.code === 'Escape' || e.code === 'KeyP' || e.code === 'KeyM') playing ? show('pause') : started && !sim.over && go();
  else if (e.code === 'KeyR' && playing && !$('refit').hidden) $('refit').click();
  // The arcade's made-up presses don't click a focused button by themselves
  else if (!playing && !e.isTrusted && (e.code === 'Enter' || e.code === 'Space')) (document.activeElement as HTMLElement)?.click?.();
});
addEventListener('pointermove', (e) => $('pad').classList.toggle('mouse', e.pointerType === 'mouse'));
addEventListener('pointerdown', (e) => {
  document.body.classList.toggle('touch', e.pointerType !== 'mouse');
}, true);
document.addEventListener('visibilitychange', () => {
  if (document.hidden && playing) show('pause');
  sound.hush(document.hidden);
});
addEventListener('resize', () => {
  view.size();
  // The map isn't there yet while the game loads
  if (sim && chart && !$('card').hidden) showMap();
});
document.addEventListener('gesturestart', (e) => e.preventDefault());

const keep = () => localStorage.setItem(KEY, JSON.stringify({ soft: $<HTMLInputElement>('soft').checked, rate: $<HTMLInputElement>('rate').checked, vol: +$<HTMLInputElement>('vol').value, music: +$<HTMLInputElement>('music').value, quiet: $<HTMLInputElement>('quiet').checked, free: $<HTMLInputElement>('free').checked, seed: $<HTMLInputElement>('seed').value, zone: zoneId }));
function options(): void {
  if (sim) sim.peace = !sim.zone.mission && !save && $<HTMLInputElement>('quiet').checked;
  view.calm = $<HTMLInputElement>('soft').checked;
  document.body.classList.toggle('soft', view.calm);
  $('fps').hidden = !$<HTMLInputElement>('rate').checked;
  sound.setVolume(+$<HTMLInputElement>('vol').value, +$<HTMLInputElement>('music').value);
}
$<HTMLInputElement>('soft').checked = saved.soft ?? matchMedia('(prefers-reduced-motion: reduce)').matches;
$<HTMLInputElement>('rate').checked = saved.rate ?? false;
$<HTMLInputElement>('quiet').checked = saved.quiet ?? false;
$<HTMLInputElement>('free').checked = saved.free ?? false;
$<HTMLInputElement>('vol').value = String(clamp(saved.vol ?? 0.8));
$<HTMLInputElement>('music').value = String(clamp(saved.music ?? 0.5));
for (const id of ['soft', 'rate', 'vol', 'music', 'quiet']) $(id).oninput = () => (options(), keep());

options();
zones();
void enter(query.get('seed') || saved.seed || anySeed()).then(() => {
  if (test) Object.assign(window, { game: { get sim() { return sim; }, get took() { return took; }, get save() { return save; }, get chart() { return chart; }, view, input, tick, go, react, sound, enter } });
  else requestAnimationFrame(frame);
});
