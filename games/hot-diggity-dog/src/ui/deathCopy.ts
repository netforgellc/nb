import type { SimEvent } from '../core/events';

type DeathEvent = Extract<SimEvent, { type: 'death' }>;

/** Player-facing cause for the game-over title. */
export function deathTitle(event: DeathEvent, killerName: string | undefined): string {
  if (event.cause === 'wall') return 'Hit the fence';
  const rival = killerName?.trim() || 'another dog';
  if (event.cause === 'head') return `Head-on with ${rival}`;
  return `Ran into ${rival}`;
}
