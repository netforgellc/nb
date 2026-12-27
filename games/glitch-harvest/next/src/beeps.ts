// Stand-in sounds for the rough version. The real ones come later.
let ctx: AudioContext | null = null;
let muted = false;

export function wake(): void {
  ctx ??= new AudioContext();
  if (ctx.state !== 'running') void ctx.resume();
}
export const mute = (on: boolean) => void (muted = on);

export function beep(from: number, to = from, long = 0.1, loud = 0.12, type: OscillatorType = 'triangle'): void {
  if (!ctx || muted || ctx.state !== 'running') return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  const t = ctx.currentTime;
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + long);
  g.gain.setValueAtTime(loud, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + long);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + long);
}
/** A step up a cheerful scale, for the nth fruit in a row. */
export const note = (n: number) => 330 * 2 ** (([0, 2, 4, 7, 9][n % 5] + 12 * Math.min(2, Math.floor(n / 5))) / 12);
