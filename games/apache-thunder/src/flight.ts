import { Identify } from './identify';
import { Nav } from './nav';
import { clamp, flat, type Spot } from './util';
import { SPECS, rocketReady, type Sim, type Command } from './sim';
import type { Controls, Weapon } from './input';
import type { View } from './view';
import type { Sound } from './sound';
import type { Hud } from './hud';

const key = 'apache.desktop.seat';
const arms: Weapon[] = ['gun', 'rocket', 'missile'];
const green = '#9bffab',
  gold = '#ffc261';
const bearing = (a: Spot, b: Spot) => Math.atan2(b.x - a.x, b.z - a.z);
const degrees = (n: number) => ((Math.round((n * 180) / Math.PI) % 360) + 360) % 360;

const clock = (a: number) => Math.round(degrees(-a) / 30) % 12 || 12;

/** Only translate desktop intent. No simulation time or position is changed here. */
export class Flight {
  enabled = !matchMedia('(pointer: coarse)').matches && localStorage.getItem(key) !== 'out';
  private aimYaw = 0;
  private identify = new Identify();
  private nav = new Nav();
  saved = false;
  panel = false;
  private sim?: Sim;
  private glass = document.createElement('canvas');
  private p = this.glass.getContext('2d')!;
  private buttons: { x: number; y: number; w: number; h: number; act: () => void }[] = [];
  private cursor = { x: 0, y: 0 };
  private lastMove = { x: 0, z: 0, dx: 0, dz: 0 };
  private coast = false;
  private flare = false;
  private range = 240;
  private map = true;
  private pickup?: Spot;
  private callAt = 0;
  private hitAt = -10;
  private warning = '';
  private wasDown = false;
  private block = false;
  constructor(
    private v: View,
    private input: Controls,
    private audio: Sound,
  ) {
    this.glass.id = 'visor';
    this.glass.hidden = true;
    document.getElementById('hud')!.before(this.glass);
    addEventListener('keydown', (e) => {
      if (!input.live || input.touch || e.repeat || !this.sim || e.ctrlKey || e.metaKey || e.altKey) return;
      const a = v.seat;
      if (e.code === 'KeyV') {
        this.coast = true;
        this.panel = a.zoom = false;
        this.enabled = !this.enabled;
        localStorage.setItem(key, this.enabled ? 'in' : 'out');
        this.center(this.sim);
        input.mouse.on = false;
        input.mouse.x = innerWidth / 2;
        input.mouse.y = innerHeight / 2;
      }
      if (/^Digit[123]$/.test(e.code)) input.arm(arms[Number(e.code.slice(-1)) - 1]);
      if (!this.enabled) return;
      if (e.code === 'KeyE' && !this.panel && this.sim.me.state === 'flying') a.zoom = !a.zoom;
      if (e.code === 'KeyT' && a.zoom) a.thermal = !a.thermal;
      if (e.code === 'KeyC' && !a.zoom) {
        this.panel = true;
        this.cursor = { x: innerWidth / 2, y: innerHeight * 0.8 };
        this.aimYaw = a.yaw = this.sim.me.yaw;
      }
      if (e.code === 'KeyJ') this.job(this.sim);
      if (e.code === 'KeyN') this.map = !this.map;
      if (e.code === 'KeyZ') this.distance();
    });
    addEventListener('keyup', (e) => {
      if (e.code === 'KeyC') this.panel = false;
    });
    addEventListener('pointermove', (e) => {
      if (!input.live || !this.enabled || e.pointerType !== 'mouse' || input.touch) return;
      const a = v.seat;
      if (this.panel) {
        this.cursor.x = input.locked ? clamp(this.cursor.x + e.movementX, 0, innerWidth) : e.clientX;
        this.cursor.y = input.locked ? clamp(this.cursor.y + e.movementY, 0, innerHeight) : e.clientY;
        return;
      }
      const rate = a.zoom ? 0.00085 : 0.0027;
      if (!this.sim || this.wasDown) return;
      // Clamp the request now, not the rendered position: a fast flick never queues a hidden turn.
      const nose = this.sim.me.yaw;
      const offset = this.aimYaw - nose;
      const limit = Math.min(0.42, Math.atan((0.36 * innerWidth) / innerHeight));
      this.aimYaw = nose + clamp(Math.atan2(Math.sin(offset), Math.cos(offset)) - e.movementX * rate, -limit, limit);
      a.pitch = clamp(a.pitch - e.movementY * rate, -1.34, 1.12);
    });
    addEventListener(
      'pointerdown',
      (e) => {
        if (!input.live || !this.panel || e.pointerType !== 'mouse') return;
        e.preventDefault();
        e.stopImmediatePropagation();
        this.block = true;
        if (!input.locked) this.cursor = { x: e.clientX, y: e.clientY };
        const target = this.buttons.find((b) => this.over(b));
        if (target && e.button === 0) {
          target.act();
          audio.click();
        }
      },
      true,
    );
    addEventListener('pointerup', (e) => {
      if (!e.buttons) this.block = false;
    });
    addEventListener('blur', () => this.stop());
  }
  private job(s: Sim) {
    const j = s.jobs;
    if (!j) return;
    const open = j.jobs.filter((o) => o.state === 'open');
    if (open.length) j.accept(open[(open.findIndex((o) => o.id === j.tracked) + 1) % open.length].id);
  }
  private distance() {
    this.range = this.range === 240 ? 480 : this.range === 480 ? 120 : 240;
  }
  private over(b: { x: number; y: number; w: number; h: number }) {
    const { x, y } = this.cursor;
    return x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h;
  }
  private center(s: Sim) {
    this.aimYaw = this.v.seat.yaw = s.me.yaw;
    this.v.seat.pitch = s.me.state === 'parked' ? -0.035 : s.jobs?.current?.kind === 'hunt' ? -0.122 : -0.175;
  }
  start(s: Sim) {
    if (this.sim !== s) {
      // The click on Fly isn't an overhead aiming order.
      this.input.mouse.on = false;
      this.input.mouse.x = innerWidth / 2;
      this.input.mouse.y = innerHeight / 2;
      this.identify = new Identify();
      this.nav = new Nav();
      this.sim = s;
      this.center(s);
      this.v.seat.zoom = false;
      this.callAt = 0;
      this.hitAt = -10;
      this.coast = false;
      this.wasDown = false;
    }
    this.input.cockpit = this.enabled && !this.input.touch;
  }
  stop() {
    this.v.seat.active = this.panel = this.block = this.coast = this.input.cockpit = this.flare = false;
    this.audio.cabin(false);
    this.glass.hidden = true;
    document.body.classList.remove('inside');
  }
  command(c: Command, s: Sim) {
    if (this.input.touch) return c;
    const { x, z } = c,
      m = this.lastMove,
      a = this.v.seat;
    if (x !== m.x || z !== m.z || (!x && !z)) this.coast = false;
    if (this.enabled) {
      const sn = Math.sin(s.me.yaw),
        cs = Math.cos(s.me.yaw);
      c.x = -cs * x - sn * z;
      c.z = sn * x - cs * z;
      c.sight = { yaw: this.panel ? s.me.yaw : this.aimYaw, pitch: a.pitch };
      c.at = null;
      c.auto = false;
      if (this.panel || this.block) c.gun = c.rocket = c.missile = false;
      if (this.flare) {
        c.flare = true;
        this.flare = false;
      }
    }
    if (this.coast) {
      c.x = m.dx;
      c.z = m.dz;
    }
    this.lastMove = { x, z, dx: c.x, dz: c.z };
    return c;
  }
  threat(s: Sim, at: Spot, h: Hud) {
    if (!this.v.seat.active || s.t - this.hitAt < 1.6) return;
    const side = bearing(s.me, at) - this.v.seat.yaw;
    this.hitAt = s.t;
    this.warning = `FIRE  /  ${clock(side)} O'CLOCK`;
    this.audio.bearing(-Math.sin(side));
    h.say(`Taking fire, ${clock(side)} o'clock!`, 1.6, true);
  }
  prepare(s: Sim, live: boolean, h: Hud) {
    const a = this.v.seat,
      m = s.me,
      down = m.state === 'falling' || m.state === 'gone';
    if (this.wasDown && !down) this.center(s);
    this.wasDown = down;
    if (down) {
      a.zoom = false;
      a.yaw = m.yaw;
      this.panel = false;
    }
    a.active = live && this.enabled && !this.input.touch && (!down || (m.state === 'falling' && m.clock < 0.55));
    this.input.cockpit = a.active;
    this.audio.cabin(a.active);
    this.glass.hidden = !a.active;
    document.body.classList.toggle('inside', a.active);
    if (!a.active) return;
    if (m.state === 'parked') a.zoom = false;
    if (this.panel || down || m.state === 'parked') this.aimYaw = m.yaw;
    // The gunner optic looks along the sight. The windshield stays with the airframe.
    a.yaw = a.zoom ? this.aimYaw : m.yaw;
    a.reduced = this.v.calm;
    let nearest = 18;
    this.pickup = undefined;
    const check = (p: Spot) => {
      const d = flat(m, p);
      if (d < nearest) {
        nearest = d;
        this.pickup = p;
      }
    };
    if (!down && !a.zoom && m.state === 'flying' && Math.hypot(m.vx, m.vz) < 11) {
      for (const p of s.crew) if (['wait', 'run', 'lift'].includes(p.state)) check(p);
      for (const p of s.cargo) if (p.state === 'ground' || p.state === 'hook') check(p);
    }
    a.belly = !!this.pickup;
    a.glance = this.panel || a.belly;
    if (this.pickup && s.t > this.callAt && s.t - this.hitAt > 2) {
      const dir = clock(bearing(m, this.pickup) - a.yaw);
      h.say(nearest < 4 ? 'Hold it there.' : `Easy now. ${dir} o'clock, ${Math.round(nearest)} meters.`, 1.8, false);
      this.callAt = s.t + 3.5;
    }
  }
  draw(s: Sim, chart: HTMLCanvasElement) {
    const a = this.v.seat;
    if (!a.active) return;
    const w = innerWidth,
      h = innerHeight,
      p = this.p,
      m = s.me,
      cx = w / 2,
      cy = h / 2;
    if (this.glass.width !== w || this.glass.height !== h) {
      this.glass.width = w;
      this.glass.height = h;
    }
    p.clearRect(0, 0, w, h);
    this.buttons = [];
    const u = Math.min(w / 1000, h / 600),
      fs = Math.max(11, Math.round(15 * u));
    p.textAlign = 'center';
    p.textBaseline = 'middle';
    p.lineJoin = 'round';
    const txt = (x: number, y: number, t: string, color = green, size = fs) => {
      p.font = `bold ${size}px B612, monospace`;
      p.fillStyle = color;
      p.lineWidth = 3;
      p.strokeStyle = '#07180fe0';
      p.strokeText(t, x, y);
      p.fillText(t, x, y);
    };
    const line = (x: number, y: number, X: number, Y: number, c = green) => {
      p.beginPath();
      p.moveTo(x, y);
      p.lineTo(X, Y);
      p.lineWidth = 1.5;
      p.strokeStyle = c;
      p.stroke();
    };
    const circle = (x: number, y: number, r: number, c = green) => {
      p.beginPath();
      p.arc(x, y, r, 0, Math.PI * 2);
      p.strokeStyle = c;
      p.lineWidth = 1.5;
      p.stroke();
    };
    const box = (x: number, y: number, b: number, d: number, c: string) => {
      p.fillStyle = c;
      p.fillRect(x, y, b, d);
    };
    const press = (x: number, y: number, b: number, d: number, t: string, act: () => void, on = false) => {
      const hit = { x, y, w: b, h: d, act };
      this.buttons.push(hit);
      const hot = this.panel && this.over(hit);
      box(x + 1, y + 1, b - 2, d - 2, hot ? '#776536' : on ? '#164c35' : '#172822');
      txt(x + b / 2, y + d / 2, t, hot ? gold : green, Math.max(10, Math.round(fs * 0.88)));
    };
    const j = s.jobs?.current;
    p.save();
    this.nav.draw(p, s, this.v, u, this.saved);
    p.restore();
    if (m.state === 'falling' || s.t - this.hitAt < 1.65) txt(cx, h * 0.19, m.state === 'falling' ? 'MAYDAY' : this.warning, '#ff855e', fs + 3);
    if (a.zoom) {
      txt(cx, h * 0.84, `GNR  /  ${a.thermal ? 'THERMAL' : 'DAY'}    T  SENSOR    E  RETURN`);
      for (const k of [-1, 1]) {
        line(cx + k * 35 * u, cy, cx + k * 130 * u, cy);
        line(cx, cy + k * 35 * u, cx, cy + k * 90 * u);
      }
    }
    if (!a.glance) {
      const eye = this.v.camera.position;
      const horizontal = 80 * Math.cos(a.pitch);
      const { x, y } = this.v.toScreen({
        x: eye.x + Math.sin(this.aimYaw) * horizontal,
        y: eye.y + Math.sin(a.pitch) * 80,
        z: eye.z + Math.cos(this.aimYaw) * horizontal,
      });
      if (m.state === 'flying') {
        p.save();
        this.identify.draw(p, s, this.v, x, y, u);
        p.restore();
        const d = 18 * u;
        if (Math.hypot(x - cx, y - cy) > d + 8) {
          line(cx - 9 * u, cy - 3 * u, cx, cy + 2 * u, '#f6e8b5');
          line(cx, cy + 2 * u, cx + 9 * u, cy - 3 * u, '#f6e8b5');
        }
        circle(x, y, d + 1, '#122619');
        circle(x, y, d);
        line(x - 5, y, x + 5, y);
        line(x, y - 5, x, y + 5);
        txt(cx - 260 * u, cy - 80 * u, `${Math.round(Math.hypot(m.vx, m.vz))} SPD`);
        txt(cx + 260 * u, cy - 80 * u, `${Math.round(m.y - s.land.floor(m.x, m.z))} AGL`);
        const ready = rocketReady(s);
        txt(
          cx,
          cy + 85 * u,
          `${this.input.weapon.toUpperCase()}   /   ${ready ? 'RKT RDY' : !m.rockets ? 'RKT EMPTY' : m.reload > 0 ? 'RELOAD' : 'ALIGN NOSE'}`,
          ready ? green : gold,
        );
        if (m.hold > 0) txt(cx, cy - 85 * u, 'MSL  /  LOCKING', gold);
      }
      if (a.zoom) return;
    }
    const H = (a.glance ? 232 : 161) * u,
      W = 224 * u,
      top = h - H - 6 * u,
      L = cx - 320 * u,
      R = cx + 96 * u;
    const row = H / 5;
    for (const x of [L, R]) {
      box(x - 10 * u, top - 10 * u, W + 20 * u, H + 24 * u, '#464841');
      box(x - 7 * u, top - 7 * u, W + 14 * u, H + 16 * u, '#0c1010');
      box(x, top, W, H, '#071711');
    }
    const mx = L + W / 2,
      my = top + H * 0.45,
      r = H * 0.4;
    p.save();
    p.beginPath();
    p.rect(L, top, W, H * 0.8);
    p.clip();
    if (a.belly) {
      const canvas = this.v.bellyCanvas;
      const side = Math.min(W, H * 0.8);
      p.drawImage(canvas, mx - side / 2, top, side, side);
      const mid = top + side / 2;
      circle(mx, mid, 13 * u);
      line(mx - 32 * u, mid, mx + 32 * u, mid);
      line(mx, mid - 32 * u, mx, mid + 32 * u);
      const sn = Math.sin(m.yaw),
        cs = Math.cos(m.yaw);
      line(mx, mid, mx + (-cs * m.vx + sn * m.vz) * 5 * u, mid - (sn * m.vx + cs * m.vz) * 5 * u, gold);
      if (this.pickup) {
        const dx = this.pickup.x - m.x,
          dz = this.pickup.z - m.z;
        const px = mx + clamp((-cs * dx + sn * dz) / 30, -0.46, 0.46) * side;
        const py = mid - clamp((sn * dx + cs * dz) / 30, -0.46, 0.46) * side;
        circle(px, py, 6 * u, gold);
        txt(mx, top + H * 0.73, `WINCH  ${Math.round(flat(m, this.pickup))} M`, gold);
      }
    } else {
      const scale = r / this.range;
      p.save();
      p.translate(mx, my);
      p.rotate(m.yaw - Math.PI);
      if (this.map) {
        const b = s.land.half;
        p.globalAlpha = 0.58;
        p.drawImage(chart, (-b - m.x) * scale, (-b - m.z) * scale, 2 * b * scale, 2 * b * scale);
        p.globalAlpha = 1;
      }
      circle(0, 0, r, '#74d9a1');
      circle(0, 0, r / 2, '#74d9a1');
      const mark = (q: Spot, color: string, size = 5) => {
        const x = (q.x - m.x) * scale,
          y = (q.z - m.z) * scale;
        box(x - size / 2, y - size / 2, size, size, color);
      };
      mark(s.home, '#5bfaff', 9);
      for (const f of s.foes) {
        if (!f.alive || f.hidden || f.asleep || (!SPECS[f.kind].range && !f.moving)) continue;
        const d = flat(f, m);
        if (d > this.range || (f.mode === 'calm' && d > (s.gear.ups.sensors ? 260 : 120))) continue;
        if (s.gear.ups.sensors < 3 && !s.land.clear(m, { x: f.x, y: f.y + 2, z: f.z })) continue;
        mark(f, f.sees ? '#ff624c' : '#ffc066', 7 * u);
      }
      if (j && s.jobs) mark(s.jobs.aim(j), gold, 10 * u);
      p.restore();
      line(mx - 6, my + 4, mx, my - 7);
      line(mx, my - 7, mx + 6, my + 4);
    }
    p.restore();
    press(L, top + row * 4, W / 2, row, a.belly ? 'DOWN' : `${this.range} M`, () => this.distance());
    press(L + W / 2, top + row * 4, W / 2, row, 'NEXT JOB', () => this.job(s));
    if (!a.belly) press(L, top, W * 0.38, row * 0.84, this.map ? 'MAP' : 'RADAR', () => (this.map = !this.map));
    txt(R + W / 2, top + row / 2, 'ARMAMENT', gold);
    const ammo = [m.gun, m.rockets, m.missiles + m.air];
    arms.forEach((arm, i) =>
      press(
        R,
        top + (i + 1) * row,
        W,
        row,
        `${i + 1}  ${arm.toUpperCase().padEnd(8)} ${Math.floor(ammo[i])}`,
        () => this.input.arm(arm),
        this.input.weapon === arm,
      ),
    );
    press(R, top + 4 * row, W, row, `F   FLARES   ${Math.floor(m.flares)}`, () => (this.flare = true));
    box(cx - 85 * u, top, 170 * u, H, '#151b1b');
    txt(cx, top + row * 0.6, m.state === 'parked' ? 'ON PAD' : a.belly ? 'HOIST' : this.panel ? 'PANEL LIVE' : m.boost > 0 ? 'BOOST' : 'FLIGHT', gold);
    for (const [i, label, value] of [
      [1, 'HULL', m.hp / 100],
      [2, 'FUEL', m.fuel / s.gear.fuel],
    ] as const) {
      const y = top + row * (i + 0.55),
        v = Number.isFinite(value) ? clamp(value) : 1;
      txt(cx, y, `${label}   ${Math.ceil(v * 100)}%`, v < 0.25 ? gold : green);
      box(cx - 55 * u, y + fs * 0.68, 110 * u, 4 * u, '#37463d');
      box(cx - 55 * u, y + fs * 0.68, 110 * u * v, 4 * u, v < 0.25 ? gold : green);
    }
    txt(cx, top + row * 3.85, this.panel ? 'RELEASE C' : 'C   PANEL', '#dbd8c9', fs - 1);
    txt(cx, top + row * 4.55, 'V   VIEW', '#dbd8c9', fs - 1);
    if (this.panel) {
      const { x, y } = this.cursor;
      circle(x, y, 7, gold);
      line(x - 11, y, x + 11, y, gold);
      line(x, y - 11, x, y + 11, gold);
    }
  }
}
