
'use strict';

/* ============================================================ *
 *  Neon-Drift — Phase 1 build
 *
 *  Single-file HTML5 canvas synthwave racer. Zero external deps:
 *  one inline IIFE, object pools, pre-rendered caches, fixed
 *  timestep physics with interpolated rendering.
 *
 *  Sections:
 *   S1 bootstrap / canvas sizing + resize + event bus (game.bus)
 *   S2 input (keys + pointer drag + smoothing)
 *   S3 game state machine fields
 *   S4 player drift physics + tilt state
 *   S5 world / scroll + traffic spawner + collision + near-miss
 *   S6 fx (pooled particles, sparks, explosion, trauma shake, hitstop)
 *   S7 background (sun, perspective grid, stars, lighting, vignette)
 *   S8 main loop (1/120 fixed step, accumulator, frame budget)
 *   S9 HUD / menus / score pops / sfx
 *   S10 debug hook window.__nd
 * ============================================================ */

/* ---------------- S1: bootstrap / canvas ---------------- */
(function () {
  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');
  var dpr = Math.min(window.devicePixelRatio || 1, 2);

  // S1: tiny pub/sub — physics emits, fx/ui subscribe (shared contract).
  var bus = {
    _map: {},
    on: function (name, fn) {
      (this._map[name] = this._map[name] || []).push(fn);
      return this;
    },
    emit: function (name, data) {
      var fns = this._map[name];
      if (fns) for (var i = 0; i < fns.length; i++) fns[i](data);
    }
  };

  var W = 0, H = 0; // logical (CSS pixel) size

  function resize() {
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    game.onResize();
  }
  window.addEventListener('resize', resize);

  /* ---------------- S3: game state machine ---------------- */
  var STATE = { MENU: 'MENU', PLAYING: 'PLAYING', OVER: 'OVER' };
  // --- S3 physics feel tuning (consumed by S2 input -> S4 drift -> S5 world) ---
  var STEER_ATTACK = 0.08;  // s: input smoothing toward a held target
  var STEER_SETTLE = 0.12;  // s: input settle after release
  var LAT_ACCEL = 2000;     // px/s^2 lateral acceleration
  var LAT_MAX = 420;        // px/s max lateral velocity
  var VERT_ACCEL = 1500;    // px/s^2 forward/back acceleration
  var VERT_MAX = 300;       // px/s max forward/back velocity
  var DRIFT_DAMP = 0.12;    // s: drift settle tau after release
  var TILT_MAX = 0.21;      // rad ~= 12deg max bank
  var COMBO_WINDOW = 2.2;   // s: near-miss combo decays after this
  var NEAR_MISS_BAND = 1.4; // x combined half-widths for a near-miss
  var HITBOX_SCALE = 0.62;  // forgiving collision factor
  var PW = 46, PH = 84;     // player visual size (hitbox basis)

  var game = {
    state: STATE.MENU,

    // world / score
    time: 0,        // seconds since run start
    distance: 0,    // pixels driven
    score: 0,       // score = floor(distance / 10)
    scrollSpeed: 340,

    // player
    playerX: 0,     // center x
    playerY: 0,     // center y (fixed)

    // traffic
    cars: [],       // array of {x, y, w, h}
    spawnTimer: 0,
    spawnCount: 0,

    // layout
    roadL: 0, roadW: 0, lanes: 4, laneW: 0,

    // input
    steer: 0,           // -1 / 0 / +1 from keys
    pointerTarget: null,// absolute x target from drag
    pointerTargetY: null,// absolute y target from drag
    keys: {},
    // drift physics (S4)
    latVel: 0,          // lateral velocity, px/s
    latVelY: 0,         // forward/back velocity, px/s
    steerY: 0,          // smoothed forward/back input (-1..1)
    tilt: 0,            // bank into turns, radians (renderers read this)

    // combo / near-miss (S5)
    combo: 0,           // current near-miss streak
    comboTimer: 0,      // s until combo decays (COMBO_WINDOW)
    comboMult: 1,       // score multiplier: 1 + floor(combo/3), capped 10
    nearMisses: 0,      // lifetime near-miss count (debug/stats)

    // fps instrumentation
    _frames: 0, _t0: 0, fps: 0,

    reset: function () {
      this.time = 0;
      this.distance = 0;
      this.score = 0;
      this.scrollSpeed = 340;
      this.cars = [];
      this.spawnTimer = 0.6;
      this.spawnCount = 0;
      // Start in a real traffic lane, never on the safe divider between two.
      this.playerX = this.laneCenter(Math.floor(this.lanes / 2));
      this.playerY = this.H() - 120;
      this.steer = 0;
      this.pointerTarget = null;
      this.keys = {};
      this.steerTarget = 0;
      this.latVel = 0;
      this.tilt = 0;
      this.combo = 0;
      this.latVelY = 0;
      this.steerY = 0;
      this.steerYTarget = 0;
      this.pointerTargetY = null;
      this.comboTimer = 0;
      this.comboMult = 1;
      this.nearMisses = 0;
    },

    start: function () {
      this.reset();
      this.state = STATE.PLAYING;
    },

    onResize: function () {
      // road geometry scoped to viewport
      this.roadW = Math.min(W * 0.78, 560);
      this.roadL = (W - this.roadW) / 2;
      this.lanes = this.roadW >= 480 ? 4 : (this.roadW >= 320 ? 3 : 2);
      this.laneW = this.roadW / this.lanes;
      // vertical band the player roams (forward = up, back = down)
      var minY0 = H * 0.30, maxY0 = H - 60;
      this.playerY = Math.max(minY0, Math.min(this.playerY || (maxY0 - 60), maxY0));
      // keep player inside the road after resize
      var minX = this.roadL + 20, maxX = this.roadL + this.roadW - 20;
      this.playerX = Math.max(minX, Math.min(this.playerX || 0, maxX));
    },

    H: function () { return H; },
    W: function () { return W; },

    laneCenter: function (i) {
      return this.roadL + this.laneW * (i + 0.5);
    },

    update: function (dt) {
      if (this.state !== STATE.PLAYING) return;

      this.time += dt;

      /* --- S5: world scroll + score --- */
      // two-phase ramp: punchy early (4 px/s^2), stable late (2 px/s^2)
      this.scrollSpeed = this.time < 30
        ? Math.min(340 + 4 * this.time, 850)
        : Math.min(460 + 2 * (this.time - 30), 850);
      this.distance += this.scrollSpeed * dt;

      // combo decays COMBO_WINDOW seconds after the last near-miss
      if (this.combo > 0) {
        this.comboTimer -= dt;
        if (this.comboTimer <= 0) {
          this.comboTimer = 0;
          this.combo = 0;
          this.comboMult = 1;
          this._bus().emit('score', {
            value: this.score, delta: 0,
            combo: 0, multiplier: 1
          });
        }
      }

      // score = floor(distance/10) * multiplier, multiplier = 1 + floor(combo/3), capped 10.
      // Monotonic: an expired combo stalls growth, never knocks the score back.
      var mult = 1 + Math.floor(this.combo / 3);
      if (mult > 10) mult = 10;
      this.comboMult = mult;
      var want = Math.floor(this.distance / 10) * mult;
      if (want > this.score) {
        var prev = this.score;
        this.score = want;
        this._bus().emit('score', {
          value: this.score, delta: this.score - prev,
          combo: this.combo, multiplier: mult
        });
      }

      /* --- S2: input -> smoothed steering --- */
      var raw;
      if (this.pointerTarget !== null) {
        var pdx = this.pointerTarget - this.playerX;
        var reach = Math.max(220, this.laneW * 1.8); // px of drag for full steer
        raw = Math.max(-1, Math.min(1, pdx / reach));
      } else {
        raw = this.steerTarget || 0;
      }
      var tau = (raw === 0 ? STEER_SETTLE : STEER_ATTACK);
      var k = 1 - Math.exp(-dt / tau);
      this.steer += (raw - this.steer) * k;
      if (Math.abs(this.steer) < 0.002) this.steer = 0;

      /* --- S4: player drift physics + tilt --- */
      // lateral accel toward the smoothed steer; velocity decays once released
      var dampTau = Math.abs(this.steer) < 0.05 ? DRIFT_DAMP : 0.25;
      this.latVel = this.latVel * Math.exp(-dt / dampTau) + this.steer * LAT_ACCEL * dt;
      if (this.latVel > LAT_MAX) this.latVel = LAT_MAX;
      else if (this.latVel < -LAT_MAX) this.latVel = -LAT_MAX;
      this.playerX += this.latVel * dt;

      // keep the player on the road; kill outward velocity at the edge
      var minX = this.roadL + 20, maxX = this.roadL + this.roadW - 20;
      if (this.playerX < minX) {
        this.playerX = minX;
        this.latVel = Math.max(0, this.latVel);
      } else if (this.playerX > maxX) {
        this.playerX = maxX;
        this.latVel = Math.min(0, this.latVel);
      }

      // bank into turns; tilt follows the smoothed steer (~12deg max)
      var tiltK = 1 - Math.exp(-dt / 0.12);
      this.tilt += (this.steer * TILT_MAX - this.tilt) * tiltK;

      /* --- S4b: forward/back (vertical) drift — mirrors the lateral model --- */
      var rawY;
      if (this.pointerTargetY !== null) {
        var pdy = this.pointerTargetY - this.playerY;
        var reachY = Math.max(160, H * 0.22); // px of drag for full forward/back
        rawY = Math.max(-1, Math.min(1, pdy / reachY));
      } else {
        rawY = this.steerYTarget || 0;
      }
      var tauY = (rawY === 0 ? STEER_SETTLE : STEER_ATTACK);
      var kY = 1 - Math.exp(-dt / tauY);
      this.steerY += (rawY - this.steerY) * kY;
      if (Math.abs(this.steerY) < 0.002) this.steerY = 0;
      var dampTauY = Math.abs(this.steerY) < 0.05 ? DRIFT_DAMP : 0.25;
      this.latVelY = this.latVelY * Math.exp(-dt / dampTauY) + this.steerY * VERT_ACCEL * dt;
      if (this.latVelY > VERT_MAX) this.latVelY = VERT_MAX;
      else if (this.latVelY < -VERT_MAX) this.latVelY = -VERT_MAX;
      this.playerY += this.latVelY * dt;
      var minY = H * 0.30, maxY = H - 60;
      if (this.playerY < minY) { this.playerY = minY; this.latVelY = Math.max(0, this.latVelY); }
      else if (this.playerY > maxY) { this.playerY = maxY; this.latVelY = Math.min(0, this.latVelY); }

      /* --- S5: pattern spawner with difficulty ramp --- */
      var interval = Math.max(0.42, 0.85 - this.time * 0.0035);
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnTimer += interval;
        this.spawnPattern();
      }

      // move traffic toward the player, drop off-screen cars
      for (var i = this.cars.length - 1; i >= 0; i--) {
        var c = this.cars[i];
        c.y += this.scrollSpeed * dt;
        if (c.y - c.h > H + 40) this.cars.splice(i, 1);
      }

      /* --- S5: forgiving collision --- */
      for (var j = 0; j < this.cars.length; j++) {
        var o = this.cars[j];
        var hitW = HITBOX_SCALE * (o.w / 2 + PW / 2);
        var hitH = HITBOX_SCALE * (o.h / 2 + PH / 2);
        if (Math.abs(o.x - this.playerX) < hitW &&
            Math.abs(o.y - this.playerY) < hitH) {
          this._bus().emit('crash', {
            x: (o.x + this.playerX) / 2,
            y: (o.y + this.playerY) / 2
          });
          this._bus().emit('state', { from: this.state, to: STATE.OVER });
          this.state = STATE.OVER;
          break;
        }
      }

      // A collision cannot also score as a near miss on the same tick.
      if (this.state !== STATE.PLAYING) return;

      /* --- S5: 2D near-miss encounter -> combo on safe pass --- */
      for (var n = 0; n < this.cars.length; n++) {
        var nc = this.cars[n];
        var dx = Math.abs(nc.x - this.playerX);
        var dy = Math.abs(nc.y - this.playerY);
        var combinedW = nc.w / 2 + PW / 2;
        var combinedH = nc.h / 2 + PH / 2;
        var nearW = NEAR_MISS_BAND * combinedW;
        var nearH = NEAR_MISS_BAND * combinedH;
        var candidateHitW = HITBOX_SCALE * combinedW;
        var candidateHitH = HITBOX_SCALE * combinedH;

        // Remember any safe entry into the expanded 2D envelope. This catches
        // front/corner dodges before the car centers cross, not only side rubs
        // sampled at the pass line. A later collision returns above, so an
        // encounter is rewarded only if it finishes safely.
        if (dx < nearW && dy < nearH &&
            !(dx < candidateHitW && dy < candidateHitH)) {
          // Side contact is sticky for the encounter and independent of which
          // sample owns the closest effect position. Front/corner clearance
          // never has vertical hitbox overlap, so it remains non-contact.
          if (dy < candidateHitH && dx >= candidateHitW) {
            nc.nearSideContact = true;
          }
          var metric = (dx * dx) / (nearW * nearW) +
            (dy * dy) / (nearH * nearH);
          if (!nc.nearCandidate || metric < nc.nearBest) {
            nc.nearCandidate = true;
            nc.nearBest = metric;
            nc.nearX = (nc.x + this.playerX) / 2;
            nc.nearY = (nc.y + this.playerY) / 2;
          }
        }

        if (nc.passed || nc.y <= this.playerY) continue;
        nc.passed = true;
        if (nc.nearCandidate) {
          this.combo += 1;
          this.comboTimer = COMBO_WINDOW;
          this.nearMisses += 1;
          this.comboMult = 1 + Math.floor(this.combo / 3);
          if (this.comboMult > 10) this.comboMult = 10;
          this._bus().emit('nearMissIntensity', {
            intensity: 0.25 + 0.08 * this.combo,
            combo: this.combo
          });
          this._bus().emit('nearMiss', {
            x: nc.nearX,
            y: nc.nearY,
            combo: this.combo,
            contact: nc.nearSideContact ? 'side' : 'clear'
          });
          this._bus().emit('score', {
            value: this.score, delta: 0,
            combo: this.combo, multiplier: this.comboMult
          });
        }
      }
    },

    /* --- S5 helpers: car factory + pattern spawner --- */
    makeCar: function (lane, yOff, targetX) {
      var w = 38 + Math.random() * 16;          // size variance
      var cap = this.laneW * 0.62;
      if (w > cap) w = cap;
      var h = 74 + Math.random() * 22;
      var center = this.laneCenter(lane);
      // Independent lane-bounded offset: body + 8px gutter always remain
      // inside the lane, but traffic no longer forms fixed center columns.
      var maxOffset = Math.max(0, (this.laneW - w) / 2 - 8);
      var x = targetX === undefined
        ? center + (Math.random() * 2 - 1) * maxOffset
        : Math.max(center - maxOffset, Math.min(targetX, center + maxOffset));
      var y = -h / 2 - 40 - (yOff || 0);
      return {
        x: x,
        y: y,
        w: w, h: h,
        skin: (Math.random() * vehicleAssets.traffic.length) | 0,
        passed: false,
        nearCandidate: false,
        nearBest: Infinity,
        nearSideContact: false,
        nearX: 0, nearY: 0,
        // S8 interpolation: prev fixed-step pos (ix/iy) + draw-time saved real
        // pos (sx/sy) live ON the car so index shifts from spawn/despawn can
        // never misalign the blend. Seed prev = spawn pos (no phantom jump).
        ix: x,
        iy: y,
        sx: 0, sy: 0
      };
    },

    spawnPattern: function () {
      var firstPattern = this.spawnCount++ === 0;
      // difficulty ramp: weigh heavier patterns as the run ages
      var t = this.time, r = Math.random(), pat = 'single';
      if (t >= 12 && t < 30) pat = r < 0.6 ? 'single' : 'pair';
      else if (t >= 30 && t < 48) pat = r < 0.3 ? 'single' : (r < 0.75 ? 'pair' : 'wall');
      else if (t >= 48) pat = r < 0.2 ? 'single' : (r < 0.6 ? 'pair' : 'wall');
      if (pat === 'wall' && this.lanes < 3) pat = 'pair';

      if (pat === 'wall') {
        // wall: every lane blocked but one gap; gap never on the player's lane
        var pl = Math.max(0, Math.min(this.lanes - 1,
          Math.round((this.playerX - this.roadL) / this.laneW - 0.5)));
        var gap = (Math.random() * this.lanes) | 0;
        if (gap === pl) gap = (gap + 1) % this.lanes;
        var offY = Math.random() * 40;
        for (var li = 0; li < this.lanes; li++) {
          if (li === gap) continue;
          this.cars.push(this.makeCar(li, offY));
        }
      } else if (pat === 'pair') {
        // staggered pair: two lanes, offset in y so they pass one after another
        var l1 = (Math.random() * this.lanes) | 0;
        var l2 = l1;
        while (l2 === l1) l2 = (Math.random() * this.lanes) | 0;
        this.cars.push(this.makeCar(l1));
        this.cars.push(this.makeCar(l2, 100 + Math.random() * 60));
      } else {
        // The opening threat targets the player exactly; later singles use
        // independent lane-bounded offsets like every other traffic car.
        var singleLane = firstPattern
          ? Math.max(0, Math.min(this.lanes - 1,
              Math.floor((this.playerX - this.roadL) / this.laneW)))
          : (Math.random() * this.lanes) | 0;
        this.cars.push(this.makeCar(singleLane, 0,
          firstPattern ? this.playerX : undefined));
      }
    },

    // event bus (contract: .on / .emit). Core unit establishes game.bus at
    // boot; this lazy getter creates an equivalent bus if that hasn't run yet,
    // so physics can always emit regardless of merge order.
    _bus: function () {
      if (!this.bus) {
        var _listeners = {};
        this.bus = {
          on: function (name, fn) {
            (_listeners[name] = _listeners[name] || []).push(fn);
            return this;
          },
          emit: function (name, data) {
            var list = _listeners[name];
            if (list) for (var i = 0; i < list.length; i++) list[i](data);
          }
        };
      }
      return this.bus;
    },

    draw: function () {
      // S7: background (unit-fx) — sky, sun, stars, glow, perspective grid
      this.drawBackground();

      // road: perspective trapezoid converging to the horizon vanishing point
      var hz = projHorizon();
      var roadR = this.roadL + this.roadW;
      var farL = W / 2 + (this.roadL - W / 2) * PROJ_PK;
      var farR = W / 2 + (roadR - W / 2) * PROJ_PK;
      ctx.fillStyle = '#0d1322';
      ctx.beginPath();
      ctx.moveTo(this.roadL, H);
      ctx.lineTo(roadR, H);
      ctx.lineTo(farR, hz);
      ctx.lineTo(farL, hz);
      ctx.closePath();
      ctx.fill();

      // lane dividers converging to the vanishing point
      ctx.strokeStyle = '#1e2c49';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (var li = 1; li < this.lanes; li++) {
        var lxn = this.roadL + this.laneW * li;
        ctx.moveTo(lxn, H);
        ctx.lineTo(W / 2 + (lxn - W / 2) * PROJ_PK, hz);
      }
      ctx.stroke();

      // road-edge neon highlight along the converging edges
      ctx.strokeStyle = 'rgba(45,180,255,0.4)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(this.roadL, H); ctx.lineTo(farL, hz);
      ctx.moveTo(roadR, H); ctx.lineTo(farR, hz);
      ctx.stroke();

      // Traffic: projected to perspective, drawn far-to-near for correct overlap.
      var va = vehicleAssets;
      this.cars.sort(function (a, b) { return a.y - b.y; });
      for (var ci = 0; ci < this.cars.length; ci++) {
        var car = this.cars[ci];
        var cs = projSX(car.y);
        var csx = projX(car.x, cs), csy = projY(car.y);
        var carDW = car.w * va.spriteW / va.bodyW * cs;
        var carDH = car.h * va.spriteH / va.bodyH * cs;
        ctx.drawImage(va.traffic[car.skin], csx - carDW / 2, csy - carDH / 2, carDW, carDH);
      }

      // Player: projected at its depth; nose leads the steer via tilt.
      var ps = projSX(this.playerY);
      var psx = projX(this.playerX, ps), psy = projY(this.playerY);
      ctx.save();
      ctx.translate(psx, psy);
      ctx.rotate(this.tilt);
      var playerDW = PW * va.spriteW / va.bodyW * ps;
      var playerDH = PH * va.spriteH / va.bodyH * ps;
      ctx.drawImage(va.player, -playerDW / 2, -playerDH / 2, playerDW, playerDH);
      ctx.restore();

      // S9+S10: HUD + menus — own-region rendering (unit-ui)
      ui.render(this);
    }
  };

  /* ============================================================
   *  Perspective projection — maps logical gameplay coords to the
   *  screen so the road, traffic, and player converge on the same
   *  horizon vanishing point (W/2, fx_horizon) as the fx background.
   *  Physics/collision stay in logical space; only rendering and
   *  pointer input pass through here.
   * ============================================================ */
  var PROJ_K = 6;        // depth compression; 1/(1+K) ~= background horizon taper
  var PROJ_PK = 0.14;    // road/sprite scale at the horizon (matches fx grid verticals)
  function projHorizon() { return fx_horizon || Math.round(H * 0.44); }
  // logical y (H = nearest/bottom, smaller = farther) -> 0..1 depth factor
  function projDepth(y) {
    var d = PROJ_K * (H - y) / H;
    // allow y > H (near cars) to grow past scale 1 and slide off the bottom;
    // clamp only to keep 1/(1+d) finite and positive.
    if (d < -0.9) d = -0.9;
    return 1 / (1 + d);
  }
  function projY(y) { var hz = projHorizon(); return hz + (H - hz) * projDepth(y); }
  // horizontal + sprite scale: floors at PROJ_PK so edges track the fx grid
  function projSX(y) { return PROJ_PK + (1 - PROJ_PK) * projDepth(y); }
  function projX(x, sx) { return W / 2 + (x - W / 2) * sx; }
  // inverse: screen point -> logical coords (for pointer steering)
  function projUnY(sy) {
    var hz = projHorizon();
    var frac = (sy - hz) / (H - hz);
    if (frac < 0.02) frac = 0.02;
    if (frac > 1) frac = 1;
    var d = 1 / frac - 1;
    return H - d * H / PROJ_K;
  }
  function projUnX(sx, y) { return W / 2 + (sx - W / 2) / projSX(y); }

  /* ============================================================
   *  Vehicle asset cache — authored once, drawn as sprites.
   *  Logical sprite is 80x128 with a 46x84 collision-sized body;
   *  2x backing resolution keeps edges crisp on high-DPI screens.
   * ============================================================ */
  var vehicleAssets = (function () {
    var SW = 80, SH = 128, BW = 46, BH = 84, SCALE = 2;

    function canvas(draw) {
      var c = document.createElement('canvas');
      c.width = SW * SCALE;
      c.height = SH * SCALE;
      var g = c.getContext('2d');
      g.scale(SCALE, SCALE);
      g.lineJoin = 'round';
      g.lineCap = 'round';
      draw(g);
      return c;
    }

    function shape(g, pts) {
      g.beginPath();
      g.moveTo(pts[0], pts[1]);
      for (var i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
      g.closePath();
    }

    function wheel(g, x, y, h) {
      g.fillStyle = '#050812';
      g.fillRect(x, y, 6, h);
      g.fillStyle = '#263047';
      g.fillRect(x + 1, y + 2, 4, h - 4);
    }

    function playerSprite() {
      return canvas(function (g) {
        // Cyan-to-magenta underglow: the player's unique read at speed.
        g.save();
        g.shadowColor = '#ff2ec4';
        g.shadowBlur = 18;
        g.fillStyle = 'rgba(255,46,196,0.34)';
        g.beginPath();
        g.ellipse(40, 67, 24, 45, 0, 0, Math.PI * 2);
        g.fill();
        g.restore();

        g.fillStyle = 'rgba(2,4,12,0.62)';
        g.beginPath();
        g.ellipse(40, 69, 25, 46, 0, 0, Math.PI * 2);
        g.fill();

        wheel(g, 14, 36, 20); wheel(g, 60, 36, 20);
        wheel(g, 14, 82, 18); wheel(g, 60, 82, 18);

        // Wedge coupe, nose at the top.
        shape(g, [40,16, 52,22, 61,39, 63,84, 56,105, 24,105, 17,84, 19,39, 28,22]);
        var body = g.createLinearGradient(17, 0, 63, 0);
        body.addColorStop(0, '#087d9c');
        body.addColorStop(0.46, '#45e0ff');
        body.addColorStop(1, '#075c7f');
        g.fillStyle = body;
        g.fill();
        g.strokeStyle = '#8cf3ff';
        g.lineWidth = 1.2;
        g.stroke();

        // Side aero channels.
        g.strokeStyle = 'rgba(4,31,55,0.72)';
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(23,42); g.lineTo(21,84); g.lineTo(27,98);
        g.moveTo(57,42); g.lineTo(59,84); g.lineTo(53,98);
        g.stroke();

        // Dark glass canopy, front windshield toward the nose.
        shape(g, [31,36,49,36, 55,55, 51,82, 29,82, 25,55]);
        var glass = g.createLinearGradient(40,36,40,82);
        glass.addColorStop(0, '#b8f7ff');
        glass.addColorStop(0.13, '#395a8e');
        glass.addColorStop(0.55, '#171b3e');
        glass.addColorStop(1, '#5d225d');
        g.fillStyle = glass;
        g.fill();
        g.strokeStyle = '#172b52';
        g.lineWidth = 1;
        g.stroke();
        g.strokeStyle = 'rgba(154,240,255,0.58)';
        g.beginPath();
        g.moveTo(30,42); g.lineTo(46,38);
        g.stroke();

        // Hood spine and unmistakable forward-facing lamps.
        g.strokeStyle = 'rgba(220,253,255,0.75)';
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(40,18); g.lineTo(40,32);
        g.stroke();
        g.save();
        g.shadowColor = '#d9ffff';
        g.shadowBlur = 8;
        g.fillStyle = '#eaffff';
        g.fillRect(26,25,8,3);
        g.fillRect(46,25,8,3);
        g.restore();

        // Rear magenta light bar and twin exhaust ports.
        g.save();
        g.shadowColor = '#ff2ec4';
        g.shadowBlur = 8;
        g.fillStyle = '#ff63d7';
        g.fillRect(27,96,26,4);
        g.restore();
        g.fillStyle = '#08101e';
        g.fillRect(27,103,7,3);
        g.fillRect(46,103,7,3);
      });
    }

    function trafficSprite(kind, light, dark) {
      return canvas(function (g) {
        g.fillStyle = 'rgba(2,4,12,0.64)';
        g.beginPath();
        g.ellipse(40,65,25,46,0,0,Math.PI*2);
        g.fill();

        wheel(g,14,31,20); wheel(g,60,31,20);
        wheel(g,14,78,20); wheel(g,60,78,20);

        // All traffic noses point down, toward the player.
        var pts = kind === 0
          ? [24,19,56,19, 62,39,61,83, 53,108,27,108,19,83,18,39]
          : kind === 1
            ? [22,19,58,19, 61,43,63,78, 54,108,26,108,17,78,19,43]
            : [19,18,61,18, 63,91,55,108,25,108,17,91,17,34];
        shape(g, pts);
        var body = g.createLinearGradient(17,0,63,0);
        body.addColorStop(0, dark);
        body.addColorStop(0.48, light);
        body.addColorStop(1, dark);
        g.fillStyle = body;
        g.fill();
        g.strokeStyle = 'rgba(255,255,255,0.34)';
        g.lineWidth = 1;
        g.stroke();

        if (kind === 2) {
          // Squared hauler roof.
          g.fillStyle = 'rgba(10,15,31,0.68)';
          g.fillRect(23,38,34,42);
          g.strokeStyle = 'rgba(255,255,255,0.22)';
          g.strokeRect(23.5,38.5,33,41);
          g.strokeStyle = 'rgba(255,255,255,0.16)';
          g.beginPath();
          g.moveTo(27,52); g.lineTo(53,52);
          g.moveTo(27,66); g.lineTo(53,66);
          g.stroke();
        } else {
          // Cabin reads front-to-back: bright windshield at its lower edge.
          shape(g, kind === 0
            ? [27,38,53,38, 56,62,50,82,30,82,24,62]
            : [25,37,55,37, 57,62,50,84,30,84,23,62]);
          var glass = g.createLinearGradient(40,36,40,85);
          glass.addColorStop(0, '#1a1730');
          glass.addColorStop(0.58, '#23294c');
          glass.addColorStop(1, '#91cfe5');
          g.fillStyle = glass;
          g.fill();
          g.strokeStyle = 'rgba(180,224,255,0.34)';
          g.stroke();
          g.strokeStyle = 'rgba(231,251,255,0.42)';
          g.beginPath();
          g.moveTo(30,78); g.lineTo(49,82);
          g.stroke();
        }

        // Red tail lamps at top; white oncoming headlights at bottom.
        g.fillStyle = '#ff365f';
        g.fillRect(24,24,8,3);
        g.fillRect(48,24,8,3);
        g.save();
        g.shadowColor = '#fff5cf';
        g.shadowBlur = 10;
        g.fillStyle = '#fffbe7';
        g.fillRect(25,96,9,4);
        g.fillRect(46,96,9,4);
        g.restore();

        if (kind === 1) {
          g.fillStyle = 'rgba(5,8,18,0.7)';
          g.fillRect(21,61,5,16);
          g.fillRect(54,61,5,16);
        }
      });
    }

    var palettes = [
      [0,'#ff6379','#8f1f3b'],
      [1,'#ffb45f','#9a4d20'],
      [0,'#a985ff','#51358d'],
      [2,'#dce6f3','#647188'],
      [1,'#63d7a6','#19745b'],
      [2,'#ff81d4','#8f3f79']
    ];
    var traffic = [];
    for (var i = 0; i < palettes.length; i++) {
      traffic.push(trafficSprite(palettes[i][0], palettes[i][1], palettes[i][2]));
    }

    return {
      player: playerSprite(),
      traffic: traffic,
      spriteW: SW,
      spriteH: SH,
      bodyW: BW,
      bodyH: BH,
      // Rear tire contact points in player-local coordinates (sprite center).
      rearWheelX: 22,
      rearWheelY: 35
    };
  })();

  /* ============================================================ *
   *  S9+S10: UI — HUD, menus, best-score, WebAudio (unit-ui)
   *
   *  Owns exclusively: score pop tween, combo pip meter +
   *  burn-down bar, speed readout, scanline overlay, MENU and
   *  GAMEOVER screens, localStorage best score, synthesized SFX.
   *  Reads physics-owned fields (game.score / distance / combo).
   *
   *  Bus contract: subscribes to game.bus 'score' / 'state' /
   *  'crash' / 'nearMiss' when core has established it, else
   *  falls back to per-frame delta/transition detection so the
   *  UI keeps working pre-merge. Never writes game.score.
   * ============================================================ */
  var ui = (function () {
    var BEST_KEY = 'neon-drift-best';
    var COMBO_MAX = 8;          // pip count cap
    var SCORE_TICK = 250;       // milestone -> blip sound
    var P = 'PLAYING', O = 'OVER';

    // --- persisted best ---
    var best = 0;
    try { best = parseInt(window.localStorage.getItem(BEST_KEY), 10) || 0; } catch (e) { best = 0; }

    // --- ui state (tweens + fallback detection) ---
    var u = {
      scorePop: 0, comboPop: 0,
      lastScore: 0, lastState: null,
      peak: 1, newBest: false,
      bound: false, ndDone: false,
      menuAt: performance.now(), overAt: 0   // entrance timestamps (menu subtitle / OVER card)
    };

    /* ---------------- WebAudio synth SFX ---------------- */
    var AC = window.AudioContext || window.webkitAudioContext;
    var audio = {
      ctx: null, master: null,
      engOsc: null, engOsc2: null, engFilter: null, engGain: null,
      engOn: false, muted: false
    };

    function unlockAudio() {
      try {
        if (!AC) return;
        if (!audio.ctx) {
          audio.ctx = new AC();
          audio.master = audio.ctx.createGain();
          audio.master.gain.value = audio.muted ? 0 : 0.5;
          audio.master.connect(audio.ctx.destination);
        }
        if (audio.ctx.state === 'suspended') audio.ctx.resume();
      } catch (e) { /* audio unavailable — degrade silently */ }
    }
    function setMuted(m) {
      audio.muted = !!m;
      if (audio.master) audio.master.gain.value = audio.muted ? 0 : 0.5;
    }
    function toggleMute() { setMuted(!audio.muted); return audio.muted; }

    // looping engine hum — two detuned saws -> lowpass -> gain
    function startEngine() {
      if (!audio.ctx || audio.engOn) return;
      try {
        audio.engGain = audio.ctx.createGain();
        audio.engGain.gain.value = 0;
        audio.engFilter = audio.ctx.createBiquadFilter();
        audio.engFilter.type = 'lowpass';
        audio.engFilter.frequency.value = 300;
        var g1 = audio.ctx.createGain(); g1.gain.value = 0.5;
        var g2 = audio.ctx.createGain(); g2.gain.value = 0.5;
        audio.engOsc = audio.ctx.createOscillator();
        audio.engOsc.type = 'sawtooth';
        audio.engOsc.frequency.value = 55;
        audio.engOsc2 = audio.ctx.createOscillator();
        audio.engOsc2.type = 'sawtooth';
        audio.engOsc2.frequency.value = 55.7;
        audio.engOsc.connect(g1); g1.connect(audio.engFilter);
        audio.engOsc2.connect(g2); g2.connect(audio.engFilter);
        audio.engFilter.connect(audio.engGain);
        audio.engGain.connect(audio.master);
        audio.engOsc.start();
        audio.engOsc2.start();
        audio.engGain.gain.linearRampToValueAtTime(0.09, audio.ctx.currentTime + 0.4);
        audio.engOn = true;
      } catch (e) { audio.engOn = false; }
    }
    function stopEngine() {
      if (!audio.ctx || !audio.engOn) return;
      try {
        var t = audio.ctx.currentTime;
        audio.engGain.gain.cancelScheduledValues(t);
        audio.engGain.gain.setValueAtTime(audio.engGain.gain.value, t);
        audio.engGain.gain.linearRampToValueAtTime(0, t + 0.15);
        audio.engOsc.stop(t + 0.2);
        audio.engOsc2.stop(t + 0.2);
      } catch (e) { /* ignore */ }
      audio.engOn = false;
    }
    // near-miss whoosh — filtered noise burst
    function whoosh() {
      if (!audio.ctx || audio.muted) return;
      try {
        var dur = 0.18, n = Math.floor(audio.ctx.sampleRate * dur);
        var buf = audio.ctx.createBuffer(1, n, audio.ctx.sampleRate);
        var d = buf.getChannelData(0);
        for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
        var src = audio.ctx.createBufferSource(); src.buffer = buf;
        var bp = audio.ctx.createBiquadFilter();
        bp.type = 'bandpass'; bp.frequency.value = 1500; bp.Q.value = 1.1;
        var g = audio.ctx.createGain();
        var t = audio.ctx.currentTime;
        g.gain.setValueAtTime(0.28, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + dur);
        src.connect(bp); bp.connect(g); g.connect(audio.master);
        src.start(t);
      } catch (e) { /* ignore */ }
    }
    // crash boom — sine drop + noise thump
    function boom() {
      if (!audio.ctx || audio.muted) return;
      try {
        var t = audio.ctx.currentTime;
        var o = audio.ctx.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(130 * (1 + (Math.random() * 0.3 - 0.15)), t); // ±15% boom pitch variance
        o.frequency.exponentialRampToValueAtTime(26, t + 0.55);
        var g = audio.ctx.createGain();
        g.gain.setValueAtTime(0.7, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
        o.connect(g); g.connect(audio.master);
        o.start(t); o.stop(t + 0.65);
        var dur = 0.3, n = Math.floor(audio.ctx.sampleRate * dur);
        var buf = audio.ctx.createBuffer(1, n, audio.ctx.sampleRate);
        var d = buf.getChannelData(0);
        for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
        var src = audio.ctx.createBufferSource(); src.buffer = buf;
        var lp = audio.ctx.createBiquadFilter();
        lp.type = 'lowpass'; lp.frequency.value = 380;
        var ng = audio.ctx.createGain();
        ng.gain.setValueAtTime(0.5, t);
        ng.gain.exponentialRampToValueAtTime(0.001, t + dur);
        src.connect(lp); lp.connect(ng); ng.connect(audio.master);
        src.start(t);
      } catch (e) { /* ignore */ }
    }
    // score tick — short square blip on milestones
    function tickBlip() {
      if (!audio.ctx || audio.muted) return;
      try {
        var t = audio.ctx.currentTime;
        var o = audio.ctx.createOscillator();
        o.type = 'square';
        o.frequency.value = 940;
        var g = audio.ctx.createGain();
        g.gain.setValueAtTime(0.18, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
        o.connect(g); g.connect(audio.master);
        o.start(t); o.stop(t + 0.07);
      } catch (e) { /* ignore */ }
    }

    /* ---------------- game.bus contract subscriptions ---------------- */
    function stateName(d) {
      if (typeof d === 'string') return d;
      if (d && typeof d === 'object') {
        if (d.state) return d.state;
        if (d.to) return d.to;
      }
      return null;
    }
    function onState(g, s) {
      if (s === P) {
        // physics owns combo state; reset() already zeroes it — never fight it
        u.peak = 1; u.newBest = false;
        startEngine();
      } else if (s === O) {
        stopEngine();
        u.overAt = performance.now(); // OVER card entrance t0
        if (g.score > best) {
          best = g.score;
          u.newBest = true;
          try { window.localStorage.setItem(BEST_KEY, String(best)); } catch (e) { /* ignore */ }
        }
        g.best = best;
        if (!u.bound) boom(); // no bus yet: synthesize crash sound on the transition
      } else {
        stopEngine();
        u.menuAt = performance.now(); // menu subtitle fade-in t0
      }
    }
    function onScore(g, d) {
      var s = g.score != null ? g.score : (d && d.score);
      if (typeof s !== 'number') return;
      if (s > u.lastScore) {
        u.scorePop = 1;
        if (s > 0 && Math.floor(s / SCORE_TICK) > Math.floor(u.lastScore / SCORE_TICK)) tickBlip();
      }
      u.lastScore = s;
    }
    function onNearMiss(g, d) {
      // physics owns the combo counter; payload carries the post-increment
      // value (spec #5) — display-only here, never re-increment.
      if (d && typeof d.combo === 'number') {
        g.combo = Math.min(d.combo, COMBO_MAX + 1);
      }
      u.comboPop = 1;
      if (g.combo > u.peak) u.peak = g.combo;
      whoosh();
    }
    function bindBus(g) {
      if (u.bound || !g.bus || !g.bus.on) return;
      u.bound = true;
      g.bus.on('score', function (d) { onScore(g, d); });
      g.bus.on('state', function (d) {
        var s = stateName(d);
        if (s) onState(g, s);
        else if (g.state) onState(g, g.state);
      });
      g.bus.on('crash', function () {
        boom();
        if (g.state === O) onState(g, O); // cover event-only transition, no double-boom
      });
      g.bus.on('nearMiss', function (d) { onNearMiss(g, d); });
    }

    /* ---------------- debug API extensions ---------------- */
    function uiBest() { return game.best || best; }
    function uiMute(on) { if (typeof on === 'boolean') setMuted(on); return audio.muted; }
    function ensureNd() {
      if (!window.__nd) return;
      if (window.__nd.best !== uiBest || window.__nd.mute !== uiMute) {
        window.__nd.best = uiBest;
        window.__nd.mute = uiMute;
      }
    }

    /* ---------------- per-frame UI update ---------------- */
    var lastT = 0;
    function frameDt() {
      var n = performance.now();
      var dt = lastT ? Math.min((n - lastT) / 1000, 0.1) : 0.016;
      lastT = n;
      return dt;
    }
    function tickUi(g, dt) {
      bindBus(g);
      ensureNd();
      if (g.state === P) {
        // combo burn-down is physics-owned (game.comboTimer drains in update)
        // engine pitch follows pace — ramped to kill zipper noise
        if (audio.engOn && audio.engOsc && audio.ctx) {
          try {
            var f = 46 + g.scrollSpeed * 0.075;
            var at = audio.ctx.currentTime;
            audio.engOsc.frequency.linearRampToValueAtTime(f, at + 0.08);
            audio.engOsc2.frequency.linearRampToValueAtTime(f * 1.012, at + 0.08);
            audio.engFilter.frequency.linearRampToValueAtTime(220 + g.scrollSpeed * 0.55, at + 0.08);
          } catch (e) { /* ignore */ }
        }
      }
      if (!u.bound) {
        // bus absent (core not merged): delta/transition fallback
        if (g.score !== u.lastScore) onScore(g, null);
        if (g.state !== u.lastState) { onState(g, g.state); u.lastState = g.state; }
      }
      u.scorePop = Math.max(0, u.scorePop - dt * 3.2);
      u.comboPop = Math.max(0, u.comboPop - dt * 5);
    }

    /* ---------------- drawing ---------------- */
    // responsive HUD: scale fonts + anchors by hscale = clamp(W/1440, 0.62, 1).
    // Font strings are cached per (bold, rounded px) so the hot loop allocates nothing.
    var hudHs = 1, hudFontCache = {};
    function hudFont(bold, base) {
      var px = Math.max(8, Math.round(base * hudHs));
      var key = (bold ? 'b' : '') + px;
      var s = hudFontCache[key];
      if (!s) {
        s = (bold ? 'bold ' : '') + px + 'px monospace';
        hudFontCache[key] = s;
      }
      return s;
    }

    function easeOutBack(x) {
      var c1 = 1.70158, c3 = c1 + 1;
      return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
    }

    function drawHUD(g) {
      hudHs = Math.max(0.62, Math.min(1, W / 1440));
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.save();
      // score anchor scaled by hscale; pop lifts the score up as it decays (fix 16/21)
      ctx.translate(18 * hudHs, 30 * hudHs - 12 * easeOutBack(u.scorePop));
      var scale = 1 + 0.35 * easeOutBack(u.scorePop);
      ctx.scale(scale, scale);
      ctx.fillStyle = 'rgba(150,170,220,0.85)';
      ctx.font = hudFont(true, 11);
      ctx.fillText('SCORE', 0, -16 * hudHs);
      ctx.font = hudFont(true, 32);
      var label = String(g.score);
      ctx.shadowColor = 'rgba(69,224,255,0.8)';
      ctx.shadowBlur = 8;
      ctx.fillStyle = '#e8f4ff';
      ctx.fillText(label, 0, 0);
      ctx.shadowBlur = 0;
      ctx.restore();

      // combo pip meter + burn-down bar (only once a combo is earned)
      if ((g.combo || 1) > 1) drawComboMeter(g, hudHs);

      // speed readout (top-right) — scaled anchors (fix 21)
      ctx.textAlign = 'right';
      ctx.fillStyle = 'rgba(150,170,220,0.85)';
      ctx.font = hudFont(true, 11);
      ctx.fillText('SPEED', W - 18 * hudHs, 14 * hudHs);
      ctx.fillStyle = '#d8e4ff';
      ctx.font = hudFont(true, 24);
      ctx.fillText(Math.round(g.scrollSpeed * 0.36) + ' KM/H', W - 18 * hudHs, 30 * hudHs);
    }

    function drawComboMeter(g, hs) {
      var n = COMBO_MAX, r = Math.max(3, Math.round(5 * hs)), gap = Math.max(9, Math.round(14 * hs));
      var x0 = Math.round(20 * hs), y0 = Math.round(84 * hs);
      // pass 1: unlit pips stay flat
      for (var i = 0; i < n; i++) {
        ctx.beginPath();
        ctx.arc(x0 + i * gap, y0, r, 0, 6.2832);
        ctx.fillStyle = 'rgba(130,150,200,0.22)';
        ctx.fill();
      }
      // pass 2: lit pips get an additive outer glow (fix 17)
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.shadowColor = '#ffd54a';
      ctx.shadowBlur = Math.max(6, Math.round(9 * hs));
      for (var j = 0; j < n; j++) {
        if (j >= (g.combo || 1) - 1) continue;
        ctx.beginPath();
        ctx.arc(x0 + j * gap, y0, r, 0, 6.2832);
        ctx.fillStyle = '#ffb84d';
        ctx.fill();
      }
      ctx.restore();
      ctx.save();
      var cs = 1 + 0.28 * easeOutBack(u.comboPop);
      ctx.translate(x0 + n * gap + 6, y0);
      ctx.scale(cs, cs);
      ctx.font = hudFont(true, 15);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffb84d';
      ctx.fillText('x' + g.combo, 4, 0);
      ctx.restore();
      // burn-down bar — attached to the pip row baseline (same x0, row height);
      // drains over physics' COMBO_WINDOW (2.2s) via g.comboTimer (combo-unify)
      var bw = n * gap - 2;
      var fr = Math.max(0, Math.min(1, (g.comboTimer || 0) / 2.2));
      ctx.fillStyle = 'rgba(130,150,200,0.2)';
      ctx.fillRect(x0, y0 + 10, bw, 3);
      if (fr > 0) {
        ctx.fillStyle = fr < 0.25 ? '#ff5567' : 'rgba(69,224,255,0.95)';
        ctx.fillRect(x0, y0 + 10, bw * fr, 3);
      }
      // near-miss pop label
      if (u.comboPop > 0) {
        ctx.save();
        ctx.globalAlpha = u.comboPop;
        ctx.font = hudFont(true, 13);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#ffb84d';
        ctx.fillText('NEAR MISS', x0, y0 + Math.round(18 * hs));
        ctx.restore();
      }
    }

    // cached 1x3 scanline pattern — one fillRect per frame
    var scanEl = null, scanPat = null;
    function buildScan() {
      try {
        var s = scanEl || (scanEl = document.createElement('canvas'));
        s.width = 1; s.height = 3;
        var c = s.getContext('2d');
        c.clearRect(0, 0, 1, 3);
        c.fillStyle = 'rgba(3,5,10,0.35)';
        c.fillRect(0, 0, 1, 1);
        scanPat = ctx.createPattern(s, 'repeat');
      } catch (e) { scanPat = null; }
    }
    function drawOverlay() {
      if (!scanPat) buildScan();
      if (scanPat) {
        ctx.save();
        ctx.globalAlpha = 0.35;
        ctx.fillStyle = scanPat;
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
      }
    }

    function drawMenu(g) {
      var t = performance.now() / 1000;
      // subtitle fade-in (~300ms from menu entry)
      var mi = Math.min(1, (performance.now() - (u.menuAt || performance.now())) / 300);
      ctx.fillStyle = 'rgba(5,8,16,0.82)';
      ctx.fillRect(0, 0, W, H);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // animated gradient title (pulsing neon)
      var cy = H * 0.36;
      var hue = (t * 24) % 360;
      var grd = ctx.createLinearGradient(0, cy - 46, 0, cy + 46);
      grd.addColorStop(0, 'hsl(' + hue + ',100%,72%)');
      grd.addColorStop(0.5, 'hsl(' + ((hue + 60) % 360) + ',100%,60%)');
      grd.addColorStop(1, 'hsl(' + ((hue - 60 + 360) % 360) + ',100%,76%)');
      ctx.save();
      ctx.globalAlpha = 0.8 + 0.2 * Math.sin(t * 2.6);
      ctx.font = 'bold 58px monospace';
      ctx.fillStyle = grd;
      ctx.fillText('NEON-DRIFT', W / 2, cy);
      ctx.strokeStyle = 'rgba(69,224,255,0.35)';
      ctx.lineWidth = 6;
      ctx.strokeText('NEON-DRIFT', W / 2, cy);
      ctx.restore();
      // title outer glow halo — additive pass, sin-modulated, alpha capped ~0.5
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.min(0.5, 0.35 + 0.15 * Math.sin(t * 2.6));
      ctx.font = 'bold 58px monospace';
      ctx.shadowColor = 'rgba(69,224,255,0.9)';
      ctx.shadowBlur = 24;
      ctx.fillText('NEON-DRIFT', W / 2, cy);
      ctx.restore();
      ctx.fillStyle = 'rgba(69,224,255,0.6)';
      ctx.fillRect(W / 2 - 90, cy + 52, 180, 2);

      // subtitle — fades in (~300ms) instead of appearing instantly
      ctx.save();
      ctx.globalAlpha = mi;
      ctx.fillStyle = '#9fb4e8';
      ctx.font = '16px monospace';
      ctx.fillText('endless synthwave highway', W / 2, cy + 84);
      ctx.restore();

      // BEST — scale pop 1.08 + pulsing glow (fix 18)
      if (best > 0) {
        ctx.save();
        ctx.translate(W / 2, cy + 122);
        ctx.scale(1.08, 1.08);
        ctx.globalAlpha = 0.85;
        ctx.font = 'bold 18px monospace';
        ctx.shadowColor = 'rgba(255,184,77,0.9)';
        ctx.shadowBlur = 10 + 4 * Math.sin(t * 2.4);
        ctx.fillStyle = '#ffb84d';
        ctx.fillText('BEST  ' + best, 0, 0);
        ctx.restore();
      }

      // start prompt (blinking)
      ctx.save();
      ctx.globalAlpha = 0.55 + 0.45 * Math.sin(t * 3.4);
      ctx.fillStyle = '#e8f4ff';
      ctx.font = 'bold 20px monospace';
      ctx.fillText('CLICK OR PRESS ENTER / SPACE TO START', W / 2, H * 0.66);
      ctx.restore();

      // control hint — larger + higher contrast (fix 18)
      ctx.fillStyle = 'rgba(159,180,232,0.9)';
      ctx.font = '14px monospace';
      ctx.fillText('A / D or ARROWS to steer — drag to steer — M to mute', W / 2, H * 0.66 + 34);
    }

    function drawOver(g) {
      var t = performance.now() / 1000;
      // stats-card entrance: slide-up + fade ~250ms, easeOutCubic
      var oe = Math.min(1, (performance.now() - (u.overAt || performance.now())) / 250);
      var oeE = 1 - Math.pow(1 - oe, 3);
      ctx.fillStyle = 'rgba(5,8,16,0.85)';
      ctx.fillRect(0, 0, W, H);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // GAME OVER — pulsing red gradient, 72px (fix 19)
      var ty = H * 0.2;
      var grd = ctx.createLinearGradient(0, ty - 40, 0, ty + 40);
      grd.addColorStop(0, '#ff8aa0');
      grd.addColorStop(0.5, '#ff5567');
      grd.addColorStop(1, '#b3243f');
      ctx.save();
      ctx.globalAlpha = 0.8 + 0.2 * Math.sin(t * 3);
      ctx.font = 'bold 72px monospace';
      ctx.fillStyle = grd;
      ctx.fillText('GAME OVER', W / 2, ty);
      ctx.strokeStyle = 'rgba(255,85,103,0.4)';
      ctx.lineWidth = 5;
      ctx.strokeText('GAME OVER', W / 2, ty);
      ctx.restore();

      // stats card — slide-up + fade entrance
      var cy = H * 0.46;
      ctx.save();
      ctx.globalAlpha = oeE;
      ctx.translate(0, (1 - oeE) * 24);
      ctx.font = '12px monospace';
      ctx.fillStyle = 'rgba(150,170,220,0.9)';
      ctx.fillText('FINAL SCORE', W / 2, cy - 64);
      ctx.font = 'bold 38px monospace';
      ctx.fillStyle = '#e8f4ff';
      ctx.fillText(String(g.score), W / 2, cy - 40);

      ctx.font = 'bold 18px monospace';
      ctx.fillStyle = '#ffb84d';
      ctx.fillText('BEST ' + best, W / 2, cy + 6);
      if (u.newBest) {
        // 16px, gold glow pop on the first render (strongest at entry)
        ctx.save();
        ctx.font = 'bold 16px monospace';
        ctx.fillStyle = '#7dffb2';
        ctx.shadowColor = 'rgba(255,209,102,0.95)';
        ctx.shadowBlur = 6 + 14 * (1 - oeE);
        ctx.fillText('NEW BEST!', W / 2, cy + 28);
        ctx.restore();
      }

      ctx.font = '14px monospace';
      ctx.fillStyle = '#9fb4e8';
      ctx.fillText('distance  ' + Math.floor(g.distance) + ' m', W / 2, cy + 52);
      ctx.fillText('max combo  x' + Math.max(u.peak, g.combo || 1), W / 2, cy + 74);
      ctx.restore();

      // restart prompt — urgency pulse 0.7..1.0 at ~2Hz (fix 19)
      ctx.save();
      ctx.globalAlpha = 0.85 + 0.15 * Math.sin(t * 4 * Math.PI);
      ctx.fillStyle = '#e8f4ff';
      ctx.font = 'bold 19px monospace';
      ctx.fillText('CLICK / ENTER / SPACE / R — RESTART', W / 2, H * 0.72);
      ctx.restore();
    }

    function render(g) {
      var dt = frameDt();
      tickUi(g, dt);
      if (g.state === P) drawHUD(g);
      else if (g.state === O) drawOver(g);
      else drawMenu(g);
      drawOverlay();
    }

    /* ---------------- init ---------------- */
    bindBus(game);
    // UI-owned field on game (debug API / other units may read)
    game.best = best;
    // (combo/comboTimer are physics-owned — reset() and update() own them)
    // our own hooks — S2 input handlers stay untouched
    window.addEventListener('pointerdown', unlockAudio);
    window.addEventListener('keydown', function (e) {
      unlockAudio();
      if (e.code === 'KeyM') toggleMute();
    });
    window.addEventListener('resize', buildScan);

    return { render: render };
  })();

  /* ---------------- S1: initial sizing ---------------- */
  /* ============================================================ *
   *  S7: BACKGROUND (unit-fx) — cached synthwave sun, perspective
   *      grid, parallax star field, horizon glow, vignette.
   *      All gradient art is pre-rendered offscreen and rebuilt ONLY
   *      on resize; per-frame work is drawImage + strokes (no allocs).
   * ============================================================ */
  var fx_ready = false;
  var fx_skyCnv = null, fx_sunCnv = null, fx_glowCnv = null, fx_vigCnv = null, fx_gridPath = null;
  var fx_horizon = 0, fx_sunR = 0, fx_sunGlowR = 0, fx_sunSide = 0,  fx_glowH = 0;
  var fx_sunW = 0, fx_sunH = 0;

  // wing reach: horizontal flare extent, sized to clear the road slab so the
  // sun reads in the side margins even while the full-height road occludes
  // its core (round-1 road is a flat slab; a later perspective road shows it).
  var fx_wingReach = 0;
  var fx_gridL = 92, fx_gridZ = 0, fx_frameDt = 1 / 60;
  var fx_stars = [];
  var VIG_STYLE = 'rgba(3,4,10,0.55)';

  var fx_rng = 42;
  function fxRand() {
    fx_rng = (fx_rng * 1103515245 + 12345) & 0x7fffffff;
    return fx_rng / 0x7fffffff;
  }

  function fxRebuild() {
    fx_horizon = Math.round(H * 0.44);
    // sun geometry (disk + glow + flare wings)
    fx_sunR = Math.max(90, Math.round(Math.min(W, H) * 0.24));
    fx_sunGlowR = Math.round(fx_sunR * 1.8);


    // ---- sky gradient (full screen, cached) ----
    fx_skyCnv = document.createElement('canvas');
    fx_skyCnv.width = Math.max(2, Math.round(W * dpr));
    fx_skyCnv.height = Math.max(2, Math.round(H * dpr));
    var sctx = fx_skyCnv.getContext('2d');
    sctx.scale(dpr, dpr);
    var skyG = sctx.createLinearGradient(0, 0, 0, H);
    skyG.addColorStop(0, '#04050c');
    skyG.addColorStop(0.55, '#0c1130');
    skyG.addColorStop(0.78, '#221042');
    skyG.addColorStop(1, '#0e0826');
    sctx.fillStyle = skyG;
    sctx.fillRect(0, 0, W, H);

    fx_sunW = Math.max(fx_sunGlowR * 2, Math.round(W * 0.46) * 2);
    fx_sunH = fx_sunGlowR * 2;
    fx_wingReach = Math.min(fx_sunW / 2, fx_sunW * 0.35); // wing cap: flare stays proportional (fix 13)
    fx_sunCnv = document.createElement('canvas');
    fx_sunCnv.width = Math.max(2, Math.round(fx_sunW * dpr));
    fx_sunCnv.height = Math.max(2, Math.round(fx_sunH * dpr));
    var uctx = fx_sunCnv.getContext('2d');
    uctx.scale(dpr, dpr);
    var cx = fx_sunW / 2, cy = fx_sunGlowR;
    var sunG = uctx.createRadialGradient(cx, cy, 2, cx, cy, fx_sunR);
    sunG.addColorStop(0, '#fff3d6');
    sunG.addColorStop(0.22, '#ffd23f');
    sunG.addColorStop(0.45, '#ff8a3d');
    sunG.addColorStop(0.62, '#ff2ec4');
    sunG.addColorStop(0.8, '#8a1f9e');
    sunG.addColorStop(1, 'rgba(58,12,84,0)');
    uctx.fillStyle = sunG;
    uctx.beginPath();
    uctx.arc(cx, cy, fx_sunR, 0, Math.PI * 2);
    uctx.fill();
    uctx.globalCompositeOperation = 'lighter';
    for (var ri = 1; ri <= 10; ri++) {
      var rr = fx_sunR * ri / 10;
      uctx.strokeStyle = (ri & 1) ? 'rgba(255,46,196,0.55)' : 'rgba(255,157,107,0.45)';
      uctx.lineWidth = 2 + ri * 0.35;
      uctx.beginPath();
      uctx.arc(cx, cy, rr, 0, Math.PI * 2);
      uctx.stroke();
    }
    uctx.globalCompositeOperation = 'source-over';
    var glowG = uctx.createRadialGradient(cx, cy, fx_sunR * 0.5, cx, cy, fx_sunGlowR);
    glowG.addColorStop(0, 'rgba(255,46,196,0.28)');
    glowG.addColorStop(0.55, 'rgba(153,20,180,0.12)');
    glowG.addColorStop(1, 'rgba(120,10,140,0)');
    uctx.fillStyle = glowG;
    uctx.beginPath();
    uctx.arc(cx, cy, fx_sunGlowR, 0, Math.PI * 2);
    uctx.fill();
    // horizontal flare wings (additive, stretched) — guarantee sun visibility
    // outside the road slab in the round-1 flat-road build
    uctx.save();
    uctx.translate(cx, cy);
    uctx.scale(fx_wingReach / fx_sunGlowR, 1);
    uctx.globalCompositeOperation = 'lighter';
    var wingG = uctx.createRadialGradient(0, 0, fx_sunR * 0.5, 0, 0, fx_sunGlowR);
    wingG.addColorStop(0, 'rgba(255,180,110,0.5)');
    wingG.addColorStop(0.45, 'rgba(255,46,196,0.30)');
    wingG.addColorStop(1, 'rgba(255,46,196,0)');
    uctx.fillStyle = wingG;
    uctx.beginPath();
    uctx.arc(0, 0, fx_sunGlowR, 0, Math.PI * 2);
    uctx.fill();
    uctx.restore();

    // ---- horizon glow strip (cached) ----
    fx_glowH = Math.max(110, Math.round(H * 0.2));
    fx_glowCnv = document.createElement('canvas');
    fx_glowCnv.width = Math.max(2, Math.round(W * dpr));
    fx_glowCnv.height = Math.max(2, Math.round(fx_glowH * dpr));
    var gctx = fx_glowCnv.getContext('2d');
    gctx.scale(dpr, dpr);
    var glowG2 = gctx.createLinearGradient(0, 0, 0, fx_glowH);
    glowG2.addColorStop(0, 'rgba(255,46,124,0)');
    glowG2.addColorStop(0.42, 'rgba(255,46,124,0.22)');
    glowG2.addColorStop(0.5, 'rgba(255,122,80,0.5)');
    glowG2.addColorStop(0.58, 'rgba(255,46,124,0.22)');
    glowG2.addColorStop(1, 'rgba(255,46,124,0)');
    gctx.fillStyle = glowG2;
    gctx.fillRect(0, 0, W, fx_glowH);

    // ---- vignette (cached) ----
    fx_vigCnv = document.createElement('canvas');
    fx_vigCnv.width = Math.max(2, Math.round(W * dpr));
    fx_vigCnv.height = Math.max(2, Math.round(H * dpr));
    var vctx = fx_vigCnv.getContext('2d');
    vctx.scale(dpr, dpr);
    var vigR = Math.max(W, H) * 0.78;
    var vigG = vctx.createRadialGradient(W / 2, H * 0.55, Math.min(W, H) * 0.3, W / 2, H * 0.55, vigR);
    vigG.addColorStop(0, 'rgba(3,4,10,0)');
    vigG.addColorStop(1, VIG_STYLE);
    vctx.fillStyle = vigG;
    vctx.fillRect(0, 0, W, H);

    // ---- star field (deterministic LCG; parallax 0.4x) ----
    fx_rng = 42;
    var n = Math.max(40, Math.min(120, Math.round(W * H / 16000)));
    fx_stars.length = 0;
    for (var si = 0; si < n; si++) {
      fx_stars.push({
        x: fxRand() * (W + 240) - 120,
        y: fxRand() * (fx_horizon * 0.92),
        r: 0.5 + fxRand() * 1.3,
        tw: fxRand() * 6.2832,
        sp: 1.2 + fxRand() * 3.2,
        b: 0.25 + fxRand() * 0.7
      });
    }

    // ---- perspective grid: verticals cached as a Path2D ----
    var gsb = 34, pk = 0.14;
    fx_gridPath = new Path2D();
    var kmax = Math.ceil(W / 2 / gsb) + 1;
    for (var k = 0; k <= kmax; k++) {
      var xb = W / 2 + k * gsb;
      var xh = W / 2 + (xb - W / 2) * pk;
      fx_gridPath.moveTo(xh, fx_horizon);
      fx_gridPath.lineTo(xb, H);
      if (k > 0) {
        xb = W / 2 - k * gsb;
        xh = W / 2 + (xb - W / 2) * pk;
        fx_gridPath.moveTo(xh, fx_horizon);
        fx_gridPath.lineTo(xb, H);
      }
    }
    fx_ready = true;
  }

  // cached alpha-bucket stroke styles for scrolling horizontal grid lines
  var GRID_STYLES = (function () {
    var a = [];
    for (var i = 0; i <= 12; i++) a.push('rgba(90,150,255,' + (0.05 + i * 0.045).toFixed(3) + ')');
    return a;
  })();

  function fxDrawGrid() {
    // horizontal world-lines rolling toward the viewer at scrollSpeed
    fx_gridZ = (fx_gridZ + game.scrollSpeed * fx_frameDt) % fx_gridL;
    for (var k = 1; k <= 18; k++) {
      var dist = k * fx_gridL - fx_gridZ;
      if (dist <= 0) continue;
      var y = fx_horizon + (H - fx_horizon) * (fx_gridL / dist);
      if (y > H + 4) continue;
      var f = fx_gridL / dist;
      var bi = (f * 12) | 0;
      if (bi > 12) bi = 12;
      ctx.strokeStyle = GRID_STYLES[bi];
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
    // verticals: cached path, double pass (soft glow + core)
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(70,140,255,0.06)';
    ctx.stroke(fx_gridPath);
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(90,150,255,0.18)';
    ctx.stroke(fx_gridPath);
    ctx.lineWidth = 1;
  }

  // Called as the FIRST statement of game.draw (S7 hook).
  game.drawBackground = function () {
    if (!fx_ready) return;
    var nowMs = performance.now();

    ctx.drawImage(fx_skyCnv, 0, 0, W, H);

    // parallax star field (0.4x lateral drift)
    ctx.fillStyle = '#cdd9ff';
    var offX = (W / 2 - this.playerX) * 0.4;
    var span = W + 240;
    for (var si = 0; si < fx_stars.length; si++) {
      var st = fx_stars[si];
      var sx = st.x - offX - Math.floor((st.x - offX) / span) * span - 120;
      if (sx < -4 || sx > W + 4) continue;
      var tw = 0.55 + 0.45 * Math.sin(nowMs * 0.002 * st.sp + st.tw);
      ctx.globalAlpha = st.b * tw * 0.9;
      var sz = st.r > 1.4 ? 2 : 1.4;
      ctx.fillRect(sx, st.y, sz, sz);
    }
    ctx.globalAlpha = 1;

    // horizon glow strip (additive) + neon horizon line
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(fx_glowCnv, 0, fx_horizon - fx_glowH / 2, W, fx_glowH);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(255,107,214,0.5)';
    ctx.fillRect(0, fx_horizon - 1, W, 2);

    // parallax sun (0.15x), half-sunk behind the horizon
    var sunX = W / 2 + (W / 2 - this.playerX) * 0.15;
    var sunY = fx_horizon + fx_sunR * 0.32;
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(fx_sunCnv, sunX - fx_sunW / 2, sunY - fx_sunGlowR, fx_sunW, fx_sunH);
    ctx.globalCompositeOperation = 'source-over';

    // perspective grid over the scene
    fxDrawGrid();
  };

  // rebuild all caches on resize (existing game.onResize flow preserved)
  var _baseOnResize = game.onResize;
  game.onResize = function () {
    _baseOnResize.apply(this, arguments);
    fxRebuild();
  };

  /* ============================================================ *
   *  S6: FX (unit-fx) — pooled particles (cap 600, zero per-frame
   *      allocation), exhaust trail ribbon, near-miss sparks,
   *      crash explosion + flash, trauma^2 screen shake, hitstop.
   *      Subscribes to game.bus('crash' / 'nearMiss') per contract.
   * ============================================================ */
  var FX_POOL = 600;
  var fx_pool = new Array(FX_POOL);
  var fx_head = 0, fx_alive = 0;
  for (var pi = 0; pi < FX_POOL; pi++) {
    fx_pool[pi] = { x: 0, y: 0, x2: 0, y2: 0, vx: 0, vy: 0, life: 0, max: 1, size: 1, color: '#fff', kind: 0, active: false };
  }
  // kind: 0 energy trail, 1 spark, 2 debris, 3 impact flash,
  //       4 drift smoke, 5 persistent tire streak

  function fxSpawn(x, y, vx, vy, life, size, color, kind) {
    var p = fx_pool[fx_head];
    fx_head = (fx_head + 1) % FX_POOL;
    if (p.active) fx_alive--;
    p.x = x; p.y = y; p.x2 = x; p.y2 = y; p.vx = vx; p.vy = vy;
    p.life = life; p.max = life; p.size = size; p.color = color; p.kind = kind;
    if (!p.active) { p.active = true; fx_alive++; }
    return p;
  }

  // cached colors and soft particle sprites (never built in the hot loop)
  var TRAIL_A = 'rgba(69,224,255,0.9)', TRAIL_B = 'rgba(120,180,255,0.85)';
  var SKID_COLOR = 'rgba(151,118,184,0.92)';
  var SPARK_COLORS = ['rgba(255,209,102,1)', 'rgba(255,157,0,1)', 'rgba(69,224,255,1)', 'rgba(255,255,255,1)'];
  var DEBRIS_COLORS = ['rgba(255,46,196,1)', 'rgba(255,120,80,1)', 'rgba(255,209,102,1)', 'rgba(69,224,255,0.9)'];

  function fxMakePuff(inner, middle) {
    var c = document.createElement('canvas');
    c.width = c.height = 32;
    var pc = c.getContext('2d');
    var pg = pc.createRadialGradient(16,16,1,16,16,16);
    pg.addColorStop(0, inner);
    pg.addColorStop(0.32, middle);
    pg.addColorStop(1, 'rgba(0,0,0,0)');
    pc.fillStyle = pg;
    pc.fillRect(0,0,32,32);
    return c;
  }
  var TRAIL_SPR_A = fxMakePuff('rgba(225,255,255,1)', 'rgba(69,224,255,0.62)');
  var TRAIL_SPR_B = fxMakePuff('rgba(241,232,255,0.95)', 'rgba(137,93,255,0.58)');
  var DRIFT_SMOKE_SPR = fxMakePuff('rgba(215,207,236,0.38)', 'rgba(117,93,156,0.22)');

  // pre-rendered impact flash sprite
  var FLASH_SPR = document.createElement('canvas');
  FLASH_SPR.width = FLASH_SPR.height = 64;
  (function () {
    var c = FLASH_SPR.getContext('2d');
    var g = c.createRadialGradient(32, 32, 2, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.35, 'rgba(255,210,120,0.75)');
    g.addColorStop(1, 'rgba(255,46,196,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
  })();

  var fx_trauma = 0;
  var fx_hitstopUntil = 0;
  var HITSTOP_MS = 120;

  function fxExplode(x, y) {
    fxSpawn(x, y, 0, 0, 0.28, 150, '#fff', 3); // flash
    for (var i = 0; i < 64; i++) {             // >= 50 burst
      var a = Math.random() * Math.PI * 2;
      var sp = 90 + Math.random() * 430;
      var kind = (i % 3 === 0) ? 1 : 2;
      fxSpawn(x, y, Math.cos(a) * sp, Math.sin(a) * sp,
        0.4 + Math.random() * 0.5,
        2 + Math.random() * 3,
        kind === 1 ? SPARK_COLORS[(Math.random() * 4) | 0] : DEBRIS_COLORS[(Math.random() * 4) | 0],
        kind);
    }
    fx_trauma = Math.min(1, fx_trauma + 1);        // trauma^2 -> >= 25px shake
    fx_hitstopUntil = performance.now() + HITSTOP_MS + (game.scrollSpeed / 850) * 80; // speed-proportional (max ~200ms)
  }

  function fxBurstSparks(x, y, intensity) {
    // intensity-scaled sparks: 8–24 count, size/life scale with intensity (fix 14)
    var k = intensity === undefined ? 1 : intensity;
    var count = 8 + ((16 * k) | 0);
    var ml = 0.24 + 0.16 * k;   // max life
    var ms = 1.4 + 0.8 * k;     // max size
    for (var i = 0; i < count; i++) {
      var a = Math.random() * Math.PI * 2;
      var sp = (140 + 180 * k) * (0.5 + Math.random() * 0.9);
      fxSpawn(x, y, Math.cos(a) * sp, Math.sin(a) * sp,
        0.18 + Math.random() * ml,
        1.2 + Math.random() * ms,
        SPARK_COLORS[(Math.random() * 4) | 0],
        1);
    }
  }

  // ---- bus wiring (game.bus established by S1/core; attach whenever present) ----
  // near-miss intensity is emitted before nearMiss; side-contact events use
  // it for sparks, while clear front/corner events intentionally emit none.
  var fx_busWired = false;
  var fx_lastIntensity = 1;
  var fxHandlers = {
    crash: function (e) { fxExplode(e && e.x ? e.x : game.playerX, e && e.y ? e.y : game.playerY); },
    nearMissIntensity: function (e) {
      if (e && typeof e.intensity === 'number') fx_lastIntensity = e.intensity;
    },
    nearMiss: function (e) {
      if (!e || e.contact !== 'side') return;
      fxBurstSparks(e.x || game.playerX, e.y || game.playerY, fx_lastIntensity);
    }
  };
  game.fxHandlers = fxHandlers; // contact point for physics/core if bus attaches late
  function fxWireBus() {
    if (fx_busWired || !game.bus || typeof game.bus.on !== 'function') return;
    game.bus.on('crash', fxHandlers.crash);
    game.bus.on('nearMissIntensity', fxHandlers.nearMissIntensity);
    game.bus.on('nearMiss', fxHandlers.nearMiss);
    fx_busWired = true;
  }
  fxWireBus();

  // fallback crash watcher — inert once the real bus is wired
  var fx_prevState = game.state;
  function fxWatchState() {
    var st = game.state;
    if (fx_busWired) { fx_prevState = st; return; }
    if (fx_prevState === 'PLAYING' && st === 'OVER') fxExplode(game.playerX, game.playerY);
    fx_prevState = st;
  }

  var fx_trailAcc = 0, fx_driftAcc = 0;
  var fx_lastSkidL = null, fx_lastSkidR = null;

  // Anchor a rear-wheel emission to the DRAWN (uniformly scaled) player sprite,
  // then unproject to logical space so the particle trails correctly. Without
  // this, the nonlinear projY applied to the wheel offset drifts the origin off
  // the car (far below it near the camera, mid-body toward the horizon).
  var _fxAnc = { x: 0, y: 0 };
  function fxAnchorWheel(psx, psy, ps, bx, by, cs, sn) {
    var ox = bx * cs - by * sn;
    var oy = bx * sn + by * cs;
    var y = projUnY(psy + oy * ps);
    _fxAnc.x = projUnX(psx + ox * ps, y);
    _fxAnc.y = y;
    return _fxAnc;
  }

  function fxTick(dt) {
    fxWireBus();
    fxWatchState();
    if (game.state === 'PLAYING') {
      var px = game.playerX, py = game.playerY;
      var cs = Math.cos(game.tilt), sn = Math.sin(game.tilt);
      var wheelX = vehicleAssets.rearWheelX;
      var wheelY = vehicleAssets.rearWheelY;
      var ps = projSX(py);
      var psx = projX(px, ps), psy = projY(py);

      // Effective ground speed: moving forward (negative latVelY) lengthens
      // and brightens the wake; moving back shortens and softens it.
      var groundSpeed = Math.max(120, game.scrollSpeed - game.latVelY);
      var drive = Math.max(0.18, Math.min(1.4, groundSpeed / 650));
      var back = groundSpeed * (0.32 + 0.12 * drive);
      var drift = Math.abs(game.latVel) / LAT_MAX;

      // Frame-rate-independent wheel wakes, emitted at the cached sprite's
      // actual rear tire contact points and rotated with the chassis. Once
      // sliding, the energy wake yields to continuous rubber marks + smoke.
      var wakeMix = drift > 0.28 ? 0.12 : 1;
      fx_trailAcc += dt * (12 + 18 * drive) * wakeMix;
      while (fx_trailAcc >= 1) {
        fx_trailAcc -= 1;
        for (var side = -1; side <= 1; side += 2) {
          var lx = side * wheelX;
          var _t = fxAnchorWheel(psx, psy, ps, lx, wheelY, cs, sn);
          var ex = _t.x, ey = _t.y;
          fxSpawn(ex + (Math.random() - 0.5) * 2, ey,
            (Math.random() - 0.5) * 16,
            back + (Math.random() - 0.5) * 22,
            0.18 + 0.18 * drive + Math.random() * 0.08,
            2 + 2.4 * drive,
            side < 0 ? TRAIL_A : TRAIL_B, 0);
        }
      }

      // Actual lateral speed, not key state, drives tire marks and smoke.
      // This preserves the effect through release/counter-steer while the
      // chassis is still sliding.
      if (drift > 0.28) {
        fx_driftAcc += dt * (7 + 17 * drift);
        while (fx_driftAcc >= 1) {
          fx_driftAcc -= 1;
          for (var tire = -1; tire <= 1; tire += 2) {
            var tx = tire * wheelX;
            var _k = fxAnchorWheel(psx, psy, ps, tx, wheelY, cs, sn);
            var sx = _k.x, sy = _k.y;
            var mark = fxSpawn(sx, sy,
              -game.latVel * 0.025,
              groundSpeed * 0.62,
              0.62 + 0.42 * drift,
              1.2 + 1.5 * drift,
              SKID_COLOR, 5);
            var previous = tire < 0 ? fx_lastSkidL : fx_lastSkidR;
            if (previous && previous.active && previous.kind === 5) {
              mark.x2 = previous.x;
              mark.y2 = previous.y;
            }
            if (tire < 0) fx_lastSkidL = mark;
            else fx_lastSkidR = mark;
          }

          // Smoke and occasional road sparks break up the parallel streaks.
          var outer = game.latVel > 0 ? -1 : 1;
          var ox = outer * wheelX;
          var _s = fxAnchorWheel(psx, psy, ps, ox, wheelY, cs, sn);
          var dx = _s.x, dy = _s.y;
          fxSpawn(dx, dy,
            -game.latVel * 0.16 + (Math.random() - 0.5) * 24,
            groundSpeed * 0.22 + (Math.random() - 0.5) * 20,
            0.35 + 0.28 * drift,
            7 + 7 * drift,
            '#fff', 4);
          if (drift > 0.62 && Math.random() < 0.36) {
            fxSpawn(dx, dy,
              -outer * (55 + Math.random() * 90),
              back * 0.55 + Math.random() * 55,
              0.18 + Math.random() * 0.18,
              1.2 + Math.random() * 1.6,
              SPARK_COLORS[(Math.random() * SPARK_COLORS.length) | 0], 1);
          }
        }
      } else {
        fx_driftAcc = 0;
        fx_lastSkidL = fx_lastSkidR = null;
      }
    } else {
      fx_trailAcc = 0;
      fx_driftAcc = 0;
      fx_lastSkidL = fx_lastSkidR = null;
    }

    for (var i = 0; i < FX_POOL; i++) {
      var p = fx_pool[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) { p.active = false; fx_alive--; continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 5) {
        p.x2 += p.vx * dt;
        p.y2 += p.vy * dt;
      }
      if (p.kind === 2) p.vy += 950 * dt; // debris gravity
    }
    if (fx_trauma > 0) fx_trauma = Math.max(0, fx_trauma - dt * 0.8);
    if (performance.now() >= fx_hitstopUntil) fx_hitstopUntil = 0;
    game.particleCount = fx_alive;
  }

  var fx_shake = { x: 0, y: 0, r: 0 };
  function fxShakeOffset(nowMs) {
    var t = fx_trauma * fx_trauma;
    var s = t * 30;
    fx_shake.x = (Math.sin(nowMs * 0.050) * 0.6 + Math.sin(nowMs * 0.131) * 0.4) * s;
    fx_shake.y = (Math.cos(nowMs * 0.047) * 0.6 + Math.cos(nowMs * 0.123) * 0.4) * s;
    fx_shake.r = Math.sin(nowMs * 0.061) * 0.014 * t;
    return fx_shake;
  }

  function fxDrawParticles() {
    if (fx_alive === 0) return;

    // Grounded effects first: dark tire streaks and soft non-additive smoke.
    // Particles live in logical space; project each to screen so they track
    // the perspective road and the projected player.
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalCompositeOperation = 'source-over';
    for (var i = 0; i < FX_POOL; i++) {
      var p = fx_pool[i];
      if (!p.active) continue;
      var f = p.life / p.max;
      var ps = projSX(p.y);
      var px = projX(p.x, ps), py = projY(p.y);
      if (p.kind === 5) {
        var ps2 = projSX(p.y2);
        ctx.globalAlpha = 0.78 * f;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.size * (0.72 + 0.28 * f) * ps;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(projX(p.x2, ps2), projY(p.y2));
        ctx.stroke();
      } else if (p.kind === 4) {
        var smokeR = p.size * (1.15 + (1 - f) * 0.85) * ps;
        ctx.globalAlpha = 0.72 * f;
        ctx.drawImage(DRIFT_SMOKE_SPR,
          px - smokeR, py - smokeR, smokeR * 2, smokeR * 2);
      }
    }
    ctx.restore();

    // Energy, sparks, debris and impact flash use additive light.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (var j = 0; j < FX_POOL; j++) {
      var q = fx_pool[j];
      if (!q.active || q.kind === 4 || q.kind === 5) continue;
      var qf = q.life / q.max;
      var qs = projSX(q.y);
      var qx = projX(q.x, qs), qy = projY(q.y);
      if (q.kind === 3) {
        var fs = q.size * (0.4 + 0.6 * qf) * qs;
        ctx.globalAlpha = qf * 0.9;
        ctx.drawImage(FLASH_SPR, qx - fs, qy - fs, fs * 2, fs * 2);
      } else if (q.kind === 0) {
        var trailW = q.size * (1.1 + (1 - qf) * 0.9) * qs;
        var trailH = trailW * (1.45 + (1 - qf) * 0.45);
        ctx.globalAlpha = 0.82 * qf;
        ctx.drawImage(q.color === TRAIL_A ? TRAIL_SPR_A : TRAIL_SPR_B,
          qx - trailW, qy - trailH, trailW * 2, trailH * 2);
      } else if (q.kind === 1) {
        var tx = q.x - q.vx * 0.028, ty = q.y - q.vy * 0.028;
        var ts = projSX(ty);
        ctx.globalAlpha = qf;
        ctx.strokeStyle = q.color;
        ctx.lineWidth = q.size * (0.4 + 0.6 * qf) * qs;
        ctx.beginPath();
        ctx.moveTo(qx, qy);
        ctx.lineTo(projX(tx, ts), projY(ty));
        ctx.stroke();
      } else {
        var s = q.size * (0.35 + 0.65 * qf) * qs;
        ctx.globalAlpha = qf;
        ctx.fillStyle = q.color;
        ctx.fillRect(qx - s, qy - s, s * 2, s * 2);
      }
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  // ---- integration hooks (wrap, never replace, sibling code) ----
  // hitstop: freeze physics updates ~120–200ms after a crash (speed-proportional)
  var _baseUpdate = game.update;
  game.update = function (dt) {
    if (performance.now() < fx_hitstopUntil) return;
    _baseUpdate.apply(this, arguments);
  };

  // per-frame fx + full-scene shake, then additive fx layer + vignette
  var _fxLastDraw = performance.now();
  var _baseDraw = game.draw;
  game.draw = function () {
    var nowMs = performance.now();
    fx_frameDt = Math.min((nowMs - _fxLastDraw) / 1000, 1 / 20);
    _fxLastDraw = nowMs;
    fxTick(fx_frameDt);
    var o = fxShakeOffset(nowMs);
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.rotate(o.r);
    _baseDraw.call(this);
    ctx.restore();
    fxDrawParticles();
    if (fx_ready) {
      ctx.globalAlpha = 0.32 + fx_trauma * 0.4;
      ctx.drawImage(fx_vigCnv, 0, 0, W, H);
      ctx.globalAlpha = 1;
    }
    ctx.globalCompositeOperation = 'source-over';
  };

  // live particle count — read by S9's stats() via game.particleCount / game.fxParticles()
  game.particleCount = 0;
  game.fxParticles = function () { return fx_alive; };
  game.onResize();
  game.bus = bus; // S1: attach shared event bus (.on / .emit) for physics -> fx/ui

  /* ---------------- S2: input ---------------- */
  function keyDir(code) {
    if (code === 'ArrowLeft' || code === 'KeyA') return -1;
    if (code === 'ArrowRight' || code === 'KeyD') return 1;
    return 0;
  }

  function keyDirY(code) {
    if (code === 'ArrowUp' || code === 'KeyW') return -1;   // forward (toward horizon)
    if (code === 'ArrowDown' || code === 'KeyS') return 1;  // back (toward camera)
    return 0;
  }

  window.addEventListener('keydown', function (e) {
    var d = keyDir(e.code), dy = keyDirY(e.code);
    if (d !== 0) {
      e.preventDefault();
      game.keys[e.code] = true;
      game.steerTarget = d;
    } else if (dy !== 0) {
      e.preventDefault();
      game.keys[e.code] = true;
      game.steerYTarget = dy;
    } else if (e.code === 'Space') {
      e.preventDefault();
      if (game.state === STATE.MENU) game.start();
      else if (game.state === STATE.OVER) game.start();
    } else if (e.code === 'Enter') {
      if (game.state === STATE.MENU) game.start();
      else if (game.state === STATE.OVER) game.start();
    } else if (e.code === 'KeyR') {
      if (game.state === STATE.OVER || game.state === STATE.MENU) game.start();
    }
  });

  window.addEventListener('keyup', function (e) {
    if (keyDir(e.code) !== 0 || keyDirY(e.code) !== 0) {
      delete game.keys[e.code];
      // recompute both axes from whatever keys are still held
      var dx = 0, dy = 0;
      for (var k in game.keys) {
        if (keyDir(k)) dx = keyDir(k);
        if (keyDirY(k)) dy = keyDirY(k);
      }
      game.steerTarget = dx;
      game.steerYTarget = dy;
    }
  });

  // pointer / touch drag steering
  var dragId = null;
  canvas.addEventListener('pointerdown', function (e) {
    dragId = e.pointerId;
    canvas.setPointerCapture(dragId);
    if (game.state === STATE.MENU) { game.start(); return; }
    if (game.state === STATE.OVER) { game.start(); return; }
    var _ly = projUnY(e.clientY);
    game.pointerTargetY = _ly;
    game.pointerTarget = projUnX(e.clientX, _ly);
  });
  canvas.addEventListener('pointermove', function (e) {
    if (e.pointerId === dragId && game.state === STATE.PLAYING) {
      var _ly = projUnY(e.clientY);
      game.pointerTargetY = _ly;
      game.pointerTarget = projUnX(e.clientX, _ly);
    }
  });
  canvas.addEventListener('pointerup', function (e) {
    if (e.pointerId === dragId) {
      dragId = null;
      game.pointerTarget = null;
      game.pointerTargetY = null;
    }
  });
  canvas.addEventListener('pointercancel', function (e) {
    if (e.pointerId === dragId) {
      dragId = null;
      game.pointerTarget = null;
      game.pointerTargetY = null;
    }
  });

  // clicking a start/restart state also counts (pointerdown already handles it)

  /* ---------------- S8: main loop (fixed timestep + interpolated render) ---------------- */
  var FIXED_DT = 1 / 120;   // physics tick
  var MAX_STEPS = 20;       // hard cap; the 100ms frame clamp means this never binds
  var acc = 0;
  var last = performance.now();

  // Snapshots of the previous fixed-step state, used to alpha-blend the
  // render between the last two physics states (ARCHITECTURE S8).
  var interp = {
    prevX: 0,    // player x at previous fixed step
    savX: 0,     // player x saved for restore after draw
    prevY: 0,    // player y at previous fixed step
    savY: 0      // player y saved for restore after draw
  };

  // Per-car interp state (ix/iy prev, sx/sy saved) lives on each car object,
  // so cars spawned/despawned mid-step can't misalign the blend the way a
  // parallel index-keyed array did (that caused one-frame car "teleports"
  // and NaN ghost cars).
  function snapshotPhysics() {
    interp.prevX = game.playerX;
    interp.prevY = game.playerY;
    var cars = game.cars;
    for (var i = 0; i < cars.length; i++) {
      cars[i].ix = cars[i].x;
      cars[i].iy = cars[i].y;
    }
  }

  // Write interpolated positions into the live fields draw() reads, then
  // restore the true physics state immediately after draw(). Physics-only
  // code always sees the exact fixed-step state.
  function applyInterp(alpha) {
    var cars = game.cars, i, c;
    interp.savX = game.playerX;
    interp.savY = game.playerY;
    game.playerX = interp.prevX + (game.playerX - interp.prevX) * alpha;
    game.playerY = interp.prevY + (game.playerY - interp.prevY) * alpha;
    for (i = 0; i < cars.length; i++) {
      c = cars[i];
      c.sx = c.x;
      c.sy = c.y;
      // Cars carry ix/iy from makeCar, so this is always defined; a car
      // spawned since the last snapshot has ix===x → renders at true pos.
      c.x = c.ix + (c.x - c.ix) * alpha;
      c.y = c.iy + (c.y - c.iy) * alpha;
    }
  }

  function restoreState() {
    game.playerX = interp.savX;
    game.playerY = interp.savY;
    var cars = game.cars;
    for (var i = 0; i < cars.length; i++) {
      cars[i].x = cars[i].sx;
      cars[i].y = cars[i].sy;
    }
  }

  // ---------- frame budget instrumentation (rolling ring, no per-frame alloc) ----------
  var FRAME_HIST = 180; // ~3s at 60fps
  var frameRing = new Float64Array(FRAME_HIST);
  var updRing = new Float64Array(FRAME_HIST);
  var drawRing = new Float64Array(FRAME_HIST);
  var ringHead = 0, ringCount = 0;
  var sumFrame = 0, sumUpd = 0, sumDraw = 0;

  function recordFrame(ms, u, d) {
    var h = ringHead;
    sumFrame += ms - frameRing[h];
    sumUpd += u - updRing[h];
    sumDraw += d - drawRing[h];
    frameRing[h] = ms; updRing[h] = u; drawRing[h] = d;
    ringHead = (h + 1) % FRAME_HIST;
    if (ringCount < FRAME_HIST) ringCount++;
    game.updateMs = sumUpd / ringCount; // rolling avg per-frame update cost
    game.drawMs = sumDraw / ringCount;  // rolling avg per-frame draw cost
  }

  function loop(now) {
    // rolling fps (0.5s window; contract field game.fps)
    if (game._frames === 0) game._t0 = now;
    game._frames++;
    if (now - game._t0 >= 500) {
      game.fps = Math.round(game._frames * 1000 / (now - game._t0));
      game._frames = 0;
    }

    // accumulator: clamp frame dt to 100ms, drain fixed steps
    var frameStart = performance.now();
    var frameDt = Math.min((now - last) / 1000, 0.1);
    last = now;
    acc += frameDt;

    var steps = 0;
    var tUpd = performance.now();
    while (acc >= FIXED_DT && steps < MAX_STEPS) {
      snapshotPhysics();        // remember pre-step state for interpolation
      injectTick(FIXED_DT);     // __nd.injectKey steering (debug)
      autopilotTick(FIXED_DT);  // __nd.autopilot (debug)
      game.update(FIXED_DT);    // fixed-step physics
      acc -= FIXED_DT;
      steps++;
    }
    if (steps === MAX_STEPS) acc = 0; // drop backlog on the (never-hit) cap
    var tDraw = performance.now();
    var updateMs = tDraw - tUpd;

    // interpolated render between the last two physics states
    applyInterp(acc / FIXED_DT);
    game.draw();
    restoreState();

    // frame budget stats
    var drawMs = performance.now() - tDraw;
    recordFrame(performance.now() - frameStart, updateMs, drawMs);

    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  // S8-owned debug stats: { median, p95, max, avg, frames } over the ring.
  function frameStats() {
    if (ringCount === 0) return { median: 0, p95: 0, max: 0, avg: 0, frames: 0 };
    var a = new Float64Array(ringCount);
    var j = ringHead - ringCount + FRAME_HIST * 2;
    for (var i = 0; i < ringCount; i++) a[i] = frameRing[(j + i) % FRAME_HIST];
    a.sort(); // numeric (Float64Array default)
    var m = a.length >> 1;
    var median = (a.length & 1) ? a[m] : (a[m - 1] + a[m]) / 2;
    var p95i = Math.min(a.length - 1, Math.ceil(a.length * 0.95) - 1);
    return {
      median: +median.toFixed(2),
      p95: +a[p95i].toFixed(2),
      max: +a[a.length - 1].toFixed(2),
      avg: +(sumFrame / ringCount).toFixed(2),
      frames: ringCount
    };
  }

  /* ---------------- S9: debug hook ---------------- */
  // Wall-aware autopilot (fix 7): lookahead clear-run scan (40px rows, capped at
  // scrollSpeed*1.6) with hysteresis + emergency lane bail. Debug-only — the
  // __nd.autopilot gate means it never affects human play.
  // ---- autopilot (round-2 fix): positional escape driver ----
  // Threat model is positional, not lane-ranking. Every tick: each car whose
  // y-overlap window opens within ND_ESC (or is already open) FORBIDS a
  // ±ND_HALF x-interval on the road. If the player sits inside a forbidden
  // interval, slide at max lateral rate to the nearest free x (bigger free
  // runway wins, ties go toward road center) — fully clears the band in
  // ~0.07s. Otherwise recenter toward the nearest free lane center without
  // crossing any forbidden interval. No distance-greedy lane hopping, so the
  // car never cuts across lanes whose traffic is passing the player row.
  var ND_ESC = 0.65;      // s: forbid a car's band this early before its y-window opens
  var ND_HALF = 36;       // px: forbidden half-width around a car center (max hitW ~31 + margin)
  var nd_seg = new Float64Array(24); // forbidden intervals [a,b] (reused, no per-frame alloc)
  var nd_segN = 0;
  function ndInAny(x) {
    for (var i = 0; i < nd_segN; i++) {
      if (x >= nd_seg[i * 2] && x <= nd_seg[i * 2 + 1]) return true;
    }
    return false;
  }
  function ndFreeRight(cx, maxX) {
    var x = cx + 1, guard = 0;
    while (guard++ <= nd_segN + 1) {
      var hit = false;
      for (var i = 0; i < nd_segN; i++) {
        if (x >= nd_seg[i * 2] && x <= nd_seg[i * 2 + 1]) {
          x = nd_seg[i * 2 + 1] + 1;
          hit = true;
          break;
        }
      }
      if (!hit) break;
    }
    return (x <= maxX) ? x : -1;
  }
  function ndFreeLeft(cx, minX) {
    var x = cx - 1, guard = 0;
    while (guard++ <= nd_segN + 1) {
      var hit = false;
      for (var i = 0; i < nd_segN; i++) {
        if (x >= nd_seg[i * 2] && x <= nd_seg[i * 2 + 1]) {
          x = nd_seg[i * 2] - 1;
          hit = true;
          break;
        }
      }
      if (!hit) break;
    }
    return (x >= minX) ? x : -1;
  }
  function ndCurrentLane() {
    var l = Math.round((game.playerX - game.roadL) / game.laneW - 0.5);
    if (l < 0) l = 0;
    if (l > game.lanes - 1) l = game.lanes - 1;
    return l;
  }
  function autopilotTick(dt) {
    if (!window.__nd || !window.__nd.autopilot) return;
    if (game.state !== STATE.PLAYING) return;

    var py = game.playerY;
    var S = game.scrollSpeed;
    var vLat = S * 1.3; // max lateral rate (px/s) — same cap as before
    var roadMid = game.roadL + game.roadW / 2;
    var minX = game.roadL + 20, maxX = game.roadL + game.roadW - 20;
    var cx = game.playerX;

    // forbidden intervals: every car whose overlap window opens within ND_ESC
    // (or is already open) owns a ±ND_HALF x-interval on the road; straddlers
    // on a divider forbid the road around them. scan once, into nd_seg.
    nd_segN = 0;
    var cars = game.cars, nc = cars.length;
    for (var a = 0; a < nc; a++) {
      var c = cars[a];
      // Defensive: skip any non-finite car so a stray NaN can't poison the
      // forbidden-band scratch. The former NaN-ghost source (index-keyed
      // interp writing undefined back onto mid-step-spawned cars) is fixed —
      // interp state now lives per-car — so this should never trip.
      if (!isFinite(c.x) || !isFinite(c.y)) continue;
      if (c.y > py + 60) continue; // fully past the player row
      var hitH = HITBOX_SCALE * (c.h / 2 + PH / 2);
      var Tw = (c.y - (py - hitH)) / S; // s until the y-window opens (- = open/imminent)
      // Negative Tw = imminent/already-open; skip cars whose overlap window
      // opens more than ND_ESC ahead; the y>py+60 filter above caps the
      // bottom of the scan.
      if (Tw < -ND_ESC) continue;
      if (nd_segN >= 12) break; // scratch full: impossible in practice
      nd_seg[nd_segN * 2] = c.x - ND_HALF;
      nd_seg[nd_segN * 2 + 1] = c.x + ND_HALF;
      nd_segN++;
    }

    var tgt = cx;
    if (ndInAny(cx)) {
      // inside a forbidden band: slide to the nearest free x, preferring the
      // side with the larger free runway (ties toward road center)
      var xR = ndFreeRight(cx, maxX);
      var xL = ndFreeLeft(cx, minX);
      // Runways measured from the ESCAPE point to the next obstruction (or
      // road edge) — NOT from the player x. Using the player x here flips the
      // comparison as the player crosses the band's midpoint, deadlocking the
      // car dithering at the lane center until the threat's window opens
      // (observed crash: t=8.66s, px oscillating ±4px around lane1 center).
      var nR = 0, nL = 0, rr = -1, rl = -1;
      for (var m = 0; m < nd_segN; m++) {
        var ma = nd_seg[m * 2], mb = nd_seg[m * 2 + 1];
        if (ma > xR) { if (!nR || ma < nR) nR = ma; }
        else if (mb < xL) { if (!nL || mb > nL) nL = mb; }
      }
      if (xR >= 0) rr = nR ? nR - xR : maxX - xR;
      if (xL >= 0) rl = nL ? xL - nL : xL - minX;
      if (xR < 0) tgt = xL;
      else if (xL < 0) tgt = xR;
      else if (rr !== rl) tgt = (rr > rl) ? xR : xL;
      else tgt = (cx < roadMid) ? xR : xL; // measure-zero tie: toward road center
    } else {
      // free: recenter toward the nearest free lane center, stopping just
      // short of any forbidden interval the path would cross
      var bestC = -1, bestD = Infinity;
      for (var k = 0; k < game.lanes; k++) {
        var ck = game.laneCenter(k);
        if (ndInAny(ck)) continue;
        var dk = Math.abs(ck - cx);
        if (dk < bestD) { bestD = dk; bestC = ck; }
      }
      var goal = bestC >= 0 ? bestC : cx;
      for (var q = 0; q < nd_segN; q++) {
        var a2 = nd_seg[q * 2], b2 = nd_seg[q * 2 + 1];
        if (goal > cx) {
          if (a2 > cx) { var stop = a2 - 1; if (stop < goal) goal = stop; }
        } else if (goal < cx) {
          if (b2 < cx) { var stop2 = b2 + 1; if (stop2 > goal) goal = stop2; }
        }
      }
      tgt = goal;
    }

    // decisive move: full lateral rate toward the target, snap for the tail
    var dx = tgt - cx;
    var step = vLat * dt;
    if (dx > step) cx += step;
    else if (dx < -step) cx -= step;
    else cx = tgt;
    if (cx < minX) cx = minX;
    if (cx > maxX) cx = maxX;
    game.playerX = cx;
  }

  // virtual injected keys: held briefly so a single injectKey is visible
  var injected = { left: 0, right: 0 }; // remaining seconds

  window.__nd = {
    autopilot: false,
    setAutopilot: function (on) {
      window.__nd.autopilot = !!on;
      if (window.__nd.autopilot) game.pointerTarget = null; // let autopilot drive
    },
    injectKey: function (dir) {
      var d = String(dir).toLowerCase();
      if (d === 'left' || d === 'l' || d === 'a' || d === 'ArrowLeft') {
        injected.left = 0.16;
      } else if (d === 'right' || d === 'r' || d === 'd' || d === 'ArrowRight') {
        injected.right = 0.16;
      }
      // any other value = release
      return true;
    },
    stats: function () {
      return {
        fps: game.fps,
        particles: game.particleCount || 0,
        score: game.score,
        distance: Math.floor(game.distance),
        nearMisses: game.nearMisses,
        combo: game.combo,
        state: game.state
      };
    },
    frameStats: frameStats // S8-owned: { median, p95, max, avg, frames }
  };

  // injected keys feed the same steer path
  function injectTick(dt) {
    if (game.state !== STATE.PLAYING) return;
    var active = false, d = 0;
    if (injected.left > 0) { injected.left -= dt; active = true; d = -1; }
    if (injected.right > 0) { injected.right -= dt; active = true; if (d === 0) d = 1; }
    if (active && !window.__nd.autopilot) {
      game.steer = d;
      game.pointerTarget = null;
    }
  }

  // fold the injected-key tick into the real loop via __nd only
  var _origAutopilot = autopilotTick;
  // (keep a single composed tick below)

  window.addEventListener('load', resize);
})();
