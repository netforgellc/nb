import { beforeAll, describe, expect, it } from 'vitest';
import { makeCoast } from '../src/coast';
import { lampPosts } from '../src/lamps';
import { Land, Line } from '../src/land';
import { flat } from '../src/util';
import type { Zone } from '../src/zone';

let zone: Zone;
let posts: { x: number; z: number }[];
beforeAll(() => {
  zone = makeCoast(2);
  zone.night = true;
  lampPosts(zone);
  const at = zone.props.lamp_post;
  posts = Array.from({ length: at.length / 5 }, (_, i) => ({ x: at[i * 5], z: at[i * 5 + 2] }));
}, 60000);

describe('lamp posts', () => {
  it('stand in every town, in the main base and round your own pad', () => {
    for (const s of zone.sites.filter((q) => ['home', 'town', 'base'].includes(q.kind))) expect(posts.filter((p) => flat(p, s) < Math.hypot(s.w, s.d)).length, s.name).toBeGreaterThan(2);
  });
  it('stand clear of roads, walls and water', () => {
    const land = new Land(zone);
    const lines = zone.roads.map((r) => new Line(r.points));
    for (const p of posts) {
      const at = `${p.x | 0},${p.z | 0}`;
      expect(land.wet(p.x, p.z), at).toBe(false);
      expect(zone.blocks.some((b) => {
        const [dx, dz, c, s] = [p.x - b.x, p.z - b.z, Math.cos(b.yaw), Math.sin(b.yaw)];
        return Math.abs(dx * c - dz * s) < b.w && Math.abs(dx * s + dz * c) < b.d;
      }), at).toBe(false);
      if (zone.sites.some((s) => s.kind === 'town' && flat(s, p) < s.w)) for (const l of lines) expect(flat(l.place(l.near(p)), p), at).toBeGreaterThan(3.8);
    }
  });
  it('can be shot down, and stay down in a saved game, except at home', () => {
    const land = new Land(zone);
    const ids = [...land.things.ids.lamp_post];
    expect(ids.filter((i) => i < 0).length).toBeGreaterThan(0);
    const t = land.things.things[ids.find((i) => i >= 0)!];
    expect(land.things.harm(t, 30)).toBe(true);
    const again = new Land(zone);
    again.things.restore(land.things.store());
    expect(again.things.stands(t.id)).toBe(false);
  });
});
