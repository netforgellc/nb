import { drawMap } from './ground';
import { Hud } from './hud';
import { Controls } from './input';
import { IDLE, Sim, STEP, type Command, type Happening } from './sim';
import { Sound } from './sound';
import './style.css';
import { clamp, flat, type Point } from './util';
import { View } from './view';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const KEY = 'apache-thunder.next';
const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as { soft?: boolean; rate?: boolean; vol?: number };
const phone = matchMedia('(pointer: coarse)').matches;

const view = new View($('view'));
const sound = new Sound();
const input = new Controls($('pad'), { fly: $('fly'), aim: $('aim'), rocket: $('rocket') });
let sim = new Sim();
let hud: Hud;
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
    else sound.rocket(at.far, at.pan);
  } else if (e.k === 'ouch') {
    hud.ouch(e.harm, e.x, e.z);
    sound.hit(e.harm);
  } else if (e.k === 'say') hud.say(e.words, e.keep, e.now);
  else if (e.k === 'aboard' || e.k === 'home') sound.ping(true);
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
      under = sim.land.hit(r.from, r.way);
    } else under = null;
    while (bank >= STEP) {
      command = sim.over ? IDLE : input.read(under);
      sim.step(command);
      view.stepped(sim);
      bank -= STEP;
      for (const e of sim.events.splice(0)) react(e);
    }
  }
  view.draw(sim, playing ? dt * slow : 0, bank / STEP, playing ? under : null);
  if (playing) hud.draw(sim, dt, input.touch, input.mouse);
  const m = sim.me;
  const sam = sim.foes.find((f) => f.kind === 'sam')!;
  sound.steady({
    on: playing && m.state !== 'gone' ? (m.state === 'parked' ? 0.5 : 1) : 0, speed: Math.hypot(m.vx, m.vz), push: Math.hypot(command.x, command.z), lock: playing && sam.alive ? sam.lock : 0,
    chased: playing && m.state === 'flying' && sim.shots.some((s) => s.kind === 'sam'), winch: playing && m.cable > 0.02 && (m.cable < 0.97 || sim.crew.some((a) => a.state === 'lift')), hp: m.hp,
  });
}

function frame(now: number): void {
  requestAnimationFrame(frame);
  const gap = now - last;
  last = now;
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
  $('how').hidden = kind === 'end';
  $('result').hidden = kind !== 'end';
  $('go').textContent = kind === 'end' ? 'Play again' : 'Resume';
  $('go').focus();
}
function finish(): void {
  const s = sim.score;
  const won = sim.over === 'won';
  $('tag').textContent = won ? (sim.goals.crew === 'done' ? 'Mission complete' : 'Command post destroyed, but the airmen were lost') : 'All three helicopters lost';
  const t = Math.round(sim.t);
  $('result').innerHTML = `<dl style="display:grid"><dt>Time</dt><dd>${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}</dd><dt>Destroyed</dt><dd>${s.kills}</dd><dt>Accuracy</dt><dd>${Math.round((100 * s.hits) / Math.max(1, s.shots))}%</dd><dt>Radar</dt><dd>${sim.goals.radar === 'done' ? 'Down' : 'Still turning'}</dd><dt>Lost</dt><dd>${s.deaths.length} helicopter${s.deaths.length === 1 ? '' : 's'}</dd></dl>`;
  show('end');
}
function restart(): void {
  sim = new Sim();
  view.reset(sim);
  hud.reset();
  $('tag').textContent = 'Step 1: one small piece of desert';
}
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
$('again').onclick = () => {
  restart();
  go();
};
$('menu').onclick = () => show('pause');
addEventListener('keydown', (e) => {
  if (e.code === 'Escape' || e.code === 'KeyP') playing ? show('pause') : started && !sim.over && go();
  // The arcade's made-up presses don't click a focused button by themselves
  else if (!playing && !e.isTrusted && (e.code === 'Enter' || e.code === 'Space')) (document.activeElement as HTMLElement)?.click?.();
});
addEventListener('pointermove', (e) => $('pad').classList.toggle('mouse', e.pointerType === 'mouse'));
addEventListener('pointerdown', (e) => {
  document.body.classList.toggle('touch', e.pointerType !== 'mouse');
}, true);
document.addEventListener('visibilitychange', () => document.hidden && playing && show('pause'));
addEventListener('resize', () => view.size());
document.addEventListener('gesturestart', (e) => e.preventDefault());

const keep = () => localStorage.setItem(KEY, JSON.stringify({ soft: $<HTMLInputElement>('soft').checked, rate: $<HTMLInputElement>('rate').checked, vol: +$<HTMLInputElement>('vol').value }));
function options(): void {
  view.calm = $<HTMLInputElement>('soft').checked;
  document.body.classList.toggle('soft', view.calm);
  $('fps').hidden = !$<HTMLInputElement>('rate').checked;
  sound.setVolume(+$<HTMLInputElement>('vol').value);
}
$<HTMLInputElement>('soft').checked = saved.soft ?? matchMedia('(prefers-reduced-motion: reduce)').matches;
$<HTMLInputElement>('rate').checked = saved.rate ?? false;
$<HTMLInputElement>('vol').value = String(clamp(saved.vol ?? 0.8));
for (const id of ['soft', 'rate', 'vol']) $(id).oninput = () => (options(), keep());

/** With ?test the page can be driven step by step, for pictures and checks on machines without a graphics card. */
const test = new URLSearchParams(location.search).has('test');
view.load(sim, phone).then(
  () => {
    hud = new Hud(view, drawMap(sim.land, 300));
    options();
    const b = $<HTMLButtonElement>('go');
    b.disabled = false;
    b.textContent = 'Start';
    b.focus();
    if (test) Object.assign(window, { game: { get sim() { return sim; }, view, input, tick, go, react, sound } });
    if (!test) requestAnimationFrame(frame);
    else tick(0.016);
  },
  (e: unknown) => {
    $('go').textContent = 'Could not load. Reload the page.';
    console.error(e);
  },
);
