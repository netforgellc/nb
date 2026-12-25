import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CUE_FILES } from '../src/audio/AudioBus';

const PUBLIC_DIR = fileURLToPath(new URL('../public/', import.meta.url));

describe('sound files', () => {
  it.each(Object.entries(CUE_FILES))('%s is a short, audible, unclipped WAV', (_, file) => {
    const wav = readFileSync(path.join(PUBLIC_DIR, file));
    expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
    expect(wav.toString('ascii', 8, 12)).toBe('WAVE');

    const seconds = wav.readUInt32LE(40) / wav.readUInt32LE(28);
    expect(seconds).toBeGreaterThan(0.05);
    expect(seconds).toBeLessThan(2);

    let peak = 0;
    for (let at = 44; at < wav.length; at += 2)
      peak = Math.max(peak, Math.abs(wav.readInt16LE(at)));
    expect(peak).toBeGreaterThan(8000);
    expect(peak).toBeLessThan(32000);
    // Ending anywhere but silence clicks.
    expect(Math.abs(wav.readInt16LE(wav.length - 2))).toBeLessThan(700);
  });

  it('ships no sound the game never plays', () => {
    const used = Object.values(CUE_FILES).map((file) => path.basename(file));
    expect(readdirSync(path.join(PUBLIC_DIR, 'audio')).sort()).toEqual(used.sort());
  });
});
