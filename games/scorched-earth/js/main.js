'use strict';
// ---- boot, input, menu ----
(() => {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const stage = document.getElementById('stage');
  let game = null;

  Render.init();

  // ---------------- roster / menu ----------------
  const roster = [];
  let humanCount = 0, botCount = 0;
  const rosterEl = document.getElementById('roster');
  const startBtn = document.getElementById('start');

  function addChip(r) {
    const chip = document.createElement('div');
    chip.className = 'chip' + (r.isBot ? ' bot' : '');
    chip.style.setProperty('--c', r.color);
    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.style.background = r.color;
    const label = document.createElement('span');
    label.textContent = r.name;
    const x = document.createElement('span');
    x.className = 'x';
    x.textContent = '×';
    x.addEventListener('click', () => {
      roster.splice(roster.indexOf(r), 1);
      if (r.isBot) botCount--; else humanCount--;
      renderRoster();
    });
    chip.append(dot, label, x);
    rosterEl.appendChild(chip);
  }

  function renderRoster() {
    rosterEl.innerHTML = '';
    roster.forEach(addChip);
    startBtn.disabled = roster.length < 2;
  }

  const colors = ['#ff5340', '#3f8cff', '#3ecf5e', '#ffb020', '#b96ee8', '#35d5cc', '#ff7ab8'];
  function pushHuman() {
    if (humanCount >= 4 || roster.length >= 7) return;
    const r = { name: 'Human ' + (humanCount + 1), isBot: false, color: colors[roster.length] };
    roster.push(r);
    humanCount++;
    renderRoster();
  }
  function pushBot() {
    if (roster.length >= 7) return;
    const r = { name: 'Bot ' + (botCount + 1), isBot: true, color: colors[roster.length] };
    roster.push(r);
    botCount++;
    renderRoster();
  }
  document.getElementById('addHuman').addEventListener('click', pushHuman);
  document.getElementById('addBot').addEventListener('click', pushBot);
  document.getElementById('start').addEventListener('click', startGame);
  document.getElementById('again').addEventListener('click', startGame);
  document.getElementById('tomenu').addEventListener('click', () => {
    if (game) game.setHudVisible(false);
    document.getElementById('resume').classList.add('hidden');
    document.getElementById('gameover').classList.add('hidden');
    document.getElementById('menu').classList.remove('hidden');
  });

  function startGame() {
    Sound.init();
    game = new Game(canvas, roster.map(r => ({ ...r })));
    window.__game = game;
    game.setHudVisible(true);
    document.getElementById('menu').classList.add('hidden');
    document.getElementById('gameover').classList.add('hidden');
  }

  // Open the menu during a match. Resume goes back to it; Start Game begins a new one.
  function openMenu() {
    if (!document.getElementById('menu').classList.contains('hidden')) return;
    game.setHudVisible(false);
    document.getElementById('resume').classList.toggle('hidden', game.phase === 'over');
    document.getElementById('menu').classList.remove('hidden');
  }
  document.getElementById('resume').addEventListener('click', () => {
    game.setHudVisible(true);
    document.getElementById('menu').classList.add('hidden');
  });

  // boot with a demo game so the menu sits over live scenery
  pushHuman();
  pushBot();
  startGame();
  game.setHudVisible(false);
  document.getElementById('menu').classList.remove('hidden');

  // ---------------- input ----------------
  const isHumanTurn = () => game && game.phase === 'aim' && !game.current.isBot;

  document.addEventListener('keydown', (e) => {
    Sound.init();
    if (game) game.keys[e.key] = true;
    const key = e.key;
    if ([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(key)) e.preventDefault();
    if (key === ' ' && isHumanTurn()) {
      e.preventDefault();
      game.fire();
    } else if (key === 'Tab' && isHumanTurn()) {
      game.cycleWeapon();
    } else if (/^[1-6]$/.test(key) && isHumanTurn()) {
      game.setWeapon(WEAPON_ORDER[+key - 1]);
    } else if ((key === 'm' || key === 'M')) {
      const muted = Sound.toggle();
      game.toast(muted ? 'SOUND OFF (M)' : 'SOUND ON (M)', 900);
    } else if (key === 'p' || key === 'P') {
      if (game) {
        game.preview = !game.preview;
        game.toast('TRAJECTORY ' + (game.preview ? 'ON' : 'OFF'), 900);
      }
    } else if (key === 'Escape') {
      openMenu();
    }
  });

  document.addEventListener('keyup', (e) => {
    if (game) game.keys[e.key] = false;
  });

  function toCanvas(e) {
    const r = canvas.getBoundingClientRect();
    const sx = (e.clientX - r.left) / r.width * Config.W;
    const sy = (e.clientY - r.top) / r.height * Config.H;
    return { x: sx, y: sy };
  }
  let dragging = false;
  canvas.addEventListener('pointerdown', (e) => {
    Sound.init();
    dragging = true;
    const pt = toCanvas(e);
    if (isHumanTurn()) game.aimByPointer(pt.x, pt.y, false);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const pt = toCanvas(e);
    if (isHumanTurn()) game.aimByPointer(pt.x, pt.y, true);
  });
  canvas.addEventListener('pointerup', (e) => {
    const pt = toCanvas(e);
    if (dragging && isHumanTurn()) game.aimByPointer(pt.x, pt.y, true);
    dragging = false;
  });
  canvas.addEventListener('pointerleave', () => { dragging = false; });

  // ---------------- touch controls (shown by style.css on touch screens) ----------------
  document.getElementById('fire').addEventListener('click', () => {
    if (isHumanTurn()) game.fire();
  });
  document.getElementById('menubtn').addEventListener('click', openMenu);

  // The stick holds down the same arrow keys a keyboard would. Push further to go faster.
  const stick = document.getElementById('stick');
  const knob = document.getElementById('knob');
  const STICK_RADIUS = 42, STICK_DEADZONE = 10;
  let stickId = null;

  function moveStick(e) {
    if (e.pointerId !== stickId) return;
    const r = stick.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2);
    let dy = e.clientY - (r.top + r.height / 2);
    const far = Math.max(1, Math.hypot(dx, dy) / STICK_RADIUS);
    dx /= far;
    dy /= far;
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    // Only the stronger direction counts, so turning the turret doesn't nudge the power.
    const sideways = Math.abs(dx) > Math.abs(dy);
    const push = Math.max(Math.abs(dx), Math.abs(dy));
    const on = push > STICK_DEADZONE;
    game.keys.ArrowLeft = on && sideways && dx < 0;
    game.keys.ArrowRight = on && sideways && dx > 0;
    game.keys.ArrowUp = on && !sideways && dy < 0;
    game.keys.ArrowDown = on && !sideways && dy > 0;
    game.aimSpeed = on ? 0.15 + 0.85 * (push - STICK_DEADZONE) / (STICK_RADIUS - STICK_DEADZONE) : 1;
  }
  function releaseStick() {
    stickId = null;
    knob.style.transform = '';
    for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) game.keys[key] = false;
    game.aimSpeed = 1;
  }
  stick.addEventListener('pointerdown', (e) => {
    if (stickId !== null) return;
    Sound.init();
    stickId = e.pointerId;
    stick.setPointerCapture(stickId);
    moveStick(e);
  });
  stick.addEventListener('pointermove', moveStick);
  stick.addEventListener('lostpointercapture', releaseStick);

  // ---------------- main loop ----------------
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (game) {
      game.update(dt);
      Render.draw(game, ctx, now / 1000);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
