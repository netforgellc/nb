// The campaign map and the operations map: what they show, and what is picked on them. The game itself is started in main.ts.
import { asset } from './asset';
import { ZONES, type Save, type ZoneId } from './campaign';
import { bigMap, partList } from './hud';
import { icon } from './icons';
import { NEED, type Job } from './missions';
import type { Sim } from './sim';
import { flat } from './util';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const make = <K extends keyof HTMLElementTagNameMap>(tag: K, words = '', cls = ''): HTMLElementTagNameMap[K] => Object.assign(document.createElement(tag), { textContent: words, className: cls });
/** Upper left corners on the photo, which is 1600 by 1000. Made by tools/country.py. */
const PLACE: Record<ZoneId, [number, number]> = { coast: [150, 70], canyon: [610, 62], delta: [840, 545], oil: [150, 545] };
const SIDE = 430;
/** What is engraved on the keys. */
const SHORT: Record<ZoneId, string> = { coast: 'Coast', canyon: 'Canyon', delta: 'Delta', oil: 'Oil' };
/** The border as a wavering line, the same one every time. */
function outline(x: number, y: number, seed: number): string {
  const l: string[] = [];
  const wob = (i: number) => Math.sin(i * 1.9 + seed) * 7 + Math.sin(i * 0.73 + seed * 3) * 6;
  const n = 9;
  for (let side = 0; side < 4; side++)
    for (let i = 0; i < n; i++) {
      // Rounded corners: the ends of a side are left out
      const t = 22 + ((SIDE - 44) * i) / (n - 1);
      const d = 4 + wob(side * n + i);
      const [a, b] = [[t, d], [SIDE - d, t], [SIDE - t, SIDE - d], [d, SIDE - t]][side];
      l.push(`${Math.round(x + a)},${Math.round(Math.min(y + b, 985))}`);
    }
  return l.join(' ');
}

export interface Country {
  zone: ZoneId;
  seed: string;
  /** The campaign on that map, if there is one. */
  save: Save | undefined;
  won: boolean;
}
/** The photo with its zones, and a key for each. `pick` is called with the one you tap. */
export function country(at: Country, saves: Save[], won: ZoneId[], pick: (id: ZoneId) => void): void {
  const ids = Object.keys(ZONES) as ZoneId[];
  document.querySelector('#country svg')!.innerHTML = ids.map((id, i) => `<polygon class="${id === at.zone ? 'on' : ''}" points="${outline(...PLACE[id], i * 5 + 1)}"/>`).join('') + '<polygon class="shut" points="1200,60 1330,48 1540,66 1552,210 1544,390 1400,402 1212,392 1196,230"/>';
  const had = (document.activeElement as HTMLElement | null)?.dataset?.key;
  // The keys are for everybody, the photo only for a finger or a mouse
  $('zoneKeys').replaceChildren(
    ...ids.map((id) => {
      const b = make('button', SHORT[id], 'key');
      b.type = 'button';
      b.dataset.key = id;
      b.setAttribute('role', 'radio');
      b.ariaChecked = String(id === at.zone);
      b.ariaLabel = `${ZONES[id].name}, ${ZONES[id].hard}`;
      b.onclick = () => pick(id);
      return b;
    }),
  );
  $('zones').replaceChildren(
    ...ids.map((id) => {
      const [x, y] = PLACE[id];
      const b = make('button');
      b.type = 'button';
      b.dataset.zone = id;
      b.tabIndex = -1;
      Object.assign(b.style, { left: `${x / 16}%`, top: `${y / 10}%`, width: `${SIDE / 16}%`, height: `${Math.min(SIDE, 990 - y) / 10}%` });
      const under = saves.some((s) => s.zone === id && s.time > 0);
      b.append(make('b', ZONES[id].name), pips(ZONES[id].level, 4, ZONES[id].hard));
      if (won.includes(id) || under) b.append(make('em', won.includes(id) ? 'Won' : 'Under way'));
      b.onclick = () => pick(id);
      return b;
    }),
    Object.assign(make('p', 'Not open yet'), { id: 'shut' }),
  );
  if (had) (document.querySelector(`#zoneKeys [data-key="${had}"]`) as HTMLElement | null)?.focus({ preventScroll: true });
  about(at);
}
function about({ zone, seed, save, won }: Country): void {
  const z = ZONES[zone];
  $<HTMLImageElement>('zonePic').src = asset(`zone-${zone}.webp`);
  $('where').textContent = z.name;
  const done = save?.jobs.filter((j) => j.state === 'done' && j.id !== 'final').length ?? 0;
  const facts: [string, string | HTMLElement][] = [
    ['Land', z.land],
    ['Difficulty', pips(z.level, 4, z.hard)],
    ['Last target', z.last],
    ['Progress', save?.time ? `${done} ${done === 1 ? 'job' : 'jobs'} done, ${save.lives} ${save.lives === 1 ? 'helicopter' : 'helicopters'} left` : won ? 'Won. A new map is waiting' : 'Not started'],
    ['Map', seed],
  ];
  $('zoneFacts').replaceChildren(
    ...facts.flatMap(([k, v]) => {
      const dd = make('dd');
      dd.append(v);
      return [Object.assign(make('dt', k), { className: k.toLowerCase().split(' ')[0] }), dd];
    }),
  );
}
function pips(n: number, of: number, words: string): HTMLElement {
  const s = make('span', '', 'pips');
  for (let i = 0; i < of; i++) s.append(make('i', '', i < n ? 'on' : ''));
  s.append(words);
  return s;
}

const JOBS: Record<Job['kind'], string> = { destroy: 'Destroy', rescue: 'Rescue', hunt: 'Hunt', protect: 'Protect', capture: 'Capture', escort: 'Escort', special: 'Special job', final: 'Last target' };
/** The job looked at on the operations map, which is not always the one you are on. */
let looking = '';
export const looked = (): string => looking;
export const look = (id: string): void => void (looking = id);
/** Open jobs as they stand in the list and are numbered on the map. */
export function listed(sim: Sim): Job[] {
  const order = (j: Job) => (j.kind === 'final' ? 0 : j.main ? 1 : 2);
  return (sim.jobs?.jobs ?? []).filter((j) => j.state === 'open').sort((a, b) => order(a) - order(b));
}
export interface Desk {
  chart: HTMLCanvasElement;
  started: boolean;
  save: Save | null;
}
/** Draws the operations map with everything on it. */
export function desk(sim: Sim, d: Desk): void {
  const m = sim.jobs;
  const open = listed(sim);
  if (!open.some((j) => j.id === looking)) looking = m?.current?.id ?? '';
  $('opsName').textContent = sim.zone.mission ? 'The step 1 mission' : sim.zone.name;
  $('opsFacts').innerHTML = m ? `${icon('heli')}<b>${sim.me.lives}</b><i>$${m.cash}</i>` : '';
  $('opsNote').textContent = !m
    ? sim.zone.mission
      ? 'Destroy the command post and winch up two downed airmen. Take out the radar first and the missiles go half blind.'
      : 'Their targets lean on each other: break one and another gets weaker. Pick a spot on the map to jump there.'
    : m.get('final')
      ? 'Nothing else matters now. Finish the last target.'
      : `Finish ${NEED} main jobs, in any order, and the last target opens. ${m.done} of ${NEED} done.`;
  bigMap($<HTMLCanvasElement>('big'), d.chart, sim, open, looking);
  partList($('parts'), sim);
  $('jobs').replaceChildren(...open.map((j, i) => row(sim, d, j, i + 1)), ...(m?.jobs ?? []).filter((j) => j.state !== 'open').map((j) => row(sim, d, j, 0)));
  act(sim, d);
}
/** What the big button does. */
function act(sim: Sim, d: Desk): void {
  const j = sim.jobs?.jobs.find((q) => q.id === looking);
  const own = !!j && j.id === sim.jobs!.tracked;
  $('go').textContent = !sim.jobs ? (d.started ? 'Resume' : 'Fly') : !j ? (d.started ? 'Resume without a job' : 'Fly without a job') : own ? (d.started ? 'Resume' : 'Fly') : d.started ? 'Accept this job' : 'Accept and fly';
}
function row(sim: Sim, d: Desk, j: Job, n: number): HTMLLIElement {
  const m = sim.jobs!;
  const own = j.id === m.tracked;
  const on = j.id === looking;
  const li = make('li', '', `${j.state}${own ? ' own' : ''}${on ? ' picked' : ''}${j.main ? '' : ' side'}`);
  const b = make('button');
  b.type = 'button';
  b.disabled = j.state !== 'open';
  b.ariaExpanded = String(on);
  // The key beside the screen, with the number the job has on the map
  const cap = make('span', n ? String(n) : '', 'key');
  cap.ariaHidden = 'true';
  const mark = make('span', '', 'ico');
  mark.innerHTML = icon(j.kind);
  const words = make('div');
  words.append(make('b', j.name), make('span', j.state === 'done' ? 'Done' : j.state === 'failed' ? 'Failed' : `${j.main ? JOBS[j.kind] : j.kind === 'special' ? 'Special job' : 'Side job'}${own ? ', you are on it' : ''}`));
  b.append(cap, mark, words, make('em', j.state === 'open' ? `$${j.pay}` : ''));
  b.onclick = () => {
    looking = on && !own ? (m.tracked || '') : j.id;
    desk(sim, d);
    const l = [...document.querySelectorAll<HTMLElement>('#jobs button')];
    l.find((q) => q.textContent!.includes(j.name))?.focus({ preventScroll: true });
    document.querySelector('#jobs .picked')?.scrollIntoView({ block: 'nearest' });
  };
  li.append(b);
  if (!on) return li;
  const more = make('div', '', 'more');
  more.append(make('p', `${j.why}.`.replace(/([.!?])\.$/, '$1')));
  more.append(make('p', `${m.note(j)}. ${(flat(j.spot, sim.me) / 1000).toFixed(1)} km away.`, 'now'));
  const bad = m.warn(j, d.save?.slots ?? []);
  if (bad) more.append(make('p', bad, 'warn'));
  li.append(more);
  return li;
}
