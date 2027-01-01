// Who plays, and what. Every band has a polite tune, and a racing one while the combo is high.
export type Tune = 'menuet' | 'finale' | 'cool' | 'hurry';
/** loud: brings the recordings of one band to the level of the other. */
export interface Band { polite: Tune; frantic: Tune; loud: number }
/** The string quartet plays everywhere but in Fine Foods, which has a jazz group. */
export const BANDS = { quartet: { polite: 'menuet', frantic: 'finale', loud: 1 }, jazz: { polite: 'cool', frantic: 'hurry', loud: 0.79 } } satisfies Record<string, Band>;
export const isTune = (name: string): name is Tune => name in SCORE;
/** off: silence, for the tower. quiet: behind a card or the bill. */
export type Mood = 'off' | 'quiet' | 'polite' | 'frantic';
/** The players lose their manners at this combo, once it has lasted this many seconds: one shelf alone can give 100. */
export const FRANTIC = { combo: 60, seconds: 6 };

/** In seconds. bars: where each bar starts. entries: where a phrase starts, to come in at. */
export const SCORE: Record<Tune, { from: number; to: number; entries: number[]; bars: number[] }> = {
  menuet: { from: 0.05, to: 71.55, entries: [0.05, 14.75, 29.35], bars: [
    0.71, 1.96, 3.16, 4.35, 5.52, 6.67, 7.92, 9.14, 10.43, 11.65, 12.85, 14.05, 15.24, 16.41, 17.66, 18.92, 20.09,
    21.06, 22.03, 23.58, 24.78, 26.38, 27.6, 28.76, 29.92, 31.13, 32.35, 33.57, 34.77, 35.96, 36.95, 37.95, 39.12,
    40.34, 41.62, 42.84, 44.04, 45.24, 46.5, 47.76, 48.94, 50.15, 51.34, 52.56, 53.72, 54.94, 56.3, 57.52, 58.73,
    59.74, 60.75, 61.91, 63.03, 64.16, 65.28, 66.4, 67.53, 68.81, 70.08,
  ] },
  finale: { from: 0.06, to: 63.9, entries: [0.06], bars: [
    0.68, 1.52, 2.36, 3.21, 4.07, 4.93, 5.77, 6.64, 7.52, 8.37, 9.21, 10.07, 10.94, 11.78, 12.65, 13.5, 14.33, 15.2,
    16.07, 16.91, 17.73, 18.58, 19.39, 20.23, 21.05, 21.89, 22.74, 23.58, 24.42, 25.27, 26.1, 26.95, 27.79, 28.64,
    29.49, 30.34, 31.19, 32.03, 32.87, 33.74, 34.59, 35.42, 36.26, 37.11, 37.96, 38.79, 39.61, 40.45, 41.3, 42.15,
    43.01, 43.83, 44.66, 45.5, 46.34, 47.19, 48.01, 48.85, 49.67, 50.49, 51.33, 52.19, 53.04, 53.93, 54.86, 55.75,
    56.62, 57.47, 58.33, 59.21, 60.13, 61.09,
  ] },
  cool: { from: 0.1, to: 65.5850, entries: [0.1, 14.64, 51.04], bars: [
    0.12, 1.94, 3.74, 5.56, 7.4, 9.2, 11.02, 12.86, 14.66, 16.5, 18.3, 20.12, 21.94, 23.78, 25.58, 27.4, 29.22,
    31.06, 32.88, 34.66, 36.5, 38.32, 40.14, 41.94, 43.76, 45.58, 47.4, 49.24, 51.06, 52.84, 54.66, 56.48, 58.32,
    60.14, 61.96, 63.78,
  ] },
  hurry: { from: 0.1, to: 63.3600, entries: [0.1], bars: [
    0.14, 1.08, 2.06, 2.98, 3.96, 4.92, 5.86, 6.84, 7.8, 8.76, 9.7, 10.66, 11.62, 12.56, 13.52, 14.48, 15.46,
    16.42, 17.38, 18.3, 19.28, 20.24, 21.2, 22.16, 23.12, 24.1, 25.04, 26, 26.96, 27.9, 28.88, 29.82, 30.78, 31.74,
    32.7, 33.66, 34.66, 35.58, 36.54, 37.5, 38.46, 39.42, 40.36, 41.3, 42.28, 43.24, 44.22, 45.16, 46.1, 47.06,
    48.04, 49, 49.98, 50.92, 51.88, 52.82, 53.76, 54.74, 55.68, 56.66, 57.64, 58.58, 59.56, 60.52, 61.5, 62.44,
  ] },
};
/** A tune comes in this long before its first bar, on the last beat of the other one. */
const upbeat = (t: Tune): number => SCORE[t].bars[0]! - SCORE[t].from;

/** Frantic from a high combo until that combo is lost, not just until it dips. */
export const frantic = (was: boolean, combo: number, seconds: number): boolean => combo > 0 && (was || (combo >= FRANTIC.combo && seconds >= FRANTIC.seconds));

/** Seconds from a place in a tune to the next bar that is at least `lead` away. */
export function untilBar(tune: Tune, at: number, lead = 0.05): number {
  // Near the end, the bar may lie in the next round.
  const { from, to, bars } = SCORE[tune], round = to - from;
  return [...bars, ...bars.map((b) => b + round)].find((b) => b >= at + lead)! - at;
}

interface Playing { tune: Tune; src: AudioBufferSourceNode; gain: GainNode; since: number; offset: number }

export class Music {
  private now: Playing | null = null;
  private entry = 0;
  private level: GainNode;
  /** Who is playing. A change of band starts at the top. */
  band: Band = BANDS.quartet;
  /** A change is under way until then. */
  private busy = 0;

  constructor(private c: BaseAudioContext, out: AudioNode, private tunes: Map<string, AudioBuffer>) {
    this.level = c.createGain();
    this.level.gain.value = 0;
    this.level.connect(out);
  }
  get tune(): Tune | null { return this.now?.tune ?? null; }

  /** Where in the tune we are. */
  private place(p: Playing, at: number): number {
    const { from, to } = SCORE[p.tune];
    return from + ((((p.offset - from + at - p.since) % (to - from)) + to - from) % (to - from));
  }

  private play(tune: Tune, at: number, offset: number): void {
    const buffer = this.tunes.get(tune);
    if (!buffer) return;
    const { c } = this, src = c.createBufferSource(), gain = c.createGain();
    Object.assign(src, { buffer, loop: true, loopStart: SCORE[tune].from, loopEnd: SCORE[tune].to });
    // In the middle of a tune it would start with a click.
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(1, at + 0.01);
    src.connect(gain).connect(this.level);
    src.start(at, offset);
    this.now = { tune, src, gain, since: at, offset };
  }
  private stop(at: number, fade: number): void {
    if (!this.now) return;
    const { gain, src } = this.now;
    gain.gain.setValueAtTime(1, at);
    gain.gain.linearRampToValueAtTime(0, at + fade);
    src.stop(at + fade + 0.02);
    this.now = null;
  }

  /** A new go starts at the top. */
  restart(): void {
    this.stop(this.c.currentTime, 0.15);
    this.entry = this.busy = 0;
  }

  update(mood: Mood): void {
    const t = this.c.currentTime;
    this.level.gain.setTargetAtTime({ off: 0, quiet: 0.45, polite: 1, frantic: 1 }[mood] * this.band.loud, t, mood === 'off' ? 0.05 : 0.25);
    // Everybody stops and stares. Afterwards it starts from the top.
    if (mood === 'off') return void (this.now && t > this.busy && this.restart());
    if (t < this.busy) return;
    const fast = mood === 'frantic', want = fast ? this.band.frantic : this.band.polite;
    if (!this.now) return this.play(want, t + 0.03, SCORE[want].entries[0]!);
    if (this.now.tune === want) return;
    // Another band has come on.
    if (this.now.tune !== this.band.polite && this.now.tune !== this.band.frantic) { this.restart(); return; }
    const lead = fast ? upbeat(want) : 0, at = t + untilBar(this.now.tune, this.place(this.now, t), lead + 0.05) - lead;
    this.stop(at, fast ? 0.12 : 0.35);
    if (!fast) this.entry = (this.entry + 1) % SCORE[want].entries.length;
    this.play(want, at, SCORE[want].entries[fast ? 0 : this.entry]!);
    this.busy = at + 0.4;
  }
}
