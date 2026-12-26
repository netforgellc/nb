// The fireworks that stand on their own: fountains and Roman candles. Together with shells (recipe.ts)
// they are "pieces". Like recipe.ts, this lists parts and works out what they do. No drawing in here.
import {
  blank,
  clean,
  CLASSICS,
  COLORS,
  describe,
  EFFECTS,
  recognise,
  sillyName,
  SLOTS,
  WRAPS,
  type Known,
  type Recipe,
} from './recipe';
import { GRAVITY, SHELL_DRAG, type ShellDesign, type StarLayer } from './sim';

export const TYPES = ['shell', 'fountain', 'candle'] as const;
export type PieceType = (typeof TYPES)[number];

interface Label {
  id: string;
  name: string;
  named: boolean;
  wrap: number;
}
export const STAGES = ['top', 'middle', 'bottom'] as const;
export type StageSlot = (typeof STAGES)[number];
export const STAGE_EFFECTS = ['plain', 'glitter', 'crackle'] as const;
/** One layer of a fountain. */
export interface Stage {
  /** Indexes into COLORS. `to` is -1 to stay the same. */
  color: number;
  to: number;
  effect: (typeof STAGE_EFFECTS)[number];
  /** 1 to 10. */
  power: number;
  /** Seconds. */
  burn: number;
  /** Bigger stars thrown out with the sparks: a color, or -1 for none. */
  stars: number;
}
export interface Fountain extends Label, Record<StageSlot, Stage | null> {
  type: 'fountain';
  /** 0 small, 1 medium, 2 large. */
  size: number;
  /** 0 narrow and tall, to 10 wide and short. */
  nozzle: number;
}
export const SHOT_KINDS = ['star', 'comet', 'burst'] as const;
export interface Shot {
  kind: (typeof SHOT_KINDS)[number];
  color: number;
  to: number;
  effect: (typeof EFFECTS)[number];
}
export const MOST_SHOTS = 6;
export interface Candle extends Label {
  type: 'candle';
  /** Fired in this order, from the top of the candle down. */
  shots: (Shot | null)[];
  /** Seconds between shots. */
  gap: number;
  /** How many times the whole list is fired. */
  rounds: number;
  /** 1 to 10. */
  lift: number;
}
export type Stand = Fountain | Candle;
export type Piece = Recipe | Stand;
export const isStand = (p: Piece | null | undefined): p is Stand => !!p && p.type !== 'shell';

export const stage = (color: number, more: Partial<Stage> = {}): Stage => ({ color, to: -1, effect: 'plain', power: 6, burn: 4, stars: -1, ...more });
export const shot = (color: number, more: Partial<Shot> = {}): Shot => ({ kind: 'star', color, to: -1, effect: 'plain', ...more });
const label = (id: string): Label => ({ id, name: 'Untested', named: false, wrap: 0 });
export const blankFountain = (id: string): Fountain => ({ ...label(id), type: 'fountain', wrap: 3, size: 1, nozzle: 4, top: null, middle: null, bottom: null });
export const blankCandle = (id: string): Candle => ({ ...label(id), type: 'candle', wrap: 4, shots: Array(MOST_SHOTS).fill(null), gap: 1.2, rounds: 1, lift: 6 });
export const blankPiece = (type: PieceType, id: string): Piece => ({ shell: blank, fountain: blankFountain, candle: blankCandle })[type](id);

const pad = (list: Shot[]): (Shot | null)[] => [...list, ...Array(MOST_SHOTS - list.length).fill(null)];
/** Ready-made ones. */
export const STANDS: Stand[] = [
  { ...blankFountain('c-silver'), name: 'Silver Fountain', named: true, nozzle: 3, top: stage(9, { power: 5 }), middle: stage(9, { effect: 'glitter', power: 7 }), bottom: stage(2, { effect: 'crackle', power: 8 }) },
  { ...blankFountain('c-volcano'), name: 'Pocket Volcano', named: true, wrap: 1, size: 2, nozzle: 6, top: stage(2, { power: 4, burn: 3 }), middle: stage(1, { to: 0, power: 7, stars: 0 }), bottom: stage(3, { to: 1, power: 10, stars: 4, burn: 5 }) },
  { ...blankCandle('c-five'), name: 'Five Polite Knocks', named: true, shots: pad([0, 4, 6, 2, 7].map((c) => shot(c))) },
  { ...blankCandle('c-comets'), name: 'Comet Parade', named: true, wrap: 3, gap: 0.8, lift: 8, shots: pad([shot(2, { kind: 'comet' }), shot(5, { kind: 'comet' }), shot(8, { kind: 'burst', to: 9 }), shot(2, { kind: 'comet' }), shot(4, { kind: 'comet' }), shot(7, { kind: 'burst', effect: 'crackle' })]) },
];
export const READY: Piece[] = [...CLASSICS, ...STANDS];

// ---------- parts to physics ----------
/** Sparks slow down quickly in the air. */
export const SPARK_DRAG = 0.9;
export interface Jet {
  start: number;
  burn: number;
  speed: number;
  /** Half-angle of the spray, in radians. */
  spread: number;
  /** How long one spark lasts. */
  life: number;
  color: number;
  colorTo: number;
  effect: Stage['effect'];
  /** Color of the stars thrown with it, or -1. */
  stars: number;
  /** Which layer it came from. */
  from: StageSlot;
}
/** Seconds until something thrown straight up stops rising. */
const rise = (speed: number, drag: number) => Math.log(1 + (speed * drag) / GRAVITY) / drag;
const climb = (speed: number, drag: number, t: number) => {
  const e = (1 - Math.exp(-drag * t)) / drag;
  return speed * e - (GRAVITY * (t - e)) / drag;
};
export const jetHeight = (j: Jet) => climb(j.speed, SPARK_DRAG, rise(j.speed, SPARK_DRAG));
export function toJets(f: Fountain): Jet[] {
  let start = 0;
  return STAGES.flatMap((from) => {
    const s = f[from];
    if (!s) return [];
    const speed = (7 + 0.95 * s.power) * [0.8, 1, 1.2][f.size] * (1.16 - 0.036 * f.nozzle);
    const jet: Jet = {
      start,
      burn: s.burn,
      speed,
      spread: 0.06 + 0.045 * f.nozzle,
      life: rise(speed, SPARK_DRAG) * 1.55,
      color: COLORS[s.color].hex,
      colorTo: COLORS[s.to >= 0 ? s.to : s.color].hex,
      effect: s.effect,
      stars: s.stars >= 0 ? COLORS[s.stars].hex : -1,
      from,
    };
    start += s.burn;
    return [jet];
  });
}

/** Each shot is a tiny shell, fired one after another. */
export function toShots(c: Candle): { time: number; design: ShellDesign; from: number }[] {
  const speed = 15 + 2.7 * c.lift;
  const fuse = rise(speed, SHELL_DRAG) * 0.9;
  const one = (s: Shot): ShellDesign => {
    const color = COLORS[s.color].hex;
    const colorTo = COLORS[s.to >= 0 ? s.to : s.color].hex;
    const bits = (more: Partial<StarLayer>): StarLayer => ({ count: 44, layout: 'sphere', speed: 15, drag: 1.5, burn: 1.15, color, colorTo, trail: 0, size: 0.6, strobe: s.effect === 'strobe', crackle: s.effect === 'crackle', ...more });
    return {
      name: c.name,
      lift: speed,
      fuse,
      mini: s.kind === 'burst' ? 0.32 : 0.15,
      layers: s.kind === 'burst' ? [bits({})] : s.effect === 'crackle' ? [bits({ count: 9, speed: 5, burn: 0.35, size: 0.35 })] : [],
      inserts: [],
      tail: {
        color,
        colorTo: s.kind === 'burst' ? color : colorTo,
        size: { star: 0.95, comet: 1.35, burst: 0.55 }[s.kind],
        trail: { star: 0.16, comet: 1.1, burst: 0.4 }[s.kind],
        strobe: s.effect === 'strobe' && s.kind !== 'burst',
        whistle: false,
      },
    };
  };
  const loaded = c.shots.flatMap((s, from) => (s ? [{ s, from }] : []));
  return Array.from({ length: c.rounds }, () => loaded)
    .flat()
    .map(({ s, from }, i) => ({ time: i * c.gap, design: one(s), from }));
}
/** How long it is busy once the fuse has burned down. */
export function lasts(p: Stand): number {
  if (p.type === 'fountain') return toJets(p).reduce((n, j) => n + j.burn, 0) || 0.5;
  const list = toShots(p);
  return (list[list.length - 1]?.time ?? 0) + 0.5;
}

// ---------- names ----------
/** The colors you will see first, main one first. */
export function colorsOf(p: Piece): number[] {
  if (p.type === 'shell') return SLOTS.flatMap((s) => (p[s] ? [p[s].color] : []));
  if (p.type === 'fountain') return STAGES.flatMap((s) => (p[s] ? [p[s].color] : []));
  return p.shots.flatMap((s) => (s ? [s.color] : []));
}
export function recognisePiece(p: Piece): Known[] {
  if (p.type === 'shell') return recognise(p);
  const found: Known[] = [];
  const colors = new Set(colorsOf(p));
  if (!colors.size) return found;
  const parts: (Stage | Shot)[] = p.type === 'fountain' ? STAGES.flatMap((s) => p[s] ?? []) : p.shots.flatMap((s) => s ?? []);
  found.push(p.type);
  for (const x of parts) {
    if (x.to >= 0 && x.to !== x.color) {
      found.push('change');
      colors.add(x.to);
    }
    if (x.effect !== 'plain') found.push(x.effect);
    if ('kind' in x && x.kind === 'comet') found.push('comet');
    if ('stars' in x && x.stars >= 0) colors.add(x.stars);
  }
  if (colors.size >= 5) found.push('rainbow');
  return [...new Set(found)];
}
export function describePiece(p: Piece): string {
  if (p.type === 'shell') return describe(p);
  const found = recognisePiece(p);
  const colors = [...new Set(colorsOf(p))];
  if (!colors.length) return 'Empty Promise';
  const words = [found.includes('rainbow') ? 'Rainbow' : colors.length > 2 ? 'Mixed' : colors.map((c) => COLORS[c].name).join(' and ')];
  if (found.includes('glitter')) words.push('Glitter');
  if (found.includes('strobe')) words.push('Strobe');
  if (found.includes('crackle')) words.push('Crackling');
  if (p.type === 'fountain') return [...words, 'Fountain'].join(' ');
  if (found.includes('comet')) words.push('Comet');
  return [`${toShots(p).length}-Shot`, ...words, 'Candle'].join(' ');
}

// ---------- checking ----------
/** Rebuild any piece from data we don't trust. Anything saved before there were types is a shell. */
export function cleanPiece(raw: unknown): Piece | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r.type !== 'fountain' && r.type !== 'candle') return clean(raw);
  const num = (v: unknown, lo: number, hi: number, or: number, step = 1) => {
    const n = typeof v === 'number' && Number.isFinite(v) ? v : or;
    return Number((Math.round(Math.min(hi, Math.max(lo, n)) / step) * step).toFixed(2));
  };
  const pick = <V>(v: unknown, list: readonly V[], or: V) => (list.includes(v as V) ? (v as V) : or);
  const color = (v: unknown, lo = 0) => num(v, lo, COLORS.length - 1, lo);
  const base = blankPiece(r.type, typeof r.id === 'string' && r.id ? r.id.slice(0, 40) : 'x') as Stand;
  const top = { name: (typeof r.name === 'string' && r.name.trim().slice(0, 32)) || base.name, named: r.named === true, wrap: num(r.wrap, 0, WRAPS.length - 1, base.wrap) };
  if (base.type === 'fountain') {
    const one = (v: unknown): Stage | null => {
      if (!v || typeof v !== 'object') return null;
      const s = v as Record<string, unknown>;
      return { color: color(s.color), to: color(s.to, -1), effect: pick(s.effect, STAGE_EFFECTS, 'plain'), power: num(s.power, 1, 10, 6, 0.5), burn: num(s.burn, 1, 8, 4, 0.5), stars: color(s.stars, -1) };
    };
    return { ...base, ...top, size: num(r.size, 0, 2, 1), nozzle: num(r.nozzle, 0, 10, 4, 0.5), top: one(r.top), middle: one(r.middle), bottom: one(r.bottom) };
  }
  const list = Array.isArray(r.shots) ? r.shots : [];
  const shots = Array.from({ length: MOST_SHOTS }, (_, i): Shot | null => {
    const s = list[i] as Record<string, unknown> | null | undefined;
    if (!s || typeof s !== 'object') return null;
    return { kind: pick(s.kind, SHOT_KINDS, 'star'), color: color(s.color), to: color(s.to, -1), effect: pick(s.effect, EFFECTS, 'plain') };
  });
  return { ...base, ...top, shots, gap: num(r.gap, 0.3, 2.5, 1.2, 0.1), rounds: num(r.rounds, 1, 3, 1), lift: num(r.lift, 1, 10, 6, 0.5) };
}

/** A made-up fountain or candle. With `chaos`, layers can be missing and settings go to extremes. */
export function randomStand(type: Stand['type'], id: string, chaos: boolean, rnd: () => number): Stand {
  const pick = <V>(list: readonly V[]) => list[Math.floor(rnd() * list.length)];
  const between = (lo: number, hi: number) => lo + rnd() * (hi - lo);
  const colors = COLORS.map((_, i) => i).sort(() => rnd() - 0.5);
  const to = () => (rnd() < 0.4 ? pick(colors) : -1);
  const full = () => rnd() < (chaos ? 0.6 : 1);
  const base = { id, name: sillyName(), named: true, wrap: Math.floor(rnd() * WRAPS.length) };
  if (type === 'fountain') {
    const one = (i: number) => (full() ? stage(colors[i], { to: to(), effect: pick(STAGE_EFFECTS), power: chaos ? between(1, 10) : between(4 + i, 7 + i * 1.5), burn: chaos ? between(1, 8) : between(3, 5), stars: rnd() < 0.4 ? colors[i + 3] : -1 }) : null);
    return cleanPiece({ ...blankFountain(id), ...base, size: pick([0, 1, 1, 2]), nozzle: between(0, 10), top: one(0), middle: one(1), bottom: one(2) }) as Fountain;
  }
  const shots = Array.from({ length: MOST_SHOTS }, (_, i) => (full() ? shot(colors[i], { kind: pick(SHOT_KINDS), to: to(), effect: rnd() < 0.55 ? 'plain' : pick(EFFECTS) }) : null));
  return cleanPiece({ ...blankCandle(id), ...base, shots, gap: chaos ? between(0.3, 2.5) : between(0.6, 1.3), rounds: pick([1, 1, 2, 3]), lift: chaos ? between(1, 10) : between(5, 9) }) as Candle;
}
