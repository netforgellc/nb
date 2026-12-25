import { describe, expect, it } from 'vitest';
import { cueForEvent } from '../src/audio/cues';
import type { SimEvent } from '../src/core/events';
import {
  EXPRESSION_FRAMES,
  TROT_PHASES,
  bodyStretch,
  dogOpacity,
  earFlap,
  pawPose,
  resolveExpression,
} from '../src/render/rigAnimation';
import { boostFuel, comboRemaining, formatClock, formatScore } from '../src/ui/store';

const PLAYER = 1;
const RIVAL = 2;

const bite = (overrides: Partial<Extract<SimEvent, { type: 'bite' }>> = {}): SimEvent => ({
  type: 'bite',
  dogId: PLAYER,
  kind: 'hotdog',
  lengthGained: 1,
  scored: 1,
  comboMult: 1,
  ...overrides,
});

describe('cueForEvent', () => {
  it('picks a richer chomp for bigger food', () => {
    expect(cueForEvent(bite(), PLAYER)?.id).toBe('chomp');
    expect(cueForEvent(bite({ kind: 'bigdog' }), PLAYER)?.id).toBe('chompBig');
    expect(cueForEvent(bite({ kind: 'golden' }), PLAYER)?.id).toBe('chompGolden');
  });

  it('raises pitch with the combo and then stops climbing', () => {
    const first = cueForEvent(bite({ comboMult: 1 }), PLAYER);
    const third = cueForEvent(bite({ comboMult: 3 }), PLAYER);
    const capped = cueForEvent(bite({ comboMult: 5 }), PLAYER);
    const beyond = cueForEvent(bite({ comboMult: 9 }), PLAYER);

    expect(third?.rate ?? 0).toBeGreaterThan(first?.rate ?? 0);
    expect(capped?.rate).toBeCloseTo(beyond?.rate ?? 0, 12);
  });

  it('ignores other dogs eating', () => {
    expect(cueForEvent(bite({ dogId: RIVAL }), PLAYER)).toBeNull();
  });

  it('distinguishes positive, negative, and cancelled power-ups', () => {
    expect(
      cueForEvent(
        { type: 'powerUp', dogId: PLAYER, kind: 'watermelon', outcome: 'applied' },
        PLAYER,
      )?.id,
    ).toBe('powerUpGood');
    expect(
      cueForEvent({ type: 'powerUp', dogId: PLAYER, kind: 'chili', outcome: 'applied' }, PLAYER)
        ?.id,
    ).toBe('powerUpBad');
    expect(
      cueForEvent({ type: 'powerUp', dogId: PLAYER, kind: 'chili', outcome: 'cancelled' }, PLAYER)
        ?.id,
    ).toBe('powerUpGood');
  });

  it('pings a golden spawn globally', () => {
    expect(cueForEvent({ type: 'goldenSpawn', pickupId: 4, x: 20, y: -30 }, PLAYER)?.id).toBe(
      'goldenPing',
    );
  });

  it('distinguishes your death from your kill', () => {
    const own: SimEvent = {
      type: 'death',
      dogId: PLAYER,
      killerId: RIVAL,
      cause: 'body',
      scattered: 4,
    };
    const theirs: SimEvent = {
      type: 'death',
      dogId: RIVAL,
      killerId: PLAYER,
      cause: 'body',
      scattered: 4,
    };
    const unrelated: SimEvent = {
      type: 'death',
      dogId: RIVAL,
      killerId: RIVAL,
      cause: 'wall',
      scattered: 4,
    };

    expect(cueForEvent(own, PLAYER)?.id).toBe('death');
    expect(cueForEvent(theirs, PLAYER)?.id).toBe('kill');
    expect(cueForEvent(unrelated, PLAYER)).toBeNull();
  });

  it('leaves boost drops to the boost loop', () => {
    expect(cueForEvent({ type: 'boostDrop', dogId: PLAYER, pickupId: 3 }, PLAYER)).toBeNull();
  });
});

describe('pawPose', () => {
  it('advances with distance travelled, not time', () => {
    const girth = 28;
    const start = pawPose(0, girth, 0);
    const later = pawPose(girth * 0.5, girth, 0);
    expect(later.swing).not.toBeCloseTo(start.swing, 6);
  });

  it('keeps swing inside its range and lift non-negative', () => {
    for (let step = 0; step < 200; step += 1) {
      const pose = pawPose(step * 3.3, 28, 0);
      expect(pose.swing).toBeGreaterThanOrEqual(-1.0001);
      expect(pose.swing).toBeLessThanOrEqual(1.0001);
      expect(pose.lift).toBeGreaterThanOrEqual(0);
      expect(pose.squash).toBeGreaterThan(0);
    }
  });

  it('plants the paw for most of the cycle', () => {
    let planted = 0;
    const samples = 200;
    for (let step = 0; step < samples; step += 1) {
      if (pawPose((step / samples) * 28 * 1.35, 28, 0).lift === 0) planted += 1;
    }
    expect(planted / samples).toBeGreaterThan(0.5);
  });

  it('moves diagonal pairs together and lateral pairs apart', () => {
    const girth = 28;
    const travelled = 12;
    const [frontLeft, frontRight, backLeft, backRight] = TROT_PHASES;
    const fl = pawPose(travelled, girth, frontLeft ?? 0);
    const fr = pawPose(travelled, girth, frontRight ?? 0);
    const bl = pawPose(travelled, girth, backLeft ?? 0);
    const br = pawPose(travelled, girth, backRight ?? 0);

    expect(fl.swing).toBeCloseTo(br.swing, 9);
    expect(fr.swing).toBeCloseTo(bl.swing, 9);
    expect(fl.swing).not.toBeCloseTo(fr.swing, 3);
  });

  it('is periodic over a full stride', () => {
    const girth = 28;
    const stride = girth * 1.35;
    const a = pawPose(4, girth, 0);
    const b = pawPose(4 + stride, girth, 0);
    expect(b.swing).toBeCloseTo(a.swing, 9);
    expect(b.lift).toBeCloseTo(a.lift, 9);
  });
});

describe('resolveExpression', () => {
  const base = { alive: true, sinceBite: 99, wallDistance: 4000, dazed: false, blinking: false };

  it('ranks death above every other state', () => {
    expect(resolveExpression({ ...base, alive: false, dazed: true, sinceBite: 0 })).toBe('dead');
  });

  it('shows a debuff before happiness, so the controls are explained', () => {
    expect(resolveExpression({ ...base, dazed: true, sinceBite: 0 })).toBe('dizzy');
  });

  it('grins after a bite and looks scared near the wall', () => {
    expect(resolveExpression({ ...base, sinceBite: 0.1 })).toBe('happy');
    expect(resolveExpression({ ...base, wallDistance: 100 })).toBe('scared');
  });

  it('only blinks on an otherwise neutral face', () => {
    expect(resolveExpression({ ...base, blinking: true })).toBe('blink');
    expect(resolveExpression({ ...base, blinking: true, sinceBite: 0.1 })).toBe('happy');
  });

  it('has a frame for every expression', () => {
    for (const frame of Object.values(EXPRESSION_FRAMES)) {
      expect(frame).toMatch(/^dog_eyes_/);
    }
  });
});

describe('bodyStretch', () => {
  it('stretches along travel and pinches across it when boosting', () => {
    const calm = bodyStretch(false, 0);
    const fast = bodyStretch(true, 0);
    expect(calm.along).toBeCloseTo(1, 6);
    expect(fast.along).toBeGreaterThan(1);
    expect(fast.across).toBeLessThan(1);
  });

  it('pops the other way on a tier-up', () => {
    const pop = bodyStretch(false, 1);
    expect(pop.across).toBeGreaterThan(1);
    expect(pop.along).toBeLessThan(1);
  });

  it('clamps the pop so a stacked trigger cannot balloon the dog', () => {
    expect(bodyStretch(false, 9).across).toBeCloseTo(bodyStretch(false, 1).across, 9);
  });
});

describe('dogOpacity', () => {
  it('pulses a protected spawn, and holds steady with reduced motion', () => {
    const samples = Array.from({ length: 60 }, (_, i) => dogOpacity(0, true, i / 60, false));
    expect(Math.min(...samples)).toBeGreaterThan(0.3);
    expect(Math.max(...samples) - Math.min(...samples)).toBeGreaterThan(0.3);
    expect(dogOpacity(0, true, 0.1, true)).toBe(dogOpacity(0, true, 0.4, true));
  });

  it('fades a dead dog out completely', () => {
    expect(dogOpacity(0, false, 0, false)).toBe(1);
    expect(dogOpacity(0.2, false, 0, false)).toBeLessThan(1);
    expect(dogOpacity(1, false, 0, false)).toBe(0);
  });
});

describe('earFlap', () => {
  it('clamps ear deflection regardless of spin rate', () => {
    expect(earFlap(1000)).toBeCloseTo(0.5, 6);
    expect(earFlap(-1000)).toBeCloseTo(-0.5, 6);
    expect(earFlap(0)).toBeCloseTo(0, 6);
  });
});

describe('HUD model', () => {
  it('formats scores with separators', () => {
    expect(formatScore(0)).toBe('0');
    expect(formatScore(12_460)).toBe('12,460');
  });

  it('formats the Time Attack clock upward to the next whole second', () => {
    expect(formatClock(180)).toBe('3:00');
    expect(formatClock(179.01)).toBe('3:00');
    expect(formatClock(178.99)).toBe('2:59');
    expect(formatClock(-1)).toBe('0:00');
  });

  it('reports no boost fuel until the dog can actually spend length', () => {
    expect(boostFuel(5, 5)).toBe(0);
    expect(boostFuel(4, 5)).toBe(0);
    expect(boostFuel(40, 5)).toBe(1);
    expect(boostFuel(22.5, 5)).toBeCloseTo(0.5, 3);
  });

  it('drains the combo meter across the window', () => {
    expect(comboRemaining(10, 10, 1.2)).toBeCloseTo(1, 6);
    expect(comboRemaining(10.6, 10, 1.2)).toBeCloseTo(0.5, 6);
    // At exactly one window the value is zero to float tolerance; past it, hard zero.
    expect(comboRemaining(11.2, 10, 1.2)).toBeCloseTo(0, 10);
    expect(comboRemaining(12, 10, 1.2)).toBe(0);
    expect(comboRemaining(0, Number.NEGATIVE_INFINITY, 1.2)).toBe(0);
  });
});
