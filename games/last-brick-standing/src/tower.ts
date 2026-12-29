// The endless tower: walls put together from hand-made pieces, each with a way in. Deeper in, the way gets narrower and
// the wall harder. The same seed always gives the same tower.
import { COLUMNS, raise, type Drawing, type Level, type Place } from './level';

/** The worlds take turns, three walls each. */
export const ORDER: Place[] = ['glasshouse', 'mill', 'castle', 'cavern', 'foundry'];
export const EACH = 3;
export const placeOf = (floor: number) => ORDER[Math.floor((floor - 1) / EACH) % ORDER.length];

/** Three materials for each world: A is the body of the wall, B and C the pattern. */
const PAINT: Record<Place, string[]> = {
  glasshouse: ['sra', 'srv', 'rse', 'sag', 'rvg'],
  mill: ['wpd', 'dwp', 'pdw', 'wds'],
  castle: ['srs', 'rsr', 'srw', 'rsa'],
  cavern: ['nij', 'nki', 'knj', 'nji'],
  foundry: ['for', 'ofr', 'rfo', 'foa'],
};
/** What another world may lend. */
const GUEST = 'avewdij';

// Half a wall, from the left side to the middle. The other half mirrors it. H is hard stone, S steel.
const TOPS = [
  'AAAAAAAAA ABBABBABB AAAAAAAAA',
  'AA.AA.AA. AAAAAAAAA BBCCBBCCB AAAAAAAAA',
  'CCCCCCCCC AAAAAAAAA ABCABCABC AAAAAAAAA',
  '...AABBBB .AABBCCCC AABBCCCCC AAAAAAAAA',
  'BBBAAABBB BCBACABCB AAAAAAAAA',
  'AAAAAAAAA CC.CC.CC. AAAAAAAAA',
  'BBBBBAAAA ACACACACA AAAAAAAAA',
];
interface Room {
  rows: string;
  /** Things that hang in it. Their rows count from the top of the room. */
  hang?: Drawing['hang'];
  hammer?: Drawing['hammer'];
  /** Something is in the way in the middle. */
  full?: boolean;
}
const empty = (n: number) => Array(n).fill('A........').join(' ');
const ROOMS: Room[] = [
  { rows: empty(6), hang: [{ row: 3.4, from: 0, load: ['ABBBA', 'CCC'] }], full: true },
  { rows: empty(5), hang: [{ row: 3, from: 0, x: -3.2, load: ['ABA', 'CC'] }, { row: 3, from: 0, x: 3.2, load: ['ABA', 'CC'] }] },
  { rows: empty(5), hammer: [{ row: 1.6, from: 0, x: -3 }, { row: 1.6, from: 0, x: 3 }] },
  { rows: 'A........ A..CCCC.. A........ A....BBBB A........' },
  { rows: 'A........ A..CCCCCC A..CCCCCC A..SSS..S A........', full: true },
  { rows: 'A..B..B.. A..B..B.. A..B..B.. A..C..C..' },
  { rows: '.........' },
  { rows: '......... AABBCCBBA .........' },
  { rows: 'A........ A.SS..SS. A........' },
];
const FLOORS = [
  'AAAAAAAAA BBCCBBCCB AAAAAAAAA',
  'AAAAAAAAA ABBBABBBA AAAAAAAAA',
  'AAAAAAAAA ACCABBACC ACCABBACC AAAAAAAAA',
  'BBBAAABBB BBBAAABBB AAAAAAAAA',
  'AAAAAAAAA ABABABABA CCCCCCCCC AAAAAAAAA',
  'AAAAAAAAA A.CC.CC.A AAAAAAAAA',
  'CCAACCAAC AAAAAAAAA',
];

export type Way = 'sides' | 'middle' | 'right';
export interface Wall extends Drawing {
  place: Place;
  way: Way;
  /** Rows of soft blocks that close the way in at the bottom. */
  plug: number;
}

/** Random numbers that are the same every time for the same wall of the same tower. */
function dice(seed: number, floor: number) {
  let n = (seed * 2654435761 + floor * 40503 * 65537) >>> 0 || 1;
  const roll = () => {
    n ^= n << 13;
    n ^= n >>> 17;
    n ^= n << 5;
    return (n >>> 0) / 4294967296;
  };
  for (let i = 0; i < 8; i++) roll();
  return roll;
}

/** Draw wall number `floor`, which counts from 1. */
export function design(seed: number, floor: number): Wall {
  const roll = dice(seed, floor),
    one = <T>(of: readonly T[] | string) => of[Math.floor(roll() * of.length)] as T,
    place = placeOf(floor),
    paint = [...one<string>(PAINT[place])];
  // Later on, the worlds mix
  if (roll() < Math.min(0.75, (floor - 3) * 0.05)) paint[1 + Math.floor(roll() * 2)] = one<string>(GUEST);
  const way = one<Way>(['sides', 'sides', 'middle', 'right']),
    // The middle way needs a room with nothing in the middle. Hammers are for later.
    room = one(ROOMS.filter((r) => !(way === 'middle' && r.full) && !(r.hammer && floor < 6))),
    top = one<string>(TOPS).split(' '),
    rows = [...top, ...room.rows.split(' '), ...one<string>(FLOORS).split(' ')].map((r) => [...r, ...[...r].reverse()]),
    low = top.length;

  // Bands of hard stone and a little steel in the lower part, more of it the higher you get
  const hard = Math.min(0.5, (floor - 2) * 0.03);
  if (roll() < hard * 1.6) {
    const r = rows[rows.length - 1],
      from = Math.floor(roll() * 4),
      kind = floor > 8 && roll() < 0.3 ? 'S' : 'H';
    for (let i = from; i < from + 4; i++) r[i] = r[COLUMNS - 1 - i] = kind;
  }

  // The way in goes all the way up. It starts wide.
  const wide = floor <= 5 ? 2 : 1,
    open: number[] = [];
  if (way === 'sides') for (let i = 0; i < wide; i++) open.push(i, COLUMNS - 1 - i);
  // A single way needs two columns: one is too hard to hit
  else if (way === 'right') open.push(COLUMNS - 1, COLUMNS - 2);
  else for (let i = 0; i < wide; i++) open.push(8 - i, 9 + i);
  const plug = floor > 9 ? Math.min(3, Math.floor(roll() * (1 + floor / 10))) : 0;
  rows.forEach((r, y) => {
    // The ceiling of a room stays, or its chains would hang from nothing
    if (way === 'middle' && y < low && (room.hang || room.hammer)) return;
    for (const i of open) r[i] = y >= rows.length - plug ? 'C' : '.';
  });

  const drawn = rows.map((r) => r.map((c) => ('ABC'.includes(c) ? paint['ABC'.indexOf(c)] : c)));
  // Power-ups sit to the right of a block of the same kind
  const gifts = 'PFTBM',
    spots = drawn.flatMap((r, y) => r.flatMap((c, x) => (x && c === r[x - 1] && !'.HS'.includes(c) ? [[x, y]] : [])));
  for (let k = 0, last = ''; k < (floor % 3 ? 2 : 3) && spots.length; k++) {
    const [[x, y]] = spots.splice(Math.floor(roll() * spots.length), 1);
    let g = one<string>(gifts);
    if (g === last) g = one<string>(gifts);
    // Not next to another one, whose letter hides what it is made of
    if ([drawn[y][x - 1], drawn[y][x + 1]].some((c) => c && gifts.includes(c))) continue;
    drawn[y][x] = last = g;
  }
  const paintLoad = (l: string) => [...l].map((c) => paint['ABC'.indexOf(c)]).join('');
  return {
    place, way, plug,
    wall: drawn.map((r) => r.join('')).join('\n'),
    hang: room.hang?.map((h) => ({ ...h, row: h.row + low, from: h.from + low, load: h.load.map(paintLoad) })),
    hammer: room.hammer?.map((h) => ({ ...h, row: h.row + low, from: h.from + low })),
  };
}
export const floorOf = (seed: number, floor: number): Level => raise(design(seed, floor));
