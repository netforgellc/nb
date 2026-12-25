'use strict';
// ---- shared math helpers ----
const TAU = Math.PI * 2;
const Config = { W: 1280, H: 720, G: 900 }; // gravity px/s^2

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
const randi = (a, b) => Math.floor(rand(a, b + 1));
const smooth = (t) => t * t * (3 - 2 * t);
const pick = (arr) => arr[(Math.random() * arr.length) | 0];

function mulberry32(seed) {
  let x = seed >>> 0;
  return function () {
    x |= 0;
    x = (x + 0x6d2b79f5) | 0;
    let t = Math.imul(x ^ (x >>> 15), 1 | x);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 1-D fractal value noise over [0, width]; output roughly in [-1, 1]
function makeFbm(rng, width) {
  const octaves = [];
  let n = 32;
  for (let o = 0; o < 4; o++) {
    const g = new Float64Array(n + 1);
    for (let i = 0; i <= n; i++) g[i] = rng() * 2 - 1;
    octaves.push(g);
    n *= 2;
  }
  return function (x) {
    let sum = 0, amp = 1, tot = 0;
    for (let o = 0; o < octaves.length; o++) {
      const g = octaves[o], m = g.length - 1;
      const p = (x / width) * m;
      const i = Math.floor(p), f = p - i;
      const u = f * f * (3 - 2 * f);
      sum += lerp(g[i], g[i + 1], u) * amp;
      tot += amp;
      amp *= 0.5;
    }
    return sum / tot;
  };
}
