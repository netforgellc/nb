// Every console noise is synthesised, so there are no audio files to ship.
let ctx,
  out,
  muted = false,
  pressed = false,
  begin;
/** Settles once the sound runs, or at the first press if this computer has nothing to play it on. */
export const soundStarted = new Promise((ok) => (begin = ok));
try {
  muted = localStorage.getItem('nb-mute') === '1';
} catch {}
function ac() {
  if (!ctx) {
    ctx = new AudioContext();
    out = ctx.createGain();
    out.gain.value = muted ? 0 : 0.5;
    out.connect(ctx.destination);
    ctx.onstatechange = () => ctx.state === 'running' && begin();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

// Browsers keep a page silent until the first click, tap or key press, and no code can change that.
// So start the sound on the very first press, wherever it lands. A finger only counts once it lifts.
for (const type of ['pointerdown', 'pointerup', 'click', 'keydown'])
  globalThis.addEventListener?.(
    type,
    () => {
      // Keys like Shift and Escape do not count
      pressed ||= type !== 'keydown' || (navigator.userActivation?.hasBeenActive ?? true);
      ac();
      if (pressed) setTimeout(begin, 300);
    },
    true,
  );
/** Is the browser still keeping us silent? */
export const isWaiting = () => !!ctx && ctx.state !== 'running';
/** Try to start the sound without a press. Some browsers allow it. */
export const tryStart = () => void ac();
/** Noises made before the first press would pile up and all play at once later, so skip them. */
const silent = () => !pressed && ac().state !== 'running';

function noise(
  dur,
  { type = 'bandpass', f = 1200, f2 = f, q = 1, g = 0.3, at = 0, attack = 0.005 } = {},
) {
  if (silent()) return;
  const c = ac(),
    t = c.currentTime + at,
    n = Math.ceil(c.sampleRate * dur),
    b = c.createBuffer(1, n, c.sampleRate),
    d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  const s = c.createBufferSource(),
    fl = c.createBiquadFilter(),
    v = c.createGain();
  s.buffer = b;
  fl.type = type;
  fl.Q.value = q;
  fl.frequency.setValueAtTime(f, t);
  fl.frequency.exponentialRampToValueAtTime(f2, t + dur);
  v.gain.setValueAtTime(0.0001, t);
  v.gain.linearRampToValueAtTime(g, t + attack);
  v.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(fl).connect(v).connect(out);
  s.start(t);
  return s;
}
function tone(f, dur, { type = 'sine', f2 = f, g = 0.2, at = 0 } = {}) {
  if (silent()) return;
  const c = ac(),
    t = c.currentTime + at,
    o = c.createOscillator(),
    v = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  v.gain.setValueAtTime(g, t);
  v.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(v).connect(out);
  o.start(t);
  o.stop(t + dur);
}
export const sfx = {
  tick() {
    noise(0.02, { f: 3800, q: 2, g: 0.12 });
  },
  lift() {
    noise(0.07, { f: 1800, f2: 3200, g: 0.16 });
    tone(210, 0.05, { type: 'triangle', g: 0.08 });
  },
  drop() {
    noise(0.05, { f: 700, g: 0.3 });
    tone(130, 0.08, { type: 'triangle', f2: 80, g: 0.25 });
  },
  slide() {
    noise(0.26, { f: 900, f2: 2300, q: 0.8, g: 0.22, attack: 0.05 });
  },
  latch() {
    for (const at of [0, 0.055]) {
      noise(0.018, { f: 3000, q: 1.5, g: 0.3, at });
      tone(900, 0.03, { type: 'triangle', f2: 620, g: 0.05, at });
    }
  },
  clunk() {
    noise(0.04, { f: 2400, g: 0.5 });
    noise(0.09, { type: 'lowpass', f: 500, g: 0.7, at: 0.012 });
    tone(105, 0.16, { type: 'triangle', f2: 48, g: 0.6 });
    noise(0.025, { f: 3600, g: 0.25, at: 0.07 });
  },
  button() {
    noise(0.022, { f: 2600, g: 0.3 });
    tone(180, 0.03, { type: 'square', g: 0.05 });
  },
  lamp() {
    noise(0.015, { f: 4200, q: 1.5, g: 0.35 });
    noise(0.03, { f: 1500, g: 0.45, at: 0.03 });
    tone(240, 0.05, { type: 'triangle', f2: 140, g: 0.12, at: 0.03 });
  },
  power() {
    noise(0.03, { f: 1900, g: 0.45 });
    tone(60, 0.5, { f2: 52, g: 0.4, at: 0.03 });
    noise(0.5, { f: 5200, f2: 2200, q: 0.4, g: 0.13, at: 0.05 });
    tone(7800, 0.9, { f2: 9800, g: 0.012, at: 0.05 });
  },
  off() {
    noise(0.03, { f: 1700, g: 0.45 });
    tone(2400, 0.28, { f2: 60, g: 0.09 });
  },
  static(d = 0.35) {
    noise(d, { type: 'highpass', f: 1400, g: 0.09 });
  },
  chime() {
    [523.25, 783.99, 1046.5].forEach((f, i) => {
      tone(f, 0.5, { type: 'square', g: 0.055, at: i * 0.11 });
      tone(f / 2, 0.6, { type: 'triangle', g: 0.1, at: i * 0.11 });
    });
  },
  bad() {
    for (let i = 0; i < 9; i++)
      tone(90 + Math.random() * 900, 0.09, { type: 'square', g: 0.06, at: i * 0.075 });
  },
  blow() {
    noise(0.75, { f: 700, f2: 1500, q: 0.5, g: 0.55, attack: 0.12 });
  },
};
export const isMuted = () => muted;
export function toggleMute() {
  muted = !muted;
  try {
    localStorage.setItem('nb-mute', muted ? '1' : '0');
  } catch {}
  if (out) out.gain.value = muted ? 0 : 0.5;
  return muted;
}
