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
      if (!document.getElementById('menu').classList.contains('hidden')) return;
      game.setHudVisible(false);
      document.getElementById('menu').classList.remove('hidden');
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

  // Touch screens have no space bar, so they get a button (shown by style.css).
  document.getElementById('fire').addEventListener('click', () => {
    if (isHumanTurn()) game.fire();
  });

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
