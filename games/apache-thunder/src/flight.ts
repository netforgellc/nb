import type { ConsoleFeed } from './seat';
import { Identify } from './identify';
import { Nav } from './nav';
import { clamp, flat, type Spot } from './util';
import { Pitch } from './pitch';
import { STEP, SPECS, rocketReady, type Sim, type Command } from './sim';
import type { Controls, Weapon } from './input';
import type { View } from './view';
import type { Sound } from './sound';
import type { Hud } from './hud';

const key = 'apache.desktop.seat';
const askedKey = 'apache.desktop.asked';
const arms: Weapon[] = ['gun', 'rocket', 'missile'];
const green = '#9bffab',
  gold = '#ffc261';
const bearing = (a: Spot, b: Spot) => Math.atan2(b.x - a.x, b.z - a.z);
const degrees = (n: number) => ((Math.round((n * 180) / Math.PI) % 360) + 360) % 360;

const clock = (a: number) => Math.round(degrees(-a) / 30) % 12 || 12;

/** Only translate desktop intent. No simulation time or position is changed here. */
export class Flight {
  private asked = localStorage.getItem(askedKey) === '1';
  enabled = this.asked && !matchMedia('(pointer: coarse)').matches && localStorage.getItem(key) === 'in';
  private aimYaw = 0;
  private pitch = new Pitch();
  private shotPitch = 0;
  private identify = new Identify();
  private nav = new Nav();
  saved = false;
  private chart!: HTMLCanvasElement;
  private ack = 0;
  private alerts = 0;
  private missile?: object;
  private glaze = document.createElement('canvas');
  private feed: ConsoleFeed = { lookX: 0, lookY: 0, looking: false, caution: false, hit: -10, paint: (id, p, project) => this.paint(id, p, project) };
  get quiet() {
    return this.v.seat.active && this.alerts !== 0 && this.alerts === this.ack;
  }
  recoil(up: number) {
    if (this.v.calm) return;
    this.v.shake(up * 18);
    if (this.enabled) this.pitch.kick(up);
  }
  damage(s: Sim) {
    this.feed.hit = s.t;
    this.ack = 0;
  }
  private card!: HTMLElement;
  private veil!: HTMLElement;
  private remember(cockpit: boolean) {
    this.asked = true;
    this.enabled = cockpit && !this.input.touch;
    localStorage.setItem(askedKey, '1');
    localStorage.setItem(key, this.enabled ? 'in' : 'out');
    this.card.hidden = true;
    if (this.input.live && !this.input.touch) this.input.grab();
  }
  private choose(cockpit: boolean) {
    this.remember(cockpit);
    if (this.sim) this.center(this.sim);
    this.v.moveSeat(this.enabled);
  }
  private switchView() {
    if (!this.sim || this.input.touch || this.wasDown || this.sim.me.state === 'falling' || this.sim.me.state === 'gone') return;
    const a = this.v.seat;
    this.releaseLook();
    this.coast = true;
    this.panel = a.zoom = false;
    this.remember(!this.enabled);
    this.center(this.sim);
    this.input.mouse.on = false;
    this.input.mouse.x = innerWidth / 2;
    this.input.mouse.y = innerHeight / 2;
    this.v.moveSeat(this.enabled);
  }
  private releaseLook() {
    this.feed.looking = false;
    this.feed.lookX = this.feed.lookY = 0;
  }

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
    v.seat.feed = this.feed;
    this.glass.id = 'visor';
    this.glass.hidden = true;
    document.getElementById('hud')!.before(this.glass);
    this.card = document.createElement('div');
    this.card.id = 'viewPick';
    this.card.hidden = true;
    this.card.innerHTML = '<article><p>Choose a view</p><div><button type="button" class="on">1 Overhead</button><button type="button">2 Cockpit</button></div><small>V switches during flight</small></article>';
    document.body.append(this.card);
    this.veil = document.createElement('div');
    this.veil.id = 'seatVeil';
    document.body.append(this.veil);
    this.card.querySelectorAll('button').forEach((button, i) => (button.onclick = () => this.choose(i === 1)));
    addEventListener('keydown', (e) => {
      if (!input.live || input.touch || e.repeat || !this.sim || e.ctrlKey || e.metaKey || e.altKey) return;
      const a = v.seat;
      if (e.code === 'KeyV') this.switchView();
      if (!this.card.hidden && (e.code === 'Digit1' || e.code === 'Digit2')) {
        this.choose(e.code === 'Digit2');
        return;
      }
      if (/^Digit[123]$/.test(e.code)) input.arm(arms[Number(e.code.slice(-1)) - 1]);
      if (!this.enabled) return;
      if (e.code === 'KeyL' && !this.panel && !a.zoom && !this.wasDown) {
        this.feed.looking = true;
        this.aimYaw = this.sim.me.yaw;
      }
      if (this.feed.looking) return;
      if (e.code === 'KeyE' && !this.panel && this.sim.me.state === 'flying') {
        if (!a.zoom) this.pitch.enter();
        a.zoom = !a.zoom;
      }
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
    addEventListener('wheel', (e) => {
      if (!input.live || input.touch || e.ctrlKey || e.metaKey || !e.deltaY || !this.card.hidden || !this.sim) return;
      const { me } = this.sim;
      if (me.state !== 'parked' && me.state !== 'flying') return;
      e.preventDefault();
      // Keep the same 1–3 order. Skip empty stores, as the flight HUD does.
      const available = arms.filter((w) => w === 'gun' || (w === 'rocket' ? me.rockets >= 1 : me.missiles + me.air >= 1));
      const from = available.indexOf(input.weapon);
      const next = from < 0 ? 0 : (from + Math.sign(e.deltaY) + available.length) % available.length;
      input.arm(available[next]);
    }, { passive: false });
    addEventListener('keyup', (e) => {
      if (e.code === 'KeyL') this.releaseLook();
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
      if (this.feed.looking) {
        this.feed.lookX = clamp(this.feed.lookX - e.movementX * 0.004, -2.02, 2.02);
        this.feed.lookY = clamp(this.feed.lookY - e.movementY * 0.004, -1.38, 0.86);
        return;
      }
      const rate = a.zoom ? 0.00085 : 0.0027;
      if (!this.sim || this.wasDown) return;
      // Clamp the request now, not the rendered position: a fast flick never queues a hidden turn.
      const nose = this.sim.me.yaw;
      const offset = this.aimYaw - nose;
      const limit = Math.min(0.42, Math.atan((0.36 * innerWidth) / innerHeight));
      this.aimYaw = nose + clamp(Math.atan2(Math.sin(offset), Math.cos(offset)) - e.movementX * rate, -limit, limit);
      if (e.movementX || e.movementY) this.pitch.move(-e.movementY * rate, a.zoom);
    });
    addEventListener(
      'pointerdown',
      (e) => {
        if (!this.card.hidden && e.button === 0 && e.pointerType === 'mouse') {
          const x = input.locked ? input.mouse.x : e.clientX;
          const y = input.locked ? input.mouse.y : e.clientY;
          const hit = [...this.card.querySelectorAll('button')].findIndex((button) => {
            const r = button.getBoundingClientRect();
            return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
          });
          if (hit >= 0) {
            e.preventDefault();
            e.stopImmediatePropagation();
            this.choose(hit === 1);
            return;
          }
        }
        if (!input.live || !(this.panel || this.feed.looking) || e.pointerType !== 'mouse') return;
        e.preventDefault();
        e.stopImmediatePropagation();
        this.block = true;
        if (this.feed.looking) return;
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
    this.shotPitch = this.v.seat.pitch = s.me.state === 'parked' ? -0.035 : s.jobs?.current?.kind === 'hunt' ? -0.122 : -0.175;
    this.pitch.reset(this.shotPitch);
  }
  start(s: Sim) {
    if (this.sim !== s) {
      // The click on Fly isn't an overhead aiming order.
      this.input.mouse.on = false;
      this.input.mouse.x = innerWidth / 2;
      this.input.mouse.y = innerHeight / 2;
      this.identify = new Identify();
      this.nav = new Nav();
      this.feed.hit = -10;
      this.ack = this.alerts = 0;
      this.sim = s;
      this.center(s);
      this.v.seat.zoom = false;
      this.callAt = 0;
      this.hitAt = -10;
      this.coast = false;
      this.v.snapSeat(this.enabled && !this.input.touch);
      this.wasDown = false;
    }
    this.input.cockpit = this.enabled && !this.input.touch;
  }
  stop() {
    this.releaseLook();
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
      const me = s.me;
      const speed = me.vx * sn + me.vz * cs;
      // The sim's lean vector includes cruise speed as well as acceleration.
      const accel = me.ax * sn + me.az * cs - .22 * speed;
      const hold = this.panel || this.feed.looking;
      const busy = c.gun || c.rocket || c.missile || !!s.target || !!me.on || me.hold > 0;
      if (me.state === 'parked') this.pitch.reset(-.035);
      else this.pitch.step(STEP, speed, accel, busy, hold || a.zoom, a.reduced);
      this.shotPitch = a.zoom ? this.pitch.sensor : this.pitch.throughGlass(this.aimYaw - me.yaw, this.v.bank);
      a.pitch = a.zoom ? this.shotPitch : this.pitch.nose;
      c.sight = { yaw: hold ? me.yaw : this.aimYaw, pitch: this.shotPitch, nose: this.pitch.nose };
      c.at = null;
      c.auto = false;
      if (this.panel || this.feed.looking || this.block) c.gun = c.rocket = c.missile = c.missileSelect = false;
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
  prepare(s: Sim, live: boolean, h: Hud, chart: HTMLCanvasElement, lock: number) {
    this.chart = chart;
    this.buttons = [];
    const a = this.v.seat,
      m = s.me,
      down = m.state === 'falling' || m.state === 'gone';
    if (this.wasDown && !down) {
      this.center(s);
      this.v.snapSeat(this.enabled && !this.input.touch);
    }
    this.wasDown = down;
    if (down && m.clock >= 0.55) this.v.snapSeat(false);
    if (!this.card.hidden && m.state === 'flying') this.choose(false);
    const offer = !this.asked && !this.input.touch && live && m.state === 'parked' && !down;
    if (offer && this.card.hidden) {
      const first = this.card.querySelector('button')!;
      this.card.hidden = false;
      const r = first.getBoundingClientRect();
      this.input.mouse.x = r.left + r.width / 2;
      this.input.mouse.y = r.top + r.height / 2;
    }
    this.card.hidden = !offer;
    document.body.classList.toggle('choosing', offer);
    if (down) {
      this.releaseLook();
      a.zoom = false;
      a.yaw = m.yaw;
      this.panel = false;
    }
    a.active = live && !this.input.touch && this.v.glide > 0.62 && (!down || (m.state === 'falling' && m.clock < 0.55));
    this.input.cockpit = live && this.enabled && !this.input.touch && !down;
    this.audio.cabin(a.active);
    this.glass.hidden = !a.active;
    document.body.classList.toggle('inside', a.active);
    document.body.classList.toggle('panel-lean', a.active && this.panel);
    if (!a.active) return;
    let missile: object | undefined;
    for (let i = s.shots.length - 1; i >= 0; i--) {
      if (s.shots[i].kind === 'sam') { missile = s.shots[i]; break; }
    }
    if (missile && missile !== this.missile) this.ack = 0;
    this.missile = missile;
    const alerts =
      (m.hp < 40 || s.t - this.feed.hit < 2 ? 1 : 0) |
      (m.fuel < s.gear.fuel * 0.2 ? 2 : 0) |
      (missile ? 4 : 0) |
      (lock > 0.02 ? 8 : 0) |
      (s.t - this.hitAt < 1.65 ? 16 : 0);
    if (alerts & ~this.alerts) {
      this.ack = 0;
      if (alerts & ~this.alerts & 3) this.audio.bearing(0);
    }
    this.alerts = alerts;
    this.ack &= alerts;
    this.feed.caution = !!alerts;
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
    if (!this.feed.looking && !down && !a.zoom && m.state === 'flying' && Math.hypot(m.vx, m.vz) < 11) {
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
  draw(s: Sim) {
    const moving = Math.abs(this.v.glide - this.v.glideTo) > 0.01;
    const edge = Math.abs(this.v.glide - 0.6);
    this.veil.style.opacity = moving ? String(edge < 0.08 ? 1 : clamp(1 - (edge - 0.08) / 0.1)) : '0';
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
    if (!a.zoom) this.reflections(p, w, h, s);
    if (this.feed.looking) return;
    if (!this.panel) {
      p.save();
      this.nav.draw(p, s, this.v, u);
      p.restore();
    }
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
      const horizontal = 80 * Math.cos(this.shotPitch);
      const { x, y } = this.v.toScreen({
        x: eye.x + Math.sin(this.aimYaw) * horizontal,
        y: eye.y + Math.sin(this.shotPitch) * 80,
        z: eye.z + Math.cos(this.aimYaw) * horizontal,
      });
      if (m.state === 'flying') {
        p.save();
        this.identify.draw(p, s, this.v, x, y, u);
        p.restore();
        const d = (y > cy + 54 * u ? 12 : 18) * u;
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
          a.zoom ? cy + 138 * u : cy + (y > cy + 34 * u ? -50 : 64) * u,
          s.gunOnly ? 'GUN ONLY' : `${this.input.weapon.toUpperCase()}   /   ${ready ? 'RKT RDY' : !m.rockets ? 'RKT EMPTY' : m.reload > 0 ? 'RELOAD' : 'ALIGN NOSE'}`,
          ready ? green : gold,
        );
        if (this.input.weapon === 'missile') {
          if (s.t - s.missileDenied < .85) txt(cx,cy - 135*u,'NOT LOCKED', gold);
          for (const [i,f] of [m.on,s.missileSecond].entries()) {
            if (!f || m.hold <= 0) continue;
            const q = this.v.toScreen({x:f.x,y:f.y+SPECS[f.kind].tall*.6,z:f.z});
            if (!q.on) continue;
            const r = (48 - 25*m.hold)*u, b= r*.38, color=m.hold===1 ? green : gold;
            p.save();
            p.setLineDash(m.hold===1?[]:[4*u,3*u]);
            for (const sx of [-1,1]) for (const sy of [-1,1]) {
              const X=q.x+sx*r, Y=q.y+sy*r;
              line(X,Y,X-sx*b,Y,color);line(X,Y,X,Y-sy*b,color);
            }
            p.restore();
            txt(q.x,q.y-r-12*u,`${i+1} ${m.hold===1?'LOCKED':'LOCKING'}`,color);
          }
        }
      }
      if (a.zoom) return;
    }
    if (this.panel) {
      const { x, y } = this.cursor;
      circle(x, y, 7, gold);
      line(x - 11, y, x + 11, y, gold);
      line(x, y - 11, x, y + 11, gold);
    }
  }
  private reflections(p: CanvasRenderingContext2D, w: number, h: number, s: Sim) {
    if (this.panel || this.feed.looking) return;
    const c = this.glaze;
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d')!;
      let seed = 171;
      const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 1950; i++) {
        const a = rand(),
          b = rand() * 0.65;
        if (Math.abs(a - 0.5) < 0.3 && b > 0.1) continue;
        ctx.fillStyle = `rgba(255,235,193,${0.03 + 0.27 * rand()})`;
        ctx.fillRect(a * w, b * h, rand() * 1.7, rand() * 1.5);
        if (i % 39 === 0) {
          ctx.strokeStyle = '#ffeac922';
          ctx.beginPath();
          ctx.moveTo(a * w, b * h);
          ctx.lineTo(a * w + 14 * rand(), b * h - 22 * rand());
          ctx.stroke();
        }
      }
      ctx.strokeStyle = '#80ffb50c';
      ctx.lineWidth = 2;
      for (const x of [0.16, 0.76]) {
        ctx.strokeRect(x * w, h * 0.42, 0.074 * w, h * 0.125);
        for (let i = 0; i < 4; i++) ctx.fillRect(x * w + 4, h * (0.43 + 0.012 * i), 0.05 * w, 1);
      }
    }
    const light = Math.max(0, Math.cos(s.me.yaw + 2.02));
    p.save();
    p.globalAlpha = 0.33 + 0.54 * light;
    p.drawImage(c, 0, 0);
    if (!s.zone.night && light > 0.4) {
      const x = w * (0.5 + 0.62 * Math.sin(s.me.yaw + 2.02)),
        y = h * 0.08;
      const g = p.createRadialGradient(x, y, 0, x, y, h * 0.36);
      g.addColorStop(0, '#fff5ce42');
      g.addColorStop(1, '#fff0be00');
      p.fillStyle = g;
      p.fillRect(0, 0, w, h * 0.46);
    }
    p.restore();
  }
  private paint(...[id, p, project]: Parameters<ConsoleFeed['paint']>) {
    const s = this.sim!,
      a = this.v.seat,
      m = s.me,
      j = s.jobs?.current,
      chart = this.chart;
    const txt = (x: number, y: number, text: string, color = green, size = 25, width = 362) => {
      p.fillStyle = color;
      p.font = `bold ${size}px B612,monospace`;
      p.textAlign = 'center';
      p.textBaseline = 'middle';
      p.fillText(text, x, y, width);
    };
    const box = (x: number, y: number, w: number, h: number, c: string) => {
      p.fillStyle = c;
      p.fillRect(x, y, w, h);
    };
    const circle = (x: number, y: number, r: number, c = green) => {
      p.strokeStyle = c;
      p.lineWidth = 2;
      p.beginPath();
      p.arc(x, y, r, 0, Math.PI * 2);
      p.stroke();
    };
    const line = (x: number, y: number, X: number, Y: number, c = green) => {
      p.strokeStyle = c;
      p.lineWidth = 3;
      p.beginPath();
      p.moveTo(x, y);
      p.lineTo(X, Y);
      p.stroke();
    };
    const hit = (x: number, y: number, w: number, h: number, act: () => void) => {
      if (!this.panel) return false;
      const A = project(x, y),
        B = project(x + w, y + h);
      const b = { x: A.x, y: A.y, w: B.x - A.x, h: B.y - A.y, act };
      this.buttons.push(b);
      return this.over(b);
    };
    if (id === 'upper') {
      this.nav.panel(p, s, this.saved);
      return;
    }
    if (id === 'warning') {
      const hot = hit(0, 0, 192, 107, () => {
        this.ack = this.alerts;
      });
      const lit = this.feed.caution;
      box(0, 0, 192, 107, hot ? '#ffb137' : lit ? (this.quiet ? '#ae510d' : '#ff831b') : '#472e16');
      const color = lit || hot ? '#1c1008' : '#bb8a54';
      txt(96, 29, 'MASTER', color, 32, 182);
      txt(
        96,
        74,
        this.alerts & 4
          ? 'MISSILE'
          : this.alerts & 8
            ? 'LOCK'
            : this.alerts & 2
              ? 'LOW FUEL'
              : this.alerts & 1
                ? 'DAMAGE'
                : this.alerts & 16
                  ? 'FIRE'
                  : 'CAUTION',
        color,
        32,
        182,
      );
      return;
    }
    const press = (x: number, y: number, b: number, d: number, label: string, act: () => void, on = false) => {
      const hot = hit(x, y, b, d, act);
      box(x + 2, y + 2, b - 4, d - 4, hot ? '#5c4820' : on ? '#14492d' : '#0a2116');
      if (on || hot) {
        p.strokeStyle = hot ? gold : green;
        p.lineWidth = 3;
        p.strokeRect(x + 2, y + 2, b - 4, d - 4);
      }
      txt(x + b / 2, y + d / 2, label, hot ? gold : green, 29, b - 14);
    };
    if (id === 'right') {
      txt(192, 29, 'WPN    /    ' + (m.state === 'parked' ? 'SAFE' : 'ARMED'), gold, 26);
      const ammo = [m.gun, m.rockets, m.missiles + m.air];
      arms.forEach((q, i) =>
        press(9, 57 + i * 62, 366, 60, `${i + 1}   ${q.toUpperCase()}     ${Math.floor(ammo[i])}`, () => this.input.arm(q), this.input.weapon === q),
      );
      press(9, 246, 366, 55, `F    FLARES    ${Math.floor(m.flares)}`, () => (this.flare = true));
      if (m.state === 'parked') txt(192, 339, 'R  WEAPONS   U  UPGRADES    TAB  MAP', green, 24);
      else
        for (const [i, name, val] of [
          [0, 'HULL', m.hp / 100],
          [1, 'FUEL', m.fuel / s.gear.fuel],
        ] as const) {
          const v = Number.isFinite(val) ? clamp(val) : 1,
            x = 18 + 181 * i,
            c = v < 0.25 ? gold : green;
          txt(x + 79, 328, `${name} ${Math.round(v * 100)}%`, c, 24);
          box(x, 351, 158, 9, '#16331d');
          box(x, 351, 158 * v, 9, c);
        }
      return;
    }
    const top = 0,
      W = 384,
      H = 398,
      mx = 192,
      my = 159,
      r = 146,
      u = 1.9;
    p.save();
    p.beginPath();
    p.rect(0, 0, 384, 319);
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
        p.globalAlpha = 0.44;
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
      line(mx - 13, my + 11, mx, my - 14);
      line(mx, my - 14, mx + 13, my + 11);
    }
    p.restore();
    press(0, 320, 192, 64, a.belly ? 'DOWN' : `${this.range} M`, () => this.distance());
    press(192, 320, 192, 64, 'NEXT JOB', () => this.job(s));
    if (!a.belly) press(0, 0, 122, 52, this.map ? 'MAP' : 'RADAR', () => (this.map = !this.map));
  }
}