import { describe, expect, it } from 'vitest';
import { cleanYard, freshYard, mouthOf, aimOf, landAt, outlook, packBarrow, randomPiece, swing } from '../src/launchpad';
import { blankCake, blankCandle, blankFountain, blankRocket, row, stickNeeded, toRocket, wobbleOf, cleanPiece, describePiece, jetHeight, lasts, READY, recognisePiece, shot, STANDS, stage, toJets, toShots } from '../src/pieces';
import { stars, toShell, type Recipe } from '../src/recipe';
import { flightAt, fly, random } from '../src/sim';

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

describe('cakes', () => {
  const cake = (more = {}) => ({ ...blankCake('k'), rows: [row(0), row(4), null, null, row(6)], across: 3, gap: 0.5, ...more });
  it('fire row by row, left to right', () => {
    const s = toShots(cake());
    expect(s.map((x) => x.from)).toEqual([0, 0, 0, 1, 1, 1, 4, 4, 4]);
    expect(s.map((x) => x.time)).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4]);
    expect(s.slice(0, 3).map((x) => Math.sign(x.off))).toEqual([-1, 0, 1]);
  });
  it('turn back on every other row in a zigzag, and fire whole rows together', () => {
    expect(toShots(cake({ order: 'zigzag' })).slice(3, 6).map((x) => Math.sign(x.off))).toEqual([1, 0, -1]);
    expect(toShots(cake({ order: 'together' })).map((x) => x.time)).toEqual([0, 0, 0, 0.5, 0.5, 0.5, 1, 1, 1]);
  });
  it('fan out evenly to both sides', () => {
    const [a, b, c] = toShots(cake({ fan: 10 })).map((x) => swing(aimOf(0, 0), 0, x.side));
    expect(a[0]).toBeCloseTo(-c[0]);
    expect(b[0]).toBeCloseTo(0);
    expect(c[0]).toBeGreaterThan(0.4);
    expect(Math.hypot(...c)).toBeCloseTo(1);
  });
  it('hold small copies of real shells', () => {
    const big = READY[0] as Recipe;
    const [s] = toShots(cake({ rows: [row(0, { kind: 'shell', shell: big })] }));
    expect(s.design.layers.map((l) => l.color)).toEqual(toShell(big).layers.map((l) => l.color));
    expect(s.design.layers[0].count).toBeLessThan(toShell(big).layers[0].count / 2);
    expect(fly(s.design, [0, 1, 0], [0, 1, 0], 1).bursts[0].at[1]).toBeGreaterThan(20);
  });
});

describe('rockets', () => {
  const rocket = (more = {}) => ({ ...blankRocket('r'), outer: stars(0), core: stars(1), ...more });
  const go = (more: object, seed = 1) => fly(toRocket(rocket(more)), [0, 1, 0], aimOf(0, 0.25), seed, landAt);
  it('fly straight with a long enough stick', () => {
    expect(wobbleOf(rocket({ stick: Math.ceil(stickNeeded(rocket())) }))).toBe(0);
    const f = go({ stick: 8 });
    expect(f.bursts[0].at[0]).toBeCloseTo(0);
    expect(f.bursts[0].at[1]).toBeGreaterThan(40);
    expect(flightAt(f, f.fuse)[1]).toBeCloseTo(f.bursts[0].at[1], 0);
  });
  it('stray when the stick is too short, differently every time', () => {
    const at = [1, 2, 3].map((seed) => flightAt(go({ stick: 1 }, seed), 1.2)[0]);
    expect(Math.max(...at.map(Math.abs))).toBeGreaterThan(1.5);
    expect(new Set(at.map((x) => x.toFixed(2))).size).toBe(3);
  });
  it('never sink below the ground or the lake', () => {
    for (let seed = 0; seed < 60; seed++) {
      const f = fly(toRocket(rocket({ stick: 1, fuse: 6 })), [2, 1.5, 8], aimOf(seed, 1.3), seed, landAt);
      for (const p of f.track!) expect(p[1]).toBeGreaterThanOrEqual(Math.max(0, landAt(p[0], p[2])) - 0.01);
      expect(f.track!.flat().every(Number.isFinite)).toBe(true);
    }
  });
  it('comes ready-made to burst at the top', () => {
    expect(outlook(STANDS.find((p) => p.name === 'Old Faithful')!).text).toMatch(/at the top/);
  });
  it('need a longer stick for a heavier load', () => {
    expect(stickNeeded(rocket({ burst: 10 }))).toBeGreaterThan(stickNeeded(rocket({ core: null, burst: 2 })));
    expect(stickNeeded(rocket({ burst: 10, nose: 'flat' }))).toBeLessThanOrEqual(10);
  });
});

describe('naming', () => {
  it('reads well', () => {
    expect(describePiece(fountain({ top: stage(2, { effect: 'glitter' }) }))).toBe('Gold Glitter Fountain');
    expect(describePiece(candle([shot(0, { kind: 'comet' }), shot(0)], { rounds: 2 }))).toBe('4-Shot Red Comet Candle');
    expect(describePiece(fountain())).toBe('Empty Promise');
  });
  it('names cakes and rockets', () => {
    expect(describePiece({ ...blankCake('k'), rows: [row(0, { kind: 'comet' }), null, null, null, null] })).toBe('5-Shot Red Comet Cake');
    expect(describePiece({ ...blankRocket('r'), outer: stars(6) })).toBe('Blue Peony Rocket');
    expect(recognisePiece({ ...blankRocket('r'), stick: 1, outer: stars(6) })).toContain('corkscrew');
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
      for (const type of ['fountain', 'candle', 'cake', 'rocket'] as const) {
        const p = randomPiece(type, 'r', false, rnd);
        expect(recognisePiece(p)).toContain(type);
        expect(cleanPiece(p)).toEqual(p);
        if (type === 'rocket') expect(outlook(p).text).toMatch(/^Bursts at the top, [4-9]\d|^Bursts at the top, 1\d\d/);
      }
  });
  it('cope with chaos', () => {
    for (let i = 0; i < 200; i++)
      for (const type of ['fountain', 'candle', 'cake', 'rocket'] as const) {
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
