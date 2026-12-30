import type { SkinId } from '../config/skins';
import { isSkinId } from '../config/skins';

export type Handedness = 'left' | 'right';

export interface UserSettings {
  playerName: string;
  skinId: SkinId;
  masterVolume: number;
  sfxVolume: number;
  musicVolume: number;
  /** Sound effects on or off. Kept apart from the volume, so turning them back on restores it. */
  sfxEnabled: boolean;
  reduceMotion: boolean;
  highContrast: boolean;
  hudScale: number;
  handedness: Handedness;
  inputSensitivity: number;
  invertVertical: boolean;
  /** Keep the mouse in the window during a round. */
  holdMouse: boolean;
  onboardingDone: boolean;
}

const STORAGE_KEY = 'hot-diggity-dog.settings.v1';
const NAME_MAX = 18;

export function defaultSettings(prefersReducedMotion = false): UserSettings {
  return {
    playerName: 'Hot Dog',
    skinId: 'classic',
    masterVolume: 0.8,
    sfxVolume: 1,
    musicVolume: 0.5,
    sfxEnabled: true,
    reduceMotion: prefersReducedMotion,
    highContrast: false,
    hudScale: 1,
    handedness: 'left',
    inputSensitivity: 1,
    invertVertical: false,
    holdMouse: true,
    onboardingDone: false,
  };
}

/**
 * Parse persisted settings one field at a time.
 *
 * localStorage is user-controlled input across releases: validating at this boundary means a
 * stale or edited value degrades to a default instead of poisoning CSS, audio gain, or controls.
 */
export function parseSettings(
  value: unknown,
  defaults: UserSettings = defaultSettings(),
): UserSettings {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return { ...defaults };

  const source = value as Record<string, unknown>;
  return {
    playerName: sanitizeName(source.playerName, defaults.playerName),
    skinId: isSkinId(source.skinId) ? source.skinId : defaults.skinId,
    masterVolume: finiteRange(source.masterVolume, 0, 1, defaults.masterVolume),
    sfxVolume: finiteRange(source.sfxVolume, 0, 1, defaults.sfxVolume),
    musicVolume: finiteRange(source.musicVolume, 0, 1, defaults.musicVolume),
    sfxEnabled: booleanOr(source.sfxEnabled, defaults.sfxEnabled),
    reduceMotion: booleanOr(source.reduceMotion, defaults.reduceMotion),
    highContrast: booleanOr(source.highContrast, defaults.highContrast),
    hudScale: finiteRange(source.hudScale, 0.8, 1.35, defaults.hudScale),
    handedness:
      source.handedness === 'left' || source.handedness === 'right'
        ? source.handedness
        : defaults.handedness,
    inputSensitivity: finiteRange(source.inputSensitivity, 0.6, 1.6, defaults.inputSensitivity),
    invertVertical: booleanOr(source.invertVertical, defaults.invertVertical),
    holdMouse: booleanOr(source.holdMouse, defaults.holdMouse),
    onboardingDone: booleanOr(source.onboardingDone, defaults.onboardingDone),
  };
}

export function sanitizeName(value: unknown, fallback = 'Hot Dog'): string {
  if (typeof value !== 'string') return fallback;
  // Collapse whitespace and remove control characters; names appear in the leaderboard.
  const clean = value
    .replace(/\p{Cc}/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  return clean.length > 0 ? clean.slice(0, NAME_MAX) : fallback;
}

function finiteRange(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function booleanOr(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

export class SettingsStore {
  private current: UserSettings;
  private readonly listeners = new Set<(settings: UserSettings) => void>();

  constructor(private readonly storage: Pick<Storage, 'getItem' | 'setItem'> | null) {
    const defaults = defaultSettings(
      typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches,
    );
    this.current = defaults;

    if (storage !== null) {
      try {
        const raw = storage.getItem(STORAGE_KEY);
        if (raw !== null) this.current = parseSettings(JSON.parse(raw), defaults);
      } catch {
        // Privacy mode, disabled storage, or malformed JSON: defaults remain usable.
      }
    }
  }

  get value(): Readonly<UserSettings> {
    return this.current;
  }

  update(patch: Partial<UserSettings>): Readonly<UserSettings> {
    this.current = parseSettings({ ...this.current, ...patch }, this.current);
    this.persist();
    for (const listener of this.listeners) listener(this.current);
    return this.current;
  }

  subscribe(listener: (settings: UserSettings) => void): () => void {
    this.listeners.add(listener);
    listener(this.current);
    return () => this.listeners.delete(listener);
  }

  private persist(): void {
    if (this.storage === null) return;
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(this.current));
    } catch {
      // Settings stay active in memory even when persistence is unavailable.
    }
  }
}
