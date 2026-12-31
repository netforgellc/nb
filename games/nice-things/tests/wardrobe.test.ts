import { describe, expect, it } from 'vitest';
import { clean, type Saved } from '../src/stars';
import { cleanKept, count, hand, news, outfit, OUTFITS, progress } from '../src/wardrobe';

const none = clean(null), star = (n: number) => ({ stars: [n > 0, n > 1, n > 2], combo: 1, bill: 1 });
const with_ = (front: number, tea = 0, store = 0, hall = 0, yard = 0): Saved => clean({ no: 3, front: star(front), tea: star(tea), store: star(store), hall: star(hall), yard: { bill: yard } });

describe('earning outfits', () => {
  it('there are fifteen, each with a name, a need and something to say', () => {
    expect(OUTFITS).toHaveLength(15);
    expect(new Set(OUTFITS.map((o) => o.id)).size).toBe(15);
    for (const o of OUTFITS) for (const t of [o.name, o.need, o.says]) expect(t.length).toBeGreaterThan(4);
  });
  it('nothing at first, and every one can be earned', () => {
    const k = cleanKept(null);
    expect(hand(k, none)).toEqual([]);
    Object.assign(k.counts, { flown: 60, rammed: 20, wet: 5, pots: 15, air: 3, juggle: 5, careful: 20 });
    expect(hand(k, with_(3, 3, 3, 3, 20e6))).toHaveLength(15);
  });
  it('the stars somebody already has count', () => {
    expect(hand(cleanKept(null), with_(2, 2, 2)).map((o) => o.id)).toEqual(['gentleman', 'cosy', 'foreman', 'bonnet']);
  });
  it('each is handed out once', () => {
    const k = cleanKept(null);
    expect(hand(k, with_(1))).toHaveLength(1);
    expect(hand(k, with_(1))).toHaveLength(0);
  });
  it('sums add up, bests only rise', () => {
    const k = cleanKept(null);
    count(k, 'wet', 2); count(k, 'wet', 2);
    expect(k.counts.wet).toBe(4);
    expect(count(k, 'juggle', 4)).toBe(true);
    expect(count(k, 'juggle', 3)).toBe(false);
    expect(k.counts.juggle).toBe(4);
  });
  it('says how far along he is', () => {
    const k = cleanKept({ counts: { wet: 2 } });
    expect(progress(outfit('bath'), k, none)).toEqual({ part: 0.4, text: '2 of 5' });
    expect(progress(outfit('pirate'), k, with_(1, 0, 0, 0, 3_450_000)).text).toBe('$3.4 million of $20 million');
    expect(progress(outfit('cosy'), k, none).text).toBe('');
    expect(news([outfit('bath')])).toBe("New at the tailor's: Bath day");
    expect(news(OUTFITS.slice(0, 4))).toBe("4 new outfits at the tailor's");
  });
});
describe('what the browser kept', () => {
  it('nonsense does no harm', () => {
    for (const bad of [null, 7, 'x', [], { had: 'king', wear: 3, counts: [] }, { had: ['nope'], seen: {}, counts: { wet: -4, air: 'many', flown: NaN } }]) expect(cleanKept(bad)).toEqual(cleanKept(null));
  });
  it('nothing is worn that has not been earned', () => {
    expect(cleanKept({ had: ['bee'], wear: 'king' }).wear).toBeNull();
    expect(cleanKept({ had: ['bee'], wear: 'bee' }).wear).toBe('bee');
  });
  it('survives being saved and read again', () => {
    const k = cleanKept({ had: ['bee', 'king'], wear: 'king', seen: ['king'], counts: { pots: 15, flown: 7 } });
    expect(cleanKept(JSON.parse(JSON.stringify(k)))).toEqual(k);
  });
  it('an outfit stays his even if the rules change', () => { expect(cleanKept({ had: ['king'], counts: {} }).had).toEqual(['king']); });
});
