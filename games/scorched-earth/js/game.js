'use strict';
// ---- weapon definitions ----
const WEAPON_ORDER = ['missile', 'napalm', 'shotgun', 'nuke', 'ricochet', 'cluster'];
const WEAPONS = {
  missile: {
    label: 'Missile', ammo: 4, color: '#ffb35c', minPower: 10,
    speed: (p) => 82 * Math.sqrt(p), // range ~ K^2/900 * p px at 45deg (linear-in-power)
    blast: (p) => 20 + p * 0.22,
    dmg: (p) => 30 + p * 0.55,
  },
  napalm: {
    label: 'Napalm', ammo: 2, color: '#7fd0ff', minPower: 10,
    speed: (p) => 74 * Math.sqrt(p),
    blast: (p) => 12 + p * 0.14,
    zoneR: (p) => 34 + p * 0.3,
    ttl: 3.4, dps: 34,
  },
  shotgun: {
    label: 'Shotgun', ammo: 2, color: '#ff9d5f', minPower: 25, pellets: 6,
    speed: (p) => 97 * Math.sqrt(p),
    blast: (p) => 7,
    dmg: (p) => 13,
  },
  nuke: {
    label: 'Nuke', ammo: 1, color: '#cfe6ff', minPower: 25,
    speed: (p) => 78 * Math.sqrt(p),
    blast: (p) => 78 + p * 0.5,
    dmg: (p) => 60 + p * 1.3,
  },
  ricochet: {
    label: 'Ricochet', ammo: 3, color: '#8fe8a0', minPower: 20, bounces: 3,
    speed: (p) => 86 * Math.sqrt(p),
    blast: (p) => 24 + p * 0.3,
    dmg: (p) => 32 + p * 0.6,
  },
  cluster: {
    label: 'Cluster', ammo: 2, color: '#e8b0ff', minPower: 25, bomblets: 5,
    speed: (p) => 76 * Math.sqrt(p),
    blast: (p) => 14 + p * 0.12,  // parent pop; real damage comes from the bomblets
    dmg: (p) => 18 + p * 0.25,
  },
  // submunitions of 'cluster'; never fired directly, never listed in WEAPON_ORDER
  clusterBomblet: {
    label: 'Cluster Bomblet', color: '#e8b0ff', minPower: 10,
    speed: () => 0, // velocity is set at split time
    blast: (p) => 16 + p * 0.16,
    dmg: (p) => 26 + p * 0.5,
  },
};

const D2R = Math.PI / 180;
const TANK_HALF_W = 22;

// carve into a cloned height array (for AI simulation) without touching the live terrain
function carveOn(h, terrain, x, y, r) {
  if (r <= 0) return;
  const W = terrain.W;
  const x0 = clamp(Math.floor(x - r), 0, W - 1);
  const x1 = clamp(Math.ceil(x + r), 0, W - 1);
  const r2 = r * r;
  for (let i = x0; i <= x1; i++) {
    const dx = i - x;
    const dy = Math.sqrt(Math.max(0, r2 - dx * dx));
    const bot = y + dy; // h is surface-y: lowering = larger y = removed ground
    if (bot > h[i]) h[i] = clamp(bot, 8, terrain.floor);
  }
}

function damageAt(w, power, d, R) {
  if (d >= R || !w.dmg) return 0;
  let m = 1 - d / (R * 1.15);
  m = clamp(m, 0, 1.15);
  return Math.round(w.dmg(power) * m);
}

// Pure flight simulation used by the AI and the trajectory preview.
// h = Float32Array of terrain heights; tanks = [{tank:{x,y}}]
function computeFlight(h, tanks, x0, y0, vx, vy, windAccel, maxT = 8, bounces = 0) {
  const W = Config.W, H = Config.H, G = Config.G;
  const dt = 1 / 60, sub = 2, sdt = dt / sub;
  let x = x0, y = y0, VX = vx, VY = vy, t = 0, bnc = bounces, wallB = 0;
  const pts = [];
  while (t < maxT) {
    for (let s = 0; s < sub; s++) {
      VX += windAccel * sdt;
      VY += G * sdt;
      x += VX * sdt;
      y += VY * sdt;
      if (x < -40 || x > W + 40 || y > H + 60) {
        // side wall: separate budget from ground bounces, never off the bottom
        if (y <= H + 60 && wallB < 6) {
          wallB++;
          VX = -VX * 0.8;
          x = clamp(x, 4, W - 4);
          continue;
        }
        return { hit: { type: 'off', x, y }, pts };
      }
      if (x >= 0 && x <= W - 1) {
        const hx = x | 0;
        if (y >= h[hx]) {
          if (bnc > 0) { // ricochet: reflect off the ground and keep flying
            bnc--;
            VX *= 0.82;
            VY = -Math.abs(VY) * 0.55;
            x = clamp(x, 2, W - 3);
            y = h[hx] - 6;
            if (Math.abs(VY) < 35) return { hit: { type: 'ground', x, y }, pts }; // too slow to bounce
            continue;
          }
          return { hit: { type: 'ground', x: clamp(x, 2, W - 3), y }, pts };
        }
      }
      const tSafe = 20;
      for (let k = 0; k < tanks.length; k++) {
        const tk = tanks[k];
        if (!tk.alive) continue;
        const dx = x - tk.tank.x, dy = y - tk.tank.y;
        if (dx * dx + dy * dy < tSafe * tSafe) {
          // a tank is not a bouncing surface — shells stop on contact
          return { hit: { type: 'tank', tank: tk, x, y }, pts };
        }
      }
    }
    pts.push({ x, y });
    t += dt;
  }
  return { hit: { type: 'off', x, y }, pts };
}

// ------------------------------------------------------------------
class Game {
  constructor(canvas, roster) {
    this.canvas = canvas;
    this.W = Config.W;
    this.H = Config.H;
    this.t = 0;
    this.phase = 'intro';      // intro | aim | shot | over
    this.introTimer = 1.4;
    this.turnNum = 0;
    this.current = null;
    this.preview = true;

    this.players = [];
    this.projectiles = [];
    this.fires = [];
    this.particles = [];
    this.texts = [];

    this.windAccel = 0;
    this.windShown = 0;
    this.shake = 0;
    this.flash = 0;
    this.slowmo = 0;

    this.logs = [];
    this.keys = Object.create(null);
    this.aimSpeed = 1; // the touch stick lowers this for fine aiming
    this.bound = { harvest: null };
    this.previewPts = null;

    const colors = ['#ff5340', '#3f8cff', '#3ecf5e', '#ffb020', '#b96ee8', '#35d5cc', '#ff7ab8'];
    let humanN = 0, botN = 0;
    roster.forEach((r, i) => {
      const name = r.isBot ? 'Bot ' + (++botN) : 'Human ' + (++humanN);
      this.players.push(this.makePlayer(name, r.isBot, colors[i % colors.length]));
    });
    this.buildWeaponBar();
    this.newGame();
  }

  makePlayer(name, isBot, color) {
    return {
      id: name, name, isBot, color,
      alive: true, deadFx: 0,
      tank: {
        x: 0, y: 0, hp: 100, angle: 45, power: 60,
        aimDir: 1, weapon: 'missile',
        ammo: { missile: WEAPONS.missile.ammo, napalm: WEAPONS.napalm.ammo, shotgun: WEAPONS.shotgun.ammo, nuke: WEAPONS.nuke.ammo, ricochet: WEAPONS.ricochet.ammo, cluster: WEAPONS.cluster.ammo },
        trackAnim: 0, flash: 0, recoil: 0,
        falling: false, vy: 0, fallStartY: 0,
        moving: false,
      },
      ai: { target: null, thinkDelay: 0, fireDelay: 0 },
    };
  }

  newGame() {
    this.terrain = new Terrain(this.W, this.H).gen((Math.random() * 2 ** 31) | 0);
    this.placePlayers();
    this.projectiles = [];
    this.fires = [];
    this.particles = [];
    this.texts = [];
    this.logs = [];
    this.turnNum = 0;
    this.phase = 'intro';
    this.introTimer = 1.5;
    this.current = this.players[0];
    this.slowmo = 0;
    this.shake = 0;
    this.flash = 0;
    this.setHudVisible(true);
    this.renderLog();
    this.toast('GET READY');
    this.hideGameOver();
  }

  placePlayers() {
    const alive = this.players.filter(p => p.alive);
    const N = alive.length;
    alive.forEach((p, i) => {
      const t = p.tank;
      const baseX = ((i + 1) * this.W) / (N + 1);
      for (let tries = 0; tries < 40; tries++) {
        const x = clamp(baseX + randi(-60, 60), 30, this.W - 30);
        const xi = Math.round(x);
        const h = this.terrain.h;
        const slope = Math.abs(h[Math.min(this.W - 2, xi + 8)] - h[Math.max(1, xi - 8)]);
        if (slope <= 40) {
          t.x = x;
          t.y = h[xi] - 15;      // y = tank center; feet at y + 15
          t.aimDir = x < this.W / 2 ? 1 : -1;
          break;
        }
      }
      t.hp = 100;
      t.angle = 45;
      t.power = 60;
      t.falling = false;
      t.vy = 0;
    });
  }

  // ---------------- turn flow ----------------
  startTurn() {
    this.phase = 'aim';
    this.turnNum++;
    if (this.current.isBot) this.current.ai = { target: null, thinkDelay: 0.9, fireDelay: 0 };
    // wind changes every turn
    const calm = randi(0, 9) === 0;
    const mag = calm ? 0 : randi(2, 36);
    const dir = Math.random() < 0.5 ? 1 : -1;
    this.windShown = mag * dir;
    this.windAccel = this.windShown * 16;
    this.toast('TURN ' + this.turnNum + ' — ' + this.current.name, 1700);
    this.updateHud();
  }

  nextPlayer() {
    const alive = this.players.filter(p => p.alive);
    // last tank standing wins the round, empty stock or not
    if (alive.length <= 1) return this.endGame(alive[0] || null);
    // out-of-ammo tanks self-destruct instead of stalling the game forever
    for (const p of alive) {
      if (!this.hasAmmo(p.tank)) {
        this.toast(p.name + ' RAN OUT OF AMMO!', 1700);
        this.kill(p, 0);
      }
    }
    const next = this.players.filter(p => p.alive);
    if (next.length <= 1) return this.endGame(next[0] || null);
    const i = next.indexOf(this.current);
    this.current = next[(i + 1) % next.length];
    this.startTurn();
  }

  hasAmmo(t) { return Object.values(t.ammo).some(a => a > 0); }

  endGame(winner) {
    this.phase = 'over';
    if (!winner) return;
    const anyHuman = this.players.some(p => p.alive && !p.isBot);
    (anyHuman ? Sound.win : Sound.lose)();
    this.showGameOver(winner.name + ' WINS!');
  }

  // ---------------- input ----------------
  setWeapon(key) {
    const t = this.current.tank;
    if (this.phase !== 'aim' || this.current.isBot) return;
    if (!t.ammo[key]) return;
    t.weapon = key;
    t.power = Math.max(t.power, WEAPONS[key].minPower);
    Sound.tick();
    this.updateHud();
  }

  cycleWeapon() {
    const t = this.current.tank;
    let i = WEAPON_ORDER.indexOf(t.weapon);
    for (let k = 0; k < WEAPON_ORDER.length; k++) {
      i = (i + 1) % WEAPON_ORDER.length;
      if (t.ammo[WEAPON_ORDER[i]]) { this.setWeapon(WEAPON_ORDER[i]); return; }
    }
  }

  aimByKey(dt) {
    const t = this.current.tank;
    const k = this.keys;
    const rot = (k.ArrowLeft || k.a) && (k.ArrowRight || k.d) ? 0 : 95 * this.aimSpeed * dt;
    if (k.ArrowLeft || k.a) {
      if (t.aimDir > 0) {
        t.angle = Math.min(86, t.angle + rot);
        if (t.angle >= 86) { t.aimDir = -1; t.angle = 84; }
      } else {
        t.angle = Math.max(5, t.angle - rot);
        if (t.angle <= 5) { t.aimDir = 1; t.angle = 6; }
      }
    }
    if (k.ArrowRight || k.d) {
      if (t.aimDir > 0) {
        t.angle = Math.max(5, t.angle - rot);
        if (t.angle <= 5) { t.aimDir = -1; t.angle = 6; }
      } else {
        t.angle = Math.min(86, t.angle + rot);
        if (t.angle >= 86) { t.aimDir = 1; t.angle = 84; }
      }
    }
    if (k.ArrowUp || k.w) t.power = Math.min(100, t.power + 60 * this.aimSpeed * dt);
    if (k.ArrowDown || k.s) t.power = Math.max(WEAPONS[t.weapon].minPower, t.power - 60 * this.aimSpeed * dt);
  }

  aimByPointer(px, py, dragging) {
    if (this.phase !== 'aim' || this.current.isBot) return;
    const t = this.current.tank;
    const dx = px - t.x, dy = py - t.y;
    if (Math.abs(dx) < 12 && Math.abs(dy) < 12) return;
    t.aimDir = dx > 0 ? 1 : -1;
    const a = Math.atan2(-Math.abs(dy), Math.abs(dx));
    t.angle = clamp(a * 180 / Math.PI, 5, 85);
    if (dragging) {
      const d = Math.hypot(dx, dy);
      t.power = clamp(Math.round(d / 7.5), WEAPONS[t.weapon].minPower, 100);
    }
    this.updateHud();
  }

  fire() {
    if (this.phase !== 'aim') return;
    const p = this.current;
    const t = p.tank;
    const w = WEAPONS[t.weapon];
    if (!t.ammo[t.weapon]) return;
    t.ammo[t.weapon]--;
    t.flash = 1;
    t.recoil = 1;
    this.phase = 'shot';
    this.spawnShot(p);
    Sound.shoot();
    this.updateHud();
  }

  spawnShot(p) {
    const t = p.tank;
    const w = WEAPONS[t.weapon];
    const rad = t.aimDir > 0 ? t.angle * D2R : (180 - t.angle) * D2R;
    const pivX = t.x + Math.cos(rad) * 10;
    const pivY = t.y + 2 - Math.sin(rad) * 6;
    const mx = pivX + Math.cos(rad) * 30;
    const my = pivY - Math.sin(rad) * 30;
    const dirX = Math.cos(rad), dirY = -Math.sin(rad);
    const speed = w.speed(t.power);
    if (t.weapon === 'shotgun') {
      const n = w.pellets;
      for (let i = 0; i < n; i++) {
        const spread = D2R * rand(-7, 7);
        const cs = Math.cos(spread), sn = Math.sin(spread);
        const vx = dirX * cs - dirY * sn, vy = dirX * sn + dirY * cs;
        this.projectiles.push(this.makeProj(mx, my, vx * speed * rand(0.92, 1.03), vy * speed * rand(0.92, 1.03), t.weapon, p));
      }
    } else {
      this.projectiles.push(this.makeProj(mx, my, dirX * speed, dirY * speed, t.weapon, p));
    }
    // muzzle smoke
    for (let i = 0; i < 5; i++) {
      this.spawnP({ x: mx, y: my, vx: dirX * rand(30, 90) + rand(-25, 25), vy: dirY * rand(20, 60) - 15, type: 'smoke', life: rand(0.5, 0.9), max: 0.9, size: rand(5, 11), color: '#9aa3b5' });
    }
  }

  makeProj(x, y, vx, vy, weapon, owner) {
    return { x, y, vx, vy, weapon, power: owner.tank.power, owner, dead: false, age: 0, bounces: WEAPONS[weapon].bounces || 0, wallBounces: 0 };
  }

  // ---------------- resolution ----------------
  explode(x, y, weaponKey, power, owner) {
    const w = WEAPONS[weaponKey];
    const R = w.blast(power);
    this.terrain.carve(x, y, R + 2);
    const s = R / 36; // fx scale
    this.shake = Math.min(24, this.shake + R * 0.22);
    if (weaponKey === 'nuke') { this.flash = 0.85; this.slowmo = 0.45; }
    Sound.blast(Math.min(1.35, s));

    // ring + fireball + smoke + debris
    this.spawnP({ x, y, type: 'ring', life: 0.6, max: 0.6, size: R * 0.9, maxR: R * 1.55, color: weaponKey === 'nuke' ? '#cfe6ff' : '#ffd27a' });
    const fireN = Math.round(10 + 16 * s), sparkN = Math.round(6 + 10 * s), smokeN = Math.round(8 + 12 * s), debrisN = Math.round(4 + 7 * s);
    for (let i = 0; i < fireN; i++) {
      const a = rand(0, TAU), v = rand(30, 260) * s, r = rand(3, 9) * s;
      this.spawnP({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, type: 'fire', life: rand(0.35, 0.7), max: 0.7, size: r, color: pick(['#fff3c4', '#ffd27a', '#ff9d4d', '#ff6a33']) });
    }
    for (let i = 0; i < sparkN; i++) {
      const a = rand(0, TAU), v = rand(120, 520) * s;
      this.spawnP({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, type: 'spark', life: rand(0.25, 0.6), max: 0.6, size: rand(1.5, 3.2), color: '#ffe9b0' });
    }
    for (let i = 0; i < smokeN; i++) {
      const a = rand(0, TAU), v = rand(15, 90) * s;
      this.spawnP({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - rand(20, 80), type: 'smoke', life: rand(0.8, 1.8), max: 1.8, size: rand(7, 16) * s, color: '#565e70' });
    }
    for (let i = 0; i < debrisN; i++) {
      const a = rand(0, TAU), v = rand(90, 330) * s;
      this.spawnP({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120, type: 'debris', life: rand(0.9, 1.6), max: 1.6, size: rand(2.5, 5.5), color: '#4a3527', grav: 1 });
    }

    // damage
    for (const p of this.players) {
      if (!p.alive) continue;
      const d = Math.hypot(x - p.tank.x, y - p.tank.y);
      const dmg = damageAt(w, power, d, R);
      if (dmg > 0) this.applyDamage(p, dmg);
    }
  }

  applyDamage(p, dmg) {
    const t = p.tank;
    t.hp = Math.max(0, t.hp - dmg);
    this.texts.push({ x: t.x + rand(-8, 8), y: t.y - 42, text: '-' + dmg, life: 1.1, max: 1.1, color: '#ff7a6a' });
    Sound.hit();
    if (t.hp <= 0) this.kill(p, dmg);
  }

  kill(p, dmg) {
    if (!p.alive) return;
    p.alive = false;
    p.deadFx = 0;
    const t = p.tank;
    this.log(p.name + ' was destroyed!');
    // big death explosion
    this.shake = Math.min(26, this.shake + 12);
    Sound.blast(1.1);
    for (let i = 0; i < 26; i++) {
      const a = rand(0, TAU), v = rand(60, 340);
      this.spawnP({ x: t.x, y: t.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 90, type: 'fire', life: rand(0.4, 0.8), max: 0.8, size: rand(3, 8), color: pick(['#ffe9b0', '#ff9d4d', '#ff6a33']) });
    }
    for (let i = 0; i < 18; i++) {
      const a = rand(0, TAU), v = rand(40, 200);
      this.spawnP({ x: t.x, y: t.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, type: 'smoke', life: rand(1, 2.4), max: 2.4, size: rand(8, 20), color: '#3d4250' });
    }
    for (let i = 0; i < 10; i++) {
      this.spawnP({ x: rand(-14, 14) + t.x, y: t.y + rand(-4, 8), vx: rand(-30, 30), vy: -rand(30, 120), type: 'debris', life: rand(1, 1.8), max: 1.8, size: rand(3, 6), color: p.color, grav: 1 });
    }
    this.updateHud();
  }

  ignite(x, y, weaponKey, power, owner) {
    const w = WEAPONS[weaponKey];
    const R = w.blast(power);
    this.terrain.carve(x, y, R + 1);
    this.fires.push({ x, y: this.terrain.surfaceY(x), r: w.zoneR(power), ttl: w.ttl, max: w.ttl, tick: 0, crackleT: 0.35, owner });
    this.shake = Math.min(18, this.shake + 8);
    Sound.blast(0.7);
    const s = R / 26;
    for (let i = 0; i < 16 * s; i++) {
      this.spawnP({ x, y, vx: rand(-40, 40), vy: rand(-120, -20), type: 'fire', life: rand(0.4, 0.9), max: 0.9, size: rand(3, 7), color: pick(['#ffe9b0', '#ffc46a']) });
    }
  }

  // ---------------- update ----------------
  update(rawDt) {
    const dt = Math.min(0.05, rawDt) * (this.slowmo > 0 ? 0.4 : 1);
    if (this.slowmo > 0) this.slowmo -= rawDt;
    this.t += dt;

    if (this.introTimer > 0) {
      this.introTimer -= rawDt;
      if (this.introTimer <= 0) this.startTurn();
    }

    // never leave a dead or ammo-less tank holding the turn (advance + self-destruct)
    if (this.phase === 'aim' && this.current && (!this.current.alive || !this.hasAmmo(this.current.tank))) {
      this.nextPlayer();
      return;
    }

    this.updateProjectiles(dt);
    this.updateFires(dt);
    this.updateTanks(dt);
    this.updateParticles(dt);
    this.updateTexts(rawDt);
    this.shake = Math.max(0, this.shake - 55 * rawDt);
    this.flash = Math.max(0, this.flash - 1.6 * rawDt);
    if (this.previewPts && this.phase !== 'aim') this.previewPts = null;

    // human aiming input
    if (this.phase === 'aim' && !this.current.isBot) {
      this.aimByKey(dt);
      this.computePreview();
    }
    this.updateAI(rawDt);

    if (this.phase === 'shot' && this.projectiles.length === 0 && this.fires.length === 0) {
      this.updateHud();
      this.nextPlayer();
    }
    this.updateHud();
  }

  computePreview() {
    if (!this.preview) { this.previewPts = null; return; }
    const t = this.current.tank;
    const w = WEAPONS[t.weapon];
    const rad = t.aimDir > 0 ? t.angle * D2R : (180 - t.angle) * D2R;
    const speed = w.speed(t.power);
    const tanks = this.players.map(p => ({ tank: p.tank, alive: p.alive }));
    const res = computeFlight(this.terrain.h, tanks, t.x + Math.cos(rad) * 30, t.y + 2 - Math.sin(rad) * 36, Math.cos(rad) * speed, -Math.sin(rad) * speed, this.windAccel, 8, w.bounces || 0);
    this.previewHit = res.hit;
    let pts = res.pts;
    if (t.weapon === 'cluster' && res.hit.type !== 'off') {
      // coarse bomblet arcs: fixed fan angles, deterministic mid-speed (live uses rand)
      for (let i = 0; i < 5; i++) {
        const a = D2R * (40 + i * 25);
        const bf = computeFlight(this.terrain.h, tanks, res.hit.x, res.hit.y - 26, Math.cos(a) * 300, -Math.sin(a) * 300, this.windAccel, 6, 0);
        pts = pts.concat(bf.pts);
      }
    }
    this.previewPts = pts;
  }

  updateProjectiles(dt) {
    const G = Config.G, W = Config.W, H = Config.H;
    const sub = 2, sdt = dt / sub;
    for (const pr of this.projectiles) {
      if (pr.dead) continue;
      pr.age += dt;
      let stop = null;
      for (let s = 0; s < sub && !stop; s++) {
        pr.vx += this.windAccel * sdt;
        pr.vy += G * sdt;
        pr.x += pr.vx * sdt;
        pr.y += pr.vy * sdt;
        if (pr.x < -40 || pr.x > W + 40 || pr.y > H + 60) {
          stop = { x: clamp(pr.x, 4, W - 4), y: clamp(pr.y, 20, H - 10), off: true, dir: pr.y > H + 60 ? 'b' : (pr.x < 0 ? 'l' : 'r') };
        } else if (pr.x >= 0 && pr.x <= W - 1) {
          const hx = pr.x | 0;
          if (pr.y >= this.terrain.h[hx]) stop = { x: clamp(pr.x, 2, W - 3), y: pr.y };
        }
        if (!stop) {
          for (const p of this.players) {
            if (!p.alive) continue;
            const dx = pr.x - p.tank.x, dy = pr.y - p.tank.y;
            if (dx * dx + dy * dy < 20 * 20) { stop = { x: pr.x, y: pr.y, tank: true }; break; }
          }
        }
      }
      // trailing smoke
      if (pr.age % 0.03 < dt) {
        this.spawnP({ x: pr.x, y: pr.y, vx: rand(-15, 15), vy: rand(-15, 15), type: 'smoke', life: rand(0.5, 1), max: 1, size: rand(3.5, 6.5), color: pr.weapon === 'napalm' ? '#cfe2ff' : '#ffd9b0' });
      }
      if (stop) {
        // ricoochet: shells bounce off the ground (and screen walls) until their
        // bounce budget runs out — a direct tank hit always explodes immediately
        if (pr.weapon === 'ricochet' && pr.bounces > 0 && !stop.tank && !stop.off) {
          pr.bounces--;
          pr.vx *= 0.82;
          pr.vy = -Math.abs(pr.vy) * 0.55;
          const hx = Math.min(Math.max(stop.x | 0, 0), W - 1);
          pr.x = stop.x;
          pr.y = this.terrain.h[hx] - 6;
          if (Math.abs(pr.vy) < 35) {
            pr.dead = true;
            this.explode(pr.x, pr.y, pr.weapon, pr.power, pr.owner);
          } else {
            for (let i = 0; i < 4; i++) {
              this.spawnP({ x: pr.x + rand(-5, 5), y: this.terrain.h[hx] - 4, vx: rand(-35, 35), vy: rand(-50, -6), type: 'smoke', life: rand(0.2, 0.4), max: 0.4, size: rand(2, 4), color: '#cdd6bc' });
            }
            Sound.tick();
          }
        } else if (pr.weapon === 'ricochet' && stop.off && stop.dir !== 'b' && pr.wallBounces < 6) {
          pr.wallBounces++;
          pr.vx = -pr.vx * 0.8;
          pr.x = clamp(stop.x, 4, W - 4);
          pr.y = stop.y;
          Sound.tick();
        } else {
          pr.dead = true;
          if (pr.weapon === 'napalm') {
            this.ignite(stop.x, stop.y, pr.weapon, pr.power, pr.owner);
          } else if (pr.weapon === 'cluster') {
            // parent pops at the impact point, then splits into bomblets
            this.explode(stop.x, stop.y, pr.weapon, pr.power, pr.owner);
            const n = WEAPONS.cluster.bomblets;
            for (let i = 0; i < n; i++) {
              const ang = D2R * (40 + i * 25 + rand(-8, 8));
              const v = rand(240, 360);
              this.projectiles.push(this.makeProj(stop.x, stop.y - 26, Math.cos(ang) * v, -Math.sin(ang) * v, 'clusterBomblet', pr.owner));
            }
          } else {
            this.explode(stop.x, stop.y, pr.weapon, pr.power, pr.owner);
          }
        }
      }
    }
    this.projectiles = this.projectiles.filter(p => !p.dead);
  }

  updateFires(dt) {
    const grd = this.terrain.surfaceY.bind(this.terrain);
    for (const f of this.fires) {
      f.ttl -= dt;
      f.tick -= dt;
      f.crackleT -= dt;
      if (f.crackleT <= 0) { f.crackleT = rand(0.5, 1); Sound.crackle(); }
      if (f.tick <= 0) {
        f.tick = 0.17;
        // burn the ground under the zone (patch from left to right)
        const x0 = Math.max(0, Math.round(f.x - f.r)), x1 = Math.min(this.W - 1, Math.round(f.x + f.r));
        for (let x = x0; x <= x1; x += 5) this.terrain.burn(x, 6);
        // damage tanks inside
        for (const p of this.players) {
          if (!p.alive) continue;
          const d = Math.hypot(p.tank.x - f.x, p.tank.y - grd(f.x));
          const r = f.r;
          if (d < r * 1.2) {
            const m = clamp(1 - d / (r * 1.3), 0, 1);
            const dmg = Math.round(WEAPONS.napalm.dps * 0.17 * m);
            if (dmg > 0) this.applyDamage(p, dmg);
          }
        }
      }
      // flame particles along surface
      const n = Math.max(1, Math.round(6 * dt * 60 * (f.ttl / f.max)));
      for (let i = 0; i < n; i++) {
        const fx = f.x + rand(-f.r, f.r);
        this.spawnP({
          x: fx, y: grd(fx) - rand(0, 6),
          vx: rand(-25, 25), vy: rand(-140, -30),
          type: 'fire', life: rand(0.3, 0.6), max: 0.6, size: rand(3, 7),
          color: pick(['#ffe9b0', '#ffc46a', '#ff8a3d']),
        });
      }
    }
    this.fires = this.fires.filter(f => f.ttl > 0);
  }

  updateTanks(dt) {
    for (const p of this.players) {
      const t = p.tank;
      t.flash = Math.max(0, t.flash - 6 * dt);
      t.recoil = Math.max(0, t.recoil - 5 * dt);
      if (!p.alive) continue;
      const groundY = this.terrain.surfaceY(t.x) - 15;

      // movement (human only, during own aim)
      t.moving = false;
      if (this.phase === 'aim' && this.current === p && !p.isBot) {
        const k = this.keys;
        const dir = (k.a ? -1 : 0) + (k.d ? 1 : 0);
        if (dir !== 0) {
          const nx = clamp(t.x + dir * 120 * dt, 24, this.W - 24);
          const ng = this.terrain.surfaceY(nx) - 15;
          if (!t.falling && Math.abs(ng - groundY) <= 30) {
            t.x = nx;
            t.y = ng;
            t.trackAnim += dir * 5.5 * dt * 60;
            t.moving = true;
          }
        }
      }

      // falling / settling
      if (t.y < groundY - 1.5) {
        if (!t.falling) { t.falling = true; t.vy = 0; t.fallStartY = t.y; }
        t.vy += 1700 * dt;
        t.y += t.vy * dt;
        if (t.y >= groundY) {
          t.y = groundY;
          const drop = t.fallStartY - groundY;
          if (drop > 55) {
            const dmg = Math.round((drop - 50) * 0.7);
            if (dmg > 0) {
              this.applyDamage(p, dmg);
              this.log(p.name + ' fell and took ' + dmg + ' damage');
            }
            Sound.falling();
            this.shake = Math.max(this.shake, 5);
            for (let i = 0; i < 8; i++) this.spawnP({ x: t.x + rand(-16, 16), y: groundY + 18, vx: rand(-50, 50), vy: rand(-80, -10), type: 'debris', life: rand(0.6, 1.1), max: 1.1, size: rand(2, 4.5), color: '#5b4632', grav: 1 });
          }
          t.falling = false;
          t.vy = 0;
        }
      }
      // dead tank smolder
      if (!p.alive && p.deadFx < 3.5) {
        p.deadFx += dt;
        if (Math.random() < 0.2) this.spawnP({ x: t.x + rand(-18, 18), y: t.y - 6 + rand(-6, 6), vx: rand(-10, 10), vy: rand(-70, -30), type: 'smoke', life: rand(0.6, 1.2), max: 1.2, size: rand(5, 10), color: '#39404f' });
      }
    }
  }

  updateParticles(dt) {
    const arr = this.particles;
    for (let i = 0; i < arr.length; i++) {
      const p = arr[i];
      p.life -= dt;
      if (p.type === 'spark' || p.type === 'debris' || p.type === 'fire') {
        p.vy += (p.grav ? 900 : 260) * dt;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= (1 - 2.2 * dt);
      p.vy *= (1 - (p.type === 'smoke' ? 1.6 : 1.2) * dt);
    }
    this.particles = arr.filter(p => p.life > 0);
    if (this.particles.length > 1400) this.particles.splice(0, this.particles.length - 1400);
  }

  updateTexts(rawDt) {
    const arr = this.texts;
    for (const t of arr) { t.life -= rawDt; t.y -= 26 * rawDt; }
    this.texts = arr.filter(t => t.life > 0);
  }

  // ---------------- AI ----------------
  updateAI(rawDt) {
    if (this.phase !== 'aim' || !this.current.isBot) return;
    const p = this.current;
    const ai = p.ai;
    if (!ai.target) {
      ai.thinkDelay -= rawDt;
      if (ai.thinkDelay <= 0) {
        ai.target = this.think(p);
        // ensure the tank actually fires the weapon think() chose
        p.tank.weapon = ai.target.weapon;
      }
    } else {
      const t = p.tank;
      const target = ai.target;
      // slew angle and power toward target, then fire
      const da = target.angle - t.angle;
      const dp = target.power - t.power;
      const aStep = clamp(da, -70 * rawDt, 70 * rawDt);
      const pStep = clamp(dp, -90 * rawDt, 90 * rawDt);
      t.angle += aStep;
      t.power += pStep;
      t.aimDir = target.aimDir;
      if (Math.abs(da) < 1 && Math.abs(dp) < 2) {
        ai.fireDelay -= rawDt;
        if (ai.fireDelay <= 0) this.fire();
      }
    }
  }

  think(p) {
    const t = p.tank;
    // aim toward nearest enemy
    let nearest = null, nd = Infinity;
    for (const e of this.players) {
      if (!e.alive || e === p) continue;
      const d = Math.abs(e.tank.x - t.x);
      if (d < nd) { nd = d; nearest = e; }
    }
    const aimDir = nearest && nearest.tank.x > t.x ? 1 : -1;
    let best = null;
    for (const key of WEAPON_ORDER) {
      if (!t.ammo[key]) continue;
      const res = this.evalWeapon(p, key);
      if (res && (!best || res.score > best.score)) best = res;
    }
    if (!best) { best = { weapon: 'missile', angle: 45, power: 60, aimDir }; }
    best.aimDir = aimDir;
    // error
    best.angle = clamp(Math.round(best.angle + rand(-3.5, 3.5)), 5, 85);
    best.power = clamp(Math.round(best.power * rand(0.94, 1.06)), WEAPONS[best.weapon].minPower, 100);
    return { weapon: best.weapon, angle: best.angle, power: best.power, aimDir };
  }

  evalWeapon(p, key) {
    const w = WEAPONS[key];
    const tanks = this.players.map(x => ({ tank: x.tank, alive: x.alive === true && x !== p ? true : false }));
    // include p (self) only for friendly-fire penalty: build separate list
    const all = this.players.map(x => ({ tank: x.tank, alive: x.alive }));
    let best = null;
    for (let a = 25; a <= 82; a += 5) {
      for (let pow = 20; pow <= 95; pow += 10) {
        const h = new Float32Array(this.terrain.h);
        let score = 0;
        const rad = a * D2R;
        const v = w.speed(pow);
        const vx = Math.cos(rad) * v, vy = -Math.sin(rad) * v;
        const x0 = p.tank.x + Math.cos(rad) * 30, y0 = p.tank.y + 2 - Math.sin(rad) * 36;
        if (key === 'shotgun') {
          let offPenalty = 0;
          for (let i = 0; i < w.pellets; i++) {
            const spread = D2R * rand(-7, 7);
            const cs = Math.cos(spread), sn = Math.sin(spread);
            const fl = computeFlight(h, tanks, x0, y0, vx * cs - vy * sn, vx * sn + vy * cs, this.windAccel);
            if (fl.hit.type === 'off') { offPenalty += 18; continue; }
            const R = w.blast(pow);
            carveOn(h, this.terrain, fl.hit.x, fl.hit.y, R + 1);
            for (const e of this.players) {
              if (!e.alive || e === p) continue;
              score += damageAt(w, pow, Math.hypot(e.tank.x - fl.hit.x, e.tank.y - fl.hit.y), R);
            }
          }
          score -= offPenalty;
        } else {
          const fl = computeFlight(h, tanks, x0, y0, vx, vy, this.windAccel, 8, w.bounces || 0);
          if (fl.hit.type === 'off') score -= 45;
          else {
            const hit = fl.hit;
            if (key === 'napalm') {
              const r = w.zoneR(pow);
              for (const e of this.players) {
                if (!e.alive || e === p) continue;
                const d = Math.hypot(e.tank.x - hit.x, e.tank.y - hit.y);
                if (d < r * 1.15) score += Math.round(w.dps * w.ttl * 0.38 * clamp(1 - d / (r * 1.3), 0, 1));
              }
            } else if (key === 'cluster') {
              // parent pop at the impact point + bomblet swarm roughly within this radius
              const bw = WEAPONS.clusterBomblet;
              const spread = 90, R = w.blast(pow), RB = bw.blast(pow) + spread;
              carveOn(h, this.terrain, hit.x, hit.y, R + 2);
              for (const e of this.players) {
                if (!e.alive || e === p) continue;
                const d = Math.hypot(e.tank.x - hit.x, e.tank.y - hit.y);
                score += damageAt(w, pow, d, R);
                if (d < RB * 1.2) score += damageAt(bw, pow, Math.max(0, d - spread * 0.5), RB) * 2.2;
              }
            } else {
              const R = w.blast(pow);
              carveOn(h, this.terrain, hit.x, hit.y, R + 2);
              for (const e of this.players) {
                if (!e.alive || e === p) continue;
                score += damageAt(w, pow, Math.hypot(e.tank.x - hit.x, e.tank.y - hit.y), R);
              }
            }
          }
        }
        // self-harm penalty
        if (key !== 'napalm') {
          const R = w.blast(pow);
          const dSelf = Math.hypot(p.tank.x - x0, p.tank.y - y0);
          if (dSelf < R * 1.5) score -= damageAt(w, pow, 0, R) * 1.4;
        }
        score += rand(-4, 4);
        if (!best || score > best.score) best = { weapon: key, angle: a, power: pow, score };
      }
    }
    return best;
  }

  // ---------------- particles / fx helpers ----------------
  spawnP(o) {
    if (o.type === 'fire' || o.type === 'spark') o.glow = true;
    if (o.type === 'ring') o.glow = true;
    this.particles.push(o);
  }

  // ---------------- HUD ----------------
  buildWeaponBar() {
    const bar = document.getElementById('weaponbar');
    bar.innerHTML = '';
    WEAPON_ORDER.forEach((key, i) => {
      const b = document.createElement('button');
      b.className = 'wbtn';
      b.dataset.w = key;
      b.innerHTML = '<span class="k">' + (i + 1) + '</span>' + WEAPONS[key].label + '<em class="ammo"></em>';
      b.addEventListener('click', () => this.setWeapon(key));
      bar.appendChild(b);
    });
  }

  updateHud() {
    const cur = this.current;
    const t = cur && cur.tank;
    const el = (id) => document.getElementById(id);
    if (cur && t) {
      el('pname').textContent = cur.name;
      el('pname').style.color = cur.color;
      const php = el('phpfill');
      php.style.width = t.hp + '%';
      const w = WEAPONS[t.weapon];
      el('wname').textContent = w.label;
      el('wammo').textContent = 'x' + (t.ammo[t.weapon] ?? 0);
      el('rangle').innerHTML = 'ANGLE <b>' + Math.round(t.angle * t.aimDir) + '&deg;</b>';
      el('rpower').innerHTML = 'POWER <b>' + Math.round(t.power) + '</b>';
      el('powerfill').style.width = t.power + '%';
      el('powerpct').textContent = Math.round(t.power) + '%';
      el('rweapon').textContent = w.label + (this.preview ? '' : '');
    }
    const bar = el('weaponbar');
    for (const b of bar.children) {
      const key = b.dataset.w;
      const w = WEAPONS[key];
      const ammo = t && t.ammo ? t.ammo[key] : 0;
      b.querySelector('.ammo').textContent = 'x' + ammo;
      b.classList.toggle('on', cur && t && t.weapon === key);
      b.classList.toggle('lock', !cur || !t || cur.isBot || this.phase !== 'aim' || !t.ammo[key]);
    }
    const arrow = this.windShown > 0.5 ? '&rarr;' : this.windShown < -0.5 ? '&larr;' : '&harr;';
    el('warrow').innerHTML = arrow;
    el('wspeed').textContent = Math.abs(this.windShown);
    // windsock leans with the wind; length ∝ magnitude (mirrors cloud drift)
    const stretch = 0.2 + 0.8 * Math.min(1, Math.abs(this.windShown) / 36);
    el('wsock').style.transform = 'scaleX(' + (this.windShown > 0.5 ? 1 : this.windShown < -0.5 ? -1 : 1) * stretch + ')';
  }

  toast(msg, ms = 1500) {
    const to = document.getElementById('turn-toast');
    to.textContent = msg;
    to.classList.add('show');
    clearTimeout(this._tt);
    this._tt = setTimeout(() => to.classList.remove('show'), ms);
  }

  log(msg) {
    this.logs.unshift(msg);
    if (this.logs.length > 5) this.logs.pop();
    this.renderLog();
  }

  renderLog() {
    const log = document.getElementById('log');
    log.innerHTML = this.logs.map(m => '<div>' + m + '</div>').join('');
  }

  showGameOver(text) {
    const o = document.getElementById('gameover');
    document.getElementById('wintext').textContent = text;
    o.classList.remove('hidden');
  }
  hideGameOver() { document.getElementById('gameover').classList.add('hidden'); }
  setHudVisible(v) { document.getElementById('hud').classList.toggle('hidden', !v); }

  // ------------- debug hook -------------
  getState() {
    return {
      phase: this.phase, turn: this.turnNum,
      current: this.current ? this.current.name : null,
      alive: this.players.filter(p => p.alive).map(p => p.name),
      wind: this.windShown,
      projectiles: this.projectiles.length,
      fires: this.fires.length,
      particles: this.particles.length,
    };
  }
}
