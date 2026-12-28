// Sets out lamp posts in a zone that is played at night: along the streets, inside the enemy's walls, and round your own pad.
// They are ordinary scenery, so they can be shot down, and what is shot down stays dark.
import { Land, Line } from './land';
import { turned } from './sites';
import { flat, type Spot } from './util';
import type { Zone } from './zone';

/** Where the lantern hangs on the model: up, and forwards. */
export const LANTERN = { y: 5.75, z: 1.5 };

/** How many searchlights each place has. */
const LIGHTS: Partial<Record<Zone['sites'][0]['kind'], number>> = { base: 4, refinery: 4, port: 3, depot: 2, power: 2, prison: 2, field: 2 };

/** Stands searchlights inside the walls, near the corners. Call before `lampPosts`. */
export function searchlights(zone: Zone): void {
  const busy: Spot[] = [...zone.units];
  for (const [name, at] of Object.entries(zone.props)) if (!/^(rock|bush|reeds)/.test(name)) for (let i = 0; i < at.length; i += 5) busy.push({ x: at[i], z: at[i + 2] });
  const land = new Land(zone);
  for (const s of zone.sites) {
    let left = LIGHTS[s.kind] ?? 0;
    // Corners in turn: near left, far right, near right, far left
    for (const [a, b] of [[-1, 1], [1, -1], [1, 1], [-1, -1]])
      for (let k = 0; k < 12 && left; k++) {
        const p = turned(s, a * (s.w - 5 - (k % 4) * 3.5), b * (s.d - 5 - Math.floor(k / 4) * 4));
        const hit = zone.blocks.some((q) => {
          const [dx, dz, c, n] = [p.x - q.x, p.z - q.z, Math.cos(q.yaw), Math.sin(q.yaw)];
          return Math.abs(dx * c - dz * n) < q.w + 2 && Math.abs(dx * n + dz * c) < q.d + 2;
        });
        if (hit || busy.some((q) => flat(q, p) < 3.4) || land.wet(p.x, p.z) || Math.abs(land.height(p.x, p.z) - s.y) > 1.5) continue;
        zone.units.push({ kind: 'light', ...p, yaw: Math.atan2(p.x - s.x, p.z - s.z) });
        busy.push(p);
        left--;
        break;
      }
  }
}

export function lampPosts(zone: Zone): void {
  const land = new Land(zone);
  const l: number[] = [];
  const out: Spot[] = [];
  // Everything already standing, but not the plants and rocks
  const busy: Spot[] = [...zone.units];
  for (const [name, at] of Object.entries(zone.props)) if (!/^(rock|bush|reeds|lamp)/.test(name)) for (let i = 0; i < at.length; i += 5) busy.push({ x: at[i], z: at[i + 2] });
  const lines = zone.roads.map((r) => new Line(r.points));
  const free = (p: Spot, gap: number) =>
    !out.some((q) => flat(q, p) < gap) && !busy.some((q) => flat(q, p) < 2.6) && !land.wet(p.x, p.z) && !land.onBridge(p.x, p.z) &&
    !zone.blocks.some((b) => {
      const [dx, dz, c, s] = [p.x - b.x, p.z - b.z, Math.cos(b.yaw), Math.sin(b.yaw)];
      return Math.abs(dx * c - dz * s) < b.w + 1 && Math.abs(dx * s + dz * c) < b.d + 1;
    });
  const put = (p: Spot, yaw: number, gap: number) => {
    if (!free(p, gap)) return;
    out.push(p);
    l.push(p.x, land.height(p.x, p.z) - 0.1, p.z, yaw, 1);
  };
  for (const s of zone.sites) {
    if (s.kind === 'home') for (const [x, z] of [[-15, -15], [15, -15], [-15, 15], [15, 15]]) put({ x: zone.home.x + x, z: zone.home.z + z }, Math.atan2(-x, -z), 10);
    if (s.kind === 'town') {
      for (const line of lines)
        for (let d = 6, side = 1; d < line.length; d += 7) {
          const p = line.place(d);
          if (flat(p, s) > s.w) continue;
          const at = turned(p, side * 5, 0);
          const was = out.length;
          // Not in the middle of another street
          if (lines.every((q) => flat(q.place(q.near(at)), at) > 4.2)) put(at, p.yaw - (side * Math.PI) / 2, 24);
          if (out.length > was) side = -side;
        }
    }
    if (['base', 'depot', 'power', 'prison', 'port', 'field', 'refinery'].includes(s.kind)) {
      const [w, d] = [s.w - 2.6, s.d - 2.6];
      const row = (n: number) => {
        const many = Math.max(2, Math.round(n / 9));
        return Array.from({ length: many }, (_, i) => -n + ((i + 0.5) / many) * n * 2);
      };
      for (const x of row(w)) for (const k of [1, -1]) if (s.kind !== 'port' || k > 0) put(turned(s, x, k * d), s.yaw + (k > 0 ? Math.PI : 0), 17);
      for (const z of row(d)) for (const k of [1, -1]) put(turned(s, k * w, z), s.yaw - (k * Math.PI) / 2, 17);
    }
  }
  // A new list, because what is known about the old one is kept
  if (l.length) zone.props = { ...zone.props, lamp_post: new Float32Array(l) };
}
