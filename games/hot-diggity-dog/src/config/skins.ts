import skinData from '../../art/skins.json';

export type SkinId = keyof typeof skinData;

export interface SkinDef {
  id: SkinId;
  name: string;
  bodyTint: string;
  headTint: string;
  /** Body texture, repeating along the dog. */
  stripKey: string;
  /** Assembled head, facing right, for menus. */
  portraitKey: string;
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
    return [
      id,
      {
        id,
        name: NAMES[id],
        bodyTint: source.bodyTint,
        headTint: source.headTint,
        stripKey: `dog_strip_${id}`,
        portraitKey: `dog_portrait_${id}`,
        unlockLevel: UNLOCK_LEVELS[id],
      },
    ];
  }),
) as Record<SkinId, SkinDef>;

export const SKIN_IDS = Object.keys(SKINS) as SkinId[];

export function isSkinId(value: unknown): value is SkinId {
  return typeof value === 'string' && Object.hasOwn(SKINS, value);
}
