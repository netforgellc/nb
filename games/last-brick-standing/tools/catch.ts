// Prints how often a fast ball is caught: npm run catch
import { caught } from './catching';

for (const react of [0.25, 0.3, 0.35])
  for (const hand of [11, 14]) console.log(`react ${react}s, hand ${hand}:`, [0, 0.35, 0.5, 0.7, 1].map((h) => `heat ${h}: ${caught(react, hand, h)}%`).join('  '));
