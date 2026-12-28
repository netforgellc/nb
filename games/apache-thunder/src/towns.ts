// Towns, for every zone: houses along the streets, a market, yards, cars and a water tower.
import { Line } from './land';
import { SCENERY, turned } from './sites';
import type { Trace } from './terrain';
import { flat, smooth, type Spot } from './util';
import type { Road, Site } from './zone';

const Q = Math.PI / 2;
export interface Ground {
  r: () => number;
  roads: Road[];
  roadway: Trace;
  trackway: Trace;
  solids: { x: number; z: number; r: number }[];
  /** How far from the river, and from the sea. */
  bank: (p: Spot) => number;
  dry: (p: Spot) => number;
  height: (p: Spot) => number;
  bumps: (p: Spot, w: number, d: number) => number;
  stand: (name: string, p: Spot, yaw: number, y?: number) => void;
  put: (name: string, x: number, y: number, z: number, yaw?: number, s?: number) => void;
  clearOf: (p: Spot, size: number, gap?: number) => boolean;
  /** Which houses this country builds. */
  homes?: string[];
}
/** The first town is the big one. */
export function houses(towns: Site[], { r, roads, roadway, trackway, solids, bank, dry, height, bumps, stand, put, clearOf, homes }: Ground): void {
  const pick = <T>(l: T[]): T => l[(r() * l.length) | 0];
  const span = (a: number, b: number) => a + r() * (b - a);
  const HOUSES = homes ?? ['house_0', 'house_1', 'house_2', 'house_3'];
  for (const t of towns) {
    const big = t === towns[0];
    const through = roads.filter((q) => q.kind !== 'lane' && q.points.some((p) => flat(p, t) < t.w));
    const streets: Line[] = through.map((q) => new Line(q.points));
    // Side lanes, square to the main street
    const main = streets[0];
    if (main) {
      const mid = main.near(t);
      t.yaw = main.place(mid).yaw;
      for (const [k, off] of [-34, 6, 44].entries()) {
        const p = main.place(mid + off * (big ? 1.15 : 1));
        for (const way of [-1, 1]) {
          if (r() < (big ? 0.12 : 0.35)) continue;
          const yaw = p.yaw + way * Q + span(-0.15, 0.15);
          const l: Spot[] = [];
          for (let d = 0; d < (big ? 66 : 50) + k * 4; d += 7) {
            const q = { x: p.x + Math.sin(yaw + d * 0.004) * d, z: p.z + Math.cos(yaw + d * 0.004) * d };
            if (bank(q) < 12 || dry(q) < 22 || (d > 14 && through.some((e) => e.points.some((a) => flat(a, q) < 9)))) break;
            l.push(q);
          }
          if (l.length < 4) continue;
          roads.push({ kind: 'lane', points: l });
          trackway.draw(l.map((q) => ({ ...q, v: 0 })), 12);
          streets.push(new Line(l));
        }
      }
    }
    const plaza = main ? turned({ ...main.place(main.near(t)) }, 17, 0) : t;
    solids.push({ ...plaza, r: 9 });
    for (let i = 0; i < 6; i++) put('stall', plaza.x + ((i % 3) - 1) * 5.4, height(plaza), plaza.z + (i < 3 ? -3.4 : 3.4), i < 3 ? 0 : Math.PI);
    for (const line of streets)
      for (let s = 6; s < line.length; s += 3) {
        const p = line.place(s);
        const d = flat(p, t);
        if (d > t.w * 1.12) continue;
        for (const way of [-1, 1]) {
          if (r() < 0.25 + 0.5 * smooth(t.w * 0.6, t.w * 1.1, d)) continue;
          const name = pick(HOUSES);
          const [w, deep] = SCENERY[name];
          const off = deep + (line.length < 90 ? 5.2 : 8) + r() * 2;
          const at = { x: p.x + Math.cos(p.yaw) * way * off, z: p.z - Math.sin(p.yaw) * way * off };
          const yaw = p.yaw - way * Q + span(-0.06, 0.06);
          const size = Math.hypot(w, deep);
          if (!clearOf(at, size, 0.4) || Math.min(roadway.at(at), trackway.at(at)) < deep + 2.4 || bumps(at, w, w) > 1.3) continue;
          stand(name, at, yaw, height(at) - 0.12);
          // A walled yard behind
          if (r() < 0.45) {
            const back = turned({ ...at, yaw }, 0, -deep - 5);
            if (clearOf(back, 4, 0) && Math.min(roadway.at(back), trackway.at(back)) > 8 && bumps(back, 6, 6) < 1) {
              for (const [x, z, a] of [[-2.5, -7.5, 0], [2.5, -7.5, 0], [-5, -5, Q], [5, -5, Q]]) {
                const q = turned({ ...at, yaw }, x, z - deep + 2);
                put('yard_wall', q.x, height(q) - 0.15, q.z, yaw + a);
              }
              put(`palm_${(r() * 3) | 0}`, back.x, height(back) - 0.1, back.z, r() * 6, span(0.75, 1));
              solids.push({ ...back, r: 5 });
            }
          }
        }
      }
    for (let i = 0, n = 0; i < 40 && n < (big ? 6 : 3); i++) {
      const line = streets[0];
      if (!line) break;
      const p = line.place(line.near(t) + span(-60, 60));
      const at = turned(p, pick([-1, 1]) * 5.4, 0);
      if (solids.some((s) => flat(s, at) < s.r * 0.75 + 1.5)) continue;
      put('car', at.x, height(at), at.z, p.yaw + (r() < 0.5 ? Math.PI : 0));
      n++;
    }
    for (let i = 0; i < 40; i++) {
      const at = { x: t.x + span(-t.w, t.w), z: t.z + span(-t.w, t.w) };
      if (!clearOf(at, 3.5) || Math.min(roadway.at(at), trackway.at(at)) < 9) continue;
      stand('water_tower', at, r() * 3);
      break;
    }
  }
}
