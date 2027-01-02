import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { Windsock } from '../src/windsock';

const ring = (sock: Windsock, end = false) => {
  const p = sock.cloth.geometry.getAttribute('position');
  const start = end ? p.count - 12 : 0;
  const points = Array.from({ length: 12 }, (_, i) => new Vector3().fromBufferAttribute(p, start + i));
  const center = points.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(points.length);
  return { center, radius: points[0].distanceTo(center) };
};

describe('base windsock', () => {
  it('droops in light air and extends downwind in a gust', () => {
    const sock = new Windsock();
    sock.pose(0, 0, 0);
    const calm = ring(sock, true).center.sub(ring(sock).center);
    sock.pose(0, 9, 0);
    const gust = ring(sock, true).center.sub(ring(sock).center);
    expect(calm.y).toBeLessThan(-1.5);
    expect(gust.x).toBeGreaterThan(2.1);
    expect(gust.y).toBeGreaterThan(calm.y + 1);
  });

  it('turns downwind and flutters at the tail without deforming its mouth', () => {
    const sock = new Windsock();
    sock.pose(0, 0, 6);
    const mouth = ring(sock), tail = ring(sock, true).center;
    sock.pose(0.31, 0, 6);
    const next = ring(sock);
    expect(tail.z - mouth.center.z).toBeGreaterThan(1.6);
    expect(ring(sock, true).center.distanceTo(tail)).toBeGreaterThan(0.03);
    expect(next.center.distanceTo(mouth.center)).toBeLessThan(0.001);
    expect(next.radius).toBeCloseTo(mouth.radius);
  });
});
