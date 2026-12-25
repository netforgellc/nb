import { describe, expect, it } from 'vitest';
import { createRibbon, fillRibbon, gulpWidth, ribbonSections } from '../src/render/bodyRibbon';
import type { Ribbon } from '../src/render/bodyRibbon';

const RADIUS = 20;

function build(points: [number, number][], capacity = 64): { ribbon: Ribbon; sections: number } {
  const ribbon = createRibbon(capacity);
  fillRibbon(ribbon, new Float32Array(points.flat()), points.length, RADIUS);
  return { ribbon, sections: ribbonSections(points.length) };
}

function width(ribbon: Ribbon, section: number): number {
  const [ax = 0, ay = 0, bx = 0, by = 0] = ribbon.positions.slice(section * 4, section * 4 + 4);
  return Math.hypot(ax - bx, ay - by);
}

/** Spine along a circle, like a dog holding a constant turn. */
function arc(bendRadius: number, count: number): [number, number][] {
  return Array.from({ length: count }, (_, index) => {
    const angle = (index * RADIUS * 0.55) / bendRadius;
    return [Math.cos(angle) * bendRadius, Math.sin(angle) * bendRadius];
  });
}

describe('body ribbon', () => {
  it('is exactly as wide as the collision body on a straight', () => {
    const { ribbon, sections } = build([
      [0, 0],
      [-11, 0],
      [-22, 0],
      [-33, 0],
    ]);
    for (let section = 0; section < sections; section += 1) {
      expect(width(ribbon, section)).toBeCloseTo(RADIUS * 2, 4);
    }
  });

  it('advances its texture evenly with distance, so toppings never stretch', () => {
    const { ribbon, sections } = build(arc(80, 12));
    const centre = (section: number): [number, number] => {
      const [ax = 0, ay = 0, bx = 0, by = 0] = ribbon.positions.slice(section * 4, section * 4 + 4);
      return [(ax + bx) / 2, (ay + by) / 2];
    };
    for (let section = 1; section < sections; section += 1) {
      const [x, y] = centre(section);
      const [px, py] = centre(section - 1);
      const travelled = (ribbon.uvs[section * 4] ?? 0) - (ribbon.uvs[section * 4 - 4] ?? 0);
      // One strip covers four body widths.
      expect(travelled * RADIUS * 8).toBeCloseTo(Math.hypot(x - px, y - py), 3);
    }
  });

  it('never folds over itself on a bend tighter than the body is wide', () => {
    const { ribbon, sections } = build(arc(RADIUS * 0.7, 12));
    // The first and last spans hide under the head and rump.
    for (let section = 2; section < sections - 2; section += 1) {
      const [ax = 0, ay = 0, bx = 0, by = 0] = ribbon.positions.slice(section * 4, section * 4 + 4);
      // How far the inner edge overshoots the bend centre, which is the origin. Unclamped, 30%.
      const overshoot = -(ax * bx + ay * by) / Math.hypot(ax, ay);
      expect(overshoot).toBeLessThan(RADIUS * 0.12);
    }
  });

  it('survives a freshly spawned dog whose segments are all in one spot', () => {
    const { ribbon } = build(Array.from({ length: 7 }, () => [5, 5]));
    for (const value of [...ribbon.positions, ...ribbon.uvs]) {
      expect(Number.isFinite(value)).toBe(true);
    }
  });

  it('collapses spare capacity onto the tail instead of drawing stray triangles', () => {
    const { ribbon, sections } = build([
      [0, 0],
      [-11, 0],
    ]);
    const tail = [...ribbon.positions.slice((sections - 1) * 4, sections * 4)];
    expect([...ribbon.positions.slice(-4)]).toEqual(tail);
  });

  it('draws tail first, so the front of a coiled dog lies on top', () => {
    const { indices } = createRibbon(8);
    expect(indices[0]).toBeGreaterThan(indices[indices.length - 1] ?? 0);
  });
});

describe('gulp', () => {
  it('bulges where the snack is, not elsewhere, and never balloons', () => {
    expect(gulpWidth([{ distance: 100 }], 100, RADIUS)).toBeGreaterThan(1.2);
    expect(gulpWidth([{ distance: 100 }], 300, RADIUS)).toBeCloseTo(1, 6);
    const feast = Array.from({ length: 6 }, () => ({ distance: 100 }));
    expect(gulpWidth(feast, 100, RADIUS)).toBeLessThan(1.5);
  });
});
