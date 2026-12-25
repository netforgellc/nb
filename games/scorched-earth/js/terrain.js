'use strict';
// Heightfield terrain: one surface y per column. Craters carve circles
// downward from the surface like the classic game.
class Terrain {
  constructor(W, H) {
    this.W = W;
    this.H = H;
    this.h = new Float32Array(W);
    this.floor = H - 6;
  }

  gen(seed) {
    const rng = mulberry32((seed >>> 0) ^ 0x51ab3d);
    const f = makeFbm(rng, this.W);
    const sk = 0.75 + rng() * 1.05;                 // jaggedness
    const topY = this.H * (0.16 + rng() * 0.09);    // highest possible ground
    const botY = this.H * (0.66 + rng() * 0.1);     // lowest possible ground
    const bowl = rng() < 0.5 ? 1 : rng() < 0.5 ? -1 : 0; // occasional valley / ridge bias
    const w = this.W;
    for (let x = 0; x < w; x++) {
      let v = Math.tanh(f(x) * sk * 1.15);
      let t = (v + 1) / 2;
      if (bowl !== 0) t = clamp(t + bowl * 0.16 * Math.sin((x / w) * Math.PI), 0, 1);
      this.h[x] = lerp(topY, botY, t);
    }
    // drop both edges to lowlands (classic look)
    const fade = Math.floor(w * 0.07);
    for (let x = 0; x < fade; x++) {
      const k = smooth(x / fade);
      this.h[x] = lerp(this.h[x], botY + 26, k);
      this.h[w - 1 - x] = lerp(this.h[w - 1 - x], botY + 26, k);
    }
    // light smoothing
    const src = this.h.slice();
    for (let x = 2; x < w - 2; x++) {
      this.h[x] = (src[x - 2] + src[x - 1] * 2 + src[x] * 2 + src[x + 1] * 2 + src[x + 2]) / 8;
    }
    for (let x = 0; x < w; x++) this.h[x] = clamp(Math.round(this.h[x]), 10, this.floor - 24);
    return this;
  }

  surfaceY(x) {
    const i = clamp(Math.round(x), 0, this.W - 1);
    return this.h[i];
  }

  // removes a circle of ground centered (cx, cy)
  carve(cx, cy, r) {
    if (r <= 0) return;
    const x0 = clamp(Math.floor(cx - r), 0, this.W - 1);
    const x1 = clamp(Math.ceil(cx + r), 0, this.W - 1);
    const r2 = r * r;
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx;
      const dy = Math.sqrt(Math.max(0, r2 - dx * dx));
      const bot = cy + dy;               // bottom edge of circle at this x
      if (bot > this.h[x]) this.h[x] = clamp(bot, 8, this.floor);
    }
  }

  // flattens ground in a radius band (used by napalm burn)
  burn(x, r) {
    const x0 = clamp(Math.floor(x - r), 1, this.W - 2);
    const x1 = clamp(Math.ceil(x + r), 1, this.W - 2);
    for (let i = x0; i <= x1; i++) {
      const target = Math.min(this.floor, this.h[i] + 2.2); // lower surface (larger y) = removal
      const diff = target - this.h[i];
      if (diff > 0) this.h[i] += Math.min(diff, 4);
    }
  }
}
