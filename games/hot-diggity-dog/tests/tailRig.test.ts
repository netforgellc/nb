import { describe, expect, it } from 'vitest';
import {
  TAIL_ART_AXIS,
  TAIL_BASE_ANCHOR,
  computeTailPose,
  createTailWagState,
  stepTailWag,
} from '../src/render/tailRig';

const GIRTH = 40;

function worldTipAxis(rotation: number): { x: number; y: number } {
  const angle = rotation + TAIL_ART_AXIS;
  return { x: Math.cos(angle), y: Math.sin(angle) };
}

describe('tail asset contract', () => {
  it('anchors the narrow open seam, not the rounded tip or image centre', () => {
    expect(TAIL_BASE_ANCHOR.x).toBeCloseTo(13 / 48, 9);
    expect(TAIL_BASE_ANCHOR.y).toBeCloseTo(39 / 48, 9);
  });

  it('maps the authored tip onto each outward spine direction', () => {
    const cases = [
      { rear: [0, 0], headward: [20, 0], expected: [-1, 0], heading: 0 },
      { rear: [0, 0], headward: [-20, 0], expected: [1, 0], heading: Math.PI },
      { rear: [0, 0], headward: [0, 20], expected: [0, -1], heading: Math.PI / 2 },
      { rear: [0, 0], headward: [0, -20], expected: [0, 1], heading: -Math.PI / 2 },
    ] as const;

    for (const testCase of cases) {
      const pose = computeTailPose(
        testCase.rear[0],
        testCase.rear[1],
        testCase.headward[0],
        testCase.headward[1],
        testCase.heading,
        GIRTH,
        0,
      );
      const tip = worldTipAxis(pose.rotation);
      expect(tip.x).toBeCloseTo(testCase.expected[0], 9);
      expect(tip.y).toBeCloseTo(testCase.expected[1], 9);
      expect(pose.outwardX).toBeCloseTo(testCase.expected[0], 9);
      expect(pose.outwardY).toBeCloseTo(testCase.expected[1], 9);
    }
  });

  it('attaches the base slightly inside the rear body surface', () => {
    const pose = computeTailPose(0, 0, 20, 0, 0, GIRTH, 0);
    expect(Math.hypot(pose.baseX, pose.baseY)).toBeCloseTo(GIRTH * 0.4, 9);
    expect(pose.baseX).toBeLessThan(0);
  });

  it('scales visible tail length to 90% of body girth', () => {
    const pose = computeTailPose(0, 0, 20, 0, 0, GIRTH, 0);
    expect(pose.scale * 42).toBeCloseTo(GIRTH * 0.9, 9);
  });

  it('falls back to directly behind the head when body history is collapsed', () => {
    const pose = computeTailPose(5, 8, 5, 8, 0, GIRTH, 0);
    expect(pose.outwardX).toBeCloseTo(-1, 9);
    expect(pose.outwardY).toBeCloseTo(0, 9);
  });
});

describe('stateful tail spring', () => {
  it('does not move when render time is paused', () => {
    const state = createTailWagState();
    stepTailWag(state, 1 / 60, 10, 0);
    const before = { ...state };
    stepTailWag(state, 0, 10, 0);
    expect(state).toEqual(before);
  });

  it('uses a calm full cycle of about three seconds', () => {
    const state = createTailWagState();
    let sideChanges = 0;
    let previous = state.side;
    for (let frame = 0; frame < 6 * 60; frame += 1) {
      stepTailWag(state, 1 / 60, 10, 0);
      if (state.side !== previous) {
        sideChanges += 1;
        previous = state.side;
      }
    }
    // 1.55 s per side => about four half-cycles over six seconds, not a frantic wag.
    expect(sideChanges).toBeGreaterThanOrEqual(3);
    expect(sideChanges).toBeLessThanOrEqual(4);
  });

  it('speeds up after eating but stays below one full cycle per second', () => {
    const state = createTailWagState();
    let sideChanges = 0;
    let previous = state.side;
    for (let frame = 0; frame < 6 * 60; frame += 1) {
      stepTailWag(state, 1 / 60, 0, 0);
      if (state.side !== previous) {
        sideChanges += 1;
        previous = state.side;
      }
    }
    // 0.9 s per side => six or seven half-cycles over six seconds (~0.56 cycles/sec).
    expect(sideChanges).toBeGreaterThanOrEqual(6);
    expect(sideChanges).toBeLessThanOrEqual(7);
  });

  it('eating increases swing amplitude without destabilizing the spring', () => {
    const calm = createTailWagState();
    const excited = createTailWagState();
    let calmPeak = 0;
    let excitedPeak = 0;

    for (let frame = 0; frame < 3 * 60; frame += 1) {
      calmPeak = Math.max(calmPeak, Math.abs(stepTailWag(calm, 1 / 60, 10, 0)));
      excitedPeak = Math.max(excitedPeak, Math.abs(stepTailWag(excited, 1 / 60, 0, 0)));
    }

    expect(excitedPeak).toBeGreaterThan(calmPeak);
    expect(Number.isFinite(excited.angle)).toBe(true);
    expect(Number.isFinite(excited.velocity)).toBe(true);
  });

  it('clamps a long render frame for stable spring integration', () => {
    const state = createTailWagState();
    for (let frame = 0; frame < 100; frame += 1) stepTailWag(state, 0.25, 0, 1);
    expect(Number.isFinite(state.angle)).toBe(true);
    expect(Math.abs(state.angle)).toBeLessThan(0.5);
  });
});
