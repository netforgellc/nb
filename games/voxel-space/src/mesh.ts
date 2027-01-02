// Turns blocks into shapes: only the faces that can be seen, each corner darkened where blocks meet.
import { BufferAttribute, BufferGeometry, Color } from 'three';
import { CX, CZ, Ground, NX, NZ, ORE, grain, xOf, yOf, zOf } from './ground';

const linear = (hex: number): [number, number, number] => { const c = new Color(hex); return [c.r, c.g, c.b]; };
/** Bands of rock, from the bottom up. */
const BANDS = [0x7d3a22, 0x99492a, 0xb85d35, 0xa65230, 0xc97645, 0xb4603a, 0xd58a55].map(linear);
const MINT = linear(0x58f5c8), SHARD = linear(0xf4fff9);

export type Paint = [number, number, number, number];
const box: Paint = [0, 0, 0, 0];
/** Color of a block, and how much it glows. */
export function paint(g: Ground, i: number): Paint {
  const n = grain(i), y = yOf(i);
  if (g.kind[i] === ORE) { box[0] = MINT[0] * (0.75 + n * 0.5); box[1] = MINT[1]; box[2] = MINT[2]; box[3] = 0.6; return box; }
  if (g.spray[i]) { box[0] = SHARD[0]; box[1] = SHARD[1]; box[2] = SHARD[2]; box[3] = 0.35; return box; }
  // The bands wander a little, or they look like stripes
  const b = BANDS[Math.floor((y + Math.sin(xOf(i) * 0.09) * 1.5 + Math.sin(zOf(i) * 0.07) * 1.5 + 9) / 3.2) % BANDS.length]!;
  const l = 0.86 + n * 0.26, s = g.stain[i]! / 255;
  // Both the number of stained blocks and the depth of their color grow towards the vein
  const m = grain(i + 31) < s * 1.5 - 0.06 ? 0.16 + s * s * 0.78 : 0;
  box[0] = b[0] * l * (1 - m) + MINT[0] * m * 0.8;
  box[1] = b[1] * l * (1 - m) + MINT[1] * m * 0.8;
  box[2] = b[2] * l * (1 - m) + MINT[2] * m * 0.8;
  box[3] = m * m * 0.3;
  return box;
}

// Each side: the way it faces, then two edges whose cross product is that way
const FACES = [
  [1, 0, 0, 0, 1, 0, 0, 0, 1], [-1, 0, 0, 0, 0, 1, 0, 1, 0],
  [0, 1, 0, 0, 0, 1, 1, 0, 0], [0, -1, 0, 1, 0, 0, 0, 0, 1],
  [0, 0, 1, 1, 0, 0, 0, 1, 0], [0, 0, -1, 0, 1, 0, 1, 0, 0],
] as const;
const DARK = [0.5, 0.68, 0.85, 1];
const CORNERS = [[0, 0], [1, 0], [1, 1], [0, 1]] as const;

type Full = (x: number, y: number, z: number) => boolean;

/** One shape for a list of blocks, measured from a middle point. Null if nothing can be seen. */
export function shape(g: Ground, cells: Iterable<number>, full: Full, ox: number, oy: number, oz: number): BufferGeometry | null {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [];
  let v = 0;
  for (const i of cells) {
    const x = xOf(i), y = yOf(i), z = zOf(i);
    let p: Paint | null = null;
    for (const [nx, ny, nz, ax, ay, az, bx, by, bz] of FACES) {
      const px = x + nx, py = y + ny, pz = z + nz;
      if (full(px, py, pz)) continue;
      p ??= paint(g, i);
      const ao: number[] = [];
      for (const [a, b] of CORNERS) {
        const s = a ? 1 : -1, t = b ? 1 : -1;
        const m = full(px + ax * s, py + ay * s, pz + az * s), n = full(px + bx * t, py + by * t, pz + bz * t);
        const k = m && n ? 0 : 3 - +m - +n - +full(px + ax * s + bx * t, py + ay * s + by * t, pz + az * s + bz * t);
        ao.push(k);
        const l = DARK[k]!;
        pos.push(x + Math.max(0, nx) + ax * a + bx * b - ox, y + Math.max(0, ny) + ay * a + by * b - oy, z + Math.max(0, nz) + az * a + bz * b - oz);
        nor.push(nx, ny, nz);
        col.push(Math.min(1, p[0] * l) * 255, Math.min(1, p[1] * l) * 255, Math.min(1, p[2] * l) * 255, p[3] * 255);
      }
      // Cut the square along the smoother diagonal
      if (ao[0]! + ao[2]! >= ao[1]! + ao[3]!) idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
      else idx.push(v + 1, v + 2, v + 3, v + 1, v + 3, v);
      v += 4;
    }
  }
  if (!v) return null;
  const s = new BufferGeometry();
  s.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  s.setAttribute('normal', new BufferAttribute(new Int8Array(nor), 3));
  s.setAttribute('color', new BufferAttribute(new Uint8Array(col), 4, true));
  s.setIndex(new BufferAttribute(v > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), 1));
  s.computeBoundingSphere();
  return s;
}

export function chunk(g: Ground, c: number): BufferGeometry | null {
  const x0 = (c % CX) * 16, z0 = (((c / CX) | 0) % CZ) * 16, y0 = ((c / (CX * CZ)) | 0) * 16;
  const cells: number[] = [];
  for (let y = y0; y < y0 + 16; y++) for (let z = z0; z < z0 + 16; z++) {
    let i = x0 + NX * (z + NZ * y);
    for (let x = 0; x < 16; x++, i++) if (g.kind[i]) cells.push(i);
  }
  return shape(g, cells, (x, y, z) => g.solid(x, y, z), x0, y0, z0);
}

export function lump(g: Ground, cells: readonly number[], ox: number, oy: number, oz: number): BufferGeometry | null {
  const own = new Set(cells);
  return shape(g, cells, (x, y, z) => x >= 0 && z >= 0 && x < NX && z < NZ && y >= 0 && own.has(x + NX * (z + NZ * y)), ox, oy, oz);
}
