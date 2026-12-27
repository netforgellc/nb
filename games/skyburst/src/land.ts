// The shape of the shore, and where you can walk. No drawing in here.
export const wobble = (x: number, z: number) =>
  Math.sin(x * 0.21 + z * 0.13) * 0.5 + Math.sin(x * 0.09 - z * 0.31 + 2) * 0.35 + Math.sin(x * 0.63 + z * 0.5) * 0.15;
/** Height of the ground. The lake surface is at 0 and lies towards negative z. */
export function groundAt(x: number, z: number): number {
  const shore = z + wobble(x, 0) * 2;
  const rise = shore < 0 ? shore * 0.25 : 1.7 * (1 - Math.exp(-shore * 0.09));
  return Math.max(-4, rise) + wobble(x * 1.7, z * 1.7) * 0.09;
}
export const DOCK = { x: -7, half: 1.3, from: 6, to: -16, y: 0.95 };
/** The shed is 6 m square. Its door faces the lake and its bench is along the back wall. */
export const SHED = { x: 11, z: 23, half: 3, door: 10, doorHalf: 0.8, floor: groundAt(11, 23) + 0.16 };
export const inShed = (x: number, z: number, edge = 0) =>
  Math.abs(x - SHED.x) < SHED.half + edge && Math.abs(z - SHED.z) < SHED.half + edge;

const onDock = (x: number, z: number) => Math.abs(x - DOCK.x) < DOCK.half && z < DOCK.from && z > DOCK.to;
/** Things you bump into, as circles: x, z, radius. The first four are in the shed. */
export const SOLID = [
  [SHED.x + 2.5, SHED.z - 2.45, 0.32],
  [SHED.x + 2.5, SHED.z - 1.55, 0.36],
  [SHED.x - 2.45, SHED.z + 1.1, 0.2],
  [SHED.x - 2.75, SHED.z - 2.6, 0.15],
  [SHED.x + 3.45, SHED.z - 2.5, 0.36],
  [-19, 8, 0.7],
] as const;
export const LOG = { x: SOLID[5][0], z: SOLID[5][1] };
/** Height of whatever you would stand on here, or null for deep water, walls and the edge of the world. */
export function floorAt(x: number, z: number): number | null {
  if (onDock(x, z)) return Math.max(DOCK.y, groundAt(x, z));
  if (Math.abs(x) > 42 || z > 36) return null;
  if (inShed(x, z, 0.3)) {
    const room = inShed(x, z, -0.35) && z < SHED.z + 1.65; // the bench fills the back
    const doorway = Math.abs(x - SHED.door) < SHED.doorHalf - 0.25 && z < SHED.z;
    return room || doorway ? SHED.floor : null;
  }
  const y = groundAt(x, z);
  return y > 0.06 ? y : null;
}
