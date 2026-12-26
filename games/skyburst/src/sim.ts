// The firework rules, with no drawing in here so they can be tested on their own.
// A design is plain data. The same design and seed always give exactly the same burst.

export type Vec = [number, number, number];
export const GRAVITY = 9.81;
/** How strongly air slows the whole shell on its way up. */
export const SHELL_DRAG = 0.35;

export type Layout = 'sphere' | 'ring' | 'heart' | 'spiral' | 'hand';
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
  /** For layout 'hand': across and up from the middle, -1 to 1, and each star's own color. */
  spots?: Vec[];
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
  /** Size of the burst where an ordinary shell's is 1. */
  pop?: number;
  /** Set for rockets: they are pushed all the way up instead of thrown. */
  motor?: Motor;
  /** No burst powder: it goes up, comes down, and that is all. */
  dud?: boolean;
}
export interface Motor {
  /** Push, in metres per second squared, and for how long. */
  accel: number;
  burn: number;
  drag: number;
  /** 0 flies straight, 1 is hopeless. */
  wobble: number;
  color: number;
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
  /** Rockets only: where it is every STEP seconds. */
  track?: Vec[];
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
  // Placed by hand: flat, upright and facing the shore, like the heart below
  if (layer.layout === 'hand') return (layer.spots ?? []).map(([x, y]) => [x, y, 0]);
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
      // A picture has to stay readable, so its stars fly almost exactly where they were put
      if (layer.layout === 'hand') return d.map((x) => (x + (rnd() - 0.5) * 0.012) * layer.speed) as Vec;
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

export const STEP = 0.02;
/** Follow a rocket. A badly balanced one spirals, drifts off course, and can skip across the lake. */
export function follow(start: Vec, aim: Vec, m: Motor, until: number, rnd: () => number, ground: (x: number, z: number) => number): { track: Vec[]; lands: Flight['lands'] } {
  // Two directions across the way it points
  const flat = Math.hypot(aim[1], aim[2]) || 1;
  const side: Vec = [0, aim[2] / flat, -aim[1] / flat].map((v, i) => (flat < 0.01 ? [0, 1, 0][i] : v)) as Vec;
  const other: Vec = [aim[1] * side[2] - aim[2] * side[1], aim[2] * side[0] - aim[0] * side[2], aim[0] * side[1] - aim[1] * side[0]];
  const [turn, off] = [rnd() * 6.283, rnd() * 6.283];
  const across = (a: number, k: number): Vec => side.map((s, i) => (s * Math.cos(a) + other[i] * Math.sin(a)) * k) as Vec;
  const p = [...start];
  const v = aim.map((a) => a * 6);
  const track: Vec[] = [[...start]];
  let skipped = false;
  for (let t = STEP; t <= until + STEP; t += STEP) {
    if (t < m.burn) {
      const stray = across(off, m.wobble * m.wobble * t * 1.5);
      const dir = aim.map((a, i) => a + stray[i]);
      if (skipped) dir[1] = Math.abs(dir[1]) + 0.15;
      const long = Math.hypot(...dir);
      for (let i = 0; i < 3; i++) v[i] += (dir[i] / long) * m.accel * STEP;
    }
    for (let i = 0; i < 3; i++) v[i] *= Math.exp(-m.drag * STEP);
    v[1] -= GRAVITY * STEP;
    for (let i = 0; i < 3; i++) p[i] += v[i] * STEP;
    const swirl = across(turn + t * 13, m.wobble * 3.2 * Math.min(1, t / 0.9));
    const at = p.map((x, i) => x + swirl[i]) as Vec;
    const land = ground(at[0], at[2]);
    if (t > 0.1 && land !== -Infinity && at[1] <= Math.max(0, land)) {
      if (land >= 0 || t >= m.burn) return { track, lands: { time: t, at: [at[0], Math.max(0, land), at[2]], wet: land < 0 } };
      // Motor still burning: it skips off the water
      p[1] += 0.2 - at[1];
      at[1] = 0.2;
      v[1] = Math.abs(v[1]) * 0.5 + 2;
      skipped = true;
    }
    track.push(at);
  }
  return { track, lands: null };
}
/** Where a flight is at time t, resting where it came down. */
export function flightAt(f: Flight, t: number): Vec {
  const s = Math.max(0, Math.min(t, f.lands?.time ?? f.fuse));
  if (!f.track) return pathAt(f.start, f.velocity, SHELL_DRAG, s);
  const i = Math.min(f.track.length - 1, Math.floor(s / STEP));
  const next = f.track[Math.min(f.track.length - 1, i + 1)];
  const k = s / STEP - Math.floor(s / STEP);
  return f.track[i].map((v, n) => v + (next[n] - v) * k) as Vec;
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
  const until = design.dud ? 20 : design.fuse;
  const run = design.motor && follow(start, aim, design.motor, until, rnd, ground);
  const lands = run ? run.lands : landing(start, velocity, until, ground);
  const track = run?.track;
  const dud = !!design.dud;
  if (dud || lands?.wet) {
    const fuse = dud ? (lands?.time ?? 20) : design.fuse;
    return { start, velocity, fuse, dud, track, bursts: [], lands, end: (lands?.time ?? fuse) + 3 };
  }
  const at: Vec = lands ? [lands.at[0], lands.at[1] + 0.3, lands.at[2]] : track ? track[Math.min(track.length - 1, Math.round(design.fuse / STEP))] : pathAt(start, velocity, SHELL_DRAG, design.fuse);
  if (design.mini && !design.layers.length) return { start, velocity, fuse: design.fuse, dud, bursts: [], lands, end: design.fuse + 2 };
  const bursts: Burst[] = [{ time: design.fuse, at, size: design.mini ?? design.pop ?? 1, layers: pack(design.layers, rnd) }];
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
  return { start, velocity, fuse: design.fuse, dud, track, bursts, lands, end };
}
