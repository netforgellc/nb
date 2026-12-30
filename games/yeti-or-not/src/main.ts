import './style.css';
import { fromHash, fromJumpHash, toHash, toJumpHash, type Challenge } from './challenge';
import { ENDINGS, type EndingName } from './endings';
import { Grip } from './grip';
import { Controls, way } from './input';
import { ice, ZONES, type Obstacle } from './mountain';
import { Sim, STEP, T, type Event, type Input } from './sim';
import { load, record, store, tally, Visits } from './save';
import { JUMPS, measure, Round, type Jump, type JumpEvent, type Marks, type Why } from './jump';
import { SHOW } from './arena';
import { JumpView } from './jumpview';
import { Room } from './room';
import { Sound } from './sound';
import { loadModels } from './models';
import { ITEMS, isOpen, needs, next, done, soFar, type Item } from './unlocks';
import { move } from './menu';
import { TrailMap } from './trailmap';
import type { Name } from './camp';
import { View } from './view';

const $ = <E extends HTMLElement>(q: string) => document.querySelector<E>(q)!;
try {
  // The signs are painted with it. Without it they fall back to another one.
  void document.fonts.load('400 40px Lilita').catch(() => {});
  await loadModels();
  await Promise.race([document.fonts.load('400 40px Lilita'), new Promise((done) => setTimeout(done, 2500))]).catch(() => {});
} catch (e) {
  $('#info').textContent = 'The game could not load. Check your connection, then reload the page.';
  throw e;
}
const view = new View($('#view'));
const grip = new Grip($('#view'), () => mode === 'play' && show('pause'));
const controls = new Controls($('#view'), $('.jump'), $('#stick'), grip);
const sound = new Sound();
const save = load();
const room = new Room(view.renderer, $('#room'), save, sound, () => store(save));
/** What has happened in this run, for the things it unlocks. */
let count = tally();
let visits = new Visits();
/** Where the next run starts, in metres: 0 unless a place was picked on the trail map. */
let from = 0;
const map = new TrailMap(view.renderer, $('#trail'), $('#down'), save, sound, {
  practice(metres) {
    from = metres;
    jump = null;
    fresh();
    mode = 'ready';
    go();
  },
  jump: () => leap(),
});

type Mode = 'ready' | 'play' | 'pause' | 'over';
let mode: Mode = 'ready';
let sim = new Sim(1);
/** The ski jump, while that is what is being played. Its scene is made the first time. */
let jump: Jump | null = null;
let hall: JumpView | null = null;
let round = new Round(1);
/** A friend's round at the ski jump: the same winds, and a score to beat. */
let dare: Challenge | null = null;
/** What could already be worn before this round. */
let had: Item[] = [];
/** The judges' marks for the last landing, and how many cards are up. */
let marks: Marks | null = null;
let turned = 0;
/** The mountain and score a friend sent, until a new mountain is asked for. */
let challenge: Challenge | null = null;
let beaten = false;
/** An old link that can't be played any more. The note on the START sign says so. */
let stale = false;
/** On the way to the ski jump by chairlift. */
let riding = false;
/** Trying out a place further down doesn't count towards the records. */
let practice = false;
let newBest = false;
let opened: Item[] = [];
let overFor = 0;
let lastEnding: EndingName | null = null;
let frames = 0;
let played = 0;
let sayUntil = 0;
/** Seconds the world stands still after a hard knock. */
let freeze = 0;

const number = (n: number) => Math.floor(n).toLocaleString('en');

function fresh(): void {
  const start = challenge ? 0 : from;
  practice = start > 0;
  sim = new Sim(challenge?.seed ?? Math.floor(Math.random() * 2 ** 32), start);
  beaten = false;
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

/** Hints on the trail signs, in the words of whatever is being used to play. */
function signs(): void {
  const hints = controls.touch
    ? ['Push the circle\nto steer', 'Push it down\nto go faster', 'Tap Jump!', 'In the air:\npush the circle\nfor tricks']
    : ['Ski towards\nthe mouse', 'Point far down\nto go faster', 'Click or Space\nto jump', 'In the air:\nhold an arrow\nfor tricks'];
  view.write([...(save.runs < 4 ? hints : hints.map(() => '')), 'DO NOT\nFEED THE YETI']);
}

// ---------- the lodge: menus ----------
const TITLES: Record<Mode, string> = { ready: 'Yeti or Not', pause: 'Paused', over: 'He got you!', play: '' };
type Page = 'main' | 'wardrobe' | 'map' | 'settings' | 'help';
let page: Page = 'main';

function rows(host: string, list: [string, string][]): void {
  $(host).replaceChildren(
    ...list.flatMap(([a, b]) => {
      const k = document.createElement('b');
      const v = document.createElement('span');
      k.textContent = a;
      v.textContent = b;
      return [k, v];
    }),
  );
}

/** Shows what belongs on the screen now: the start scene's buttons, a card, or the score. */
function layers(): void {
  const lodge = mode === 'ready' && page === 'main';
  $('#card').hidden = mode === 'play' || lodge || page === 'wardrobe' || page === 'map';
  $('#hud').classList.toggle('still', mode === 'pause');
  $('#camp').hidden = !lodge || riding;
  $('#hud').hidden = mode === 'ready' || mode === 'over' || page === 'wardrobe' || page === 'map';
}

/** Paints the signs by the lodge. */
function paintSigns(): void {
  const on = dare ? 'jump' : 'start';
  const note = challenge || dare ? 'A friend dares you!\n✕ Forget it' : stale ? 'That challenge is from\nan older version. Sorry!\n✕ OK' : '';
  view.camp.write({ start: challenge ? `BEAT\n${number(challenge.score)}` : 'START', jump: dare ? `BEAT\n${number(dare.score)}` : 'SKI\nJUMP', best: save.best ? `BEST ${number(save.best)}` : '', note, on });
  $('#start').textContent = challenge ? `Start. Beat ${number(challenge.score)}` : 'Start';
  $('#sjump').textContent = dare ? `Ski jump. Beat ${number(dare.score)}` : 'Ski jump';
  $('#note').textContent = stale ? 'That challenge was made for an older version, so it can’t be played any more. OK' : 'Forget the challenge';
}
/** Lays the buttons of the start scene over the real things. */
function placeSpots(): void {
  const at = view.spots();
  for (const b of document.querySelectorAll<HTMLElement>('[data-spot]')) {
    const name = b.dataset.spot as Name;
    b.hidden = name === 'note' && !view.camp.noted;
    const [x, y, w, h] = at[name];
    b.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    b.style.width = `${w.toFixed(1)}px`;
    b.style.height = `${h.toFixed(1)}px`;
  }
}

function open(to: Page): void {
  if (page === 'wardrobe' && to !== 'wardrobe') {
    if (mode === 'ready') view.goOut(room.active ? 1 : undefined);
    room.leave();
    store(save);
    view.dress(save.wear);
    if (jump) hall!.wear(save.wear);
  }
  if (to === 'wardrobe' || to === 'map') $('#card').classList.remove('drop');
  if (page === 'map' && to !== 'map') map.leave(mode === 'ready' && to === 'main');
  page = to;
  layers();
  if (to === 'map') {
    return map.enter(view.porch, save.wear, mode === 'pause' ? 'Finish your run first, or go to the lodge.' : challenge || dare ? 'Forget the challenge first: tap the note by the lodge.' : '');
  }
  if (to === 'wardrobe') return mode === 'ready' ? view.goIn(() => room.enter()) : room.enter();
  for (const el of document.querySelectorAll<HTMLElement>('[data-page]')) el.hidden = el.dataset.page !== to;
  $('h1').textContent = to === 'main' ? (mode === 'over' && newBest ? 'New best!' : mode === 'over' && jump ? 'Round over' : TITLES[mode]) : { settings: 'Settings', help: 'How to play' }[to];
  if (to === 'help')
    rows('#how', jump ? jumpHelp() : controls.touch
      ? [
          ['Left circle', 'Ski the way you push it. Down is faster, up brakes'],
          ['In the air', 'Push the circle again: sideways to spin, up or down to flip'],
          ['Jump', 'Hold it again in the air to grab. Let go before you land'],
          ['Crashed?', 'Tap fast to get up sooner'],
          ['The yeti', 'Tuck, jump and lead him into trees. Reach the gate and you are safe'],
        ]
      : [
          ['Mouse', 'Ski towards the pointer. Further down is faster, behind you brakes'],
          ['Click', 'Jump. In the air, hold it beside the skier to spin, above or below to flip'],
          ['Right button', 'Grab in the air. Let go before you land'],
          ['Arrow keys', '← → turn, ↓ tuck, ↑ brake'],
          ['Space', 'Jump, then hold an arrow to spin or flip, or Space again to grab'],
          ['The yeti', 'Tuck, jump and lead him into trees. Reach the gate and you are safe'],
        ]);
}

/** The board comes down again each time: on ropes in a pause, on posts after a run. */
function drop(to: Mode): void {
  const board = $('#card');
  board.dataset.mode = to;
  board.classList.remove('drop');
  void board.offsetWidth; // so that it starts from the beginning
  if (to !== 'pause' && to !== 'over') return;
  board.classList.add('drop');
  // Once is enough: otherwise it falls again after every visit to the wardrobe or the map
  board.addEventListener('animationend', () => board.classList.remove('drop'), { once: true });
  sound.thump(to === 'over' ? 0.7 : 0.25, to === 'over' ? 110 : 260, 0.3);
}

function show(to: Mode): void {
  if (page !== 'main') open('main');
  mode = to;
  controls.clear();
  controls.live = to === 'play';
  riding = false;
  view.title = to === 'ready';
  view.results = to === 'over' && !jump;
  layers();
  drop(to);
  if (to === 'play') return map.active ? map.leave(false) : undefined;
  if (to === 'ready') paintSigns();
  $('#go').hidden = false;
  $('#go').textContent = { ready: 'Start', pause: 'Resume', over: 'Again', play: '' }[to];
  $('#result').hidden = to !== 'over';
  for (const q of ['#card [data-page=main] [data-open=settings]', '#card [data-page=main] [data-open=help]']) $(q).hidden = to === 'over'; // they are at the lodge
  $('#leap').hidden = to !== 'over' || !!jump;
  $('#share').hidden = to !== 'over' || (jump ? !round.best : practice);
  $('#link').hidden = true;
  $('#other').hidden = (!challenge && !dare) || to === 'pause' || (!!jump && !dare);
  $('#other').textContent = dare ? 'Forget the challenge' : 'New mountain';
  $('#towardsbar').hidden = $('#towards').hidden = to !== 'over' || !next(save) || !!jump;
  const speed = save.fps && played > 3 ? ` Average ${Math.round(frames / played)} frames per second.` : '';
  let info = '';
  let big = '';
  if (to === 'over' && jump) {
    const top = round.done.findIndex((d) => d.score === round.best);
    big = number(round.best);
    info = `Best of ${JUMPS} jumps. Your record is ${number(save.jumpBest)}.`;
    if (dare) info = round.best > dare.score ? `You beat the challenge of ${number(dare.score)}!` : round.best === dare.score ? 'You tied the challenge exactly!' : `${number(dare.score - round.best)} short of the challenge.`;
    if (opened.length) info = `Unlocked: ${opened.map((i) => i.name).join(', ')}! ${info}`;
    rows('#result', round.done.map((d, i) => [`Jump ${i + 1}${i === top ? ' ★' : ''}`, d.crashed ? `${number(d.score)}. Crashed, bounced ${d.bounced} m` : `${number(d.score)}. ${d.metres} m, ${d.names.join(' + ') || 'no tricks'}`]));
  } else if (to === 'over') {
    big = number(sim.score);
    info = challenge ? (sim.score > challenge.score ? `You beat the challenge of ${number(challenge.score)}!` : `${number(challenge.score - sim.score + 1)} more would have beaten the challenge.`) : practice ? 'Practice, so this run isn’t saved.' : '';
    if (opened.length) info = `Unlocked: ${opened.map((i) => i.name).join(', ')}! It’s waiting in the wardrobe. ${info}`;
    rows('#result', [
      ['Reached', ZONES[sim.level % 4] + (sim.level > 3 ? `, lap ${Math.floor(sim.level / 4) + 1}` : '')],
      ['Distance', number(sim.y)],
      ['Tricks', `${number(sim.won.tricks)}${sim.bestCombo > 1 ? ` (×${sim.bestCombo})` : ''}`],
      ['Near misses', number(sim.won.near)],
      ...(sim.won.falls ? [['Crash flights', number(sim.won.falls)] as [string, string]] : []),
      ['Yeti escapes', number(sim.won.yeti)],
      ...(newBest ? [] : [['Best score', number(save.best)] as [string, string]]),
    ]);
    const item = next(save);
    if (item) {
      $('#towards').textContent = `Next: ${item.name}. ${needs(item)} (${soFar(item, save)})`;
      $('#towardsbar i').style.transform = `scaleX(${done(item, save)})`;
    }
  }
  $('#result').classList.toggle('two', !jump);
  $('#big').textContent = big;
  $('#big').hidden = !big;
  $('#info').textContent = info + speed;
  open('main');
}

function go(): void {
  sound.start();
  if (jump && mode === 'over') return leap();
  if (mode !== 'pause') {
    if (mode === 'over') fresh();
    signs();
    frames = played = 0;
    $('#say').classList.remove('on');
    newBest = false;
    opened = [];
    lastEnding = null;
    count = tally();
    visits = new Visits(sim.y, sim.score);
    if (challenge) say(`Beat ${number(challenge.score)}!`, 2.5);
  }
  show('play');
  (document.activeElement as HTMLElement | null)?.blur();
}

/** From the sign by the lodge: the chairlift takes you there. */
function toJump(): void {
  sound.start();
  if (riding) return;
  riding = true;
  layers();
  sound.play('bells', 0.25, 1.2, 0.1);
  view.takeChair(() => {
    leap();
    hall!.arrive();
  });
}

// ---------- the ski jump ----------
const jumpHelp = (): [string, string][] =>
  controls.touch
    ? [
        ['On the ramp', 'Hold the circle down to go faster, and a little to the side to keep your balance'],
        ['Jump', 'Hold it from the yellow arrows to load your legs. Let go on the green table'],
        ['In the air', 'Push the circle: sideways to spin, up or down to flip'],
        ['Grabs', 'Hold Grab and push the circle. Four ways, four grabs'],
        ['Superman', 'Tap Grab twice and hold. You glide further, but let go in good time'],
        ['Score', 'Tricks times distance, and the judges like variety. Your best jump of three counts'],
      ]
    : [
        ['On the ramp', '↓ goes faster, ← → keep your balance. Or point below the skier, and to the side'],
        ['Jump', 'Hold Space or the mouse button from the yellow arrows to load your legs. Let go on the green table'],
        ['In the air', 'Arrow keys: ← → spin, ↑ ↓ flip. Or hold the mouse button beside, above or below'],
        ['Grabs', 'Hold Space or the right button and push a way. Four ways, four grabs'],
        ['Superman', 'Tap Space or the right button twice and hold. You glide further, but let go in good time'],
        ['Score', 'Tricks times distance, and the judges like variety. Your best jump of three counts'],
      ];

function leap(): void {
  sound.start();
  newBest = false;
  round = new Round(dare?.seed ?? Math.floor(Math.random() * 2 ** 32));
  had = ITEMS.filter((i) => isOpen(i, save));
  if (!hall) {
    hall = new JumpView(view.renderer);
    hall.arena.onBang = () => {
      sound.thump(0.45, 60);
      sound.thump(0.12, 900);
    };
  }
  hall.steady = view.steady;
  hall.wear(save.wear);
  again();
  show('play');
  (document.activeElement as HTMLElement | null)?.blur();
}
/** To the top of the ramp, for the jump that is next. */
function again(): void {
  marks = null;
  jump = round.jump;
  hall!.reset(jump);
  const n = round.done.length + 1;
  say(`${n === 1 && dare ? `Beat ${number(dare.score)}! ` : ''}${n === JUMPS ? 'Last jump' : `Jump ${n} of ${JUMPS}`}\n${controls.touch ? 'Tap Jump to go' : 'Space or click to go'}`, 60);
}
/** Which way the wind blows, seen from the top. */
const windy = (w: number) => (w ? `Wind ${Math.abs(w)} ${w > 0 ? 'behind you ▲' : 'against you ▼'}` : 'No wind');

/** Counts the jump and hands it to the judges. */
function score(j: Jump): void {
  marks = round.mark();
  turned = 0;
  const { score: got, metres } = round.done.at(-1)!;
  save.jumpFar = Math.max(save.jumpFar, metres);
  save.glide += Math.round(j.glided); // only counts if you land it
  const best = got > save.jumpBest;
  if (best) {
    save.jumpBest = got;
    newBest = true;
  }
  store(save);
  hall!.mark(marks, best);
  hall!.arena.buzz = j.rough ? 0.7 : 1;
  if (j.rough) sound.play('gasp', 0.5);
  sound.play('cheer', j.rough ? 0.2 : Math.min(0.55, 0.25 + j.tricks.points / 2500), 1, j.rough ? 0.9 : 0.15);
  sound.play('bells', 0.3, 1, 0.3);
  say(`${jumpLines(j)}${number(j.base)} points`, 60);
}
const jumpLines = (j: Jump) => `${j.rough ? 'Wobble! ' : ''}${j.metres} m\n${j.tricks.names.join(' + ') || 'No tricks'}\n`;
/** The cards go up one after the other. The yeti takes his time. */
function turnCards(j: Jump): void {
  if (!marks || turned > 2 || hall!.judging < SHOW.cards[turned]) return;
  turned++;
  sound.thump(0.25, 240);
  if (turned < 3) return;
  const { score: got } = round.done.at(-1)!;
  const best = got === save.jumpBest;
  sound.play(marks.perfect ? 'far' : 'grumble', 0.5, marks.perfect ? 1.6 : 0.8);
  if (marks.perfect || best) {
    hall!.arena.buzz = 1;
    sound.play('cheer', 0.55, 1.03, 0.2);
    sound.play('bells', 0.35, 1.05, 0.5);
  }
  if (best) sound.chime();
  say(`${jumpLines(j)}Judges ${marks.cards.join(' + ')}\n${number(got)} points${best ? ', new best!' : ''}`, 60);
}
/** On to the next jump, or the results after the last. */
function onward(): void {
  const j = jump!;
  j.finish(); // skipping a crash doesn't cost you the bounces
  for (const e of j.events.splice(0)) reactJump(e, j);
  if (round.next()) return again();
  save.rounds++;
  store(save);
  opened = ITEMS.filter((i) => isOpen(i, save) && !had.includes(i));
  show('over');
}

/** The first few rounds get told when to do what. */
const learning = () => save.rounds < 3;
const TAKEOFF: Record<Why, string> = {
  perfect: 'Perfect!', good: 'Good jump', none: 'Forgot to jump!', late: 'Too late!', early: 'Too early!', weak: 'Load your legs longer!', tired: 'Held too long: tired legs!', lean: 'Off balance!',
};
function reactJump(e: JumpEvent, j: Jump): void {
  switch (e.type) {
    case 'go':
      return say(`${controls.touch ? 'Circle down' : controls.mouse.on ? 'Point down' : 'Hold ↓'}, and stay in the track`, learning() ? 3.5 : 1.8);
    case 'curve':
      return learning() ? say(`Hold ${controls.touch ? 'Jump' : controls.mouse.on ? 'the button' : 'Space'}!`, 1.6) : undefined;
    case 'table':
      return learning() ? say('Let go!', 0.5) : undefined;
    case 'off':
      hall!.burst(j, 14, 3);
      sound.thump(0.4 + e.how * 0.5, 100);
      if (e.why === 'perfect') {
        sound.chime([12, 19]);
        sound.play('cheer', 0.14);
      }
      hall!.arena.buzz = Math.max(hall!.arena.buzz, 0.3 + e.how * 0.35);
      return say(TAKEOFF[e.why], 1.1);
    case 'tip':
      return say(`${TAKEOFF[j.why === 'good' ? 'lean' : j.why]}\n${e.turn > 0 ? '◀ Push left!' : 'Push right! ▶'}`, 20);
    case 'steady':
      sayUntil = 0;
      return sound.chime([16]);
    case 'did':
      sound.chime([24]);
      return say(e.trick + '!', 0.9);
    case 'land':
      hall!.burst(j, 40, 5);
      sound.thump(0.7, 90);
      hall!.hit(0.4);
      return score(j);
    case 'wobble':
      hall!.burst(j, 40, 6);
      sound.thump(0.8, 80);
      hall!.hit(0.6);
      return score(j);
    case 'crash':
      hall!.burst(j, 60, 8);
      sound.thump(1, 60);
      hall!.hit(1);
      hall!.arena.buzz = 0.6;
      sound.play('gasp', 0.6);
      save.spills++;
      return say(`Crash at ${e.metres} m!`, 2);
    case 'rest': {
      round.mark();
      save.jumpBest = Math.max(save.jumpBest, j.base);
      store(save);
      hall!.arena.buzz = 0.9;
      sound.play('cheer', 0.3);
      return say(`Bounced ${e.bounced} m!\n${j.base} points`, 60);
    }
  }
}

const clampOne = (v: number) => Math.max(-1, Math.min(1, v));
function steerJump(j: Jump): Partial<Input> {
  if (controls.touch) return controls.steer();
  const m = controls.mouse;
  if (!m.on) return {};
  if (j.state === 'gate') return {}; // only a click starts the run, not where the pointer happens to be
  const me = hall!.project(j);
  if (j.state === 'air') return m.held && m.inAir ? { [way(m.x - me.x, m.y - me.y)]: true } : {};
  // Keep the pointer over the skier to stand straight, and move it to the side to lean that way.
  const aim = (m.x - me.x) / (innerWidth * 0.14);
  return { tuck: m.y > me.y, aim: Math.abs(aim) < 0.15 ? 0 : clampOne(aim) };
}
function tickJump(seconds: number): void {
  const j = jump!;
  controls.fly(j.state === 'air');
  const push = steerJump(j);
  for (const q of ['#aim', '#stick']) $(q).classList.toggle('fast', !!push.tuck && j.state === 'run');
  for (let t = 0; t < seconds; t += STEP) {
    const i = controls.read();
    // Once you are down, a press goes straight back to the top.
    const over = j.state === 'done' || ((j.state === 'land' || j.state === 'down') && j.since > 1.2);
    if (over && i.jump && !pressing) {
      pressing = true;
      return onward();
    }
    // The press that started this jump must be let go before it can start the run.
    if (!i.jump) pressing = false;
    if (pressing && j.state === 'gate') i.jump = i.tuck = false;
    j.step((j.state === 'air') === controls.flying ? { ...i, ...push, jump: i.jump, grab: i.grab } : i);
  }
  for (const e of j.events.splice(0)) reactJump(e, j);
  turnCards(j);
  // Somebody always has a cowbell.
  if (j.state !== 'done' && Math.random() < seconds * hall!.arena.buzz * 0.5) sound.play('bells', 0.08 + Math.random() * 0.12, 0.85 + Math.random() * 0.3);
}
let pressing = false;

function hudJump(j: Jump): void {
  const flying = j.state === 'air';
  const past = j.state === 'land' || j.state === 'down' || j.state === 'done';
  $('#score b').textContent = `${past ? j.metres : flying ? Math.round(measure(j.y)) : 0} m`;
  $('#score small').textContent = j.state === 'gate' ? windy(j.wind) : flying ? `${Math.round(j.above)} m up` : `${Math.round(j.speed * 3.6)} km/h`;
  $('#goal').hidden = !round.best && !dare;
  $('#goal').textContent = dare ? (round.best > dare.score ? 'Challenge beaten!' : `Beat ${number(dare.score)}`) : `Best this round ${number(round.best)}`;
  const at = past ? j.metres : flying ? Math.round(measure(j.y)) : 0;
  hall!.words = [
    `JUMP ${Math.min(JUMPS, round.done.length + (past && j.state !== 'down' ? 0 : 1))} OF ${JUMPS}`,
    at ? `${at} m` : j.state === 'gate' ? 'READY?' : `${Math.round(j.speed * 3.6)} km/h`,
    turned > 2 && marks ? `${number(round.done.at(-1)!.score)} POINTS${marks.perfect ? ' ★' : ''}` : j.state === 'down' ? 'OUCH!' : j.tricks.names.at(-1) ?? (round.best ? `BEST ${number(round.best)}` : 'GOOD LUCK'),
  ];
  const label = flying ? 'Grab' : j.state === 'gate' ? 'Go' : past ? 'Again' : j.loading ? 'Let go!' : 'Hold';
  if ($('.jump').textContent !== label) $('.jump').textContent = label;
  $('#combo').hidden = $('#him').hidden = true;
  $('#edge').style.opacity = '0';
  if (performance.now() > sayUntil) $('#say').classList.remove('on');
  sound.update({
    playing: mode === 'play',
    speed: flying ? 17 + Math.abs(j.vz) * 0.4 : j.speed,
    slide: j.state === 'run' || j.state === 'land' ? 1.5 : 0,
    ice: j.state === 'run' ? 0.7 : 0,
    near: 0,
    tune: 'calm',
    zone: 3,
    crowd: 0.05 + hall!.arena.buzz * 0.22,
  });
}

/** Back to the top, beside the lodge. A real run that ends here counts like any other. */
function home(): void {
  // Once he has you, the run has already been saved.
  if (mode === 'pause' && !jump && !practice && sim.y > 0 && sim.state !== 'caught') {
    visits.stop(sim.score);
    count.out = sim.escapes;
    record(save, { score: sim.score, metres: Math.floor(sim.y), combo: sim.bestCombo, escapes: sim.escapes }, count, visits);
    store(save);
  }
  jump = null;
  from = 0;
  fresh();
  show('ready');
}

async function share(): Promise<void> {
  const url = location.origin + location.pathname + (jump ? toJumpHash({ seed: round.seed, score: round.best }) : toHash({ seed: sim.mountain.seed, score: sim.score }));
  const text = jump ? `I scored ${number(round.best)} at the Yeti or Not ski jump. Same three winds, your turn:` : `I scored ${number(sim.score)} in Yeti or Not. Same mountain, your turn:`;
  try {
    if (navigator.share && controls.touch) return await navigator.share({ text, url });
    await navigator.clipboard.writeText(url);
    $('#share').textContent = 'Link copied!';
  } catch (e) {
    if ((e as Error).name === 'AbortError') return;
    // No permission, or not a secure page: show the link to copy by hand.
    const box = $<HTMLInputElement>('#link');
    box.hidden = false;
    box.value = url;
    box.select();
    $('#share').textContent = document.execCommand?.('copy') ? 'Link copied!' : 'Copy this link:';
  }
  setTimeout(() => ($('#share').textContent = 'Challenge a friend'), 2500);
}

function readLink(): void {
  const [c, d] = [fromHash(location.hash), fromJumpHash(location.hash)];
  challenge = c === 'old' ? null : c;
  dare = d === 'old' ? null : d;
  stale = c === 'old' || d === 'old';
  home();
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
    case 'twirl':
      if (e.hit.kind === 'tree') count.trees++;
      if (e.hit.kind === 'lamp') count.lamps++;
      collide(e.hit, sim.going, sim.speed * (0.6 + 0.8 * e.hard));
      sound.thump(0.4 + 0.5 * e.hard, 90);
      view.hit(0.3 + 0.5 * e.hard);
      if (e.hard > 0.3) freeze = 0.05;
      return say(e.turn > 0 ? '◀ Steer left!' : 'Steer right! ▶', e.time);
    case 'saved':
      count.saves++;
      sound.chime([12, 19]);
      return say('Saved it!', 1.1);
    case 'flew':
      count.flight = Math.max(count.flight, e.metres);
      snow(30, 5);
      sound.thump(0.8, 80);
      return say(`Flew ${e.metres} m! +${e.points}`, 1.8);
    case 'smack': {
      const near = 1 - Math.abs(e.knock.into.y - sim.y) / 40;
      return near > 0 ? collide(e.knock.into, e.knock.from, e.knock.power, near * 0.6) : undefined;
    }
    case 'crash':
      count.crashes++;
      snow(45, 6);
      sound.thump(1, 90);
      view.hit(0.7);
      if (e.knock && !e.knock.late) {
        if (e.knock.into.kind === 'tree') count.trees++;
        if (e.knock.into.kind === 'lamp') count.lamps++;
        collide(e.knock.into, e.knock.from, e.knock.power);
        if (e.knock.power > 12) {
          freeze = 0.075;
          sound.thump(1, 55);
          view.kick(e.knock.from, 0.9);
          view.hit(1);
        }
      }
      if (sim.yeti.state === 'hunt') say(controls.touch ? 'Tap fast to get up!' : 'Press fast to get up!', 1.2);
      return;
    case 'up':
      sayUntil = 0;
      return;
    case 'warn':
      sound.play('far', 0.55, 0.8);
      view.omen(sim);
      return say('Something is following you…', 2.5);
    case 'hunt':
      visits.hunt();
      sound.thump(1, 60);
      sound.roar(0.9);
      view.hit(0.8);
      return say('YETI! Tuck!', 2);
    case 'stagger':
      view.burst(sim.yeti.x, sim.yeti.y, 1, 20, 5);
      collide(e.knock.into, e.knock.from, 22, 0.6);
      sound.thump(0.7, 100);
      sound.play('grumble', 0.8, 0.8);
      return say('He hit something!', 1);
    case 'drop':
      return snow(10, 2);
    case 'bowled':
      return sound.thump(0.8, 90);
    case 'clip':
      if (e.hit.kind === 'sapling') {
        view.strike(e.hit, sim.going, sim.speed);
        sound.thump(0.5, 260);
        return nudge('Timber!');
      }
      view.smash(e.hit);
      if (e.hit.kind === 'snowman') count.snowmen++;
      sound.thump(0.4, 160);
      return nudge(e.hit.kind === 'snowman' ? 'Sorry, snowman!' : 'Clipped a flag');
    case 'bump':
      if (e.who === 'dog') sound.bark();
      return say(LINES[e.who][Math.floor(Math.random() * LINES[e.who].length)], 1.8);
    case 'gate':
      visits.gate(e.level, sim.score);
      sound.chime([12, 19, 24]);
      return say((sim.escapes && sim.yeti.state === 'sulk' && sim.y - sim.yeti.y < 60 ? 'Escaped! ' : '') + ZONES[e.level % 4], 2.8);
    case 'escape':
      visits.escape();
      sound.chime();
      sound.play('grumble', 0.7, 0.7, 0.8);
      return say(`Escaped! +${1000 * sim.escapes}`, 2.5);
    case 'caught': {
      snow(40, 6);
      sound.thump(1, 60);
      sound.roar(0.6);
      view.hit(1);
      overFor = 0;
      const all = Object.keys(ENDINGS) as EndingName[];
      lastEnding = all[Math.floor(Math.random() * all.length)];
      view.end(sim, lastEnding);
      if (practice) return;
      count.caught = 1;
      visits.caught(sim.score);
      count.out = sim.escapes;
      const had = ITEMS.filter((i) => isOpen(i, save));
      newBest = record(save, { score: sim.score, metres: Math.floor(sim.y), combo: sim.bestCombo, escapes: sim.escapes }, count, visits);
      opened = ITEMS.filter((i) => isOpen(i, save) && !had.includes(i));
      store(save);
    }
  }
}

/** Whatever was hit has something to say about it. */
function collide(o: Obstacle, way: number, power: number, loud = 1): void {
  view.strike(o, way, power);
  if (o.kind === 'lamp') sound.clang(loud);
  else if (loud < 1) sound.thump(loud, 100);
}

/** Ski towards the mouse. Far down the screen tucks, behind the skier brakes. Hold a button in the air for tricks. */
function steer(): Partial<Input> {
  const m = controls.mouse;
  if (controls.touch) return controls.steer();
  if (!m.on) return {};
  const at = view.seen(sim);
  const me = view.project(at.x, at.y, sim.z);
  const dx = m.x - me.x;
  const dy = m.y - me.y;
  if (sim.state === 'air') {
    if (!m.held || !m.inAir) return {};
    return { [way(dx, dy)]: true };
  }
  const to = view.ground(m.x, m.y);
  const x = to.x - at.x;
  const y = to.y - at.y;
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
  if (jump) return hudJump(jump);
  $('#score b').textContent = number(sim.score);
  $('#score small').textContent = `${Math.max(0, Math.floor(sim.y))} m · ${Math.round(sim.speed * 3.6)} km/h`;
  const goal = $('#goal');
  goal.hidden = !challenge;
  if (challenge) {
    goal.textContent = sim.score > challenge.score ? 'Challenge beaten!' : `Beat ${number(challenge.score)}`;
    if (!beaten && sim.score > challenge.score && mode === 'play') {
      beaten = true;
      say('You beat the challenge!', 2.5);
      sound.chime();
    }
  }
  const label = sim.state === 'air' ? 'Grab' : sim.state === 'down' ? 'Get up' : 'Jump';
  if ($('.jump').textContent !== label) $('.jump').textContent = label;
  $('#combo').hidden = sim.combo < 2;
  $('#combo b').textContent = '×' + sim.combo;
  $('#combo i').style.transform = `scaleX(${Math.max(0, sim.comboLeft / T.combo)})`;
  if (performance.now() > sayUntil) $('#say').classList.remove('on');
  const caught = sim.state === 'caught';
  const hunted = sim.yeti.state === 'hunt' && !caught;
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
  sound.update({
    playing: mode === 'play' && !caught,
    speed: sim.speed,
    slide: sim.state === 'ski' ? Math.abs(sim.heading - sim.going) * sim.speed : 0,
    ice: ice(sim.y),
    near: Math.max(near, sim.yeti.state === 'near' ? 0.08 : 0),
    tune: room.active || map.active ? 'calm' : hunted && mode === 'play' ? 'hunt' : sim.yeti.state === 'near' ? 'near' : 'calm',
    zone: room.active || map.active ? 0 : sim.level % 4,
  });
}

let last = performance.now();
let left = 0;
let shownAt = last;
let shownFrames = 0;
function frame(now: number): void {
  requestAnimationFrame(frame);
  const real = Math.max(0, (now - last) / 1000);
  last = now;
  grip.want(mode === 'play');
  const dt = Math.min(real, 0.05);
  if (jump && mode === 'play') {
    left += dt;
    const whole = Math.floor(left / STEP);
    left -= whole * STEP;
    tickJump((whole - 0.5) * STEP);
  } else if (mode === 'play') {
    frames++;
    played += real;
    if (sim.state === 'caught') {
      const { words, at } = ENDINGS[lastEnding!];
      if (overFor < at && overFor + dt >= at) say(words, 2.2);
      overFor += dt;
      // Any press skips the ending, but not in the first moment, when you are still trying to get away.
      if (view.ended || (overFor > 0.6 && Object.values(controls.read(true)).includes(true))) show('over');
    } else if (freeze > 0) freeze -= dt;
    else {
      left += dt;
      const whole = Math.floor(left / STEP);
      left -= whole * STEP;
      tick((whole - 0.5) * STEP);
    }
  }
  shownFrames++;
  if (now - shownAt > 500) {
    $('#fps').textContent = save.fps ? Math.round((shownFrames * 1000) / (now - shownAt)) + ' fps' : '';
    shownAt = now;
    shownFrames = 0;
  }
  document.body.classList.toggle('touch', controls.touch);
  document.body.classList.toggle('dark', !!jump || view.dark);
  const pointing = mode === 'play' && controls.mouse.on && !controls.touch;
  document.body.classList.toggle('mouse', pointing);
  $('#aim').hidden = !pointing;
  $('#aim').style.transform = `translate(${controls.mouse.x}px, ${controls.mouse.y}px)`;
  if (map.active) map.draw(dt);
  else if (room.active) room.draw(dt);
  else if (jump) hall!.draw(jump, mode === 'play' ? dt : 0);
  else view.draw(sim, mode === 'pause' || (freeze > 0 && mode === 'play') ? 0 : dt);
  $('#camp').classList.toggle('off', view.entering);
  if (!$('#camp').hidden) placeSpots();
  shine = page === 'wardrobe' && room.active ? Math.max(0, shine - dt / 0.45) : view.glare;
  $('#glare').style.opacity = String(shine);
  hud();
}
/** The light in the lodge door, as you step in and out. */
let shine = 0;

// ---------- settings ----------
function apply(): void {
  sound.volume(save.effects, save.music);
  view.steady = save.steady;
  if (hall) hall.steady = view.steady;
  controls.lefty = save.lefty;
  grip.set(save.hold);
  document.body.classList.toggle('big', save.big);
  document.body.classList.toggle('lefty', save.lefty);
}
for (const k of ['effects', 'music'] as const) {
  const slider = $<HTMLInputElement>('#' + k);
  slider.value = String(save[k]);
  slider.oninput = () => {
    save[k] = Number(slider.value);
    apply();
    store(save);
  };
  slider.onchange = () => k === 'effects' && sound.bark();
}
for (const k of ['steady', 'big', 'lefty', 'fps', 'hold'] as const) {
  const box = $<HTMLInputElement>('#' + k + 'box');
  box.checked = save[k];
  box.onchange = () => {
    save[k] = box.checked;
    apply();
    store(save);
  };
}

$('#down').onclick = () => map.out() || open('main');
$('#go').onclick = () => go();
$('#start').onclick = () => go();
$('#sjump').onclick = () => toJump();
$('#menu').onclick = () => show('pause');
$('#share').onclick = () => void share();
$('#leap').onclick = () => leap();
$('#lodge').onclick = () => home();
$('#other').onclick = $('#note').onclick = () => {
  history.replaceState(null, '', location.pathname + location.search);
  readLink();
};
for (const b of document.querySelectorAll<HTMLElement>('[data-open]')) b.onclick = () => open(b.dataset.open as Page);
for (const b of document.querySelectorAll<HTMLElement>('[data-spot]')) {
  // A sign wobbles when you point at it
  b.onpointerenter = (e) => e.pointerType === 'mouse' && (view.camp.hot = b.dataset.spot as Name);
  b.onfocus = () => b.matches(':focus-visible') && (view.camp.hot = b.dataset.spot as Name);
  b.onpointerleave = b.onblur = () => (view.camp.hot = null);
}
if (parent !== window) $('#exit').hidden = $('#quit').hidden = false;
$('#quit').onclick = $('#exit').onclick = () => parent.postMessage('nb:exit', location.origin);
/** Whichever screen the keys move through. */
const host = () => (page === 'map' ? '#trail' : room.active ? '#room' : mode === 'ready' && page === 'main' ? '#camp' : '#card');
addEventListener('hashchange', readLink);
addEventListener('keydown', (e) => {
  if (riding) return e.repeat ? undefined : view.hurry();
  if (e.code === 'Escape' && !e.repeat) {
    if (mode === 'play') show('pause');
    else if (page === 'map' && map.out()) return;
    else if (page !== 'main') open('main');
    else if (mode === 'pause') go();
    return;
  }
  if (mode === 'play') return;
  if (e.code.startsWith('Arrow')) return move(e, $(host()));
  if (e.repeat || (e.code !== 'Space' && e.code !== 'Enter')) return;
  const on = document.activeElement as HTMLElement | null;
  if (on && on !== document.body && $(host()).contains(on)) {
    // That button's own press. The console's buttons send made-up key presses, which browsers don't turn into clicks.
    if (!e.isTrusted) on.click();
    return;
  }
  e.preventDefault();
  if (page === 'main') go();
});
addEventListener('resize', () => {
  view.resize();
  room.resize();
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  if (mode === 'play') show('pause');
  sound.rest();
});
addEventListener('pointerdown', () => {
  sound.start();
  if (riding) view.hurry();
});

view.onPlay = (clip, loud, pitch, wait) => (clip === 'thump' ? sound.thump(loud ?? 1, 70) : sound.play(clip, loud, pitch, wait));
view.onSmash = () => {
  sound.thump(1, 150);
  sound.thump(0.6, 420);
  view.hit(0.45);
};
view.wear(save.wear);
apply();
signs(); // before the first reset, which puts them in their places
readLink();
$<HTMLButtonElement>('#go').disabled = false;
requestAnimationFrame(frame);

// For automated checks: run the game forward without waiting for it.
Object.assign(window, {
  __yeti: {
    get sim() { return sim; },
    get mode() { return mode; },
    frame,
    endings: Object.keys(ENDINGS),
    show,
    set(seed: number, y: number) {
      sim = new Sim(seed, y);
      view.reset(sim);
    },
    end(name: EndingName) {
      lastEnding = name;
      view.end(sim, name);
    },
    items: ITEMS.filter((i) => isOpen(i, save)).length,
    view,
    room,
    map,
    save,
    tick,
    get jump() { return jump; },
    get hall() { return hall; },
    get round() { return round; },
    tickJump,
  },
});
