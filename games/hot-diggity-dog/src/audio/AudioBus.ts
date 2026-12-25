import type { Cue, CueId } from './cues';
import { assetUrl } from '../assets';

export interface AudioLevels {
  master: number;
  sfx: number;
  music: number;
}

const DEFAULT_LEVELS: AudioLevels = { master: 0.8, sfx: 1, music: 0.5 };

/** Where a cue's audio would live. Nothing here is authored yet (SPEC §14). */
const CUE_FILES: Record<CueId, string> = {
  chomp: '/audio/chomp.webm',
  chompBig: '/audio/chomp-big.webm',
  chompGolden: '/audio/chomp-golden.webm',
  tierUp: '/audio/tier-up.webm',
  powerUpGood: '/audio/powerup-good.webm',
  powerUpBad: '/audio/powerup-bad.webm',
  goldenPing: '/audio/golden-ping.webm',
  kill: '/audio/kill.webm',
  death: '/audio/death.webm',
  wallBounce: '/audio/wall-bounce.webm',
};

/**
 * Sound output.
 *
 * The SFX set has not been authored, so `play` resolves to nothing until the files exist —
 * deliberately, per PLAN C11: no placeholder beeps, and no silent failure either. The bus
 * reports its state through `available`, and the cue routing in `cues.ts` is exercised by
 * tests regardless, so the wiring cannot rot while the assets are outstanding.
 */
export class AudioBus {
  readonly levels: AudioLevels = { ...DEFAULT_LEVELS };

  private context: AudioContext | undefined;
  private readonly buffers = new Map<CueId, AudioBuffer>();
  private missing = false;
  private warned = false;

  get available(): boolean {
    return this.context !== undefined && this.buffers.size > 0;
  }

  /** Resume on first gesture — browsers start an AudioContext suspended. */
  async unlock(): Promise<void> {
    if (this.missing) return;
    if (this.context === undefined) {
      this.context = new AudioContext();
      await this.preload();
    }
    if (this.context.state === 'suspended') await this.context.resume();
  }

  private async preload(): Promise<void> {
    const context = this.context;
    if (context === undefined) return;

    const loaded = await Promise.all(
      Object.entries(CUE_FILES).map(async ([id, url]) => {
        try {
          const response = await fetch(assetUrl(url));
          if (!response.ok) return null;
          const decoded = await context.decodeAudioData(await response.arrayBuffer());
          return [id as CueId, decoded] as const;
        } catch {
          return null;
        }
      }),
    );

    for (const entry of loaded) {
      if (entry !== null) this.buffers.set(entry[0], entry[1]);
    }
    if (this.buffers.size === 0) {
      this.missing = true;
      if (!this.warned) {
        this.warned = true;
        console.info('Audio cues are not authored yet — running silent (see SPEC §14).');
      }
    }
  }

  play(cue: Cue): void {
    const context = this.context;
    const buffer = this.buffers.get(cue.id);
    if (context === undefined || buffer === undefined) return;

    const source = context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = cue.rate;
    const gain = context.createGain();
    gain.gain.value = cue.volume * this.levels.sfx * this.levels.master;
    source.connect(gain).connect(context.destination);
    source.start();
  }

  setSuspended(suspended: boolean): void {
    const context = this.context;
    if (context === undefined) return;
    if (suspended && context.state === 'running') void context.suspend();
    if (!suspended && context.state === 'suspended') void context.resume();
  }
}
