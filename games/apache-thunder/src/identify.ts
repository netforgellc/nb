import { Vector3 } from 'three';
import { MAKES } from './scenery';
import { civil, SPECS, type Kind, type Sim } from './sim';
import { clamp, flat, mix, type Point } from './util';
import type { View } from './view';

const vehicles: Partial<Record<Kind, string>> = {
  pickup: 'GUN TRUCK', tank: 'TANK', lorry: 'TRUCK', tanker: 'TANKER', staff: 'STAFF CAR', car: 'CAR',
  hind: 'HIND', viper: 'VIPER', gunboat: 'GUNBOAT', junk: 'LONGBOAT', fisher: 'FISHER',
  loco: 'ENGINE', wagon: 'WAGON', coach: 'COACH', flak: 'AA', sam: 'SAM', naval: 'GUN',
};
const red = '#ff9477', blue = '#80eaff', gold = '#ffdb80';
interface Mark {
  key: object;
  x: number; y: number; r: number;
  text: string; color: string;
}

/** One pulse per pass. Keep only the debounce key, never a position or weapon target. */
class Pulse {
  private key?: object;
  private start = 0;

  show(p: CanvasRenderingContext2D, m: Mark | undefined, t: number, u: number, top: number, bottom: number) {
    if (m?.key !== this.key) {
      this.key = m?.key;
      this.start = t;
    }
    if (!m || t - this.start >= 1.35) return;
    const { x, y, r, text, color } = m;
    const size = Math.max(11, Math.round(14 * u));
    const offset = Math.max(28 * u, r) + size;
    const ty = y - offset < top + size ? y + offset : y - offset;
    if (ty > bottom - size) return;
    p.save();
    p.globalAlpha = clamp((1.35 - (t - this.start)) * 3);
    p.beginPath();
    p.rect(0, top, p.canvas.width, bottom - top);
    p.clip();
    p.beginPath();
    const tick = Math.min(9 * u, r * .55);
    for (const i of [-1, 1]) for (const j of [-1, 1]) {
      p.moveTo(x + i * (r - tick), y + j * r);
      p.lineTo(x + i * r, y + j * r);
      p.lineTo(x + i * r, y + j * (r - tick));
    }
    p.font = `bold ${size}px B612, monospace`;
    p.textBaseline = 'middle';
    p.textAlign = 'center';
    const margin = text.length * size * .34 + 4;
    const tx = clamp(x, margin, p.canvas.width - margin);
    p.strokeStyle = '#07180fe0';
    p.lineWidth = 4;
    p.stroke();
    p.strokeText(text, tx, ty);
    p.lineWidth = Math.max(1.5, 1.7 * u);
    p.strokeStyle = p.fillStyle = color;
    p.stroke();
    p.fillText(text, tx, ty);
    p.restore();
  }
}

// Home props aren't destructible, so they have no entry in Scenery.things.
function parked(s: Sim) {
  const list = [];
  for (const name of ['jeep', 'camp_truck', 'car', 'boat']) {
    const a = s.zone.props[name];
    if (!a) continue;
    const friendly = name === 'jeep' || name === 'camp_truck';
    const text = friendly ? (name === 'jeep' ? 'FRIENDLY · JEEP' : 'FRIENDLY · TRUCK') : `CIVILIAN · ${name.toUpperCase()}`;
    for (let i = 0; i < a.length; i += 5) {
      const id = s.land.things.ids[name]?.[i / 5] ?? -1;
      list.push({ x: a[i], y: a[i + 1], z: a[i + 2], tall: MAKES[name].tall * a[i + 4], r: MAKES[name].d * a[i + 4], id, text, color: friendly ? blue : gold });
    }
  }
  return list;
}

// Land.clear intentionally skips the last few meters. A low wall there still masks the sight.
function obstruction(s: Sim, eye: Point, at: Point, own: number): 'cover' | 'deck' | null {
  if (s.land.things.along(eye, at).some(({ t }) => !t.make.light && t.id !== own)) return 'cover';
  const n = Math.ceil(flat(eye, at) * 2);
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const x = mix(eye.x, at.x, t), y = mix(eye.y, at.y, t), z = mix(eye.z, at.z, t);
    const top = s.land.top(x, z);
    if (top < y) continue;
    // The first obstacle must actually be a rotated hull or deckhouse, not a ridge on the way there.
    if (s.ship) for (const b of s.land.moving) {
      if (b.top !== top) continue;
      const dx = x - b.x, dz = z - b.z, c = Math.cos(b.yaw), a = Math.sin(b.yaw);
      if (Math.abs(dx * c - dz * a) < b.w && Math.abs(dx * a + dz * c) < b.d) return 'deck';
    }
    return 'cover';
  }
  return null;
}

export class Identify {
  private sim?: Sim;
  private parked: ReturnType<typeof parked> = [];
  private contact = new Pulse();
  private pickup = new Pulse();

  draw(p: CanvasRenderingContext2D, s: Sim, v: View, aimX: number, aimY: number, u: number): void {
    const { width: w, height: h } = p.canvas;
    const top = h * .21, bottom = h * (v.seat.zoom ? .8 : .7);
    const camera = v.camera, eye = camera.position;
    const focus = h * camera.projectionMatrix.elements[5] / 2;
    const q = new Vector3();
    let hit: Mark | undefined, nearest = Infinity;
    let load: Mark | undefined, closest = Infinity, climb = false;
    const consider = (key: Point, tall: number, radius: number, text: string, color: string, mode: 'id' | 'ship' | 'pickup' = 'id', own = -1) => {
      const pickup = mode === 'pickup';
      const at = { x: key.x, y: key.y + tall / 2, z: key.z };
      q.copy(at).applyMatrix4(camera.matrixWorldInverse);
      const depth = -q.z;
      if (depth <= camera.near || depth >= (pickup ? closest : nearest)) return;
      q.applyMatrix4(camera.projectionMatrix);
      const x = (q.x + 1) * w / 2, y = (1 - q.y) * h / 2;
      if (x < 0 || x > w || y < top || y > bottom) return;
      const scale = focus / depth;
      if (!pickup && (Math.abs(x - aimX) > radius * scale + 4 * u || Math.abs(y - aimY) > tall * scale / 2 + 4 * u)) return;
      const block = obstruction(s, eye, at, own);
      if (block) {
        if (mode === 'ship' && block === 'deck') climb = true;
        return;
      }
      const mark = { key, x, y, r: clamp(radius * scale + 4 * u, 14 * u, 56 * u), text, color };
      if (pickup) [load, closest] = [mark, depth];
      else [hit, nearest] = [mark, depth];
    };
    const parts = s.ship?.stage && flat(s.ship, eye) < 250 ? s.ship.targets : [];
    for (const f of s.foes) {
      if (!f.alive || f.away || f.asleep || f.hidden || f.tough || flat(eye, f) > 180) continue;
      const { tall, r } = SPECS[f.kind];
      const name = vehicles[f.kind];
      if (f.mount && f.car === undefined) {
        if (parts.includes(f)) consider(f, tall, r, f.mount.toUpperCase(), red, 'ship');
        continue;
      }
      if (!name) continue;
      const side = f.spared ? 'FRIENDLY' : civil(f) ? 'CIVILIAN' : 'HOSTILE';
      consider(f, tall, r, `${side} · ${name}`, f.spared ? blue : civil(f) ? gold : red);
    }
    if (s !== this.sim) {
      this.sim = s;
      this.parked = parked(s);
    }
    for (const a of this.parked) {
      if (flat(a, eye) <= 180 && (a.id < 0 || s.land.things.stands(a.id))) consider(a, a.tall, a.r, a.text, a.color, 'id', a.id);
    }
    const boat = s.boats?.hospital;
    if (boat && (boat.state === 'wait' || boat.state === 'sail') && flat(boat, eye) < 240) consider(boat, 5, 5, 'FRIENDLY · HOSPITAL', blue);
    for (const a of s.crew) {
      if ((a.state === 'wait' || a.state === 'run') && flat(eye, a) < 95) consider(a, 1.8, 1, 'RESCUE · CREW', blue, 'pickup');
    }
    for (const c of s.cargo) {
      if (c.state !== 'ground' || flat(eye, c) >= 95) continue;
      const heavy = c.kind === 'truck' || c.kind === 'tanker' || c.kind === 'skiff';
      consider(c, heavy ? 3 : 1.6, heavy ? 3 : 1.3, `${heavy ? 'LIFT' : 'CRATE'} · ${c.kind.toUpperCase()}`, gold, 'pickup');
    }
    if (!hit && climb) {
      // No part name or bracket through the deck. Put the correction beside the sight.
      p.save();
      p.font = `bold ${Math.max(11, Math.round(14 * u))}px B612, monospace`;
      p.textAlign = 'center';
      p.textBaseline = 'middle';
      p.strokeStyle = '#07180fe0';
      p.lineWidth = 4;
      p.fillStyle = gold;
      const x = clamp(aimX, 80 * u, w - 80 * u), y = clamp(aimY - 68 * u, top + 12, bottom - 12);
      p.strokeText('DECK · CLIMB', x, y);
      p.fillText('DECK · CLIMB', x, y);
      p.restore();
    }
    this.contact.show(p, hit, s.t, u, top, bottom);
    this.pickup.show(p, hit || climb ? undefined : load, s.t, u, top, bottom);
  }
}
