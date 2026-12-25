/**
 * Layered simplex noise fields driving terrain (SPEC §5, PLAN M1).
 *
 * Every field is derived from the world seed, so a seed reproduces the map
 * exactly. Sampling is a pure function of world coordinates: no caching, no
 * visit-order dependence, nothing that scales with WORLD_SIZE.
 */

import { createNoise2D, type NoiseFunction2D } from 'simplex-noise';
import { makeRng } from '@/core/rng';

interface FbmParams {
  /** Wavelength of the first octave, in world units. */
  wavelength: number;
  octaves: number;
  /** Amplitude falloff per octave. */
  gain: number;
  /** Frequency multiplier per octave. */
  lacunarity: number;
}

const ELEVATION: FbmParams = { wavelength: 5200, octaves: 4, gain: 0.5, lacunarity: 2 };
const MOISTURE: FbmParams = { wavelength: 3400, octaves: 3, gain: 0.5, lacunarity: 2 };
const RIVER: FbmParams = { wavelength: 6100, octaves: 2, gain: 0.5, lacunarity: 2 };

/**
 * Distinct sub-seeds per field. Derived by hashing the world seed with fixed
 * salts so fields are independent but still fully determined by one seed.
 */
const SALT = { elevation: 0x9e37, moisture: 0x85eb, river: 0xc2b2, scatter: 0x27d4 } as const;

function fbm(noise: NoiseFunction2D, x: number, y: number, params: FbmParams): number {
  let amplitude = 1;
  let frequency = 1 / params.wavelength;
  let sum = 0;
  let norm = 0;

  for (let octave = 0; octave < params.octaves; octave++) {
    sum += noise(x * frequency, y * frequency) * amplitude;
    norm += amplitude;
    amplitude *= params.gain;
    frequency *= params.lacunarity;
  }

  // simplex returns [-1,1]; remap the normalized sum to [0,1].
  return (sum / norm + 1) * 0.5;
}

export class WorldNoise {
  private readonly elevationNoise: NoiseFunction2D;
  private readonly moistureNoise: NoiseFunction2D;
  private readonly riverNoise: NoiseFunction2D;

  /** Seeded generator for chunk-local scatter (props, clutter). */
  readonly scatterSalt: number;

  constructor(readonly seed: number) {
    this.elevationNoise = createNoise2D(makeRng(seed ^ SALT.elevation).next);
    this.moistureNoise = createNoise2D(makeRng(seed ^ SALT.moisture).next);
    this.riverNoise = createNoise2D(makeRng(seed ^ SALT.river).next);
    this.scatterSalt = seed ^ SALT.scatter;
  }

  /** Terrain height in [0,1]. Low values are basins and water. */
  elevation(x: number, y: number): number {
    return fbm(this.elevationNoise, x, y, ELEVATION);
  }

  /** Surface moisture in [0,1]. High values support scrub. */
  moisture(x: number, y: number): number {
    return fbm(this.moistureNoise, x, y, MOISTURE);
  }

  /**
   * Signed distance-ish field whose zero crossing forms meandering channels.
   * Near-zero magnitude marks a dry riverbed.
   */
  riverChannel(x: number, y: number): number {
    return fbm(this.riverNoise, x, y, RIVER) * 2 - 1;
  }
}
