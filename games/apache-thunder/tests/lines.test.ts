import { describe, expect, it } from 'vitest';
import { CREW, hire, LINES, ONCE, type Topic } from '../src/lines';
import { proof } from '../src/proof';
import { Sim } from '../src/sim';

const talk = (s: Sim, topic: Topic, times: number, fill = {}) => {
  const l: string[] = [];
  for (let i = 0; i < times; i++) {
    s.events.length = 0;
    s.radio(topic, 3, false, fill);
    for (const e of s.events) if (e.k === 'say') l.push(e.words);
  }
  return l;
};
describe('the co-pilot', () => {
  it('never says the same line twice in the whole script', () => {
    const all = Object.values(LINES).flat();
    expect(new Set(all).size).toBe(all.length);
    // They have to be read in the middle of a fight
    for (const w of [...LINES.missile, ...LINES.salvo, ...LINES.spotted]) expect(w.length, w).toBeLessThan(75);
    for (const w of all) expect(w.length, w).toBeLessThan(125);
  });
  it('uses a whole set before repeating, the plain line first', () => {
    const s = new Sim(proof());
    const n = LINES.missile.length;
    const l = talk(s, 'missile', n * 2);
    expect(l[0]).toBe(LINES.missile[0]);
    expect(new Set(l.slice(0, n)).size).toBe(n);
    expect(l.length).toBe(n * 2);
  });
  it('lets remarks run out', () => {
    for (const topic of ONCE) expect(talk(new Sim(proof()), topic, 40).length).toBe(LINES[topic].length);
  });
  it('is somebody else every time, and says who', () => {
    let last = '';
    for (let i = 0; i < 200; i++) {
      const now = hire(last);
      expect(now).not.toBe(last);
      expect(CREW[now].length).toBeLessThan(125);
      last = now;
    }
  });
  it('fills in every blank', () => {
    const s = new Sim(proof());
    const fill = { way: 'north', place: 'prison camp', n: 2, job: 'destroy the depot' };
    for (const topic of Object.keys(LINES) as Topic[]) for (const w of talk(s, topic, LINES[topic].length, fill)) expect(w).not.toMatch(/[{}]|undefined/);
  });
});
