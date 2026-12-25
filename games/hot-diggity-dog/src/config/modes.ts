/** Playable modes. MVP ships Solo Romp and Time Attack (SPEC §2). */
export type ModeId = 'solo' | 'timeAttack';

export interface ModeConfig {
  id: ModeId;
  name: string;
  blurb: string;
  /** Round length in seconds, or null for endless. */
  duration: number | null;
  botCount: number;
  /** Multiplies the mode-independent food density target. */
  foodDensityMult: number;
  /** Multiplies the power-up field budget. */
  powerUpMult: number;
}

export const MODES: Record<ModeId, ModeConfig> = {
  solo: {
    id: 'solo',
    name: 'Solo Romp',
    blurb: 'Endless arena, 25 rivals.',
    duration: null,
    botCount: 25,
    foodDensityMult: 1,
    powerUpMult: 1,
  },
  timeAttack: {
    id: 'timeAttack',
    name: 'Time Attack',
    blurb: 'Three minutes. Dense food. Go.',
    duration: 180,
    botCount: 12,
    // Denser food and more power-ups: the mode is a score rush, not a survival grind.
    foodDensityMult: 1.8,
    powerUpMult: 1.6,
  },
};
