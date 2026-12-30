import { describe, expect, it, vi } from 'vitest';
import { SKINS, SKIN_IDS, isSkinId } from '../src/config/skins';
import { SettingsStore, defaultSettings, parseSettings, sanitizeName } from '../src/ui/settings';

class MemoryStorage implements Pick<Storage, 'getItem' | 'setItem'> {
  value: string | null = null;

  getItem(): string | null {
    return this.value;
  }

  setItem(_key: string, value: string): void {
    this.value = value;
  }
}

describe('settings parsing', () => {
  it('uses reduced-motion preference only as the first-run default', () => {
    expect(defaultSettings(false).reduceMotion).toBe(false);
    expect(defaultSettings(true).reduceMotion).toBe(true);
  });

  it('keeps the mouse in the window unless that was turned off', () => {
    expect(parseSettings({}).holdMouse).toBe(true);
    expect(parseSettings({ holdMouse: false }).holdMouse).toBe(false);
  });

  it('accepts a complete valid profile', () => {
    const parsed = parseSettings({
      playerName: 'Relish',
      skinId: 'neon',
      masterVolume: 0.4,
      sfxVolume: 0.8,
      musicVolume: 0.2,
      reduceMotion: true,
      highContrast: true,
      hudScale: 1.25,
      handedness: 'right',
      inputSensitivity: 1.4,
      invertVertical: true,
      onboardingDone: true,
    });
    expect(parsed).toMatchObject({
      playerName: 'Relish',
      skinId: 'neon',
      masterVolume: 0.4,
      reduceMotion: true,
      highContrast: true,
      handedness: 'right',
      onboardingDone: true,
    });
  });

  it('clamps numeric settings and rejects invalid enums', () => {
    const parsed = parseSettings({
      masterVolume: 40,
      sfxVolume: -2,
      musicVolume: Number.NaN,
      hudScale: 9,
      inputSensitivity: 0,
      handedness: 'centre',
      skinId: 'invisible',
    });
    expect(parsed.masterVolume).toBe(1);
    expect(parsed.sfxVolume).toBe(0);
    expect(parsed.musicVolume).toBe(defaultSettings().musicVolume);
    expect(parsed.hudScale).toBe(1.35);
    expect(parsed.inputSensitivity).toBe(0.6);
    expect(parsed.handedness).toBe('left');
    expect(parsed.skinId).toBe('classic');
  });

  it('falls back for non-object persisted data', () => {
    expect(parseSettings(null)).toEqual(defaultSettings());
    expect(parseSettings('broken')).toEqual(defaultSettings());
    expect(parseSettings([])).toEqual(defaultSettings());
  });
});

describe('player name sanitizing', () => {
  it('collapses whitespace and strips control characters', () => {
    expect(sanitizeName('  Sir\n\t Barks\u0000  ')).toBe('Sir Barks');
  });

  it('caps leaderboard names and rejects empty input', () => {
    expect(sanitizeName('x'.repeat(50))).toHaveLength(18);
    expect(sanitizeName('   ', 'Frank')).toBe('Frank');
  });
});

describe('SettingsStore', () => {
  it('persists updates and restores them in a new store', () => {
    const storage = new MemoryStorage();
    const first = new SettingsStore(storage);
    first.update({ playerName: 'Coney', skinId: 'corn', hudScale: 1.2 });

    const second = new SettingsStore(storage);
    expect(second.value).toMatchObject({ playerName: 'Coney', skinId: 'corn', hudScale: 1.2 });
  });

  it('remembers sound effects being off, without losing the volume', () => {
    const storage = new MemoryStorage();
    new SettingsStore(storage).update({ sfxVolume: 0.4, sfxEnabled: false });
    expect(new SettingsStore(storage).value).toMatchObject({ sfxVolume: 0.4, sfxEnabled: false });
  });

  it('turns sound effects on for players whose saved settings predate the switch', () => {
    expect(parseSettings({ sfxVolume: 0.4 }).sfxEnabled).toBe(true);
  });

  it('notifies subscribers immediately and on update', () => {
    const store = new SettingsStore(null);
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    store.update({ highContrast: true });
    unsubscribe();
    store.update({ highContrast: false });

    expect(listener).toHaveBeenCalledTimes(2);
    expect(listener.mock.calls[1]?.[0]).toMatchObject({ highContrast: true });
  });

  it('survives inaccessible storage', () => {
    const storage = {
      getItem: (): string | null => {
        throw new Error('blocked');
      },
      setItem: (): void => {
        throw new Error('blocked');
      },
    };
    const store = new SettingsStore(storage);
    expect(() => store.update({ playerName: 'Bagel' })).not.toThrow();
    expect(store.value.playerName).toBe('Bagel');
  });
});

describe('skin catalog', () => {
  it('contains every spec skin', () => {
    expect(SKIN_IDS).toEqual([
      'classic',
      'chili',
      'chicago',
      'corn',
      'dalmatian',
      'neon',
      'golden',
    ]);
  });

  it('gives every skin its own body strip and portrait', () => {
    for (const id of SKIN_IDS) {
      expect(SKINS[id].stripKey).toBe(`dog_strip_${id}`);
      expect(SKINS[id].portraitKey).toBe(`dog_portrait_${id}`);
    }
  });

  it('narrows known skin ids', () => {
    expect(isSkinId('golden')).toBe(true);
    expect(isSkinId('transparent')).toBe(false);
  });
});
