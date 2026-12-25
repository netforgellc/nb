'use strict';
// ---- modern graphics: sky, parallax, terrain, tanks, fx ----
const Render = {
  stars: [], clouds: [], mountsFar: null, mountsNear: null, speckle: null, vignette: null,
  init() {
    const W = Config.W, H = Config.H;
    for (let i = 0; i < 90; i++) {
      this.stars.push({ x: Math.random() * W, y: Math.random() * H * 0.5, r: rand(0.6, 1.9), ph: rand(0, TAU) });
    }
    for (let i = 0; i < 9; i++) {
      this.clouds.push({ x: Math.random() * W, y: rand(H * 0.04, H * 0.3), s: rand(0.6, 1.5), v: rand(0.85, 1.15), alpha: rand(0.12, 0.3) });
    }
    const sturdy = (seed, spread) => {
      const rng = mulberry32(seed);
      const n = 80, pts = new Array(n);
      let y = H * (0.4 + 0.1 * seed);
      const step = W / n;
      for (let i = 0; i < n; i++) {
        y += (rng() - 0.45) * spread;
        pts[i] = { x: i * step, y };
      }
      return pts;
    };
    this.mountsFar = sturdy(11, 150);
    this.mountsNear = sturdy(7, 170);
    // speckle texture for terrain
    const sp = document.createElement('canvas');
    sp.width = sp.height = 160;
    const sc = sp.getContext('2d');
    for (let i = 0; i < 260; i++) {
      sc.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.08)';
      sc.fillRect(Math.random() * 160, Math.random() * 160, rand(1, 3), rand(1, 3));
    }
    this.speckle = sp;
    // vignette
    const v = document.createElement('canvas');
    v.width = W; v.height = H;
    const vc = v.getContext('2d');
    const g = vc.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(2,4,10,0.5)');
    vc.fillStyle = g;
    vc.fillRect(0, 0, W, H);
    this.vignette = v;
  },

  draw(game, ctx, t) {
    const W = Config.W, H = Config.H;
    ctx.save();
    if (game.shake > 0.3) {
      ctx.translate(rand(-game.shake, game.shake), rand(-game.shake, game.shake));
    }
    this.sky(ctx, t);
    this.starsLayer(ctx, t);
    this.sun(ctx, t);
    this.cloudTick(t, game.windShown);
    this.cloudsLayer(ctx);
    this.mountainLayer(ctx, t, this.mountsFar, 0.35, '#0d1226');
    this.mountainLayer(ctx, t, this.mountsNear, 0.8, '#171d38');
    if (game.terrain) {
      this.terrain(ctx, game.terrain);
      this.fires(ctx, game.fires, game.terrain, t);
    }
    for (const p of game.players) this.tank(ctx, game, p);
    this.projectiles(ctx, game.projectiles);
    this.particles(ctx, game.particles);
    if (game.previewPts && game.phase === 'aim') this.preview(ctx, game);
    this.texts(ctx, game.texts);
    ctx.restore();
    this.effects(ctx, game);
  },

  sky(ctx, t) {
    const H = Config.H;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0a0f2c');
    g.addColorStop(0.38, '#23225c');
    g.addColorStop(0.6, '#704a7d');
    g.addColorStop(0.78, '#c96a4f');
    g.addColorStop(0.88, '#f2a15c');
    g.addColorStop(1, '#f2b26a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, Config.W, H);
  },

  starsLayer(ctx, t) {
    ctx.save();
    for (const s of this.stars) {
      const a = 0.35 + 0.35 * Math.sin(t * 1.6 + s.ph);
      ctx.globalAlpha = Math.max(0, a);
      ctx.fillStyle = '#dfe8ff';
      ctx.fillRect(s.x, s.y, s.r, s.r);
    }
    ctx.restore();
  },

  sun(ctx, t) {
    const W = Config.W, H = Config.H;
    const x = W * 0.76, y = H * 0.24;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(x, y, 4, x, y, 190);
    g.addColorStop(0, 'rgba(255,240,200,0.9)');
    g.addColorStop(0.12, 'rgba(255,196,110,0.55)');
    g.addColorStop(0.4, 'rgba(255,150,80,0.16)');
    g.addColorStop(1, 'rgba(255,120,60,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - 200, y - 200, 400, 400);
    ctx.beginPath();
    ctx.arc(x, y, 40, 0, TAU);
    const core = ctx.createRadialGradient(x, y, 2, x, y, 40);
    core.addColorStop(0, 'rgba(255,250,235,1)');
    core.addColorStop(1, 'rgba(255,205,130,0.95)');
    ctx.fillStyle = core;
    ctx.fill();
    ctx.restore();
  },

  // Cloud drift ∝ windShown magnitude; 0 wind → stationary. c.x is persistent
  // (mutated per frame), so a wind change simply reverses/accelerates the same clouds —
  // no clock-driven reseeds or position jumps.
  cloudTick(t, wind) {
    if (this._lt === undefined) this._lt = t;
    const dt = Math.min(0.1, t - this._lt);
    this._lt = t;
    if (dt <= 0) return;
    const m = Config.W + 400;
    const base = (wind > 0.5 || wind < -0.5) ? wind * 1.25 : 0; // px/s, wind ±2..±36 → ±2.5..±45
    for (const c of this.clouds) {
      c.x += base * c.v * dt;
      if (c.x < -200) c.x += m; else if (c.x > Config.W + 200) c.x -= m;
    }
  },

  cloudsLayer(ctx) {
    ctx.save();
    for (const c of this.clouds) {
      const x = c.x;
      ctx.globalAlpha = c.alpha;
      ctx.fillStyle = '#e8d9c8';
      ctx.beginPath();
      const puffs = 4;
      for (let i = 0; i < puffs; i++) {
        const px = x + (i - (puffs - 1) / 2) * 26 * c.s;
        const py = c.y + Math.sin(i * 2.4) * 7 * c.s;
        ctx.moveTo(px + 16 * c.s, py);
        ctx.arc(px, py, (10 + (i % 2) * 6) * c.s, 0, TAU);
      }
      ctx.fill();
    }
    ctx.restore();
  },

  mountainLayer(ctx, t, pts, speed, color) {
    const W = Config.W, H = Config.H;
    ctx.save();
    ctx.fillStyle = color;
    const off = (t * speed * 10) % W;
    ctx.beginPath();
    for (let k = 0; k <= pts.length; k++) {
      const i = k % pts.length;
      const x = pts[i].x - off;
      if (k === 0) ctx.moveTo(x, pts[i].y);
      else ctx.lineTo(x, pts[i].y);
    }
    ctx.lineTo(W, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  },

  terrain(ctx, ter) {
    const W = ter.W;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, ter.h[0]);
    // smooth quadratic path, one vertex per 4 px
    for (let x = 0; x < W - 4; x += 4) {
      const mx = x + 2;
      const my = (ter.h[x] + ter.h[x + 4]) / 2;
      ctx.quadraticCurveTo(x, ter.h[x], mx, my);
    }
    ctx.lineTo(W - 1, ter.h[W - 1]);
    ctx.lineTo(W, Config.H);
    ctx.lineTo(0, Config.H);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, Config.H * 0.1, 0, Config.H);
    g.addColorStop(0, '#6d9b50');
    g.addColorStop(0.06, '#51813e');
    g.addColorStop(0.16, '#40562f');
    g.addColorStop(0.42, '#4b3826');
    g.addColorStop(1, '#191009');
    ctx.fillStyle = g;
    ctx.fill();
    // speckle
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = ctx.createPattern(this.speckle, 'repeat');
    ctx.fill();
    ctx.globalAlpha = 1;
    // top edge highlight
    ctx.beginPath();
    ctx.moveTo(0, ter.h[0]);
    for (let x = 0; x < W - 4; x += 4) {
      const mx = x + 2;
      ctx.quadraticCurveTo(x, ter.h[x], mx, (ter.h[x] + ter.h[x + 4]) / 2);
    }
    ctx.lineTo(W - 1, ter.h[W - 1]);
    ctx.strokeStyle = 'rgba(190,225,160,0.4)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  },

  fires(ctx, fires, ter, t) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const f of fires) {
      const k = f.ttl / f.max;
      const x0 = Math.max(0, Math.round(f.x - f.r)), x1 = Math.min(ter.W - 1, Math.round(f.x + f.r));
      for (let x = x0; x < x1; x += 14) {
        const hgt = ter.h[x];
        const flick = 1 + 0.35 * Math.sin(t * 18 + x * 0.35);
        const y = hgt - 2;
        const g = ctx.createRadialGradient(x, y, 1, x, y, 12 * k * flick);
        g.addColorStop(0, 'rgba(255,230,150,0.55)');
        g.addColorStop(0.4, 'rgba(255,140,50,0.35)');
        g.addColorStop(1, 'rgba(255,80,20,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - 14, y - 14, 28, 28);
      }
    }
    ctx.restore();
  },

  tank(ctx, game, p) {
    const t = p.tank;
    const groundY = game.terrain.surfaceY(t.x);
    if (!p.alive) {
      // charred wreck
      ctx.save();
      ctx.translate(t.x, groundY);
      ctx.fillStyle = '#16130f';
      ctx.fillRect(-26, -16, 52, 18);
      ctx.fillRect(-20, -26, 40, 14);
      ctx.restore();
      return;
    }
    ctx.save();
    ctx.translate(t.x, t.y);
    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath();
    ctx.ellipse(0, 15, 26, 5, 0, 0, TAU);
    ctx.fill();

    const dir = t.aimDir;
    const rad = dir > 0 ? t.angle * D2R : Math.PI - t.angle * D2R;

    // treads
    ctx.fillStyle = '#1c2129';
    rr(ctx, -22, -1, 44, 14, 7);
    ctx.fill();
    ctx.fillStyle = '#2b313c';
    const tw = 6;
    for (let i = 0; i < 6; i++) {
      const lx = -20 + (((i * tw * 2 + t.trackAnim) % 40) + 40) % 40;
      ctx.fillRect(lx, 0, 2.5, 12);
    }
    // body
    ctx.fillStyle = p.color;
    rr(ctx, -20, -9, 40, 16, 6);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(-18, -8, 36, 4);
    // turret
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.arc(0, -11, 8.5, 0, TAU);
    ctx.fill();
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(0, -12, 7, 0, TAU);
    ctx.fill();
    // barrel (with recoil)
    const bl = 26 - t.recoil * 6;
    ctx.save();
    ctx.translate(0, -7);
    ctx.rotate(-rad); // canvas +rotation is clockwise (down); physics flies at -rad
    ctx.fillStyle = '#151a21';
    rr(ctx, 0, -2.5, bl, 5, 2);
    ctx.fill();
    ctx.fillStyle = '#2a323d';
    ctx.fillRect(bl - 7, -2.5, 7, 5);
    if (t.flash > 0) {
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(bl, 0, 1, bl, 0, 16 * t.flash + 4);
      g.addColorStop(0, 'rgba(255,240,190,' + (0.9 * t.flash) + ')');
      g.addColorStop(1, 'rgba(255,150,60,0)');
      ctx.fillStyle = g;
      ctx.fillRect(bl - 18, -18, 36, 36);
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.restore();
    // health bar + name
    const pct = t.hp / 100;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    rr(ctx, -21, -34, 42, 6, 3);
    ctx.fill();
    ctx.fillStyle = pct > 0.5 ? '#58d68d' : pct > 0.25 ? '#f4c542' : '#e74c3c';
    rr(ctx, -20, -33, 40 * pct, 4, 2);
    ctx.fill();
    ctx.font = 'bold 10px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(232,236,247,0.85)';
    ctx.shadowColor = 'rgba(0,0,0,0.9)';
    ctx.shadowBlur = 3;
    ctx.fillText(p.name, 0, -40);
    ctx.shadowBlur = 0;
    ctx.restore();
  },

  projectiles(ctx, projs) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const pr of projs) {
      const col = WEAPONS[pr.weapon].color;
      const g = ctx.createRadialGradient(pr.x, pr.y, 0.5, pr.x, pr.y, 7);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.35, col);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(pr.x, pr.y, 7, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  },

  particles(ctx, arr) {
    ctx.save();
    for (const p of arr) {
      const k = p.life / p.max;
      if (p.type === 'smoke') {
        ctx.globalAlpha = k * 0.42;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1 + (1 - k) * 1.4), 0, TAU);
        ctx.fill();
      } else if (p.type === 'fire') {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = k;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.5 + 0.7 * (1 - k)), 0, TAU);
        ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
      } else if (p.type === 'spark') {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = k;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.025, p.y - p.vy * 0.025);
        ctx.stroke();
        ctx.globalCompositeOperation = 'source-over';
      } else if (p.type === 'debris') {
        ctx.globalAlpha = Math.min(1, k * 1.6);
        ctx.fillStyle = p.color;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.vx * 0.02);
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
        ctx.restore();
      } else if (p.type === 'ring') {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = k;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2.5 * k + 0.6;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size + (1 - k) * (p.maxR - p.size), 0, TAU);
        ctx.stroke();
        ctx.globalCompositeOperation = 'source-over';
      }
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  },

  preview(ctx, game) {
    const pts = game.previewPts;
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    for (let i = 0; i < pts.length; i += 3) {
      const p = pts[i];
      ctx.globalAlpha = 0.28;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 1.6, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (game.previewHit && game.previewHit.type === 'ground') {
      const h = game.previewHit;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.5 + 0.4 * Math.sin(game.t * 10);
      ctx.strokeStyle = '#ffd27a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(h.x, h.y, 9 + Math.sin(game.t * 10) * 3, 0, TAU);
      ctx.stroke();
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.restore();
  },

  texts(ctx, texts) {
    ctx.save();
    ctx.font = 'bold 16px Consolas, monospace';
    ctx.textAlign = 'center';
    for (const tx of texts) {
      const k = tx.life / tx.max;
      ctx.globalAlpha = Math.min(1, k * 1.6);
      ctx.strokeStyle = 'rgba(0,0,0,0.75)';
      ctx.lineWidth = 3;
      ctx.strokeText(tx.text, tx.x, tx.y);
      ctx.fillStyle = tx.color;
      ctx.fillText(tx.text, tx.x, tx.y);
    }
    ctx.restore();
  },

  effects(ctx, game) {
    if (game.flash > 0.01) {
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,' + game.flash + ')';
      ctx.fillRect(0, 0, Config.W, Config.H);
      ctx.restore();
    }
    ctx.drawImage(this.vignette, 0, 0);
  },
};

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) {
    ctx.roundRect(x, y, w, h, r);
  } else {
    ctx.rect(x, y, w, h);
  }
}
