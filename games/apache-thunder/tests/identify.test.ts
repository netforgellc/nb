import { PerspectiveCamera, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { EXPLORE } from '../src/campaign';
import { Identify } from '../src/identify';
import { proof } from '../src/proof';
import { Ship } from '../src/ship';
import { Sim } from '../src/sim';
import type { View } from '../src/view';
import { Props } from '../src/zone';

const zone = proof();
function fixture(props = new Props()) {
  const s = new Sim({ ...zone, h: zone.h.slice().fill(0), props: props.done(), blocks: [], bridges: [], units: [], crew: [] }, EXPLORE);
  s.jump({ x: 0, z: 0 });
  s.me.y = 10;
  const camera = new PerspectiveCamera(62, 1000 / 600, .15, 420);
  camera.position.copy(s.me);
  camera.updateMatrixWorld();
  const v = { camera, seat: { zoom: false } } as View;
  const id = new Identify();
  const labels: string[] = [];
  const p = new Proxy({ canvas: { width: 1000, height: 600 }, fillText: (t: string) => labels.push(t) }, {
    get: (obj, key) => Reflect.get(obj, key) ?? (() => {}),
  }) as unknown as CanvasRenderingContext2D;
  function draw(x = 500, y = 300) {
    labels.length = 0;
    id.draw(p, s, v, x, y, 1);
    return labels.join(' ');
  }
  function sweep(q: { x: number; y: number; z: number }, height: number) {
    const a = new Vector3(q.x, q.y + height, q.z).project(camera);
    return draw(500 * (1 + a.x), 300 * (1 - a.y));
  }
  return { s, draw, sweep, v, camera };
}

it('uses the moving sight, not the nose or weapon lock, and drops a moving contact', () => {
  const { s, draw, sweep } = fixture();
  const tank = s.foe('tank', 20, -80);
  s.me.on = tank;
  expect(draw()).toBe('');
  expect(sweep(tank, 1.3)).toContain('HOSTILE');
  tank.x = -20;
  s.t += .1;
  expect(draw()).toBe('');
  expect(s.me.on).toBe(tank);
  expect(sweep(tank, 1.3)).toContain('TANK');
  s.t += 2;
  expect(sweep(tank, 1.3)).toBe('');
});

it('reads parked base vehicles and civilian traffic, never hidden, removed or screened contacts', () => {
  const props = new Props();
  props.put('jeep', -15, 0, -60);
  props.put('gate', 0, 0, -60);
  const { s, sweep } = fixture(props);
  expect(sweep({ x: -15, y: 0, z: -60 }, .85)).toContain('FRIENDLY');
  const car = s.foe('car', 15, -80);
  expect(sweep(car, .75)).toContain('CIVILIAN');
  car.away = true;
  expect(sweep(car, .75)).toBe('');
  const truck = s.foe('pickup', 0, -80);
  expect(sweep(truck, 1)).toBe('');
  truck.x = 24;
  truck.hidden = true;
  expect(sweep(truck, 1)).toBe('');
  truck.hidden = false;
  expect(sweep(truck, 1)).toContain('HOSTILE');
  s.land.add({ x: 23, z: -78, w: 3, d: 1, top: 5, yaw: .1 });
  expect(sweep(truck, 1)).toBe('');
});

it('marks only nearby exposed pickups briefly on approach, without sweeping or revealing held crew', () => {
  const { s, draw } = fixture();
  const crate = s.load('codes', { x: 15, z: -120 }, 'box');
  s.crew.push({ x: -12, y: 0, z: -65, state: 'held', t: 0, moving: 0, yaw: 0 });
  expect(draw()).toBe('');
  crate.z = -60;
  expect(draw()).toContain('CODES');
  s.t += 2;
  expect(draw()).toBe('');
  crate.state = 'slung';
  s.crew[0].state = 'wait';
  expect(draw()).toContain('CREW');
  s.land.add({ x: -6, z: -33, w: 4, d: 2, yaw: 0, top: 15 });
  expect(draw()).toBe('');
});

it('uses live warship stages and deck geometry, not a height threshold, in zoom', () => {
  const { s, camera, v, draw } = fixture();
  const ship = s.ship = new Ship(s, { x: 0, z: -60, d: 3, yaw: 0 });
  const hatch = ship.left('hatch')[0];
  const look = (along: number, across: number, height: number) => {
    const c = Math.cos(ship.yaw), a = Math.sin(ship.yaw);
    camera.position.set(hatch.x + along * a + across * c, height, hatch.z + along * c - across * a);
    Object.assign(s.me, { x: camera.position.x, y: height, z: camera.position.z });
    camera.lookAt(hatch.x, hatch.y + .8, hatch.z);
    camera.updateMatrixWorld();
    return draw();
  };
  v.seat.zoom = true;
  camera.fov = 18;
  camera.updateProjectionMatrix();
  expect(look(0, 80, 10)).toBe('');
  ship.wake();
  expect(look(0, 80, 10)).toBe('');
  for (const stage of [1, 2]) {
    expect(ship.stage).toBe(stage);
    ship.targets.forEach(f => s.quiet(f));
    ship.step(.01);
  }
  expect(look(0, 80, 10)).toContain('HATCH');
  expect(draw(300, 300)).toBe('');
  expect(look(-80, 0, 10)).toContain('CLIMB');
  expect(draw()).not.toContain('HATCH');
  s.land.add({ x: hatch.x - 70 * Math.sin(ship.yaw), z: hatch.z - 70 * Math.cos(ship.yaw), yaw: 0, w: 3, d: 3, top: 30 });
  expect(draw()).toBe('');
});
