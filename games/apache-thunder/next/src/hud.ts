// Everything written or drawn over the picture.
import { CRASH, FORT, HOME, RADAR, SPECS, type Sim } from './sim';
import type { View } from './view';
import { clamp, flat, type Point } from './util';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const RED = '#ff5a36';
const TEAL = '#8fe3dc';
const GOLD = '#ffd062';
const MAP = 660;

export class Hud {
  private pen: CanvasRenderingContext2D;
  private small: CanvasRenderingContext2D;
  private queue: { words: string; keep: number; old: number }[] = [];
  private left = 0;
  private sting = 0;
  private from = { x: 0, z: 0 };
  private shown = '';

  constructor(private view: View, private base: HTMLCanvasElement) {
    this.pen = $<HTMLCanvasElement>('over').getContext('2d')!;
    this.small = $<HTMLCanvasElement>('map').getContext('2d')!;
  }
  reset(): void {
    this.queue = [];
    this.left = this.sting = 0;
    $('say').textContent = '';
  }
  /** Urgent lines cut in. The others wait a moment, and are dropped when they are no longer news. */
  say(words: string, keep: number, now: boolean): void {
    if (now) [this.queue, this.left] = [[], 0];
    if ($('say').textContent !== words) this.queue.push({ words, keep, old: 0 });
  }
  ouch(harm: number, x: number, z: number): void {
    this.sting = Math.min(1, this.sting + 0.18 + harm * 0.02);
    this.from = { x, z };
  }

  draw(sim: Sim, dt: number, touch: boolean, mouse: { x: number; y: number; on: boolean }): void {
    const me = sim.me;
    this.left -= dt;
    this.queue.forEach((q) => (q.old += dt));
    this.queue = this.queue.filter((q) => q.old < 4);
    if (this.left <= 0) {
      const next = this.queue.shift();
      $('say').textContent = next?.words ?? '';
      if (next) this.left = next.keep;
    }
    this.sting = Math.max(0, this.sting - dt * 1.7);
    $('sting').style.opacity = String(this.sting * 0.75);
    $('storm').style.opacity = String(me.storm * 0.8);
    $('hp').style.width = `${me.hp}%`;
    $('hp').className = me.hp < 35 ? 'low' : '';
    const text = [Math.floor(me.gun), Math.floor(me.rockets), me.lives, sim.goals.radar, sim.goals.command, sim.goals.crew, sim.crew.filter((a) => a.state === 'aboard').length].join();
    if (text !== this.shown) {
      this.shown = text;
      $('gun').textContent = String(Math.floor(me.gun));
      $('rockets').textContent = String(Math.floor(me.rockets));
      $('gun').parentElement!.classList.toggle('low', me.gun < 90);
      $('rockets').parentElement!.classList.toggle('low', me.rockets < 6);
      $('lives').textContent = '\u25C6'.repeat(Math.max(0, me.lives));
      const g = sim.goals;
      const row = (state: string, words: string, extra = false) => `<li class="${state}${extra ? ' extra' : ''}">${words}</li>`;
      const got = sim.crew.filter((a) => a.state === 'aboard').length;
      const home = sim.crew.filter((a) => a.state === 'home').length;
      $('goals').innerHTML =
        row(g.command, 'Destroy the command post') +
        row(g.crew, g.crew === 'lost' ? 'The airmen were lost' : got ? `Fly them home (${got} aboard)` : `Winch up the airmen${home ? ` (${home}/2 home)` : ''}`) +
        row(g.radar, g.radar === 'done' ? 'Radar down: missiles half blind' : 'Destroy the radar to blind the missiles', true);
    }
    this.overlay(sim, touch, mouse);
    this.map(sim);
  }

  private overlay(sim: Sim, touch: boolean, mouse: { x: number; y: number; on: boolean }): void {
    const p = this.pen;
    const [w, h] = [innerWidth, innerHeight];
    const dpr = Math.min(devicePixelRatio, 2);
    if (p.canvas.width !== Math.round(w * dpr) || p.canvas.height !== Math.round(h * dpr)) [p.canvas.width, p.canvas.height] = [Math.round(w * dpr), Math.round(h * dpr)];
    p.setTransform(dpr, 0, 0, dpr, 0, 0);
    p.clearRect(0, 0, w, h);
    const me = sim.me;
    if (me.state === 'gone' || sim.over) return;
    const k = clamp(Math.min(w, h) / 700, 0.75, 1.2);
    // A thin marker, only on what is aiming at you or under your crosshair
    for (const f of sim.foes) {
      if (!f.alive) continue;
      const danger = SPECS[f.kind].range > 0 && f.sees && (f.kind !== 'trooper' || flat(f, me) < 60);
      const mine = f === sim.target;
      if (!danger && !mine) continue;
      const s = this.view.toScreen({ x: f.x, y: f.y + SPECS[f.kind].tall * 0.5, z: f.z });
      if (!s.on) {
        if (f.kind === 'sam' || f.kind === 'tank' || f.kind === 'flak') this.arrow(f, RED, k);
        continue;
      }
      this.corners(s.x, s.y, (f.kind === 'trooper' ? 11 : 12 + SPECS[f.kind].r * 4.2) * k, mine ? GOLD : RED, mine ? 1 : 0.35 + f.sure * 0.55, k);
      if (f.hurt < 2.5) {
        const wide = 38 * k;
        p.fillStyle = 'rgba(20,14,8,.65)';
        p.fillRect(s.x - wide / 2 - 1, s.y - 34 * k, wide + 2, 5);
        p.fillStyle = GOLD;
        p.fillRect(s.x - wide / 2, s.y - 34 * k + 1, (wide * f.hp) / SPECS[f.kind].hp, 3);
      }
      if (f.kind === 'sam' && f.lock > 0) {
        p.strokeStyle = RED;
        p.lineWidth = 3;
        p.beginPath();
        p.arc(s.x, s.y, 36 * k, -Math.PI / 2, -Math.PI / 2 + f.lock * 6.283);
        p.stroke();
      }
    }
    for (const m of sim.shots) {
      if (m.kind !== 'sam') continue;
      const s = this.view.toScreen(m);
      p.strokeStyle = p.fillStyle = RED;
      p.font = `700 ${Math.round(13 * k)}px system-ui, sans-serif`;
      p.textAlign = 'center';
      if (s.on) {
        this.diamond(s.x, s.y, 15 * k);
        p.fillText('MISSILE', s.x, s.y - 21 * k);
      } else this.arrow(m, RED, k * 1.5);
    }
    const goal = this.goal(sim);
    if (goal) {
      const s = this.view.toScreen(goal);
      if (!s.on) this.arrow(goal, GOLD, k * 1.15, `${Math.round(flat(goal, me) / 10) * 10} m`);
    }
    // The winch: a ring that fills
    const man = sim.crew.find((a) => a.state === 'lift' || a.state === 'run');
    const seen = sim.crew.find((a) => a.state === 'wait' && flat(a, me) < 60);
    if (man) {
      const s = this.view.toScreen(me);
      p.lineWidth = 5;
      p.strokeStyle = 'rgba(20,14,8,.45)';
      p.beginPath();
      p.arc(s.x, s.y, 62 * k, 0, 7);
      p.stroke();
      p.strokeStyle = TEAL;
      p.beginPath();
      p.arc(s.x, s.y, 62 * k, -Math.PI / 2, -Math.PI / 2 + 6.283 * (man.state === 'lift' ? 0.35 + (man.t / 1.6) * 0.65 : me.cable * 0.35));
      p.stroke();
    } else if (seen) {
      const s = this.view.toScreen({ ...seen, y: seen.y + 1.5 });
      if (s.on) {
        p.strokeStyle = TEAL;
        p.lineWidth = 2;
        p.setLineDash([6, 5]);
        p.beginPath();
        p.arc(s.x, s.y, 30 * k, 0, 7);
        p.stroke();
        p.setLineDash([]);
      }
    }
    // Crosshair: at the mouse, or where the guns point
    const c = mouse.on && !touch ? mouse : this.view.toScreen(sim.aimAt);
    if (mouse.on || !sim.target) {
      p.strokeStyle = sim.target ? GOLD : 'rgba(255,246,224,.9)';
      p.lineWidth = 2;
      p.beginPath();
      p.arc(c.x, c.y, 9 * k, 0, 7);
      for (let i = 0; i < 4; i++) {
        const [x, y] = [Math.cos(i * 1.5708), Math.sin(i * 1.5708)];
        p.moveTo(c.x + x * 13 * k, c.y + y * 13 * k);
        p.lineTo(c.x + x * 20 * k, c.y + y * 20 * k);
      }
      p.stroke();
    }
    if (this.sting > 0.05) {
      const s = this.view.toScreen(me);
      const a = Math.atan2(this.from.z - me.z, this.from.x - me.x);
      p.strokeStyle = `rgba(255,70,40,${this.sting})`;
      p.lineWidth = 6;
      p.beginPath();
      p.arc(s.x, s.y, 88 * k, a - 0.35, a + 0.35);
      p.stroke();
    }
  }
  /** Where the arrow at the edge points: the next thing to do. */
  private goal(sim: Sim): Point | null {
    const at = (s: { x: number; z: number }) => ({ x: s.x, z: s.z, y: sim.land.floor(s.x, s.z) + 3 });
    const me = sim.me;
    if (sim.crew.some((a) => a.state === 'aboard') || me.hp < 30 || me.rockets < 1) return at(HOME);
    const open = [sim.goals.command === 'open' && { x: FORT.x + 22, z: FORT.z - 21 }, sim.goals.crew === 'open' && CRASH, sim.goals.radar === 'open' && RADAR].filter((q) => !!q);
    open.sort((a, b) => flat(a, me) - flat(b, me));
    return open[0] ? at(open[0]) : null;
  }
  private corners(x: number, y: number, r: number, color: string, a: number, k: number): void {
    const p = this.pen;
    p.globalAlpha = a;
    p.strokeStyle = color;
    p.lineWidth = 2;
    const l = Math.min(9 * k, r * 0.55);
    p.beginPath();
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      p.moveTo(x + i * r, y + j * (r - l));
      p.lineTo(x + i * r, y + j * r);
      p.lineTo(x + i * (r - l), y + j * r);
    }
    p.stroke();
    p.globalAlpha = 1;
  }
  private diamond(x: number, y: number, r: number): void {
    const p = this.pen;
    p.lineWidth = 2.5;
    p.beginPath();
    p.moveTo(x, y - r);
    p.lineTo(x + r, y);
    p.lineTo(x, y + r);
    p.lineTo(x - r, y);
    p.closePath();
    p.stroke();
  }
  private arrow(to: { x: number; z: number }, color: string, k: number, words = ''): void {
    const p = this.pen;
    const a = Math.atan2((to.z - this.view.camera.position.z + 70) * 0.8, to.x - this.view.camera.position.x);
    const [w, h] = [innerWidth, innerHeight];
    const [rx, ry] = [w / 2 - 46, h / 2 - 46];
    const t = Math.min(rx / Math.max(0.001, Math.abs(Math.cos(a))), ry / Math.max(0.001, Math.abs(Math.sin(a))), Math.max(rx, ry) * 0.8);
    const [x, y] = [w / 2 + Math.cos(a) * t, h / 2 + Math.sin(a) * t];
    p.save();
    p.translate(x, y);
    p.rotate(a);
    p.fillStyle = color;
    p.strokeStyle = 'rgba(20,14,8,.6)';
    p.lineWidth = 2;
    p.beginPath();
    p.moveTo(14 * k, 0);
    p.lineTo(-8 * k, 10 * k);
    p.lineTo(-3 * k, 0);
    p.lineTo(-8 * k, -10 * k);
    p.closePath();
    p.stroke();
    p.fill();
    p.restore();
    if (!words) return;
    p.font = `600 ${Math.round(12 * Math.max(1, k))}px system-ui, sans-serif`;
    p.textAlign = 'center';
    p.fillStyle = 'rgba(20,14,8,.7)';
    const [tx, ty] = [x - Math.cos(a) * 30 * k, y - Math.sin(a) * 24 * k + 4];
    p.fillText(words, tx + 1, ty + 1);
    p.fillStyle = color;
    p.fillText(words, tx, ty);
  }

  private map(sim: Sim): void {
    const p = this.small;
    const S = p.canvas.width;
    p.drawImage(this.base, 0, 0, S, S);
    const at = (s: { x: number; z: number }): [number, number] => [(s.x / MAP + 0.5) * S, (s.z / MAP + 0.5) * S];
    const dot = (s: { x: number; z: number }, r: number, color: string) => {
      const [x, y] = at(s);
      p.fillStyle = 'rgba(15,10,6,.75)';
      p.beginPath();
      p.arc(x, y, r + 1.6, 0, 7);
      p.fill();
      p.fillStyle = color;
      p.beginPath();
      p.arc(x, y, r, 0, 7);
      p.fill();
    };
    const sam = sim.foes.find((f) => f.kind === 'sam');
    if (sam?.alive) {
      const [x, y] = at(sam);
      p.strokeStyle = 'rgba(255,80,45,.85)';
      p.lineWidth = 2;
      p.setLineDash([5, 5]);
      p.beginPath();
      p.arc(x, y, ((sim.goals.radar === 'open' ? 185 : 70) / MAP) * S, 0, 7);
      p.stroke();
      p.setLineDash([]);
    }
    for (const f of sim.foes) if (f.alive && SPECS[f.kind].range && (f.mode !== 'calm' || flat(f, sim.me) < 120)) dot(f, f.kind === 'trooper' ? 1.6 : 3.4, RED);
    dot(HOME, 5, TEAL);
    if (sim.goals.radar === 'open') dot(RADAR, 5, '#e8dcc0');
    if (sim.goals.command === 'open') dot({ x: FORT.x + 22, z: FORT.z - 21 }, 6, GOLD);
    if (sim.goals.crew === 'open' && !sim.crew.every((a) => a.state === 'aboard')) dot(CRASH, 6, GOLD);
    const [x, y] = at(sim.me);
    p.save();
    p.translate(x, y);
    p.rotate(Math.PI - sim.me.yaw);
    p.fillStyle = '#fff';
    p.strokeStyle = '#1a120b';
    p.lineWidth = 2;
    p.beginPath();
    p.moveTo(0, -11);
    p.lineTo(7, 8);
    p.lineTo(0, 4);
    p.lineTo(-7, 8);
    p.closePath();
    p.stroke();
    p.fill();
    p.restore();
  }
}
