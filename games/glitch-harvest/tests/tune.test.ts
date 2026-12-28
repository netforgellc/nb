import { describe, expect, it } from 'vitest';
import { Fullness, LAYERS, SONG, broken, hertz, layerFor, rising, stepOf } from '../src/tune';

describe('the tune', () => {
  it('has bars that are exactly full, with notes that exist', () => {
    for (const b of SONG) {
      const notes = b.lead.split(' ').map((n) => n.split(':'));
      expect(notes.reduce((sum, n) => sum + Number(n[1]), 0)).toBe(16);
      for (const [name] of notes) if (name !== '-') expect(hertz(name)).toBeGreaterThan(200);
    }
  });
  it('is in tune', () => {
    expect(hertz('A4')).toBeCloseTo(440);
    expect(hertz('C5')).toBeCloseTo(523.25, 1);
    expect(hertz('E2')).toBeCloseTo(82.41, 1);
    expect(rising(5)).toBeCloseTo(rising(0) * 2);
  });
  it('comes round again without a gap', () => {
    const n = SONG.length * 16;
    expect(stepOf(n)).toEqual(stepOf(0));
    for (let i = 0; i < n; i++) expect(stepOf(i).arp.hz).toBeGreaterThan(200);
  });
  it('sticks during a glitch, but never leaves the bar', () => {
    for (let i = 0; i < 64; i++) {
      expect(broken(i, null)).toBe(i);
      for (const rule of ['ice', 'wrap', 'dark', 'tilt'] as const) expect(Math.floor(broken(i, rule) / 16)).toBe(Math.floor(i / 16));
    }
  });
  it('fills up at once and thins out slowly', () => {
    expect(layerFor(0)).toBe(0);
    expect(layerFor(99)).toBe(LAYERS - 1);
    const f = new Fullness();
    expect(f.update(10, 0.1)).toBe(3);
    let t = 0;
    while (f.update(0, 0.1) === 3) t += 0.1;
    expect(t).toBeGreaterThan(10);
    while (f.update(0, 0.1) > 0) t += 0.1;
    expect(t).toBeLessThan(30);
  });
});
