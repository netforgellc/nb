import skinData from '../../art/skins.json';

export type SkinId = keyof typeof skinData;

export interface SkinDef {
  id: SkinId;
  name: string;
  bodyTint: string;
  headTint: string;
  /** Standalone pattern texture key, when the skin has a pattern. */
  patternKey: string | null;
  unlockLevel: number;
}

const NAMES: Record<SkinId, string> = {
  classic: 'Classic Wiener',
  chili: 'Chili Dog',
  chicago: 'Chicago',
  corn: 'Corn Dog',
  dalmatian: 'Dalmatian Dog',
  neon: 'Neon Night',
  golden: 'Golden Dog',
};

const UNLOCK_LEVELS: Record<SkinId, number> = {
  classic: 0,
  chili: 0,
  chicago: 0,
  corn: 0,
  dalmatian: 0,
  neon: 0,
  golden: 0,
};

/** Checked-in first-party JSON; the catalog wraps it in the game-facing shape once. */
export const SKINS: Record<SkinId, SkinDef> = Object.fromEntries(
  (Object.keys(skinData) as SkinId[]).map((id) => {
    const source = skinData[id];
    const overlay = 'overlay' in source ? source.overlay : undefined;
    return [
      id,
      {
        id,
        name: NAMES[id],
        bodyTint: source.bodyTint,
        headTint: source.headTint,
        patternKey: overlay
          ? `dog_${overlay.split('/').pop()?.replace('.svg', '').replaceAll('-', '_')}`
          : null,
        unlockLevel: UNLOCK_LEVELS[id],
      },
    ];
  }),
) as Record<SkinId, SkinDef>;

export const SKIN_IDS = Object.keys(SKINS) as SkinId[];

export function isSkinId(value: unknown): value is SkinId {
  return typeof value === 'string' && Object.hasOwn(SKINS, value);
}
