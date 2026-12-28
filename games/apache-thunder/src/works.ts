// What moves and burns in the oil fields: nodding pumps, gas flares, and wells that have blown out.
import * as THREE from 'three';
import type { Effects, Flame } from './fx';
import { model } from './models';
import type { Sim } from './sim';
import { flat, type Point } from './util';

const NEAR = 175;
/** Where the flame comes out of each model, how big it is, and how hard it blows. */
const FLAMES: Record<string, { x: number; y: number; z: number; size: number; jet: number }> = {
  wellhead: { x: 0, y: 2.4, z: 0, size: 2.3, jet: 3.2 },
  flare_stack: { x: 0, y: 24.4, z: 0, size: 1.15, jet: 1.5 },
  platform: { x: -22, y: 16.4, z: -1, size: 0.9, jet: 1.4 },
};
interface Pump extends Point {
  yaw: number;
  thing: number;
  parts: THREE.Group | null;
}

export class Works {
  readonly group = new THREE.Group();
  private pumps: Pump[] = [];
  private flames: { flame: Flame; thing: number }[] = [];

  constructor({ zone, land }: Sim) {
    const each = (name: string, f: (x: number, y: number, z: number, yaw: number, thing: number) => void) => {
      const at = zone.props[name];
      if (at) for (let i = 0; i < at.length; i += 5) f(at[i], at[i + 1], at[i + 2], at[i + 3], land.things.ids[name]?.[i / 5] ?? -1);
    };
    each('pumpjack', (x, y, z, yaw, thing) => this.pumps.push({ x, y, z, yaw, thing, parts: null }));
    for (const [name, o] of Object.entries(FLAMES))
      each(name, (x, y, z, yaw, thing) => {
        const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
        this.flames.push({ thing, flame: { x: x + o.x * c + o.z * s, y: y + o.y, z: z - o.x * s + o.z * c, size: o.size, jet: o.jet, t: 0, next: 0 } });
      });
  }
  static has({ zone }: Sim): boolean {
    return ['pumpjack', ...Object.keys(FLAMES)].some((k) => zone.props[k]);
  }

  update({ me, land }: Sim, fx: Effects, t: number): void {
    const up = (thing: number) => thing < 0 || land.things.stands(thing);
    fx.steady = this.flames.filter((f) => flat(f.flame, me) < NEAR && up(f.thing)).map((f) => f.flame);
    this.pumps.forEach((p, i) => {
      const here = flat(p, me) < NEAR && up(p.thing);
      if (!p.parts && here) {
        p.parts = new THREE.Group();
        const [beam, crank] = [model('pump_beam'), model('pump_crank')];
        beam.position.set(0, 6.2, 0);
        crank.position.set(0, 1.9, -3.6);
        p.parts.add(beam, crank);
        p.parts.position.set(p.x, p.y, p.z);
        p.parts.rotation.y = p.yaw;
        this.group.add(p.parts);
      }
      if (!p.parts) return;
      p.parts.visible = here;
      const turn = t * 0.95 + i * 1.7;
      p.parts.children[0].rotation.x = Math.sin(turn) * 0.24;
      p.parts.children[1].rotation.x = turn;
    });
  }
}
