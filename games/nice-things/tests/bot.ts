// Scripted players, for measuring the rules. They see what a person sees, and take time to decide.
import { HIGH_Y, TOUGH } from '../src/room';
import { Yard } from '../src/yard';
import { IDLE, Sim, STEP, type Input, type Piece } from '../src/sim';

export interface Style {
  /** Moves this player uses. */
  kick: boolean; toss: boolean; charge: boolean;
  /** Seconds of thought before each move, and how far off the aim is, in radians. */
  slow: number; sloppy: number;
}
export const SHARP: Style = { kick: true, toss: true, charge: true, slow: 0.4, sloppy: 0.05 };
export const CLUMSY: Style = { kick: true, toss: true, charge: true, slow: 1.2, sloppy: 0.25 };

export function play(sim: Sim, style: Style, limit = 420, finish = true): { readyAt: number; end: number } {
  let r = 12345 + Math.round(sim.pieces[0]!.slip * 1e6);
  const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
  let readyAt = 0, wait = 0, plan: { do: 'charge' | 'kick' | 'toss' | 'walk'; a: number; t: number } | null = null;
  while (!sim.over && sim.time < limit) {
    if (sim.ready && !readyAt) { readyAt = sim.time; if (!finish) break; }
    const b = sim.bull;
    let input: Input = IDLE;
    if (wait > 0) wait -= STEP;
    else if (b.mode === 'walk' || b.mode === 'wind') {
      if (!plan) {
        plan = think(sim, style, rnd);
        plan.a += (rnd() - 0.5) * 2 * style.sloppy;
      }
      plan.t -= STEP;
      const [x, z] = [Math.cos(plan.a), Math.sin(plan.a)];
      if (plan.do === 'walk') input = { ...IDLE, x, z };
      else if (plan.do === 'charge') input = { ...IDLE, aim: { x, z }, charge: plan.t > 0 };
      else if (plan.t > 0) { const k = plan.do === 'kick' ? -1 : 1; input = { ...IDLE, x: x * 0.2 * k, z: z * 0.2 * k }; }
      else input = { ...IDLE, [plan.do]: true };
      if (plan.t <= 0) { if (plan.do !== 'walk') wait = style.slow * (0.6 + rnd() * 0.8) + 0.05; plan = null; }
    }
    sim.step(input);
    sim.events.length = 0;
  }
  return { readyAt, end: sim.time };
}

function think(sim: Sim, style: Style, rnd: () => number): { do: 'charge' | 'kick' | 'toss' | 'walk'; a: number; t: number } {
  const b = sim.bull;
  const to = (p: { x: number; z: number }) => Math.atan2(p.z - b.z, p.x - b.x);
  const far = (p: { x: number; z: number }) => Math.hypot(p.x - b.x, p.z - b.z);
  const left = sim.pieces.filter((p) => p.state === 'still' && !TOUGH.has(p.kind) && !p.tower);
  const caged = (p: Piece) => sim.room.counters.length > 1 && sim.room.counters[1]!.x - 0.2 < p.x && p.z < sim.room.counters[0]!.z + 0.3, high = (p: Piece) => p.home.y >= (sim.room.yard ? 2.2 : HIGH_Y);
  const low = left.filter((p) => !caged(p) && !high(p));
  if (sim.ready && (low.length < 12 || sim.combo > 60)) {
    if (style.charge) return { do: 'charge', a: to(sim.room.tower), t: 0.9 };
    return far(sim.room.tower) > 2 ? { do: 'walk', a: to(sim.room.tower), t: 0.2 } : { do: style.kick ? 'kick' : 'toss', a: to(sim.room.tower), t: 0.3 };
  }
  // Is there something to throw, and something only a throw reaches?
  const up = left.filter(high), away = left.filter(caged);
  const load = sim.near(b.x, b.z, 1.6).some((p) => !p.tower && p.y < 1.7) || sim.rubbleAt(b.x, b.z) >= 3;
  const best = (list: Piece[]) => list.reduce<Piece | null>((m, p) => (!m || far(p) < far(m) ? p : m), null);
  if (style.toss && load && up.length && (sim.combo > 0 || !low.length || rnd() < 0.3)) { const p = best(up)!; if (far(p) > 2.3 && far(p) < 8) return { do: 'toss', a: to(p), t: 0.18 }; }
  if (style.kick && load && away.length && (sim.combo > 0 || !low.length || rnd() < 0.3)) { const p = best(away)!; if (far(p) > 2.3 && far(p) < 12) return { do: 'kick', a: to(p), t: 0.25 }; }
  if (sim instanceof Yard) {
    // Now and then he goes for a showpiece. And whoever only walks has to hit what is in his way.
    const s = sim.shows[0];
    if (s && rnd() < 0.2) return far(s) < s.r + 1.7 && !style.charge ? { do: style.kick ? 'kick' : 'toss', a: to(s), t: 0.32 } : { do: style.charge ? 'charge' : 'walk', a: to(s), t: 0.6 };
    if (!style.charge && rnd() < 0.2) return { do: style.kick ? 'kick' : 'toss', a: rnd() * 6.283, t: 0.32 };
  }
  if (!style.charge) {
    const p = best(low);
    if (!p) return { do: 'walk', a: rnd() * 6.28, t: 0.6 };
    if (far(p) < 1.8) return { do: style.kick ? 'kick' : 'toss', a: to(p), t: sim.room.yard ? 0.32 : 0.2 };
    return { do: 'walk', a: to(p) + (rnd() - 0.5), t: 0.3 };
  }
  // Charge along the line with the most china on it.
  let top = -1, a = 0, len = 0;
  for (let k = 0; k < 24; k++) {
    const q = (k / 24) * 6.283;
    let n = 0, d = 2;
    // The pyramid stands in the middle of the aisles. Nobody runs into it over and over before it is ready.
    const { tower } = sim.room, tu = (tower.x - b.x) * Math.cos(q) + (tower.z - b.z) * Math.sin(q);
    if (sim.room.carts && !sim.ready && tu > 0 && tu < 7 && Math.abs((tower.x - b.x) * Math.sin(q) - (tower.z - b.z) * Math.cos(q)) < tower.r + 0.5) continue;
    for (const p of low) { const u = (p.x - b.x) * Math.cos(q) + (p.z - b.z) * Math.sin(q), s = Math.abs((p.x - b.x) * Math.sin(q) - (p.z - b.z) * Math.cos(q)); if (u > 0 && u < 8 && s < 0.8) { n += 1 / (1 + u * 0.15); d = Math.max(d, u); } }
    n *= 0.85 + rnd() * 0.3;
    if (n > top) { top = n; a = q; len = d; }
  }
  if (top > 1.5) return { do: 'charge', a, t: Math.min(0.9, 0.15 + len * 0.1) };
  const p = best(low.length ? low : left);
  if (!p) return { do: 'walk', a: rnd() * 6.28, t: 0.6 };
  if (caged(p) || high(p)) return { do: 'walk', a: Math.atan2((rnd() - 0.5) * 2 * sim.room.d - b.z, (rnd() - 0.5) * 2 * sim.room.w - b.x), t: 0.7 };
  return rnd() < 0.7 ? { do: 'charge', a: to(p), t: Math.min(0.9, 0.1 + far(p) * 0.1) } : { do: 'walk', a: to(p) + (rnd() - 0.5) * 2, t: 0.6 };
}
