import { describe, expect, it, vi } from 'vitest';
import { BANDS, FRANTIC, frantic, SCORE, untilBar, type Tune } from '../src/music';
import { KINDS } from '../src/room';
import type { Event } from '../src/sim';
import { PIANO_HITS } from '../src/yard';

vi.stubGlobal('fetch', () => Promise.reject(new Error('no network in tests')));
const { CLIPS, LOOPS, soundsOf } = await import('../src/sound');

describe('the bands', () => {
  it('turns frantic at a high combo and stays so until it is lost', () => {
    const { combo, seconds } = FRANTIC;
    expect(frantic(false, combo - 1, 99)).toBe(false);
    expect(frantic(false, combo * 5, seconds - 1)).toBe(false);
    expect(frantic(false, combo, seconds)).toBe(true);
    expect(frantic(true, 3, 0)).toBe(true);
    expect(frantic(true, 0, 0)).toBe(false);
  });
  it('is never more than two seconds from the next bar', () => {
    for (const tune of Object.keys(SCORE) as Tune[]) {
      const { from, to, bars, entries } = SCORE[tune];
      expect([...bars].sort((a, b) => a - b)).toEqual(bars);
      expect(bars[0]!).toBeGreaterThan(from);
      expect(bars.at(-1)!).toBeLessThan(to);
      for (const e of entries) expect(e >= from && e < to).toBe(true);
      for (let t = from; t < to; t += 0.01) { const w = untilBar(tune, t); expect(w).toBeGreaterThan(0.04); expect(w).toBeLessThan(tune === 'finale' ? 4 : 2.4); }
    }
  });
});

describe('sounds', () => {
  it('has a recording and a credit for everything it plays', () => {
    const files = Object.keys(import.meta.glob('../assets/sounds/*.mp3', { query: '?url' })).map((f) => f.split('/').at(-1)!);
    const credits = Object.values(import.meta.glob<string>('../assets/sounds/CREDITS.md', { query: '?raw', import: 'default', eager: true }))[0]!;
    const played = Object.entries(CLIPS).flatMap(([name, { n }]) => (n > 1 ? Array.from({ length: n }, (_, k) => `${name}_${k}.mp3`) : [`${name}.mp3`]));
    expect(files.sort()).toEqual([...played, ...Object.keys(LOOPS).map((n) => `${n}.mp3`), ...Object.values(BANDS).flatMap((b) => [`${b.polite}.mp3`, `${b.frantic}.mp3`])].sort());
    for (const f of files) expect(credits).toContain(`\`${f}\``);
  });
  it('gives every kind of china a crash', () => {
    for (const kind of KINDS) if (kind !== 'stool') expect(soundsOf({ type: 'break', kind, tint: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, bits: 1 }, false)).toHaveLength(1);
  });
  it('goes up a note with each hit of a juggle, and stops at the top', () => {
    const pitch = (power: number) => soundsOf({ type: 'juggle', x: 0, z: 0, power } as Event, false)[0]![1]!.pitch!;
    expect(pitch(1)).toBe(1);
    expect(pitch(3)).toBeGreaterThan(pitch(2));
    expect(pitch(50)).toBe(2);
  });
  it('gives the yard its own sounds', () => {
    const clips = (type: string, power = 1) => soundsOf({ type, x: 0, z: 0, power } as Event, false).map(([c]) => c);
    for (const [type, clip] of [['delivery', 'gate'], ['bell', 'bell'], ['notes', 'piano_hit'], ['swing', 'swing'], ['roll', 'roll'], ['pop', 'pop']] as const) expect(clips(type)).toEqual([clip]);
    expect([1, 2, 3].flatMap((n) => clips('crash', n))).toEqual(['piano_burst', 'chandelier_crash', 'elephant_crash']);
    expect(clips('notes', PIANO_HITS)).toEqual([]);
    expect(soundsOf({ type: 'break', kind: 'platter', tint: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, bits: 12, giant: true }, false)).toEqual([['giant_plate']]);
  });
  it('gives the street its own sounds, and nobody cries out', () => {
    const clips = (type: string) => soundsOf({ type, x: 0, z: 0, power: 1 } as Event, false).map(([c]) => c);
    for (const [type, clip] of [['land', 'thud'], ['splash', 'splash'], ['shut', 'shop_door']] as const) expect(clips(type)).toEqual([clip]);
    expect(soundsOf({ type: 'break', kind: 'pot', tint: 8, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, bits: 8 }, false)).toEqual([['pot']]);
    expect(Object.keys(CLIPS).filter((c) => /yelp|cheer|gasp/.test(c))).toEqual([]);
  });
  it('gives Fine Foods and the bandstand their own sounds', () => {
    const at = { x: 3, y: 0, z: 0, vx: 0, vz: 0 }, clips = (e: Event, falling = false) => soundsOf(e, falling, undefined, true).map(([c]) => c), one = (type: string, power = 1, kind?: string) => clips({ type, x: 0, z: 0, power, kind } as Event);
    for (const [kind, clip] of [['jam', 'jar'], ['cereal', 'box'], ['milk1', 'bottle'], ['soda', 'bottle'], ['eggs', 'squash'], ['orange', 'squash'], ['melon', 'melon']] as const) expect(clips({ type: 'break', kind, tint: 0, ...at, vy: 0, bits: 9 })).toEqual([clip]);
    for (const [type, clip] of [['dent', 'can'], ['fizz', 'fizz'], ['ram', 'cart_crash'], ['geyser', 'geyser'], ['collapse', 'roof_fall']] as const) expect(one(type)).toEqual([clip]);
    expect(one('knock', 0, 'tuba')).toEqual(['tuba']);
    expect(one('knock', 0, 'dented')).toEqual(['can']);
    // Metal shelves, but wooden stands, and no china in the pyramid.
    expect(clips({ type: 'wood', ...at, w: 2, d: 2.4 })).toEqual(['metal_shelf']);
    expect(clips({ type: 'wood', ...at, w: 1.6, d: 1.6 })).toEqual(['shelf_crash']);
    expect(soundsOf({ type: 'wood', ...at, w: 2, d: 2.4 }, false)).toEqual([['shelf_crash', {}]]);
    for (const type of ['wobble', 'fall']) expect(new Set(one(type))).toEqual(new Set(['can']));
  });
  it('gives crates, barrels and the forklift their own sounds', () => {
    const at = { x: 0, y: 0, z: 0, vx: 0, vz: 0 }, clips = (e: Event) => soundsOf(e, false).map(([c]) => c);
    expect(clips({ type: 'break', kind: 'crate', tint: 0, ...at, vy: 0, bits: 3 })).toEqual(['crate']);
    expect(clips({ type: 'wood', ...at, w: 0.7, d: 0.7, quiet: true })).toEqual([]);
    expect(clips({ type: 'wood', ...at, w: 0.7, d: 0.7 })).toEqual(['shelf_crash']);
    expect(clips({ type: 'knock', x: 0, z: 0, power: 0, kind: 'barrel' })).toEqual(['barrel']);
    expect(clips({ type: 'knock', x: 0, z: 0, power: 0, kind: 'stool' })).toEqual(['table_hit']);
    expect(clips({ type: 'knock', x: 0, z: 0, power: 0, kind: 'chair' })).toEqual(['chair']);
    for (const [type, clip] of [['leap', 'leap'], ['flop', 'flop'], ['sold', 'gavel'], ['gong', 'gong']] as const) expect(clips({ type, x: 0, z: 0, power: 1 })).toEqual([clip]);
    expect(clips({ type: 'drive', x: 0, z: 0, power: 9 })).toContain('forklift');
  });
});
