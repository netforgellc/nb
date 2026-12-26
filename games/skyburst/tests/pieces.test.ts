import { describe, expect, it } from 'vitest';
import { cleanYard, freshYard, mouthOf, aimOf, outlook, packBarrow, randomPiece } from '../src/launchpad';
import { blankCandle, blankFountain, cleanPiece, describePiece, jetHeight, lasts, READY, recognisePiece, shot, STANDS, stage, toJets, toShots } from '../src/pieces';
import { fly, random } from '../src/sim';

const fountain = (more = {}) => ({ ...blankFountain('f'), ...more });
const candle = (shots: ReturnType<typeof shot>[], more = {}) => ({ ...blankCandle('c'), shots: [...shots, ...Array(6 - shots.length).fill(null)], ...more });

describe('fountains', () => {
  it('burn from the top down, and skip empty layers', () => {
    const jets = toJets(fountain({ top: stage(0, { burn: 3 }), bottom: stage(6, { burn: 5 }) }));
    expect(jets.map((j) => [j.from, j.start])).toEqual([['top', 0], ['bottom', 3]]);
    expect(lasts(fountain({ top: stage(0, { burn: 3 }), bottom: stage(6, { burn: 5 }) }))).toBe(8);
  });
  it('go higher with a narrow nozzle, more power or a bigger case', () => {
    const high = (more: object) => jetHeight(toJets(fountain({ top: stage(0), ...more }))[0]);
    expect(high({ nozzle: 0 })).toBeGreaterThan(high({ nozzle: 10 }));
    expect(high({ top: stage(0, { power: 10 }) })).toBeGreaterThan(high({}));
    expect(high({ size: 2 })).toBeGreaterThan(high({ size: 0 }));
    expect(high({})).toBeGreaterThan(3);
    expect(high({})).toBeLessThan(10);
  });
});

describe('Roman candles', () => {
  it('fire each shot in order, and repeat', () => {
    const c = candle([shot(0), shot(4)], { rounds: 3, gap: 0.5 });
    expect(toShots(c).map((s) => [s.time, s.from])).toEqual([[0, 0], [0.5, 1], [1, 0], [1.5, 1], [2, 0], [2.5, 1]]);
  });
  it('burst, or just burn out', () => {
    const go = (s: ReturnType<typeof shot>) => fly(toShots(candle([s]))[0].design, [0, 1, 0], [0, 1, 0], 1);
    expect(go(shot(0)).bursts).toHaveLength(0);
    expect(go(shot(0, { kind: 'burst' })).bursts[0].size).toBeLessThan(0.5);
    expect(go(shot(0, { kind: 'burst' })).bursts[0].at[1]).toBeGreaterThan(15);
  });
});

describe('naming', () => {
  it('reads well', () => {
    expect(describePiece(fountain({ top: stage(2, { effect: 'glitter' }) }))).toBe('Gold Glitter Fountain');
    expect(describePiece(candle([shot(0, { kind: 'comet' }), shot(0)], { rounds: 2 }))).toBe('4-Shot Red Comet Candle');
    expect(describePiece(fountain())).toBe('Empty Promise');
  });
  it('spots a rainbow', () => {
    expect(recognisePiece(candle([0, 2, 4, 6, 7].map((c) => shot(c))))).toContain('rainbow');
    expect(recognisePiece(candle([0, 2].map((c) => shot(c))))).not.toContain('rainbow');
  });
});

describe('checking', () => {
  it('keeps good pieces exactly as they were', () => {
    for (const p of READY) expect(cleanPiece(JSON.parse(JSON.stringify(p)))).toEqual(p);
  });
  it('treats old saves without a type as shells', () => {
    const { type: _, ...old } = READY[0];
    expect(cleanPiece(old)).toEqual(READY[0]);
  });
  it('forces bad values into range', () => {
    const f = cleanPiece({ type: 'fountain', nozzle: 99, size: -4, top: { color: 1e9, burn: 1e9, stars: 'x' }, middle: 7 });
    expect(f).toMatchObject({ nozzle: 10, size: 0, top: { color: 9, burn: 8, stars: -1 }, middle: null });
    const c = cleanPiece({ type: 'candle', rounds: 1e6, gap: 0, shots: Array(500).fill({ kind: '<b>', color: 2 }) });
    expect(c).toMatchObject({ rounds: 3, gap: 0.3 });
    expect((c as { shots: unknown[] }).shots).toHaveLength(6);
  });
  it('lets them stand outside', () => {
    const tube = { x: 6, z: 10, yaw: 0, lean: 0, shell: STANDS[0], spent: true };
    expect(cleanYard({ barrow: { load: [STANDS[2]] }, tubes: [tube] })).toMatchObject({ barrow: { load: [STANDS[2]] }, tubes: [tube] });
    expect(freshYard().barrow.load.map((p) => p.type)).toContain('fountain');
  });
});

describe('random ones', () => {
  const rnd = random(3);
  it('always do something, and survive saving', () => {
    for (let i = 0; i < 200; i++)
      for (const type of ['fountain', 'candle'] as const) {
        const p = randomPiece(type, 'r', false, rnd);
        expect(recognisePiece(p)).toContain(type);
        expect(cleanPiece(p)).toEqual(p);
      }
  });
  it('cope with chaos', () => {
    for (let i = 0; i < 200; i++)
      for (const type of ['fountain', 'candle'] as const) {
        const p = randomPiece(type, 'r', true, rnd);
        const aim = aimOf(0, 1.3);
        expect(outlook(p, mouthOf(3, 9, aim, p), aim).points.flat().every(Number.isFinite)).toBe(true);
      }
  });
});

describe('the wheelbarrow', () => {
  it('shows any ten things side by side, with nothing stacked', () => {
    for (let tall = 0; tall <= 10; tall++)
      for (let count = Math.max(1, tall); count <= 10; count++) {
        const at = packBarrow(Array.from({ length: count }, (_, i) => i >= tall)).map((p) => p.at);
        at.forEach((p, i) => at.slice(i + 1).forEach((q) => expect(Math.hypot(p[0] - q[0], p[2] - q[2])).toBeGreaterThan(0.19)));
        for (const [x, , z] of at) expect(Math.max(Math.abs(x) - 0.33, Math.abs(z) - 0.4)).toBeLessThan(0.001);
      }
  });
});
