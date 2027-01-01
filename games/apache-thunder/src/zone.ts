// What a map is. A recipe (coast.ts) or a hand-made plan (proof.ts) fills this in, and everything else reads it.
import type { Settled } from './nomads';
import type { Pipe } from './pipes';
import type { Kind } from './sim';
import { rng, type Point, type Spot } from './util';

/** Things that stand on the ground and are too solid to see, shoot or fly through. */
export interface Block extends Spot {
  /** Half sizes along its own axes, and its turn. */
  w: number;
  d: number;
  yaw: number;
  top: number;
}
export interface Bridge extends Point {
  /** Its own x axis runs along the road. */
  yaw: number;
  /** Half its length. */
  half: number;
  /** Carries the railway instead of a road. */
  rail?: boolean;
}
export interface Road {
  /** Tracks are bare earth. Lanes are too, and only houses use them. */
  kind: 'road' | 'track' | 'lane';
  points: Spot[];
}
export type SiteKind = 'home' | 'town' | 'base' | 'depot' | 'power' | 'sam' | 'radar' | 'mast' | 'prison' | 'port' | 'field' | 'refinery' | 'platform' | 'checkpoint' | 'crash' | 'landmark';
export interface Site extends Point {
  kind: SiteKind;
  name: string;
  yaw: number;
  /** Half its size, before turning. */
  w: number;
  d: number;
  /** Up on the rim, where no road goes. */
  high?: boolean;
}
/** The railway: a loop that ends where it starts, with the height of the track at every point. */
export interface Rail {
  points: Spot[];
  y: number[];
}
/** A channel boats can use, down to the sea, and what waits on it. */
export interface Canal {
  points: Spot[];
  part: 'patrol' | 'mixed' | 'ambush';
}
export interface Unit extends Spot {
  kind: Kind;
  yaw: number;
  /** In the reeds: nobody points it out until it fires. */
  hidden?: boolean;
  /** Buildings block sight: half width, half depth, height. */
  solid?: [number, number, number];
  /** Drives up and down a road: which one, between where and where, starting at. */
  patrol?: { road: number; from: number; to: number; s: number };
}
export type Job = 'destroy' | 'rescue' | 'hunt' | 'protect' | 'capture';
export interface Objective extends Spot {
  job: Job;
  name: string;
}
export interface Zone {
  seed: number;
  /** How many maps were thrown away before this one passed its checks. */
  tries: number;
  name: string;
  /** The ground runs from -half to half, with a height every `cell` meters, `side` of them each way. */
  half: number;
  cell: number;
  side: number;
  /** The storm turns you back this far from the middle. */
  edge: number;
  h: Float32Array;
  /** For painting the ground: road, track, damp, yard. */
  paint: Uint8Array;
  /** And: fields, dry riverbed, open sky, rocky. */
  more: Uint8Array;
  roads: Road[];
  bridges: Bridge[];
  rail?: Rail;
  /** The lake behind the dam: everything north of `z` has its water at `y`. When the dam breaks, the low land floods to `flood`. */
  lake?: Spot & { half: number; y: number; flood: number };
  canals?: Canal[];
  /** The way boats go round the lake. */
  round?: Spot[];
  /** Shuts one channel off above a town. */
  floodgate?: Spot & { yaw: number; half: number; town: Spot & { r: number } };
  /** The patrol boat you can steal. */
  moored?: Spot & { yaw: number };
  /** Green country with grey rock, instead of desert. */
  green?: boolean;
  /** Moonlight, and whatever shines by itself. */
  night?: boolean;
  /** Loose boulders on top of a rock, and the piece of road they fall on. */
  slides?: (Spot & { to: Spot })[];
  sites: Site[];
  blocks: Block[];
  units: Unit[];
  crew: Spot[];
  /** Model name to x, y, z, turn, size, over and over. */
  props: Record<string, Float32Array>;
  /** For things that don't just stand upright: how far the +x end is tilted up, and how far they are stretched along x and y. */
  lean?: Record<string, Float32Array>;
  /** The lines behind the pipeline pieces. */
  pipes?: Pipe[];
  /** Oases and Bedouin camps with everybody who lives there, and the way a caravan takes. */
  settled?: Settled[];
  trail?: Spot[];
  home: Spot;
  /** Where the zone's final target will lie. */
  anchorage: Spot | null;
  objectives: Objective[];
  /** How much harder than the coast, which is 0. */
  hard?: number;
  /** How much harder guns hit here, if not by `hard`. Below 0 they hit softer. */
  guns?: number;
  /** Where you learn to fly. Seconds that guns need to find their aim once they can shoot at you, how much longer missiles take
   *  to lock on, and repair crates to pick up. Zones without this are as hard as they come. */
  mercy?: { aim: number; lock: number };
  /** The proof's mission, with its own goals. */
  mission: boolean;
  /** What the checks found wrong. Empty for a good map. */
  faults: string[];
}

/** Which way the launcher off the map lies, always somewhere north. The rocks beside the rim's targets stand on that side. */
export const launcher = (seed: number): number => Math.PI + (rng(seed ^ 0x1f7)() - 0.5) * 1.6;

/** A list of models to stand on the map, while it is being made. */
export class Props {
  private lists = new Map<string, number[]>();
  private leans = new Map<string, number[]>();
  /** Saved games know things by their number, which follows from the order of the names. These come first, as in the first release. */
  hold(...names: string[]): this {
    for (const n of names) if (!this.lists.has(n)) this.lists.set(n, []);
    return this;
  }
  /** Either all things of one name lean, or none. */
  put(name: string, x: number, y: number, z: number, yaw = 0, s = 1, lean?: [number, number, number]): void {
    let l = this.lists.get(name);
    if (!l) this.lists.set(name, (l = []));
    l.push(x, y, z, yaw, s);
    if (lean) this.leans.set(name, [...(this.leans.get(name) ?? []), ...lean]);
  }
  leaning(): Record<string, Float32Array> {
    return Object.fromEntries([...this.leans].map(([k, v]) => [k, new Float32Array(v)]));
  }
  done(): Record<string, Float32Array> {
    return Object.fromEntries([...this.lists].filter(([, v]) => v.length).map(([k, v]) => [k, new Float32Array(v)]));
  }
}

/** How open each point is to the sky, so that hollows and the feet of cliffs are darker. Every other point, then filled in. */
export function openSky(h: Float32Array, side: number, cell: number, more: Uint8Array): void {
  const ring = [2, 4, 8].flatMap((r) => [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [Math.round(Math.cos(k * 0.785) * r), Math.round(Math.sin(k * 0.785) * r), r]));
  const n = (side + 1) >> 1;
  const half = new Float32Array(n * n);
  const jump = new Int32Array(ring.length);
  const by = new Float32Array(ring.length);
  ring.forEach(([a, b, r], i) => {
    jump[i] = b * side + a;
    by[i] = 1 / (r * cell);
  });
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      // The outermost ring of the map copies its neighbors
      const k = Math.min(side - 9, Math.max(8, j * 2)) * side + Math.min(side - 9, Math.max(8, i * 2));
      const y = h[k];
      let sum = 0;
      for (let q = 0; q < jump.length; q++) {
        const up = (h[k + jump[q]] - y) * by[q];
        if (up > 0) sum += up > 1.6 ? 1.6 : up;
      }
      half[j * n + i] = 255 * Math.max(0, 1 - (sum / jump.length) * 1.5);
    }
  for (let j = 0; j < side; j++)
    for (let i = 0; i < side; i++) {
      const [a, b, c, d] = [i >> 1, (i + 1) >> 1, (j >> 1) * n, ((j + 1) >> 1) * n];
      more[(j * side + i) * 4 + 2] = (half[c + a] + half[c + b] + half[d + a] + half[d + b]) / 4;
    }
}
