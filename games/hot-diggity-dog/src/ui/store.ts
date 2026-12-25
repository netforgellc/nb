/**
 * HUD view model.
 *
 * The HUD reads this instead of reaching into the world, so the sim stays free of UI concerns
 * and the numbers on screen are a single snapshot rather than fields sampled at different
 * moments in a frame.
 */
export interface HudModel {
  score: number;
  length: number;
  tier: number;
  comboMult: number;
  /** 0–1 progress toward losing the combo; drives the meter drain. */
  comboRemaining: number;
  /** 0–1 of usable boost fuel above the minimum length. */
  boostFuel: number;
  boosting: boolean;
  alive: boolean;
  bestLength: number;
  totalEaten: number;
}

export interface Callout {
  id: number;
  text: string;
  tone: 'good' | 'great' | 'bad';
}

/** Formats a score with thousands separators, matching the tabular HUD numerals. */
export function formatScore(score: number): string {
  return score.toLocaleString('en-US');
}

/** `m:ss`, for the Time Attack clock. */
export function formatClock(seconds: number): string {
  const whole = Math.max(0, Math.ceil(seconds));
  const minutes = Math.floor(whole / 60);
  return `${minutes}:${String(whole % 60).padStart(2, '0')}`;
}

/**
 * Fuel shown on the boost bar.
 *
 * Measured above `minBoostLength`, because that is the length a dog can actually spend — a bar
 * that reads half full while boost is unavailable would be a lie.
 */
export function boostFuel(length: number, minBoostLength: number, fullAt = 40): number {
  const usable = length - minBoostLength;
  if (usable <= 0) return 0;
  return Math.min(1, usable / Math.max(fullAt - minBoostLength, 1e-6));
}

/** 1 right after a bite, falling to 0 as the combo window lapses. */
export function comboRemaining(now: number, lastBiteAt: number, window: number): number {
  if (!Number.isFinite(lastBiteAt)) return 0;
  const elapsed = now - lastBiteAt;
  if (elapsed >= window) return 0;
  return Math.max(0, 1 - elapsed / window);
}
