// Is a map fair and in one piece? The map maker throws away any that fail, and the tests ask the same questions.
import { Land, Line } from './land';
import { Grid, RoadNet } from './paths';
import { flat, type Spot } from './util';
import type { Site, SiteKind, Zone } from './zone';

export const DEFENDED: SiteKind[] = ['base', 'depot', 'power', 'sam', 'radar', 'mast', 'prison', 'port', 'refinery'];
/** The most ground you may have to cover in plain sight, from hiding to within gun range. */
export const EXPOSED = 45;
const NEAR = 75;
const SEEN = 185;

/** How far a careful pilot flies in view of a site before getting within range of it, in meters. */
export function exposure(land: Land, site: Site): number {
  const step = 10;
  const r = 21;
  const g = new Grid(r * step, step);
  const eye = { x: site.x, y: site.y + 6, z: site.z };
  const cost = new Float32Array(g.size);
  const starts: number[] = [];
  const goals = new Set<number>();
  for (let k = 0; k < g.size; k++) {
    const p = g.spot(k);
    const at = { x: p.x + site.x, z: p.z + site.z };
    const d = Math.hypot(p.x, p.z);
    if (Math.abs(at.x) > land.edge || Math.abs(at.z) > land.edge) cost[k] = Infinity;
    else cost[k] = d < SEEN && land.clear(eye, { ...at, y: land.top(at.x, at.z) + 13 }) ? step : 0.01;
    if (cost[k] < Infinity && d >= SEEN && d < SEEN + 20) starts.push(k);
    if (d < NEAR) goals.add(k);
  }
  return g.route(starts, (k) => goals.has(k), cost)?.cost ?? 999;
}

export function check(zone: Zone): string[] {
  const land = new Land(zone);
  const bad: string[] = [];
  const net = new RoadNet(zone.roads.filter((r) => r.kind !== 'lane'));
  const home = zone.sites.find((s) => s.kind === 'home')!;
  const reach = net.from(net.near(home));

  // Every town and base is joined by road. Hilltops have a track to the foot of the hill.
  for (const s of zone.sites) {
    if (s.kind === 'crash' || s.kind === 'landmark' || s.kind === 'platform' || s.high) continue;
    const k = net.near(s);
    const most = s.kind === 'radar' || s.kind === 'mast' ? 100 : Math.max(s.w, s.d) + 25;
    if (flat(net.spots[k], s) > most) bad.push(`${s.name}: no road (${Math.round(flat(net.spots[k], s))} m)`);
    else if (reach.far[k] === Infinity) bad.push(`${s.name}: road leads nowhere`);
  }

  // Roads are gentle and dry, and bridges are over water
  for (const road of zone.roads) {
    if (road.kind === 'lane') continue;
    const line = new Line(road.points);
    let [steep, wet] = [0, 0];
    for (let s = 0; s < line.length - 6; s += 3) {
      const [a, b] = [line.place(s), line.place(s + 6)];
      steep = Math.max(steep, Math.abs(land.floor(a.x, a.z) - land.floor(b.x, b.z)) / 6);
      if (land.floor(a.x, a.z) < 1.2) wet++;
    }
    if (steep > 0.24) bad.push(`${road.kind} too steep (${steep.toFixed(2)})`);
    if (wet) bad.push(`${road.kind} under water (${wet * 3} m)`);
  }
  for (const b of zone.bridges) {
    if (land.height(b.x, b.z) > -1) bad.push('bridge over dry land');
    const [c, s] = [Math.cos(b.yaw), Math.sin(b.yaw)];
    for (const k of [-1, 1]) {
      const end = { x: b.x + c * (b.half + 3) * k, z: b.z - s * (b.half + 3) * k };
      if (Math.abs(land.height(end.x, end.z) - b.y) > 1.3) bad.push(`bridge end off by ${(land.height(end.x, end.z) - b.y).toFixed(1)} m`);
    }
  }

  // Sites don't overlap, and none stands in the water or on a slope
  const real = zone.sites.filter((s) => s.kind !== 'landmark' && s.kind !== 'checkpoint');
  real.forEach((a, i) => {
    for (const b of real.slice(i + 1)) if (flat(a, b) < Math.max(a.w, a.d) + Math.max(b.w, b.d)) bad.push(`${a.name} and ${b.name} overlap`);
    if (a.kind === 'town' || a.kind === 'crash' || a.kind === 'platform') return;
    for (const [x, z] of [[-0.8, -0.8], [0.8, -0.8], [0.8, 0.8], [-0.8, 0.8], [0, 0]]) {
      const [c, s] = [Math.cos(a.yaw), Math.sin(a.yaw)];
      const y = land.height(a.x + x * a.w * c + z * a.d * s, a.z - x * a.w * s + z * a.d * c);
      if (Math.abs(y - a.y) > 1) bad.push(`${a.name} is not level (${(y - a.y).toFixed(1)} m)`);
    }
  });
  for (const u of zone.units) if (land.floor(u.x, u.z) < 0.5) bad.push(`${u.kind} in the water`);

  // The missions
  const jobs = new Set(zone.objectives.map((o) => o.job));
  if (zone.objectives.length < 5) bad.push(`only ${zone.objectives.length} objectives`);
  if (jobs.size < 4) bad.push(`only ${jobs.size} kinds of objective`);
  zone.objectives.forEach((a, i) => {
    for (const b of zone.objectives.slice(i + 1)) if (flat(a, b) < 120) bad.push(`${a.name} is on top of ${b.name}`);
    // There and back at three quarters of top speed, in half a tank
    if (flat(a, zone.home) * 2 > 0.5 * 8 * 60 * 30) bad.push(`${a.name} is out of reach`);
    if (Math.max(Math.abs(a.x), Math.abs(a.z)) > zone.edge) bad.push(`${a.name} is in the storm`);
  });
  if (zone.slides && zone.slides.length < 3) bad.push(`only ${zone.slides.length} rockslides`);
  if (!convoy(zone, net)) bad.push('no route for a convoy');
  const town = zone.sites.find((s) => s.kind === 'town');
  if (!town || reach.far[net.near(town)] === Infinity) bad.push('no route for an escort');

  for (const s of zone.sites) {
    if (!DEFENDED.includes(s.kind)) continue;
    const seen = exposure(land, s);
    if (seen > EXPOSED) bad.push(`${s.name}: no hidden way in (${Math.round(seen)} m in the open)`);
  }
  return bad;
}

/** The longest useful trip between two enemy places, all by road. */
export function convoy(zone: Zone, net = new RoadNet(zone.roads.filter((r) => r.kind !== 'lane'))): Spot[] | null {
  const ends = zone.sites.filter((s) => ['base', 'depot', 'port', 'prison'].includes(s.kind));
  let [best, way]: [number, Spot[] | null] = [700, null];
  for (const a of ends) {
    const { far, back } = net.from(net.near(a));
    for (const b of ends) {
      const k = net.near(b);
      if (far[k] === Infinity || far[k] <= best) continue;
      best = far[k];
      way = [];
      for (let q = k; q >= 0; q = back[q]) way.push(net.spots[q]);
    }
  }
  return way;
}
