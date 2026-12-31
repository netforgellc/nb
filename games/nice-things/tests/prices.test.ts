import { describe, expect, it } from 'vitest';
import { tagOf } from '../src/prices';
import type { Kind } from '../src/room';
import type { Event } from '../src/sim';

const broken = (kind: Kind, more = {}) => tagOf({ type: 'break', kind, tint: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, bits: 1, paid: 900, ...more } as Event);
describe('price tags', () => {
  it('are for expensive things only', () => {
    for (const kind of ['cup', 'plate', 'teapot', 'swan', 'crate'] as Kind[]) expect(broken(kind)).toBeNull();
    for (const kind of ['bust', 'poodle', 'egg', 'elephant'] as Kind[]) expect(broken(kind)).toEqual({ paid: 900, big: false });
    expect(broken('platter', { giant: true })).toBeNull();
  });
  it('are bigger for a lot in the spotlight and for a showpiece', () => {
    expect(broken('egg', { lot: true })!.big).toBe(true);
    expect(tagOf({ type: 'crash', x: 0, z: 0, power: 1, paid: 5000 })).toEqual({ paid: 5000, big: true });
    expect(tagOf({ type: 'bump', x: 0, z: 0, power: 1 })).toBeNull();
  });
});
