// The fireworks that stand on their own: fountains, Roman candles, cakes and stick rockets. Together with shells (recipe.ts)
// they are "pieces". Like recipe.ts, this lists parts and works out what they do. No drawing in here.
import {
  blank,
  clean,
  CLASSICS,
  COLORS,
  describe,
  EFFECTS,
  LAYOUTS,
  PLAIN,
  recognise,
  sillyName,
  SLOTS,
  stars,
  toShell,
  WRAPS,
  type Filling,
  type Known,
  type Recipe,
} from './recipe';
import { fly, GRAVITY, SHELL_DRAG, type ShellDesign, type StarLayer } from './sim';

export const TYPES = ['shell', 'fountain', 'candle', 'cake', 'rocket'] as const;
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
export const ROW_KINDS = [...SHOT_KINDS, 'shell'] as const;
/** What every tube in one row of a cake holds. */
export interface Row extends Omit<Shot, 'kind'> {
  kind: (typeof ROW_KINDS)[number];
  /** For kind 'shell': the full-size shell this is a small copy of. */
  shell: Recipe | null;
}
export const ROWS = 5;
export const ORDERS = ['sweep', 'zigzag', 'together'] as const;
export interface Cake extends Label {
  type: 'cake';
  /** Fired in this order. */
  rows: (Row | null)[];
  /** Tubes in a row, 3 to 5. */
  across: number;
  /** 0 all straight up, to 10 a wide fan. */
  fan: number;
  order: (typeof ORDERS)[number];
  /** Seconds between tubes, or between rows when a row goes off together. */
  gap: number;
  /** 1 to 10. */
  lift: number;
}
export const NOSES = ['pointed', 'round', 'flat'] as const;
export interface Rocket extends Label {
  type: 'rocket';
  outer: Filling | null;
  core: Filling | null;
  nose: (typeof NOSES)[number];
  /** Burst powder, 0 to 10, and seconds until it goes off. */
  burst: number;
  fuse: number;
  /** 1 to 10. */
  motor: number;
  /** Length, 1 to 10. */
  stick: number;
  /** Color of the sparks behind it. */
  trail: number;
}
export type Stand = Fountain | Candle | Cake | Rocket;
export type Piece = Recipe | Stand;
export const isStand = (p: Piece | null | undefined): p is Stand => !!p && p.type !== 'shell';

export const stage = (color: number, more: Partial<Stage> = {}): Stage => ({ color, to: -1, effect: 'plain', power: 6, burn: 4, stars: -1, ...more });
export const shot = (color: number, more: Partial<Shot> = {}): Shot => ({ kind: 'star', color, to: -1, effect: 'plain', ...more });
export const row = (color: number, more: Partial<Row> = {}): Row => ({ kind: 'star', color, to: -1, effect: 'plain', shell: null, ...more });
const label = (id: string): Label => ({ id, name: 'Untested', named: false, wrap: 0 });
export const blankFountain = (id: string): Fountain => ({ ...label(id), type: 'fountain', wrap: 3, size: 1, nozzle: 4, top: null, middle: null, bottom: null });
export const blankCandle = (id: string): Candle => ({ ...label(id), type: 'candle', wrap: 4, shots: Array(MOST_SHOTS).fill(null), gap: 1.2, rounds: 1, lift: 6 });
export const blankCake = (id: string): Cake => ({ ...label(id), type: 'cake', wrap: 0, rows: Array(ROWS).fill(null), across: 5, fan: 4, order: 'sweep', gap: 0.3, lift: 6 });
export const blankRocket = (id: string): Rocket => ({ ...label(id), type: 'rocket', wrap: 0, outer: null, core: null, nose: 'pointed', burst: 6, fuse: 4, motor: 6, stick: 7, trail: 2 });
export const blankPiece = (type: PieceType, id: string): Piece => ({ shell: blank, fountain: blankFountain, candle: blankCandle, cake: blankCake, rocket: blankRocket })[type](id);

const pad = (list: Shot[]): (Shot | null)[] => [...list, ...Array(MOST_SHOTS - list.length).fill(null)];
/** Ready-made ones. */
export const STANDS: Stand[] = [
  { ...blankFountain('c-silver'), name: 'Silver Fountain', named: true, nozzle: 3, top: stage(9, { power: 5 }), middle: stage(9, { effect: 'glitter', power: 7 }), bottom: stage(2, { effect: 'crackle', power: 8 }) },
  { ...blankFountain('c-volcano'), name: 'Pocket Volcano', named: true, wrap: 1, size: 2, nozzle: 6, top: stage(2, { power: 4, burn: 3 }), middle: stage(1, { to: 0, power: 7, stars: 0 }), bottom: stage(3, { to: 1, power: 10, stars: 4, burn: 5 }) },
  { ...blankCandle('c-five'), name: 'Five Polite Knocks', named: true, shots: pad([0, 4, 6, 2, 7].map((c) => shot(c))) },
  { ...blankCandle('c-comets'), name: 'Comet Parade', named: true, wrap: 3, gap: 0.8, lift: 8, shots: pad([shot(2, { kind: 'comet' }), shot(5, { kind: 'comet' }), shot(8, { kind: 'burst', to: 9 }), shot(2, { kind: 'comet' }), shot(4, { kind: 'comet' }), shot(7, { kind: 'burst', effect: 'crackle' })]) },
  { ...blankCake('c-nine'), name: 'Birthday Cake', named: true, wrap: 5, order: 'zigzag', rows: [row(8), row(3, { kind: 'comet' }), row(5, { kind: 'burst' }), row(2, { kind: 'comet', effect: 'crackle' }), row(0, { kind: 'shell', shell: structuredClone(CLASSICS[0]) })] },
  { ...blankCake('c-fan'), name: 'Peacock', named: true, wrap: 3, order: 'together', fan: 8, gap: 0.9, rows: [row(5, { kind: 'comet' }), row(4, { kind: 'comet', to: 6 }), row(7, { kind: 'burst', to: 5 }), row(5, { kind: 'comet' }), row(2, { kind: 'shell', shell: structuredClone(CLASSICS[1]) })] },
  { ...blankRocket('c-rocket'), name: 'Old Faithful', named: true, outer: stars(5, { trail: 1 }), core: stars(9, { effect: 'strobe' }) },
  { ...blankRocket('c-cork'), name: 'Drunken Uncle', named: true, wrap: 4, stick: 3, fuse: 3.4, trail: 8, outer: stars(8, { trail: 2 }) },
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

/** One star, comet or small burst, thrown out of a little tube. */
function smallShot(s: Omit<Shot, 'kind'> & { kind: Shot['kind'] }, name: string, lift: number): ShellDesign {
  const speed = 15 + 2.7 * lift;
  const color = COLORS[s.color].hex;
  const colorTo = COLORS[s.to >= 0 ? s.to : s.color].hex;
  const bits = (more: Partial<StarLayer>): StarLayer => ({ count: 44, layout: 'sphere', speed: 15, drag: 1.5, burn: 1.15, color, colorTo, trail: 0, size: 0.6, strobe: s.effect === 'strobe', crackle: s.effect === 'crackle', ...more });
  return {
    name,
    lift: speed,
    fuse: rise(speed, SHELL_DRAG) * 0.9,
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
}
/** A small copy of a real shell: same shapes, colors and effects, about half as wide. */
export function shrink(r: Recipe, lift: number): ShellDesign {
  const big = toShell(r);
  const speed = 18 + 3 * lift;
  // No room for shells inside shells, so theirs open at the same time
  const layers = [...big.layers, ...big.inserts.flatMap((i) => i.layers)].map((l) => ({
    ...l,
    count: Math.max(10, Math.round(l.count * 0.3)),
    speed: l.speed * 0.5,
    burn: Math.max(0.9, l.burn * 0.7),
    trail: l.trail * 0.6,
    size: l.size * 0.75,
  }));
  return {
    name: r.name,
    lift: speed,
    fuse: rise(speed, SHELL_DRAG) * 0.95,
    mini: 0.45,
    layers: r.burst ? layers : [],
    inserts: [],
    tail: { color: big.tail?.color ?? 0x8a5a30, size: 0.5, trail: big.tail ? 0.5 : 0.1, whistle: false },
  };
}
export interface TimedShot {
  time: number;
  design: ShellDesign;
  /** Which shot or row it came from. */
  from: number;
  /** Lean to the side, in radians, and how far the tube is from the middle, in metres. */
  side: number;
  off: number;
}
/** Every shot of a candle or cake, in the order they go off. */
export function toShots(p: Candle | Cake): TimedShot[] {
  if (p.type === 'candle') {
    const loaded = p.shots.flatMap((s, from) => (s ? [{ s, from }] : []));
    return Array.from({ length: p.rounds }, () => loaded)
      .flat()
      .map(({ s, from }, i) => ({ time: i * p.gap, design: smallShot(s, p.name, p.lift), from, side: 0, off: 0 }));
  }
  const out: TimedShot[] = [];
  let time = 0;
  let turn = 0;
  p.rows.forEach((w, from) => {
    if (!w) return;
    const design = w.kind === 'shell' ? shrink(w.shell ?? CLASSICS[0], p.lift) : smallShot({ ...w, kind: w.kind }, p.name, p.lift);
    // Slimmer than a candle's, because a cake has so many in the air at once
    if (design.tail && w.kind === 'comet') Object.assign(design.tail, { size: 0.8, trail: 0.7 });
    const back = p.order === 'zigzag' && turn++ % 2 === 1;
    for (let k = 0; k < p.across; k++) {
      const place = back ? p.across - 1 - k : k;
      const x = (place / (p.across - 1)) * 2 - 1;
      out.push({ time, design, from, side: x * p.fan * 0.062, off: x * 0.18 });
      if (p.order !== 'together') time += p.gap;
    }
    if (p.order === 'together') time += p.gap;
  });
  return out;
}

// ---------- rockets ----------
const cargo = (r: Rocket) => (r.outer ? 1 : 0) + (r.core ? 0.55 : 0);
/** The stick has to balance what is on top. This is how long it should be. */
export const stickNeeded = (r: Rocket) => 2.4 + 1.5 * cargo(r) + 0.22 * r.burst + { pointed: 0, round: 0.4, flat: 1.4 }[r.nose];
/** 0 is straight as an arrow, 1 is hopeless. */
export const wobbleOf = (r: Rocket) => Math.min(1, Math.max(0, (1 - r.stick / stickNeeded(r)) * 1.6));
/** The payload, as a small shell. */
const payload = (r: Rocket): Recipe => ({ ...blank(r.id), name: r.name, size: 0, burst: r.burst, fuse: r.fuse, outer: r.outer, core: r.core });
export function toRocket(r: Rocket): ShellDesign {
  const mass = 0.62 + 0.16 * cargo(r) + 0.022 * r.stick;
  return {
    ...toShell(payload(r)),
    tail: { color: COLORS[r.trail].hex, size: 1, whistle: false },
    pop: 0.75,
    motor: { accel: (24 + 4.6 * r.motor) / mass, burn: 1.3, drag: { pointed: 0.33, round: 0.38, flat: 0.55 }[r.nose], wobble: wobbleOf(r), color: COLORS[r.trail].hex },
  };
}
/** Seconds until a straight rocket stops climbing. */
export function rocketTop(r: Rocket): number {
  const d = toRocket(r);
  const { track } = fly({ ...d, dud: false, fuse: 7, motor: { ...d.motor!, wobble: 0 } }, [0, 0, 0], [0, Math.cos(0.25), -Math.sin(0.25)], 1);
  const top = track!.reduce((a, p, i) => (p[1] > track![a][1] ? i : a), 0);
  return top * 0.02;
}
/** How long it is busy once the fuse has burned down. */
export function lasts(p: Stand): number {
  if (p.type === 'rocket') return 0;
  if (p.type === 'fountain') return toJets(p).reduce((n, j) => n + j.burn, 0) || 0.5;
  const list = toShots(p);
  return (list[list.length - 1]?.time ?? 0) + 0.5;
}

// ---------- names ----------
/** The colors you will see first, main one first. */
export function colorsOf(p: Piece): number[] {
  if (p.type === 'shell') return SLOTS.flatMap((s) => (p[s] ? [p[s].color] : []));
  if (p.type === 'fountain') return STAGES.flatMap((s) => (p[s] ? [p[s].color] : []));
  if (p.type === 'rocket') return [p.outer, p.core].flatMap((f) => (f ? [f.color] : []));
  if (p.type === 'cake') return p.rows.flatMap((w) => (w ? (w.kind === 'shell' ? colorsOf(w.shell ?? CLASSICS[0]).slice(0, 1) : [w.color]) : []));
  return p.shots.flatMap((s) => (s ? [s.color] : []));
}
export function recognisePiece(p: Piece): Known[] {
  if (p.type === 'shell') return recognise(p);
  if (p.type === 'rocket') return [...recognise(payload(p)).filter((k) => k !== 'salute'), 'rocket', ...(wobbleOf(p) > 0.3 ? (['corkscrew'] as const) : [])];
  const found: Known[] = [];
  const colors = new Set(colorsOf(p));
  if (!colors.size) return found;
  const parts: (Stage | Shot)[] = p.type === 'fountain' ? STAGES.flatMap((s) => p[s] ?? []) : p.type === 'cake' ? p.rows.flatMap((w) => (w && w.kind !== 'shell' ? [{ ...w, kind: w.kind }] : [])) : p.shots.flatMap((s) => s ?? []);
  found.push(p.type);
  if (p.type === 'cake') for (const w of p.rows) if (w?.kind === 'shell') found.push(...recognise(w.shell ?? CLASSICS[0]).filter((k) => k !== 'multi' && k !== 'salute'));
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
  if (p.type === 'rocket') return p.burst && colorsOf(p).length ? `${describe(payload(p))} Rocket` : 'Pointless Rocket';
  const found = recognisePiece(p);
  const colors = [...new Set(colorsOf(p))];
  if (!colors.length) return 'Empty Promise';
  const words = [found.includes('rainbow') ? 'Rainbow' : colors.length > 2 ? 'Mixed' : colors.map((c) => COLORS[c].name).join(' and ')];
  if (found.includes('glitter')) words.push('Glitter');
  if (found.includes('strobe')) words.push('Strobe');
  if (found.includes('crackle')) words.push('Crackling');
  if (p.type === 'fountain') return [...words, 'Fountain'].join(' ');
  if (found.includes('comet')) words.push('Comet');
  return [`${toShots(p).length}-Shot`, ...words, p.type === 'cake' ? 'Cake' : 'Candle'].join(' ');
}

// ---------- checking ----------
/** Rebuild any piece from data we don't trust. Anything saved before there were types is a shell. */
export function cleanPiece(raw: unknown): Piece | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!TYPES.includes(r.type as PieceType) || r.type === 'shell') return clean(raw);
  const num = (v: unknown, lo: number, hi: number, or: number, step = 1) => {
    const n = typeof v === 'number' && Number.isFinite(v) ? v : or;
    return Number((Math.round(Math.min(hi, Math.max(lo, n)) / step) * step).toFixed(2));
  };
  const pick = <V>(v: unknown, list: readonly V[], or: V) => (list.includes(v as V) ? (v as V) : or);
  const color = (v: unknown, lo = 0) => num(v, lo, COLORS.length - 1, lo);
  const base = blankPiece(r.type as PieceType, typeof r.id === 'string' && r.id ? r.id.slice(0, 40) : 'x') as Stand;
  const top = { name: (typeof r.name === 'string' && r.name.trim().slice(0, 32)) || base.name, named: r.named === true, wrap: num(r.wrap, 0, WRAPS.length - 1, base.wrap) };
  if (base.type === 'fountain') {
    const one = (v: unknown): Stage | null => {
      if (!v || typeof v !== 'object') return null;
      const s = v as Record<string, unknown>;
      return { color: color(s.color), to: color(s.to, -1), effect: pick(s.effect, STAGE_EFFECTS, 'plain'), power: num(s.power, 1, 10, 6, 0.5), burn: num(s.burn, 1, 8, 4, 0.5), stars: color(s.stars, -1) };
    };
    return { ...base, ...top, size: num(r.size, 0, 2, 1), nozzle: num(r.nozzle, 0, 10, 4, 0.5), top: one(r.top), middle: one(r.middle), bottom: one(r.bottom) };
  }
  if (base.type === 'cake') {
    const from = Array.isArray(r.rows) ? r.rows : [];
    const rows = Array.from({ length: ROWS }, (_, i): Row | null => {
      const w = from[i] as Record<string, unknown> | null | undefined;
      if (!w || typeof w !== 'object') return null;
      const kind = pick(w.kind, ROW_KINDS, 'star');
      return { kind, color: color(w.color), to: color(w.to, -1), effect: pick(w.effect, EFFECTS, 'plain'), shell: kind === 'shell' ? (clean(w.shell) ?? structuredClone(CLASSICS[0])) : null };
    });
    return { ...base, ...top, rows, across: num(r.across, 3, 5, 5), fan: num(r.fan, 0, 10, 4, 0.5), order: pick(r.order, ORDERS, 'sweep'), gap: num(r.gap, 0.1, 1.5, 0.3, 0.1), lift: num(r.lift, 1, 10, 6, 0.5) };
  }
  if (base.type === 'rocket') {
    // The shell checker already knows what a filling may be. Rockets only take loose stars.
    const inside = clean({ outer: r.outer, core: r.core })!;
    const loose = (f: Filling | null) => f && { ...f, kind: 'stars' as const };
    return { ...base, ...top, outer: loose(inside.outer), core: loose(inside.core), nose: pick(r.nose, NOSES, 'pointed'), burst: num(r.burst, 0, 10, 6, 0.5), fuse: num(r.fuse, 1, 6, 4, 0.1), motor: num(r.motor, 1, 10, 6, 0.5), stick: num(r.stick, 1, 10, 7, 0.5), trail: color(r.trail) };
  }
  const list = Array.isArray(r.shots) ? r.shots : [];
  const shots = Array.from({ length: MOST_SHOTS }, (_, i): Shot | null => {
    const s = list[i] as Record<string, unknown> | null | undefined;
    if (!s || typeof s !== 'object') return null;
    return { kind: pick(s.kind, SHOT_KINDS, 'star'), color: color(s.color), to: color(s.to, -1), effect: pick(s.effect, EFFECTS, 'plain') };
  });
  return { ...base, ...top, shots, gap: num(r.gap, 0.3, 2.5, 1.2, 0.1), rounds: num(r.rounds, 1, 3, 1), lift: num(r.lift, 1, 10, 6, 0.5) };
}

/** A made-up piece that stands on its own. With `chaos`, layers can be missing and settings go to extremes. */
export function randomStand(type: Stand['type'], id: string, chaos: boolean, rnd: () => number): Stand {
  const pick = <V>(list: readonly V[]) => list[Math.floor(rnd() * list.length)];
  const between = (lo: number, hi: number) => lo + rnd() * (hi - lo);
  const colors = COLORS.map((_, i) => i).sort(() => rnd() - 0.5);
  const to = () => (rnd() < 0.4 ? pick(colors) : -1);
  const full = () => rnd() < (chaos ? 0.6 : 1);
  const base = { id, name: sillyName(), named: true, wrap: Math.floor(rnd() * PLAIN) };
  if (type === 'fountain') {
    const one = (i: number) => (full() ? stage(colors[i], { to: to(), effect: pick(STAGE_EFFECTS), power: chaos ? between(1, 10) : between(4 + i, 7 + i * 1.5), burn: chaos ? between(1, 8) : between(3, 5), stars: rnd() < 0.4 ? colors[i + 3] : -1 }) : null);
    return cleanPiece({ ...blankFountain(id), ...base, size: pick([0, 1, 1, 2]), nozzle: between(0, 10), top: one(0), middle: one(1), bottom: one(2) }) as Fountain;
  }
  if (type === 'cake') {
    const one = (i: number) => {
      if (!full()) return null;
      const kind = i === ROWS - 1 && rnd() < 0.6 ? 'shell' : pick(ROW_KINDS);
      return row(colors[i], { kind, to: to(), effect: rnd() < 0.6 ? 'plain' : pick(EFFECTS), shell: kind === 'shell' ? structuredClone(pick(CLASSICS)) : null });
    };
    const order = pick(ORDERS);
    const gap = chaos ? between(0.1, 1.5) : order === 'together' ? between(0.7, 1.2) : between(0.2, 0.4);
    return cleanPiece({ ...blankCake(id), ...base, rows: Array.from({ length: ROWS }, (_, i) => one(i)), across: pick([3, 4, 5, 5]), fan: between(0, 10), order, gap, lift: chaos ? between(1, 10) : between(5, 9) }) as Cake;
  }
  if (type === 'rocket') {
    const fill = (i: number) => stars(colors[i], { to: to(), trail: Math.floor(between(0, 4)), burn: between(1.6, 3.6), effect: rnd() < 0.55 ? 'plain' : pick(EFFECTS), layout: rnd() < 0.5 ? 'sphere' : pick(LAYOUTS), size: pick([0, 1, 1, 2]) });
    const r = { ...blankRocket(id), ...base, outer: full() ? fill(0) : null, core: rnd() < 0.6 ? fill(1) : null, nose: pick(NOSES), trail: pick(colors) };
    if (chaos) return cleanPiece({ ...r, burst: rnd() < 0.1 ? 0 : between(0.5, 10), fuse: between(1, 6), motor: between(1, 10), stick: between(1, 10) }) as Rocket;
    Object.assign(r, { burst: between(3, 9), motor: between(6, 9) });
    r.stick = Math.min(10, Math.ceil(stickNeeded(r) * 2) / 2);
    r.fuse = rocketTop(r);
    return cleanPiece(r) as Rocket;
  }
  const shots = Array.from({ length: MOST_SHOTS }, (_, i) => (full() ? shot(colors[i], { kind: pick(SHOT_KINDS), to: to(), effect: rnd() < 0.55 ? 'plain' : pick(EFFECTS) }) : null));
  return cleanPiece({ ...blankCandle(id), ...base, shots, gap: chaos ? between(0.3, 2.5) : between(0.6, 1.3), rounds: pick([1, 1, 2, 3]), lift: chaos ? between(1, 10) : between(5, 9) }) as Candle;
}
