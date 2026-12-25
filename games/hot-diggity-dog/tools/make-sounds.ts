/**
 * Hot Diggity Dog — sound effects.
 *
 * Every effect is computed from scratch and written to public/audio/*.wav, so there is nothing to
 * license. Change a recipe below, run `npm run sounds`, and reload the game to hear it. You can
 * also just replace a .wav with a recording of your own.
 */

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CueId } from '../src/audio/cues';
import { createRng } from '../src/core/rng';

const RATE = 22050;
const PEAK = 0.8;
const OUT_DIR = fileURLToPath(new URL('../public/audio/', import.meta.url));

/** A sound: loudness from -1 to 1 at a time in seconds. */
type Voice = (time: number) => number;

const TAU = Math.PI * 2;

/** Quick rise, then a smooth fall to silence at `length`. */
function envelope(time: number, length: number, attack = 0.005): number {
  if (time < 0 || time >= length) return 0;
  return Math.min(1, time / attack) * (1 - time / length) ** 2;
}

/** A tone gliding from one pitch to another. `overtones` adds brightness. */
function tone(from: number, to: number, length: number, overtones: number[] = [], attack?: number) {
  return (time: number): number => {
    // Phase of a pitch sliding in a straight line, so the glide has no clicks.
    const phase = TAU * (from * time + ((to - from) * time * time) / (2 * length));
    let sum = Math.sin(phase);
    overtones.forEach((level, index) => (sum += level * Math.sin(phase * (index + 2))));
    return sum * envelope(time, length, attack);
  };
}

/** Struck bell: overtones that are not whole multiples, each dying at its own speed. */
function bell(pitch: number, length: number): Voice {
  const partials: [number, number, number][] = [
    [1, 1, 1],
    [2.76, 0.45, 0.6],
    [5.4, 0.2, 0.35],
  ];
  return (time) =>
    partials.reduce(
      (sum, [ratio, level, life]) =>
        sum + level * Math.sin(TAU * pitch * ratio * time) * envelope(time, length * life, 0.002),
      0,
    );
}

/** A bite: a burst of hiss, softened so it crunches rather than sprays. */
function crunch(length: number, softness: number, seed: number): Voice {
  const rng = createRng(seed);
  const samples: number[] = [];
  let smooth = 0;
  for (let index = 0; index < length * RATE; index += 1) {
    smooth += (rng.spread(1) - smooth) * softness;
    samples.push(smooth);
  }
  return (time) => (samples[Math.floor(time * RATE)] ?? 0) * envelope(time, length, 0.002);
}

/** One muted-trombone note, opening and closing like "wah". */
function wah(pitch: number, length: number, wobble = 0): Voice {
  return (time) => {
    const phase = TAU * pitch * time + wobble * Math.sin(TAU * 6 * time);
    const open = Math.sin(Math.min(1, time / length) * Math.PI);
    let sum = 0;
    for (let n = 1; n <= 7; n += 1) sum += (Math.sin(phase * n) / n) * (n === 1 ? 1 : open);
    return time < 0 || time > length ? 0 : sum * Math.min(1, time / 0.03, (length - time) / 0.06);
  };
}

const at =
  (start: number, voice: Voice, level = 1): Voice =>
  (time) =>
    time < start ? 0 : level * voice(time - start);
const mix =
  (...voices: Voice[]): Voice =>
  (time) =>
    voices.reduce((sum, voice) => sum + voice(time), 0);

/** Seconds, then the sound. */
const RECIPES: Record<CueId, [number, Voice]> = {
  chomp: [
    0.17,
    mix(
      at(0, crunch(0.07, 0.5, 1), 1.6),
      at(0.055, crunch(0.08, 0.35, 2), 1.4),
      at(0.03, tone(420, 170, 0.13, [0.3]), 0.7),
    ),
  ],
  chompBig: [
    0.28,
    mix(
      at(0, crunch(0.1, 0.4, 3), 1.8),
      at(0.08, crunch(0.12, 0.25, 4), 2),
      at(0.04, tone(300, 90, 0.22, [0.4, 0.2]), 0.9),
    ),
  ],
  chompGolden: [
    0.75,
    mix(
      at(0, crunch(0.08, 0.45, 5), 1.4),
      at(0.05, bell(1047, 0.45), 0.5),
      at(0.12, bell(1319, 0.45), 0.5),
      at(0.19, bell(1568, 0.55), 0.6),
    ),
  ],
  tierUp: [
    0.8,
    mix(
      ...[392, 523, 659, 784].map((pitch, index) =>
        at(index * 0.085, tone(pitch, pitch, 0.24, [0.5, 0.25, 0.12]), 0.6),
      ),
      at(0.34, tone(1047, 1047, 0.45, [0.4, 0.2]), 0.7),
      at(0.34, tone(784, 784, 0.45, [0.3]), 0.4),
    ),
  ],
  powerUpGood: [
    0.32,
    mix(at(0, tone(620, 940, 0.14, [0.3]), 0.7), at(0.1, tone(930, 1400, 0.2, [0.25]), 0.8)),
  ],
  powerUpBad: [0.5, mix(at(0, wah(233, 0.2), 0.7), at(0.21, wah(175, 0.28, 0.4), 0.8))],
  goldenPing: [0.9, mix(at(0, bell(1760, 0.6), 0.6), at(0.13, bell(2637, 0.75), 0.5))],
  kill: [
    0.55,
    mix(
      at(0, crunch(0.13, 0.3, 6), 2.2),
      at(0, tone(200, 60, 0.18, [0.4]), 1),
      at(0.13, bell(1976, 0.2), 0.5),
      at(0.2, bell(2637, 0.34), 0.6),
    ),
  ],
  death: [
    1.5,
    mix(
      at(0, wah(294, 0.26), 0.7),
      at(0.28, wah(277, 0.26), 0.7),
      at(0.56, wah(262, 0.26), 0.7),
      at(0.84, wah(247, 0.62, 0.9), 0.8),
    ),
  ],
  wallBounce: [
    0.35,
    (time) =>
      Math.sin(TAU * (170 * time + 2.2 * Math.sin(TAU * 15 * time) * (1 - time / 0.35))) *
      envelope(time, 0.35),
  ],
};

/** 16-bit mono WAV. Every browser can decode it, Safari included. */
function toWav([seconds, voice]: [number, Voice]): Buffer {
  const samples = Array.from({ length: Math.round(seconds * RATE) }, (_, i) => voice(i / RATE));
  const loudest = samples.reduce((max, sample) => Math.max(max, Math.abs(sample)), 1e-9);

  const header = Buffer.alloc(44);
  const bytes = samples.length * 2;
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + bytes, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(RATE, 24);
  header.writeUInt32LE(RATE * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(bytes, 40);

  const body = Buffer.alloc(bytes);
  samples.forEach((sample, index) =>
    body.writeInt16LE(Math.round((sample / loudest) * PEAK * 32767), index * 2),
  );
  return Buffer.concat([header, body]);
}

await mkdir(OUT_DIR, { recursive: true });
for (const [id, recipe] of Object.entries(RECIPES)) {
  // chompBig -> chomp-big.wav
  const name = id.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
  await writeFile(path.join(OUT_DIR, `${name}.wav`), toWav(recipe));
}
console.info(`Wrote ${Object.keys(RECIPES).length} sounds to public/audio/`);
