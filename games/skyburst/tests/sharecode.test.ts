import { describe, expect, it } from 'vitest';
import { randomPiece } from '../src/launchpad';
import { cleanPiece, READY, TYPES, type Cake, type Piece } from '../src/pieces';
import { COLORS } from '../src/recipe';
import { codeIn, linkTo, pack, sameDesign, unpack } from '../src/sharecode';
import { random } from '../src/sim';

const rnd = random(4);
const lots: Piece[] = [...READY, ...TYPES.flatMap((t) => Array.from({ length: 60 }, (_, i) => randomPiece(t, `r${i}`, i % 2 === 0, rnd)))];

describe('a firework in a link', () => {
  it('comes out exactly as it went in', () => {
    for (const p of lots) {
      const safe = cleanPiece(p)!;
      // Shells inside a cake lose their old id, which nothing uses
      if (safe.type === 'cake') for (const r of safe.rows) if (r?.shell) r.shell.id = 'x';
      expect(unpack(pack(safe), p.id), p.name).toEqual(safe);
    }
  });
  it('is short enough for a text message', () => {
    for (const p of lots) expect(linkTo(p, 'https://example.org/skyburst/').length).toBeLessThan(700);
    expect(pack(READY[0]).length).toBeLessThan(70);
  });
  it('points at the game, whatever was in the address', () => {
    const url = linkTo(READY[0], 'https://example.org/skyburst/?q=1#f=old');
    expect(url.startsWith('https://example.org/skyburst/#f=')).toBe(true);
    expect(codeIn(new URL(url).hash)).toBe(pack(READY[0]));
    expect(codeIn('#skyburst')).toBe(null);
  });
  it('keeps names in any language', () => {
    for (const name of ['Épée de feu', '花火大会', 'Boom 🎆!']) expect(unpack(pack({ ...READY[0], name }), 'x')?.name).toBe(name);
  });
});
describe('a link from a stranger', () => {
  it('is refused when it is cut short, changed or nonsense', () => {
    const code = pack(READY[10]);
    for (let n = 0; n < code.length; n++) expect(unpack(code.slice(0, n), 'x')).toBe(null);
    for (const bad of ['', 'hello there', '<script>', 'A'.repeat(5000), '________', '%00']) expect(unpack(bad, 'x')).toBe(null);
    let through = 0;
    for (let i = 0; i < code.length; i++) if (unpack(code.slice(0, i) + (code[i] === 'A' ? 'B' : 'A') + code.slice(i + 1), 'x')) through++;
    expect(through).toBeLessThan(2);
  });
  it('can never hold a setting the game does not allow', () => {
    // Right checksum, wild contents
    const forge = (bytes: number[]) => {
      const sum = bytes.reduce((s, b) => (s * 31 + b + 7) % 251, 1);
      return btoa(String.fromCharCode(...bytes, sum)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    };
    let made = 0;
    for (let n = 0; n < 4000; n++) {
      const bytes = [1, n % 5, 0, 1, ...Array.from({ length: 6 + Math.floor(rnd() * 70) }, () => Math.floor(rnd() * (n % 2 ? 256 : 4)))];
      const p = unpack(forge(bytes), 'x');
      if (!p) continue;
      made++;
      expect(cleanPiece(p)).toEqual(p);
      expect(p.id).toBe('x');
    }
    expect(made).toBeGreaterThan(0);
    const wild = unpack(pack({ ...(READY.find((p) => p.type === 'cake') as Cake), gap: 25, lift: 99, across: 200, wrap: 250 }), 'x') as Cake;
    expect([wild.across, wild.lift]).toEqual([5, 10]);
    expect(wild.rows.every((r) => !r || COLORS[r.color])).toBe(true);
  });
  it('has its name tidied', () => expect(unpack(pack({ ...READY[0], name: 'A\u202eB\u0000C\nD'.padEnd(60, 'x') }), 'x')?.name).toMatch(/^ABCDx{28}$/));
  it('is recognised when you already have it', () => {
    expect(sameDesign(READY[0], { ...READY[0], id: 'other', name: 'Bob' })).toBe(true);
    expect(sameDesign(READY[0], READY[1])).toBe(false);
  });
});
