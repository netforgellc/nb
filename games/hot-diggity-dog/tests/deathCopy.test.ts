import { describe, expect, it } from 'vitest';
import type { SimEvent } from '../src/core/events';
import { deathTitle } from '../src/ui/deathCopy';

type DeathEvent = Extract<SimEvent, { type: 'death' }>;

const death = (cause: DeathEvent['cause']): DeathEvent => ({
  type: 'death',
  dogId: 1,
  killerId: cause === 'wall' ? 1 : 2,
  cause,
  scattered: 4,
});

describe('deathTitle', () => {
  it('distinguishes wall contact', () => {
    expect(deathTitle(death('wall'), undefined)).toBe('Hit the fence');
  });

  it('names the body the player ran into', () => {
    expect(deathTitle(death('body'), 'Relish')).toBe('Ran into Relish');
  });

  it('distinguishes a head-on collision', () => {
    expect(deathTitle(death('head'), 'Frank')).toBe('Head-on with Frank');
  });

  it('falls back safely when the killer is unavailable', () => {
    expect(deathTitle(death('body'), undefined)).toBe('Ran into another dog');
    expect(deathTitle(death('head'), '  ')).toBe('Head-on with another dog');
  });
});
