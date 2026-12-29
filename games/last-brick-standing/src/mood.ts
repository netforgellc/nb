/** How full the music is: up at once with a streak, down one level at a time, long after it. */
export class Mood {
  level = 0;
  private wait = 0;
  constructor(private hold = 14) {}
  step(streak: number, dt: number) {
    const want = streak >= 12 ? 2 : streak >= 4 ? 1 : 0;
    if (want >= this.level) {
      this.level = want;
      this.wait = this.hold;
    } else if ((this.wait -= dt) <= 0) {
      this.level--;
      this.wait = this.hold;
    }
    return this.level;
  }
}
