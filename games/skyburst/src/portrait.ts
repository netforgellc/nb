// A picture of what a firework looks like in the sky, for the catalog. It is worked out with the same sums as the real
// thing, so the picture and the launch agree.
import { SPARK_DRAG, toJets, toRocket, toShots, type Piece } from './pieces';
import { toShell } from './recipe';
import { fly, pathAt, random, type StarLayer, type Vec } from './sim';

type Pen = CanvasRenderingContext2D;
interface Mark {
  /** The trail, oldest first. The last point is the star itself. In metres, y up. */
  path: [number, number][];
  color: string;
  /** Star size in metres, and how bright, 0 to 1. */
  size: number;
  glow: number;
  kind: 'dot' | 'flash' | 'line';
}
const flat = (p: Vec): [number, number] => [p[0], p[1]];
function mix(a: number, b: number, k: number): string {
  const at = (s: number) => Math.round(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k);
  return `rgb(${at(16)},${at(8)},${at(0)})`;
}
function starsOf(layer: StarLayer, velocities: Vec[], from: Vec, age: number, rnd: () => number): Mark[] {
  const t = Math.min(age, layer.burn * 0.92);
  const each = layer.spots ? 1 : Math.max(1, Math.ceil(velocities.length / 150));
  const bits = layer.trail ? 7 : 1;
  return velocities
    .filter((_, i) => i % each === 0)
    .flatMap((v, i): Mark[] => {
      const own = layer.spots?.[i]?.[2] ?? layer.color;
      const path = Array.from({ length: bits }, (_, i) => flat(pathAt(from, v, layer.drag, Math.max(0, t - layer.trail * 0.8 * (1 - (i + 1) / bits)))));
      const color = mix(own, layer.colorTo ?? own, Math.min(1, Math.max(0, (t / layer.burn - 0.3) * 2)));
      const lit = age > layer.burn ? 0.25 : 1;
      const star: Mark = { path, color, size: layer.size, glow: layer.strobe && rnd() > 0.45 ? lit * 0.2 : lit, kind: layer.strobe ? 'flash' : 'dot' };
      if (!layer.crackle) return [star];
      const end = path[path.length - 1];
      return [star, ...[0, 1, 2].map((): Mark => ({ path: [[end[0] + (rnd() - 0.5) * 7, end[1] + (rnd() - 0.5) * 7]], color: '#ffe2a0', size: 0.4, glow: 0.9, kind: 'flash' }))];
    });
}
/** Everything there is to draw, as lines and dots in metres. */
export function marksOf(p: Piece): Mark[] {
  const rnd = random(9);
  const line = (path: [number, number][], color: number, size: number, glow = 0.5): Mark => ({ path, color: mix(color, color, 0), size, glow, kind: 'line' });
  if (p.type === 'fountain') {
    return toJets(p).flatMap((j, n) =>
      Array.from({ length: 70 }, () => {
        const a = (rnd() - 0.5) * 2 * j.spread * 1.5;
        const speed = j.speed * (0.7 + rnd() * 0.35);
        const t = j.life * (0.25 + rnd() * 0.6);
        const v: Vec = [Math.sin(a) * speed, Math.cos(a) * speed, 0];
        const path = [0.22, 0.14, 0.07, 0].map((back) => flat(pathAt([0, 0, 0], v, SPARK_DRAG, Math.max(0, t - back))));
        const star = j.stars >= 0 && rnd() < 0.12;
        const color = star ? j.stars : j.color;
        return { path, color: mix(color, star ? color : j.colorTo, t / j.life), size: star ? 0.16 : 0.05 + 0.01 * n, glow: star ? 1 : 0.7, kind: j.effect === 'plain' || star ? 'dot' : 'flash' } as Mark;
      }),
    );
  }
  if (p.type === 'candle' || p.type === 'cake') {
    const shots = toShots(p);
    return shots.flatMap((s, i) => {
      const d = s.design;
      // Real candles sway a little too
      const side = p.type === 'candle' ? Math.sin(i * 2.4) * 0.09 : s.side;
      const v: Vec = [Math.sin(side) * d.lift, Math.cos(side) * d.lift, 0];
      // A candle fires one at a time, so show them following each other up. A cake has them all at the top.
      const k = p.type === 'candle' ? 1 - (i / Math.max(1, shots.length)) * 0.8 : 1 - (s.from % 2) * 0.16;
      const t = d.fuse * k;
      const tail = d.tail;
      const at = (b: number) => pathAt([s.off, 0, 0], v, 0.35, Math.max(0, b));
      const long = (0.12 + (tail?.trail ?? 0) * 0.45) * (p.type === 'candle' ? 1.7 : 1);
      const out: Mark[] = tail ? [{ path: [1, 0.66, 0.33, 0].map((b) => flat(at(t - long * b))), color: mix(tail.color, tail.colorTo ?? tail.color, 0.3), size: tail.size * 0.55, glow: 0.9, kind: tail.strobe ? 'flash' : 'dot' }] : [];
      if (k < 0.75) return out;
      const f = fly({ ...d, fuse: 0.01, lift: 0 }, at(t), [0, 1, 0], i);
      return [...out, ...f.bursts.flatMap((b) => b.layers.flatMap(({ layer, velocities }) => starsOf({ ...layer, trail: 0, size: layer.size * 0.7 }, layer.spots ? velocities : velocities.filter((_, n) => n % 3 === 0), b.at, layer.burn * 0.4, rnd)))];
    });
  }
  const d = p.type === 'rocket' ? toRocket(p) : toShell(p);
  const f = fly({ ...d, motor: undefined }, [0, 0, 0], [0, 1, 0], 5);
  const last = f.bursts[f.bursts.length - 1];
  const tail = d.tail?.color ?? 0x5a4030;
  const wobble = d.motor?.wobble ?? 0;
  if (!last) {
    // It never opens: up, over, and down
    const path = Array.from({ length: 24 }, (_, i): [number, number] => [i * 1.6, 60 * (1 - ((i - 10) / 10) ** 2)]);
    return [line(path, tail, 0.7), { path: [path[23]], color: '#c98a4a', size: 1.6, glow: 1, kind: 'dot' }];
  }
  const first = f.bursts[0];
  const now = last.time + Math.max(0.35, ...last.layers.map((l) => l.layer.burn * 0.55));
  const [x, y] = first.at;
  const rise = Array.from({ length: 30 }, (_, i): [number, number] => [x + Math.sin(i * 1.1) * wobble * 5 * (i / 29), y - 46 * (1 - i / 29)]);
  const out: Mark[] = [line(rise, tail, d.tail ? d.tail.size : 0.25, d.tail ? 0.5 : 0.15)];
  if (!d.layers.length && !d.inserts.length) out.push({ path: [[x, y]], color: '#fff4d8', size: 9, glow: 1, kind: 'dot' });
  for (const b of f.bursts) for (const { layer, velocities } of b.layers) out.push(...starsOf(layer, velocities, b.at, now - b.time, rnd));
  return out;
}

const kept = new Map<string, HTMLCanvasElement>();
/** The picture itself, `s` pixels wide and tall. Drawn once, then kept. */
export function portrait(p: Piece, s: number): HTMLCanvasElement {
  const key = s + JSON.stringify({ ...p, id: '', name: '', wrap: 0 });
  const old = kept.get(key);
  if (old) return old;
  if (kept.size > 80) kept.clear();
  const c = document.createElement('canvas');
  c.width = c.height = s;
  kept.set(key, c);
  const g: Pen = c.getContext('2d')!;
  const sky = g.createLinearGradient(0, 0, 0, s);
  sky.addColorStop(0, '#070a18');
  sky.addColorStop(1, '#1a1c38');
  g.fillStyle = sky;
  g.fillRect(0, 0, s, s);
  const marks = marksOf(p);
  // Everything has to fit, trails included. The rising tail may run off the bottom.
  const heads = marks.flatMap((m) => (m.kind === 'line' ? m.path.slice(-1) : [m.path[0], m.path[m.path.length - 1]]));
  if (!heads.length) return c;
  const ground = p.type !== 'shell' && p.type !== 'rocket';
  const xs = heads.map((q) => Math.abs(q[0]));
  const ys = heads.map((q) => q[1]);
  const [lo, hi] = [ground ? 0 : Math.min(...ys), Math.max(...ys)];
  const wide = Math.max(...xs) * 2;
  // Leave room at the bottom of a sky burst for the tail coming up
  const k = Math.min((s * 0.86) / Math.max(wide, 1), (s * (ground ? 0.88 : 0.78)) / Math.max(hi - lo, 1), ground ? s : s / 26);
  const X = (x: number) => s / 2 + x * k;
  const Y = (y: number) => (ground ? s * 0.95 - y * k : s * 0.45 - (y - (lo + hi) / 2) * k);
  const px = s / 150;
  g.globalCompositeOperation = 'lighter';
  g.lineCap = g.lineJoin = 'round';
  for (const m of marks) {
    const r = Math.max(px * (p.type === 'candle' ? (m.path.length > 1 ? 3.4 : 1.6) : 0.75), Math.min(m.size * k * (ground ? 0.5 : 0.62), px * (m.size > 5 ? 26 : 3.4)));
    g.strokeStyle = g.fillStyle = m.color;
    for (let i = 1; i < m.path.length; i++) {
      g.globalAlpha = m.glow * (m.kind === 'line' ? (i / m.path.length) ** 2 : (0.55 * i) / m.path.length);
      g.lineWidth = m.kind === 'line' ? Math.min(px * 2.4, Math.max(px * 0.8, m.size * px * 1.6)) : r * 1.1;
      g.beginPath();
      g.moveTo(X(m.path[i - 1][0]), Y(m.path[i - 1][1]));
      g.lineTo(X(m.path[i][0]), Y(m.path[i][1]));
      g.stroke();
    }
    if (m.kind === 'line') continue;
    const [x, y] = m.path[m.path.length - 1].map((v, i) => (i ? Y(v) : X(v)));
    const dot = (size: number, a: number) => {
      g.globalAlpha = a * m.glow;
      g.beginPath();
      g.arc(x, y, size, 0, 7);
      g.fill();
    };
    dot(r * 2.4, 0.16);
    dot(r, 1);
    if (m.kind === 'flash' && m.glow > 0.5) {
      g.globalAlpha = 0.8;
      g.lineWidth = px * 0.6;
      g.beginPath();
      g.moveTo(x - r * 2.6, y);
      g.lineTo(x + r * 2.6, y);
      g.moveTo(x, y - r * 2.6);
      g.lineTo(x, y + r * 2.6);
      g.stroke();
    }
  }
  return c;
}
