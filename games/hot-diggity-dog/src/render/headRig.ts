/**
 * Head geometry in art pixels, from the 128×128 `dog_head_base` master.
 *
 * Shared by the in-game rig and the art build, which assembles the same head into the menu
 * portraits, so both always show the same dog. The head is drawn from above, nose toward +Y.
 *
 * The pivot is the skull centre, not the image centre or the snout: the collision head is a
 * circle at the dog's position, so the drawn skull has to sit on it.
 */
export const HEAD_ART_SIZE = 128;
export const HEAD_PIVOT = { x: 64, y: 57 } as const;

/** Where an ear joins the skull, relative to the pivot. Mirrored for the left ear. */
export const EAR_JOINT = { x: 25, y: -17 } as const;
/** The joint inside the 64×96 ear master, as a fraction of the image. */
export const EAR_ANCHOR = { x: 0.5, y: 0.2 } as const;
/** Ear size relative to its art. */
export const EAR_SCALE = 0.84;
/** Resting angle of an ear away from the cheek, in radians. */
export const EAR_SPLAY = 1.05;

/** Eyes sit above the muzzle. Drawn as icons, so sized as a fraction of head width. */
export const EYE_OFFSET_Y = -5;
export const EYE_SPAN_RATIO = 0.56;
