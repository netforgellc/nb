// Packs a whole firework into a short code for a link, and back. One byte for each setting. What comes out of a link is
// not trusted: it goes through the same checks as saved data. No drawing in here, so it can all be tested.
import { cleanPiece, NOSES, ORDERS, ROW_KINDS, ROWS, SHOT_KINDS, STAGE_EFFECTS, TYPES, MOST_SHOTS, type Piece } from './pieces';
import { ALL_LAYOUTS, EFFECTS, TAILS } from './recipe';
import { MOST_SPOTS, type Spot } from './spots';

const VERSION = 1;
type Loose = Record<string, unknown>;
/** Reads or writes, so that both directions share one description and can never disagree. */
class Tape {
  at = 0;
  constructor(
    readonly bytes: number[] = [],
    readonly reading = false,
  ) {}
  n(v?: unknown, scale = 1, add = 0): number {
    if (this.reading) {
      if (this.at >= this.bytes.length) throw new Error('too short');
      return this.bytes[this.at++] / scale - add;
    }
    this.bytes.push(Math.max(0, Math.min(255, Math.round(((v as number) + add) * scale))));
    return v as number;
  }
  pick<V>(v: unknown, list: readonly V[]): V {
    return list[this.n(list.indexOf(v as V))];
  }
  maybe(v: unknown, f: (v: Loose) => Loose): Loose | null {
    return this.n(v ? 1 : 0) ? f((v ?? {}) as Loose) : null;
  }
  text(v: unknown): string {
    const raw = this.reading ? [] : [...new TextEncoder().encode(v as string)].slice(0, 128);
    const long = this.n(raw.length);
    const out = Array.from({ length: long }, (_, i) => this.n(raw[i]));
    // No invisible or direction-changing characters from strangers
    return new TextDecoder().decode(new Uint8Array(out)).replace(/[\p{C}\p{Zl}\p{Zp}\ufffd]/gu, '');
  }
}
/** Two bytes for each star: 6 bits across, 6 up and 4 for the color. */
function picture(t: Tape, v: unknown): Spot[] {
  const list = (v ?? []) as Spot[];
  return Array.from({ length: Math.min(MOST_SPOTS, t.n(list.length)) }, (_, i): Spot => {
    const [x, y, c] = list[i] ?? [0, 0, 0];
    const high = t.n((x << 2) | (y >> 4));
    const low = t.n(((y & 15) << 4) | c);
    return [high >> 2, ((high & 3) << 4) | (low >> 4), low & 15];
  });
}
const filling = (t: Tape) => (f: Loose) => {
  const base = simple(t)(f);
  return base.layout === 'hand' ? { ...base, spots: picture(t, f.spots) } : base;
};
const simple = (t: Tape) => (f: Loose) => ({
  kind: t.pick(f.kind, ['stars', 'shells']),
  color: t.n(f.color),
  to: t.n(f.to, 1, 1),
  trail: t.n(f.trail),
  burn: t.n(f.burn, 10),
  effect: t.pick(f.effect, EFFECTS),
  layout: t.pick(f.layout, ALL_LAYOUTS),
  size: t.n(f.size),
  count: t.n(f.count),
});
const stage = (t: Tape) => (s: Loose) => ({ color: t.n(s.color), to: t.n(s.to, 1, 1), effect: t.pick(s.effect, STAGE_EFFECTS), power: t.n(s.power, 2), burn: t.n(s.burn, 2), stars: t.n(s.stars, 1, 1) });
function body(t: Tape, p: Loose): Loose {
  const type = t.pick(p.type, TYPES);
  const top = { type, name: t.text(p.name), named: !!t.n(p.named ? 1 : 0), wrap: t.n(p.wrap) };
  const fill = filling(t);
  if (type === 'shell')
    return {
      ...top,
      shape: t.pick(p.shape, ['ball', 'can']),
      size: t.n(p.size),
      lift: t.n(p.lift, 2),
      fuse: t.n(p.fuse, 10),
      burst: t.n(p.burst, 2),
      tail: t.pick(p.tail, TAILS),
      outer: t.maybe(p.outer, fill),
      middle: t.maybe(p.middle, fill),
      core: t.maybe(p.core, fill),
    };
  if (type === 'fountain') return { ...top, size: t.n(p.size), nozzle: t.n(p.nozzle, 2), top: t.maybe(p.top, stage(t)), middle: t.maybe(p.middle, stage(t)), bottom: t.maybe(p.bottom, stage(t)) };
  if (type === 'rocket')
    return { ...top, outer: t.maybe(p.outer, fill), core: t.maybe(p.core, fill), nose: t.pick(p.nose, NOSES), burst: t.n(p.burst, 2), fuse: t.n(p.fuse, 10), motor: t.n(p.motor, 2), stick: t.n(p.stick, 2), trail: t.n(p.trail) };
  const shot = (kinds: readonly string[]) => (s: Loose) => ({ kind: t.pick(s.kind, kinds), color: t.n(s.color), to: t.n(s.to, 1, 1), effect: t.pick(s.effect, EFFECTS) });
  if (type === 'candle') {
    const shots = (p.shots ?? []) as unknown[];
    return { ...top, shots: Array.from({ length: MOST_SHOTS }, (_, i) => t.maybe(shots[i], shot(SHOT_KINDS))), gap: t.n(p.gap, 10), rounds: t.n(p.rounds), lift: t.n(p.lift, 2) };
  }
  if (type !== 'cake') throw new Error('no such type');
  const rows = (p.rows ?? []) as unknown[];
  return {
    ...top,
    rows: Array.from({ length: ROWS }, (_, i) => t.maybe(rows[i], (w) => ({ ...shot(ROW_KINDS)(w), shell: t.maybe(w.shell, (r) => body(t, r)) }))),
    across: t.n(p.across),
    fan: t.n(p.fan, 2),
    order: t.pick(p.order, ORDERS),
    gap: t.n(p.gap, 10),
    lift: t.n(p.lift, 2),
  };
}
/** Notices a link that was cut short or mistyped. */
const check = (bytes: number[]) => bytes.reduce((sum, b) => (sum * 31 + b + 7) % 251, 1);

export function pack(p: Piece): string {
  const t = new Tape([VERSION]);
  body(t, p as unknown as Loose);
  const bytes = [...t.bytes, check(t.bytes)];
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
/** The firework in a code, or null if it is damaged. Its id is up to you. */
export function unpack(code: string, id: string): Piece | null {
  if (!/^[\w-]{8,6000}$/.test(code)) return null;
  try {
    const bytes = [...atob(code.replace(/-/g, '+').replace(/_/g, '/'))].map((c) => c.charCodeAt(0));
    const sum = bytes.pop();
    if (sum !== check(bytes) || bytes[0] !== VERSION) return null;
    const t = new Tape(bytes, true);
    t.at = 1;
    const p = body(t, {});
    return t.at === bytes.length ? cleanPiece({ ...p, id }) : null;
  } catch {
    return null;
  }
}
const KEY = '#f=';
export const linkTo = (p: Piece, page: string) => new URL('.', page.split('#')[0]).href + KEY + pack(p);
/** The code in an address, or null if it is not that kind of link. */
export const codeIn = (hash: string) => (hash.startsWith(KEY) ? hash.slice(KEY.length) : null);
/** The same design, whatever it is called. */
export const sameDesign = (a: Piece, b: Piece) => pack({ ...a, name: '', named: false }) === pack({ ...b, name: '', named: false });
