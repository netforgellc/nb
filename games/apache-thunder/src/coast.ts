// Zone 1, the desert coast, and the same land with other places on it: zone 4, the oil fields (oil.ts). Each step stands on the ones before: land, river, places, roads, then the details.
import { check, convoy, exposure, EXPOSED } from './check';
import { carve, ergs, GREEN, heap, inhabit, within } from './desert';
import { Land, Line, rounded } from './land';
import { Grid, relax, RoadNet, type Shortcut } from './paths';
import { layPipes, type Pipe } from './pipes';
import { build, LAYOUTS, SCENERY, turned } from './sites';
import { houses } from './towns';
import { CELL, EDGE, HALF, SIDE, Slow, Trace } from './terrain';
import { clamp, flat, mix, noise, rng, rough, smooth, type Spot } from './util';
import { openSky, Props, type Block, type Bridge, type Objective, type Road, type Site, type SiteKind, type Unit, type Zone } from './zone';

const DECK = 5.6;
const Q = Math.PI / 2;

const SYLLABLES = [['Sa', 'Ka', 'Ma', 'Ta', 'Ru', 'De', 'Ha', 'Zu', 'Bel', 'Or'], ['ra', 'di', 'ma', 'zi', 'lu', 'be', 'no', 'ri'], ['th', 'n', 'sh', 'r', 'm', 'b', 'd', 'k']];

/** `finish` paints the ground and scatters plants. It waits until the map has passed its checks. */
function attempt(seed: number, tries: number, oil = false): { zone: Zone; finish: () => void } {
  const r = rng(seed ^ Math.imul(tries + 1, 0x9e3779b1));
  const S = (r() * 1e6) | 0;
  const pick = <T>(l: T[]): T => l[(r() * l.length) | 0];
  const span = (a: number, b: number) => a + r() * (b - a);

  // ---------- which way the sea is ----------
  // Everything is planned with u running inland from the sea's edge of the map, and v along the coast
  const side = (r() * 4) | 0;
  const flip = r() < 0.5 ? -1 : 1;
  const [ix, iz] = [[1, 0], [0, 1], [-1, 0], [0, -1]][side];
  const inland = Math.atan2(ix, iz);
  const world = (u: number, v: number): Spot => ({ x: ix * (u - HALF) + iz * v * flip, z: iz * (u - HALF) + ix * v * flip });
  const U = (p: Spot) => p.x * ix + p.z * iz + HALF;
  const V = (p: Spot) => (p.x * iz + p.z * ix) * flip;

  // ---------- the coastline ----------
  const homeV = -span(820, 930);
  const portV = span(700, 900);
  const mouthV = span(-330, 330);
  const bay = (v: number) => (oil ? 470 : 330) + noise(v / 560, 1, S) * 125 + noise(v / 210, 2, S) * 52 + noise(v / 70, 3, S) * 12;
  const portC = bay(portV);
  /** The refinery stands on the shore next to the harbor. */
  const refV = portV - 190;
  const shore = new Float32Array(SIDE);
  for (let i = 0; i < SIDE; i++) {
    const v = i * CELL - HALF;
    shore[i] = mix(portC, bay(v), smooth(85, 210, Math.abs(v - portV)));
  }
  const coastAt = (v: number) => shore[clamp(Math.round((v + HALF) / CELL), 0, SIDE - 1)];
  /** How far inland a spot is. Negative at sea. */
  const dry = (p: Spot) => U(p) - coastAt(V(p));
  const shoreSpot = (v: number, s: number) => world(coastAt(v) + s, v);

  // ---------- the river, and a dry one ----------
  const coarse = new Grid(HALF, 24);
  const wander = new Float32Array(coarse.size);
  const waterway = (from: Spot, to: Spot, salt: number, avoid?: Spot[]) => {
    for (let k = 0; k < coarse.size; k++) {
      const p = coarse.spot(k);
      const n = noise(p.x / 210, p.z / 210, S + salt);
      wander[k] = 0.35 + n * n * 9 + (dry(p) < 60 && flat(p, to) > 130 ? 30 : 0) + (avoid?.some((q) => flat(p, q) < 190) ? 20 : 0);
    }
    const end = coarse.at(to);
    const way = coarse.route([coarse.at(from)], (k) => k === end, wander)!;
    const l = relax(way.nodes.map((k) => coarse.spot(k)), new Set(), 5);
    return rounded(l, 2);
  };
  const homeAt = shoreSpot(homeV, span(140, 180));
  const portAt = world(portC + 44, portV);
  const guarded = [homeAt, portAt];
  const mouth = shoreSpot(mouthV, -70);
  const source = world(HALF * 2, clamp(mouthV + span(-650, 650), -950, 950));
  const river = waterway(source, mouth, 40, guarded);
  const riverLine = new Line(river);
  const bank = new Trace();
  const wide = (l: Spot[], a: number, b: number) => {
    const line = new Line(l);
    const n = Math.ceil(line.length / 14);
    return Array.from({ length: n + 1 }, (_, i) => ({ ...line.place((i / n) * line.length), v: mix(a, b, i / n) }));
  };
  bank.draw(wide(river, 5.5, 13), 72, true);
  const rivers = [river];
  if (r() < 0.65) {
    // A smaller branch joins it on the way
    const join = riverLine.place(riverLine.length * span(0.35, 0.6));
    const off = V(source) > V(join) ? -1 : 1;
    const branch = waterway(world(HALF * 2, clamp(V(join) + off * span(450, 800), -1100, 1100)), join, 41, guarded);
    bank.draw(wide(branch, 4, 6), 72, true);
    rivers.push(branch);
  }
  const wadi = new Trace();
  const beds: Spot[][] = [];
  if (oil) {
    const dryV = mouthV > 0 ? span(-620, -380) : span(330, 560);
    const bed = waterway(world(span(1500, 2000), clamp(dryV + span(-300, 300), -1000, 1000)), shoreSpot(dryV, 10), 42, guarded);
    wadi.draw(wide(bed, 5, 9), 40, true);
  } else {
    // One on either side of the river, out of the high country, and often a third that joins one of them
    for (const k of [-1, 1]) {
      const v = clamp(mouthV + k * span(360, 520), homeV + 270, portV - 270);
      beds.push(waterway(world(span(1950, 2250), clamp(v + k * span(0, 320), -1020, 1020)), shoreSpot(v, 10), 42 + k, [...guarded, ...river.filter((_, i) => i % 40 === 0)]));
    }
    if (r() < 0.6) {
      const into = new Line(pick(beds));
      const join = into.place(into.length * span(0.45, 0.65));
      beds.push(waterway(world(span(1900, 2200), clamp(V(join) + pick([-1, 1]) * span(260, 420), -1020, 1020)), join, 45, guarded));
    }
    for (const b of beds) wadi.sweep(wide(b, 8, 13), 110);
  }

  // ---------- the bare land ----------
  const swell = new Slow((x, z) => rough(x * 0.0052, z * 0.0052, S + 1));
  const warp = new Slow((x, z) => rough(x * 0.011, z * 0.011, S + 3) * 3.2);
  const sandy = new Slow((x, z) => smooth(-0.15, 0.45, noise(x * 0.0026, z * 0.0026, S + 4)));
  const scarp = new Slow((x, z) => noise(x / 330, z / 330, S + 5) * 190 + noise(x / 95, z / 95, S + 6) * 42);
  const cliffy = new Slow((x, z) => {
    const v = V({ x, z });
    return smooth(0.12, 0.4, noise(v / 260, 7, S)) * smooth(130, 260, Math.min(Math.abs(v - homeV), Math.abs(v - portV), Math.abs(v - mouthV), oil ? Math.abs(v - refV) : 1e9));
  });
  const ragged = new Slow((x, z) => rough(x * 0.022, z * 0.022, S + 11));
  const rise = span(1080, 1300);
  const h = new Float32Array(SIDE * SIDE);
  for (let j = 0; j < SIDE; j++)
    for (let i = 0; i < SIDE; i++) {
      const [x, z, k] = [i * CELL - HALF, j * CELL - HALF, j * SIDE + i];
      const u = x * ix + z * iz + HALF;
      const s = u - coastAt((x * iz + z * ix) * flip) + noise(x * 0.06, z * 0.06, S + 8) * 2.5;
      let y: number;
      if (s < 0) y = Math.max(oil ? -7 : -10, s * (oil ? 0.05 : 0.085)) - 0.15;
      else {
        const dune = Math.pow(0.5 + 0.5 * Math.sin((x * 0.8 + z * 0.35) * 0.055 + warp.at(x, z)), 1.7);
        const sand = sandy.at(x, z);
        y = 6.6 + swell.at(x, z) * 3.4 + dune * (0.7 + 4.6 * sand) + noise(x * 0.12, z * 0.12, S + 2) * 0.22;
        // The high country inland starts at a cliff
        const p = s - rise - scarp.at(x, z);
        const wob = ragged.at(x, z) * 9 + noise(x * 0.075, z * 0.075, S + 12) * 3;
        y += 14 * (0.2 * smooth(-34, 0, p) + 0.45 * smooth(-1.9, 1.9, p + wob) + 0.35 * smooth(-1.9, 1.9, p + wob - 7));
        // Beach, and in places a cliff behind it
        y = mix(2.5 * smooth(-2, 28, s), y, smooth(16, 125, s));
        const c = cliffy.at(x, z);
        if (c > 0 && s < 190) y += c * 10 * (0.55 * smooth(-1.7, 1.7, s - 17 + wob * 0.6) + 0.45 * smooth(-1.7, 1.7, s - 24 + wob * 0.6)) * smooth(190, 70, s);
      }
      const w = wadi.far[k];
      if (oil && w < 30 && s > 0) {
        const n = w + noise(x * 0.09, z * 0.09, S + 14) * 2;
        y = Math.min(y, Math.max(2.2, mix(y - 4.8, y, smooth(-1, 13, n))));
      }
      const d = bank.far[k];
      if (d < 70) {
        const n = d + noise(x * 0.09, z * 0.09, S + 13) * 2.2;
        y = mix(Math.min(y, 5.2 + Math.max(0, n - 9) * 0.12), y, smooth(7, 34, n));
        y = Math.min(y, mix(-3.4, Math.max(y, 0.1), smooth(-4, 7.5, n)));
      }
      h[k] = y;
    }
  if (!oil) carve(h, beds, wadi, bank, S + 14);
  const cellAt = (p: Spot) => clamp(Math.round((p.z + HALF) / CELL), 0, SIDE - 1) * SIDE + clamp(Math.round((p.x + HALF) / CELL), 0, SIDE - 1);
  const height = (p: Spot) => h[cellAt(p)];
  /** Runs over the cells within `far` of a spot. */
  const around = (p: Spot, far: number, f: (k: number, x: number, z: number) => void) => {
    const c = (v: number) => clamp(Math.round((v + HALF) / CELL), 0, SIDE - 1);
    for (let j = c(p.z - far); j <= c(p.z + far); j++) for (let i = c(p.x - far); i <= c(p.x + far); i++) f(j * SIDE + i, i * CELL - HALF, j * CELL - HALF);
  };

  // ---------- rock tables ----------
  const rocky = new Uint8Array(SIDE * SIDE);
  /** They rise in steps, so that their sides show layers. */
  const table = (p: Spot, size: number, tall: number, sx: number, sz: number, flatTop = false, base = height(p)) => {
    around(p, (size + 34) / Math.min(sx, sz), (k, x, z) => {
      const raw = Math.hypot((x - p.x) * sx, (z - p.z) * sz) - size * 0.8;
      if (raw > 42 || raw < -size) return;
      const d = raw + ragged.at(x, z) * (flatTop ? 17 : 12) + noise(x * 0.075, z * 0.075, S + 12) * 5;
      if (d > 26) return;
      const step = (at: number) => smooth(1.9, -1.9, d + at);
      const up = tall * (0.12 * smooth(22, 0, d) + 0.4 * step(0) + 0.27 * step(5) + 0.21 * step(10.5));
      const y = (flatTop ? mix(h[k], base, smooth(20, -5, d)) : h[k]) + up * (flatTop ? 1 : 1 + noise(x * 0.05, z * 0.05, S + 9) * 0.06);
      // Two tables side by side don't stack
      if (rocky[k]) h[k] = Math.max(h[k], Math.min(y, base + tall));
      else h[k] = y;
      if (d < 4) rocky[k] = 1;
    });
  };
  const tables: { p: Spot; r: number }[] = [];
  const roomy = (p: Spot, size: number, gap = 6) => {
    if (!oil && wadi.at(p) < size + 12) return false;
    if (dry(p) < size + 45 || bank.at(p) < size + 26 || Math.max(Math.abs(p.x), Math.abs(p.z)) > HALF - 20) return false;
    return !tables.some((t) => flat(t.p, p) < t.r + size + gap);
  };

  // ---------- places ----------
  const sites: Site[] = [];
  const layouts = new Map<Site, (typeof LAYOUTS)['base'][0]>();
  const free = (p: Spot, size: number, gap: number) => !sites.some((s) => flat(s, p) < Math.max(s.w, s.d) + size + gap);
  const bumps = (p: Spot, w: number, d: number) => {
    let [lo, hi] = [99, -99];
    for (let a = -1; a <= 1; a += 0.5) for (let b = -1; b <= 1; b += 0.5) {
      const y = height({ x: p.x + a * w, z: p.z + b * d });
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
    }
    return hi - lo;
  };
  const settle = (kind: Exclude<SiteKind, 'town' | 'checkpoint' | 'crash' | 'landmark' | 'platform'>, name: string, p: Spot, yaw: number): Site => {
    const l = pick(LAYOUTS[kind]);
    const s: Site = { kind, name, ...p, y: 0, yaw, w: l.w, d: l.d };
    layouts.set(s, l);
    sites.push(s);
    return s;
  };
  /** Tries many places and keeps the one that scores lowest. */
  const best = (n: number, size: number, gap: number, u: [number, number], score: (p: Spot) => number): Spot | null => {
    let [low, found]: [number, Spot | null] = [1e6, null];
    for (let i = 0; i < n; i++) {
      const p = world(span(u[0], u[1]), span(-1010, 1010));
      if (Math.max(Math.abs(p.x), Math.abs(p.z)) > EDGE - size - 25 || dry(p) < size + 40 || bank.at(p) < size + 22 || !free(p, size, gap)) continue;
      if (tables.some((t) => flat(t.p, p) < t.r + size + 16)) continue;
      if (!oil && wadi.at(p) < size + 14) continue;
      const v = score(p);
      if (v < low) [low, found] = [v, p];
    }
    return found;
  };
  const home = settle('home', 'Home base', homeAt, inland + pick([0, Q * flip * (side % 2 ? -1 : 1)]));
  settle('port', oil ? 'Tanker harbor' : 'Naval port', portAt, inland);
  if (oil) settle('refinery', 'Refinery', shoreSpot(refV, 98), inland);
  const towns: Site[] = [];
  const town = (p: Spot, size: number) => {
    const name = pick(SYLLABLES[0]) + pick(SYLLABLES[1]) + pick(SYLLABLES[2]);
    const t: Site = { kind: 'town', name: towns.some((q) => q.name === name) ? `New ${name}` : name, ...p, y: 0, yaw: 0, w: size, d: size };
    towns.push(t);
    sites.push(t);
  };
  // The fishing town sits by the river's mouth
  const besideMouth = [-1, 1].map((k) => shoreSpot(mouthV + k * span(120, 150), 105)).sort((a, b) => bumps(a, 60, 60) - bumps(b, 60, 60));
  // Not under the refinery's walls
  if (oil && Math.abs(V(besideMouth[0]) - refV) < 210) besideMouth.reverse();
  town(besideMouth[0], 82);
  for (let i = 0; i < (oil ? 1 : 2 + +(r() < 0.5)); i++) {
    const p = best(240, 62, 330, [650, 2050], (q) => bumps(q, 55, 55) * 6 + Math.abs(clamp(bank.at(q), 0, 400) - 95) * 0.25);
    if (p) town(p, span(52, 70));
  }
  const farHome = (p: Spot, d: number) => Math.max(0, d - flat(p, home));
  const spare: [Exclude<SiteKind, 'town' | 'checkpoint' | 'crash' | 'landmark' | 'platform'>, string, number, [number, number], (p: Spot) => number][] = [
    ['base', 'Main base', 54, [800, 2000], (p) => bumps(p, 48, 48) * 5 + farHome(p, 1250) * 0.5],
    ['prison', 'Prison camp', 36, [1250, 2150], (p) => bumps(p, 32, 32) * 5 + farHome(p, 950) * 0.4 + r() * 60],
    ['depot', 'Fuel depot', 38, [560, 1700], (p) => bumps(p, 34, 34) * 5 + farHome(p, 700) * 0.5 + r() * 70],
    ['power', 'Power station', 34, [600, 1900], (p) => bumps(p, 30, 30) * 5 + clamp(bank.at(p), 0, 300) * 0.3 + farHome(p, 650) * 0.5],
  ];
  if (oil) {
    const apart = (p: Spot, kind: SiteKind, d: number) => Math.max(0, d - Math.min(...sites.filter((s) => s.kind === kind).map((s) => flat(s, p)), 3000));
    spare[2][1] = 'Tank farm';
    spare[3][1] = 'North power station';
    spare.push(['power', 'South power station', 34, [560, 1900], (p) => bumps(p, 30, 30) * 5 + farHome(p, 620) * 0.5 + apart(p, 'power', 800)]);
    for (const name of ['First oil field', 'Second oil field', 'Third oil field'])
      spare.splice(1, 0, ['field', name, 50, [560, 1800], (p) => bumps(p, 38, 38) * 6 + farHome(p, 480) + apart(p, 'field', 560) * 0.7 + r() * 60]);
  }
  for (const [kind, name, size, u, score] of spare) {
    const p = best(260, size, 130, u, score);
    if (p) settle(kind, name, p, 0);
  }
  // Radar and radio stand on high ground, which is made to measure
  const hill = (kind: 'radar' | 'mast', name: string, score: (p: Spot) => number) => {
    const p = best(200, 62, 60, [560, 1900], score);
    if (!p) return;
    const y = height(p);
    const tall = clamp(38 - y, 15, 28);
    // Lower shoulders first, so that it doesn't rise like a cake
    const turn = r() * 6.28;
    for (let k = 0; k < 4; k++) {
      const a = turn + k * 1.5 + span(-0.4, 0.4);
      const d = span(22, 40);
      table({ x: p.x + Math.sin(a) * d, z: p.z + Math.cos(a) * d }, span(26, 40), tall * span(0.3, 0.72), span(0.75, 1.1), span(0.75, 1.1), false, y);
    }
    table(p, 46, tall, 1, 1, true, y);
    tables.push({ p, r: 60 });
    settle(kind, name, p, 0);
  };
  const near = (p: Spot, kinds: SiteKind[]) => Math.min(...sites.filter((s) => kinds.includes(s.kind)).map((s) => flat(s, p)), 3000);
  hill('radar', 'North radar', (p) => Math.abs(near(p, ['depot', 'power']) - 300) + farHome(p, 600) + bumps(p, 40, 40) * 3);
  hill('radar', 'South radar', (p) => Math.abs(near(p, ['port', 'base']) - 330) - Math.min(900, near(p, ['radar'])) * 0.4 + bumps(p, 40, 40) * 3);
  hill('mast', 'Radio mast', (p) => bumps(p, 40, 40) * 4 - Math.min(700, near(p, ['radar', 'base'])) * 0.3 + farHome(p, 600) * 0.5 + r() * 80);
  const radars = sites.filter((s) => s.kind === 'radar').sort((a, b) => a.z - b.z);
  if (radars.length > 1) {
    const across = Math.abs(radars[0].x - radars[1].x) > Math.abs(radars[0].z - radars[1].z);
    if (across) radars.sort((a, b) => a.x - b.x);
    [radars[0].name, radars[1].name] = across ? ['West radar', 'East radar'] : ['North radar', 'South radar'];
  }
  // SAMs cover what matters
  for (const [i, kind] of (['base', 'port', 'depot'] as const).entries()) {
    const at = sites.find((s) => s.kind === kind);
    const p = at && best(200, 27, 45, [480, 2050], (q) => Math.abs(flat(q, at) - 215) * 0.7 + bumps(q, 24, 24) * 5 + farHome(q, 620));
    if (p && flat(p, at) < 420) settle('sam', `SAM site ${'ABC'[i]}`, p, 0);
  }

  // ---------- rock everywhere else: lone tables, ridges, and cover near the bases ----------
  // Dune fields come first, and the rock leaves them alone
  const fields = oil ? [] : ergs(r, 5, () => world(span(520, 2150), span(-980, 980)), (p, gap) => dry(p) > 90 && bank.at(p) > 40 && wadi.at(p) > 18 && Math.max(Math.abs(p.x), Math.abs(p.z)) < EDGE && free(p, gap, 20) && !tables.some((t) => flat(t.p, p) < t.r + 10));
  const stone = (p: Spot) => smooth(-0.1, 0.45, noise(p.x / 380, p.z / 380, S + 20)) * smooth(180, 520, dry(p));
  const mesa = (p: Spot, size: number, tall: number, sx: number, sz: number, gap = 6) => {
    if (!roomy(p, size, gap) || !free(p, size, 20) || fields.some((e) => flat(e, p) < e.r * 0.95 + size * 0.6)) return false;
    table(p, size, tall, sx, sz);
    tables.push({ p, r: size });
    return true;
  };
  // A few big massifs, each several tables grown together
  for (let i = 0, n = 0; i < 60 && n < 5; i++) {
    const p = world(span(620, 2200), span(-1050, 1050));
    const size = span(58, 92);
    if (!roomy(p, size, 30) || !free(p, size, 40)) continue;
    n++;
    mesa(p, size, span(22, 28) * (dry(p) > rise ? 0.75 : 1), span(0.7, 1), span(0.7, 1));
    const turn = r() * 6.28;
    for (let k = 0; k < 5; k++) {
      const a = turn + k * 1.25 + span(-0.3, 0.3);
      const d = size * span(0.75, 1.1);
      const q = { x: p.x + Math.sin(a) * d, z: p.z + Math.cos(a) * d };
      if (k < 3 + r() * 2) mesa(q, span(24, 44), span(15, 24) * (dry(q) > rise ? 0.75 : 1), 1, 1, -60);
    }
  }
  for (let i = 0; i < 9; i++) {
    let p = world(span(520, 2300), span(-1150, 1150));
    let way = r() * 6.28;
    for (let k = 0; k < 3 + r() * 4; k++) {
      const size = span(24, 40);
      mesa(p, size, span(17, 27) * (dry(p) > rise ? 0.7 : 1), span(0.65, 1.1), span(0.65, 1.1), -size * 0.75);
      way += span(-0.5, 0.5);
      p = { x: p.x + Math.sin(way) * size * 1.5, z: p.z + Math.cos(way) * size * 1.5 };
    }
  }
  for (let i = 0; i < 420; i++) {
    const p = world(span(420, 2380), span(-1190, 1190));
    if (r() < 0.12 + stone(p) * 0.6) mesa(p, 16 + 40 * r() * r(), span(13, 26) * (dry(p) > rise ? 0.7 : 1), span(0.6, 1.15), span(0.6, 1.15), span(6, 26));
  }

  // ---------- level ground for the sites ----------
  const level = (s: Site) => {
    if (s.kind === 'crash' || s.kind === 'landmark') return;
    if (s.kind === 'port') s.y = 3.1;
    else {
      let [sum, n] = [0, 0];
      around(s, Math.max(s.w, s.d) * (s.kind === 'radar' || s.kind === 'mast' ? 0.5 : 1), (k) => {
        sum += h[k];
        n++;
      });
      s.y = Math.max(4.2, sum / n);
    }
    const [c, q] = [Math.cos(s.yaw), Math.sin(s.yaw)];
    const skirt = s.kind === 'town' ? 60 : 24;
    around(s, Math.hypot(s.w, s.d) + skirt + 4, (k, x, z) => {
      const [dx, dz] = [x - s.x, z - s.z];
      const [a, b] = [Math.abs(dx * c - dz * q), dx * q + dz * c];
      const d = s.kind === 'town' ? Math.hypot(dx, dz) - s.w * 0.75 : Math.hypot(Math.max(0, a - s.w - 3), Math.max(0, Math.abs(b) - s.d - 3));
      let w = smooth(skirt, 0, d) * smooth(1, 14, bank.far[k]) * (s.kind === 'town' ? 0.94 : 1);
      if (s.kind === 'radar' || s.kind === 'mast') w = smooth(6, -2, d);
      if (s.kind === 'port' && b < -s.d - 4) w = 0;
      h[k] = mix(h[k], s.y, w);
      // Deep water in front of the quay
      if (s.kind === 'port' && a < 70 && b < -s.d - 5) h[k] = Math.min(h[k], mix(-5, -1, smooth(58, 70, a)));
    });
  };
  // Gates face the nearest neighbour, more or less, so that roads don't wrap around the walls
  for (const s of sites) {
    if (s.kind === 'home' || s.kind === 'port' || s.kind === 'refinery' || s.kind === 'town') continue;
    const o = sites.filter((q) => q !== s && ['town', 'home', 'base', 'port'].includes(q.kind)).sort((a, b) => flat(a, s) - flat(b, s))[0];
    s.yaw = Math.round(Math.atan2(o.x - s.x, o.z - s.z) / Q) * Q + span(-0.13, 0.13);
  }
  sites.forEach(level);

  // ---------- a hidden way in to every base ----------
  const draft = { h, half: HALF, side: SIDE, cell: CELL, edge: EDGE, blocks: [], bridges: [] } as unknown as Zone;
  const land = new Land(draft);
  for (const s of sites) {
    if (['home', 'town'].includes(s.kind)) continue;
    for (let k = 0; k < 16 && exposure(land, s) > EXPOSED * (k < 7 ? 0.7 : 0.9); k++) {
      // Rock between the base and open ground, but not in front of the gate
      for (let q = 0; q < 24; q++) {
        const way = r() * 6.28;
        if (Math.abs(Math.atan2(Math.sin(way - s.yaw), Math.cos(way - s.yaw))) < 0.6) continue;
        const size = span(24, 34);
        const far = Math.max(s.w, s.d) + size + span(14, 46);
        if (mesa({ x: s.x + Math.sin(way) * far, z: s.z + Math.cos(way) * far }, size, span(20, 27), span(0.6, 1), span(0.6, 1), -size * 0.5)) break;
      }
    }
  }

  // Hopeless cases stop here, before the slow part
  for (const s of sites) if (!['home', 'town'].includes(s.kind) && exposure(land, s) > EXPOSED * 1.5) throw new Error('no hidden way in');

  // ---------- wells that burn by themselves, far from anything ----------
  const burning: Spot[] = [];
  for (let i = 0; oil && i < 4; i++) {
    const p = best(220, 16, 120, [520, 2100], (q) => bumps(q, 12, 12) * 9 - Math.min(500, ...burning.map((b) => flat(b, q))) * 0.4 + r() * 60);
    if (!p) continue;
    burning.push(p);
    sites.push({ kind: 'landmark', name: 'Burning well', ...p, y: height(p), yaw: r() * 6.28, w: 9, d: 9 });
  }

  // ---------- where the crew came down: a hollow in the rocks ----------
  const crashAt = best(300, 22, 170, [700, 2150], (p) => {
    const cover = tables.filter((t) => flat(t.p, p) < t.r + 70).length;
    return bumps(p, 14, 14) * 6 - cover * 45 + farHome(p, 900) * 0.4 + r() * 40;
  });
  if (crashAt) sites.push({ kind: 'crash', name: 'Crash site', ...crashAt, y: height(crashAt), yaw: 0, w: 20, d: 20 });

  // ---------- roads ----------
  const grid = new Grid(HALF, 12);
  const base = new Float32Array(grid.size);
  const block = (s: Site) => !['town', 'crash', 'landmark'].includes(s.kind);
  for (let k = 0; k < grid.size; k++) {
    const p = grid.spot(k);
    const y = height(p);
    let steep = 0;
    for (const [a, b] of [[10, 0], [-10, 0], [0, 10], [0, -10]]) steep = Math.max(steep, Math.abs(height({ x: p.x + a, z: p.z + b }) - y) / 10);
    const s = dry(p);
    base[k] = y < 1.6 || s < 34 || bank.at(p) < 15 ? Infinity : 12 * (1 + 55 * steep * steep + smooth(34, 15, bank.at(p)) * 3 + noise(p.x / 90, p.z / 90, S + 30) * 0.25);
  }
  for (const s of sites)
    if (block(s))
      for (let k = 0; k < grid.size; k++) {
        const p = grid.spot(k);
        const [dx, dz] = [p.x - s.x, p.z - s.z];
        const [c, q] = [Math.cos(s.yaw), Math.sin(s.yaw)];
        if (Math.abs(dx * c - dz * q) < s.w + 11 && Math.abs(dx * q + dz * c) < s.d + 11) base[k] = Infinity;
      }
  if (!oil)
    for (let k = 0; k < grid.size; k++) {
      const p = grid.spot(k);
      // Roads go round dunes, and cross wadis where they are shallow
      base[k] += 12 * (within(fields, p, S + 50) * 1.6 + smooth(14, 4, wadi.at(p)) * 3);
    }
  // Places where a bridge would fit: a straight stretch of river with low banks
  const shortcuts = new Map<number, Shortcut[]>();
  const spans: { mid: Spot; y: number; yaw: number; half: number; used: boolean; from: number; to: number }[] = [];
  /** `hard` also takes bends and high banks, for land that is cut off otherwise. */
  const findSpans = (hard: boolean) => {
  for (const [i, l] of rivers.entries()) {
    const line = new Line(l);
    for (let s = 60; s < line.length - 60; s += hard ? 7 : 18) {
      const [a, p, b] = [line.place(s - 22), line.place(s), line.place(s + 22)];
      const way = Math.atan2(b.x - a.x, b.z - a.z);
      const bend = Math.hypot((a.x + b.x) / 2 - p.x, (a.z + b.z) / 2 - p.z);
      if (bend > (hard ? 8 : 3.5) || dry(p) < 90) continue;
      const w = i ? mix(4, 6, s / line.length) : mix(5.5, 13, s / line.length);
      const half = w + 10;
      const [nx, nz] = [Math.cos(way), -Math.sin(way)];
      const end = (k: number, d: number) => ({ x: p.x + nx * k * d, z: p.z + nz * k * d });
      const ends = [end(-1, half + 24), end(-1, half + 6), end(1, half + 6), end(1, half + 24)];
      if (ends.some((e) => !Number.isFinite(base[grid.at(e)]) || height(e) < 3 || height(e) > (hard ? 27 : 11) || bank.at(e) < half - w - 1 || Math.max(Math.abs(e.x), Math.abs(e.z)) > HALF - 40)) continue;
      // Over a gorge it sits as high as the banks
      const tall = (height(ends[1]) + height(ends[2])) / 2;
      if (hard && Math.abs(height(ends[1]) - height(ends[2])) > 7) continue;
      const [from, to] = [grid.at(ends[0]), grid.at(ends[3])];
      spans.push({ mid: p, y: hard && tall > 9 ? tall : DECK, yaw: Math.atan2(-nz, nx), half, used: false, from, to });
      const c = hard ? 420 : 210;
      const add = (x: number, y: number, through: Spot[]) => {
        if (!shortcuts.has(x)) shortcuts.set(x, []);
        shortcuts.get(x)!.push({ to: y, cost: c, through });
      };
      const across = [ends[0], end(-1, half), end(1, half), ends[3]];
      add(from, to, across);
      add(to, from, [...across].reverse());
    }
  }
  };
  findSpans(false);
  let hard = false;
  const roads: Road[] = [];
  const onNet = new Uint8Array(grid.size);
  const bridges: Bridge[] = [];
  const nearBridge = (p: Spot, d: number) => bridges.some((b) => flat(b, p) < b.half + d);
  const markRoad = (l: Spot[]) => {
    const line = new Line(l);
    for (let s = 0; s < line.length; s += 6) {
      const p = line.place(s);
      if (!nearBridge(p, 30)) onNet[grid.at(p)] = 1;
    }
  };
  /** The spot on a road that is closest. */
  const onto = (p: Spot): Spot => {
    let [low, at] = [1e9, p];
    for (const q of roads) {
      if (q.kind === 'lane') continue;
      for (const a of q.points) {
        const d = flat(a, p);
        if (d < low && !nearBridge(a, 12)) [low, at] = [d, a];
      }
    }
    return at;
  };
  const lay = (kind: Road['kind'], found: ReturnType<Grid['route']>, lead: Spot[], tail: Spot[] | 'net') => {
    if (!found) return false;
    const fixed = new Set<Spot>(lead);
    const l = [...lead];
    found.nodes.forEach((k, i) => {
      const cut = found.via[i];
      if (cut) {
        l.pop();
        for (const p of cut.through) {
          const q = { ...p };
          fixed.add(q);
          l.push(q);
        }
        const s = spans.find((b) => (b.from === k && b.to === found.nodes[i - 1]) || (b.to === k && b.from === found.nodes[i - 1]));
        if (s && !s.used) {
          s.used = true;
          bridges.push({ ...s.mid, y: s.y, yaw: s.yaw, half: s.half });
        }
        return;
      }
      if (i || !lead.length) l.push(grid.spot(k));
    });
    if (tail === 'net') {
      const last = l[l.length - 1];
      const j = onto(last);
      if (l.length > 2 && !fixed.has(last)) l.pop();
      l.push({ ...j });
    } else {
      l.pop();
      for (const p of tail) {
        const q = { ...p };
        fixed.add(q);
        l.push(q);
      }
    }
    const points = rounded(relax(l, fixed), 2);
    roads.push({ kind, points });
    markRoad(points);
    return true;
  };
  /** The way out of a site: from its yard, through the gate. */
  const gate = (s: Site): Spot[] => (block(s) && s.kind !== 'radar' && s.kind !== 'mast' ? [turned(s, 0, s.d - 14), turned(s, 0, s.d), turned(s, 0, s.d + 24)] : []);
  const open = (p: Spot): number => {
    let [low, k] = [1e9, grid.at(p)];
    if (Number.isFinite(base[k])) return k;
    for (let q = 0; q < grid.size; q++) {
      const d = flat(grid.spot(q), p);
      if (d < low && Number.isFinite(base[q])) [low, k] = [d, q];
    }
    return k;
  };
  const start = (s: Site): number[] => {
    if (s.kind !== 'radar' && s.kind !== 'mast') return [open(block(s) ? turned(s, 0, s.d + 24) : s)];
    // Hilltops: anywhere round the foot of the hill
    return Array.from({ length: 20 }, (_, i) => open({ x: s.x + Math.sin(i * 0.314) * 74, z: s.z + Math.cos(i * 0.314) * 74 }));
  };
  // First the coast road, from one end of the map to the other
  const alongCoast = base.map((c, k) => c * (1 + Math.abs(dry(grid.spot(k)) - 150) / 260));
  const port = sites.find((s) => s.kind === 'port')!;
  const stops = [world(coastAt(-HALF) + 150, -HALF), towns[0], world(coastAt(portV) + 135, portV), world(coastAt(HALF) + 150, HALF)];
  for (let i = 1; i < stops.length; i++) {
    const [a, b] = [open(stops[i - 1]), open(stops[i])];
    if (!lay('road', grid.route([a], (k) => k === b, alongCoast, shortcuts), i > 1 ? [stops[i - 1]] : [], [stops[i]])) throw new Error('no coast road');
  }
  const connect = (s: Site, kind: Road['kind']) => {
    if (s.kind === 'town' && onNet[grid.at(s)]) return;
    const seek = () => grid.route(start(s), (k) => onNet[k] === 1, base, shortcuts);
    let way = seek();
    if (!way && !hard) {
      findSpans(true);
      hard = true;
      way = seek();
    }
    if (!lay(kind, way, s.kind === 'town' ? [{ x: s.x, z: s.z }] : gate(s), 'net')) throw new Error('no road');
  };
  const order = (kinds: SiteKind[]) => sites.filter((s) => kinds.includes(s.kind)).sort((a, b) => dry(a) - dry(b));
  for (const s of [home, port, ...order(['town']).slice(1), ...order(['base', 'refinery', 'field', 'depot', 'power'])]) connect(s, 'road');
  // A road out of the country, inland
  const far = sites.find((s) => s.kind === 'base') ?? towns[towns.length - 1];
  lay('road', grid.route(start(far).slice(0, 1), (k) => U(grid.spot(k)) > HALF * 2 - 6, base.map((c, k) => (onNet[k] ? c * 0.3 : c)), shortcuts), [], []) || 0;
  roads.at(-1)!.points = tidy(roads.at(-1)!.points);
  for (const s of order(['prison', 'sam', 'radar', 'mast'])) connect(s, 'track');

  /** The part of a road after it last leaves the others, joined to them. */
  function tidy(l: Spot[]): Spot[] {
    const others = roads.slice(0, -1).flatMap((q) => q.points);
    let i = l.length - 1;
    while (i > 0 && !others.some((p) => flat(p, l[i]) < 9)) i--;
    return i < l.length - 4 && i > 0 ? [{ ...onto2(l[i], others) }, ...l.slice(i + 2)] : l;
  }
  function onto2(p: Spot, others: Spot[]): Spot {
    return others.reduce((a, b) => (flat(b, p) < flat(a, p) ? b : a));
  }
  // Loops: where the way round is much too long, a second road
  const pairs: [Site, Site][] = [];
  const hubs = sites.filter((s) => ['town', 'base', 'depot', 'power', 'port'].includes(s.kind));
  hubs.forEach((a, i) => hubs.slice(i + 1).forEach((b) => pairs.push([a, b])));
  pairs.sort((a, b) => flat(...a) - flat(...b));
  let loops = 0;
  for (const [a, b] of pairs) {
    if (loops >= 3 || flat(a, b) > 1000) break;
    const net = new RoadNet(roads);
    const by = net.from(net.near(a)).far[net.near(b)];
    if (by < flat(a, b) * 1.75 + 180) continue;
    const goal = start(b)[0];
    const found = grid.route(start(a), (k) => k === goal, base.map((c, k) => (onNet[k] ? c * 0.45 : c)), shortcuts);
    if (!found) continue;
    // Only the stretches that are new
    let run: number[] = [];
    const keep: [number, number][] = [];
    found.nodes.forEach((k, i) => {
      if (!onNet[k]) run.push(i);
      if ((onNet[k] || i === found.nodes.length - 1) && run.length) {
        if (run.length > 9) keep.push([Math.max(0, run[0] - 1), Math.min(found.nodes.length - 1, run[run.length - 1] + 1)]);
        run = [];
      }
    });
    for (const [from, to] of keep) {
      const part = { nodes: found.nodes.slice(from, to + 1), via: found.via.slice(from, to + 1), cost: 0 };
      part.via[0] = null;
      const [p, q] = [onto(grid.spot(part.nodes[0])), onto(grid.spot(part.nodes[part.nodes.length - 1]))];
      if (flat(p, grid.spot(part.nodes[0])) > 40 || flat(q, grid.spot(part.nodes[part.nodes.length - 1])) > 40) continue;
      lay('road', part, [{ ...p }], [{ ...q }]);
      loops++;
    }
  }

  // ---------- roads on the ground: cut into rises, banked up over dips ----------
  const GRADE = 0.1;
  const roadway = new Trace();
  const trackway = new Trace();
  const done: { x: number; z: number; y: number }[] = [];
  for (const road of roads) {
    const line = new Line(road.points);
    const n = Math.max(2, Math.round(line.length / 4));
    const at = Array.from({ length: n + 1 }, (_, i) => line.place((i / n) * line.length));
    const ds = line.length / n;
    const y = at.map((p) => Math.max(3.4, (height(p) + height({ x: p.x + 5, z: p.z }) + height({ x: p.x - 5, z: p.z }) + height({ x: p.x, z: p.z + 5 }) + height({ x: p.x, z: p.z - 5 })) / 5));
    const pins: [number, number][] = [];
    at.forEach((p, i) => {
      const b = bridges.find((q) => flat(q, p) < q.half + 5);
      if (b) pins.push([i, b.y]);
      const s = sites.find((q) => block(q) && q.kind !== 'radar' && q.kind !== 'mast' && flat(q, p) < Math.max(q.w, q.d) + 4);
      if (s) pins.push([i, s.y]);
    });
    for (const i of [0, n]) {
      const j = done.find((q) => flat(q, at[i]) < 5);
      if (j) pins.push([i, j.y]);
    }
    // As close to the ground as the grade allows, halfway between cutting and filling
    const [low, high] = [[...y], [...y]];
    for (let i = 1; i <= n; i++) [low[i], high[i]] = [Math.min(low[i], low[i - 1] + GRADE * ds), Math.max(high[i], high[i - 1] - GRADE * ds)];
    for (let i = n - 1; i >= 0; i--) [low[i], high[i]] = [Math.min(low[i], low[i + 1] + GRADE * ds), Math.max(high[i], high[i + 1] - GRADE * ds)];
    for (let i = 0; i <= n; i++) {
      let v = (low[i] + high[i]) / 2;
      let [a, b] = [-99, 99];
      for (const [k, py] of pins) {
        a = Math.max(a, py - GRADE * 1.5 * ds * Math.abs(i - k));
        b = Math.min(b, py + GRADE * 1.5 * ds * Math.abs(i - k));
      }
      v = clamp(v, a, Math.max(a, b));
      y[i] = v;
    }
    const points = at.map((p, i) => ({ x: p.x, z: p.z, v: y[i] }));
    // The road is not drawn into the river under its own bridges
    let part: typeof points = [];
    const flush = () => {
      if (part.length > 1) (road.kind === 'road' ? roadway : trackway).draw(part, 46);
      part = [];
    };
    for (const p of points) {
      if (bridges.some((b) => flat(b, p) < b.half - 1)) flush();
      else part.push(p);
    }
    flush();
    points.forEach((p) => done.push({ x: p.x, z: p.z, y: p.v }));
  }
  for (let k = 0; k < SIDE * SIDE; k++) {
    const [a, b] = [roadway.far[k], trackway.far[k]];
    if (a > 46 && b > 46) continue;
    const [d, y] = a < b + 3 ? [a, roadway.val[k]] : [b, trackway.val[k]];
    const wide = a < b + 3 ? 6 : 4.4;
    const w = smooth(wide + clamp(6 + Math.abs(h[k] - y) * 1.7, 8, 38), wide, d) * smooth(-1, 6, bank.far[k]);
    h[k] = mix(h[k], y, w);
  }
  // Yards again, where a road's bank spilled into them
  for (const s of sites) {
    if (!block(s)) continue;
    const [c, q] = [Math.cos(s.yaw), Math.sin(s.yaw)];
    around(s, Math.hypot(s.w, s.d) + 6, (k, x, z) => {
      const [dx, dz] = [x - s.x, z - s.z];
      const [a, b] = [Math.abs(dx * c - dz * q) - s.w, Math.abs(dx * q + dz * c) - s.d];
      if (s.kind === 'port' && dx * q + dz * c < -s.d - 4) return;
      h[k] = mix(h[k], s.y, smooth(5, 1, Math.max(a, b)));
    });
  }

  // ---------- dunes, now that everything they must leave alone is in its place ----------
  const close = (p: Spot, far: number) => fields.some((e) => flat(e, p) < e.r * 1.7 + far);
  const [fenced, rocks] = [sites.filter((s) => close(s, Math.max(s.w, s.d) + 52)), tables.filter((t) => close(t.p, t.r + 30))];
  const clearing = (p: Spot) => {
    let w = 1;
    for (const s of fenced) w = Math.min(w, smooth(14, 52, flat(s, p) - Math.max(s.w, s.d)));
    for (const t of rocks) if (Math.abs(t.p.x - p.x) < t.r + 30 && Math.abs(t.p.z - p.z) < t.r + 30) w = Math.min(w, smooth(-6, 24, flat(t.p, p) - t.r));
    return w;
  };
  const dunes = oil ? null : heap(h, fields, r, inland + span(-0.7, 0.7), S + 50,
    (k, p) => {
      const w = smooth(9, 36, Math.min(roadway.far[k], trackway.far[k])) * smooth(20, 60, bank.far[k]) * smooth(8, 34, wadi.far[k]);
      return w > 0 ? w * clearing(p) : 0;
    },
    (x, z) => Math.pow(0.5 + 0.5 * Math.sin((x * 0.8 + z * 0.35) * 0.055 + warp.at(x, z)), 1.7) * (0.7 + 4.6 * sandy.at(x, z)));

  // ---------- standing things ----------
  const props = new Props().hold('tent', 'crates', 'sandbags', 'barrels', 'water_tower', 'pole');
  const blocks: Block[] = [];
  const units: Unit[] = [];
  const put = (name: string, x: number, y: number, z: number, yaw = 0, s = 1) => props.put(name, x, y, z, yaw, s);
  for (const [s, l] of layouts) build(l, s, { units, blocks, put });
  {
    // The quay along the port's water side
    for (let x = -54; x <= 54; x += 12) {
      const p = turned(port, x, -port.d - 4.5);
      put('quay', p.x, port.y, p.z, port.yaw + Math.PI);
      blocks.push({ ...p, w: 6.1, d: 4.5, yaw: port.yaw, top: port.y });
    }
  }
  const solids: { x: number; z: number; r: number }[] = [];
  const stand = (name: string, p: Spot, yaw: number, y = height(p)) => {
    put(name, p.x, y, p.z, yaw);
    const s = SCENERY[name];
    if (s) {
      blocks.push({ ...p, w: s[0], d: s[1], yaw, top: y + s[2] });
      solids.push({ ...p, r: Math.hypot(s[0], s[1]) });
    }
  };
  const clearOf = (p: Spot, size: number, gap = 1.5) => !solids.some((s) => flat(s, p) < s.r + size + gap) && bank.at(p) > size + 6 && dry(p) > size + 12;

  let pipes: Pipe[] = [];
  if (oil) oilworks();
  /** Burning wells, platforms out in the gulf, and pipelines from every field to the refinery. */
  function oilworks(): void {
    for (const p of burning) {
      level2(p, 9);
      put('wellhead', p.x, height(p), p.z, r() * 6);
      solids.push({ ...p, r: 9 });
    }
    const deep = [mouthV - 420, mouthV - 130, refV - 60].map((v, i) => ({ v: v + span(-60, 60), s: -span(170, 215) - i * 14 }));
    deep.forEach(({ v, s }, i) => {
      const p = shoreSpot(v, s);
      if (Math.max(Math.abs(p.x), Math.abs(p.z)) > EDGE - 40 || height(p) > -4 || !free(p, 14, 90)) return;
      const yaw = inland + pick([0, Q, Math.PI, -Q]);
      sites.push({ kind: 'platform', name: `Platform ${'ABC'[i]}`, ...p, y: 0, yaw, w: 14, d: 14 });
      stand('platform', p, yaw, 0);
    });
    const ref = sites.find((s) => s.kind === 'refinery')!;
    // Under rivers they go where no bridge is
    const clear = spans.filter((s) => !s.used && !nearBridge(s.mid, 40));
    const under = new Map([...shortcuts].map(([k, l]) => [k, l.filter((c) => clear.some((s) => (s.from === k && s.to === c.to) || (s.to === k && s.from === c.to)))]));
    pipes = layPipes(sites.filter((s) => s.kind === 'field' || s.kind === 'depot'), ref, { grid, base, shortcuts: under, open, height, roadway, trackway, bank, sites, solids, props });
  }

  // Checkpoints watch the bridges
  let posts = 0;
  for (const b of bridges) {
    const road = roads.find((q) => q.kind === 'road' && q.points.some((p) => flat(p, b) < 12));
    if (!road || posts > 3) continue;
    const line = new Line(road.points);
    const s = line.near(b) + (b.half + 26) * (r() < 0.5 ? -1 : 1);
    if (s < 10 || s > line.length - 10) continue;
    const p = line.place(s);
    if (sites.some((q) => flat(q, p) < Math.max(q.w, q.d) + 30)) continue;
    posts++;
    const c: Site = { kind: 'checkpoint', name: 'Checkpoint', x: p.x, z: p.z, y: height(p), yaw: p.yaw, w: 12, d: 10 };
    sites.push(c);
    put('barrier', p.x, c.y, p.z, p.yaw);
    solids.push({ x: p.x, z: p.z, r: 12 });
    for (const [kind, x, z] of [['trooper', 5, 3], ['trooper', -6, -3], ['pickup', -9, 8]] as const) {
      const q = turned(c, x, z);
      if (bank.at(q) > 5) units.push({ kind, ...q, yaw: p.yaw + x });
    }
    const q = turned(c, 10, -6);
    put('sandbags', q.x, height(q), q.z, p.yaw + 0.5);
  }

  houses(towns, { r, roads, roadway, trackway, solids, bank: (p) => bank.at(p), dry, height, bumps, stand, put, clearOf });
  // The fishing town's piers and boats
  {
    const v = V(towns[0]);
    const sea = inland + Math.PI;
    for (const off of [-26, 22]) {
      const s0 = shoreSpot(v + off, 9);
      for (let k = 0; k < 3; k++) put('pier', s0.x + Math.sin(sea) * (6 + k * 12), 1.7, s0.z + Math.cos(sea) * (6 + k * 12), sea);
      for (let k = 0; k < 3; k++) {
        const b = { x: s0.x + Math.sin(sea) * (24 + k * 9) + Math.cos(sea) * (k % 2 ? 5 : -5), z: s0.z + Math.cos(sea) * (24 + k * 9) - Math.sin(sea) * (k % 2 ? 5 : -5) };
        put('boat', b.x, 0, b.z, sea + span(-0.3, 0.3) + (k % 2 ? Math.PI : 0));
      }
    }
    for (let i = 0; i < 7; i++) {
      const b = shoreSpot(v + span(-330, 330), -span(60, 210));
      if (Math.max(Math.abs(b.x), Math.abs(b.z)) < HALF && Math.abs(V(b) - portV) > 200) put('boat', b.x, 0, b.z, r() * 6.3);
    }
  }
  // Landmarks, so that you know where you are
  const landmark = (name: string, what: string, p: Spot, yaw: number, size: number) => {
    if (!free(p, size, 30) || Math.min(roadway.at(p), trackway.at(p)) < size + 6 || bank.at(p) < size) return;
    sites.push({ kind: 'landmark', name, ...p, y: height(p), yaw, w: size, d: size });
    if (what === 'ruin') level2(p, size);
    stand(what, p, yaw, height(p) - 0.2);
    solids.push({ ...p, r: size });
  };
  function level2(p: Spot, size: number): void {
    const y = height(p);
    around(p, size + 14, (k, x, z) => (h[k] = mix(h[k], y, smooth(size + 14, size, Math.hypot(x - p.x, z - p.z)))));
  }
  let head = -700;
  for (let v = -700; v < 640; v += 10) if (coastAt(v) < coastAt(head) && Math.abs(v - mouthV) > 90) head = v;
  landmark('Lighthouse', 'lighthouse', shoreSpot(head, 30), inland, 9);
  for (let i = 0; i < 30; i++) {
    const v = span(-650, 620);
    if (Math.abs(v - mouthV) < 90 || Math.abs(v - V(towns[0])) < 130 || Math.abs(v - head) < 120 || cliffy.at(shoreSpot(v, 0).x, shoreSpot(v, 0).z) > 0.1) continue;
    landmark('Wreck', 'shipwreck', shoreSpot(v, 1), inland + Q + span(-0.5, 0.5), 20);
    break;
  }
  const old = best(200, 20, 90, [700, 2100], (p) => bumps(p, 16, 16) * 8 + r() * 30);
  if (old) landmark('Old fort', 'ruin', old, span(-0.4, 0.4), 16);
  const life = oil ? null : inhabit({
    r, h, salt: S + 50, beds, fields, height, bumps, road: (p) => Math.min(roadway.at(p), trackway.at(p)), bank: (p) => bank.at(p), dry, wadi: (p) => wadi.at(p),
    free: (p, size, gap) => free(p, size, gap) && !tables.some((t) => flat(t.p, p) < t.r + size * 0.6), clearOf, around, put, stand,
    walls: () => [...solids.map((s) => ({ ...s, r: s.r + 5 })), ...sites.filter((s) => s.kind !== 'landmark').map((s) => ({ x: s.x, z: s.z, r: Math.max(s.w, s.d) + 20 })), ...tables.map((t) => ({ ...t.p, r: t.r * 0.9 }))],
    hold: (p, size) => solids.push({ ...p, r: size }),
    name: (name, p, size) => sites.push({ kind: 'landmark', name, ...p, y: height(p), yaw: 0, w: size, d: size }), spot: () => world(span(440, 2200), span(-1030, 1030)),
  });

  // ---------- fields along the water ----------
  const more = new Uint8Array(SIDE * SIDE * 4);
  for (let i = 0; i < 260; i++) {
    const t = pick(towns);
    const a = r() * 6.28;
    const d = t.w + span(8, 170);
    const p = { x: t.x + Math.sin(a) * d, z: t.z + Math.cos(a) * d };
    const [w, dd] = [span(13, 24), span(10, 17)];
    const size = Math.hypot(w, dd);
    if (bank.at(p) < size * 0.8 + 8 || bank.at(p) > 150 || dry(p) < size + 60 || !free(p, 0, 6) || solids.some((s) => flat(s, p) < s.r + size * 0.8) || bumps(p, w, dd) > 2.4) continue;
    if (Math.min(roadway.at(p), trackway.at(p)) < size * 0.8 + 6 || height(p) > 12) continue;
    const yaw = r() < 0.5 ? 0 : Q;
    const [c, q] = [Math.cos(yaw), Math.sin(yaw)];
    const shade = 90 + r() * 165;
    around(p, size + 2, (k, x, z) => {
      const [dx, dz] = [x - p.x, z - p.z];
      if (Math.abs(dx * c - dz * q) < w && Math.abs(dx * q + dz * c) < dd) more[k * 4] = shade;
    });
    solids.push({ ...p, r: size * 0.75 });
  }

  const paint = new Uint8Array(SIDE * SIDE * 4);
  const crash = sites.find((s) => s.kind === 'crash');
  const finish = () => {
  // ---------- paint ----------
  for (let j = 0; j < SIDE; j++)
    for (let i = 0; i < SIDE; i++) {
      const [x, z, k] = [i * CELL - HALF, j * CELL - HALF, (j * SIDE + i) * 4];
      const c = k / 4;
      const [a, b, d, w] = [roadway.far[c], trackway.far[c], bank.far[c], wadi.far[c]];
      if (a < 8) paint[k] = 255 * smooth(5.2, 3.4, a + noise(x * 0.4, z * 0.4, 5) * 0.7);
      if (b < 6) paint[k + 1] = 255 * smooth(3.6, 1.6, b + noise(x * 0.3, z * 0.3, 6) * 0.8);
      if (d < 50) paint[k + 2] = 255 * smooth(30, 5, d + noise(x * 0.07, z * 0.07, 7) * 11);
      if (w < 16) more[k + 1] = 255 * smooth(7, -1, w + noise(x * 0.1, z * 0.1, 8) * 3);
      more[k + 3] = rocky[c] * 255;
      // Too little to be a field: the ground's shader takes it for drifting sand
      if (dunes && !more[k]) more[k] = 26 * smooth(0.05, 0.6, dunes[c]);
    }
  for (const s of sites) {
    if (s.kind === 'landmark' || s.kind === 'crash' || s.kind === 'platform') continue;
    const [c, q] = [Math.cos(s.yaw), Math.sin(s.yaw)];
    around(s, Math.hypot(s.w, s.d) + 20, (k, x, z) => {
      const [dx, dz] = [x - s.x, z - s.z];
      const n = noise(x * 0.12, z * 0.12, 8) * 0.12;
      const o = s.kind === 'town' ? Math.hypot(dx, dz) / s.w + noise(x * 0.03, z * 0.03, 9) * 0.35 : Math.max(Math.abs(dx * c - dz * q) / s.w, Math.abs(dx * q + dz * c) / s.d);
      if (s.kind === 'port' && dx * q + dz * c < -s.d - 3) return;
      paint[k * 4 + 3] = Math.max(paint[k * 4 + 3], 255 * (s.kind === 'town' ? 0.75 * smooth(1.05, 0.6, o + n) : smooth(1.12, 0.92, o + n)));
    });
  }
  // Green round the pools
  for (const p of life?.pools ?? [])
    around(p, GREEN + 14, (k, x, z) => {
      const d = Math.hypot(x - p.x, z - p.z) + noise(x * 0.08, z * 0.08, S + 70) * 8;
      paint[k * 4 + 2] = Math.max(paint[k * 4 + 2], 255 * smooth(GREEN + 4, GREEN - 14, d));
      more[k * 4 + 1] *= smooth(GREEN - 8, GREEN + 8, d);
    });
  openSky(h, SIDE, CELL, more);

  // ---------- poles along the roads ----------
  for (const road of roads) {
    if (road.kind !== 'road') continue;
    const line = new Line(road.points);
    for (let d = 20; d < line.length; d += 42) {
      const p = line.place(d);
      const at = turned(p, -8.5, 0);
      if (nearBridge(p, 6) || roadway.at(at) < 7 || !free(at, 0, 3) || solids.some((s) => flat(s, at) < s.r)) continue;
      put('pole', at.x, height(at) - 0.1, at.z, p.yaw);
    }
  }

  // ---------- rocks and plants ----------
  const taken = new Uint8Array(SIDE * SIDE);
  for (const s of solids) around(s, s.r, (k, x, z) => { if (Math.hypot(x - s.x, z - s.z) < s.r) taken[k] = 1; });
  if (crash) around(crash, 14, (k) => (taken[k] = 1));
  const thick = new Slow((x, z) => smooth(0.2, 0.6, noise(x * 0.025, z * 0.025, S + 21)));
  for (let i = 0; i < 560000; i++) {
    const [x, z] = [(r() - 0.5) * (HALF * 2 - 20), (r() - 0.5) * (HALF * 2 - 20)];
    const k = Math.round((z + HALF) / CELL) * SIDE + Math.round((x + HALF) / CELL);
    const y = h[k];
    if (y < 0.5 || taken[k] || paint[k * 4] > 5 || paint[k * 4 + 1] > 5 || paint[k * 4 + 3] > 150 || more[k * 4]) continue;
    const dice = r();
    if (dice > 0.36 && dice < 0.93) continue;
    const m = 4 * SIDE;
    if (k < m || k > SIDE * SIDE - m - 1) continue;
    const steep = Math.hypot(h[k + 1] - h[k - 1], h[k + SIDE] - h[k - SIDE]) / 4;
    if (steep > 0.5) continue;
    const wet = paint[k * 4 + 2] / 255;
    // Fallen rock lies at the feet of cliffs
    const foot = Math.max(h[k + 4], h[k - 4], h[k + m], h[k - m]) - y > 5;
    if (foot && dice < 0.36) put(`rock_${(r() * 4) | 0}`, x, y - 0.2, z, r() * 6.3, 0.5 + r() * r() * 2.6);
    else if (steep < 0.4 && dice < 0.012 + more[k * 4 + 1] / 9000) put(`rock_${(r() * 4) | 0}`, x, y - 0.1, z, r() * 6.3, 0.3 + r() * 0.9);
    else if (y > 1.6 && y < 27 && dice < 0.026 + wet * 0.3 + thick.at(x, z) * 0.12) put(`bush_${r() < 0.3 + wet * 0.6 ? 1 : 0}`, x, y - 0.05, z, r() * 6.3, 0.7 + r() * 1.1);
    else if (wet > 0.4 && y > 1.6 && y < 14 && dice > 0.94) put(`palm_${(r() * 3) | 0}`, x, y - 0.1, z, r() * 6.3, 0.85 + r() * 0.4);
  }
  zone.props = props.done();
  if (oil) [zone.lean, zone.pipes] = [props.leaning(), pipes];
  };
  const crew: Spot[] = [];
  if (crash) {
    put('downed', crash.x + 4, crash.y, crash.z - 5, 2.2);
    crew.push({ x: crash.x - 7, z: crash.z + 4 }, { x: crash.x - 9, z: crash.z + 1 });
  }

  // ---------- what there is to do ----------
  const objectives: Objective[] = [];
  const add = (job: Objective['job'], name: string, p: Spot | undefined | null) => {
    if (p && objectives.length < 6 && !objectives.some((o) => flat(o, p) < 150)) objectives.push({ job, name, x: p.x, z: p.z });
  };
  const get = (k: SiteKind) => sites.find((s) => s.kind === k);
  const zone: Zone = {
    seed, tries, name: oil ? 'Oil fields' : 'Desert coast', half: HALF, cell: CELL, side: SIDE, edge: EDGE, h, paint, more, roads, bridges, sites, blocks, units, crew, props: {}, home: { x: home.x, z: home.z },
    anchorage: oil ? null : world(portC - 150, portV), objectives, ...(oil ? { night: true, hard: 3 } : { mercy: { aim: 5, lock: 2.1 } }), mission: false, faults: [], ...(life ? { settled: life.settled, trail: life.trail } : {}),
  };
  const trip = convoy(zone);
  add('destroy', 'Knock out a radar', get('radar'));
  add('rescue', 'Free the prisoners', get('prison'));
  add('capture', 'Lift out the radio codes', get('mast'));
  add('hunt', 'Stop the convoy', trip?.[Math.floor(trip.length / 2)]);
  add('protect', `Defend ${towns[1]?.name ?? towns[0].name}`, towns[1] ?? towns[0]);
  add('destroy', 'Burn the fuel depot', get('depot'));
  add('destroy', 'Black out the power station', get('power'));
  add('rescue', 'Bring back the downed crew', crash);
  return { zone, finish };
}

/** Makes maps from one seed until one passes every check. */
export function makeCoast(seed: number, most = 14): Zone {
  let best: ReturnType<typeof attempt> | null = null;
  for (let tries = 0; tries < most; tries++) {
    let made: ReturnType<typeof attempt>;
    try {
      made = attempt(seed, tries);
    } catch (e) {
      if (e instanceof TypeError || e instanceof RangeError) throw e;
      continue;
    }
    made.zone.faults = check(made.zone);
    if (!best || made.zone.faults.length < best.zone.faults.length) best = made;
    if (!made.zone.faults.length) break;
  }
  if (!best) throw new Error(`Seed ${seed} makes no map`);
  best.finish();
  return best.zone;
}
export { attempt };
