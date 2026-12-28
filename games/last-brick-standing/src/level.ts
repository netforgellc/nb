// The walls, as small drawings. One letter per block:
//   s stone, r red stone, w wood, H hard stone with iron bands, i and j ice, n snow, k slate, f fire brick, o sooty brick, S steel, a dot is empty,
//   g clear glass, and a, v, e for amber, violet and green glass, p and d for pale and dark planks.
// A capital letter from the list in GIFTS hides a power-up in a block.
import { Crane, Dome, Furnace, Gatehouse, Organ, type Boss } from './boss';
import { HITS, type Block, type Chain, type Kind, type Power } from './structure';

export interface Level {
  blocks: Block[];
  chains: Chain[];
  boss?: Boss;
}
export type Place = 'glasshouse' | 'mill' | 'castle' | 'cavern' | 'foundry';
/** A platform on two chains: which row it hangs in, from which row, where, and what stands on it. */
interface Hang {
  row: number;
  from: number;
  x?: number;
  load: string[];
}
/** What a wall is built from. */
export interface Drawing {
  wall: string;
  hang?: Hang[];
  /** A gallery on two wooden props: the row of its floor, and the row the props stand on. */
  stand?: { row: number; foot: number; x?: number; load: string[] }[];
  /** A forge hammer on one chain: the row it hangs in, from which row, and where. It is two blocks wide and two high. */
  hammer?: { row: number; from: number; x: number }[];
}
interface Plan extends Drawing {
  name: string;
  place: Place;
  /** The most bat hits for three stars and for two. */
  par: [three: number, two: number];
  boss?: 'dome' | 'crane' | 'gate' | 'organ' | 'furnace';
  /** What to do about the boss, shown before the launch. */
  goal?: string;
}

export const W = 0.75;
export const H = 0.44;
/** Blocks side by side, and where the middle of each column is. */
export const COLUMNS = 18;
export const columnX = (i: number) => (i - (COLUMNS - 1) / 2) * W;
const TOP = 14.35; // the top edge of the wall. The space above it is where the ball runs wild.

const PLANS: Plan[] = [
  // ---------- 1. the Glasshouse ----------
  {
    // Wide open in the middle: the first shot flies in by itself
    name: 'First light',
    place: 'glasshouse',
    par: [30, 48],
    wall: `
raaaar......raaaar
rggTgr......rggggr
rgvvgr......rgvvgr
rggggr......rggggr
rrrrrr......rrrrrr
sseess......sseess
ssssss......sssPss
ssssss......ssssss`,
  },
  {
    // An open way up on each side
    name: 'The potting bench',
    place: 'glasshouse',
    par: [18, 30],
    hang: [{ row: 5.5, from: 3, load: ['gvvg', 'vv'] }],
    wall: `
..ssssssssssssss..
..svvvvvvvvvvvvs..
..seggggggggFges..
..seg........ges..
..seg........ges..
..seg........ges..
..seg........ges..
..segggggggggges..
..saaaaaaaaaaaas..
..HHHHHHHHHHHHHH..
..rrsBrrssrrssrr..
..rrssrrssrrssrr..`,
  },
  {
    // No way in until you dig through the thin glass panes
    name: 'Cold frames',
    place: 'glasshouse',
    par: [28, 46],
    wall: `
.ssssssssssssssss.
.saaaaaaaTaaaaaas.
.saeeeeeeeeeeeeas.
.saeggggggggggeas.
..................
..................
rrMssrrrssrrrssrrr
rggssgggssgggssggr
HggHHgggHHgggHHggH
HggHHgggHHgggHHggH
rggssgggssgggssggr`,
  },
  {
    // A great round window in a stone wall
    name: 'The rose window',
    place: 'glasshouse',
    par: [26, 42],
    wall: `
.rBrsaavvvvaasrrr.
.rrsavveeeevvasrr.
.rsavveeggeevvasr.
.rsaveeggggeevasr.
.rsavveeggeevvasr.
.rrsavveeeevvasrr.
.rrrsaavvvvaasrrr.
.rrrrrrssssrrrPrr.
.HssssggggggssssH.`,
  },
  {
    // Steel shelves send the ball sideways through the rows
    name: 'Tomato rows',
    place: 'glasshouse',
    par: [36, 58],
    wall: `
eeeeeeeeeeeeeeeeee
saasaasaaaasaasaas
..................
SSS..HHHHHHHH..SSS
eeeeeFeeeeeeeeeeee
saasaasaaaasaasaas
..................
HHHHH..SSSS..HHHHH
eeeeeeeeeeeeTeeeee
saasaasaaaasaasaas
..................
SS..HHHHHHHHHH..SS
rrrMrrrrrrrrrrrrrr`,
  },
  {
    // Three loaded platforms in one long room
    name: 'Hanging baskets',
    place: 'glasshouse',
    par: [34, 54],
    hang: [{ row: 6, from: 3, x: -4.2, load: ['eae', 'aa'] }, { row: 7.5, from: 3, load: ['vggv', 'gg'] }, { row: 6, from: 3, x: 4.2, load: ['eae', 'aa'] }],
    wall: `
ssrrssrrssrrssrrss
srrsBrrssssrrssrrs
rrrrrrrrrrrrrrrrrr
g................g
g................g
g................g
g................g
g................g
g................g
HHH.HHHHHHHHHH.HHH
rrg.grrrrrPrrg.grr
ssg.gssssssssg.gss`,
  },
  {
    // A tall glass hall with thick walls and a hidden way in
    name: 'The palm house',
    place: 'glasshouse',
    par: [46, 74],
    hang: [{ row: 7, from: 4, load: ['gaaaag', 'vaav', 'vv'] }],
    wall: `
....ssrrggrrss....
..ssrrggggggrrss..
.srPggvvvvvvggrrs.
srrggvvaaaavvggrrs
sHg............gHs
sHg............gHs
rHg............gHr
rHg............gHr
sHg............gHs
sHggvvaaaaaTvvggHs
rHHHHHHggggHHHHHHr
rrssrrsggggsrrsBrr
sggsrrssssssrrsggs
sggs.ssrrrrss.sggs`,
  },
  {
    // The boss. This row hangs under its sill, with two power-ups to start with.
    name: 'The Great Dome',
    place: 'glasshouse',
    par: [18, 34],
    boss: 'dome',
    goal: 'Get past the mirrors and break the three ribs',
    wall: `${'.\n'.repeat(15)}....ggMvaavBgg....`,
  },
  // ---------- 2. the Timber Mill ----------
  {
    // Stacks of planks with wide alleys between them
    name: 'The lumber yard',
    place: 'mill',
    par: [22, 38],
    wall: `
.pppp.wwwwww.pppp.
.wFww.dddddd.wwww.
.dddd.wwwwww.dddd.
.pppppppppTpppppp.
.wwww.wwwwww.wwww.
.dddd.dddddd.dddd.
.ssss.ssssss.ssss.`,
  },
  {
    // A channel up each side, and a load to drop in the middle
    name: 'The log flume',
    place: 'mill',
    par: [26, 42],
    hang: [{ row: 6, from: 3, load: ['wddw', 'ww'] }],
    wall: `
..wwwwwwwwwwwwww..
..dwwBwwddwwwwwd..
..wwppppwwppppww..
..w............w..
..d............d..
..w............w..
..d............d..
..wwwwwwwwwwwwww..
..dppppddddpMppd..
..HHwwwHHHHwwwHH..
..sswwwsssswwwss..`,
  },
  {
    // A plank floor to break through, with stone at the corners
    name: 'The sawpit',
    place: 'mill',
    par: [28, 46],
    wall: `
.wwwwwwwwwwwwwwww.
.dppppppddppppppd.
.dpwwPwpddpwwwwpd.
.dpwwwwpddpwwwwpd.
..................
..................
.HwwwwwHHHHwwwwwH.
.swddddwsswddddws.
.swwwwwwsswFwwwws.
.HHwwwwwwwwwwwwHH.`,
  },
  {
    // Racks of boards with air between them
    name: 'The drying shed',
    place: 'mill',
    par: [32, 50],
    wall: `
.wwwwwwwwwwwwwwww.
.p..............p.
.ddTddd....dddddd.
.p..............p.
.wwwwwMwwwwwwwwww.
.p..............p.
.dddddd....dddddd.
.p..............p.
.wwwwwwwwwwwBwwww.
.s..............s.
.ssHHwwsssswwHHss.`,
  },
  {
    // Two platforms, each loaded on one side
    name: 'Tipping point',
    place: 'mill',
    par: [38, 60],
    hang: [{ row: 6.5, from: 3, x: -3.6, load: ['wwwd', 'ss'] }, { row: 6.5, from: 3, x: 3.6, load: ['dwww', 'ss'] }],
    wall: `
wwwwwwwwwwwwwwwwww
ddpPpwwddddwwpppdd
wwwwwwwwwwwwwwwwww
w.......ss.......w
w.......ss.......w
d.......ss.......d
d.......ss.......d
w.......ss.......w
wwFw..wssssw..wwww
ddpw..wssssw..wpdd
HHww..wHHHHw..wwHH`,
  },
  {
    // A roof on top, a loft inside, and one door
    name: 'The hayloft',
    place: 'mill',
    par: [34, 54],
    hang: [{ row: 6.4, from: 4, load: ['pppppp', 'dppd'] }],
    wall: `
......dddddd......
....ddddwwdddd....
..ddddwwwwwwdddd..
.ddwTwppppppwwwdd.
.w..............w.
.w..............w.
.w..............w.
.w..............w.
.wwwwwwppppwPwwww.
.ddddddwwwwdddddd.
.sHwMwHs..sHwwwHs.
.ssddsss..sssddss.`,
  },
  {
    // Steel rails between the timbers keep the ball in
    name: 'The saw floor',
    place: 'mill',
    par: [30, 50],
    wall: `
.wwwwwwwwwwwwwwww.
.ddBdppppppppdddd.
.wwwwwwwwwwwwwwww.
..................
.SSww..wwww..wwSS.
.wwFw..wwww..wwww.
..................
.w..wwSSSSSSww..w.
.d..ddwwwwwwdT..d.
..................`,
  },
  {
    // The boss. Everything there is belongs to the crane.
    name: 'The Log Crane',
    place: 'mill',
    par: [24, 40],
    boss: 'crane',
    goal: 'Break the glowing chain while it lifts the logs',
    wall: '.',
  },
  // ---------- 3. the Castle ----------
  {
    // Battlements on top and an open gate below
    name: 'The curtain wall',
    place: 'castle',
    par: [26, 42],
    wall: `
.ss.ss.ssss.ss.ss.
.sTsrrssssssrrsss.
.rrssssrrrrssssrr.
.s..............s.
.srrsss....ssPrrs.
.rrsBs......sssrr.
.sssrr......rrsss.
.HHssH......HssHH.`,
  },
  {
    // A loaded gallery on two props, in a room with slits at the sides
    name: 'The gallery',
    place: 'castle',
    par: [26, 42],
    stand: [{ row: 5, foot: 7, load: ['ssrrss', 'rssr'] }],
    wall: `
.rrssrrssssrrssrr.
.sBrrssrrrrssrrss.
.s..............s.
.r..............r.
.s..............s.
.r..............r.
.s..............s.
.ssssssssssssssss.
.rrssrrssssrMssrr.
.HHHssHHHHHHssHHH.
.ssss.ssssss.ssss.`,
  },
  {
    // Three vaults, each with something in it
    name: 'The cellar',
    place: 'castle',
    par: [30, 50],
    wall: `
.sssssrrssrrsssss.
.srrssssssssssrrs.
.r....rr..rr....r.
..................
...wF........ww...
.s.ww.s....s.ww.s.
.s.dd.s.ww.s.dd.s.
.r.dd.r.ww.r.dd.r.
.HHHHHHssssHHHHHH.
.ssrrsssssssTrrss.`,
  },
  {
    // A stained glass window between thick walls
    name: 'The chapel',
    place: 'castle',
    par: [28, 46],
    wall: `
.rrrrssavvassrrrr.
.rrrssavvvvassrrr.
.rBssavveevvassrr.
.rrsavveeeevvasrr.
.rrsaveeggeevasrr.
.rrsaveeggeevasrr.
.rrsaavvggvvaasrr.
.rrssssssssssssrr.
.HHHHrrssssrPHHHH.
.ssrr.ssssss.rrss.`,
  },
  {
    // Two towers with a loaded bridge between them
    name: 'The bridge',
    place: 'castle',
    par: [28, 46],
    hang: [{ row: 5.6, from: 3, load: ['rssssr', 'sss'] }],
    wall: `
.s.ss.rrrrrr.ss.s.
.sTsssrssssrsssss.
.srr.ssssssss.rrs.
.srrs........srrs.
.ssss........ssss.
.srrs........srMs.
.ssss........ssss.
.srrs........srrs.
.ssss.rrBrrr.ssss.`,
  },
  {
    // Break in: the good things are inside
    name: 'The treasury',
    place: 'castle',
    par: [34, 54],
    wall: `
.ssssssssssssssss.
.srrrrrrrrrrrrrrs.
.s..............s.
.s.HHHHHHHHHHHH.s.
.s.HaaaaPaaaaaH.s.
.s.HavTvvvvMvaH.s.
.s.HaaaaaaaaBaH.s.
.s.HHHwwwwwwHHH.s.
.s..............s.
.sssss.ssss.sssss.
.rrrrr.rrrr.rrrrr.`,
  },
  {
    // Steps down from both sides, and two galleries above them
    name: 'The great stair',
    place: 'castle',
    par: [34, 54],
    hang: [{ row: 6, from: 2, load: ['ssrrss', 'gaag'] }],
    wall: `
.rrssssrrrTssssrr.
.ssPrrssssssrrsss.
.s..............s.
.r..............r.
.s..............s.
.s..............s.
.rr............rr.
.sss..........sss.
.srrs........srrs.
.sFrrs......srrss.
.HHssrr....rrssHH.
.rrHHsss..sssHHrr.`,
  },
  {
    // The boss. Everything there is belongs to the building.
    name: 'The Gatehouse',
    place: 'castle',
    par: [30, 50],
    boss: 'gate',
    goal: 'Get in under the arch and break the glowing chains',
    wall: '.',
  },
  // ---------- 4. the Ice Cavern ----------
  {
    // Wide open in the middle. The first patch of ice shows what cracks do
    name: 'Thin ice',
    place: 'cavern',
    par: [24, 40],
    wall: `
nnnnnnn....nnnnnnn
niiTikn....nkiiiin
niiiikn....nkiiiin
nkkkknn....nnkkkkn
njjjjkn....nkjjjjn
njjjjkn....nkjPjjn
nnnnnnn....nnnnnnn
kknnkkn....nkknnkk`,
  },
  {
    // Bands of ice between bands of snow, with a way up at each side
    name: 'The glacier',
    place: 'cavern',
    par: [28, 46],
    wall: `
.nnnnnnnnnnnnnnnn.
.iiiiiiinniiiiiii.
.nnnnkniiiinknnnn.
.nkBnnnniinnnnkkn.
.jjjjnnnnnnnnjjjj.
.nnjjjjnnnnjjjjnn.
.nnnnjjjjjjjjnnnn.
.knnnnnjjjjnnnnnk.
.iiinnnnnnnnMniii.
.niiiikknnkkiiiin.
.nnnnnkkkkkknnnnn.`,
  },
  {
    // A crack runs through the whole wall. Dig down to it
    name: 'The crevasse',
    place: 'cavern',
    par: [36, 60],
    wall: `
nnPnnn...nnnnnnnnn
niiiinn...nnjjjjnn
niiiiknn...njjjjkn
nnnnnknnn...nnBnnn
jjjnnnnnnn...niiii
jjjknnniinn..niiii
nnnTnnniinn..nnnnn
niiiinnnnn..nnjjjn
niiiiknnn..nnnjjjn
nnnnnnnn..nnnnMnnn
kknnnnnniinnnnnnkk`,
  },
  {
    // Thick ice below, and all the good things under the snow
    name: 'The frozen lake',
    place: 'cavern',
    par: [24, 40],
    hang: [{ row: 4.3, from: 2, load: ['njjjjn', 'kk'] }],
    wall: `
.nnnnnnnnnnnnnnnn.
.nkkPknnnnnnkkkkn.
.n..............n.
.n..............n.
.n..............n.
.nnnnnnnnFnnnTnnn.
.jjjjjjjjjjjjjjjj.
.jjjjjjjjjjjjjjjj.
.iiiiiiiiiiiiiiii.
.HHHiiHHHHHHiiHHH.`,
  },
  {
    // A round house of snow. The door is at the bottom
    name: 'The igloo',
    place: 'cavern',
    par: [32, 54],
    wall: `
.....nnnnnnnn.....
...nniiinniiinn...
..nBiiinnnniiinn..
.nnnnn......nnnnn.
.niin........niin.
nnnnn........nnnnn
niin..jjjjjj..niin
nnMn..jjjjjj..nnnn
niin..nnTnnn..niin
nnnn..........nnnn
HHnn..........nnHH`,
  },
  {
    // Loads of ice that slide off when a chain goes
    name: 'The sledge run',
    place: 'cavern',
    par: [36, 58],
    hang: [{ row: 6, from: 3, x: -3, load: ['jjjj', 'iii', 'i'] }, { row: 6, from: 3, x: 3, load: ['jjjj', 'iii', 'i'] }],
    wall: `
.nnnnnnnnnnnnnnnn.
.nkPnnkknnkknnkkn.
.nnnnnnnnnnnnnnnn.
.n..............n.
.n..............n.
.n..............n.
.n..............n.
.n..............n.
.nnHHn.nFnn.nHHnn.
.niiin.niin.niiin.
.niiin.niin.niiin.
.nnnnn.nnnn.nBnnn.`,
  },
  {
    // Three frozen falls between pillars, over a loaded shelf
    name: 'The icefall',
    place: 'cavern',
    par: [36, 58],
    hang: [{ row: 8.2, from: 5, load: ['kjjjjk', 'jjjj', 'ii'] }],
    wall: `
.nnnTnnnnnnnnnnnn.
.niiknniiiinnkiin.
.niiknniiiinnkiin.
.niiknniiiinnkiin.
.nnnnnnnnnnnMnnnn.
.n..............n.
.k..............k.
.n..............n.
.k..............k.
.nHHHnnnPnnnnHHHn.
.njjnnkknnkknnjjn.
.njjnHHHHHHHHnjjn.
.nnBn.nnnnnn.nnnn.`,
  },
  {
    // The boss. Everything there is belongs to the organ.
    name: 'The Frozen Organ',
    place: 'cavern',
    par: [24, 44],
    boss: 'organ',
    goal: 'Hit the pipes that glow while they play',
    wall: '.',
  },
  // ---------- 5. the Foundry ----------
  {
    // Open at both sides, with a corridor inside where the ball runs wild
    name: 'Cast iron',
    place: 'foundry',
    par: [22, 38],
    wall: `
.ffffffffffffffff.
.foTfoofoofoofoof.
.ffffffffffffffff.
..................
.rrfBrrffffrrffrr.
.ffffffffffffffff.
.ooSSooffffooSSoo.
.rrffffrrrrffPfrr.`,
  },
  {
    // Two hammers on chains. Cut one, and it falls through everything below it
    name: 'The drop hammers',
    place: 'foundry',
    par: [28, 46],
    hammer: [{ row: 5, from: 3, x: -3 }, { row: 5, from: 3, x: 3 }],
    wall: `
.ffffffffffffffff.
.foBfoofoofoofoof.
.ffffffffffffffff.
.f..............f.
.f..............f.
.f..............f.
.f..............f.
.f..............f.
.ffffffffffffffff.
.oorMrroooorrrroo.
.ffffffffffffffff.
.rrooorrrrrroTorr.
.HHffffHHHHffffHH.`,
  },
  {
    // A steel pot full of glowing glass, in a room of brick
    name: 'The crucible',
    place: 'foundry',
    par: [28, 46],
    wall: `
.ffffffffffffffff.
.foFffooffooffoof.
.f..............f.
.f..............f.
.f.SaaaaaaaaaaS.f.
.f.SaaaaaaaaTaS.f.
.f.SaaaaaaaaaaS.f.
.f.SSaaaaaaaaSS.f.
.f..SSSaaaaSSS..f.
.f..............f.
.ffffrrffffrrffff.
.oPrrffooooffrroo.`,
  },
  {
    // Rollers of steel, set so that the ball runs between them
    name: 'The rolling mill',
    place: 'foundry',
    par: [34, 56],
    wall: `
.ffffffffffffffff.
.oPfoofoooofoofoo.
..................
.SS..SS....SS..SS.
..................
.ffrrffrrrrfBrrff.
.ffrrffrrrrffrrff.
..................
...SS..SSSS..SS...
..................
.oorroorrrroorroo.
.fffTffffffffffff.
.HHff.fHHHHf.ffHH.`,
  },
  {
    // Drawers of brick behind sooty fronts
    name: 'The pattern shop',
    place: 'foundry',
    par: [30, 50],
    wall: `
.oooooooooooooooo.
.ofToffoffoffoffo.
.offoffoffoffoffo.
..................
.ooooooo..ooooooo.
.orrorro..orMorro.
..................
.ofFoffoffoffoffo.
.offoffoffoffoffo.
.oooooo.oo.oooooo.`,
  },
  {
    // Three hammers over three floors
    name: 'The hoist',
    place: 'foundry',
    par: [32, 54],
    hammer: [{ row: 4.4, from: 3, x: -4.5 }, { row: 5, from: 3, x: 0 }, { row: 4.4, from: 3, x: 4.5 }],
    wall: `
.ffffffffffffffff.
.rPoorroooorroorr.
.ffffffffffffffff.
.f..............f.
.f..............f.
.f..............f.
.f..............f.
.ooffffoFooffffoo.
.f..............f.
.f..............f.
.ffffffffffffffff.
.rroorroooorBoorr.
.SSff.ffSSff.ffSS.`,
  },
  {
    // Everything at once: hammers at the sides, a load of steel in the middle
    name: 'The great forge',
    place: 'foundry',
    par: [36, 60],
    hang: [{ row: 7, from: 3, load: ['SffS', 'ff'] }],
    hammer: [{ row: 5, from: 3, x: -4.5 }, { row: 5, from: 3, x: 4.5 }],
    wall: `
.ffffffffffffffff.
.foTrrooffoorroof.
.fffffBffffffffff.
.S..............S.
.f..............f.
.f..............f.
.f..............f.
.f..............f.
.f..............f.
.S..............S.
.ffffffffffffffff.
.oMrraarrrraarroo.
.oorraarrrraarPoo.
.fff.HHHHHHHH.fff.`,
  },
  {
    // The last boss. Everything there is belongs to the furnace.
    name: 'The Blast Furnace',
    place: 'foundry',
    par: [30, 50],
    boss: 'furnace',
    goal: 'Break the glowing chains, and let the hammers do the rest',
    wall: '.',
  },
  // ---------- trial walls for later worlds ----------
  {
    name: 'The shaft',
    place: 'castle',
    par: [32, 54],
    wall: `
s.ss.ss.ss.ss.ss..
srrssTssrrsssssr..
swwssssswwssssss..
rr.............r..
ss.............s..
sw.............w..
sw.............w..
ss.............s..
rr.............r..
HHHHHHHHHHHHHHHH..
srsswwsPrrswwssr..
swwssrrsssssrrsw..
HHHHHHHHHHHHHHHH..
ss.sM.ss.ss.ss.s..
ss.ss.ss.ss.ss.s..`,
    hang: [{ row: 6.4, from: 3, load: ['swwssws', 'swwws'] }],
  },
  {
    // Glass on the way in: the ball goes straight through it. Ice in the middle: one hit clears a patch.
    name: 'Glass and ice',
    place: 'castle',
    par: [36, 58],
    wall: `
s.iiiiii.iiiiiii.s
srssBiiisssiiissTr
ssrssssssrssssssrs
ggg............ggg
ggg..iiiiiiii..ggg
sgg.iiiiiiiiii.ggs
sgg.iiiiPiiiii.ggs
ggg..iiiiiiii..ggg
ggg............ggg
SssrsssSssSsssrssS
sHHssrrssssrrssHHs
sHggggsssssssggggH
.HgFggssggssggMgH.
.HggggHHggHHggggH.`,
  },
  {
    // Lots of wood to burn, and steel to keep the ball in
    name: 'Timber and steel',
    place: 'castle',
    par: [32, 50],
    wall: `
.wwwwwwwwwwwwwwww.
.wFwwssswwwssswBw.
.wwwwssswwwssswww.
.www..........www.
.www..........www.
.www..........www.
.www..........www.
.SSS..........SSS.
.wwwwwwwPwwwwwwww.
.wwrwwwrwwwrwwwrw.
.SSwwwSSwwSSwwwSS.
.ssMsssssssssssTs.
.ssrssssrrssssrss.`,
    hang: [{ row: 6, from: 3, load: ['wwwwww', 'www'] }],
  },
];
export const PAR = PLANS.map((p) => p.par);
export const GOALS = PLANS.map((p) => p.goal);
export const PLACE = PLANS.map((p) => p.place);
export const NAMES = PLANS.map((p) => p.name);
/** The castle trial wall, which has something of everything. Tests use it. */
export const TRIAL = NAMES.indexOf('The shaft');
const GIFTS: Record<string, Power> = { P: 'plough', F: 'fire', T: 'three', B: 'blast', M: 'magnet' };

const KINDS: Record<string, { kind: Kind; tint?: string }> = {
  s: { kind: 'stone' },
  r: { kind: 'stone', tint: '#a8694f' },
  // Pine, and pale and dark planks
  w: { kind: 'wood' },
  p: { kind: 'wood', tint: '#ffe9c4' },
  d: { kind: 'wood', tint: '#c07a4a' },
  H: { kind: 'hard' },
  // Clear glass, and four colors of stained glass
  g: { kind: 'glass' },
  a: { kind: 'glass', tint: '#ffab3d' },
  v: { kind: 'glass', tint: '#b57aff' },
  e: { kind: 'glass', tint: '#58d27c' },
  // Ice, darker old ice, packed snow, and slate
  i: { kind: 'ice' },
  j: { kind: 'ice', tint: '#5fa8ea' },
  n: { kind: 'stone', tint: '#c3dcff' },
  k: { kind: 'stone', tint: '#6f86ab' },
  S: { kind: 'steel' },
  // Pale fire brick, and dark brick black with soot
  f: { kind: 'stone', tint: '#e8bd8e' },
  o: { kind: 'stone', tint: '#8d7a70' },
};

/** Build one of the walls, or one drawn by hand for trying things out. */
export function build(index = 0, wall?: string): Level {
  const plan = PLANS[index % PLANS.length],
    level = raise(wall ? { wall } : plan);
  if (plan.boss && !wall) level.boss = new { dome: Dome, crane: Crane, gate: Gatehouse, organ: Organ, furnace: Furnace }[plan.boss](level.blocks);
  return level;
}
/** Turn a drawing into blocks and chains. */
export function raise(plan: Drawing): Level {
  const blocks: Block[] = [],
    chains: Chain[] = [];
  const put = (kind: Kind, x: number, y: number, w: number, h: number, set: boolean, tint?: string) => {
    const b: Block = {
      id: blocks.length, kind, x, y, w, h, a: 0, vx: 0, vy: 0, va: 0, hp: HITS[kind], state: 'up',
      set, tint, burn: 0, crack: 0, fell: 0, still: 0, carries: 0, safe: 0,
    };
    blocks.push(b);
    return b;
  };
  plan.wall.trim().split('\n').forEach((line, row) =>
    [...line].forEach((c, i) => {
      const gift = GIFTS[c],
        // A power-up sits in the same material as the block to its left
        k = KINDS[gift ? line[i - 1] : c];
      if (!k) return;
      const b = put(k.kind, columnX(i), TOP - (row + 0.5) * H, W, H, true, k.tint);
      if (gift) b.gift = gift;
    }),
  );
  for (const { row, from, x: mid = 0, load } of plan.hang ?? []) {
    const roof = TOP - from * H,
      top = TOP - row * H,
      wide = load[0].length * W + 0.9,
      beam = put('beam', mid, top - 0.14, wide, 0.28, false);
    load.forEach((line, up) =>
      [...line].forEach((c, i) => put(KINDS[c].kind, mid + (i - (line.length - 1) / 2) * W, top + (up + 0.5) * H, W, H, false, KINDS[c].tint)),
    );
    for (const s of [-1, 1]) {
      const x = mid + s * (wide / 2 - 0.15);
      chains.push({
        id: chains.length, x, y: roof, block: beam, lx: x - mid, ly: 0.14, length: roof - top, hp: 1, state: 'up', carries: 0,
        from: blocks.find((b) => b.set && Math.abs(b.x - x) < W / 2 + 0.01 && Math.abs(b.y - roof - H / 2) < 0.1),
      });
    }
  }
  for (const { row, foot, x: mid = 0, load } of plan.stand ?? []) {
    const top = TOP - row * H,
      floor = TOP - foot * H,
      wide = load[0].length * W + 0.5,
      high = top - 0.28 - floor;
    put('beam', mid, top - 0.14, wide, 0.28, false);
    for (const s of [-1, 1]) put('post', mid + s * (wide / 2 - 0.35), floor + high / 2, 0.3, high, false);
    load.forEach((line, up) =>
      [...line].forEach((c, i) => put(KINDS[c].kind, mid + (i - (line.length - 1) / 2) * W, top + (up + 0.5) * H, W, H, false, KINDS[c].tint)),
    );
  }
  for (const { row, from, x } of plan.hammer ?? []) {
    const roof = TOP - from * H,
      top = TOP - row * H,
      b = put('steel', x, top - H, W * 2 - 0.06, H * 2, false);
    b.part = 'hammer';
    b.tint = '#39414d';
    chains.push({
      id: chains.length, x, y: roof, block: b, lx: 0, ly: H, length: roof - top, hp: 1, state: 'up', carries: 0,
      from: blocks.find((q) => q.set && Math.abs(q.x - x) < W / 2 + 0.01 && Math.abs(q.y - roof - H / 2) < 0.1),
    });
  }
  return { blocks, chains };
}
