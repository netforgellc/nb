/**
 * Versioned localStorage persistence (IMPLEMENTATION_PLAN §2).
 *
 * Reads are defensive: corrupt or future-versioned data yields a fresh save
 * rather than throwing into a broken session.
 */

import type { UpgradeId } from '@/data/upgrades';

const STORAGE_KEY = 'apache-thunder.save';
const CURRENT_VERSION = 1;

export interface SaveV1 {
  version: 1;
  seed: number;
  cash: number;
  reputation: number;
  /** Purchased tier per upgrade; absent key means tier 0. */
  upgrades: Partial<Record<UpgradeId, number>>;
  /** POI ids revealed on the minimap. */
  discovered: number[];
}

export function createSave(seed: number): SaveV1 {
  return {
    version: CURRENT_VERSION,
    seed,
    cash: 0,
    reputation: 0,
    upgrades: {},
    discovered: [],
  };
}

function isSaveV1(value: unknown): value is SaveV1 {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<SaveV1>;
  return (
    candidate.version === CURRENT_VERSION &&
    typeof candidate.seed === 'number' &&
    typeof candidate.cash === 'number' &&
    typeof candidate.reputation === 'number' &&
    typeof candidate.upgrades === 'object' &&
    candidate.upgrades !== null &&
    Array.isArray(candidate.discovered)
  );
}

class SaveStore {
  /** Returns the stored save, or null when absent/unreadable. */
  load(): SaveV1 | null {
    let raw: string | null;
    try {
      raw = localStorage.getItem(STORAGE_KEY);
    } catch {
      // Private-mode / disabled storage: run without persistence.
      return null;
    }
    if (raw === null) return null;

    try {
      const parsed: unknown = JSON.parse(raw);
      return isSaveV1(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  write(state: SaveV1): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Quota or disabled storage; gameplay continues unsaved.
    }
  }

  clear(): void {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Nothing actionable.
    }
  }
}

export const Save = new SaveStore();
