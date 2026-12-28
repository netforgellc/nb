// The tune as text, and how much of it plays. No sound is made here, so that tests can check it.
import type { Rule } from './glitch';

/** One bar: a chord, and a melody as notes with their length in sixteenths. "-" is silence. */
interface Bar { chord: keyof typeof CHORDS; lead: string }
const CHORDS = {
  Am: ['A2', 'A4', 'C5', 'E5'],
  C: ['C3', 'G4', 'C5', 'E5'],
  Dm: ['D3', 'A4', 'D5', 'F5'],
  E: ['E2', 'G#4', 'B4', 'E5'],
  Em: ['E2', 'G4', 'B4', 'E5'],
  F: ['F2', 'A4', 'C5', 'F5'],
  G: ['G2', 'G4', 'B4', 'D5'],
} as const;

const bar = (chord: keyof typeof CHORDS, lead: string): Bar => ({ chord, lead });
const PARTS = {
  a: [
    bar('Am', 'A4:3 C5:3 E5:4 D5:2 C5:2 A4:2'),
    bar('Am', 'D5:3 C5:3 A4:4 -:2 G4:2 A4:2'),
    bar('F', 'A4:3 C5:3 F5:4 E5:2 C5:2 A4:2'),
    bar('G', 'B4:3 D5:3 G5:4 E5:2 D5:2 B4:2'),
    bar('Am', 'A4:3 C5:3 E5:4 D5:2 C5:2 A4:2'),
    bar('C', 'G5:3 E5:3 C5:4 -:2 D5:2 E5:2'),
    bar('F', 'F5:2 E5:2 C5:2 A4:2 C5:4 A4:4'),
    bar('E', 'G#4:3 B4:3 E5:6 -:4'),
  ],
  b: [
    bar('F', 'C5:2 -:2 C5:2 D5:2 F5:4 E5:2 C5:2'),
    bar('G', 'D5:2 -:2 D5:2 E5:2 G5:4 F5:2 D5:2'),
    bar('Em', 'E5:3 G5:3 B5:6 A5:2 G5:2'),
    bar('Am', 'A5:6 E5:2 C5:4 -:4'),
    bar('F', 'A5:3 G5:3 F5:2 E5:2 F5:2 C5:4'),
    bar('G', 'B5:3 A5:3 G5:2 F5:2 G5:2 D5:4'),
    bar('C', 'E5:4 G5:4 C6:6 -:2'),
    bar('E', 'B5:2 G#5:2 E5:2 B4:2 G#4:4 -:4'),
  ],
  c: [
    bar('Dm', 'F5:8 E5:4 D5:4'),
    bar('Am', 'C5:8 E5:8'),
    bar('Dm', 'D5:4 E5:4 F5:4 A5:4'),
    bar('E', 'G#5:12 -:4'),
    bar('Dm', 'A5:8 G5:4 F5:4'),
    bar('Am', 'E5:8 C5:8'),
    bar('F', 'A4:4 C5:4 F5:4 A5:4'),
    bar('E', 'B5:4 G#5:4 E5:8'),
  ],
};
/** About a minute and a half before it comes round again. */
export const SONG: Bar[] = [...PARTS.a, ...PARTS.b, ...PARTS.a, ...PARTS.c, ...PARTS.a, ...PARTS.b];

const STEPS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export function hertz(note: string): number {
  const [, letter, sharp, octave] = /^([A-G])(#?)(\d)$/.exec(note)!;
  return 440 * 2 ** ((STEPS[letter] + (sharp ? 1 : 0) - 9) / 12 + Number(octave) - 4);
}
/** The nth note of a cheerful scale that fits every chord of the tune. */
export const rising = (n: number) => hertz('C5') * 2 ** (([0, 2, 4, 7, 9][n % 5] + 12 * Math.floor(n / 5)) / 12);

export interface Note { hz: number; long: number }
export interface Step {
  bass: Note | null;
  arp: Note;
  lead: Note | null;
  /** The chord note below the melody. */
  second: Note | null;
  kick: boolean;
  snare: boolean;
  hat: number;
}
/** What every channel plays in one sixteenth of the song. */
export function stepOf(n: number): Step {
  const at = ((n % (SONG.length * 16)) + SONG.length * 16) % (SONG.length * 16);
  const [b, i] = [SONG[Math.floor(at / 16)], at % 16];
  const [root, ...chord] = CHORDS[b.chord].map(hertz);
  let lead: Note | null = null;
  let from = 0;
  for (const word of b.lead.split(' ')) {
    const [name, long] = [word.split(':')[0], Number(word.split(':')[1])];
    if (from === i && name !== '-') lead = { hz: hertz(name), long };
    from += long;
  }
  const jump: Record<number, number> = { 0: 1, 3: 1, 6: 2, 8: 1, 10: 1, 11: 2, 14: 1.5 };
  const below = lead && [...chord.map((c) => c / 2), ...chord, ...chord.map((c) => c * 2)].filter((c) => c < lead.hz * 0.92).pop();
  const lastOfFour = Math.floor(at / 16) % 4 === 3;
  return {
    bass: i in jump ? { hz: root * jump[i], long: i === 0 || i === 8 ? 2 : 1 } : null,
    arp: { hz: chord[[0, 1, 2, 1][i % 4]] * (i % 8 > 5 ? 2 : 1), long: 1 },
    lead,
    second: lead && below ? { hz: below, long: lead.long } : null,
    kick: i === 0 || i === 6 || i === 8 || (lastOfFour && i === 13),
    snare: i === 4 || i === 12 || (lastOfFour && i === 15),
    hat: i % 4 === 2 ? 1 : i % 2 === 0 ? 0.45 : 0,
  };
}

/** 0 bass and chords, 1 drums, 2 the running notes, 3 the melody, 4 its second voice. */
export const LAYERS = 5;
const FROM = [0, 2, 6, 10, 18];
export const layerFor = (line: number) => FROM.filter((n) => line >= n).length - 1;

/** How full the music is. It fills up at once, but thins out slowly, or every delivery would empty it. */
export class Fullness {
  level = 0;
  private hold = 0;
  update(line: number, dt: number): number {
    const want = layerFor(line);
    if (want >= this.level) {
      if (want > this.level || line > 0) this.hold = 12;
      this.level = want;
    } else if ((this.hold -= dt) <= 0) {
      this.level--;
      this.hold = 5;
    }
    return this.level;
  }
}

/** During a glitch the song sticks: which sixteenth sounds instead of the one that should. */
export function broken(n: number, rule: Rule | null): number {
  if (!rule) return n;
  // Joined edges: the second half of every bar is the first half again.
  if (rule === 'wrap') return n % 16 >= 8 ? n - 8 : n;
  // Otherwise one beat in every two bars hangs on its first sixteenth, like a scratched disc.
  return n % 32 >= 20 && n % 32 < 24 ? n - (n % 4) : n;
}
