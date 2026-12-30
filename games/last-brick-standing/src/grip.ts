// Keeps the mouse inside the game while you play, so that it can't wander off to another screen.
export class Grip {
  /** Where the mouse is. While it is locked, events don't say: they only tell how far it moved. */
  x = 0;
  y = 0;
  /** Off when the player doesn't want this. */
  keep = true;
  /** Off here: you don't see the mouse, so it could be on the pause button without you knowing. Clicks are for the ball. */
  private readonly presses = false;
  private wanted = false;
  /** Esc is down. The browser would let go again at once, so locking waits for the key to come up. */
  private esc = false;
  private lostAt = -1e9;
  private touch = matchMedia('(pointer: coarse)').matches;
  private lit: HTMLElement | null = null;

  /** `lost` is called when the browser lets go without being asked: Esc, or another window. */
  constructor(
    private readonly el: HTMLElement,
    lost: () => void,
  ) {
    // All of these run before the game's own listeners
    addEventListener(
      'pointerdown',
      (e) => {
        this.touch = e.pointerType === 'touch';
        this.esc = false;
        if (e.pointerType !== 'mouse') return;
        if (!this.locked) {
          [this.x, this.y] = [e.clientX, e.clientY];
          if (e.target === this.el || this.el.contains(e.target as Node)) this.grab();
          return;
        }
        // A locked mouse presses nothing but the game, so pass it on to the button under it
        const button = this.under();
        if (!button) return;
        e.stopImmediatePropagation();
        e.preventDefault();
        button.click();
      },
      true,
    );
    // Not `mousemove`: Firefox sends none while a button is held, if the game cancels the press
    addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerType !== 'mouse') return;
        if (!this.locked) {
          [this.x, this.y] = [e.clientX, e.clientY];
          return;
        }
        this.x = Math.min(innerWidth - 1, Math.max(0, this.x + e.movementX));
        this.y = Math.min(innerHeight - 1, Math.max(0, this.y + e.movementY));
        this.light(this.under());
      },
      true,
    );
    document.addEventListener('pointerlockchange', () => {
      this.light(null);
      if (this.locked) {
        // It can arrive after the game has already paused again
        if (!this.wanted) document.exitPointerLock();
      } else if (this.wanted) {
        this.lostAt = performance.now();
        lost();
      }
    });
    addEventListener(
      'keydown',
      (e) => {
        this.esc = e.code === 'Escape' && e.isTrusted;
        // Some browsers let go of the mouse on Esc and then report the key too. That is one press, not two
        if (this.esc && performance.now() - this.lostAt < 300) e.stopImmediatePropagation();
      },
      true,
    );
    addEventListener(
      'keyup',
      (e) => {
        if (e.code !== 'Escape' || !this.esc) return;
        setTimeout(() => {
          this.esc = false;
          this.grab();
        }, 120);
      },
      true,
    );
  }

  get locked(): boolean {
    return document.pointerLockElement === this.el;
  }

  /** Call every frame: is the game being played, or is a menu open that needs the mouse? */
  want(on: boolean): void {
    if (on === this.wanted) return;
    this.wanted = on;
    if (on) this.grab();
    else if (this.locked) document.exitPointerLock();
  }

  /** Turns it on or off in the settings. */
  set(on: boolean): void {
    this.keep = on;
    if (!on && this.locked) document.exitPointerLock();
  }

  private grab(): void {
    if (!this.keep || !this.wanted || this.esc || this.touch || this.locked) return;
    // Browsers refuse for about a second after Esc. Then the next click in the game does it
    const p = this.el.requestPointerLock?.() as Promise<void> | undefined;
    p?.catch?.(() => undefined);
  }

  private under(): HTMLElement | null {
    if (!this.presses) return null;
    return document.elementFromPoint(this.x, this.y)?.closest('button') ?? null;
  }

  private light(button: HTMLElement | null): void {
    if (button === this.lit) return;
    this.lit?.classList.remove('lit');
    button?.classList.add('lit');
    this.lit = button;
  }
}
