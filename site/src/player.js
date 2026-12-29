// Runs a game inside the console's screen and wires buttons to the keys that game already uses.
const KEY = { Space: ' ', Tab: 'Tab', Enter: 'Enter', Escape: 'Escape', ShiftLeft: 'Shift' };
const keyOf = (code) => KEY[code] ?? (code.startsWith('Key') ? code.slice(3).toLowerCase() : code);
const DPAD = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };
const CODE_TO_BTN = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  Enter: 'start',
  Escape: 'start',
};
/** A game's address. The phone app (app/) has no server to turn a folder into its index.html. */
const page = (game) => `/${game.slug}/${globalThis.nbApp ? 'index.html' : ''}`;
/** False when the browser blocked the frame (X-Frame-Options / frame-ancestors). */
function canReach(frame) {
  try {
    return !!frame.contentDocument && frame.contentWindow.location.href !== 'about:blank';
  } catch {
    return false;
  }
}
export class Player {
  /** @param mount element that receives the iframe  @param onButton (name, isDown) for animating the pad */
  constructor(mount, onButton = () => {}) {
    this.mount = mount;
    this.onButton = onButton;
    this.frame = null;
    this.held = new Set();
    /** Called when a full-window game asks to go back to the console. */
    this.onExit = () => {};
    addEventListener('message', (e) => {
      // Only our own pages have our origin. Don't compare e.source with the frame too: in the iPhone app on
      // iOS 27 they differ even for the game on screen, and its exit button did nothing.
      if (e.origin === location.origin && this.frame && e.data === 'nb:exit') this.onExit();
    });
    this.pad();
  }
  load(game) {
    this.unload();
    this.game = game;
    const f = document.createElement('iframe');
    f.title = game.name.join(' ');
    f.allow = 'autoplay; fullscreen; gamepad';
    f.src = page(game);
    this.frame = f;
    return new Promise((res) => {
      f.addEventListener(
        'load',
        () => {
          if (this.frame !== f) return;
          if (!canReach(f)) return this.openPage(game);
          const w = f.contentWindow,
            see = (down) => (e) => {
              const b = this.buttonFor(e.code);
              if (b) this.onButton(b, down);
            };
          w.addEventListener('keydown', see(true), true);
          w.addEventListener('keyup', see(false), true);
          res();
        },
        { once: true },
      );
      this.mount.prepend(f);
    });
  }
  /** The server refused to show the game inside this page, so go to the game's own page instead. */
  openPage(game) {
    // Drop the #game from the address first, or the Back button would launch it again.
    history.replaceState(null, '', location.pathname + location.search);
    location.assign(page(game));
  }
  buttonFor(code) {
    const k = this.game?.keys ?? {};
    for (const b of ['a', 'b', 'l', 'r']) if (k[b] === code) return b;
    return CODE_TO_BTN[code];
  }
  unload() {
    this.frame?.remove();
    this.frame = null;
    this.held.clear();
  }
  focus() {
    this.frame?.focus();
    this.frame?.contentWindow?.focus();
  }
  send(code, down) {
    const w = this.frame?.contentWindow;
    if (!w) return;
    const el = w.document.activeElement ?? w.document.body;
    el.dispatchEvent(
      new w.KeyboardEvent(down ? 'keydown' : 'keyup', {
        code,
        key: keyOf(code),
        bubbles: true,
        cancelable: true,
      }),
    );
  }
  /** The game's own visible Play / Start / Again button, if a menu is up. */
  menuButton() {
    const d = this.frame?.contentDocument;
    if (!d) return null;
    return [...d.querySelectorAll('button')].find(
      (b) =>
        !b.disabled &&
        b.getClientRects().length &&
        /^\W*(play|start|resume|again|retry|restart)/i.test(b.innerText.trim()),
    );
  }
  press(btn, down) {
    if (!this.frame) return;
    if (DPAD[btn]) return this.send(DPAD[btn], down);
    if (btn === 'start' || btn === 'a') {
      if (down) {
        const b = this.menuButton();
        if (b) {
          b.click();
          this.focus();
          return;
        }
      }
      if (btn === 'start') {
        const c = this.game.start ?? this.game.pause;
        return c && this.send(c, down);
      }
    }
    const code = this.game.keys[btn];
    if (code) this.send(code, down);
  }
  /** Real USB / Bluetooth controllers drive the same buttons. */
  pad() {
    const map = {
        0: 'a',
        1: 'b',
        4: 'l',
        5: 'r',
        9: 'start',
        12: 'up',
        13: 'down',
        14: 'left',
        15: 'right',
      },
      was = {};
    const poll = () => {
      requestAnimationFrame(poll);
      const p = navigator.getGamepads?.().find?.((x) => x);
      if (!p || !this.frame) return;
      const now = {};
      for (const i in map) now[map[i]] = !!p.buttons[i]?.pressed;
      const [x = 0, y = 0] = p.axes;
      now.left ||= x < -0.5;
      now.right ||= x > 0.5;
      now.up ||= y < -0.5;
      now.down ||= y > 0.5;
      for (const b in now)
        if (now[b] !== !!was[b]) {
          was[b] = now[b];
          this.press(b, now[b]);
          this.onButton(b, now[b]);
        }
    };
    poll();
  }
}
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const calm = matchMedia('(prefers-reduced-motion: reduce)');

// "Dusty" cartridges stay clean for the rest of the visit once they've been blown on.
export const isDusty = (g) => {
  try {
    return !!g.dusty && !sessionStorage.getItem('nb-clean-' + g.slug);
  } catch {
    return !!g.dusty;
  }
};
export const markClean = (g) => {
  try {
    sessionStorage.setItem('nb-clean-' + g.slug, '1');
  } catch {}
};
