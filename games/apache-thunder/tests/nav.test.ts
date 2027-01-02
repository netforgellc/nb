import { beforeAll, expect, it } from 'vitest';
import { fresh, gear } from '../src/campaign';
import { makeCoast } from '../src/coast';
import { Nav } from '../src/nav';
import { IDLE, Sim } from '../src/sim';
import type { View } from '../src/view';
import type { Zone } from '../src/zone';

let zone: Zone;
beforeAll(() => { zone = makeCoast(6); }, 60000);
function start() {
  const save = fresh('6');
  return new Sim(zone, gear(save.slots, save.ups), save);
}

type Marker = { color: string; points: [number, number][] };

// Record the actual visor lettering and filled paths, without a DOM or WebGL scene.
function draw(s: Sim, yaw = Math.PI, saved = false, markers: Marker[] = []) {
  const text: string[] = [];
  let points: Marker['points'] = [];
  const p = new Proxy({
    canvas: { width: 1000, height: 600 },
    fillStyle: '',
    fillText: (label: string) => text.push(label),
    beginPath: () => { points = []; },
    moveTo: (x: number, y: number) => points.push([x, y]),
    lineTo: (x: number, y: number) => points.push([x, y]),
    fill() { markers.push({ color: this.fillStyle, points }); },
  }, { get: (obj, key) => Reflect.get(obj, key) ?? (() => {}) }) as unknown as CanvasRenderingContext2D;
  const nav = new Nav();
  nav.draw(p, s, { seat: { yaw } } as View, 1);
  nav.panel(p,s,saved);
  return text.join(' ');
}

it('steers from the sight across north with independent off-scale home and job bearings', () => {
  const s = start();
  s.jump({ ...s.home, x: s.home.x + 100 });
  s.me.yaw = 0;
  const j = s.jobs!.jobs.find(j => j.kind === 'hunt')!;
  s.jobs!.track(j.id);
  j.spot = { x: s.me.x + 300, z: s.me.z };
  const hud = draw(s, Math.PI + 0.001);
  expect(hud).toContain('000°');
  expect(hud).toContain('‹ HOME  100 M');
  expect(hud).toContain('JOB >');
  expect(hud).toContain('300 M');
  expect(draw(s, Math.PI / 2)).toContain('090°');
});
it('draws matching triangles for home and the mission, in their own colors', () => {
  const s = start(), markers: Marker[] = [];
  s.jump({ ...s.home, z: s.home.z + 100 });
  const j = s.jobs!.jobs.find(j => j.kind === 'hunt')!;
  s.jobs!.track(j.id);
  j.spot = { x: s.me.x + 25, z: s.home.z };
  expect(draw(s, Math.PI, false, markers)).toContain('HOME  100 M');
  const [job, home] = ['#ffc261', '#8fe3dc'].map(color => markers.find(marker => marker.color === color));
  expect(job?.points).toHaveLength(3);
  expect(home?.points).toHaveLength(3);
  expect(home!.points[0][0]).not.toBeCloseTo(job!.points[0][0]);
  const shape = ({ points }: Marker) => points.map(([x, y]) => [Math.round(x - points[0][0]), y]);
  expect(shape(home!)).toEqual(shape(job!));
});
it('updates warship targets, escape clock and return cue even once tracking clears', () => {
  const s = start(), jobs = s.jobs!, ship = s.ship!;
  const final = jobs.special('final', 'Sink the warship', ship, '', 0);
  final.kind = 'final';
  final.foes = ship.parts;
  jobs.track(final.id);
  ship.wake();
  s.jump({ x: ship.x + 100, z: ship.z });
  expect(draw(s)).toMatch(/GUNS.*RADAR.*LEFT/);
  ship.stage = 2;
  expect(draw(s)).toMatch(/STACKS.*2 LEFT.*\d+:\d\d/);
  ship.stage = 3;
  expect(draw(s)).toContain('HATCH');
  ship.stage = 4;
  jobs.tracked = '';
  expect(draw(s)).toContain('FLY HOME');
});

it('routes a full rescue cabin home even with survivors still waiting', () => {
  const s = start();
  s.jobs!.track('crew');
  const j = s.jobs!.current!;
  s.jump({ ...s.home, z: s.home.z - 80 });
  j.people.forEach(a => { a.state = 'wait'; });
  expect(draw(s)).toContain(`0/${j.people.length}`);
  s.gear.seats = 1;
  j.people[0].state = 'aboard';
  expect(draw(s)).toMatch(/80 M.*FLY 1 HOME/);
});
it('shows drift and hands-off instructions through a real automatic touchdown', () => {
  const s = start();
  s.jump({ ...s.home, x: s.home.x + 25 });
  s.me.vx = -13;
  expect(draw(s)).toMatch(/DRIFT 13.*SLOW/);
  s.me.vx = 13;
  expect(draw(s)).not.toContain('SLOW');
  s.jump({ ...s.home, x: s.home.x + 9 });
  expect(draw(s)).toContain('RELEASE');
  for (let i = 0; i < 360 && s.me.state === 'flying'; ++i) s.step(IDLE);
  expect(s.me.state).toBe('parked');
  expect(draw(s)).not.toContain('DRIFT');
  // Touchdown precedes the first parked refueling tick.
  expect(draw(s)).toContain('SERVICING');
  for (let i = 0; i < 60; ++i) s.step(IDLE);
  expect(s.me.fuel).toBe(s.gear.fuel);
  expect(draw(s)).toContain('READY');
});

it('reports live pad service, departing passengers and only confirmed saves', () => {
  const s = start();
  Object.assign(s.me, { hp: 53, gun: 112, fuel: s.gear.fuel / 2 });
  Object.assign(s.crew[0], { state: 'aboard' });
  const text = draw(s);
  expect(text).toMatch(/SERVICING.*HULL 53%.*FUEL 50%.*GUN 112.*ABOARD 1/);
  expect(text).not.toContain('READY');
  expect(text).not.toContain('SAVED');
  s.step(IDLE);
  expect(draw(s)).toContain('ABOARD 0');
  expect(draw(s, Math.PI, true)).toContain('SAVED');
});