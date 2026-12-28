// The circuit board: solder mask, traces that lead to the hoppers, printing and small parts. The traces are dark, and
// light up only when something happens.
import * as THREE from 'three';
import { HALF_H, HALF_W, PAD_R, rngFrom, type Board, type Rng } from './board';
import { pieces, LOOKS } from './models';
import { dims } from './shade';

interface Line { pts: [number, number][]; hopper: number; from: number }
const PITCH = 0.32;
const CELL = 0.4;

/** Plans bundles of traces that run out from the hoppers, bend by 45 degrees and never cross. */
function plan(board: Board, rng: Rng): { lines: Line[]; vias: [number, number][] } {
  const [W, H] = [Math.ceil((HALF_W * 2) / CELL), Math.ceil((HALF_H * 2) / CELL)];
  const used = new Uint8Array(W * H);
  const cell = (x: number, y: number) => {
    const [i, j] = [Math.floor((x + HALF_W) / CELL), Math.floor((y + HALF_H) / CELL)];
    return i < 1 || j < 1 || i >= W - 1 || j >= H - 1 ? -1 : j * W + i;
  };
  const lines: Line[] = [];
  const vias: [number, number][] = [];
  const cover = (ax: number, ay: number, bx: number, by: number, half: number): number[] | null => {
    const long = Math.hypot(bx - ax, by - ay);
    const [ux, uy] = [(bx - ax) / long, (by - ay) / long];
    const out = new Set<number>();
    for (let t = 0; t <= long; t += CELL / 2)
      for (let s = -half; s <= half; s += CELL / 2) {
        const c = cell(ax + ux * t - uy * s, ay + uy * t + ux * s);
        if (c < 0) return null;
        out.add(c);
      }
    return [...out];
  };
  const run = (x: number, y: number, way: number, n: number, hopper: number, from: number) => {
    const half = ((n - 1) * PITCH) / 2 + 0.25;
    const pts: [number, number][] = [[x, y]];
    const mine = new Set<number>();
    for (let leg = 0; leg < 7; leg++) {
      let done = false;
      for (const turn of leg ? (rng() < 0.5 ? [1, -1, 0] : [-1, 1, 0]) : [0]) {
        const a = ((way + turn) * Math.PI) / 4;
        for (let long = 2.5 + rng() * 6; long > 1.6 && !done; long *= 0.6) {
          const [bx, by] = [x + Math.cos(a) * long, y + Math.sin(a) * long];
          const c = cover(x, y, bx, by, half);
          if (!c || c.some((k) => used[k] && !mine.has(k))) continue;
          c.forEach((k) => mine.add(k));
          [x, y, way, done] = [bx, by, way + turn, true];
          pts.push([x, y]);
        }
        if (done) break;
      }
      if (!done) break;
    }
    if (pts.length < 2) return;
    mine.forEach((k) => (used[k] = 1));
    // Straight runs of the same direction are one leg, then every trace is the middle line moved sideways.
    for (let i = 0; i < n; i++) {
      const off = (i - (n - 1) / 2) * PITCH;
      const side = pts.map(([px, py], k): [number, number] => {
        const before = k ? Math.atan2(py - pts[k - 1][1], px - pts[k - 1][0]) : Math.atan2(pts[1][1] - py, pts[1][0] - px);
        const after = k < pts.length - 1 ? Math.atan2(pts[k + 1][1] - py, pts[k + 1][0] - px) : before;
        const bend = Math.atan2(Math.sin(after - before), Math.cos(after - before));
        const mid = before + bend / 2;
        const r = off / Math.cos(bend / 2);
        return [px - Math.sin(mid) * r, py + Math.cos(mid) * r];
      });
      // Ends at slightly different places, as on a real board
      const [e, f] = [side[side.length - 1], side[side.length - 2]];
      const cut = (rng() * 0.8) / Math.hypot(e[0] - f[0], e[1] - f[1]);
      e[0] += (f[0] - e[0]) * cut;
      e[1] += (f[1] - e[1]) * cut;
      lines.push({ pts: side, hopper, from });
      vias.push([e[0], e[1]]);
      if (from) vias.push([side[0][0], side[0][1]]);
    }
  };
  board.hoppers.forEach((h, k) => {
    for (const way of [0, 1, 2, 3, 4, 5, 6, 7].sort(() => rng() - 0.5)) {
      const a = (way * Math.PI) / 4;
      // From the machine's sides, or from the rim of the pad below it
      const up = way > 4;
      run(h.x + Math.cos(a) * (up ? 1.4 : PAD_R + 0.4), (up ? h.body.y : h.y) + Math.sin(a) * (up ? 1.4 : PAD_R + 0.4), way, 3 + Math.floor(rng() * 4), k, 0);
    }
  });
  for (let i = 0; i < 420 && lines.length < 330; i++) {
    const [x, y] = [(rng() * 2 - 1) * (HALF_W - 2), (rng() * 2 - 1) * (HALF_H - 2)];
    const near = board.hoppers.map((h) => Math.hypot(h.x - x, h.y - y));
    const k = near.indexOf(Math.min(...near));
    run(x, y, Math.floor(rng() * 8), 1 + Math.floor(rng() * 5), k, near[k]);
  }
  return { lines, vias };
}

/** Flat ribbons along the traces. `d` is how far along from the hopper, `side` goes from -1 to 1 across. */
function ribbons(lines: Line[], half: number, y: number): THREE.BufferGeometry {
  const [pos, info, index]: number[][] = [[], [], []];
  for (const { pts, hopper, from } of lines) {
    let d = from;
    pts.forEach(([x, z], i) => {
      const [p, n] = [pts[Math.max(0, i - 1)], pts[Math.min(pts.length - 1, i + 1)]];
      if (i) d += Math.hypot(x - p[0], z - p[1]);
      const [a, b] = [Math.atan2(z - p[1], x - p[0]), Math.atan2(n[1] - z, n[0] - x)];
      const [from, to] = [i ? a : b, i < pts.length - 1 ? b : a];
      const bend = Math.atan2(Math.sin(to - from), Math.cos(to - from));
      const r = half / Math.cos(bend / 2);
      const [sx, sz] = [-Math.sin(from + bend / 2) * r, Math.cos(from + bend / 2) * r];
      const at = pos.length / 3;
      pos.push(x + sx, y, z + sz, x - sx, y, z - sz);
      info.push(d, 1, hopper, d, -1, hopper);
      if (i) index.push(at - 2, at, at - 1, at - 1, at, at + 1);
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('info', new THREE.Float32BufferAttribute(info, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(index);
  return g;
}

const flat = (color: string, rough: number, metal = 0, shine = 1) => dims(new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, envMapIntensity: shine, side: THREE.DoubleSide }));

export class Ground {
  readonly root = new THREE.Group();
  /** The colors of the small lights, shared with copies of the board. */
  get lights(): THREE.InstancedBufferAttribute | null {
    return this.lens.instanceColor;
  }
  readonly u = { uOpen: { value: 0 }, uWake: { value: -1 }, uWave: { value: new THREE.Vector3(0, 0, -1) }, uWaveAt: { value: 0 } };
  private lens: THREE.InstancedMesh;
  private leds = 0;

  constructor(board: Board, seed: number) {
    const rng = rngFrom(seed + 77);
    const base = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, HALF_H * 2, 64, 48).rotateX(-Math.PI / 2), dims(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, envMapIntensity: 0.4 })));
    const at = base.geometry.attributes.position;
    const tone = new Float32Array(at.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < at.count; i++) {
      const k = 0.92 + 0.16 * Math.sin(at.getX(i) * 0.31 + seed) * Math.sin(at.getZ(i) * 0.27 + 1);
      c.set('#07331f').multiplyScalar(k).toArray(tone, i * 3);
    }
    base.geometry.setAttribute('color', new THREE.BufferAttribute(tone, 3));
    base.receiveShadow = true;
    this.root.add(base);

    const { lines, vias } = plan(board, rng);
    const traces = new THREE.Mesh(ribbons(lines, 0.055, 0.008), flat('#54431f', 0.5, 0.6, 1));
    traces.receiveShadow = true;
    const pulses = new THREE.Mesh(
      ribbons(lines, 0.26, 0.02),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: this.u,
        vertexShader: 'attribute vec3 info; varying vec3 vInfo; varying vec2 vAt; void main() { vInfo = info; vAt = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: `
          varying vec3 vInfo;
          varying vec2 vAt;
          uniform float uOpen, uWake, uWaveAt;
          uniform vec3 uWave;
          void main() {
            // Once, when a hopper opens: light runs out from it along its own traces, and fades behind.
            float behind = uWake - vInfo.x;
            float pulse = step(0., uWake) * step(0., behind) * exp(-behind * .16) * step(abs(vInfo.z - uOpen), .5);
            float ring = exp(-pow((distance(vAt, uWave.xy) - uWaveAt) * .7, 2.)) * step(0., uWave.z);
            float across = abs(vInfo.y);
            float core = smoothstep(.3, .1, across);
            float halo = exp(-across * across * 7.) * .3;
            vec3 color = mix(vec3(.45, 1., .2), vec3(1., .85, .35), ring);
            gl_FragColor = vec4(color * (core * .75 + halo * .7) * (pulse + ring * .8), 1.);
            #include <colorspace_fragment>
          }`,
      }),
    );
    pulses.renderOrder = 1;
    this.root.add(traces, pulses);

    const dot = (r0: number, r1: number, list: [number, number][], look: THREE.Material, y: number) => {
      const m = new THREE.InstancedMesh((r0 ? new THREE.RingGeometry(r0, r1, 14) : new THREE.CircleGeometry(r1, 14)).rotateX(-Math.PI / 2), look, list.length);
      list.forEach(([x, z], i) => m.setMatrixAt(i, new THREE.Matrix4().setPosition(x, y, z)));
      m.receiveShadow = true;
      this.root.add(m);
    };
    dot(0, 0.17, vias, flat('#d9a63c', 0.3, 0.9, 1.4), 0.011);
    dot(0, 0.075, vias, dims(new THREE.MeshBasicMaterial({ color: '#04120b' })), 0.014);

    this.print(board, seed);
    this.lens = this.bits(board, rng);
  }

  /** White lettering and outlines, as printed on a real board. */
  private print(board: Board, seed: number): void {
    const white = dims(new THREE.MeshBasicMaterial({ color: '#6f8577' }));
    const lines: THREE.Matrix4[] = [];
    const box = (x: number, y: number, hw: number, hh: number) => {
      const [t, gap] = [0.03, 0.24];
      for (const [bx, by, w, h] of [[x, y - hh - gap, hw + gap, t], [x, y + hh + gap, hw + gap, t], [x - hw - gap, y, t, hh + gap], [x + hw + gap, y, t, hh + gap]]) {
        lines.push(new THREE.Matrix4().makeScale(w * 2, 1, h * 2).setPosition(bx, 0.013, by));
      }
    };
    const write = (words: string, x: number, y: number, high: number, bright = 1) => {
      const c = document.createElement('canvas');
      const g = c.getContext('2d')!;
      const font = '700 96px ui-sans-serif, system-ui, "DejaVu Sans", sans-serif';
      g.font = font;
      [c.width, c.height] = [Math.ceil(g.measureText(words).width) + 12, 120];
      g.font = font;
      g.fillStyle = '#c8d8cc';
      g.textBaseline = 'middle';
      g.fillText(words, 6, 64);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      const m = new THREE.Mesh(new THREE.PlaneGeometry((high * c.width) / 120, high).rotateX(-Math.PI / 2), dims(new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0.5 * bright, depthWrite: false })));
      m.position.set(x, 0.015, y);
      this.root.add(m);
    };
    const n = { chip: 0, capacitor: 0, resistor: 0, hopper: 0 };
    for (const p of board.parts) {
      const no = ++n[p.kind];
      if (p.kind === 'hopper') continue;
      box(p.x, p.y, p.hw, p.hh);
      write(`${{ chip: 'U', capacitor: 'C', resistor: 'R' }[p.kind]}${no + 10}`, p.x - p.hw + 0.2, p.y + p.hh + 0.65, 0.55);
    }
    const all = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), white, lines.length);
    lines.forEach((l, i) => all.setMatrixAt(i, l));
    this.root.add(all);
    board.hoppers.forEach((h, i) => write(`J${i + 1}`, h.x - 2.4, h.y - 1.3, 0.8));
    write('GLITCH HARVEST', board.start.x, board.start.y + 4.2, 1.9);
    write(`NB-005  REV ${String.fromCharCode(65 + (seed % 26))}`, board.start.x, board.start.y + 5.7, 0.8, 0.8);
  }

  /** Tiny parts and blinking lights. They are only for show and never in the way. */
  private bits(board: Board, rng: Rng): THREE.InstancedMesh {
    const spots: Record<'smd' | 'cap_smd' | 'led', THREE.Matrix4[]> = { smd: [], cap_smd: [], led: [] };
    const free = (x: number, y: number) =>
      board.parts.every((p) => Math.abs(p.x - x) > p.hw + 0.7 || Math.abs(p.y - y) > p.hh + 0.7) && board.hoppers.every((h) => Math.hypot(h.x - x, h.y - y) > PAD_R + 0.8);
    for (let i = 0; i < 46; i++) {
      const [x, y] = [(rng() * 2 - 1) * (HALF_W - 2), (rng() * 2 - 1) * (HALF_H - 2)];
      const kind = (['smd', 'cap_smd', 'led'] as const)[Math.floor(rng() * 3)];
      const turn = rng() < 0.5 ? 0 : Math.PI / 2;
      // In small neat rows
      for (let k = 0, many = kind === 'led' ? 1 + Math.floor(rng() * 3) : 1 + Math.floor(rng() * 4); k < many; k++) {
        const [px, py] = turn ? [x + k * 0.75, y] : [x, y + k * 0.75];
        if (free(px, py) && Math.abs(px) < HALF_W - 1 && Math.abs(py) < HALF_H - 1) spots[kind].push(new THREE.Matrix4().makeRotationY(turn).setPosition(px, 0, py));
      }
    }
    for (const kind of ['smd', 'cap_smd', 'led'] as const)
      for (const p of pieces(kind)) {
        const m = new THREE.InstancedMesh(p.geometry, LOOKS[p.look], spots[kind].length);
        spots[kind].forEach((s, i) => m.setMatrixAt(i, s));
        m.castShadow = m.receiveShadow = true;
        this.root.add(m);
      }
    this.leds = spots.led.length;
    const lens = new THREE.InstancedMesh(pieces('led_lens')[0].geometry, new THREE.MeshBasicMaterial({ toneMapped: false }), this.leds);
    spots.led.forEach((s, i) => {
      lens.setMatrixAt(i, s);
      lens.setColorAt(i, new THREE.Color());
    });
    lens.name = 'lens';
    this.root.add(lens);
    return lens;
  }

  /** `wake` is how far the light of a newly opened hopper has run, or -1. */
  update(time: number, open: number, wake: number): void {
    this.u.uWake.value = wake;
    this.u.uOpen.value = open;
    const c = new THREE.Color();
    // Slow and out of step. Never a flash.
    for (let i = 0; i < this.leds; i++) this.lens.setColorAt(i, c.set(['#ff3b3b', '#39ff6a', '#ffb52e', '#4aa8ff'][i % 4]).multiplyScalar(0.25 + 0.95 * Math.max(0, Math.sin(time * (0.7 + (i % 5) * 0.2) + i * 2.1))));
    if (this.lens.instanceColor) this.lens.instanceColor.needsUpdate = true;
  }
}
