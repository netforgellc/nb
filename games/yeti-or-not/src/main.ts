import './style.css';
import { Controls } from './input';
import { Sim, STEP, T, type Event, type Input } from './sim';
import { Sound } from './sound';
import { View } from './view';

const $ = <E extends HTMLElement>(q: string) => document.querySelector<E>(q)!;
const view = new View($('#view'));
const controls = new Controls($('#view'), [...document.querySelectorAll<HTMLElement>('.jump')]);
const sound = new Sound();

type Mode = 'ready' | 'play' | 'pause' | 'over';
let mode: Mode = 'ready';
let sim = new Sim(1);
let best = 0;
try {
  best = Number(localStorage.getItem('yeti-or-not.best')) || 0;
} catch {
  // Private browsing can forbid saving. The game works without it.
}
let overFor = 0;
let frames = 0;
let played = 0;
let sayUntil = 0;

function fresh(nearYeti = false): void {
  const seed = Math.floor(Math.random() * 2 ** 31);
  sim = new Sim(seed, nearYeti ? T.firstHunt - T.warn - 40 : 0);
  view.reset(sim);
}

function say(text: string, seconds = 1.6): void {
  $('#say').textContent = text;
  $('#say').classList.add('on');
  sayUntil = performance.now() + seconds * 1000;
}

function show(next: Mode): void {
  mode = next;
  controls.clear();
  $('#card').hidden = next === 'play';
  $('#hud').hidden = next === 'ready';
  if (next === 'play') return;
  const touch = controls.touch;
  $('#go').textContent = { ready: 'Start', pause: 'Resume', over: 'Again', play: '' }[next];
  $('h1').textContent = { ready: 'Yeti or Not', pause: 'Paused', over: 'He got you!', play: '' }[next];
  const fps = played > 3 ? ` Average ${Math.round(frames / played)} frames per second.` : '';
  $('#info').textContent =
    next === 'over'
      ? `Score ${sim.score}. You skied ${Math.floor(sim.y)} m and escaped ${sim.escapes === 1 ? 'once' : sim.escapes + ' times'}. Best ${best}.${fps}`
      : 'Test slope: simple shapes, placeholder sound.';
  const rows = touch
    ? [['Hold a side', 'Turn that way'], ['Swipe down, hold', 'Tuck and go faster'], ['Swipe up, hold', 'Brake'], ['Jump', 'Then hold a side to spin, or swipe to flip']]
    : [
        ['Mouse', 'Ski towards the pointer. Further down is faster, behind you brakes'],
        ['Click', 'Jump. In the air, hold it beside the skier to spin, above or below to flip'],
        ['Arrow keys', '← → turn, ↓ tuck, ↑ brake'],
        ['Space', 'Jump, then hold an arrow to spin or flip'],
      ];
  $('#how').replaceChildren(
    ...rows.flatMap(([a, b]) => {
      const k = document.createElement('b');
      const v = document.createElement('span');
      k.textContent = a;
      v.textContent = b;
      return [k, v];
    }),
  );
}

function go(nearYeti = false): void {
  sound.start();
  if (mode !== 'pause' || nearYeti) {
    fresh(nearYeti);
    frames = played = 0;
    $('#say').classList.remove('on');
  }
  show('play');
  (document.activeElement as HTMLElement | null)?.blur();
}

function react(e: Event): void {
  const snow = (n: number, power: number) => view.burst(sim.x, sim.y, 0, n, power);
  switch (e.type) {
    case 'ramp':
      return snow(8, 2);
    case 'land':
      snow(12, 2.5);
      sound.thump(0.35);
      if (e.points) say(`${e.trick} +${e.points}`);
      return;
    case 'wobble':
      sound.thump(0.4);
      return say('Wobble!', 0.9);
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
      return say('Something is following you…', 2.5);
    case 'hunt':
      sound.thump(1, 60);
      view.hit(0.8);
      return say('YETI! Tuck!', 2);
    case 'stagger':
      view.burst(sim.yeti.x, sim.yeti.y, 1, 20, 5);
      sound.thump(0.7, 100);
      return say('He hit something!', 1);
    case 'escape':
      return say(`Escaped! +${1000 * sim.escapes}`, 2.5);
    case 'caught':
      snow(40, 6);
      sound.thump(1, 60);
      view.hit(1);
      overFor = 0;
      if (sim.score > best) {
        best = sim.score;
        try {
          localStorage.setItem('yeti-or-not.best', String(best));
        } catch {
          // See above.
        }
      }
  }
}

/** Ski towards the mouse. Far down the screen tucks, behind the skier brakes. Hold a button in the air for tricks. */
function steer(): Partial<Input> {
  const m = controls.mouse;
  if (!m.on || controls.touch) return {};
  const me = view.project(sim.x, sim.y, sim.z);
  const dx = m.x - me.x;
  const dy = m.y - me.y;
  if (sim.state === 'air') {
    if (!m.held || !m.inAir) return {};
    return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? { right: true } : { left: true }) : dy > 0 ? { tuck: true } : { brake: true };
  }
  const to = view.ground(m.x, m.y);
  const x = to.x - sim.x;
  const y = to.y - sim.y;
  if (y < -1) return { brake: true, aim: Math.abs(x) < 2 ? 0 : Math.sign(x) * T.maxHeading };
  return { aim: Math.hypot(x, y) < 1.5 ? 0 : Math.atan2(x, Math.max(y, 0.01)), tuck: dy > (innerHeight - me.y) * 0.5 };
}

function tick(seconds: number): void {
  controls.flying = sim.state === 'air';
  const mouse = steer();
  $('#aim').classList.toggle('fast', !!mouse.tuck);
  for (let t = 0; t < seconds; t += STEP) {
    const i = controls.read(sim.state === 'down');
    // A trick must not carry on as a tuck or turn (or the other way round) if the skier lands or takes off mid-frame.
    sim.step((sim.state === 'air') === controls.flying ? { ...i, ...mouse, jump: i.jump } : i);
  }
  for (const e of sim.events.splice(0)) react(e);
}

function hud(): void {
  $('#score b').textContent = String(sim.score);
  $('#score small').textContent = `${Math.max(0, Math.floor(sim.y))} m · ${Math.round(sim.speed * 3.6)} km/h`;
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
    if (sim.state === 'caught' && (overFor += dt) > 1.4) show('over');
  }
  shownFrames++;
  if (now - shownAt > 500) {
    $('#fps').textContent = Math.round((shownFrames * 1000) / (now - shownAt)) + ' fps';
    shownAt = now;
    shownFrames = 0;
  }
  document.body.classList.toggle('touch', controls.touch);
  const pointing = mode === 'play' && controls.mouse.on && !controls.touch;
  document.body.classList.toggle('mouse', pointing);
  $('#aim').hidden = !pointing;
  $('#aim').style.transform = `translate(${controls.mouse.x}px, ${controls.mouse.y}px)`;
  view.draw(sim, mode === 'pause' ? 0 : dt);
  hud();
}

$('#go').onclick = () => go();
$('#near').onclick = () => go(true);
$('#menu').onclick = () => show('pause');
$('#mute').onclick = () => {
  sound.mute(!sound.muted);
  $('#mute').textContent = 'Sound: ' + (sound.muted ? 'off' : 'on');
  $('#mute').setAttribute('aria-pressed', String(sound.muted));
};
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

fresh();
show('ready');
requestAnimationFrame(frame);

// For automated checks: run the game forward without waiting for it.
Object.assign(window, { __yeti: { get sim() { return sim; }, get mode() { return mode; }, view, tick } });
