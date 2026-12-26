// The firework rules, with no drawing in here so they can be tested on their own.
// A design is plain data. The same design and seed always give exactly the same burst.

export type Vec = [number, number, number];
export const GRAVITY = 9.81;
/** How strongly air slows the whole shell on its way up. */
export const SHELL_DRAG = 0.35;

export type Layout = 'sphere' | 'ring' | 'heart' | 'spiral';
export interface StarLayer {
  count: number;
  layout: Layout;
  /** Speed out of the burst, metres per second. */
  speed: number;
  /** Air drag. High values stop stars quickly and give a crisp, round ball. */
  drag: number;
  /** How long the stars burn, in seconds. */
  burn: number;
  color: number;
  colorTo?: number;
  /** How long the sparks behind each star last, in seconds. 0 = no trail. */
  trail: number;
  strobe?: boolean;
  crackle?: boolean;
  /** Star size in metres. */
  size: number;
  /** Which layer of the shell these came from, for the bench's preview. */
  from?: string;
}
export interface ShellDesign {
  name: string;
  /** Speed out of the mortar tube, metres per second. */
  lift: number;
  /** Seconds from launch to burst. */
  fuse: number;
  layers: StarLayer[];
  /** Smaller shells packed inside, which burst a moment later. */
  inserts: { count: number; delay: number; speed: number; layers: StarLayer[] }[];
  tail: { color: number; size: number; whistle: boolean; colorTo?: number; trail?: number; strobe?: boolean } | null;
  /** Set for a Roman candle's shot: how big its pop is, where a whole shell is 1. Without stars it just burns out. */
  mini?: number;
  /** No burst powder: it goes up, comes down, and that is all. */
  dud?: boolean;
}
export interface Burst {
  time: number;
  at: Vec;
  size: number;
  layers: { layer: StarLayer; velocities: Vec[] }[];
}
export interface Flight {
  start: Vec;
  velocity: Vec;
  fuse: number;
  bursts: Burst[];
  dud: boolean;
  /** Set when the shell comes back down before its fuse runs out. In the lake, it never bursts. */
  lands: { time: number; at: Vec; wet: boolean } | null;
  /** Seconds from launch until the last spark is gone. */
  end: number;
}

/** A small seeded random number generator (mulberry32). */
export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Where something is after t seconds, with gravity and air drag. fx.ts does the same sum on the GPU. */
export function pathAt(from: Vec, v: Vec, drag: number, t: number): Vec {
  const e = (1 - Math.exp(-drag * t)) / drag;
  return [
    from[0] + v[0] * e,
    from[1] + v[1] * e - (GRAVITY * (t - e)) / drag,
    from[2] + v[2] * e,
  ];
}

function directions(layer: StarLayer, rnd: () => number): Vec[] {
  const out: Vec[] = [];
  const spin = rnd() * Math.PI * 2;
  const tilt = 0.5 + rnd() * 0.7;
  for (let i = 0; i < layer.count; i++) {
    const u = i / layer.count;
    if (layer.layout === 'heart') {
      // Drawn upright and facing the shore, so it reads as a heart from where people stand
      const a = u * Math.PI * 2;
      const y = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a);
      out.push([Math.sin(a) ** 3, (y + 2.5) / 16, 0]);
    } else if (layer.layout === 'spiral') {
      // Two turns, with the stars evenly spaced along the line
      const r = 0.1 + 0.9 * Math.sqrt(u);
      const a = r * Math.PI * 4 + spin;
      out.push([Math.cos(a) * r, Math.sin(a) * r * 0.94, Math.sin(a) * r * 0.34]);
    } else if (layer.layout === 'ring') {
      const a = (i / layer.count) * Math.PI * 2;
      const x = Math.cos(a);
      const y = Math.sin(a) * Math.sin(tilt);
      const z = Math.sin(a) * Math.cos(tilt);
      out.push([x * Math.cos(spin) + z * Math.sin(spin), y, z * Math.cos(spin) - x * Math.sin(spin)]);
    } else {
      // Points spread evenly over a ball
      const y = 1 - (2 * (i + 0.5)) / layer.count;
      const r = Math.sqrt(1 - y * y);
      const a = i * 2.399963 + spin;
      out.push([Math.cos(a) * r, y, Math.sin(a) * r]);
    }
  }
  return out;
}

function pack(layers: StarLayer[], rnd: () => number): Burst['layers'] {
  return layers.map((layer) => ({
    layer,
    velocities: directions(layer, rnd).map((d) => {
      const s = layer.speed * (0.95 + rnd() * 0.1);
      const j = () => (rnd() - 0.5) * 0.06;
      return [(d[0] + j()) * s, (d[1] + j()) * s, (d[2] + j()) * s] as Vec;
    }),
  }));
}

/** When and where a shell comes back down, if that happens within `until` seconds. */
export function landing(start: Vec, velocity: Vec, until: number, ground: (x: number, z: number) => number): Flight['lands'] {
  for (let t = 0.1; t < until; t += 0.02) {
    const p = pathAt(start, velocity, SHELL_DRAG, t);
    const land = ground(p[0], p[2]);
    if (p[1] > (land === -Infinity ? land : Math.max(0, land))) continue;
    return { time: t, at: p, wet: land < 0 };
  }
  return null;
}

/** Longest time any star, trail or crackle in these layers can still be glowing. */
const lasting = (layers: StarLayer[]) =>
  Math.max(0.5, ...layers.map((l) => l.burn * 1.12 + Math.max(l.trail * 1.5, l.crackle ? 1.3 : 0)));

/**
 * Work out a whole flight. `aim` is the direction the tube points and must have length 1.
 * `ground` gives the height of the land, with anything below 0 being lake.
 */
export function fly(
  design: ShellDesign,
  start: Vec,
  aim: Vec,
  seed: number,
  ground: (x: number, z: number) => number = () => -Infinity,
): Flight {
  const rnd = random(seed);
  const velocity = aim.map((a) => a * design.lift) as Vec;
  const lands = landing(start, velocity, design.dud ? 20 : design.fuse, ground);
  const dud = !!design.dud;
  if (dud || lands?.wet) {
    const fuse = dud ? (lands?.time ?? 20) : design.fuse;
    return { start, velocity, fuse, dud, bursts: [], lands, end: (lands?.time ?? fuse) + 3 };
  }
  const at: Vec = lands ? [lands.at[0], lands.at[1] + 0.3, lands.at[2]] : pathAt(start, velocity, SHELL_DRAG, design.fuse);
  if (design.mini && !design.layers.length) return { start, velocity, fuse: design.fuse, dud, bursts: [], lands, end: design.fuse + 2 };
  const bursts: Burst[] = [{ time: design.fuse, at, size: design.mini ?? 1, layers: pack(design.layers, rnd) }];
  let end = design.fuse + lasting(design.layers);
  for (const ins of design.inserts) {
    for (let i = 0; i < ins.count; i++) {
      const a = (i / ins.count) * Math.PI * 2 + rnd();
      const v: Vec = [Math.cos(a) * ins.speed, 6, Math.sin(a) * ins.speed];
      const time = ins.delay + i * 0.28;
      const p = pathAt(at, v, 0.8, time);
      const land = ground(p[0], p[2]);
      if (land !== -Infinity) p[1] = Math.max(p[1], Math.max(0, land) + 0.3);
      bursts.push({ time: design.fuse + time, at: p, size: 0.6, layers: pack(ins.layers, rnd) });
      end = Math.max(end, design.fuse + time + lasting(ins.layers));
    }
  }
  bursts.sort((a, b) => a.time - b.time);
  return { start, velocity, fuse: design.fuse, dud, bursts, lands, end };
}
