// Runs on the home page inside the app, before the console starts. Games reach it through frame.js.
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { Preferences } from '@capacitor/preferences';
import { Share } from '@capacitor/share';
import { restore, snapshot } from './saves.js';
import { forSharing } from './links.js';
import { smoke } from './smoke.js';

const main = document.currentScript.dataset.main;

// Vibration. iPhones have none for web pages, so both phones use the app's own.
const vibrate = (pattern) => {
  const longest = Math.max(...[pattern].flat());
  if (longest > 0) Haptics.impact({ style: longest < 15 ? ImpactStyle.Light : ImpactStyle.Medium }).catch(() => {});
  return true;
};

// Sharing. Files must be written down first, because the phone's share menu only takes files it can open.
const base64 = (file) =>
  new Promise((ok, fail) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(',')[1]);
    r.onerror = () => fail(r.error);
    r.readAsDataURL(file);
  });
async function share({ title, text, url, files = [] } = {}) {
  const saved = [];
  for (const file of files) {
    const path = `share/${file.name.replace(/[^\w.-]+/g, '-')}`;
    const { uri } = await Filesystem.writeFile({ path, data: await base64(file), directory: Directory.Cache, recursive: true });
    saved.push(uri);
  }
  const link = forSharing(url, location.origin, SITE_URL);
  try {
    await Share.share({ title, text, ...(link && { url: link }), ...(saved.length && { files: saved }) });
  } catch (e) {
    if (/cancel/i.test(e?.message)) throw new DOMException('Share canceled', 'AbortError');
    throw e;
  }
}

window.nbApp = { games: GAMES_IN_APP, vibrate, share, link: (url) => forSharing(url, location.origin, SITE_URL) };
Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });

// The app already fills the screen. On iPhones the browser's own full screen would also crash it, because it moves
// the app's only view to another window. The console and its games skip it when it is missing.
for (const name of ['requestFullscreen', 'webkitRequestFullscreen', 'webkitRequestFullScreen'])
  Object.defineProperty(Element.prototype, name, { value: undefined, configurable: true });

// Saves. The phone may clear a web page's storage when space runs low, so keep a copy where it won't.
const KEY = 'saves';
const keep = async () => Preferences.set({ key: KEY, value: snapshot(localStorage) });
let soon = 0;
const keepSoon = () => {
  clearTimeout(soon);
  soon = setTimeout(() => keep().catch(console.error), 400);
};

async function start() {
  try {
    const { value } = await Preferences.get({ key: KEY });
    restore(localStorage, value);
  } catch (e) {
    console.error('Could not read the saved copy', e);
  }
  addEventListener('storage', keepSoon); // a game (in its frame) saved something
  document.addEventListener('visibilitychange', () => document.hidden && void keep().catch(console.error));
  // Android's Back button: leave the game, then the app
  if (Capacitor.getPlatform() === 'android')
    App.addListener('backButton', () => (window.__nb?.player.frame ? window.__nb.eject() : App.exitApp()));
  await import(new URL(main, location.href).href);
  if (SMOKE) await smoke({ keep, Preferences, KEY });
}
start().catch(console.error);
