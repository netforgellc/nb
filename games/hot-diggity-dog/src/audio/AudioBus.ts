import type { Cue, CueId } from './cues';
import { assetUrl } from '../assets';

export interface AudioLevels {
  master: number;
  sfx: number;
  music: number;
}

const DEFAULT_LEVELS: AudioLevels = { master: 0.8, sfx: 1, music: 0.5 };

export const CUE_FILES: Record<CueId, string> = {
  chomp: '/audio/chomp.wav',
  chompBig: '/audio/chomp-big.wav',
  chompGolden: '/audio/chomp-golden.wav',
  tierUp: '/audio/tier-up.wav',
  powerUpGood: '/audio/power-up-good.wav',
  powerUpBad: '/audio/power-up-bad.wav',
  goldenPing: '/audio/golden-ping.wav',
  kill: '/audio/kill.wav',
  death: '/audio/death.wav',
  wallBounce: '/audio/wall-bounce.wav',
};

/** The same cue twice within this many seconds plays once: a magnet can eat ten snacks at once. */
const REPEAT_GAP = 0.045;

/**
 * Sound output.
 *
 * Files load after the first tap or key press. A missing or broken file only silences its own
 * cue; the game never waits for sound and never fails because of it.
 */
export class AudioBus {
  readonly levels: AudioLevels = { ...DEFAULT_LEVELS };

  private context: AudioContext | undefined;
  private readonly buffers = new Map<CueId, AudioBuffer>();
  private readonly lastPlayed = new Map<CueId, number>();

  get available(): boolean {
    return this.context !== undefined && this.buffers.size > 0;
  }

  /**
   * Start audio from inside a tap, click, or key press. Returns true once sound is running.
   *
   * `resume` has to be called before anything is awaited: Safari only honours it while the
   * gesture is still being handled.
   */
  async unlock(): Promise<boolean> {
    const first = this.context === undefined;
    this.context ??= new AudioContext();
    const resumed = this.context.state === 'running' ? undefined : this.context.resume();
    if (first) void this.preload();
    await resumed;
    return this.context.state === 'running';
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
  }

  play(cue: Cue): void {
    const context = this.context;
    const buffer = this.buffers.get(cue.id);
    if (context === undefined || buffer === undefined || context.state !== 'running') return;
    const volume = cue.volume * this.levels.sfx * this.levels.master;
    if (volume <= 0) return;
    const since = context.currentTime - (this.lastPlayed.get(cue.id) ?? Number.NEGATIVE_INFINITY);
    if (since < REPEAT_GAP) return;
    this.lastPlayed.set(cue.id, context.currentTime);

    const source = context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = cue.rate;
    const gain = context.createGain();
    gain.gain.value = volume;
    source.connect(gain).connect(context.destination);
    source.start();
  }

  setSuspended(suspended: boolean): void {
    const context = this.context;
    if (context === undefined) return;
    if (suspended && context.state === 'running') void context.suspend();
    // Safari also reports 'interrupted', after a phone call for example.
    if (!suspended && context.state !== 'running') void context.resume();
  }
}
