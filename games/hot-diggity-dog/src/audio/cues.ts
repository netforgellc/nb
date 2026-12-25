import type { SimEvent } from '../core/events';
import { POWER_UPS } from '../entities/Effect';

/** Every sound the game asks for. The sprite that satisfies these has not been authored yet. */
export type CueId =
  | 'chomp'
  | 'chompBig'
  | 'chompGolden'
  | 'tierUp'
  | 'powerUpGood'
  | 'powerUpBad'
  | 'goldenPing'
  | 'kill'
  | 'death'
  | 'wallBounce';

export interface Cue {
  id: CueId;
  /** Playback rate. Chained bites climb in pitch, which is most of the "juice" in eating. */
  rate: number;
  volume: number;
}

const COMBO_SEMITONE = 1.06;
const MAX_COMBO_STEPS = 4;

/**
 * Maps a sim event to the cue it should play, from the player's point of view.
 *
 * Pure and exhaustive so the mapping is unit-testable without an audio device: the routing is
 * real logic that must be right the moment sound files land, and it is the part that would
 * otherwise silently rot (SPEC §14, PLAN C11).
 */
export function cueForEvent(event: SimEvent, playerId: number): Cue | null {
  switch (event.type) {
    case 'bite': {
      if (event.dogId !== playerId) return null;
      const steps = Math.min(event.comboMult - 1, MAX_COMBO_STEPS);
      const rate = COMBO_SEMITONE ** steps;
      if (event.kind === 'golden') return { id: 'chompGolden', rate, volume: 1 };
      if (event.kind === 'bigdog') return { id: 'chompBig', rate, volume: 0.9 };
      return { id: 'chomp', rate, volume: 0.75 };
    }
    case 'powerUp': {
      if (event.dogId !== playerId) return null;
      // A cancel is good news — it removed a debuff — so it reads as a positive.
      const good = POWER_UPS[event.kind].positive || event.outcome === 'cancelled';
      return { id: good ? 'powerUpGood' : 'powerUpBad', rate: 1, volume: 0.85 };
    }
    case 'tierUp':
      return event.dogId === playerId ? { id: 'tierUp', rate: 1, volume: 1 } : null;
    case 'death': {
      if (event.dogId === playerId) return { id: 'death', rate: 1, volume: 1 };
      // Someone else died on your body: that is a kill, and it should feel like one.
      if (event.killerId === playerId) return { id: 'kill', rate: 1, volume: 0.9 };
      return null;
    }
    case 'wallBounce':
      return event.dogId === playerId ? { id: 'wallBounce', rate: 1, volume: 0.6 } : null;
    case 'goldenSpawn':
      // A faint chime that a golden dog is on the field, wherever it landed (SPEC §7).
      return { id: 'goldenPing', rate: 1, volume: 0.45 };
    case 'kill':
      // The victim's `death` event already plays the kill cue.
      return null;
    case 'respawn':
    case 'boostDrop':
      // Respawn is silent; the boost loop is driven by boost state, not per-drop events.
      return null;
  }
}
