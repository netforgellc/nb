import { describe, expect, it } from 'vitest';
import { AIR, CORE, Ground, NX, NZ, ORE, REACH, STAIN, at, xOf, yOf, zOf } from '../src/ground';

const flat = () => new Ground(1, true);
/** Hollows out a box by hand. */
const dig = (g: Ground, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => {
  for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) g.kind[at(x, y, z)] = AIR;
};

describe('blasts', () => {
  it('always does the same thing in the same place', () => {
    const p = [{ x: 90, y: 40.2, z: 90 }];
    expect(flat().blast(p).broken).toEqual(flat().blast(p).broken);
  });

  it('clears about five blocks around one charge', () => {
    const b = flat().blast([{ x: 90, y: 40.2, z: 90 }]).broken;
    const far = b.map((i) => Math.hypot(xOf(i) + 0.5 - 90, yOf(i) + 0.5 - 40.2, zOf(i) + 0.5 - 90));
    expect(Math.max(...far)).toBeGreaterThan(REACH - 0.5);
    expect(Math.max(...far)).toBeLessThan(REACH + 0.5);
  });

  it('grows when charges are grouped: eight in one spot reach twice as far', () => {
    const b = flat().blast(Array.from({ length: 8 }, () => ({ x: 90, y: 40.2, z: 90 }))).broken;
    const deep = Math.max(...b.map((i) => 40.2 - (yOf(i) + 0.5)));
    expect(deep).toBeGreaterThan(9.3);
    expect(deep).toBeLessThan(10.6);
  });

  it('shatters ore that is too close, frees it at the right distance and leaves it beyond', () => {
    const fate = (d: number) => {
      const g = flat(), n = g.nodule(90, 40 - d, 90, 1.3)!;
      const b = g.blast([{ x: 90, y: 40, z: 90 }]);
      return b.shattered.includes(n) ? 'shattered' : b.freed.includes(n) ? 'freed' : 'left';
    };
    expect(fate(CORE - 0.3)).toBe('shattered');
    expect(fate(CORE + 0.3)).toBe('freed');
    expect(fate(5.2)).toBe('freed');
    expect(fate(7)).toBe('left');
  });

  it('never breaks the floor or the rim', () => {
    const g = flat();
    dig(g, 80, 100, 3, 40, 80, 100);
    g.blast(Array.from({ length: 20 }, () => ({ x: 90, y: 3.2, z: 90 })));
    expect(g.solid(90, 1, 90)).toBe(true);
    const h = flat();
    h.blast([{ x: 4, y: 40, z: 90 }]);
    expect(h.solid(1, 38, 90)).toBe(true);
  });
});

describe('what falls down', () => {
  it('holds level ground up, and an ordinary crater drops nothing', () => {
    expect(flat().blast([{ x: 90, y: 40.2, z: 90 }]).pieces).toHaveLength(0);
  });

  it('drops a cut-off block as one piece, with its ore free and whole', () => {
    const g = flat();
    const n = g.nodule(90.5, 34.5, 90.5, 1.2)!;
    // A thick slab on one leg
    dig(g, 80, 100, 20, 31, 80, 100);
    for (let y = 20; y <= 31; y++) for (let z = 89; z <= 91; z++) for (let x = 89; x <= 91; x++) g.kind[at(x, y, z)] = 1;
    for (let y = 32; y < 40; y++) for (let z = 80; z <= 100; z++) for (let x = 80; x <= 100; x++)
      if (x < 82 || x > 98 || z < 82 || z > 98) g.kind[at(x, y, z)] = AIR;
    const b = g.blast([{ x: 90, y: 24, z: 90 }]);
    expect(b.pieces).toHaveLength(1);
    expect(b.pieces[0]!.length).toBeGreaterThan(1500);
    expect(b.freed).toContain(n);
    expect(b.shattered).toHaveLength(0);
  });

  it('leaves nothing hanging in the air on real maps', () => {
    for (const seed of [3, 4]) {
      const g = new Ground(seed);
      for (let k = 0; k < 25; k++) {
        const x = 40 + (k * 37) % 110, z = 40 + (k * 53) % 110;
        const y = g.floor(x, 63, z);
        g.blast([{ x, y, z }, { x: x + 4, y: Math.max(3, y - 5), z }, { x, y: Math.max(3, y - 8), z: z + 3 }]);
      }
      // Everything solid must be joined to the floor
      const seen = new Uint8Array(g.kind.length), todo: number[] = [];
      for (let i = 0; i < NX * NZ; i++) { seen[i] = 1; todo.push(i); }
      while (todo.length) {
        const i = todo.pop()!, x = xOf(i), y = yOf(i), z = zOf(i);
        for (const [a, b, c] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const) {
          if (x + a < 0 || x + a >= NX || z + c < 0 || z + c >= NZ || y + b < 0 || y + b >= 64) continue;
          const j = at(x + a, y + b, z + c);
          if (!seen[j] && g.kind[j] !== AIR) { seen[j] = 1; todo.push(j); }
        }
      }
      let loose = 0;
      g.kind.forEach((v, i) => { if (v !== AIR && !seen[i]) loose++; });
      expect(loose).toBe(0);
    }
  });
});

describe('maps', () => {
  it('are the same for the same seed', () => {
    expect(new Ground(12).kind).toEqual(new Ground(12).kind);
  });

  it('tell the truth: every vein can be found by its color', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const g = new Ground(seed);
      expect(g.veins.length).toBeGreaterThan(12);
      for (const v of g.veins) {
        expect(v.nodules.length).toBeGreaterThan(2);
        if (v.above >= 0) {
          // Its stain reaches the vein above it
          const near = Math.min(...v.nodules.flatMap((a) => g.veins[v.above]!.nodules.map((b) => {
            const p = g.nodules[a - 1]!, q = g.nodules[b - 1]!;
            return Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) - p.r;
          })));
          expect(near).toBeLessThan(STAIN);
          continue;
        }
        // Its stain shows on the surface
        let best = 0;
        for (let z = -8; z <= 8; z++) for (let x = -8; x <= 8; x++) {
          const u = Math.round(v.x) + x, w = Math.round(v.z) + z;
          best = Math.max(best, g.stain[at(u, g.top[u + w * NX]! - 1, w)]!);
        }
        expect(best).toBeGreaterThan(70);
      }
      // No stain without ore near it
      for (let i = 0; i < g.kind.length; i += 997) if (g.stain[i]! > 20)
        expect(g.nodules.some((n) => Math.hypot(n.x - xOf(i), n.y - yOf(i), n.z - zOf(i)) < STAIN + 3)).toBe(true);
      expect(g.kind.includes(ORE)).toBe(true);
    }
  });
});
