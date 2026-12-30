// Who is talking on the radio right now, and what still waits. No drawing.
import { ACTUAL } from './actual';

export interface Line {
  words: string;
  keep: number;
  who: string;
  /** Never goes stale: something that is only said once. */
  wait?: boolean;
}
/** Seconds after which a remark is no longer news. Orders wait as long as they have to. */
const STALE = 6;
/** Long enough to read while you fly and shoot. */
const reading = (words: string) => 2.8 + words.length * 0.05;

export class Radio {
  now: Line | null = null;
  /** Seconds left of the line on the air. */
  left = 0;
  private queue: (Line & { old: number })[] = [];
  private orders: Line[] = [];

  /** Urgent lines cut in. The others wait a moment, and are dropped when they are no longer news. */
  say(words: string, keep: number, now: boolean, who = '', wait = false): void {
    if (this.now?.words === words) return;
    if (now) {
      // He starts his sentence over afterwards
      if (this.now?.who === ACTUAL) this.orders.unshift(this.now);
      this.queue = this.queue.filter((q) => q.wait);
      this.now = null;
      this.left = 0;
    }
    const line = { words, keep: Math.max(keep + 1, reading(words)), who, wait, old: 0 };
    if (now) this.queue.unshift(line);
    else this.queue.push(line);
  }
  /** The commander, a few lines in a row. New orders take the place of the old ones. */
  command(lines: string[]): void {
    this.orders = lines.map((words) => ({ words, keep: reading(words), who: ACTUAL }));
    if (this.now?.who === ACTUAL) this.left = 0;
  }
  /** Returns true when somebody starts to speak. */
  step(dt: number): boolean {
    this.left -= dt;
    this.queue.forEach((q) => (q.old += dt));
    this.queue = this.queue.filter((q) => q.wait || q.old < STALE);
    if (this.left > 0) return false;
    // Orders in one go. The rest waits for the end of them
    const mid = this.now?.who === ACTUAL && this.orders.length > 0;
    const next = mid ? this.orders.shift()! : this.queue.shift() ?? this.orders.shift() ?? null;
    this.now = next && { words: next.words, keep: next.keep, who: next.who };
    this.left = next?.keep ?? 0;
    return !!next;
  }
  clear(): void {
    [this.now, this.left, this.queue, this.orders] = [null, 0, [], []];
  }
}
