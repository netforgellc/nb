// The firework rules, with no drawing in here so they can be tested on their own.
// A design is plain data. The same design and seed always give exactly the same burst.

export type Vec = [number, number, number];
export const GRAVITY = 9.81;
/** How strongly air slows the whole shell on its way up. */
export const SHELL_DRAG = 0.35;

export interface StarLayer {
  count: number;
  layout: 'sphere' | 'ring';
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
}
export interface ShellDesign {
  name: string;
  /** Speed out of the mortar tube, metres per second. */
  lift: number;
  /** Seconds from launch to burst. */
  fuse: number;
  layers: StarLayer[];
  /** Smaller shells packed inside, which burst a moment later. */
  inserts?: { count: number; delay: number; speed: number; layers: StarLayer[] };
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
    if (layer.layout === 'ring') {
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

/** Longest time any star, trail or crackle in these layers can still be glowing. */
const lasting = (layers: StarLayer[]) =>
  Math.max(...layers.map((l) => l.burn * 1.12 + Math.max(l.trail * 1.5, l.crackle ? 1.3 : 0)));

/** Work out a whole flight. `aim` is the direction the tube points and must have length 1. */
export function fly(design: ShellDesign, start: Vec, aim: Vec, seed: number): Flight {
  const rnd = random(seed);
  const velocity = aim.map((a) => a * design.lift) as Vec;
  const at = pathAt(start, velocity, SHELL_DRAG, design.fuse);
  const bursts: Burst[] = [{ time: design.fuse, at, size: 1, layers: pack(design.layers, rnd) }];
  let end = design.fuse + lasting(design.layers);
  const ins = design.inserts;
  if (ins) {
    for (let i = 0; i < ins.count; i++) {
      const a = (i / ins.count) * Math.PI * 2 + rnd();
      const v: Vec = [Math.cos(a) * ins.speed, 6, Math.sin(a) * ins.speed];
      const time = ins.delay + i * 0.28;
      bursts.push({
        time: design.fuse + time,
        at: pathAt(at, v, 0.8, time),
        size: 0.6,
        layers: pack(ins.layers, rnd),
      });
      end = Math.max(end, design.fuse + time + lasting(ins.layers));
    }
  }
  return { start, velocity, fuse: design.fuse, bursts, end };
}
