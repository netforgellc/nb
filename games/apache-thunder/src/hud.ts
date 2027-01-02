// Everything written or drawn over the picture.
import { flies, SPECS, type Sim } from './sim';
import type { View } from './view';
import { ACTUAL } from './actual';
import { asset } from './asset';
import { icon, stamp, type Icon } from './icons';
import type { Job } from './missions';
import { Radio } from './radio';
import { LEVELS, type Network, type Role } from './network';
import { clamp, flat, type Point, type Spot } from './util';
import type { Site, SiteKind } from './zone';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const RED = '#ff5a36';
const TEAL = '#8fe3dc';
const GOLD = '#ffd062';
/** What you carry: element, drawing, name. */
const ARMS = [['gun', 'gun', 'Gun'], ['rockets', 'rocket', 'Rockets'], ['missiles', 'missile', 'Guided missiles'], ['air', 'air', 'Air-to-air missiles'], ['flares', 'flare', 'Flares']] as const satisfies [string, Icon, string][];
/** The small map shows this many meters from side to side. */
const MAP = 620;
/** It is drawn 300 wide: the middle, the edge of the land, and the middle of the compass ring round it. */
const [MID, RIM, RING] = [150, 121, 135];
const PARTS: Record<Role, string> = { radar: '#cfa4ff', fuel: '#ff9a3a', power: '#ffe04a', mast: '#9fc0ff', command: RED, barracks: '#ff9a7a', bridge: '#d9cdb4', sam: '#ff5f9a' };
const COLORS: Record<SiteKind, string> = { home: TEAL, town: '#fff', crash: TEAL, landmark: '#d9cdb4', checkpoint: '#ffb27a', base: RED, port: RED, refinery: RED, field: '#ff9a3a', platform: '#ffb27a', prison: '#ff9a7a', depot: '#ff9a3a', power: '#ffe04a', sam: '#ff5f9a', radar: '#cfa4ff', mast: '#9fc0ff' };

export class Hud {
  private pen: CanvasRenderingContext2D;
  private small: CanvasRenderingContext2D;
  private news: { title: string; words: string }[] = [];
  private fresh = 0;
  private radio = new Radio();
  private sting = 0;
  private from = { x: 0, z: 0 };
  private shown = '';
  private snow: CanvasRenderingContext2D;
  /** Seconds on the air, until the next picture of the static, and until the next disturbance. */
  private air = 0;
  private flick = 0;
  private bad = 3;
  private touch = false;

  /** `onair` is called whenever the co-pilot starts to talk. */
  constructor(private view: View, private onair: () => void) {
    for (const [id, name] of [['armor', 'armor'], ['fuel', 'fuel']] as const) $(id).firstElementChild!.innerHTML = icon(name);
    $('arms').innerHTML = ARMS.map(([id, name, words]) => `<span id="${id}" title="${words}">${icon(name)}<b></b></span>`).join('');
    this.pen = $<HTMLCanvasElement>('over').getContext('2d')!;
    this.small = $<HTMLCanvasElement>('map').getContext('2d')!;
    this.snow = $<HTMLCanvasElement>('snow').getContext('2d')!;
    $('homeward').firstElementChild!.innerHTML = icon('home');
  }
  private base!: HTMLCanvasElement;
  reset(base = this.base): void {
    this.base = base;
    this.shown = '';
    this.radio.clear();
    this.news = [];
    this.fresh = 0;
    $('news').hidden = true;
    this.sting = this.paid = 0;
    $('cash').lastElementChild!.textContent = '';
    $('say').textContent = '';
    $('radio').hidden = true;
  }
  say(words: string, keep: number, now: boolean, who = '', wait = false): void {
    this.radio.say(words, keep, now, who, wait);
  }
  /** The base commander. */
  command(lines: string[]): void {
    this.radio.command(lines);
  }
  /** What something you destroyed has done to them. */
  cut(title: string, words: string): void {
    this.news.push({ title, words });
  }
  private paid = 0;
  private sum = 0;
  /** Money in or out. Small sums add up to one line. */
  cash(n: number, why: string): void {
    if (this.paid <= 0) this.sum = 0;
    this.sum += n;
    this.paid = 2.6;
    $('cash').lastElementChild!.textContent = `${this.sum < 0 ? '\u2212' : '+'}$${Math.abs(this.sum)}${why && n < 0 ? ` ${why}` : ''}`;
    $('cash').classList.toggle('minus', this.sum < 0);
  }
  ouch(harm: number, x: number, z: number): void {
    this.sting = Math.min(1, this.sting + 0.18 + harm * 0.02);
    this.from = { x, z };
  }

  draw(sim: Sim, dt: number, touch: boolean, mouse: { x: number; y: number; on: boolean }): void {
    const me = sim.me;
    this.touch = touch;
    const was = this.radio.now;
    if (this.radio.step(dt)) this.onair();
    const { now } = this.radio;
    this.air += dt;
    if (now !== was) {
      this.air = this.flick = 0;
      $('say').textContent = now?.words ?? '';
      $('radio').hidden = !now;
      $('radio').className = !now?.who ? '' : now.who === ACTUAL ? 'actual' : 'enemy';
      $<HTMLImageElement>('face').src = asset(now?.who === ACTUAL ? 'actual.webp' : 'portrait.webp');
      $('pal').textContent = now?.who || sim.pal;
    }
    if (now) this.static(dt);
    this.fresh -= dt;
    if (this.fresh <= 0) {
      const n = this.news.shift();
      $('news').hidden = !n;
      if (n) {
        this.fresh = 5;
        $('news').innerHTML = '<b></b><span></span>';
        $('news').firstElementChild!.textContent = n.title;
        $('news').lastElementChild!.textContent = n.words;
      }
    }
    if (this.paid > 0 && (this.paid -= dt) <= 0) $('cash').lastElementChild!.textContent = '';
    this.sting = Math.max(0, this.sting - dt * 1.7);
    $('sting').style.opacity = String(this.sting * 0.75);
    $('storm').style.opacity = String(me.storm * 0.8);
    const gauge = (id: string, k: number, low: boolean, words: string) => {
      const e = $(id);
      (e.querySelector('.bar i') as HTMLElement).style.width = `${clamp(k) * 100}%`;
      e.classList.toggle('low', low);
      if (e.lastElementChild!.textContent !== words) e.lastElementChild!.textContent = words;
    };
    gauge('armor', me.hp / 100, me.hp < 35, `${Math.ceil(me.hp)}%`);
    const { jobs, gear } = sim;
    const j = jobs?.current;
    const tank = me.fuel === Infinity ? 0 : me.fuel / gear.fuel;
    $('fuel').hidden = me.fuel === Infinity;
    if (me.fuel < Infinity) gauge('fuel', tank, tank < 0.25, me.fuel < 60 ? `${Math.ceil(me.fuel)} s` : `${Math.floor(me.fuel / 60)}:${String(Math.floor(me.fuel % 60)).padStart(2, '0')}`);
    this.task(sim, j);
    const slung = sim.cargo.some((c) => c.state === 'slung');
    const text = [Math.floor(me.missiles), Math.floor(me.air), Math.floor(me.flares), jobs?.cash, j && jobs!.note(j), jobs?.tracked, jobs?.done, slung, me.state === 'parked', Math.floor(me.gun), Math.floor(me.rockets), me.lives, sim.goals.radar, sim.goals.command, sim.goals.crew, sim.crew.filter((a) => a.state === 'aboard').length, sim.zone.mission ? '' : where(sim), sim.net?.level, sim.peace].join();
    if (text !== this.shown) {
      this.shown = text;
      const count = (id: string, n: number, most: number, low: number) => {
        $(id).lastElementChild!.textContent = String(Math.floor(n));
        $(id).hidden = !most;
        $(id).classList.toggle('low', n < low);
      };
      count('gun', me.gun, 1, 90);
      count('rockets', me.rockets, gear.rockets, 6);
      count('missiles', me.missiles, gear.missiles, 1);
      count('air', me.air, gear.air, 1);
      count('flares', me.flares, gear.flares, 1);
      $('missile').hidden = !gear.missiles && !gear.air;
      $('rocket').hidden = !gear.rockets;
      $('flare').hidden = !gear.flares;
      $('drop').hidden = !slung;
      $('bays').hidden = !jobs || me.state !== 'parked';
      $('cash').hidden = !jobs;
      if (jobs) $('cash').firstElementChild!.textContent = `$${jobs.cash}`;
      $('lives').innerHTML = sim.zone.mission || jobs ? icon('heli').repeat(Math.max(0, me.lives)) : '';
      $('lives').title = `Helicopters left: ${me.lives}`;
      $('alert').hidden = !sim.net || sim.peace;
      if (sim.net) $('alert').innerHTML = `Alert <i>${[1, 2, 3, 4].map((l) => `<u class="${l <= sim.net!.level ? 'on' : ''}"></u>`).join('')}</i> ${LEVELS[sim.net.level]}`;
    }
    this.overlay(sim, touch, mouse);
    this.map(sim);
  }

  /** A bad picture on the radio: snow and a rolling bar, worst as he comes on and goes off the air. */
  private static(dt: number): void {
    this.bad -= dt;
    if (this.bad < -0.22) this.bad = 1.2 + Math.random() * 2.6;
    if ((this.flick -= dt) > 0) return;
    this.flick = 1 / 16;
    const ends = Math.max(1 - this.air / 0.5, 1 - this.radio.left / 0.35, 0);
    const rough = this.view.calm ? 0 : Math.max(ends, this.bad < 0 ? 0.45 : 0);
    const p = this.snow;
    const S = p.canvas.width;
    const d = p.createImageData(S, S);
    const bar = (this.air * 21) % (S * 1.5);
    for (let y = 0; y < S; y++) {
      const k = 0.3 + rough * 0.65 + (Math.abs(y - bar) < 4 ? 0.3 : 0);
      for (let x = 0; x < S; x++) {
        const i = (y * S + x) * 4;
        d.data[i] = d.data[i + 1] = d.data[i + 2] = Math.random() * 255;
        d.data[i + 3] = k * (90 + Math.random() * 165);
      }
    }
    p.putImageData(d, 0, 0);
    $('face').style.transform = rough ? `translateX(${(Math.random() - 0.5) * rough * 16}%) skewX(${(Math.random() - 0.5) * rough * 14}deg)` : '';
  }

  /** The strip at the top: which job, what to do now, how far along, how far away. */
  private task(sim: Sim, j: Job | undefined): void {
    const { jobs, me } = sim;
    const got = sim.crew.filter((a) => a.state === 'aboard').length;
    $('pick').hidden = !jobs || !!j || !!sim.over || sim.last?.stage === 4 || me.state === 'gone';
    $('task').hidden = !!jobs && !j;
    if ($('task').hidden) return;
    const g = sim.goals;
    const name = j ? j.name : sim.zone.mission ? (g.command === 'open' ? 'Destroy the command post' : 'Bring the airmen home') : 'Free flight';
    const note = j ? jobs!.note(j) : sim.zone.mission ? (got ? `Fly them home (${got} aboard)` : g.radar === 'done' ? 'Radar down: missiles half blind' : 'Destroy the radar to blind the missiles') : where(sim);
    const goal = this.goal(sim);
    const far = goal ? flat(goal, me) : 0;
    const n = j ? jobs!.count(j) : null;
    const home = !!goal && !!j && flat(goal, sim.home) < 2 && j.kind !== 'final';
    const words = [name, home && me.fuel < Infinity && (me.hp < 30 || me.fuel < flat(me, sim.home) / 26 + 40) ? 'Go home first: repair and refuel' : note, n ? `${n[0]} of ${n[1]}` : '', !goal || far < 25 ? '' : distance(far)];
    ['taskName', 'taskNote', 'taskCount', 'taskFar'].forEach((id, i) => $(id).textContent !== words[i] && ($(id).textContent = words[i]));
    const kind: Icon = j?.kind ?? 'map';
    const mark = $('task').firstElementChild as HTMLElement;
    if (mark.dataset.kind !== kind) [mark.dataset.kind, mark.innerHTML] = [kind, icon(kind)];
    $('taskBar').hidden = !n;
    if (n) ($('taskBar').firstElementChild as HTMLElement).style.width = `${(n[0] / n[1]) * 100}%`;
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
      if (!f.alive || f.hidden) continue;
      const danger = (SPECS[f.kind].range > 0 || (f.kind === 'hatch' && f.lock > 0)) && (f.sees || f.kind === 'hatch') && f.kind !== 'bridge' && (f.kind !== 'trooper' || flat(f, me) < 60);
      const mine = f === sim.target;
      if (!danger && !mine) continue;
      const s = this.view.toScreen({ x: f.x, y: f.y + SPECS[f.kind].tall * 0.5, z: f.z });
      if (!s.on) {
        if (f.kind === 'sam' || f.kind === 'tank' || f.kind === 'flak' || f.kind === 'gunboat' || flies(f.kind)) this.arrow(f, RED, flies(f.kind) ? k * 1.4 : k);
        continue;
      }
      this.corners(s.x, s.y, (f.kind === 'trooper' ? 11 : 12 + SPECS[f.kind].r * 4.2) * k, mine ? GOLD : RED, mine ? 1 : 0.35 + f.sure * 0.55, k);
      if (f.hurt < 2.5) {
        const wide = 38 * k;
        p.fillStyle = 'rgba(20,14,8,.65)';
        p.fillRect(s.x - wide / 2 - 1, s.y - 34 * k, wide + 2, 5);
        p.fillStyle = GOLD;
        p.fillRect(s.x - wide / 2, s.y - 34 * k + 1, (wide * f.hp) / (f.full ?? SPECS[f.kind].hp), 3);
      }
      if ((f.kind === 'sam' || f.kind === 'hatch') && f.lock > 0) {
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
    // The launcher off the map: a ring that closes round you, and where it looks from
    const { far } = sim;
    if (far.lock > 0.04) {
      const s = this.view.toScreen(me);
      const from = { x: me.x + Math.sin(far.way) * 400, z: me.z + Math.cos(far.way) * 400 };
      const color = far.seen ? RED : TEAL;
      p.lineWidth = 4;
      p.strokeStyle = 'rgba(20,14,8,.4)';
      p.beginPath();
      p.arc(s.x, s.y, 74 * k, 0, 7);
      p.stroke();
      p.strokeStyle = color;
      p.beginPath();
      p.arc(s.x, s.y, 74 * k, -Math.PI / 2, -Math.PI / 2 + far.lock * 6.283);
      p.stroke();
      this.label(far.seen ? 'LONG-RANGE LOCK' : 'HIDDEN', s.x, s.y - 86 * k, color, k);
      if (far.seen) {
        this.label('Get low, or behind a rock', s.x, s.y + 98 * k, '#fff6e0', k);
        this.arrow(from, RED, k * 1.2);
      }
    }
    if (sim.oil?.hides) {
      const s = this.view.toScreen(me);
      this.label('HIDDEN IN SMOKE', s.x, s.y - 66 * k, TEAL, k);
    }
    const { ace } = sim;
    const rival = ace?.parts[0];
    if (rival?.alive && !rival.asleep && flat(rival, me) < 170) {
      const s = this.view.toScreen({ x: rival.x, y: rival.y + 2, z: rival.z });
      if (s.on) this.label('VIPER', s.x, s.y - 42 * k, RED, k);
      if (ace!.bait) {
        const t = ace!.bait;
        const q = this.view.toScreen({ x: t.x, y: t.y + t.make.tall * 0.6, z: t.z });
        if (q.on) {
          p.strokeStyle = GOLD;
          p.lineWidth = 3;
          this.diamond(q.x, q.y, 24 * k);
          this.label('SHOOT THE TANK', q.x, q.y + 46 * k, GOLD, k);
        }
      }
    }
    const beam = sim.lights?.holder;
    if (beam && me.state === 'flying') {
      const s = this.view.toScreen(me);
      this.label('SEARCHLIGHT', s.x, s.y - 66 * k, '#fff6e0', k);
      this.arrow(beam.f, GOLD, k * 1.2);
    }
    // The track to break, running towards the train
    const lit = sim.train?.lit ?? [];
    if (lit.length) {
      const l = lit.map((q) => this.view.toScreen({ ...q, y: q.y + 0.4 }));
      for (const [wide, color] of [[11, 'rgba(20,14,8,.45)'], [6, GOLD]] as const) {
        p.strokeStyle = color;
        p.lineWidth = wide * k;
        p.setLineDash([16 * k, 11 * k]);
        p.lineDashOffset = sim.t * 40;
        p.beginPath();
        l.forEach((s, i) => i && s.on && l[i - 1].on && (p.moveTo(l[i - 1].x, l[i - 1].y), p.lineTo(s.x, s.y)));
        p.stroke();
      }
      p.setLineDash([]);
      p.lineDashOffset = 0;
      // Clear of the news at the top and the radio at the bottom
      const seen = l.filter((s) => s.on && s.y > h * 0.32 && s.y < h * 0.72);
      const mid = seen[seen.length >> 1];
      if (mid) this.label('BREAK THE TRACK', mid.x, mid.y - 20 * k, GOLD, k * 1.1);
    }
    // A missile lock closing in
    for (const [i, target] of [me.on, sim.missileSecond].entries()) if (target && me.hold > 0) {
      const s = this.view.toScreen({ x: target.x, y: target.y + SPECS[target.kind].tall * .6, z: target.z });
      if (s.on) {
        const r = (52 - me.hold * 24) * k;
        p.save();
        p.strokeStyle = me.hold === 1 ? '#9bffab' : GOLD;
        p.setLineDash(me.hold === 1 ? [] : [5*k, 4*k]);
        p.lineWidth = 3;
        this.diamond(s.x, s.y, r);
        p.fillStyle = p.strokeStyle;
        p.textAlign = 'center';
        p.font = `bold ${13*k}px B612, sans-serif`;
        p.fillText(`${i+1} ${me.hold === 1 ? 'LOCKED' : 'LOCKING'}`, s.x, s.y + r + 15*k);
        p.restore();
      }
    }
    if (!touch && sim.t - sim.missileDenied < .85) {
      p.save();p.fillStyle=GOLD;p.textAlign='center';p.font=`bold ${17*k}px B612,sans-serif`;
      p.fillText('NOT LOCKED', p.canvas.width/2, p.canvas.height/2+56*k);p.restore();
    }
    // Good sensors see through hills
    if (sim.gear.ups.sensors > 2) for (const f of sim.foes) {
      if (!f.alive || f.hidden || !SPECS[f.kind].range || f.sees || flat(f, me) > 170) continue;
      const s = this.view.toScreen({ x: f.x, y: f.y + 1, z: f.z });
      if (s.on) this.corners(s.x, s.y, 9 * k, '#9fc0ff', 0.6, k);
    }
    const goal = this.goal(sim);
    // The way back, whenever the base is out of the picture
    const back = !goal || flat(goal, sim.home) > 2;
    if (back && !this.view.toScreen({ ...sim.home, y: sim.land.floor(sim.home.x, sim.home.z) + 3 }).on) this.arrow(sim.home, TEAL, k, `Base ${distance(flat(sim.home, me))}`, goal && !this.view.toScreen(goal).on ? goal : null);
    if (goal) {
      const s = this.view.toScreen(goal);
      if (!s.on) this.arrow(goal, GOLD, k * 1.15, distance(flat(goal, me)));
      else if (flat(goal, me) > 14) this.pin(s.x, s.y - (30 + Math.sin(sim.t * 3.5) * 4) * k, k, sim.jobs?.current && flat(goal, sim.home) > 2 ? sim.jobs.current.kind : 'heli');
    }
    // The town's flood gate, while it still has to be shut
    const brake = sim.dam?.brake;
    if (brake) {
      const s = this.view.toScreen({ ...brake, y: 19 });
      if (s.on) this.label('FLOOD GATE OPEN', s.x, s.y - 14 * k, GOLD, k * 1.05);
    }
    const pull = sim.dam?.pull ?? 0;
    // The winch: a ring that fills
    const man = sim.crew.find((a) => a.state === 'lift' || a.state === 'run');
    const seen = sim.crew.find((a) => a.state === 'wait' && flat(a, me) < 60) ?? sim.cargo.find((c) => c.state === 'ground' && flat(c, me) < 60);
    const hook = sim.cargo.find((c) => c.state === 'hook');
    const full = man ? (man.state === 'lift' ? 0.35 + (man.t / (sim.gear.ups.winch ? 1 : 1.6)) * 0.65 : me.cable * 0.35) : hook ? me.cable * 0.4 + (hook.t / (sim.gear.ups.winch ? 0.6 : 1.1)) * 0.6 : brake ? pull : 0;
    if (man || hook || (brake && pull > 0)) {
      const s = this.view.toScreen(me);
      p.lineWidth = 5;
      p.strokeStyle = 'rgba(20,14,8,.45)';
      p.beginPath();
      p.arc(s.x, s.y, 62 * k, 0, 7);
      p.stroke();
      p.strokeStyle = TEAL;
      p.beginPath();
      p.arc(s.x, s.y, 62 * k, -Math.PI / 2, -Math.PI / 2 + 6.283 * Math.min(1, full));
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
        if ('kind' in seen && seen.kind === 'repair') this.label(me.hp > 95 ? 'REPAIR CRATE' : 'REPAIR CRATE: HOVER', s.x, s.y - 40 * k, TEAL, k);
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
    if (sim.jobs) {
      if (me.fuel < flat(me, sim.home) / 26 + 40 || me.hp < 30) return at(sim.home);
      const j = sim.jobs.current;
      return j ? sim.jobs.aim(j) : null;
    }
    if (sim.crew.some((a) => a.state === 'aboard') || me.hp < 30 || me.rockets < 1) return at(sim.home);
    if (!sim.zone.mission) return null;
    const [crash, radar, command] = [sim.zone.sites.find((s) => s.kind === 'crash')!, sim.zone.sites.find((s) => s.kind === 'radar')!, sim.foes.find((f) => f.kind === 'command')!];
    const open = [sim.goals.command === 'open' && command, sim.goals.crew === 'open' && crash, sim.goals.radar === 'open' && radar].filter((q) => !!q);
    open.sort((a, b) => flat(a, me) - flat(b, me));
    return open[0] ? at(open[0]) : null;
  }
  /** Floats over the place to go, with the job's sign in it. */
  private pin(x: number, y: number, k: number, name: Icon): void {
    const p = this.pen;
    const r = 14 * k;
    p.fillStyle = GOLD;
    p.strokeStyle = 'rgba(18,20,12,.8)';
    p.lineWidth = 2.5;
    p.beginPath();
    p.arc(x, y - r * 1.7, r, Math.PI * 0.8, Math.PI * 2.2);
    p.lineTo(x, y);
    p.closePath();
    p.stroke();
    p.fill();
    p.fillStyle = '#17190f';
    stamp(p, name, x, y - r * 1.7, r * 1.25);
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
  private label(words: string, x: number, y: number, color: string, k: number): void {
    const p = this.pen;
    p.font = `700 ${Math.round(14 * Math.max(0.95, k))}px system-ui, sans-serif`;
    p.textAlign = 'center';
    p.lineWidth = 4;
    p.lineJoin = 'round';
    p.strokeStyle = 'rgba(20,14,8,.75)';
    p.strokeText(words, x, y);
    p.fillStyle = color;
    p.fillText(words, x, y);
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
  private arrow(to: { x: number; z: number }, color: string, k: number, words = '', other: Spot | null = null): void {
    const p = this.pen;
    const way = (q: Spot) => Math.atan2((q.z - this.view.camera.position.z + 70) * 0.8, q.x - this.view.camera.position.x);
    const turned = way(to);
    let a = turned;
    if (other) {
      // Two arrows the same way stand side by side
      const gap = Math.atan2(Math.sin(a - way(other)), Math.cos(a - way(other)));
      if (Math.abs(gap) < 0.3) a = way(other) + (gap < 0 ? -0.3 : 0.3);
    }
    const [w, h] = [innerWidth, innerHeight];
    const [rx, ry] = [w / 2 - 46, h / 2 - 46];
    let t = Math.min(rx / Math.max(0.001, Math.abs(Math.cos(a))), ry / Math.max(0.001, Math.abs(Math.sin(a))), Math.max(rx, ry) * 0.8);
    // Not under the map, the gauges, the strip at the top, the radio or your thumbs
    const low = h < 500;
    const hid = () => {
      const [x, y] = [w / 2 + Math.cos(a) * t, h / 2 + Math.sin(a) * t];
      return y < (low ? 78 : 100) || (x > w - (low ? 215 : 280) && y < (low ? 175 : 245)) || (x < (low ? 240 : 310) && y < (low ? 150 : 190)) || (!!this.radio.now && Math.abs(x - w / 2) < (low ? 200 : 340) && y > h - (low ? 105 : 130)) || (this.touch && ((x > w - 265 && y > h - 185) || (x < 175 && y > h - 160)));
    };
    while (t > 60 && hid()) t -= 6;
    const [x, y] = [w / 2 + Math.cos(a) * t, h / 2 + Math.sin(a) * t];
    p.save();
    p.translate(x, y);
    p.rotate(turned);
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
    const room = p.measureText(words).width / 2 + 13 * k;
    const [tx, ty] = [x - Math.cos(turned) * room, y - Math.sin(turned) * 24 * k + 4];
    p.fillText(words, tx + 1, ty + 1);
    p.fillStyle = color;
    p.fillText(words, tx, ty);
  }

  private map(sim: Sim): void {
    const p = this.small;
    const { base } = this;
    p.setTransform(p.canvas.width / 300, 0, 0, p.canvas.width / 300, 0, 0);
    p.clearRect(0, 0, 300, 300);
    p.save();
    p.beginPath();
    p.arc(MID, MID, RIM + 1, 0, 7);
    p.clip();
    const [me, half] = [sim.me, sim.land.half];
    const k = base.width / (half * 2);
    // Beyond the edge: more sea, or more sand
    p.fillStyle = sim.land.height(me.x * 1.4, me.z * 1.4) < 0 ? (sim.zone.night ? '#0b2350' : '#1e4a5e') : sim.zone.night ? '#0a1020' : '#8d7350';
    p.fillRect(0, 0, 300, 300);
    p.drawImage(base, (me.x - MAP / 2 + half) * k, (me.z - MAP / 2 + half) * k, MAP * k, MAP * k, MID - RIM, MID - RIM, RIM * 2, RIM * 2);
    /** One meter. */
    const u = (RIM * 2) / MAP;
    const at = (s: Spot): [number, number] => [(s.x - me.x) * u + MID, (s.z - me.z) * u + MID];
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
    for (const sam of sim.foes) {
      if (sam.kind !== 'sam' || !sam.alive || sam.asleep || flat(sam, me) > MAP) continue;
      const [x, y] = at(sam);
      p.strokeStyle = 'rgba(255,80,45,.85)';
      p.lineWidth = 2;
      p.setLineDash([5, 5]);
      p.beginPath();
      p.arc(x, y, sim.reach(sam) * u, 0, 7);
      p.stroke();
      p.setLineDash([]);
    }
    for (const s of sim.zone.slides ?? []) {
      if (!sim.land.things.near({ x: s.x, y: sim.land.height(s.x, s.z) + 1, z: s.z }, 1).some((q) => q.t.name === 'boulders')) continue;
      const [x, y] = at(s);
      p.fillStyle = '#ffd062';
      p.beginPath();
      p.moveTo(x, y - 5);
      p.lineTo(x + 5, y + 4);
      p.lineTo(x - 5, y + 4);
      p.fill();
    }
    if (sim.train?.lit.length) {
      p.strokeStyle = GOLD;
      p.lineWidth = 4;
      p.beginPath();
      sim.train.lit.forEach((q) => p.lineTo(...at(q)));
      p.stroke();
    }
    const boat = sim.boats?.hospital;
    if (boat && (boat.state === 'wait' || boat.state === 'sail')) dot(boat, 4, '#fff');
    if (sim.dam?.brake) dot(sim.dam.brake, 4.5, GOLD);
    if (sim.train) {
      p.fillStyle = sim.train.stage ? RED : '#c8b8a0';
      sim.train.cars.forEach((c, i) => {
        const [x, y] = at(c);
        p.fillRect(x - (i ? 2 : 3.5), y - (i ? 2 : 3.5), i ? 4 : 7, i ? 4 : 7);
      });
    }
    if (sim.ship) {
      const [x, y] = at(sim.ship);
      p.save();
      p.translate(x, y);
      p.rotate(Math.PI - sim.ship.yaw);
      p.fillStyle = sim.ship.stage ? RED : '#8a9296';
      p.strokeStyle = 'rgba(15,10,6,.75)';
      p.lineWidth = 2;
      const l = 44 * u;
      p.beginPath();
      p.moveTo(0, -l);
      p.lineTo(4, -l * 0.5);
      p.lineTo(4, l);
      p.lineTo(-4, l);
      p.lineTo(-4, -l * 0.5);
      p.closePath();
      p.stroke();
      p.fill();
      p.restore();
    }
    for (const f of sim.foes) if (f.alive && !f.asleep && !f.hidden && SPECS[f.kind].range && (f.mode !== 'calm' || flat(f, me) < (sim.gear.ups.sensors ? 260 : 120))) {
      if (sim.gear.ups.sensors > 1 && f.kind !== 'trooper' && f.kind !== 'sam') {
        const [x, y] = at(f);
        p.fillStyle = 'rgba(255,80,45,.13)';
        p.beginPath();
        p.arc(x, y, SPECS[f.kind].range * u, 0, 7);
        p.fill();
      }
      dot(f, f.kind === 'trooper' ? 1.6 : 3.4, RED);
    }
    for (const c of sim.cargo) if (c.kind === 'repair' && c.state === 'ground' && flat(c, me) < MAP) {
      dot(c, 8, TEAL);
      p.fillStyle = '#101309';
      stamp(p, 'repair', ...at(c), 13);
    } else if (c.state === 'ground' && flat(c, me) < (sim.gear.ups.sensors ? 300 : 160)) dot(c, 3, TEAL);
    for (const j of sim.jobs?.jobs ?? []) {
      if (j.state !== 'open') continue;
      const own = j.id === sim.jobs!.tracked;
      // Far off, only the one you are on. All of them would pile up at the rim
      if (!own && sim.jobs!.tracked && flat(j.spot, me) * u > RIM - 9) continue;
      const [far, a] = [Math.min(flat(j.spot, me) * u, RIM - 9), Math.atan2(j.spot.z - me.z, j.spot.x - me.x)];
      p.strokeStyle = GOLD;
      p.lineWidth = own ? 4 : 2;
      p.beginPath();
      p.arc(MID + Math.cos(a) * far, MID + Math.sin(a) * far, own ? 12 : 8, 0, 7);
      p.stroke();
    }
    if (sim.net) for (const f of sim.net.traffic) if (f.alive && f.trip && flat(f, me) < MAP) dot(f, 2.2, f.trip.job === 'civil' ? '#fff' : f.trip.fuel <= 0 ? '#8a7a68' : '#ffb04a');
    for (const f of sim.foes) if (flies(f.kind) && f.alive) dot(f, f.kind === 'viper' ? 7.5 : 6, RED);
    const out = (i: number) => !!sim.net && sim.net.parts.some((q) => q.site === i) && sim.net.parts.every((q) => q.site !== i || q.down);
    sim.zone.sites.forEach((s, i) => {
      if (s.kind !== 'landmark' && s.kind !== 'home' && flat(s, me) < MAP) dot(s, 4.5, out(i) ? '#6b5a48' : COLORS[s.kind]);
    });
    p.restore();
    this.compass(p, sim);
    // Your base: a landing pad on the map, or on the ring when it is further away
    const far = flat(sim.home, me);
    const a = Math.atan2(sim.home.z - me.z, sim.home.x - me.x);
    const r = far * u < RIM - 12 ? far * u : RING;
    const [hx, hy] = [MID + Math.cos(a) * r, MID + Math.sin(a) * r];
    p.fillStyle = '#101309';
    p.beginPath();
    p.arc(hx, hy, 14.5, 0, 7);
    p.fill();
    p.fillStyle = TEAL;
    stamp(p, 'home', hx, hy, 26);
    $('homeward').hidden = far < 25;
    const words = distance(far);
    if ($('homeward').lastElementChild!.textContent !== words) $('homeward').lastElementChild!.textContent = words;
    p.save();
    p.translate(MID, MID);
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
  /** The ring round the small map. The map never turns, so north stays at the top and only the pointer moves. */
  private compass(p: CanvasRenderingContext2D, sim: Sim): void {
    const g = p.createLinearGradient(40, 10, 260, 290);
    g.addColorStop(0, '#565c45');
    g.addColorStop(0.45, '#2a2f20');
    g.addColorStop(1, '#14170e');
    p.lineWidth = 27;
    p.strokeStyle = g;
    p.beginPath();
    p.arc(MID, MID, RING, 0, 7);
    p.stroke();
    p.lineWidth = 2;
    for (const [r, color] of [[RIM, '#0c0e07'], [148, '#6b7357']] as const) {
      p.strokeStyle = color;
      p.beginPath();
      p.arc(MID, MID, r, 0, 7);
      p.stroke();
    }
    p.strokeStyle = 'rgba(236,228,205,.7)';
    for (let i = 0; i < 24; i++) {
      if (i % 6 === 0) continue;
      const [x, y] = [Math.cos((i * Math.PI) / 12), Math.sin((i * Math.PI) / 12)];
      const long = i % 3 === 0 ? 11 : 6;
      p.lineWidth = i % 3 === 0 ? 3 : 2;
      p.beginPath();
      p.moveTo(MID + x * 145, MID + y * 145);
      p.lineTo(MID + x * (145 - long), MID + y * (145 - long));
      p.stroke();
    }
    p.font = "400 25px 'Saira Stencil One', system-ui, sans-serif";
    p.textAlign = 'center';
    p.textBaseline = 'middle';
    ['N', 'E', 'S', 'W'].forEach((c, i) => {
      p.fillStyle = i ? '#ece4cd' : '#ffb938';
      p.fillText(c, MID + Math.sin((i * Math.PI) / 2) * RING, MID - Math.cos((i * Math.PI) / 2) * RING + 1.5);
    });
    // Where the nose points
    p.save();
    p.translate(MID, MID);
    p.rotate(Math.PI - sim.me.yaw);
    p.fillStyle = '#fff';
    p.strokeStyle = '#101309';
    p.lineWidth = 2.5;
    p.beginPath();
    p.moveTo(0, -RIM - 5);
    p.lineTo(8, -RIM + 10);
    p.lineTo(-8, -RIM + 10);
    p.closePath();
    p.stroke();
    p.fill();
    p.restore();
  }
}

const distance = (m: number) => (m < 995 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);

/** Where you are, in words. */
function where(sim: Sim): string {
  const me = sim.me;
  const s = [...sim.zone.sites].sort((a, b) => flat(a, me) - Math.max(a.w, a.d) - flat(b, me) + Math.max(b.w, b.d))[0];
  const d = flat(s, me);
  if (d < Math.max(s.w, s.d) + 20) return s.name;
  const [x, z] = [me.x - s.x, me.z - s.z];
  const way = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round((Math.atan2(x, -z) / 6.2832 + 1) * 8) % 8];
  return `${Math.round(d / 50) * 50} m ${way} of ${s.name}`;
}

/** The whole map with its names, for the start and pause card. */
export function bigMap(c: HTMLCanvasElement, base: HTMLCanvasElement, sim: Sim, open: Job[] = [], looked = ''): void {
  const css = c.clientWidth || 320;
  const S = (c.width = c.height = Math.round(css * Math.min(devicePixelRatio, 2)));
  const u = S / css;
  const p = c.getContext('2d')!;
  p.drawImage(base, 0, 0, S, S);
  const half = sim.land.half;
  const at = (v: number) => ((v + half) / (half * 2)) * S;
  p.font = `600 ${Math.round(11 * u)}px system-ui, sans-serif`;
  p.lineWidth = 3 * u;
  p.lineJoin = 'round';
  // Names that would run into each other are left out, the most useful ones first
  const rank: SiteKind[] = ['home', 'town', 'base', 'port', 'refinery', 'radar', 'field', 'platform', 'depot', 'power', 'prison', 'mast', 'sam', 'crash', 'landmark', 'checkpoint'];
  const used: [number, number, number][] = [];
  const list = [...sim.zone.sites].sort((a, b) => rank.indexOf(a.kind) - rank.indexOf(b.kind));
  const mark = (s: Site) => {
    const [x, y] = [at(s.x), at(s.z)];
    p.fillStyle = COLORS[s.kind];
    p.strokeStyle = 'rgba(20,13,6,.8)';
    p.beginPath();
    p.arc(x, y, (s.kind === 'checkpoint' || s.kind === 'landmark' ? 2.5 : 4) * u, 0, 7);
    p.stroke();
    p.fill();
  };
  if (sim.net) links(p, at, u, sim, sim.net);
  list.forEach(mark);
  for (const s of list) {
    const w = p.measureText(s.name).width;
    const [x0, y] = [at(s.x), at(s.z)];
    const right = x0 + 8 * u + w < S;
    const x = right ? x0 + 7 * u : x0 - 7 * u - w;
    if (used.some(([a, b, l]) => Math.abs(b - y) < 13 * u && x < a + l + 4 * u && a < x + w + 4 * u)) continue;
    used.push([x, y, w]);
    p.fillStyle = COLORS[s.kind];
    p.strokeText(s.name, x, y + 4 * u);
    p.fillText(s.name, x, y + 4 * u);
  }
  // Drawn on by hand: a ring that doesn't quite meet, and a number
  open.forEach((j, i) => {
    const on = j.id === looked;
    const [x, y, r] = [at(j.spot.x), at(j.spot.z), (on ? 15 : 11) * u];
    for (const [color, wide] of [['rgba(16,18,10,.75)', on ? 7.5 : 5], [on ? '#fff3cf' : j.main ? GOLD : TEAL, on ? 4 : 2.4]] as const) {
      p.strokeStyle = color;
      p.lineWidth = wide * u;
      p.beginPath();
      for (let a = 0; a <= 7.1; a += 0.3) {
        const q = r * (1 + Math.sin(a * 2.3 + i * 1.7) * 0.07 + a * 0.02);
        p.lineTo(x + Math.cos(a - 1.1 + i) * q, y + Math.sin(a - 1.1 + i) * q * 0.94);
      }
      p.stroke();
    }
    // On the left, since the names stand on the right
    p.textAlign = 'right';
    const [tx, ty] = [clamp(x - r * 0.95, 16 * u, S), clamp(y - r * 0.6, 15 * u, S)];
    p.font = `400 ${Math.round((on ? 21 : 17) * u)}px 'Saira Stencil One', system-ui, sans-serif`;
    p.lineWidth = 4 * u;
    p.strokeStyle = 'rgba(16,18,10,.85)';
    p.strokeText(String(i + 1), tx, ty);
    p.fillStyle = on ? '#fff3cf' : j.main ? GOLD : TEAL;
    p.fillText(String(i + 1), tx, ty);
    p.textAlign = 'left';
  });
  for (const q of sim.cargo) {
    if (q.kind !== 'repair' || q.state !== 'ground') continue;
    const [x, y] = [at(q.x), at(q.z) + 14 * u];
    p.fillStyle = TEAL;
    p.strokeStyle = 'rgba(16,18,10,.85)';
    p.lineWidth = 3 * u;
    p.beginPath();
    p.arc(x, y, 7.5 * u, 0, 7);
    p.stroke();
    p.fill();
    p.fillStyle = '#101309';
    stamp(p, 'repair', x, y, 12 * u);
  }
  // What is out of action gets a cross
  p.strokeStyle = '#fff';
  p.lineWidth = 2 * u;
  for (const q of sim.net?.parts ?? []) {
    if (!q.down) continue;
    const [x, y, r] = [at(q.x), at(q.z), 5 * u];
    p.beginPath();
    p.moveTo(x - r, y - r);
    p.lineTo(x + r, y + r);
    p.moveTo(x + r, y - r);
    p.lineTo(x - r, y + r);
    p.stroke();
  }
  const me = sim.me;
  p.save();
  p.translate(at(me.x), at(me.z));
  p.rotate(Math.PI - me.yaw);
  p.scale(u, u);
  p.fillStyle = '#fff';
  p.strokeStyle = '#1a120b';
  p.lineWidth = 2;
  p.beginPath();
  p.moveTo(0, -10);
  p.lineTo(7, 8);
  p.lineTo(0, 4);
  p.lineTo(-7, 8);
  p.closePath();
  p.stroke();
  p.fill();
  p.restore();
}

/** Radars to the missiles they guide, how far those reach, and who is on the roads. */
function links(p: CanvasRenderingContext2D, at: (v: number) => number, u: number, sim: Sim, net: Network): void {
  const m = at(1) - at(0);
  for (const f of sim.foes) {
    if (f.kind !== 'sam' || !f.alive || f.asleep) continue;
    const blind = sim.blind(f);
    p.fillStyle = blind ? 'rgba(255,95,154,.10)' : 'rgba(255,70,60,.20)';
    p.strokeStyle = 'rgba(255,90,70,.75)';
    p.lineWidth = 1.2 * u;
    p.beginPath();
    p.arc(at(f.x), at(f.z), sim.reach(f) * m, 0, 7);
    p.fill();
    p.stroke();
    const g = net.guides.get(f.id);
    if (!g || g.down) continue;
    p.strokeStyle = PARTS.radar;
    p.lineWidth = 1.6 * u;
    p.setLineDash([5 * u, 4 * u]);
    p.beginPath();
    p.moveTo(at(g.x), at(g.z));
    p.lineTo(at(f.x), at(f.z));
    p.stroke();
    p.setLineDash([]);
  }
  p.lineWidth = 1.5 * u;
  p.strokeStyle = 'rgba(20,13,6,.8)';
  for (const f of net.traffic) {
    if (!f.alive || !f.trip) continue;
    p.fillStyle = f.trip.job === 'civil' ? '#fff' : f.trip.fuel <= 0 ? '#8a7a68' : '#ffb04a';
    p.beginPath();
    p.arc(at(f.x), at(f.z), 1.9 * u, 0, 7);
    p.stroke();
    p.fill();
  }
  p.lineWidth = 3 * u;
}

/** The enemy's parts and what each one does, for the pause card. */
export function partList(el: HTMLElement, sim: Sim): void {
  el.replaceChildren();
  if (!sim.net) return;
  const order: Role[] = ['radar', 'power', 'fuel', 'mast', 'barracks', 'command', 'sam', 'bridge'];
  for (const q of [...sim.net.parts].sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role))) {
    const li = document.createElement('li');
    li.className = q.down ? 'down' : '';
    const [dot, name, does] = [document.createElement('i'), document.createElement('b'), document.createElement('span')];
    dot.style.background = PARTS[q.role];
    name.textContent = q.name;
    does.textContent = q.down ? 'Out of action' : q.does;
    li.append(dot, name, does);
    el.append(li);
  }
}