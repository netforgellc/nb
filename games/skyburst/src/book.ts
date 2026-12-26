// What is written in the discovery book, and the little pictures in it.
import { COLORS, KNOWN, type Known } from './recipe';
import { BOOK_GIFTS } from './orders';
import type { Shelf } from './shelf';
import { random } from './sim';

type Pen = CanvasRenderingContext2D;
const SAYS: Record<Known, string> = {
  peony: 'A round ball of stars. The one everybody draws.',
  chrysanthemum: 'A peony with tails. Hard to spell, easy to love.',
  willow: 'Hangs in the sky, then droops like it is tired.',
  palm: 'A few fat arms. Coconuts not included.',
  ring: 'All the stars went the same way for once.',
  heart: 'Works best if they can see it the right way up.',
  spiral: 'What happens when stars queue politely.',
  pistil: 'A small ball in a big ball. Fancy.',
  strobe: 'Blink and you will miss half of it.',
  crackle: 'Breakfast cereal, but very high up.',
  change: 'Starts as one color, thinks again.',
  multi: 'Fireworks inside a firework.',
  salute: 'No stars. Only noise. Gus has one framed.',
  fountain: 'Stays put and shows off.',
  glitter: 'Gets everywhere. You will find it in June.',
  candle: 'Polite. One at a time. Fallen ones are not.',
  comet: 'One star with a very long scarf.',
  rainbow: 'Could not choose, so did not.',
  cake: 'Lots of tubes, one fuse, no icing.',
  rocket: 'A shell with a stick and ambition.',
  corkscrew: 'The stick was too short. Everybody saw.',
  hand: 'Every star put there on purpose. Mostly.',
};
const ALL = Object.keys(KNOWN).length;
export const TITLE = 'The Big Book of Booms';
/** Page 0 is the title page. `per` is how many effects go on each page after that. */
export const pagesFor = (per: number) => 1 + Math.ceil(ALL / per);

const css = (c: number) => '#' + COLORS[c].hex.toString(16).padStart(6, '0');
/** A little night sky with the effect in it, `s` wide and tall. */
function sketch(g: Pen, k: Known, s: number, colors: number[]): void {
  const rnd = random([...k].reduce((n, c) => n * 31 + c.charCodeAt(0), 7) >>> 0);
  const [a, b = 2] = colors.length ? colors : [2, 0];
  g.save();
  g.beginPath();
  g.roundRect(0, 0, s, s, s * 0.09);
  g.clip();
  g.fillStyle = '#111830';
  g.fillRect(0, 0, s, s);
  g.scale(s / 100, s / 100);
  g.lineCap = 'round';
  const dot = (x: number, y: number, r = 2.2, c = a) => {
    g.fillStyle = css(c);
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
  };
  const curve = (x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, w = 1.6, c = a) => {
    g.strokeStyle = css(c);
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(x0, y0);
    g.quadraticCurveTo(x1, y1, x2, y2);
    g.stroke();
  };
  /** Points on a ball, seen flat. */
  const ball = (n: number, r: number, f: (x: number, y: number, i: number) => void, x = 50, y = 46) => {
    for (let i = 0; i < n; i++) {
      const t = i * 2.39996;
      const d = r * Math.sqrt((i + 0.5) / n) ** 0.7;
      f(x + Math.cos(t) * d, y + Math.sin(t) * d, i);
    }
  };
  const spray = (n: number, high: number, w: number) => {
    for (let i = 0; i < n; i++) {
      const x = (rnd() - 0.5) * 2;
      curve(50, 88, 50 + x * w * 0.6, 88 - high * (1 - x * x * 0.4), 50 + x * w, 88 - high * (0.75 - Math.abs(x) * 0.7), 1.1, i % 3 ? a : b);
    }
  };
  const picture: Record<Known, () => void> = {
    peony: () => ball(60, 36, (x, y) => dot(x, y)),
    chrysanthemum: () => ball(44, 38, (x, y) => (curve(50 + (x - 50) * 0.45, 46 + (y - 46) * 0.45, x, y, x, y, 1.2), dot(x, y, 1.8))),
    willow: () => Array.from({ length: 15 }, (_, i) => (i / 14) * 2 - 1).forEach((x) => curve(50, 34, 50 + x * 34, 14 + x * x * 22, 50 + x * 42, 70 + (1 - x * x) * 18, 1.5)),
    palm: () => [-1, -0.62, -0.25, 0.25, 0.62, 1].forEach((x) => (curve(50, 40, 50 + x * 30, 10 + x * x * 18, 50 + x * 40, 48 + (1 - Math.abs(x)) * 8, 4), curve(50, 92, 49, 66, 50, 40, 2.4, 2))),
    ring: () => Array.from({ length: 26 }, (_, i) => (i / 26) * 6.283).forEach((t) => dot(50 + Math.cos(t) * 38, 48 + Math.sin(t) * 16 - Math.cos(t) * 10, 2.6)),
    heart: () => Array.from({ length: 30 }, (_, i) => (i / 30) * 6.283).forEach((t) => dot(50 + 34 * Math.sin(t) ** 3, 46 - 2.1 * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)), 2.5)),
    spiral: () => Array.from({ length: 40 }, (_, i) => i).forEach((i) => dot(50 + Math.cos(i * 0.36) * (3 + i * 0.95), 48 + Math.sin(i * 0.36) * (3 + i * 0.95), 1.3 + i * 0.035)),
    pistil: () => (ball(54, 38, (x, y) => Math.hypot(x - 50, y - 46) > 20 && dot(x, y)), ball(16, 13, (x, y) => dot(x, y, 2.2, b))),
    strobe: () => ball(30, 38, (x, y, i) => (i % 3 ? dot(x, y, 1, 9) : (curve(x - 5, y, x, y, x + 5, y, 1.4, 9), curve(x, y - 5, x, y, x, y + 5, 1.4, 9)))),
    crackle: () => ball(26, 38, (x, y) => [0.4, 1.5, 2.6].forEach((t) => curve(x - Math.cos(t) * 4, y - Math.sin(t) * 4, x, y, x + Math.cos(t) * 4, y + Math.sin(t) * 4, 1, 2))),
    change: () => ball(64, 38, (x, y) => dot(x, y, 2.3, x + y > 96 ? b : a)),
    multi: () => [[28, 34], [72, 30], [52, 66]].forEach(([x, y], i) => ball(24, 18, (u, v) => dot(u, v, 1.7, i % 2 ? b : a), x, y)),
    salute: () => (dot(50, 48, 30, 9), dot(50, 48, 19, 3), Array.from({ length: 12 }, (_, i) => i * 0.5236).forEach((t) => curve(50 + Math.cos(t) * 33, 48 + Math.sin(t) * 33, 50, 48, 50 + Math.cos(t) * 44, 48 + Math.sin(t) * 44, 2.5, 9))),
    fountain: () => spray(34, 78, 34),
    glitter: () => (spray(14, 74, 34), Array.from({ length: 34 }, () => dot(14 + rnd() * 72, 20 + rnd() * 62, 0.8 + rnd() * 1.2, 9))),
    candle: () => (curve(50, 96, 50, 80, 50, 74, 9, 0), [62, 44, 28, 14].forEach((y, i) => dot(50 + Math.sin(i * 2) * 5, y, 4.6, colors[i % colors.length] ?? a))),
    comet: () => (curve(22, 90, 34, 40, 70, 20, 5), curve(22, 90, 36, 38, 72, 20, 2, 9), dot(72, 20, 6, 9)),
    rainbow: () => ball(60, 38, (x, y, i) => dot(x, y, 2.4, [0, 1, 3, 4, 6, 7][i % 6])),
    cake: () => ((g.fillStyle = '#b3261e'), g.fillRect(34, 78, 32, 18), [-2, -1, 0, 1, 2].forEach((x, i) => (curve(50 + x * 5, 78, 50 + x * 9, 50, 50 + x * 18, 26 + x * x * 3, 2, i % 2 ? b : a), dot(50 + x * 18, 26 + x * x * 3, 4, i % 2 ? b : a)))),
    rocket: () => (curve(44, 98, 48, 70, 56, 40, 4, 2), curve(56, 40, 58, 32, 60, 26, 8, 0), curve(50, 66, 54, 50, 56, 40, 1.6, 9), dot(62, 19, 4, 0)),
    corkscrew: () => ((g.strokeStyle = css(a)), (g.lineWidth = 2.6), g.beginPath(), Array.from({ length: 90 }, (_, i) => i / 89).forEach((t) => g.lineTo(18 + t * 60 + Math.cos(t * 26) * 11, 92 - t * 70 + Math.sin(t * 26) * 7)), g.stroke()),
    hand: () => (Array.from({ length: 28 }, (_, i) => (i / 28) * 6.283).forEach((t) => dot(50 + Math.cos(t) * 37, 48 + Math.sin(t) * 37, 2.5)), dot(37, 37, 4, b), dot(63, 37, 4, b), Array.from({ length: 9 }, (_, i) => 0.45 + i * 0.28).forEach((t) => dot(50 + Math.cos(t) * 21, 49 + Math.sin(t) * 20, 2.5, b))),
  };
  picture[k]();
  g.restore();
}

/** Break text into lines that fit. Returns how far down it got. */
export function flow(g: Pen, text: string, x: number, y: number, room: number, gap: number): number {
  let line = '';
  for (const word of text.split(' ')) {
    if (line && g.measureText(`${line} ${word}`).width > room) {
      g.fillText(line, x, y);
      y += gap;
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  g.fillText(line, x, y);
  return y + gap;
}

/** Draw one page into the space from 0, 0 to w, h. */
export function page(g: Pen, n: number, w: number, h: number, shelf: Shelf, per: number): void {
  const ink = '#3a2413';
  const edge = w * 0.07;
  const found = [...shelf.found];
  g.fillStyle = ink;
  g.textBaseline = 'alphabetic';
  if (n === 0) {
    g.textAlign = 'center';
    // Sized to fit the height too, because pages are wider on small phones
    const u = Math.min(w, h * 0.72);
    g.font = `800 ${u * 0.115}px Georgia, serif`;
    let y = flow(g, TITLE, w / 2, h * 0.17, w * 0.8, u * 0.125);
    g.font = `italic ${u * 0.052}px Georgia, serif`;
    y = flow(g, 'What went up, and how it went', w / 2, y - u * 0.03, w * 0.8, u * 0.065);
    g.font = `800 ${u * 0.2}px Georgia, serif`;
    g.fillStyle = '#a3211b';
    g.fillText(`${found.length} of ${ALL}`, w / 2, y + u * 0.23);
    g.fillStyle = ink;
    g.font = `${u * 0.056}px Georgia, serif`;
    const left = ALL - found.length;
    y = flow(g, left ? `${left} still out there, waiting to be found by accident.` : 'That is all of them. Every single one.', w / 2, y + u * 0.35, w * 0.8, u * 0.07);
    const next = BOOK_GIFTS.find((b) => b.at > found.length);
    if (next) flow(g, `A new wrapper when you reach ${next.at}.`, w / 2, y + u * 0.05, w * 0.8, u * 0.07);
    return;
  }
  const row = h / per;
  const s = Math.min(row * 0.8, w * 0.29);
  for (let i = 0; i < per; i++) {
    const at = (n - 1) * per + i;
    if (at >= ALL) break;
    const k = found[at];
    const y = i * row;
    g.save();
    g.translate(edge, y + (row - s) / 2);
    const x = s + w * 0.045;
    const room = w - edge * 2 - x;
    g.textAlign = 'left';
    if (k) {
      const first = shelf.firsts[k];
      sketch(g, k, s, first?.colors ?? []);
      const size = Math.min(w * 0.06, s * 0.235);
      g.fillStyle = ink;
      g.font = `800 ${size}px Georgia, serif`;
      g.fillText(KNOWN[k], x, size * 0.95, room);
      g.font = `${size * 0.76}px Georgia, serif`;
      const end = flow(g, SAYS[k], x, size * 1.95, room, size * 0.9);
      if (first && end < (row + s) / 2 - size * 0.1) {
        g.fillStyle = '#a3211b';
        g.font = `italic ${size * 0.7}px Georgia, serif`;
        g.fillText(`First: ${first.name}`, x, end + size * 0.05, room);
      }
    } else {
      g.strokeStyle = '#8a6a3c';
      g.lineWidth = Math.max(1, w * 0.005);
      g.setLineDash([w * 0.02, w * 0.016]);
      g.beginPath();
      g.roundRect(0, 0, s, s, s * 0.09);
      g.stroke();
      g.fillStyle = '#8a6a3c99';
      g.textAlign = 'center';
      g.font = `800 ${s * 0.5}px Georgia, serif`;
      g.fillText('?', s / 2, s * 0.68);
    }
    g.restore();
  }
}
/** The same page in words, for people who can't see it. */
export function inWords(n: number, shelf: Shelf, per: number): string {
  const found = [...shelf.found];
  if (n === 0) return `${TITLE}. ${found.length} of ${ALL} found.`;
  const list = found.slice((n - 1) * per, n * per).map((k) => `${KNOWN[k]}: ${SAYS[k]}`);
  return `Page ${n}. ${list.join(' ') || 'Nothing here yet.'}`;
}
