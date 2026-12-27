// Finding ways across a map: for rivers, for roads, and for a pilot who doesn't want to be seen.
import { Line } from './land';
import { flat, type Spot } from './util';

/** A shortcut between two places on the grid, such as a bridge. */
export interface Shortcut {
  to: number;
  cost: number;
  /** The exact points it runs through, from here to there. */
  through: Spot[];
}

export class Grid {
  readonly n: number;
  constructor(readonly half: number, readonly step: number) {
    this.n = Math.round((half * 2) / step) + 1;
  }
  get size(): number {
    return this.n * this.n;
  }
  spot(k: number): Spot {
    return { x: (k % this.n) * this.step - this.half, z: Math.floor(k / this.n) * this.step - this.half };
  }
  at(p: Spot): number {
    const f = (v: number) => Math.min(this.n - 1, Math.max(0, Math.round((v + this.half) / this.step)));
    return f(p.z) * this.n + f(p.x);
  }

  /** The cheapest way from any of the starts to a goal. Costs are per step length; Infinity is a wall. */
  route(starts: number[], goal: (k: number) => boolean, cost: Float32Array, shortcuts?: Map<number, Shortcut[]>): { nodes: number[]; via: (Shortcut | null)[]; cost: number } | null {
    const { n } = this;
    const best = new Float64Array(this.size).fill(Infinity);
    const from = new Int32Array(this.size).fill(-1);
    const how = new Map<number, Shortcut>();
    // A heap: the cheapest place reached so far is always first
    const [keys, vals]: number[][] = [[], []];
    const push = (k: number, v: number) => {
      let i = keys.length;
      keys.push(k);
      vals.push(v);
      while (i) {
        const p = (i - 1) >> 1;
        if (vals[p] <= v) break;
        [keys[i], vals[i]] = [keys[p], vals[p]];
        i = p;
      }
      [keys[i], vals[i]] = [k, v];
    };
    const pop = (): [number, number] => {
      const top: [number, number] = [keys[0], vals[0]];
      const [k, v] = [keys.pop()!, vals.pop()!];
      const m = keys.length;
      if (m) {
        let i = 0;
        for (;;) {
          let c = i * 2 + 1;
          if (c >= m) break;
          if (c + 1 < m && vals[c + 1] < vals[c]) c++;
          if (vals[c] >= v) break;
          [keys[i], vals[i]] = [keys[c], vals[c]];
          i = c;
        }
        [keys[i], vals[i]] = [k, v];
      }
      return top;
    };
    for (const s of starts) {
      best[s] = 0;
      push(s, 0);
    }
    while (keys.length) {
      const [k, v] = pop();
      if (v > best[k]) continue;
      if (goal(k)) {
        const [nodes, via]: [number[], (Shortcut | null)[]] = [[], []];
        for (let q = k; q >= 0; q = from[q]) {
          nodes.unshift(q);
          via.unshift(how.get(q) ?? null);
        }
        return { nodes, via, cost: v };
      }
      const [i, j] = [k % n, Math.floor(k / n)];
      for (let b = -1; b <= 1; b++)
        for (let a = -1; a <= 1; a++) {
          if ((!a && !b) || i + a < 0 || j + b < 0 || i + a >= n || j + b >= n) continue;
          const q = k + b * n + a;
          const c = v + (a && b ? 1.4142 : 1) * (cost[q] + cost[k]) * 0.5;
          if (c < best[q]) {
            best[q] = c;
            from[q] = k;
            how.delete(q);
            push(q, c);
          }
        }
      for (const s of shortcuts?.get(k) ?? []) {
        const c = v + s.cost;
        if (c < best[s.to]) {
          best[s.to] = c;
          from[s.to] = k;
          how.set(s.to, s);
          push(s.to, c);
        }
      }
    }
    return null;
  }
}

/** Takes the steps out of a path over a grid. Fixed points stay where they are. */
export function relax(points: Spot[], fixed: Set<Spot>, times = 6): Spot[] {
  const l = points.map((p) => ({ ...p, f: fixed.has(p) }));
  for (let k = 0; k < times; k++)
    for (let i = 1; i < l.length - 1; i++) {
      if (l[i].f) continue;
      l[i].x = l[i].x * 0.4 + (l[i - 1].x + l[i + 1].x) * 0.3;
      l[i].z = l[i].z * 0.4 + (l[i - 1].z + l[i + 1].z) * 0.3;
    }
  return l.filter((p, i) => i === 0 || i === l.length - 1 || p.f || i % 2 === 0).map(({ x, z }) => ({ x, z }));
}

/** The roads as places joined to each other, for convoys and for the checks. */
export class RoadNet {
  readonly spots: Spot[] = [];
  readonly links: [number, number][][] = [];
  constructor(roads: { points: Spot[] }[]) {
    const ends: number[] = [];
    for (const r of roads) {
      let last = -1;
      const line = new Line(r.points);
      const n = Math.max(1, Math.round(line.length / 7));
      for (let i = 0; i <= n; i++) {
        const { x, z } = line.place((i / n) * line.length);
        const k = this.spots.push({ x, z }) - 1;
        this.links.push([]);
        if (last >= 0) this.join(last, k);
        else ends.push(k);
        last = k;
      }
      ends.push(last);
    }
    // Where a road ends on another, they meet
    for (const e of ends)
      this.spots.forEach((p, k) => {
        if (k !== e && flat(p, this.spots[e]) < 8) this.join(e, k);
      });
  }
  private join(a: number, b: number): void {
    const d = flat(this.spots[a], this.spots[b]);
    this.links[a].push([b, d]);
    this.links[b].push([a, d]);
  }
  near(p: Spot): number {
    let [best, k] = [1e9, 0];
    this.spots.forEach((q, i) => {
      const d = flat(p, q);
      if (d < best) [best, k] = [d, i];
    });
    return k;
  }
  /** Distances by road from one place to all others. Infinity where no road goes, or where `shut` says so. */
  from(start: number, shut?: (k: number) => boolean): { far: Float64Array; back: Int32Array } {
    const far = new Float64Array(this.spots.length).fill(Infinity);
    const back = new Int32Array(this.spots.length).fill(-1);
    far[start] = 0;
    // Small enough for a simple queue that revisits places when a shorter way turns up
    let now = [start];
    while (now.length) {
      const next: number[] = [];
      for (const k of now)
        for (const [q, d] of this.links[k])
          if (far[k] + d < far[q] - 1e-6 && !shut?.(q)) {
            far[q] = far[k] + d;
            back[q] = k;
            next.push(q);
          }
      now = next;
    }
    return { far, back };
  }
}
