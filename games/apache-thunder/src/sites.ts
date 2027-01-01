// Hand-designed bases. Each is drawn on its own small map: x to the right, z towards the gate, middle at 0, 0.
// The map maker turns them to face their road and sets them on level ground.
import type { Kind } from './sim';
import type { Block, SiteKind, Unit } from './zone';

const Q = Math.PI / 2;
/** Half width, half depth and height of what blocks sight. */
export const SOLID: Partial<Record<Kind, [number, number, number]>> = {
  radar: [3.6, 3.1, 6.5], command: [7.1, 4.6, 7.4], barracks: [6.1, 2.9, 3.6], fuel: [2.7, 2.7, 4.6], power: [6.6, 4.2, 5.4], mast: [1, 1, 20], warehouse: [9.1, 5.6, 5.6],
};
export const SCENERY: Record<string, [number, number, number]> = {
  big_tent: [5.4, 2.9, 3.2], house_0: [4.1, 3.2, 3.5], house_1: [4.8, 3.6, 5.2], house_2: [6.1, 4.6, 3.3], house_3: [3.1, 2.8, 3.4], hut_0: [4.1, 3.1, 5.6], hut_1: [5.1, 4.2, 6.6], hut_2: [5.8, 4.2, 5.6], hut_3: [3, 2.7, 5.4], water_tower: [2.2, 2.2, 11], containers: [4.5, 2.4, 3.6], crane: [2.6, 2.6, 10], ref_columns: [6.8, 2.2, 18], ref_furnace: [5.8, 3.4, 13], ref_sphere: [4.4, 4.4, 10.4], oil_tank: [8, 8, 9.2], derrick: [3.2, 3.2, 12], platform: [13.5, 10, 9.6], lighthouse: [2.6, 2.6, 18], shipwreck: [4.6, 22, 7], nomad_tent: [5.2, 2.5, 2.3], well: [1.3, 1.3, 2.1], tomb: [2.6, 2.6, 4.8], old_truck: [1.2, 3.4, 2],
};
type Piece = [string, number, number, number?];
export interface Layout {
  w: number;
  d: number;
  /** Things you can fight or blow up. */
  units: [Kind, number, number, number?][];
  /** Things that are only there. */
  props: Piece[];
}

/** A wall all round, 6 m to a piece, with a gate in the middle of the near side, and one opposite if asked. */
function walls(w: number, d: number, back = false): Piece[] {
  const p: Piece[] = [['gate', 0, d]];
  if (back) p.push(['gate', 0, -d]);
  for (let x = -w + 3; x < w; x += 6) for (const z of [-d, d]) if (Math.abs(x) > 6 || (z < 0 && !back)) p.push(['wall', x, z]);
  for (let z = -d + 3; z < d; z += 6) for (const x of [-w, w]) p.push(['wall', x, z, Q]);
  return p;
}
const ring = (kind: Kind, x: number, z: number, n: number, r: number): Layout['units'] => Array.from({ length: n }, (_, i) => [kind, x + Math.sin(i * 2.4 + 1) * r * (0.5 + (i % 3) * 0.25), z + Math.cos(i * 2.4 + 1) * r * (0.5 + (i % 3) * 0.25), i * 2]);

/** What a man at your base is busy with. */
export type Pose = 'nest' | 'walk' | 'talk' | 'smoke' | 'work' | 'load';
/** Who stands where at your base, on the layout's own map: nests with the way they face, everybody else, and the launcher. */
export const CAMP = {
  nests: [[-32, 20, -0.9], [33, -6, 1.57], [-4, -29, Math.PI], [9, 28, 0]],
  // Two men stroll there and back along these, on open ground between the pad and the tents
  strolls: [[[-14, -12], [-17.5, -3], [-16, 8], [-9, 15.5], [3, 17], [13, 15.5]], [[17.5, 4], [15.5, -8], [9, -16], [0, -14.5], [-8, -13]]],
  // Off duty or at work: where, which way he faces, and what he does
  posts: [[-6.4, -17.8, 1.2, 'talk'], [-4.6, -17, -1.95, 'smoke'], [-9.2, 24.8, -1.7, 'work'], [-10.6, 21, -0.6, 'talk'], [25.6, 4.4, 1.5, 'load'], [25.6, 7.4, 1.7, 'work']] as [number, number, number, Pose][],
  aa: [29, 21],
};
export const LAYOUTS: Record<Exclude<SiteKind, 'town' | 'checkpoint' | 'crash' | 'landmark' | 'platform'>, Layout[]> = {
  home: [
    {
      // A field camp. The pad is in the middle, and the paths in CAMP go past everything here
      w: 36, d: 30, units: [],
      props: [
        ['big_tent', -11, -24], ['big_tent', 28, -22, -Q], ['tent', 5, -24, 0.1], ['tent', 12, -24, -0.1], ['tent', 19, -24, 0.1], ['antenna', -1, -23], ['generator', -20, -22, 0.2],
        ['camo_net', -28, -11, Q], ['crates', -29, -13, 0.3], ['crates', -28, -8, 1.3], ['barrels', -26, -11, 0.4], ['camo_net', 28, 6, Q], ['ammo_rack', 28, 6, Q], ['fuel_bladder', -28, 5, Q], ['barrels', -23.5, 11, 1],
        ['camp_truck', -14, 24, 1.4], ['camp_truck', -24, 26, 1.7], ['jeep', 17, 24, 0.5], ['jeep', 22, -7, 0.1], ['crates', -6, 24, 1], ['crates', 1, 25, 0.2], ['aa_base', 29, 21], ['windsock', 14, 21],
        ['nest', -32, 20, -0.9], ['nest', 33, -6, Q], ['nest', -4, -29, Math.PI], ['nest', 9, 28], ['water_tower', -33, -25],
        ...[-33, -27, 21, 27, 33].map((x): Piece => ['hesco', x, -30]), ...[-33, -27, 21, 27, 33].map((x): Piece => ['hesco', x, 30]),
        ...[-27, -21, 27].map((z): Piece => ['hesco', -36, z, Q]), ...[-27, -21, -15, 15, 21, 27].map((z): Piece => ['hesco', 36, z, Q]),
      ],
    },
  ],
  base: [
    {
      w: 48, d: 39,
      units: [['command', 17, -22], ['barracks', -18, -27], ['barracks', -37, -14, Q], ['flak', -26, 16, 0.6], ['flak', 36, 6, 1.2], ['fuel', 36, -26], ['fuel', 36, -18], ['tower', -42, 33], ['tower', 42, -34], ['tank', 12, 6, 0.2], ['tank', 21, 6, 0.1], ['lorry', -10, -9, 1.3], ['tent', -14, 24, 0.2], ['tent', -23, 30, 0.2], ...ring('trooper', -4, 2, 6, 14)],
      props: [...walls(48, 39), ['sandbags', -26, 21], ['sandbags', 41, 6, Q], ['sandbags', 9, 32, 0.3], ['crates', 31, 26, 1], ['crates', -28, -8, 2], ['barrels', 30, -14], ['barrels', -40, 0], ['containers', 26, 28, 0.1], ['barrels', 30.5, -22, 0.4], ['barrels', 40.5, -22, 2], ['barrels', -20, 25, 1], ['barrels', -44, 12, 0.3], ['barrels', 16.5, 8, 0.7], ['barrels', 38, 30, 2.2]],
    },
    {
      w: 42, d: 45,
      units: [['command', -20, -31], ['barracks', 24, -34], ['barracks', 24, -23], ['flak', 0, -8, 0.4], ['flak', -32, 30, -0.8], ['fuel', -34, -8], ['fuel', -34, 0], ['tower', 37, 40], ['tower', -37, -40], ['tank', 28, 8, -Q], ['tank', 28, 17, -Q], ['pickup', -14, 12, 2.2], ['lorry', 26, 28, -Q], ...ring('trooper', 6, 10, 6, 13)],
      props: [...walls(42, 45), ['sandbags', 0, -3], ['sandbags', 0, -13, Math.PI], ['sandbags', -32, 35], ['crates', 9, -36, 1], ['crates', -30, 14, 0.2], ['barrels', -28, -4], ['containers', 28, -9, 0.05], ['barrels', -38.5, -4, 1.2], ['barrels', -29, -10, 0], ['barrels', 23, 12.5, 0.5], ['barrels', 38, -36, 1], ['barrels', 29, 24, 2], ['water_tower', -2, -36]],
    },
  ],
  depot: [
    {
      w: 34, d: 27,
      units: [['fuel', -22, -16], ['fuel', -13, -16], ['fuel', -22, -7], ['fuel', -13, -7], ['fuel', -22, 2], ['warehouse', 18, -17], ['lorry', 4, 4, 0.1], ['lorry', 11, 4], ['flak', 25, 14, 0.8], ['tower', -29, 21], ...ring('trooper', 3, 10, 4, 9)],
      props: [...walls(34, 27), ['barrels', -5, -14], ['barrels', -4, -10, 1], ['crates', 22, -5, 0.3], ['crates', 27, 2, 1], ['sandbags', 25, 19], ['barrels', -17.5, -11.5, 0.5], ['barrels', -17.5, -2.5, 2], ['barrels', 7.5, 0, 1], ['barrels', 28, -11, 0.2]],
    },
    {
      w: 28, d: 32,
      units: [['fuel', 15, -23], ['fuel', 15, -14], ['fuel', 15, -5], ['fuel', 23, -19], ['fuel', 23, -10], ['warehouse', -14, -22], ['lorry', -20, -4, Q], ['lorry', -20, 4, Q], ['flak', -20, 23, -0.6], ['tower', 23, 26], ...ring('trooper', -3, 12, 4, 9)],
      props: [...walls(28, 32), ['barrels', 7, -10], ['crates', -20, -12, 0.3], ['crates', 18, 8, 1], ['sandbags', -20, 28], ['barrels', 19.5, -14.5, 1], ['barrels', 19.5, -6, 0.3], ['barrels', -15, 0, 2], ['barrels', -22, -14, 0.6]],
    },
  ],
  field: [
    {
      // One well has blown out and burns
      w: 40, d: 33,
      units: [['flak', 26, 18, 0.8], ['fuel', -31, 20], ['lorry', -14, 20, 1.4], ['pickup', 6, 24, 2.4], ...ring('trooper', 2, 12, 4, 10)],
      props: [['pumpjack', -28, -20, 0.1], ['pumpjack', -8, -22, 0.1], ['pumpjack', -30, 2, 0.1], ['pumpjack', 30, -4, 0.1], ['derrick', 26, -21], ['wellhead', 6, -8], ['crates', 14, -26, 0.6], ['containers', -14, 6, 0.05], ['barrels', -26, 24, 1], ['barrels', 16, -16], ['sandbags', 26, 23], ['tent', 14, 26, 0.4]],
    },
    {
      w: 38, d: 36,
      units: [['flak', -24, 22, -0.6], ['fuel', 30, 22], ['fuel', 30, 14], ['lorry', 10, 22, 0.3], ...ring('trooper', -4, 10, 4, 10)],
      props: [['pumpjack', 26, -22, -0.1], ['pumpjack', 6, -24, -0.1], ['pumpjack', 27, -2, -0.1], ['pumpjack', 6, -3, -0.1], ['pumpjack', -13, -5, -0.1], ['derrick', -25, -23], ['crates', -12, -27, 0.6], ['barrels', 24, 18, 1], ['barrels', -16, -18], ['sandbags', -24, 27], ['tent', -8, 27, 0.4], ['containers', -30, 4, Q]],
    },
  ],
  refinery: [
    {
      // The water is on the far side
      w: 54, d: 42,
      units: [['flak', 22, 14, 0.8], ['flak', -14, -35, 3], ['tower', -48, 36], ['tower', 48, 36], ['lorry', 6, 14, 0.2], ['lorry', -4, 26, 1.4], ['pickup', 14, 32, 2.6], ...ring('trooper', 2, 22, 6, 13)],
      props: [
        ...walls(54, 42), ['ref_columns', -32, -21], ['ref_furnace', -8, -20], ['ref_columns', 13, -21], ['ref_furnace', 34, -21, Math.PI], ['ref_sphere', 47, -33], ['ref_sphere', 47, -10], ['flare_stack', -48, -36], ['oil_tank', -40, 10], ['oil_tank', -20, 12], ['oil_tank', 41, 13], ['oil_tank', -30, 30],
        ['pipe_rack', -36, -7], ['pipe_rack', -24, -7], ['pipe_rack', -12, -7], ['pipe_rack', 0, -7], ['pipe_rack', 12, -7], ['pipe_rack', 24, -7], ['pipe_rack', 36, -7],
        ['barrels', 0, 2, 1], ['barrels', 25, 4, 0.4], ['crates', 28, 34, 1], ['containers', 36, 32, 0.1], ['sandbags', 22, 19], ['fuel_tank', 10, 4], ['fuel_tank', 18, 4],
      ],
    },
  ],
  power: [
    { w: 30, d: 24, units: [['power', -8, -10], ['flak', 20, 8, 0.7], ['tower', -25, 18], ...ring('trooper', 5, 8, 3, 7)], props: [...walls(30, 24), ['pole', 6, -14, Q], ['pole', 13, -14, Q], ['pole', 20, -14, Q], ['crates', 22, -4, 0.4], ['barrels', -22, 4], ['sandbags', 20, 13], ['barrels', -18, -11, 0.5], ['barrels', 3, -3, 1.4], ['fuel_tank', -23, -14]] },
  ],
  sam: [
    { w: 22, d: 19, units: [['sam', 0, -3, 0], ['pickup', -14, 9, 1], ...ring('trooper', 8, 6, 3, 6)], props: [['sandbags', 0, 3.2], ['sandbags', 0, -9.2, Math.PI], ['sandbags', 6, -3, Q], ['sandbags', -6, -3, -Q], ['tent', 13, -9, 0.6], ['crates', -12, -9, 1], ['pole', 17, 4]] },
    { w: 24, d: 20, units: [['sam', -8, -5, 0], ['flak', 11, 2, 0.5], ...ring('trooper', 0, 7, 3, 6)], props: [['sandbags', -8, 1.2], ['sandbags', -8, -11.2, Math.PI], ['sandbags', -14, -5, -Q], ['sandbags', 11, 7], ['tent', 6, -12, -0.2], ['crates', 15, -8, 1], ['barrels', -16, 8]] },
  ],
  radar: [
    { w: 15, d: 13, units: [['radar', 0, -2], ['flak', 10, 7, 0.6], ...ring('trooper', -5, 7, 3, 4)], props: [['sandbags', 10, 11, 0.4], ['crates', -9, 3, 0.3], ['barrels', 7, -6]] },
  ],
  mast: [
    { w: 13, d: 12, units: [['mast', 0, -3], ...ring('trooper', -5, 6, 3, 4)], props: [['sandbags', -4, 9, -0.2], ['crates', 8, 5, 0.3], ['barrels', -8, -2]] },
  ],
  prison: [
    {
      w: 31, d: 26,
      units: [['barracks', -14, -16], ['barracks', 6, -16], ['tower', -26, 21], ['tower', 26, -21], ['tower', 26, 21], ['pickup', 12, 6, 0.4], ...ring('trooper', -3, 4, 5, 10)],
      props: [...walls(31, 26), ['water_tower', 22, -8], ['crates', -22, 2, 1], ['tent', -20, 13, Q], ['barrels', -1, -11, 0.4], ['barrels', 16, 7, 1]],
    },
  ],
  port: [
    {
      // The water is on the far side
      w: 58, d: 32,
      units: [['warehouse', -34, 12], ['warehouse', 33, 12], ['command', -8, 14, Math.PI], ['fuel', 50, -4], ['fuel', 50, 4], ['flak', -50, -14, 2.6], ['flak', 26, -16, 3.4], ['tower', -53, 26], ['tower', 53, 26], ['lorry', -14, -6, Q], ['lorry', 4, -6, Q], ['pickup', 16, 22, 0.4], ...ring('trooper', 0, -10, 5, 14)],
      props: [['crane', -30, -26, Math.PI], ['crane', 12, -26, Math.PI], ['containers', -42, -4], ['containers', -28, -10, 0.1], ['containers', 30, -4, Math.PI], ['crates', -4, -18, 1], ['barrels', 42, -10], ['barrels', 46, 0, 1], ['barrels', 45, -6, 0.2], ['barrels', -23, 9, 2], ['barrels', 10, -3, 0.7], ['sandbags', 14, 27, 0.2], ['gate', 0, 32]],
    },
  ],
};
for (const l of LAYOUTS.port) for (let x = -55; x < 58; x += 6) if (Math.abs(x) > 6) l.props.push(['wall', x, 32]);
for (const l of LAYOUTS.port) for (let z = -13; z < 32; z += 6) l.props.push(['wall', -58, z, Q], ['wall', 58, z, Q]);

/** From a layout's own map to the big one. */
export const turned = (at: { x: number; z: number; yaw: number }, x: number, z: number): { x: number; z: number } => {
  const [c, s] = [Math.cos(at.yaw), Math.sin(at.yaw)];
  return { x: at.x + x * c + z * s, z: at.z - x * s + z * c };
};
/** Sets a layout on the ground. */
export function build(l: Layout, at: { x: number; y: number; z: number; yaw: number }, out: { units: Unit[]; blocks: Block[]; put: (name: string, x: number, y: number, z: number, yaw: number) => void }): void {
  for (const [kind, x, z, yaw = 0] of l.units) out.units.push({ kind, ...turned(at, x, z), yaw: at.yaw + yaw, solid: SOLID[kind] });
  for (const [name, x, z, yaw = 0] of l.props) {
    const p = turned(at, x, z);
    out.put(name, p.x, at.y, p.z, at.yaw + yaw);
    const s = SCENERY[name] ?? SOLID[name === 'fuel_tank' ? 'fuel' : (name as Kind)];
    if (s) out.blocks.push({ ...p, w: s[0], d: s[1], yaw: at.yaw + yaw, top: at.y + s[2] });
  }
}
