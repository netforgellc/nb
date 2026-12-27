// The notes on the corkboard, and the papers you earn. No drawing in here, so it can all be tested.
import { toShots, type Piece } from './pieces';
import { CLASSICS, inksOf, PLAIN, SLOTS, type Filling, type Known, type Recipe } from './recipe';
import { read, write } from './shelf';

/** What just happened outside. */
export interface Show {
  /** Missing when it was not one firework that did it. */
  piece?: Piece;
  known?: Known[];
  /** Metres up, for things that burst. */
  height?: number;
  /** How many went up together. */
  volley?: number;
  /** Something landed or burst right by the ducks. */
  woke?: boolean;
}
export interface Note {
  id: string;
  text: string;
  from: string;
  /** What they write underneath when you have done it. */
  thanks: string;
  /** Color of the paper. */
  paper: string;
  /** The wrapper you get: an index into WRAPS. */
  wrap: number;
  met(s: Show): boolean;
}

const [GOLD, GREEN, PURPLE, PINK, WHITE] = [2, 4, 7, 8, 9];
/** Every shell in a piece: itself, or the small copies in a cake. */
const shells = (p?: Piece): Recipe[] => (p?.type === 'shell' ? [p] : p?.type === 'cake' ? p.rows.flatMap((w) => (w?.kind === 'shell' ? [w.shell ?? CLASSICS[0]] : [])) : []);
const fillings = (p?: Piece): Filling[] => (p?.type === 'rocket' ? [p.outer, p.core] : shells(p).flatMap((r) => SLOTS.map((s) => r[s]))).flatMap((f) => f ?? []);
/** Every color you would see, second colors included. */
export function allColors(p?: Piece): Set<number> {
  const parts: { color: number; to: number; stars?: number }[] = fillings(p).flatMap((f) => inksOf(f).map((color) => ({ color, to: f.to })));
  if (p?.type === 'fountain') parts.push(...[p.top, p.middle, p.bottom].flatMap((s) => s ?? []));
  if (p?.type === 'candle') parts.push(...p.shots.flatMap((s) => s ?? []));
  if (p?.type === 'cake') parts.push(...p.rows.flatMap((w) => (w && w.kind !== 'shell' ? [w] : [])));
  return new Set(parts.flatMap((x) => [x.color, x.to, x.stars ?? -1]).filter((c) => c >= 0));
}
const only = (p: Piece | undefined, ...ok: number[]) => {
  const c = [...allColors(p)];
  return c.length > 0 && c.every((x) => ok.includes(x));
};
const shows = (s: Show, ...k: Known[]) => k.some((x) => s.known?.includes(x));
/** Metres up that counts as high. */
export const HIGH = 100;

export const NOTES: Note[] = [
  { id: 'priya', paper: '#f3e3a2', wrap: 8, text: 'Can you make one that changes its mind?', from: 'Priya, age 9', thanks: 'IT CHANGED ITS MIND!!! Do it again. Please. Again.', met: (s) => shows(s, 'change') },
  { id: 'walt', paper: '#f0d0c8', wrap: 9, text: "Anniversary. She likes hearts. Last year's man got it upside down.", from: 'Walt', thanks: 'She cried. The good kind, I think. Thank you.', met: (s) => shows(s, 'heart') },
  { id: 'gus', paper: '#efe6cf', wrap: 10, text: 'Loud. Just loud.', from: 'Gus', thanks: "WHAT? CAN'T HEAR YOU. LOVED IT.", met: (s) => shows(s, 'salute') || (s.piece?.type === 'shell' && s.piece.size === 2 && s.piece.burst >= 9) },
  { id: 'baby', paper: '#e8eef2', wrap: 11, text: 'Quiet, please. The baby just went down. One pretty thing that stays on the ground and does not crackle.', from: "Gus's neighbour", thanks: 'Not a peep. She slept through it. Now please talk to Gus.', met: (s) => s.piece?.type === 'fountain' && shows(s, 'fountain') && !shows(s, 'crackle') && s.volley === 1 },
  { id: 'mabel', paper: '#e6dcef', wrap: 12, text: 'Something purple that droops. Like my wisteria, but on fire.', from: 'Mabel, across the lake', thanks: 'Better than the wisteria. Do not tell it I said so.', met: (s) => shows(s, 'willow') && fillings(s.piece).some((f) => f.trail === 3 && [f.color, f.to].includes(PURPLE)) },
  { id: 'harold', paper: '#efe6cf', wrap: 13, text: "Six bangs from one shell. I say it can't be done.", from: 'Harold', thanks: 'I counted five. My wife counted six. Fine. Six.', met: (s) => s.piece?.type === 'shell' && !!s.piece.burst && fillings(s.piece).reduce((n, f) => n + (f.kind === 'shells' ? f.count : 0), 1) >= 6 },
  { id: 'mayor', paper: '#f4f1e8', wrap: 14, text: 'The mayor would like something tasteful. White and gold only. No crackling, no flickering. Good luck.', from: 'Town Hall', thanks: 'The mayor nodded. This has not happened before.', met: (s) => only(s.piece, GOLD, WHITE) && !!s.known?.length && !shows(s, 'crackle', 'strobe') },
  { id: 'ducks', paper: '#dcebcb', wrap: 15, text: 'Wake up the ducks. They know what they did.', from: 'Anonymous', thanks: 'Good. They looked very sorry. They will do it again.', met: (s) => !!s.woke },
  { id: 'rosa', paper: '#f7d9e4', wrap: 16, text: 'It is my birthday and I want a cake. A pink one. Only pink. No, not that kind of cake.', from: 'Rosa, at the bakery', thanks: 'I bake forty a day and nobody ever made ME one.', met: (s) => s.piece?.type === 'cake' && only(s.piece, PINK) && toShots(s.piece).length >= 10 },
  { id: 'flo', paper: '#e8eef2', wrap: 17, text: 'I need a green light to steer by. High up. A hundred metres, or I hit the dock again.', from: 'Captain Flo, the ferry', thanks: 'Saw it from the far end. Missed the dock by a whole metre!', met: (s) => (s.height ?? 0) >= HIGH && allColors(s.piece).has(GREEN) },
  { id: 'nadia', paper: '#f3e3a2', wrap: 18, text: 'My class is learning the planets. Could you do Saturn? A gold ball with a ring round it.', from: 'Nadia, the school', thanks: 'Twenty-six children now want to be Saturn.', met: (s) => fillings(s.piece).some((f) => f.layout === 'ring') && fillings(s.piece).some((f) => f.layout === 'sphere' && f.kind === 'stars' && f.color === GOLD) },
  { id: 'twins', paper: '#dcebcb', wrap: 19, text: 'There are eight of us and we all want one AT THE SAME TIME or it is not fair.', from: 'The Okafor cousins', thanks: 'It was fair. We checked.', met: (s) => (s.volley ?? 0) >= 8 },
];
/** Papers for filling the book: at this many effects, this wrapper. Fixed, so that adding effects never takes one back. */
export const BOOK_GIFTS = [7, 14, 21].map((at, i) => ({ at, wrap: 20 + i }));
/** How many notes hang on the board. */
export const UP = 4;

/** Which notes are up, done and dealt with. Saved on this device. */
export class Orders {
  /** By place on the board. null = nothing hangs there. */
  up: (string | null)[] = [];
  /** Done, with the thank-you still on the board. */
  done = new Set<string>();
  /** Done, and the wrapper is yours. */
  kept = new Set<string>();
  constructor(raw: unknown = read('skyburst-notes')) {
    const { up, done, kept } = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const ids = (v: unknown) => (Array.isArray(v) ? v : []).filter((x): x is string => NOTES.some((n) => n.id === x));
    this.kept = new Set(ids(kept));
    const seen = new Set(this.kept);
    // Keep each note in its place, and drop doubles
    this.up = Array.from({ length: UP }, (_, i) => {
      const [id] = ids([Array.isArray(up) ? up[i] : null]);
      if (!id || seen.has(id)) return null;
      seen.add(id);
      return id;
    });
    this.done = new Set(ids(done).filter((id) => this.up.includes(id)));
    this.post();
  }
  /** Fill the gaps on the board with new notes. */
  private post(): void {
    for (let i = 0; i < UP; i++) this.up[i] ??= NOTES.find((n) => !this.kept.has(n.id) && !this.up.includes(n.id))?.id ?? null;
  }
  private save(): void {
    write('skyburst-notes', { up: this.up, done: [...this.done], kept: [...this.kept] });
  }
  at(i: number): Note | undefined {
    return NOTES.find((n) => n.id === this.up[i]);
  }
  /** Tick off whatever this show did. Returns the notes that are newly done. */
  check(s: Show): Note[] {
    const fresh = NOTES.filter((n) => this.up.includes(n.id) && !this.done.has(n.id) && n.met(s));
    for (const n of fresh) this.done.add(n.id);
    if (fresh.length) this.save();
    return fresh;
  }
  /** Take a finished note and its wrapper. Another note goes up in its place. */
  collect(id: string): void {
    if (!this.done.delete(id)) return;
    this.kept.add(id);
    this.up = this.up.map((x) => (x === id ? null : x));
    this.post();
    this.save();
  }
  /** The wrappers you may use, with `found` effects in the book. */
  wraps(found: number): number[] {
    const mine = NOTES.filter((n) => this.kept.has(n.id)).map((n) => n.wrap);
    return [...Array.from({ length: PLAIN }, (_, i) => i), ...mine, ...BOOK_GIFTS.filter((g) => found >= g.at).map((g) => g.wrap)].sort((a, b) => a - b);
  }
}
