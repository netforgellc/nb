// Draws everything the TV shows when a game isn't: idle channel, static, boot logo, garbage.
export class Crt {
  constructor(canvas = document.createElement('canvas')) {
    this.canvas = canvas;
    canvas.width = 256;
    canvas.height = 192;
    this.c = canvas.getContext('2d');
    this.mode = 'off';
    this.t0 = 0;
    this.game = null;
    this.drawn = false;
    this.img = this.c.createImageData(256, 192);
    this.b = { x: 60, y: 60, dx: 0.5, dy: 0.35 };
  }
  set(mode, game = this.game) {
    this.mode = mode;
    this.game = game;
    this.t0 = performance.now();
    this.drawn = false;
  }
  /** Returns true when the picture changed. */
  draw(now = performance.now()) {
    const { c, mode } = this,
      t = (now - this.t0) / 1000;
    if ((mode === 'off' || mode === 'clear') && this.drawn) return false;
    if (now - (this.last || 0) < 32 && this.drawn) return false;
    this.last = now;
    this.drawn = true;
    c.globalAlpha = 1;
    if (mode === 'clear') {
      c.clearRect(0, 0, 256, 192);
      return true;
    }
    c.fillStyle = '#060807';
    c.fillRect(0, 0, 256, 192);
    if (mode !== 'off') this[mode](c, t);
    return true;
  }
  noise(c, amount = 1) {
    const d = this.img.data;
    for (let i = 0; i < d.length; i += 4) {
      const v = Math.random() * 215 * amount;
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v * 1.08;
      d[i + 3] = 255;
    }
    c.putImageData(this.img, 0, 0);
  }
  text(c, s, x, y, size, color, align = 'left') {
    c.font = `700 ${size}px "Martian Mono", monospace`;
    c.textAlign = align;
    c.fillStyle = color;
    c.fillText(s, x, y);
  }
  warm(c, t) {
    // tube warming up: a line, then a flash that opens out
    const h = t < 0.12 ? 2 : Math.min(192, 2 + ((t - 0.12) / 0.18) ** 2 * 192),
      w = Math.min(256, 20 + t * 2200);
    c.fillStyle = '#e9f4ff';
    c.fillRect(128 - w / 2, 96 - h / 2, w, h);
  }
  collapse(c, t) {
    const h = Math.max(1.5, 192 * (1 - t / 0.13)),
      w = t < 0.13 ? 256 : Math.max(0, 256 * (1 - (t - 0.13) / 0.2));
    c.fillStyle = '#e9f4ff';
    c.fillRect(128 - w / 2, 96 - h / 2, w, h);
  }
  static(c) {
    this.noise(c);
  }
  idle(c, t) {
    c.fillStyle = '#1b2a8c';
    c.fillRect(0, 0, 256, 192);
    const b = this.b;
    b.x += b.dx;
    b.y += b.dy;
    if (b.x < 8 || b.x > 256 - 128) b.dx *= -1;
    if (b.y < 34 || b.y > 166) b.dy *= -1;
    this.text(c, 'INSERT', b.x, b.y, 15, '#fff');
    this.text(c, 'CARTRIDGE', b.x, b.y + 17, 15, '#ffb62a');
    this.text(c, 'CH 03', 246, 20, 11, '#7dff8a', 'right');
    c.fillStyle = 'rgba(255,255,255,.07)';
    c.fillRect(0, ((t * 46) % 230) - 20, 256, 14);
  }
  bars(c, t) {
    ['#c9c9c9', '#c6c500', '#00c5c6', '#00c400', '#c500c3', '#c40000', '#0000c5'].forEach(
      (k, i) => {
        c.fillStyle = k;
        c.fillRect(i * 36.6, 0, 37, 192);
      },
    );
    c.fillStyle = '#101010';
    c.fillRect(66, 78, 124, 34);
    this.text(c, 'NB-TV', 128, 100, 16, '#fff', 'center');
    this.text(c, 'CH 04', 246, 20, 11, '#111', 'right');
  }
  snow(c) {
    this.noise(c, 0.85);
    this.text(c, 'CH 05', 246, 20, 11, '#7dff8a', 'right');
  }
  boot(c, t) {
    const g = this.game,
      k = Math.min(1, t / 0.45),
      y = 92 - (1 - k) ** 2 * 120;
    c.fillStyle = '#0c0e0b';
    c.fillRect(0, 0, 256, 192);
    c.font = '900 64px Archivo, sans-serif';
    c.textAlign = 'center';
    [
      ['#e4572e', 6],
      ['#45e0ff', 3],
      ['#ffb62a', 0],
    ].forEach(([col, o]) => {
      c.fillStyle = col;
      c.fillText('NB', 128, y + o * (2 - k));
    });
    if (t > 0.5)
      this.text(c, g ? g.name.join(' ').toUpperCase() : '', 128, 132, 11, '#fff', 'center');
    if (t > 0.65) this.text(c, g ? g.no : '', 128, 150, 9, g ? g.glow : '#fff', 'center');
  }
  garbage(c, t) {
    const seed = Math.floor(t * 7);
    const r = (n) => {
      const x = Math.sin(n * 91.7 + seed * (n % 5 === 0 ? 13 : 0)) * 43758.5;
      return x - Math.floor(x);
    };
    const p = ['#b4ff39', '#ff2ec4', '#0b0f1a', '#45e0ff', '#222', '#fff', '#4b1f7a'];
    for (let y = 0; y < 24; y++)
      for (let x = 0; x < 32; x++) {
        const n = y * 32 + (x >> 1),
          v = r(n);
        c.fillStyle = p[Math.floor(v * 7)];
        c.fillRect(x * 8, y * 8, 8, 8);
        if (v > 0.5) {
          c.fillStyle = p[Math.floor(r(n + 7) * 7)];
          c.fillRect(x * 8 + 2, y * 8 + (n % 3) * 2, 4, 3);
        }
      }
  }
}
