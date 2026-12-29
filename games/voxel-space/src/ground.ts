// The ground: what every block is, how it was made, what a blast does to it, and what falls down afterwards.
// Nothing here draws. One unit is one block, about half a meter.

export const NX = 192, NY = 64, NZ = 192;
export const AIR = 0, ROCK = 1, HARD = 2, ORE = 3;

/** How far one charge clears rock. */
export const REACH = 5;
/** Glasswing comes loose at this much force, and shatters at this much. Rock breaks at 1. */
export const LOOSEN = 0.75, SHATTER = 3;
/** Distance from one charge at which ore shatters. */
export const CORE = REACH / Math.cbrt(SHATTER);
/** How far the stain spreads from a nodule. */
export const STAIN = 9;
/** Rock may stick out this many blocks before it breaks off. */
const LEDGE = 4;
/** Pieces smaller than this just crumble. */
const CRUMB = 6;

export interface Point { x: number; y: number; z: number }
export interface Nodule extends Point { id: number; r: number; vein: number; cells: number[]; in: boolean }
export interface Vein extends Point { id: number; above: number; nodules: number[] }
export interface Hit extends Point { t: number; nx: number; ny: number; nz: number; cell: number }
export interface Blast { broken: number[]; freed: Nodule[]; shattered: Nodule[]; pieces: number[][] }

export const at = (x: number, y: number, z: number): number => x + NX * (z + NZ * y);
export const xOf = (i: number): number => i % NX;
export const zOf = (i: number): number => ((i / NX) | 0) % NZ;
export const yOf = (i: number): number => (i / (NX * NZ)) | 0;

/** Repeatable random numbers. */
export function dice(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A fixed random number from 0 to 1 for a block. */
export function grain(i: number): number {
  let h = Math.imul(i ^ 0x5bd1e995, 0x27d4eb2d);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

function hills(seed: number): (x: number, z: number) => number {
  const corner = (x: number, z: number) => grain((Math.imul(x, 374761393) + Math.imul(z, 668265263) + seed * 69069) | 0);
  const ease = (t: number) => t * t * (3 - 2 * t);
  return (x, z) => {
    const i = Math.floor(x), k = Math.floor(z), u = ease(x - i), v = ease(z - k);
    const a = corner(i, k), b = corner(i + 1, k), c = corner(i, k + 1), d = corner(i + 1, k + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}
const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Force of a set of charges at one point. Charges add up, so a tight group does far more than one. */
export function force(charges: readonly Point[], x: number, y: number, z: number): number {
  let f = 0;
  for (const c of charges) {
    const d = Math.max(0.5, Math.hypot(c.x - x, c.y - y, c.z - z));
    f += (REACH / d) ** 3;
  }
  return f;
}

export class Ground {
  readonly kind = new Uint8Array(NX * NY * NZ);
  /** 0 to 255: how strongly a nearby vein colors the block. */
  readonly stain = new Uint8Array(NX * NY * NZ);
  /** 1 where shattered ore was sprayed over the rock. */
  readonly spray = new Uint8Array(NX * NY * NZ);
  /** How far a block sticks out from what holds it up. */
  private readonly lean = new Uint8Array(NX * NY * NZ);
  private readonly owner = new Uint16Array(NX * NY * NZ);
  private readonly push = new Float32Array(NX * NY * NZ);
  readonly top = new Uint8Array(NX * NZ);
  readonly nodules: Nodule[] = [];
  readonly veins: Vein[] = [];
  /** Chunks of 16 blocks that must be drawn again. */
  readonly dirty = new Set<number>();

  constructor(readonly seed: number, bare = false) {
    if (bare) this.flat();
    else this.make();
  }

  solid(x: number, y: number, z: number): boolean {
    if (y >= NY) return false;
    if (y < 0 || x < 0 || z < 0 || x >= NX || z >= NZ) return true;
    return this.kind[at(x, y, z)] !== AIR;
  }
  solidAt(x: number, y: number, z: number): boolean {
    return this.solid(Math.floor(x), Math.floor(y), Math.floor(z));
  }

  /** An empty, level test site. */
  private flat(): void {
    this.top.fill(40);
    this.fill();
  }

  private fill(): void {
    for (let z = 0; z < NZ; z++) for (let x = 0; x < NX; x++) {
      const h = this.top[x + z * NX]!;
      const rim = x < 3 || z < 3 || x >= NX - 3 || z >= NZ - 3;
      for (let y = 0; y < h; y++) this.kind[at(x, y, z)] = y < 2 || rim ? HARD : ROCK;
    }
  }

  private make(): void {
    const n = hills(this.seed), rnd = dice(this.seed);
    for (let z = 0; z < NZ; z++) for (let x = 0; x < NX; x++) {
      const mid = Math.hypot(x - NX / 2, z - NZ / 2);
      const roll = n(x / 38, z / 38) * 7 + n(x / 15 + 40, z / 15) * 3 + n(x / 6, z / 6 + 70);
      // Flat-topped hills with steep sides, kept off the starting place
      const mesa = smooth(0.565, 0.61, n(x / 30 + 9, z / 30 + 5) + n(x / 9, z / 9) * 0.05) * smooth(16, 24, mid) * 20;
      const edge = Math.min(x, z, NX - 1 - x, NZ - 1 - z);
      const rim = smooth(13, 3, edge + n(x / 8, z / 8 + 30) * 6 - 3) * 19;
      this.top[x + z * NX] = Math.min(NY - 5, Math.round(27 + roll + Math.max(mesa, rim)));
    }
    this.fill();

    // Places to dig, well apart. The first is in view of the start.
    const spots: Point[] = [];
    for (let n = 0; n < 900 && spots.length < 14; n++) {
      const near = !spots.length;
      const x = near ? NX / 2 + (rnd() - 0.5) * (10 + n / 5) : 20 + rnd() * (NX - 40), z = near ? NZ / 2 - 20 - rnd() * 8 : 20 + rnd() * (NZ - 40);
      // Never so close under a cliff that the stain is hidden inside it
      if (this.top[Math.round(x) + Math.round(z) * NX]! - this.lowest(x, z) > 2) continue;
      if (spots.every((s) => Math.hypot(s.x - x, s.z - z) > 30)) spots.push({ x, y: 0, z });
    }
    spots.forEach((s, k) => {
      let above = -1, x = s.x, z = s.z, y = this.lowest(x, z) - 3.5 - rnd() * 2;
      const deep = k === 0 ? 2 : 1 + Math.floor(rnd() * 3);
      for (let d = 0; d < deep && y > 6; d++) {
        above = this.vein(x, y, z, above, rnd);
        // The next one lies inside the stain of this one, so its color can always be followed down
        const turn = rnd() * 7, off = 2 + rnd() * 3;
        x += Math.cos(turn) * off; z += Math.sin(turn) * off; y -= 7.5 + rnd() * 1.5;
        // Not where it would stick out of a hillside
        if (y > this.lowest(x, z) - 3) break;
      }
    });
  }
  /** The lowest surface near a spot. */
  private lowest(x: number, z: number): number {
    let y = NY;
    for (let k = -7; k <= 7; k++) for (let i = -7; i <= 7; i++) y = Math.min(y, this.top[Math.round(x) + i + (Math.round(z) + k) * NX]!);
    return y;
  }

  private vein(x: number, y: number, z: number, above: number, rnd: () => number): number {
    const v: Vein = { id: this.veins.length, x, y, z, above, nodules: [] };
    this.veins.push(v);
    const want = 5 + Math.floor(rnd() * 4);
    for (let t = 0; t < 400 && v.nodules.length < want; t++) {
      const a = rnd() * 7, far = v.nodules.length ? 2 + rnd() * 3.5 : 0;
      const n = this.nodule(x + Math.cos(a) * far, y + (far && (rnd() - 0.5) * 3.4), z + Math.sin(a) * far, 1.15 + rnd() * 0.65, v.id);
      if (n) v.nodules.push(n.id);
    }
    return v.id;
  }

  /** Puts one nodule in the rock, if there is room for it. */
  nodule(x: number, y: number, z: number, r: number, vein = -1): Nodule | null {
    const cells: number[] = [];
    for (let k = Math.floor(z - r); k <= z + r; k++) for (let j = Math.floor(y - r); j <= y + r; j++)
      for (let i = Math.floor(x - r); i <= x + r; i++) {
        if (Math.hypot(i + 0.5 - x, j + 0.5 - y, k + 0.5 - z) > r) continue;
        if (this.kind[at(i, j, k)] !== ROCK || !this.solid(i, j + 1, k)) return null;
        // Never touching another nodule, so each comes out by itself
        for (const [a, b, c] of SIDES) if (this.kind[at(i + a, j + b, k + c)] === ORE) return null;
        cells.push(at(i, j, k));
      }
    if (!cells.length) return null;
    const n: Nodule = { id: this.nodules.length + 1, x, y, z, r, vein, cells, in: true };
    this.nodules.push(n);
    for (const c of cells) { this.kind[c] = ORE; this.owner[c] = n.id; }
    const s = STAIN + r;
    for (let k = Math.max(0, Math.floor(z - s)); k < Math.min(NZ, z + s); k++)
      for (let j = Math.max(0, Math.floor(y - s)); j < Math.min(NY, y + s); j++)
        for (let i = Math.max(0, Math.floor(x - s)); i < Math.min(NX, x + s); i++) {
          const near = 1 - (Math.hypot(i + 0.5 - x, j + 0.5 - y, k + 0.5 - z) - r) / STAIN;
          const c = at(i, j, k);
          if (near > 0) this.stain[c] = Math.max(this.stain[c]!, Math.min(255, near * 255));
        }
    return n;
  }

  /** Marks everything that has to be drawn again when this block changes, edges of its neighbors included. */
  private touch(i: number): void {
    const x = xOf(i), y = yOf(i), z = zOf(i);
    for (let a = -1; a <= 1; a += 2) for (let b = -1; b <= 1; b += 2) for (let c = -1; c <= 1; c += 2) {
      const u = x + a, v = y + b, w = z + c;
      if (u >= 0 && v >= 0 && w >= 0 && u < NX && v < NY && w < NZ) this.dirty.add(chunkOf(u, v, w));
    }
  }
  private clear(i: number): void {
    this.kind[i] = AIR;
    this.touch(i);
  }
  private take(n: Nodule): void {
    n.in = false;
    for (const c of n.cells) this.clear(c);
  }

  /** Sets off all charges at once. */
  blast(charges: readonly Point[]): Blast {
    const out: Blast = { broken: [], freed: [], shattered: [], pieces: [] };
    if (!charges.length) return out;
    const wide = Math.min(30, REACH * Math.cbrt(charges.length)) + 1;
    const felt: number[] = [];
    let x0 = NX, x1 = 0, z0 = NZ, z1 = 0;
    for (const c of charges) {
      const ax = Math.max(0, Math.floor(c.x - wide)), bx = Math.min(NX - 1, Math.floor(c.x + wide));
      const ay = Math.max(0, Math.floor(c.y - wide)), by = Math.min(NY - 1, Math.floor(c.y + wide));
      const az = Math.max(0, Math.floor(c.z - wide)), bz = Math.min(NZ - 1, Math.floor(c.z + wide));
      x0 = Math.min(x0, ax); x1 = Math.max(x1, bx); z0 = Math.min(z0, az); z1 = Math.max(z1, bz);
      for (let y = ay; y <= by; y++) for (let z = az; z <= bz; z++) for (let x = ax; x <= bx; x++) {
        const i = at(x, y, z);
        if (this.kind[i] !== ROCK) continue;
        const d2 = Math.max(0.25, (x + 0.5 - c.x) ** 2 + (y + 0.5 - c.y) ** 2 + (z + 0.5 - c.z) ** 2);
        if (this.push[i] === 0) felt.push(i);
        this.push[i]! += 125 / (d2 * Math.sqrt(d2));
      }
    }
    for (const n of this.nodules) {
      if (!n.in) continue;
      const f = force(charges, n.x, n.y, n.z);
      if (f >= SHATTER) { this.take(n); out.shattered.push(n); }
      else if (f >= LOOSEN) { this.take(n); out.freed.push(n); }
    }
    for (const i of felt) {
      // A little rough, but always the same for the same block
      if (this.push[i]! >= 0.88 + grain(i) * 0.24) { this.clear(i); out.broken.push(i); }
      this.push[i] = 0;
    }
    for (const n of this.nodules) if (n.in && n.x > x0 - 3 && n.x < x1 + 3 && n.z > z0 - 3 && n.z < z1 + 3 && this.bare(n) >= 0.6) {
      this.take(n); out.freed.push(n);
    }
    for (const n of out.shattered) this.splash(n);
    this.settle(x0 - 9, x1 + 9, z0 - 9, z1 + 9, out);
    return out;
  }

  /** How much of a nodule is uncovered, from 0 to 1. */
  bare(n: Nodule): number {
    let open = 0, all = 0;
    for (const c of n.cells) for (const [a, b, d] of SIDES) {
      const x = xOf(c) + a, y = yOf(c) + b, z = zOf(c) + d;
      const o = this.solid(x, y, z);
      if (o && this.owner[at(x, y, z)] === n.id) continue;
      all++;
      if (!o) open++;
    }
    return open / all;
  }

  private splash(n: Nodule): void {
    for (let k = -8; k <= 8; k++) for (let j = -8; j <= 8; j++) for (let i = -8; i <= 8; i++) {
      const x = Math.floor(n.x) + i, y = Math.floor(n.y) + j, z = Math.floor(n.z) + k, d = Math.hypot(i, j, k);
      if (d > 8 || y < 0 || y >= NY || x < 0 || z < 0 || x >= NX || z >= NZ) continue;
      const c = at(x, y, z);
      if (this.kind[c] !== ROCK || grain(c + 7) > 0.2 * (1.15 - d / 8)) continue;
      if (SIDES.some(([a, b, e]) => !this.solid(x + a, y + b, z + e))) { this.spray[c] = 1; this.touch(c); }
    }
  }

  /** Finds rock with nothing to hold it up and takes it out of the ground, piece by piece. */
  private settle(ax: number, bx: number, az: number, bz: number, out: Blast): void {
    const x0 = Math.max(0, ax), x1 = Math.min(NX - 1, bx), z0 = Math.max(0, az), z1 = Math.min(NZ - 1, bz);
    const { kind, lean } = this;
    for (let again = true; again; ) {
      again = false;
      const steps: number[][] = Array.from({ length: LEDGE + 1 }, () => []);
      const offer = (i: number, v: number) => {
        if (v <= LEDGE && kind[i] !== AIR && v < lean[i]!) { lean[i] = v; steps[v]!.push(i); }
      };
      for (let y = 0; y < NY; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) lean[at(x, y, z)] = 255;
      for (let y = 0; y < NY; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        const i = at(x, y, z);
        if (kind[i] === HARD) offer(i, 0);
        // Rock outside the area keeps what held it before
        if (x === x0 && x > 0 && kind[i - 1] !== AIR) offer(i, lean[i - 1]! + 1);
        if (x === x1 && x < NX - 1 && kind[i + 1] !== AIR) offer(i, lean[i + 1]! + 1);
        if (z === z0 && z > 0 && kind[i - NX] !== AIR) offer(i, lean[i - NX]! + 1);
        if (z === z1 && z < NZ - 1 && kind[i + NX] !== AIR) offer(i, lean[i + NX]! + 1);
      }
      for (let v = 0; v <= LEDGE; v++) for (let n = 0; n < steps[v]!.length; n++) {
        const i = steps[v]![n]!;
        if (lean[i] !== v) continue;
        const x = xOf(i), y = yOf(i), z = zOf(i);
        if (y < NY - 1) offer(i + NX * NZ, v);
        if (x > x0) offer(i - 1, v + 1);
        if (x < x1) offer(i + 1, v + 1);
        if (z > z0) offer(i - NX, v + 1);
        if (z < z1) offer(i + NX, v + 1);
        if (y > 0) offer(i - NX * NZ, v + 1);
      }
      // Ore in a falling piece comes free whole. That may leave more rock hanging, so look again.
      for (let y = 0; y < NY; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        const i = at(x, y, z);
        if (kind[i] !== ORE || lean[i] !== 255) continue;
        const n = this.nodules[this.owner[i]! - 1]!;
        this.take(n); out.freed.push(n);
        again = true;
      }
      if (again) continue;
      for (let y = 0; y < NY; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        const first = at(x, y, z);
        if (kind[first] === AIR || lean[first] !== 255) continue;
        const piece = [first];
        this.clear(first);
        for (let n = 0; n < piece.length; n++) {
          const i = piece[n]!;
          for (const [a, b, c] of SIDES) {
            const u = xOf(i) + a, v = yOf(i) + b, w = zOf(i) + c;
            if (u < x0 || u > x1 || w < z0 || w > z1 || v < 0 || v >= NY) continue;
            const j = at(u, v, w);
            if (kind[j] !== AIR && lean[j] === 255) { this.clear(j); piece.push(j); }
          }
        }
        if (piece.length < CRUMB) out.broken.push(...piece);
        else out.pieces.push(piece);
      }
    }
  }

  /** The first solid block along a line. The direction must have length 1. */
  ray(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, far: number): Hit | null {
    let x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz), t = 0, nx = 0, ny = 0, nz = 0;
    const sx = Math.sign(dx), sy = Math.sign(dy), sz = Math.sign(dz);
    const tx = dx ? Math.abs(1 / dx) : Infinity, ty = dy ? Math.abs(1 / dy) : Infinity, tz = dz ? Math.abs(1 / dz) : Infinity;
    let ux = dx ? (dx > 0 ? x + 1 - ox : ox - x) * tx : Infinity;
    let uy = dy ? (dy > 0 ? y + 1 - oy : oy - y) * ty : Infinity;
    let uz = dz ? (dz > 0 ? z + 1 - oz : oz - z) * tz : Infinity;
    while (t <= far) {
      if (this.solid(x, y, z)) {
        const inside = x >= 0 && y >= 0 && z >= 0 && x < NX && z < NZ;
        return { t, x: ox + dx * t, y: oy + dy * t, z: oz + dz * t, nx, ny, nz, cell: inside ? at(x, y, z) : -1 };
      }
      nx = ny = nz = 0;
      if (ux < uy && ux < uz) { t = ux; ux += tx; x += sx; nx = -sx; }
      else if (uy < uz) { t = uy; uy += ty; y += sy; ny = -sy; }
      else { t = uz; uz += tz; z += sz; nz = -sz; }
    }
    return null;
  }

  /** Height of the ground under a point, looking down from it. */
  floor(x: number, y: number, z: number): number {
    const i = Math.floor(x), k = Math.floor(z);
    for (let j = Math.min(NY - 1, Math.floor(y)); j >= 0; j--) if (this.solid(i, j, k)) return j + 1;
    return 0;
  }

  /** Moves a ball out of the rock. Returns the way it was pushed, or null. */
  eject(p: Point, r: number): Point | null {
    let px = 0, py = 0, pz = 0;
    for (let pass = 0; pass < 3; pass++) {
      let deep = 0, vx = 0, vy = 0, vz = 0;
      for (let y = Math.floor(p.y - r); y <= Math.floor(p.y + r); y++)
        for (let z = Math.floor(p.z - r); z <= Math.floor(p.z + r); z++)
          for (let x = Math.floor(p.x - r); x <= Math.floor(p.x + r); x++) {
            if (!this.solid(x, y, z)) continue;
            const dx = p.x - Math.min(x + 1, Math.max(x, p.x)), dy = p.y - Math.min(y + 1, Math.max(y, p.y)), dz = p.z - Math.min(z + 1, Math.max(z, p.z));
            const d = Math.hypot(dx, dy, dz);
            if (d >= r || r - d <= deep) continue;
            deep = r - d;
            if (d > 1e-4) { vx = dx / d; vy = dy / d; vz = dz / d; } else { vx = 0; vy = 1; vz = 0; }
          }
      if (!deep) break;
      p.x += vx * deep; p.y += vy * deep; p.z += vz * deep;
      px += vx * deep; py += vy * deep; pz += vz * deep;
    }
    const l = Math.hypot(px, py, pz);
    return l ? { x: px / l, y: py / l, z: pz / l } : null;
  }
}

export const SIDES: readonly (readonly [number, number, number])[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
export const CX = NX / 16, CY = NY / 16, CZ = NZ / 16;
export const chunkOf = (x: number, y: number, z: number): number => (x >> 4) + CX * ((z >> 4) + CZ * (y >> 4));
