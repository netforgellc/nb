import { expect, it } from 'vitest';
import { Doorstep } from '../src/doorstep';

const CARD = { left: 400, top: 600, right: 800, bottom: 760 };
/** Moves the mouse in a straight line. Returns for each frame whether he waits. */
const move = (d: Doorstep, from: [number, number], to: [number, number], seconds: number, start = 0): boolean[] =>
  Array.from({ length: Math.round(seconds * 60) + 1 }, (_, i) => { const k = i / Math.round(seconds * 60); return d.waits(from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k, start + i / 60, CARD); });

it('he waits all the way while the mouse goes to the card, from any side', () => {
  for (const from of [[600, 250], [100, 100], [1200, 200], [50, 700], [1250, 790]] as [number, number][]) expect(move(new Doorstep(), from, [600, 680], 0.7).slice(3).every(Boolean), String(from)).toBe(true);
});
it('and as long as it is on the card', () => {
  const d = new Doorstep();
  for (let t = 0; t < 5; t += 1 / 60) expect(d.waits(500, 650, t, CARD)).toBe(true);
});
it('he follows when the mouse goes anywhere else', () => {
  expect(move(new Doorstep(), [600, 400], [600, 100], 0.6).some(Boolean)).toBe(false);
  expect(move(new Doorstep(), [600, 400], [1200, 350], 0.6).some(Boolean)).toBe(false);
});
it('and when it stops short of the card', () => {
  const d = new Doorstep();
  move(d, [600, 200], [600, 450], 0.5);
  let last = true;
  for (let t = 0.5; t < 1.2; t += 1 / 60) last = d.waits(600, 450, t, CARD);
  expect(last).toBe(false);
});
it('without a card there is nothing to wait for', () => {
  const d = new Doorstep();
  for (let i = 0; i < 60; i++) expect(d.waits(600, 200 + i * 6, i / 60, null)).toBe(false);
});
