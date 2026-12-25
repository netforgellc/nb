/**
 * Howler audio façade (SPEC §10, PLAN M6).
 *
 * Audio files are not shipped with this milestone. The controller still owns
 * rotor/warning/lock state so later files drop in without changing gameplay
 * call sites. Missing assets fail silently rather than blocking boot.
 */

import { Howl } from 'howler';

/** Audio root, derived from the deploy base. See `core/assets.ts` for why. */
const AUDIO_ROOT = `${import.meta.env.BASE_URL}assets/audio/`;

const SFX: Record<string, { file: string; volume: number; loop?: boolean }> = {
  rotor: { file: 'rotor.webm', volume: 0.18, loop: true },
  gun: { file: 'gun.webm', volume: 0.28 },
  rocket: { file: 'rocket.webm', volume: 0.4 },
  missile: { file: 'missile.webm', volume: 0.42 },
  explosion: { file: 'explosion.webm', volume: 0.5 },
  pickup: { file: 'pickup.webm', volume: 0.32 },
  warning: { file: 'warning.webm', volume: 0.34, loop: true },
  lock: { file: 'lock.webm', volume: 0.28 },
  click: { file: 'click.webm', volume: 0.22 },
};

export class GameAudio {
  private readonly sounds = new Map<string, Howl>();
  private muted = false;
  private warningOn = false;
  private rotorOn = false;

  constructor() {
    for (const [id, spec] of Object.entries(SFX)) {
      this.sounds.set(
        id,
        new Howl({
          src: [`${AUDIO_ROOT}${spec.file}`],
          volume: spec.volume,
          loop: spec.loop ?? false,
          preload: false,
          html5: true,
        }),
      );
    }
  }

  play(id: keyof typeof SFX): void {
    if (this.muted) return;
    this.sounds.get(id)?.play();
  }

  setRotor(on: boolean): void {
    if (on === this.rotorOn) return;
    this.rotorOn = on;
    const sound = this.sounds.get('rotor');
    if (!sound) return;
    if (on && !this.muted) sound.play();
    else sound.stop();
  }

  setWarning(on: boolean): void {
    if (on === this.warningOn) return;
    this.warningOn = on;
    const sound = this.sounds.get('warning');
    if (!sound) return;
    if (on && !this.muted) sound.play();
    else sound.stop();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      for (const sound of this.sounds.values()) sound.stop();
    } else {
      if (this.rotorOn) this.sounds.get('rotor')?.play();
      if (this.warningOn) this.sounds.get('warning')?.play();
    }
  }

  get isMuted(): boolean {
    return this.muted;
  }
}
