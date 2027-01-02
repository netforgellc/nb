import { expect, it } from 'vitest';
import { EXPLORE } from '../src/campaign';
import { Network } from '../src/network';
import { proof } from '../src/proof';
import { IDLE, rocketReady, Sim, type Command } from '../src/sim';
import { Props } from '../src/zone';

const origin = { x: 0, z: 0 };
function flight(props = new Props()) {
  const zone = proof();
  const sim = new Sim({ ...zone, h: zone.h.slice().fill(5), props: props.done(), blocks: [], bridges: [], units: [], crew: [] }, EXPLORE);
  sim.peace = true;
  sim.jump(origin);
  sim.me.yaw = 0;
  return sim;
}
function run(sim: Sim, steps: number, c: Partial<Command> = {}) {
  for (let i = 0; i < steps; i++) sim.step({ ...IDLE, ...c });
}

it('rises smoothly above clearance, stays off the pad and lands only after release', () => {
  const s = flight();
  s.jump(s.home);
  const low = s.me.y;
  run(s, 1, { rise: true });
  expect(s.me.y).toBeGreaterThan(low);
  expect(s.me.y - low).toBeLessThan(1);
  run(s, 180, { rise: true });
  expect(s.me.y).toBeGreaterThan(low + 15);
  expect(s.me.state).toBe('flying');
  run(s, 540);
  expect(s.me.state).toBe('parked');
});

it('waits until low again to winch cargo and does not drop it when rising', () => {
  const s = flight();
  const cargo = s.load('cache', origin, 'box');
  run(s, 180, { rise: true });
  run(s, 30);
  expect(cargo.state).toBe('ground');
  run(s, 300);
  expect(cargo.state).toBe('slung');
  run(s, 180, { rise: true });
  expect(cargo.state).toBe('slung');
});
it('keeps a winched crate below the helicopter as Shift climb levels off', () => {
  const s = flight();
  const cargo = s.load('cache', origin, 'box');
  run(s, 300);
  expect(cargo.state).toBe('slung');

  const start = s.me.y;
  const gaps: number[] = [];
  for (let i = 0; i < 240; i++) {
    run(s, 1, { rise: true });
    gaps.push(s.me.y - cargo.y);
  }

  expect(s.me.y).toBeGreaterThan(start + 20);
  expect(cargo.state).toBe('slung');
  // The crate model and hook extend above its origin, so just being below the rotor is not enough.
  expect(Math.min(...gaps)).toBeGreaterThan(4);
  expect(gaps.at(-1)).toBeCloseTo(10, 0);
});

it('allows desktop broadside gunfire while the nose turns, not rockets or legacy gunfire', () => {
  const at = { x: 70, y: 5, z: 0 };
  const s = flight();
  run(s, 1, { at, gun: true, rocket: true });
  expect(s.shots).toHaveLength(0);
  run(s, 1, { at, wide: true, gun: true, rocket: true });
  expect(s.shots.map(q => q.kind)).toEqual(['gun']);
  expect(rocketReady(s)).toBe(false);
  run(s, 25, { at, wide: true });
  expect(rocketReady(s)).toBe(true);
  run(s, 1, { at, wide: true, rocket: true });
  expect(s.shots.some(q => q.kind === 'rocket')).toBe(true);
  expect(rocketReady(s)).toBe(false);
  s.me.rockets = 0;
  run(s, 30, { at, wide: true });
  expect(rocketReady(s)).toBe(false);
});

it('turns the nose toward sight yaw, shooting upward through empty sky immediately', () => {
  const s = flight();
  const sight = { yaw: -Math.PI / 2, pitch: 0.4 };
  run(s, 1, { sight, wide: true, gun: true, rocket: true, z: 1 });
  expect(s.me.yaw).toBeLessThan(0);
  expect(s.me.yaw).toBeGreaterThan(sight.yaw);
  expect(s.shots.map(q => q.kind)).toEqual(['gun']);
  expect(s.shots[0].vy).toBeGreaterThan(75);
  expect(s.shots[0].vx).toBeLessThan(-195);
  expect(s.aimAt.y - s.me.y).toBeCloseTo((s.me.x - s.aimAt.x) * Math.tan(sight.pitch));
  expect(s.aimAt.z).toBeCloseTo(s.me.z);
  run(s, 30, { sight, wide: true });
  expect(rocketReady(s)).toBe(true);
  run(s, 1, { sight, wide: true, rocket: true });
  expect(s.shots.find(q => q.kind === 'rocket')!.vy).toBeGreaterThan(30);
});
it('intersects even nearby ground and stops on the first piece of scenery', () => {
  const props = new Props();
  props.put('gate', 0, 5, 60);
  const s = flight(props);
  run(s, 1, { sight: { yaw: 0, pitch: -Math.PI / 4 } });
  expect(s.aimAt.y).toBeCloseTo(5, 1);
  expect(s.aimAt.z).toBeCloseTo(13, 1);
  s.foe('tank', 0, 80);
  run(s, 1, { sight: { yaw: 0, pitch: -0.145 }, gun: true });
  expect(s.target).toBeNull();
  expect(s.aimAt.z).toBeCloseTo(59.3, 1);
  run(s, 20);
  expect(s.events.some(e => e.k === 'spark' && e.mine && e.z < 61)).toBe(true);
});
it('assists a near miss without tracking it; a held missile lock remains independent', () => {
  const s = flight();
  const tank = s.foe('tank', 3.6, 100);
  const sight = { yaw: 0, pitch: -0.117 };
  run(s, 1, { sight, missile: true, gun: true });
  expect(s.target).toBe(tank);
  expect(s.me.on).toBe(tank);
  expect(s.me.yaw).toBe(0);
  run(s, 1, { sight: { yaw: 0, pitch: 0.1 }, missile: true });
  expect(s.target).toBeNull();
  expect(s.aimAt.y).toBeGreaterThan(s.me.y);
  run(s, 48, { sight: { yaw: 0, pitch: 0.1 }, missile: true });
  expect(s.shots.some(q => q.kind === 'guided' && q.to === tank)).toBe(true);
  expect(tank.hp).toBeLessThan(150);
});

it('distinguishes air from ground at the same bearing, without aiming through a ridge', () => {
  const s = flight();
  s.net = new Network(s);
  const tank = s.foe('tank', 0, 80);
  const hind = s.foe('hind', 0, 80, 0, { y: 30, vx: 0, vz: 0 });
  run(s, 1, { sight: { yaw: 0, pitch: 0.16 } });
  expect(s.target).toBe(hind);
  const sight = { yaw: 0, pitch: -0.145 };
  run(s, 1, { sight });
  expect(s.target).toBe(tank);
  s.land.add({ x: 0, z: 40, w: 10, d: 3, top: 25, yaw: 0 });
  run(s, 1, { sight, gun: true });
  expect(s.target).toBeNull();
  expect(s.aimAt.z).toBeCloseTo(37, 1);
  run(s, 30, { sight });
  expect(tank.hp).toBe(150);
});

it('rejects civilians, targets beyond assist range, and stale overhead snaps', () => {
  const s = flight();
  const car = s.foe('car', 0, 80);
  s.foe('tank', 0, 145);
  run(s, 1, { sight: { yaw: 0, pitch: -0.08 } });
  expect(s.target).toBeNull();
  run(s, 1, { sight: { yaw: 0, pitch: -0.15 } });
  expect(s.target).toBeNull();
  const tank = s.foe('tank', 10, 80);
  run(s, 1, { wide: true, at: tank });
  expect(s.target).toBe(tank);
  run(s, 1, { wide: true, at: car });
  expect(s.target).toBeNull();
});
it('can lock a direct hit high on a close mast without pulling the gun down', () => {
  const s = flight();
  const mast = s.foe('mast', 0, 45);
  run(s, 1, { sight: { yaw: 0, pitch: 0 }, missile: true, gun: true });
  expect(s.me.on).toBe(mast);
  expect(s.aimAt.y).toBeCloseTo(s.me.y);
  expect(Math.abs(s.shots[0].vy)).toBeLessThan(2);
});

it('can lift straight off the pad and will not start a rescue until low', () => {
  const s = flight();
  s.jump(s.home);
  run(s, 240);
  expect(s.me.state).toBe('parked');
  run(s, 150, { rise: true });
  expect(s.me.state).toBe('flying');
  const a = { ...origin, y: 5, state: 'wait' as const, yaw: 0, moving: 0, t: 0 };
  s.crew.push(a);
  Object.assign(s.me, origin);
  run(s, 150, { rise: true });
  expect(a.state).toBe('wait');
  run(s, 320);
  expect(a.state).toBe('aboard');
});
it('steep sensor shots are cannon only until the sight comes back to the nose', () => {
  const s = flight();
  const sight = { yaw: 0, pitch: -1.4, nose: -0.1 };
  const stock = s.me.rockets;
  run(s, 1, { sight, wide: true, gun: true, rocket: true });
  expect(s.me.rockets).toBe(stock);
  expect(s.me.gun).toBeLessThan(700);
  expect(rocketReady(s)).toBe(false);
  run(s, 1, { sight: { ...sight, pitch: -0.13 }, wide: true });
  expect(rocketReady(s)).toBe(true);
});

it('acquires without firing, refuses a premature press, and launches both displayed targets on a fresh press', () => {
  const s = flight();
  s.gear.ups.missiles = 4;
  const first = s.foe('tank', 0, 75), second = s.foe('tank', 12, 78);
  const aim = { missileSelect: true, sight: { yaw: 0, pitch: Math.atan2(first.y + 1.56 - s.me.y, 75) } };
  const count = s.me.missiles;
  run(s, 1, { ...aim, missile: true });
  expect(s.missileDenied).toBe(s.t);
  run(s, 30, aim);
  expect(s.me.hold).toBe(1);
  expect(s.me.on).toBe(first);
  expect(s.missileSecond).toBe(second);
  expect(s.me.missiles).toBe(count);
  run(s, 6, { ...aim, sight: { ...aim.sight, yaw: -.4 } });
  expect(s.me.on).toBe(first);
  run(s, 1, { ...aim, missile: true });
  expect(s.me.missiles).toBe(count - 2);
  expect(s.shots.filter(q => q.kind === 'guided').map(q => q.to)).toEqual([first, second]);
});

it('resets an unfinished lock, refuses targets behind cover and chooses air ammo under the sight', () => {
  const s = flight();
  const tank = s.foe('tank', 0, 70);
  const down = Math.atan2(tank.y + 1.56 - s.me.y, 70);
  const aim = { missileSelect: true, sight: { yaw: 0, pitch: down } };
  run(s, 10, aim);
  expect(s.me.on).toBe(tank);
  run(s, 1, { ...aim, sight: { yaw: .5, pitch: down } });
  expect(s.me.hold).toBe(0);
  s.land.add({ x: 0, z: 42, w: 8, d: 3, top: 27, yaw: 0 });
  run(s, 60, aim);
  expect(s.me.on).toBeNull();
  s.net = new Network(s);
  const air = s.foe('hind', -40, 90, 0, { y: 39, vx: 0, vz: 0 });
  const up = () => ({ ...aim, sight: { yaw: Math.atan2(air.x, air.z), pitch: Math.atan2(air.y + 1.8 - s.me.y, Math.hypot(air.x, air.z)) } });
  const stock = s.me.air;
  for(let i=0;i<50;i++) run(s, 1, up());
  expect(s.me.on).toBe(air);
  run(s, 1, { ...up(), missile: true });
  expect(s.me.air).toBe(stock-1);
});

it.each(['gun', 'rocket'] as const)('a long cockpit %s shot reaches visible terrain instead of expiring', (kind) => {
  const s = flight();
  const sight = { yaw: 0, pitch: Math.atan2(5 - s.me.y, 310) };
  run(s, 1, { sight, wide: true, [kind]: true });
  expect(s.shots.some(q => q.kind === kind)).toBe(true);
  run(s, 260);
  const impacts = s.events.filter(e => (e.k === 'puff' || e.k === 'boom') && e.z > 240);
  expect(impacts.length).toBeGreaterThan(0);
});
