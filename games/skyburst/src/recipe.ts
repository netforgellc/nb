// What a player builds at the bench, and what it turns into. A recipe lists parts, never effects:
// "willow" is something the game notices afterwards. No drawing in here, so it can all be tested.
import type { Layout, ShellDesign, StarLayer, Vec } from './sim';
import { cleanSpots, inks, MID, type Spot } from './spots';

export const COLORS = [
  { name: 'Red', hex: 0xff1208 },
  { name: 'Orange', hex: 0xff6a14 },
  { name: 'Gold', hex: 0xffa63a },
  { name: 'Lemon', hex: 0xfff02e },
  { name: 'Green', hex: 0x0cff48 },
  { name: 'Aqua', hex: 0x18c8ff },
  { name: 'Blue', hex: 0x1f55ff },
  { name: 'Purple', hex: 0x9a28ff },
  { name: 'Pink', hex: 0xff3aa8 },
  { name: 'White', hex: 0xe8efff },
];
/** Wrapper colors. The first ones are plain paper. The rest are earned, and have a pattern (see wraps.ts). */
export const WRAPS = [
  0xb3261e, 0xd98a1f, 0x2f7d4f, 0x2a5ba8, 0x6b3fa0, 0xc9527f, 0x3a3a42, 0xd8c49a,
  0xe8a03a, 0xd9546e, 0x26262e, 0x24365e, 0x5a3a86, 0xb8431f, 0xe9e2cf, 0x4f8fa0, 0xf0b9cc, 0x1f6f7a, 0x2b2350, 0xc23b3b, 0x355c3a, 0x20201f, 0x8a1a1a,
];
export const PLAIN = 8;
export const SLOTS = ['outer', 'middle', 'core'] as const;
export const LAYOUTS: Layout[] = ['sphere', 'ring', 'heart', 'spiral'];
/** With pictures, which nobody gets by chance. Links store a place in this list, so only add at the end. */
export const ALL_LAYOUTS: Layout[] = [...LAYOUTS, 'hand'];
export const EFFECTS = ['plain', 'strobe', 'crackle'] as const;
export const TAILS = ['none', 'gold', 'silver', 'thick', 'whistle'] as const;
export type Slot = (typeof SLOTS)[number];

export interface Filling {
  /** Loose stars, or small shells that are each packed with these stars. */
  kind: 'stars' | 'shells';
  /** Index into COLORS. */
  color: number;
  /** Second color, or -1 to stay the same. */
  to: number;
  /** 0 none, 1 short, 2 medium, 3 long. */
  trail: number;
  /** Seconds. */
  burn: number;
  effect: (typeof EFFECTS)[number];
  layout: Layout;
  /** For layout 'hand': the picture. `color` is then the color it uses most. */
  spots?: Spot[];
  /** 0 small and many, 1 medium, 2 big and few. */
  size: number;
  /** How many small shells. */
  count: number;
}
export interface Recipe {
  type: 'shell';
  id: string;
  name: string;
  /** False until the player types a name. Unnamed shells are named after what they do. */
  named: boolean;
  wrap: number;
  shape: 'ball' | 'can';
  /** 0 small, 1 medium, 2 large. */
  size: number;
  /** Black powder under the shell, 1 to 10. */
  lift: number;
  /** Seconds. */
  fuse: number;
  /** Burst charge, 0 to 10. */
  burst: number;
  tail: (typeof TAILS)[number];
  outer: Filling | null;
  middle: Filling | null;
  core: Filling | null;
}

export const stars = (color: number, more: Partial<Filling> = {}): Filling => ({
  kind: 'stars',
  color,
  to: -1,
  trail: 0,
  burn: 2.3,
  effect: 'plain',
  layout: 'sphere',
  size: 1,
  count: 3,
  ...more,
});
export const blank = (id: string): Recipe => ({
  type: 'shell',
  id,
  name: 'Untested',
  named: false,
  wrap: 0,
  shape: 'ball',
  size: 1,
  lift: 6,
  fuse: 2.8,
  burst: 6,
  tail: 'gold',
  outer: null,
  middle: null,
  core: null,
});
const classic = (id: string, name: string, more: Partial<Recipe>): Recipe => ({ ...blank(id), name, named: true, ...more });
/** Ready-made shells to launch or take apart. */
export const CLASSICS: Recipe[] = [
  classic('c-peony', 'Red Peony', { burst: 6.5, outer: stars(0), core: stars(2, { burn: 2 }) }),
  classic('c-willow', 'Gold Willow', { wrap: 1, burst: 3.5, fuse: 2.9, outer: stars(2, { to: 1, trail: 3, burn: 4.6 }) }),
  classic('c-chrys', 'Crackling Chrysanthemum', { wrap: 3, outer: stars(6, { to: 7, trail: 2, effect: 'crackle' }) }),
  classic('c-ring', 'Emerald Ring', {
    wrap: 2,
    burst: 7,
    outer: stars(4, { trail: 1, burn: 2.7, layout: 'ring' }),
    core: stars(9, { burn: 3.4, effect: 'strobe' }),
  }),
  classic('c-three', 'Three More Things', {
    wrap: 4,
    burst: 4.5,
    lift: 6.5,
    fuse: 2.9,
    outer: stars(2, { trail: 2, burn: 1.7 }),
    middle: stars(7, { kind: 'shells', to: 5, burn: 1.9, count: 3 }),
  }),
];

// ---------- parts to physics ----------
const TRAIL = [0, 0.4, 0.75, 2];
const DRAG = [1.55, 1.5, 1.4, 1.1];
/** Stars that leave long trails are heavier on the graphics chip, so there are fewer and finer ones. */
const TRAIL_COUNT = [1, 0.95, 0.8, 0.6];
const TRAIL_SIZE = [0.95, 1, 0.8, 0.55];
const ROOM = { outer: 260, middle: 130, core: 72 };
/** Stars further from the middle are thrown harder. */
const REACH = { outer: 1, middle: 0.68, core: 0.41 };
const WEIGHT = { outer: 0.5, middle: 0.3, core: 0.2 };
const LAYOUT_COUNT = { sphere: 1, ring: 0.28, heart: 0.36, spiral: 0.45, hand: 0 };
const CASE = [
  { room: 0.6, speed: 0.75, weight: 0.5 },
  { room: 1, speed: 1, weight: 1 },
  { room: 1.3, speed: 1.2, weight: 1.9 },
];

/** The colors of its stars. None if it is a picture with nothing on it yet. */
export const inksOf = (f: Filling | null) => (!f ? [] : f.layout === 'hand' ? inks(f.spots ?? []) : [f.color]);
const filled = (r: Recipe) => SLOTS.flatMap((slot) => (r[slot] && inksOf(r[slot]).length ? [{ slot, f: r[slot] }] : []));

/** Relative weight. An ordinary medium shell is about 0.9. */
export function weigh(r: Recipe): number {
  const load = filled(r).reduce((sum, { slot, f }) => sum + WEIGHT[slot] * (f.kind === 'shells' ? 1.5 : 1), 0);
  return CASE[r.size].weight * (r.shape === 'can' ? 1.1 : 1) * (0.7 + 0.3 * load);
}

function layer(from: Slot, f: Filling, count: number, speed: number, size: number): StarLayer {
  const spots = f.layout === 'hand' ? (f.spots ?? []).map(([x, y, c]): Vec => [x / MID - 1, y / MID - 1, COLORS[c].hex]) : undefined;
  return {
    from,
    ...(spots && { spots }),
    count: spots?.length ?? Math.max(5, Math.round(count * LAYOUT_COUNT[f.layout] * [1.35, 1, 0.35][f.size] * (f.effect === 'strobe' ? 1.25 : 1))),
    layout: f.layout,
    speed,
    drag: DRAG[f.trail],
    burn: f.burn,
    color: COLORS[f.color].hex,
    ...(f.to >= 0 && { colorTo: COLORS[f.to].hex }),
    trail: TRAIL[f.trail],
    strobe: f.effect === 'strobe',
    crackle: f.effect === 'crackle',
    // Every star in a picture matters, so they are bigger
    size: size * [0.75, 1, 1.7][f.size] * (spots ? 1.6 : 1),
  };
}

export function toShell(r: Recipe): ShellDesign {
  const box = CASE[r.size];
  const speed = (r.burst ? 16 + 6 * r.burst : 4) * box.speed;
  const parts = filled(r);
  const small = parts.filter(({ f }) => f.kind === 'shells');
  const smallTotal = small.reduce((n, { f }) => n + f.count, 0);
  return {
    name: r.name,
    lift: Math.min(95, (9.5 * r.lift) / Math.sqrt(weigh(r))),
    fuse: r.fuse,
    dud: !r.burst,
    layers: parts
      .filter(({ f }) => f.kind === 'stars')
      .map(({ slot, f }) =>
        layer(
          slot,
          f,
          ROOM[slot] * box.room * TRAIL_COUNT[f.trail] * (small.length ? 0.65 : 1),
          speed * REACH[slot],
          TRAIL_SIZE[f.trail] * (slot === 'core' ? 0.9 : 1),
        ),
      ),
    inserts: small.map(({ slot, f }, i) => ({
      count: f.count,
      delay: 0.95 + i * 0.5,
      speed: 12 + 3 * r.burst,
      layers: [layer(slot, f, 110 * TRAIL_COUNT[f.trail] * Math.min(1, 6 / smallTotal), (15 + 4 * r.burst) * (r.shape === 'can' ? 1.1 : 1), TRAIL_SIZE[f.trail] * 0.9)],
    })),
    tail:
      r.tail === 'none'
        ? null
        : {
            color: r.tail === 'silver' || r.tail === 'whistle' ? 0xdfe8ff : 0xffb24a,
            size: r.tail === 'thick' ? 1.25 : 0.6,
            whistle: r.tail === 'whistle',
          },
  };
}

// ---------- effects to names ----------
export const KNOWN = {
  peony: 'Peony',
  chrysanthemum: 'Chrysanthemum',
  willow: 'Willow',
  palm: 'Palm',
  ring: 'Ring',
  heart: 'Heart',
  spiral: 'Spiral',
  pistil: 'Pistil',
  strobe: 'Strobe',
  crackle: 'Crackle',
  change: 'Color Change',
  multi: 'Multi-Break',
  salute: 'Salute',
  fountain: 'Fountain',
  glitter: 'Glitter',
  candle: 'Roman Candle',
  comet: 'Comet',
  rainbow: 'Rainbow',
  cake: 'Cake',
  rocket: 'Stick Rocket',
  corkscrew: 'Corkscrew',
  hand: 'Picture',
};
export type Known = keyof typeof KNOWN;

/** Which real firework effects this build makes. The first one is the main shape. */
export function recognise(r: Recipe): Known[] {
  const parts = filled(r);
  if (!r.burst) return []; // it never opens
  const loose = parts.filter(({ f }) => f.kind === 'stars').map(({ f }) => f);
  const found: Known[] = [];
  const main = loose[0];
  if (main) {
    if (main.layout !== 'sphere') found.push(main.layout);
    else if (main.size === 2 && main.trail >= 2 && r.tail === 'thick') found.push('palm');
    else if (main.trail === 3 && main.burn >= 3.5 && r.burst <= 4.5) found.push('willow');
    else found.push(main.trail ? 'chrysanthemum' : 'peony');
    if (loose.slice(1).some((f) => f.layout === 'sphere' && f.color !== main.color)) found.push('pistil');
  }
  if (parts.some(({ f }) => f.kind === 'shells')) found.push('multi');
  if (parts.some(({ f }) => f.effect === 'strobe')) found.push('strobe');
  if (parts.some(({ f }) => f.effect === 'crackle')) found.push('crackle');
  if (parts.some(({ f }) => f.to >= 0 && f.to !== f.color)) found.push('change');
  if (!parts.length && r.burst >= 6) found.push('salute');
  return found;
}

export function describe(r: Recipe): string {
  const found = recognise(r);
  if (!r.burst) return 'Dud';
  const first = filled(r)[0]?.f;
  if (!first) return found.length ? 'Loud Salute' : 'Expensive Pop';
  const words = [inksOf(first).length > 1 ? 'Colorful' : COLORS[first.color].name];
  if (found.includes('strobe')) words.push('Strobe');
  if (found.includes('crackle')) words.push('Crackling');
  words.push(KNOWN[found[0]]);
  return words.join(' ');
}

const SILLY = [
  ['Grandma\'s', 'Midnight', 'Suspicious', 'Unlicensed', 'Magnificent', 'Slightly Damp', 'Captain', 'Forbidden', 'Second-Best', 'Thunderous'],
  ['Pickle', 'Banana', 'Goose', 'Noodle', 'Disco', 'Waffle', 'Trombone', 'Walrus', 'Biscuit', 'Turnip'],
  ['Surprise', 'Incident', 'Express', 'Apology', 'Parade', 'Deluxe', 'Situation', 'Revenge', 'Sunrise', 'Mistake'],
];
export const sillyName = () => SILLY.map((list) => list[Math.floor(Math.random() * list.length)]).join(' ');

// ---------- checking ----------
/** Rebuild a recipe from data we don't trust, such as browser storage. Bad values become safe ones. */
export function clean(raw: unknown): Recipe | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const num = (v: unknown, lo: number, hi: number, or: number, step = 1) => {
    const n = typeof v === 'number' && Number.isFinite(v) ? v : or;
    return Math.round(Math.min(hi, Math.max(lo, n)) / step) * step;
  };
  const pick = <V>(v: unknown, list: readonly V[], or: V) => (list.includes(v as V) ? (v as V) : or);
  const tidy = (n: number) => Number(n.toFixed(2));
  const fill = (v: unknown, slot: Slot): Filling | null => {
    if (!v || typeof v !== 'object') return null;
    const f = v as Record<string, unknown>;
    const layout = pick(f.layout, ALL_LAYOUTS, 'sphere');
    const spots = layout === 'hand' ? cleanSpots(f.spots, COLORS.length) : null;
    return {
      kind: pick(f.kind, ['stars', 'shells'] as const, 'stars'),
      color: inks(spots ?? [])[0] ?? num(f.color, 0, COLORS.length - 1, 0),
      to: num(f.to, -1, COLORS.length - 1, -1),
      trail: num(f.trail, 0, 3, 0),
      burn: tidy(num(f.burn, 1, 5, 2.3, 0.1)),
      effect: pick(f.effect, EFFECTS, 'plain'),
      layout,
      ...(spots && { spots }),
      size: num(f.size, 0, 2, 1),
      count: num(f.count, 1, f.kind === 'shells' ? mostShells(slot) : 6, 1),
    };
  };
  const base = blank(typeof r.id === 'string' && r.id ? r.id.slice(0, 40) : 'x');
  return {
    ...base,
    name: (typeof r.name === 'string' && r.name.trim().slice(0, 32)) || base.name,
    named: r.named === true,
    wrap: num(r.wrap, 0, WRAPS.length - 1, 0),
    shape: pick(r.shape, ['ball', 'can'] as const, 'ball'),
    size: num(r.size, 0, 2, 1),
    lift: num(r.lift, 1, 10, 6, 0.5),
    fuse: tidy(num(r.fuse, 1, 6, 2.8, 0.1)),
    burst: num(r.burst, 0, 10, 6, 0.5),
    tail: pick(r.tail, TAILS, 'gold'),
    outer: fill(r.outer, 'outer'),
    middle: fill(r.middle, 'middle'),
    core: fill(r.core, 'core'),
  };
}
export const mostShells = (slot: Slot) => ({ outer: 6, middle: 5, core: 1 })[slot];
