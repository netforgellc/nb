import { expect, it } from 'vitest';
import { makeCoast } from '../src/coast';
import { flat, seedFrom } from '../src/util';

it('shows the same base in the still picture as in the live title', () => {
  // If this fails, the base behind the title has changed: photograph src/title.webp again (README), then put the new number here
  const zone = makeCoast(seedFrom('2'));
  let sum = 0;
  for (const [name, l] of Object.entries(zone.props))
    for (let i = 0; i < l.length; i += 5) {
      if (flat({ x: l[i], z: l[i + 2] }, zone.home) > 45) continue;
      sum = (sum * 31 + name.length * 7 + Math.round((l[i] - zone.home.x) * 10) * 13 + Math.round((l[i + 2] - zone.home.z) * 10)) % 1000003;
    }
  expect(sum).toBe(-804736);
}, 30000);
