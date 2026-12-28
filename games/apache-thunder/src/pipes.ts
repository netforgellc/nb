// Pipelines as one unbroken line: every piece starts where the last one ended. They climb over roads on trestles, stand on
// higher legs over dips, go through the ground under rivers, and run into each other at a Y.
import { Line, rounded } from './land';
import { relax, type Grid, type Shortcut } from './paths';
import { turned } from './sites';
import type { Trace } from './terrain';
import { flat, type Spot } from './util';
import type { Props, Site } from './zone';

/** Length of a piece, and how high the middle of the pipe is above the ground. */
const STEP = 8;
const LOW = 1.25;
/** Room for a lorry under the girder. */
const OVER = 6.5;
const CLIMB = 0.32;
/** The angle at which one pipe runs into another. The Y joint is modeled for this. */
const JOIN = (35 * Math.PI) / 180;

export interface Node extends Spot {
  y: number;
  /** How far the pipe is above the ground. */
  lift: number;
  /** Above the ground, not under it. */
  up: boolean;
  /** Something can stand here to hold it. */
  held: boolean;
}
export interface Pipe {
  from: string;
  nodes: Node[];
  /** Which line it runs into, and at which of its nodes. */
  into?: { pipe: number; node: number };
}
interface Needs {
  grid: Grid;
  base: Float32Array;
  shortcuts: Map<number, Shortcut[]>;
  open: (p: Spot) => number;
  height: (p: Spot) => number;
  roadway: Trace;
  trackway: Trace;
  bank: Trace;
  sites: Site[];
  solids: { x: number; z: number; r: number }[];
  props: Props;
}

/** Takes sharp bends out of a line, except out of its last few points. */
function gentle(l: Spot[], keep: number): Spot[] {
  const line = new Line(l);
  const n = Math.ceil(line.length / 4);
  const p: Spot[] = Array.from({ length: n + 1 }, (_, i) => line.place((i / n) * line.length));
  const last = n - (keep ? 5 : 0);
  for (let k = 0; k < 60; k++)
    for (let i = 1; i < last; i++) {
      const [a, b] = [p[i - 1], p[i + 1]];
      const turn = Math.abs(Math.atan2((p[i].x - a.x) * (b.z - p[i].z) - (p[i].z - a.z) * (b.x - p[i].x), (p[i].x - a.x) * (b.x - p[i].x) + (p[i].z - a.z) * (b.z - p[i].z)));
      if (turn > 0.09) p[i] = { x: p[i].x * 0.5 + (a.x + b.x) * 0.25, z: p[i].z * 0.5 + (a.z + b.z) * 0.25 };
    }
  return p;
}

/** Lays pipes from each of the places to the last one. */
export function layPipes(from: Site[], to: Site, w: Needs): Pipe[] {
  const { grid, height, roadway, trackway, bank, open, solids } = w;
  const outside = (p: Spot) =>
    Math.min(1e9, ...w.sites.filter((s) => s.kind !== 'landmark' && s.kind !== 'platform').map((s) => {
      const [dx, dz, c, q] = [p.x - s.x, p.z - s.z, Math.cos(s.yaw), Math.sin(s.yaw)];
      return s.kind === 'town' ? Math.hypot(dx, dz) - s.w : Math.max(Math.abs(dx * c - dz * q) - s.w, Math.abs(dx * q + dz * c) - s.d);
    }));
  const taken = (p: Spot) => outside(p) < 3 || solids.some((s) => flat(s, p) < s.r + 3);
  const steep = (p: Spot) => {
    const l = [height(p), ...Array.from({ length: 8 }, (_, k) => height({ x: p.x + Math.cos((k * Math.PI) / 4) * 6, z: p.z + Math.sin((k * Math.PI) / 4) * 6 }))];
    return Math.max(...l) - Math.min(...l);
  };
  const cost = w.base.map((c, k) => {
    if (!Number.isFinite(c)) return c;
    const p = grid.spot(k);
    // Dear next to a road, so that they cross it straight and don't run along it
    return c * (roadway.at(p) < 10 || trackway.at(p) < 8 ? 14 : roadway.at(p) < 18 || trackway.at(p) < 14 ? 5 : 1) * (1 + 5 * Math.max(0, steep(p) - 0.9)) * (taken(p) ? 40 : 1);
  });
  const ends = new Set([[-to.w - 14, 6], [to.w + 14, 6], [-32, to.d + 16], [32, to.d + 16]].map(([x, z]) => open(turned(to, x, z))));
  const pipes: Pipe[] = [];
  /** Just outside a place's wall, the nearest spot to `p`. */
  const wall = (s: Site, p: Spot): Spot => {
    const [dx, dz, c, q] = [p.x - s.x, p.z - s.z, Math.cos(s.yaw), Math.sin(s.yaw)];
    const [x, z] = [dx * c - dz * q, dx * q + dz * c];
    const [a, b] = [Math.max(-s.w + 5, Math.min(s.w - 5, x)), Math.max(-s.d + 5, Math.min(s.d - 5, z))];
    return Math.abs(x) - s.w > Math.abs(z) - s.d ? turned(s, Math.sign(x) * (s.w + 3.6), b) : turned(s, a, Math.sign(z) * (s.d + 3.6));
  };

  /** Works out how high the pipe runs. `last` is the height it has to end at. */
  const level = (points: Spot[], tail: Spot[], last?: number, sunk = new Set<number>()): Node[] => {
    const line = new Line(gentle([...rounded(relax(points, new Set(), 14), 2), ...tail], tail.length));
    const n = Math.max(3, Math.round(line.length / STEP));
    const ds = line.length / n;
    const at = Array.from({ length: n + 1 }, (_, i) => line.place(i * ds));
    if (tail.length) at[n] = { ...at[n], ...tail[tail.length - 1] };
    const up = at.map((p) => bank.at(p) >= 7 && !taken(p));
    const held = at.map((p) => roadway.at(p) > 6 && trackway.at(p) > 5);
    // Over a road it goes only where the way across is short, and under it otherwise
    for (let i = 0; i <= n; ) {
      let j = i;
      while (j <= n && held[j] === held[i]) j++;
      if (!held[i] && (j - i > 3 || sunk.has(i))) up.fill(false, i, j);
      i = j;
    }
    // How high it has to be every 1.6 m, with ramps up to the roads
    const F = 5;
    const fine = Array.from({ length: n * F + 1 }, (_, i) => {
      const p = line.place((i * ds) / F);
      if (!up[Math.floor(i / F)] || !up[Math.ceil(i / F)]) return -1e9;
      return height(p) + (roadway.at(p) < 4.5 ? OVER : trackway.at(p) < 3.5 ? OVER - 0.7 : LOW);
    });
    for (let i = 1; i < fine.length; i++) fine[i] = Math.max(fine[i], fine[i - 1] - (CLIMB * ds) / F);
    for (let i = fine.length - 2; i >= 0; i--) fine[i] = Math.max(fine[i], fine[i + 1] - (CLIMB * ds) / F);
    const y = at.map((_, i) => fine[i * F]);
    for (let k = 0; k < 2; k++)
      for (let i = 0; i < n; i++) {
        let more = 0;
        for (let t = 1; t < F; t++) more = Math.max(more, fine[i * F + t] - (y[i] + ((y[i + 1] - y[i]) * t) / F));
        if (more > 0.1) [y[i], y[i + 1]] = [y[i] + more, y[i + 1] + more];
      }
    if (last !== undefined) y[n] = Math.max(last, y[n]);
    for (let i = 1; i <= n; i++) if (up[i] && up[i - 1]) y[i] = Math.max(y[i], y[i - 1] - CLIMB * ds);
    for (let i = n - 1; i >= 0; i--) if (up[i] && up[i + 1]) y[i] = Math.max(y[i], y[i + 1] - CLIMB * ds);
    // Stretches too short to be worth coming up for stay under the ground
    for (let i = 0; i <= n; ) {
      let j = i;
      while (j <= n && up[j] === up[i]) j++;
      if (up[i] && j - i < 4) up.fill(false, i, j);
      i = j;
    }
    // An end that would hang in the air, because a road is right next to it: under that road, then
    for (let i = 0; i <= n; i++) {
      if (!up[i] || (up[i - 1] && up[i + 1]) || (i === n && last !== undefined) || y[i] - height(at[i]) < 2.1 || sunk.size > 5) continue;
      const step = up[i + 1] ? 1 : -1;
      let j = i;
      while (up[j] && held[j]) j += step;
      if (!up[j]) continue;
      while (j > 0 && !held[j - 1]) j--;
      if (!sunk.has(j)) return level(points, tail, last, new Set([...sunk, j]));
    }
    return at.map((p, i) => ({ x: p.x, z: p.z, y: y[i], lift: y[i] - height(p), up: up[i], held: held[i] }));
  };

  /** Where a line that comes near another can run into it: a little further along, on the side it comes from. */
  const join = (points: Spot[], f: Site): Pipe | null => {
    for (let cut = 1; cut < points.length; cut++) {
      const p = points[cut];
      let [low, which, near] = [20, -1, 0];
      pipes.forEach((q, a) => q.nodes.forEach((o, b) => {
        const d = flat(o, p);
        if (o.up && d < low) [low, which, near] = [d, a, b];
      }));
      if (which < 0) continue;
      const main = pipes[which].nodes;
      for (let j = near + 3; j < Math.min(main.length - 2, near + 16); j++) {
        const [a, o, b] = [main[j - 1], main[j], main[j + 1]];
        if (![a, o, b].every((q) => q.up && q.held && q.lift < 2.05) || pipes.some((q) => q.into?.pipe === which && Math.abs(q.into.node - j) < 4)) continue;
        const l = flat(o, b);
        const [dx, dz] = [(b.x - o.x) / l, (b.z - o.z) / l];
        const before = points[Math.max(0, cut - 2)];
        const side = Math.sign((before.x - o.x) * -dz + (before.z - o.z) * dx) || 1;
        const [c, s] = [Math.cos(JOIN), Math.sin(JOIN) * side];
        const back = (d: number) => ({ x: o.x + (-dx * c - dz * s) * d, z: o.z + (-dz * c + dx * s) * d });
        if ([8, 16, 24].some((d) => taken(back(d)) || bank.at(back(d)) < 9 || roadway.at(back(d)) < 9)) continue;
        const nodes = level([...points.slice(0, cut), back(26)], [back(18), back(9), { x: o.x, z: o.z }], o.y);
        const n = nodes.length - 1;
        if (Math.abs(nodes[n].y - o.y) > 0.25 || !nodes[n - 1].up || !nodes[n - 2].up) continue;
        Object.assign(nodes[n], { y: o.y, up: true });
        return { from: f.name, nodes, into: { pipe: which, node: j } };
      }
    }
    return null;
  };

  for (const f of [...from].sort((a, b) => flat(a, to) - flat(b, to))) {
    const starts = [open(turned(f, f.w + 16, 0)), open(turned(f, -f.w - 16, 0))];
    const way = (goal: (k: number) => boolean, dear: Float32Array) => {
      const found = grid.route(starts, goal, dear, w.shortcuts);
      if (!found) return null;
      const l = found.nodes.flatMap((k, i) => found.via[i]?.through ?? [grid.spot(k)]);
      return [wall(f, l[0]), ...l, ...(ends.has(found.nodes[found.nodes.length - 1]) ? [wall(to, l[l.length - 1])] : [])];
    };
    const near = new Set<number>();
    for (const q of pipes) for (const o of q.nodes) if (o.up) near.add(grid.at(o));
    const points = way((k) => ends.has(k) || near.has(k), cost);
    if (!points) continue;
    let pipe = pipes.length ? join(points, f) : null;
    if (!pipe) {
      // On its own all the way, keeping off the others
      const apart = cost.map((c, k) => (pipes.some((q) => q.nodes.some((o) => flat(o, grid.spot(k)) < 11)) ? c * 60 : c));
      const alone = pipes.length ? way((k) => ends.has(k), apart) : points;
      if (alone) pipe = { from: f.name, nodes: level(alone, []) };
    }
    if (pipe) pipes.push(pipe);
  }
  pipes.forEach((p) => set(p, pipes, w));
  return pipes;
}

/** Puts the pieces of one line on the map. */
function set({ nodes, into }: Pipe, pipes: Pipe[], { props, height, solids }: Needs): void {
  const yaw = (a: Spot, b: Spot) => Math.atan2(a.z - b.z, b.x - a.x);
  nodes.forEach((a, i) => {
    if (!a.up) return;
    const [was, b] = [nodes[i - 1], nodes[i + 1]];
    const joined = into && i === nodes.length - 1;
    if (b?.up) {
      const l = flat(a, b);
      props.put(a.held && b.held ? 'pipeline' : 'pipe_span', (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, yaw(a, b), 1, [Math.atan2(b.y - a.y, l), Math.hypot(l, b.y - a.y) / STEP, 1]);
      solids.push({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, r: 4.5 });
    }
    const way = was?.up ? (b?.up ? yaw(was, b) : yaw(was, a)) : b ? yaw(a, b) : 0;
    // It comes out of the ground, or goes into it
    if (!joined && !(was?.up && b?.up)) props.put('pipe_mouth', a.x, a.y, a.z, was?.up ? way + Math.PI : way);
    else if (!joined && a.held) {
      if (a.lift < 2.1) props.put('pipe_stand', a.x, a.y, a.z, way);
      else props.put('pipe_tower', a.x, height(a), a.z, way, 1, [0, 1, (a.lift - 0.45) / 6]);
    }
    if (joined && was) {
      const main = pipes[into.pipe].nodes;
      const [o, next] = [main[into.node], main[into.node + 1]];
      const turn = yaw(o, next);
      // Which side of the main line it comes from
      const side = (was.x - o.x) * Math.sin(turn) + (was.z - o.z) * Math.cos(turn);
      props.put(side > 0 ? 'pipe_y_a' : 'pipe_y_b', o.x, o.y, o.z, turn);
    }
  });
}
