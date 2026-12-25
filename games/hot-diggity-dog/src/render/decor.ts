import { createRng } from '../core/rng';

export interface DecorItem {
  frame: string;
  x: number;
  y: number;
  rotation: number;
  scale: number;
  alpha: number;
}

interface DecorKind {
  frame: string;
  count: number;
  scale: [number, number];
  alpha: number;
  /** Largest tilt either way, in radians. */
  tilt: number;
}

/**
 * Flat ground decoration only. Anything that looks solid belongs outside the fence, because
 * dogs run straight over all of this.
 */
const INSIDE: readonly DecorKind[] = [
  { frame: 'env_picnic_blanket', count: 12, scale: [1.5, 2], alpha: 0.92, tilt: 0.5 },
  { frame: 'env_chalk_lines', count: 16, scale: [1.2, 2], alpha: 0.5, tilt: Math.PI },
  { frame: 'env_ketchup_splat', count: 16, scale: [0.6, 1.1], alpha: 0.85, tilt: Math.PI },
  { frame: 'env_flower_patch', count: 110, scale: [0.55, 0.95], alpha: 0.95, tilt: 0.3 },
];
const GRILLS = 22;
/** Keeps grills clear of the hedge. */
const GRILL_DISTANCE = 190;
/** Gap between decorations and the kerb. */
const EDGE_MARGIN = 220;

/** Same park every round: a fixed seed of its own, so scenery never touches the game's rng. */
export function layOutDecor(arenaRadius: number): DecorItem[] {
  const rng = createRng(0x9a4c);
  const items: DecorItem[] = [];
  for (const kind of INSIDE) {
    for (let index = 0; index < kind.count; index += 1) {
      const angle = rng.next() * Math.PI * 2;
      const distance = Math.sqrt(rng.next()) * (arenaRadius - EDGE_MARGIN);
      items.push({
        frame: kind.frame,
        x: Math.cos(angle) * distance,
        y: Math.sin(angle) * distance,
        rotation: rng.spread(kind.tilt),
        scale: rng.range(...kind.scale),
        alpha: kind.alpha,
      });
    }
  }
  for (let index = 0; index < GRILLS; index += 1) {
    const angle = ((index + rng.next() * 0.6) / GRILLS) * Math.PI * 2;
    const distance = arenaRadius + GRILL_DISTANCE + rng.next() * 60;
    items.push({
      frame: 'env_grill',
      x: Math.cos(angle) * distance,
      y: Math.sin(angle) * distance,
      rotation: 0,
      scale: 1,
      alpha: 1,
    });
  }
  return items;
}
