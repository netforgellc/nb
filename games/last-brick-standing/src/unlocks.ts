// What has been earned: stars, silly feats, and the bats, balls and trails they open. No drawing here.
import type { Game, Happened } from './game';
import { NAMES, PAR, TRIAL } from './level';

export type Kind = 'bat' | 'ball' | 'tail';
export interface Thing {
  id: string;
  kind: Kind;
  /** How many stars it takes, or which feat. Neither: it is there from the start. */
  stars?: number;
  feat?: Feat;
}
export type Feat = 'dizzy' | 'fifty' | 'plain' | 'oops' | 'climber' | 'blaze' | 'juggler' | 'painter' | 'organist' | 'comeback';
export const FEATS: Record<Feat, string> = {
  dizzy: 'Get stunned three times in one level',
  fifty: 'Break 50 blocks in a row',
  plain: 'Win a level without catching a power-up',
  oops: 'Lose a ball within three seconds of launching it',
  climber: 'Clear 10 walls in one endless tower',
  blaze: 'Win a level while the ball is on fire',
  juggler: 'Keep three balls in the air for 20 seconds',
  painter: 'Try all five power-ups',
  organist: 'Beat the Frozen Organ',
  comeback: 'Win a level with your last ball',
};
/** Something new for every five stars. */
const EVERY = 5;
const BY_STARS: [Kind, string][] = [
  ['bat', 'pin'], ['tail', 'bubbles'], ['ball', 'marble'], ['bat', 'pencil'], ['ball', 'tennis'], ['tail', 'leaves'],
  ['bat', 'board'], ['ball', 'snow'], ['bat', 'log'], ['ball', 'moon'], ['tail', 'rainbow'], ['bat', 'brush'],
  ['ball', 'orange'], ['tail', 'flakes'], ['bat', 'neon'], ['ball', 'bowling'], ['bat', 'icicle'], ['tail', 'smoke'],
  ['bat', 'canoe'], ['bat', 'iron'], ['tail', 'stars'], ['bat', 'sword'], ['ball', 'sun'], ['bat', 'gold'],
];
const BY_FEAT: [Kind, string, Feat][] = [
  ['bat', 'dog', 'dizzy'], ['ball', 'disco', 'fifty'], ['bat', 'bread', 'plain'], ['ball', 'eye', 'oops'], ['ball', 'planet', 'climber'],
  ['bat', 'hotdog', 'blaze'], ['ball', 'yarn', 'juggler'], ['tail', 'paint', 'painter'], ['tail', 'notes', 'organist'], ['tail', 'lightning', 'comeback'],
];
export const THINGS: Thing[] = [
  { kind: 'bat', id: 'steel' }, { kind: 'ball', id: 'ember' }, { kind: 'tail', id: 'light' },
  ...BY_STARS.map(([kind, id], i) => ({ kind, id, stars: (i + 1) * EVERY })),
  ...BY_FEAT.map(([kind, id, feat]) => ({ kind, id, feat })),
];
export const keyOf = (t: { kind: Kind; id: string }) => `${t.kind}:${t.id}`;

/** What is written down in the browser. Levels go by name, so that their order can change. */
export interface Earned {
  stars: Record<string, number>;
  feats: Feat[];
  powers: string[];
  /** The most walls cleared in one tower. */
  walls: number;
  /** Things the player has already looked at. */
  seen: string[];
  wear: Record<Kind, string>;
}
const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
/** Take what can be used from anything at all, and forget the rest. */
export function read(v: unknown): Earned {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>,
    of = (q: unknown) => (q && typeof q === 'object' ? q : {}) as Record<string, unknown>,
    stars: Record<string, number> = {};
  for (const n of NAMES.slice(0, TRIAL)) {
    const s = of(o.stars)[n];
    if (s === 1 || s === 2 || s === 3) stars[n] = s;
  }
  const e: Earned = {
    stars,
    feats: list(o.feats).filter((f): f is Feat => f in FEATS),
    powers: list(o.powers),
    walls: typeof o.walls === 'number' && o.walls > 0 ? Math.floor(o.walls) : 0,
    seen: list(o.seen),
    wear: { bat: 'steel', ball: 'ember', tail: 'light' },
  };
  for (const t of THINGS) if (of(o.wear)[t.kind] === t.id && isOpen(e, t)) e.wear[t.kind] = t.id;
  return e;
}
export const total = (e: Earned) => Object.values(e.stars).reduce((a, b) => a + b, 0);
export const isOpen = (e: Earned, t: Thing) => (t.stars ? total(e) >= t.stars : t.feat ? e.feats.includes(t.feat) : true);
export const isNew = (e: Earned, t: Thing) => (!!t.stars || !!t.feat) && isOpen(e, t) && !e.seen.includes(keyOf(t));
/** What it takes, and how far along it is, when that can be counted. */
export function need(e: Earned, t: Thing): { text: string; have?: number; of?: number } {
  if (t.stars) return { text: `Get ${t.stars} stars`, have: Math.min(total(e), t.stars), of: t.stars };
  if (t.feat === 'painter') return { text: FEATS.painter, have: Math.min(5, e.powers.length), of: 5 };
  if (t.feat === 'climber') return { text: FEATS.climber, have: Math.min(10, e.walls), of: 10 };
  return { text: t.feat ? FEATS[t.feat] : '' };
}
/** The next thing that stars will open. */
export const nextUp = (e: Earned) => THINGS.find((t) => t.stars && !isOpen(e, t));

export const starsFor = (level: number, hits: number) => (hits <= PAR[level][0] ? 3 : hits <= PAR[level][1] ? 2 : 1);

/** Watches one go, and writes down what it earns. */
export class Watch {
  private stuns = 0;
  private caught = 0;
  private three = 0;
  private from = 0;
  private flying = false;
  constructor(
    private e: Earned,
    /** Which level, or null in the tower. */
    private level: number | null,
  ) {}
  /** Call it after every step. True when something was earned that has to be saved. */
  see(game: Game, happened: Happened[], dt: number): boolean {
    const { e } = this,
      before = e.feats.length + e.powers.length + e.walls + total(e),
      did = (f: Feat) => void (e.feats.includes(f) || e.feats.push(f));
    if (game.phase === 'play' && !this.flying) this.from = game.time;
    this.flying = game.phase === 'play';
    this.three = game.phase === 'play' && game.balls.length >= 3 ? this.three + dt : 0;
    if (this.three >= 20) did('juggler');
    if (game.best >= 50 || game.streak >= 50) did('fifty');
    for (const h of happened) {
      if (h.t === 'stun' && ++this.stuns >= 3 && this.level !== null) did('dizzy');
      if (h.t === 'lost' && game.time - this.from < 3) did('oops');
      if (h.t === 'power') {
        this.caught++;
        if (!e.powers.includes(h.power)) e.powers.push(h.power);
        if (e.powers.length >= 5) did('painter');
      }
      if (h.t === 'climb') {
        e.walls = Math.max(e.walls, h.floor - 1);
        if (e.walls >= 10) did('climber');
      }
      if (h.t !== 'won' || this.level === null) continue;
      const name = NAMES[this.level];
      if (this.level < TRIAL) e.stars[name] = Math.max(e.stars[name] ?? 0, starsFor(this.level, game.batHits));
      if (!this.caught) did('plain');
      if (game.power.fire > 0) did('blaze');
      if (game.lives === 1) did('comeback');
      if (name === 'The Frozen Organ') did('organist');
    }
    return e.feats.length + e.powers.length + e.walls + total(e) !== before;
  }
}
