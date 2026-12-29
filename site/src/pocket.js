import { GAMES, isNew } from './games.js';
import { cartWidth, restAt, stretch } from './row.js';
import { sfx, isMuted, toggleMute } from './sound.js';
import { Crt } from './crt.js';
import { Player, wait, calm, isDusty, markClean } from './player.js';
/** Scale the game to its box. In the handheld it's always 1024x768; full screen takes any shape. */
function fitScreen(box, crtEl) {
  const f = () => {
    const w = box.clientWidth,
      h = box.clientHeight,
      full = document.body.classList.contains('full'),
      // Games get at least 640x600 to lay out their menus, then shrink to fit small phones.
      // `fill` games are made for small screens, so they get the real size.
      fill = document.body.classList.contains('fill'),
      scale = fill ? 1 : full ? Math.min(1, w / 640, h / 600) : w / 1024;
    crtEl.style.width = (full ? w / scale : 1024) + 'px';
    crtEl.style.height = (full ? h / scale : 768) + 'px';
    crtEl.style.transform = `scale(${scale})`;
  };
  new ResizeObserver(f).observe(box);
  f();
}
function face(g) {
  return `<span class="art"><img src="art/${g.slug}.svg" alt="" draggable="false"></span><span class="nm">${g.name.join('<br>')}</span>`;
}
const colors = (g) => `--bg:${g.bg};--glow:${g.glow};--shell:${g.shell}`;
/** The power-on sequence. Resolves false when the cartridge is dirty. */
async function bootSequence({ crt, player, game, dirty, sfx, wait }) {
  sfx.power();
  crt.set('warm', game);
  await wait(330);
  if (dirty) {
    crt.set('garbage');
    sfx.bad();
    return false;
  }
  const loaded = player.load(game);
  crt.set('static');
  sfx.static();
  await wait(300);
  crt.set('boot');
  sfx.chime();
  await Promise.all([wait(1500), Promise.race([loaded, wait(9000)])]);
  crt.set('static');
  sfx.static(0.12);
  await wait(110);
  crt.set('clear');
  player.focus();
  return true;
}
const $ = (s) => document.querySelector(s),
  dev = $('#dev'),
  crtEl = $('#crt');
// circuit board seen through the plastic
{
  let s = '',
    r = 7;
  const n = () => (r = (r * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 70; i++) {
    let x = n() * 1200,
      y = n() * 560,
      d = `M${x | 0} ${y | 0}`;
    for (let k = 0; k < 3; k++) {
      const l = 30 + n() * 110;
      if (k % 2) {
        x += l * 0.4;
        y += l * 0.4;
      } else if (n() > 0.5) x += l;
      else y += l;
      d += `L${x | 0} ${y | 0}`;
    }
    s += `<path d="${d}" fill="none" stroke="#f0d67a" stroke-width="3"/><circle cx="${x | 0}" cy="${y | 0}" r="6" fill="#f0d67a"/>`;
  }
  for (const [x, y, w, h] of [
    [40, 420, 120, 70],
    [1030, 70, 110, 80],
    [70, 60, 70, 60],
    [1000, 440, 150, 46],
  ])
    s += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4" fill="#111"/>`;
  $('.pcb').style.backgroundImage =
    `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 560"><g opacity=".26"><rect width="1200" height="560" fill="#0f4a35"/>${s}</g></svg>`)}")`;
}
const crt = new Crt($('#crt canvas'));
fitScreen($('#scr'), crtEl);
crt.set('off');
(function loop(n) {
  crt.draw(n);
  requestAnimationFrame(loop);
})(performance.now());

const held = new Set(),
  dp = $('#dpad');
function show(b, down) {
  down ? held.add(b) : held.delete(b);
  document.querySelectorAll(`[data-b="${b}"]`).forEach((e) => e.classList.toggle('dn', down));
  dp.style.transform = `perspective(300px) rotateX(${(held.has('up') - held.has('down')) * 13}deg) rotateY(${(held.has('right') - held.has('left')) * 13}deg)`;
}
const player = new Player(crtEl, show);
const press = (b, d) => {
  if (held.has(b) === d) return;
  show(b, d);
  if (d) navigator.vibrate?.(8);
  player.press(b, d);
};
for (const el of document.querySelectorAll('[data-b]')) {
  const b = el.dataset.b;
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    if (!player.frame) sfx.button();
    press(b, true);
  });
  for (const t of ['pointerup', 'pointercancel'])
    el.addEventListener(t, () => {
      press(b, false);
      player.focus();
    });
}
{
  let id = null;
  const dirs = ['up', 'down', 'left', 'right'];
  const at = (e) => {
    const r = dp.getBoundingClientRect(),
      x = ((e.clientX - r.left) / r.width) * 2 - 1,
      y = ((e.clientY - r.top) / r.height) * 2 - 1,
      on = Math.hypot(x, y) > 0.2,
      a = Math.abs(x),
      b = Math.abs(y);
    press('left', on && x < 0 && a > b * 0.45);
    press('right', on && x > 0 && a > b * 0.45);
    press('up', on && y < 0 && b > a * 0.45);
    press('down', on && y > 0 && b > a * 0.45);
  };
  dp.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    id = e.pointerId;
    dp.setPointerCapture(id);
    if (!player.frame) sfx.button();
    at(e);
  });
  dp.addEventListener('pointermove', (e) => {
    if (e.pointerId === id) at(e);
  });
  for (const t of ['pointerup', 'pointercancel'])
    dp.addEventListener(t, () => {
      id = null;
      dirs.forEach((d) => press(d, false));
      player.focus();
    });
}

let current = null,
  busy = false;
const cap = (
  s = matchMedia('(pointer: coarse)').matches
    ? 'Drag a cartridge into the top, or tap it'
    : 'Drag a cartridge into the top, click it, or press its number',
) => {
  $('#cap').textContent = s;
};
const carts = GAMES.map((g) => {
  const a = document.createElement('a');
  a.className = 'cart' + (isDusty(g) ? ' dusty' : '');
  a.href = `/${g.slug}/`;
  a.style.cssText = colors(g);
  a.setAttribute('aria-label', `${g.name.join(' ')}. ${isNew(g) ? 'New. ' : ''}${g.tag}`);
  a.innerHTML = `<span class="face">${face(g)}</span>${isNew(g) ? '<b class="new">New</b>' : ''}`;
  a.draggable = false;
  $('#carts').append(a);
  const o = { a, g, x: 0, y: 0, r: 0, dirty: isDusty(g) };
  wire(o);
  return o;
});
/** Shrink titles that are too long for their label. Everything scales with the cartridge, so once is enough. */
function fitTitles() {
  for (const { a } of carts) {
    const nm = a.querySelector('.nm'),
      text = document.createRange();
    nm.style.removeProperty('--fit');
    text.selectNodeContents(nm);
    const room = nm.clientWidth - 2 * parseFloat(getComputedStyle(nm).paddingLeft),
      wide = text.getBoundingClientRect().width;
    if (wide > room) nm.style.setProperty('--fit', ((room / wide) * 0.98).toFixed(3));
  }
}
fitTitles();
document.fonts.ready.then(fitTitles); // the real font is wider than the stand-in
// ---------- the sliding row ----------
const strip = $('#carts');
const row = { x: 0, max: 0, step: 1, run: 0 };
/** Slide the row. A cartridge sitting in the slot stays where it is. */
function slide(x) {
  row.x = x;
  strip.style.transform = `translateX(${-stretch(x, row.max)}px)`;
  if (current && !busy) {
    Object.assign(current, slot(current, SEATED(current)));
    put(current);
  }
}
function halt() {
  cancelAnimationFrame(row.run);
  row.run = 0;
}
/** Glide to `x`. */
function glide(x, ms = 320) {
  halt();
  if (calm.matches || Math.abs(x - row.x) < 1) return void slide(x);
  const from = row.x,
    t0 = performance.now();
  row.run = requestAnimationFrame(function step(n) {
    const k = Math.max(0, Math.min(1, (n - t0) / ms));
    row.run = k < 1 ? requestAnimationFrame(step) : 0;
    slide(from + (x - from) * (1 - (1 - k) ** 3));
  });
}
/** Bring a cartridge fully into view. */
function reveal(o) {
  const left = o.a.offsetLeft - strip.offsetLeft - parseFloat(getComputedStyle(strip).paddingLeft),
    end = o.a.offsetLeft + o.a.offsetWidth + 12 - innerWidth;
  if (left < row.x) glide(Math.min(left, row.max));
  else if (end > row.x) glide(Math.min(row.max, Math.ceil(end / row.step) * row.step));
}
/** Size the cartridges for this window, and see how far the row can slide. */
function fitRow() {
  halt();
  const { style } = document.body;
  style.removeProperty('--cw');
  const css = getComputedStyle(strip),
    gap = parseFloat(css.columnGap),
    pad = parseFloat(css.paddingLeft);
  const wide = cartWidth(carts[0].a.offsetWidth, gap, innerWidth - pad, carts.length);
  if (Math.abs(wide - carts[0].a.offsetWidth) > 0.5) style.setProperty('--cw', `${wide}px`);
  // Not offsetWidth, which is rounded: over 20 cartridges that adds up
  row.step = parseFloat(getComputedStyle(carts[0].a).width) + gap;
  row.max = Math.max(0, carts.length * row.step - gap + 2 * pad - innerWidth);
  strip.classList.toggle('slides', row.max > 0);
  slide(restAt(row.x, row.step, row.max));
}
const put = (o) => {
  o.a.style.transform = `translate(${o.x}px,${o.y}px) rotate(${o.r}deg)`;
};
const base = (o) => {
  const r = $('#carts').getBoundingClientRect();
  return { x: r.left + o.a.offsetLeft - $('#carts').offsetLeft, y: r.top };
};
const slot = (o, dy = 0) => {
  const d = dev.getBoundingClientRect(),
    b = base(o);
  return {
    x: d.left + d.width / 2 - o.a.offsetWidth / 2 - b.x,
    y: d.top - o.a.offsetHeight - 14 - b.y + dy,
  };
};
const SEATED = (o) => o.a.offsetHeight * 0.62;
function move(o, to, ms, e = 'io') {
  const f = { x: o.x, y: o.y, r: o.r },
    t0 = performance.now();
  if (calm.matches) ms = 1;
  const E = {
    io: (k) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2),
    in: (k) => k * k,
    out: (k) => 1 - (1 - k) ** 3,
  }[e];
  return new Promise((done) => {
    (function step(n) {
      const k = Math.max(0, Math.min(1, (n - t0) / ms));
      for (const a of ['x', 'y', 'r']) o[a] = f[a] + ((to[a] ?? f[a]) - f[a]) * E(k);
      put(o);
      k < 1 ? requestAnimationFrame(step) : done();
    })(t0);
  });
}
async function bump() {
  navigator.vibrate?.(30);
  dev.style.transform = 'translateY(6px)';
  await wait(80);
  dev.style.transform = '';
}
async function seat(o) {
  await move(
    o,
    { ...slot(o), r: 0 },
    Math.hypot(slot(o).x - o.x, slot(o).y - o.y) > 90 ? 420 : 130,
  );
  o.a.classList.remove('held');
  o.a.classList.add('in');
  sfx.slide();
  await move(o, slot(o, SEATED(o) - 12), 240, 'out');
  await move(o, slot(o, SEATED(o)), 80, 'in');
  sfx.clunk();
  bump();
}
async function unseat(o) {
  sfx.clunk();
  await move(o, slot(o, SEATED(o) + 5), 70);
  sfx.slide();
  await move(o, slot(o, -8), 230, 'out');
  o.a.classList.remove('in');
}
// Once a game is on, the whole rig slides up and grows to fill the window.
async function zoom(on) {
  const rig = $('#rig');
  if (!on) {
    if (!document.body.classList.contains('play')) return;
    regrow(() => document.body.classList.remove('play'));
    rig.style.transform = '';
    return wait(calm.matches ? 0 : 570);
  }
  regrow(() => document.body.classList.add('play'));
  const o = current,
    peek = o.a.offsetHeight - SEATED(o) - 14 + 4,
    top = dev.offsetTop,
    h = dev.offsetHeight + peek + 44,
    // The phone app draws behind the camera notch, so start below it. 0 on the website.
    notch = parseFloat(getComputedStyle(document.body).getPropertyValue('--notch')) || 0;
  const k = Math.max(1, Math.min((innerHeight - notch - 8) / h, (innerWidth - 12) / dev.offsetWidth));
  $('#full').disabled = false;
  rig.style.transform = `translateY(${8 + notch + peek * k - top * k}px) scale(${k})`;
}
/** Make a change that resizes the screen, and let it grow or shrink into place. */
function regrow(change) {
  const lens = $('.lens'),
    was = lens.offsetWidth;
  change();
  const now = lens.offsetWidth;
  grown?.cancel();
  if (was !== now && !calm.matches) {
    // Started after this frame's measurements, which need the final size
    queueMicrotask(() => {
      grown = lens.animate([{ width: `${was}px` }, { width: `${now}px` }], { duration: 550, easing: 'cubic-bezier(0.3, 0.8, 0.3, 1)' });
    });
  }
}
let grown = null;
async function run(o) {
  document.body.classList.add('on');
  cap(o.g.help.map((h) => h.join(': ')).join('   ·   '));
  const ok = await bootSequence({ crt, player, game: o.g, dirty: o.dirty, sfx, wait });
  if (!ok) {
    $('#fix').hidden = false;
    $('#blow').focus({ preventScroll: true });
  } else if (o.g.fill) {
    document.body.classList.add('fill');
    setFull(true);
  } else zoom(true);
}
async function off() {
  setFull(false);
  document.body.classList.remove('fill');
  $('#full').disabled = true;
  zoom(false);
  $('#fix').hidden = true;
  player.unload();
  document.body.classList.remove('on');
  sfx.off();
  crt.set('collapse');
  await wait(300);
  crt.set('off');
}
async function ejectNow(home = true) {
  const o = current;
  if (!o) return;
  setFull(false);
  const z = zoom(false);
  await off();
  await z;
  await unseat(o);
  current = null;
  if (home) {
    await move(o, { x: 0, y: 0, r: 0 }, 380);
    sfx.drop();
  }
}
const guard =
  (f) =>
  async (...a) => {
    if (busy) return;
    busy = true;
    try {
      await f(...a);
    } finally {
      busy = false;
    }
  };
const insert = guard(async (o) => {
  if (o === current) return;
  if (current) await ejectNow();
  halt();
  slide(Math.max(0, Math.min(row.max, row.x)));
  current = o;
  reveal(o);
  if (row.run) await wait(330);
  sfx.lift();
  document.body.style.setProperty('--mat', o.g.desk);
  document.body.style.setProperty('--dev', o.g.handheld);
  history.replaceState(null, '', '#' + o.g.slug);
  await seat(o);
  await wait(120);
  await run(o);
});
const eject = guard(async () => {
  history.replaceState(null, '', location.pathname + location.search);
  await ejectNow();
  cap();
});
const blow = guard(async () => {
  const o = current;
  await off();
  await unseat(o);
  await move(o, { y: o.y - 14, r: -9 }, 200);
  sfx.blow();
  navigator.vibrate?.([20, 40, 60]);
  const r = o.a.getBoundingClientRect();
  for (let i = 0; i < 46; i++) {
    const m = document.createElement('i');
    m.className = 'mote';
    m.style.left = r.left + Math.random() * r.width + 'px';
    m.style.top = r.bottom - 8 + 'px';
    document.body.append(m);
    m.animate(
      [
        { opacity: 1 },
        {
          opacity: 0,
          transform: `translate(${80 + Math.random() * 260}px,${(Math.random() - 0.4) * 170}px) scale(${Math.random() * 1.6})`,
        },
      ],
      { duration: 600 + Math.random() * 600, easing: 'cubic-bezier(.1,.7,.3,1)' },
    ).finished.then(() => m.remove());
  }
  o.a.classList.remove('dusty');
  o.dirty = false;
  markClean(o.g);
  await wait(750);
  await seat(o);
  await run(o);
});
function wire(o) {
  let d = null;
  const { a } = o;
  a.addEventListener('click', (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    if (e.detail === 0) insert(o);
  });
  a.addEventListener('pointerdown', (e) => {
    if (busy || e.button || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (o === current) return void eject();
    a.setPointerCapture(e.pointerId);
    d = { x: e.clientX, y: e.clientY, lx: e.clientX, moved: false, near: false };
    if (swipe) d = null; // this touch slides the row, or another finger already does
  });
  a.addEventListener('pointermove', (e) => {
    if (!d) return;
    const x = e.clientX - d.x,
      y = e.clientY - d.y;
    if (!d.moved && Math.hypot(x, y) < 7) return;
    // Sideways slides the row. Up or down picks the cartridge up.
    if (!d.moved && row.max && Math.abs(x) > Math.abs(y)) {
      startSwipe(e, d.x);
      d = null;
      return;
    }
    if (!d.moved) {
      d.moved = true;
      a.classList.add('held');
      sfx.lift();
    }
    const s = slot(o),
      near = !current && Math.abs(x - s.x) < 70 && y > s.y - 45;
    if (near !== d.near) {
      d.near = near;
      sfx.tick();
      cap(near ? 'Let go to push it in' : 'Line it up with the slot');
    }
    if (near) Object.assign(o, s, { r: 0 });
    else
      Object.assign(o, {
        x,
        y,
        r: Math.max(-16, Math.min(16, o.r * 0.8 + (e.clientX - d.lx) * 0.5)),
      });
    d.lx = e.clientX;
    put(o);
  });
  const up = async () => {
    if (!d) return;
    const { moved, near } = d;
    d = null;
    if (!moved || near) return insert(o);
    a.classList.remove('held');
    cap();
    await move(o, { x: 0, y: 0, r: 0 }, 300);
    sfx.drop();
  };
  a.addEventListener('pointerup', up);
  a.addEventListener('pointercancel', up);
  a.addEventListener('pointerenter', () => {
    if (!busy && !d && o !== current) {
      sfx.tick();
      if (!current) cap(o.g.tag);
    }
  });
  a.addEventListener('pointerleave', () => {
    if (!busy && !d && !current) cap();
  });
}
// Swiping. It starts on a cartridge (see wire) or anywhere else along the row.
let swipe = null;
function startSwipe(e, x0 = e.clientX) {
  halt();
  strip.setPointerCapture(e.pointerId);
  swipe = { id: e.pointerId, from: row.x + x0, x: e.clientX, t: e.timeStamp, v: 0 };
  slide(swipe.from - e.clientX);
}
strip.addEventListener(
  'pointerdown',
  (e) => {
    seen();
    if (busy || !row.max || swipe) return;
    // Touching a row that is still moving catches it. It should not insert whatever was under the finger.
    if (row.run || e.target === strip) startSwipe(e);
  },
  true,
);
strip.addEventListener('pointermove', (e) => {
  if (e.pointerId !== swipe?.id) return;
  const ms = Math.max(1, e.timeStamp - swipe.t);
  swipe.v = swipe.v * 0.4 + ((swipe.x - e.clientX) / ms) * 0.6;
  Object.assign(swipe, { x: e.clientX, t: e.timeStamp });
  slide(swipe.from - e.clientX);
});
for (const t of ['pointerup', 'pointercancel'])
  strip.addEventListener(t, (e) => {
    if (e.pointerId !== swipe?.id) return;
    // A finger that stopped before letting go does not throw the row
    const v = e.timeStamp - swipe.t > 80 ? 0 : swipe.v;
    swipe = null;
    glide(restAt(row.x + v * 260, row.step, row.max), 260 + Math.min(340, Math.abs(v) * 200));
  });
let wheeled = 0;
strip.addEventListener(
  'wheel',
  (e) => {
    if (busy || !row.max) return;
    e.preventDefault();
    seen();
    halt();
    slide(Math.max(0, Math.min(row.max, row.x + (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY))));
    clearTimeout(wheeled);
    wheeled = setTimeout(() => !busy && glide(restAt(row.x, row.step, row.max)), 160);
  },
  { passive: false },
);
// Tab moves along the cartridges. Browsers also scroll the page to what has focus, so put that back.
strip.addEventListener('focusin', (e) => {
  const o = carts.find((c) => c.a === e.target);
  if (!o || busy || swipe || !o.a.matches(':focus-visible')) return;
  document.documentElement.scrollLeft = document.body.scrollLeft = 0;
  reveal(o);
});
/** The first visit gets a small nudge, to show that the row slides. */
let hint = 0;
function seen() {
  clearTimeout(hint);
  try {
    localStorage.setItem('nb-row', '1');
  } catch {}
}
function nudge() {
  try {
    if (localStorage.getItem('nb-row')) return;
  } catch {}
  if (!row.max || calm.matches) return;
  hint = setTimeout(async () => {
    if (busy || current) return;
    glide(Math.min(row.max, row.step * 0.55), 420);
    await wait(520);
    if (!busy && !swipe && row.x) glide(0, 480);
    seen();
  }, 1100);
}
player.onExit = eject;
$('#eject').onclick = eject;
$('#blow').onclick = blow;
const label = () => {
  $('#mute').textContent = isMuted() ? 'Sound off' : 'Sound on';
};
label();
$('#mute').onclick = () => {
  toggleMute();
  label();
  player.focus();
};
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const o = carts[+e.key - 1];
  if (o) {
    e.preventDefault();
    seen();
    insert(o);
  }
});
/** Put the seated cartridge and the zoom right after the window changes size. */
function relayout() {
  if (!busy && !document.body.classList.contains('full')) fitRow();
  if (!current || busy || document.body.classList.contains('full')) return;
  const p = document.body.classList.contains('play'),
    rig = $('#rig');
  rig.style.transition = 'none';
  rig.style.transform = '';
  Object.assign(current, slot(current, SEATED(current)));
  put(current);
  if (p) zoom(true);
  rig.offsetWidth;
  rig.style.transition = '';
}
addEventListener('resize', relayout);

/**
 * Full screen: the game fills the window and only an exit button stays on top (pocket.css).
 * The browser's own full screen is a bonus on top, because iPhones may not offer it to web pages.
 */
function setFull(on) {
  if (document.body.classList.contains('full') === on) return;
  document.body.classList.toggle('full', on);
  $('#full').textContent = on ? '✕' : 'Full screen';
  $('#full').setAttribute('aria-label', on ? 'Exit full screen' : 'Full screen');
  if (on) document.documentElement.requestFullscreen?.().catch(() => {});
  else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  relayout();
}
$('#full').onclick = () => {
  setFull(!document.body.classList.contains('full'));
  player.focus();
};
// Esc or a swipe leaves the browser's full screen without touching our button.
document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement && !document.body.classList.contains('fill')) setFull(false);
});
cap();
fitRow();
// Handy in the browser's dev tools: __nb.insert(0) plays the first cartridge.
window.__nb = { insert: (i) => insert(carts[i]), crt, player, blow, eject };
const link = carts.find((o) => '#' + o.g.slug === location.hash);
if (link) insert(link);
else nudge();
