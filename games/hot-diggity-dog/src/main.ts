// CSP-safe static shader/uniform adapters. Despite the package name, this removes Pixi's need
// for eval/new Function under a strict `script-src 'self'` policy.
import 'pixi.js/unsafe-eval';
import { Assets } from 'pixi.js';
import { ATLAS_NAMES } from './generated/atlas-keys';
import { Game } from './game/Game';
import { assetUrl } from './assets';

/** @2x art on retina, @1x elsewhere. */
const assetScale = (): 1 | 2 => (window.devicePixelRatio >= 2 ? 2 : 1);

function renderDebug(element: HTMLElement, game: Game): void {
  const stats = game.stats();
  element.dataset.state = stats.alive ? 'ok' : 'dead';
  element.textContent = [
    `${stats.fps} fps · ${stats.phase} · ${stats.mode}`,
    `rank ${stats.rank} · ${stats.bots} bots · ${stats.effects} fx on you`,
    `${stats.source} · ${stats.dogsDrawn} dogs · ${stats.pickupsDrawn}/${stats.pickups} food`,
    `fx ${stats.particlesActive} · slicks ${stats.slicks} (${stats.decalsDrawn} drawn)`,
  ].join('\n');
}

async function boot(): Promise<void> {
  const host = document.querySelector<HTMLDivElement>('#stage');
  const hudHost = document.querySelector<HTMLDivElement>('#hud');
  const shellHost = document.querySelector<HTMLDivElement>('#shell');
  const splash = document.querySelector<HTMLDivElement>('#boot-splash');
  const debug = document.querySelector<HTMLDivElement>('#debug');
  if (!host || !hudHost || !shellHost || !splash || !debug) {
    throw new Error('Boot markup is missing a mount point');
  }

  const scale = assetScale();
  for (const name of ATLAS_NAMES) {
    await Assets.load(assetUrl(`atlas/${name}@${scale}x.json`));
  }

  const game = new Game();
  await game.start(host, hudHost, shellHost, scale);
  splash.remove();

  // Developer readout: add ?debug to the address to see it.
  if (new URLSearchParams(location.search).has('debug')) {
    debug.hidden = false;
    game.renderer.app.ticker.add(() => renderDebug(debug, game));
  }

  // Exposed for browser-driven verification.
  Object.assign(window, { hdd: game });
}

boot().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  const debug = document.querySelector<HTMLDivElement>('#debug');
  if (debug) {
    debug.hidden = false;
    debug.dataset.state = 'fail';
    debug.textContent = `BOOT FAILED\n${message}`;
  }
  const splash = document.querySelector<HTMLDivElement>('#boot-splash');
  if (splash) {
    splash.dataset.state = 'fail';
    const status = splash.querySelector('small');
    if (status) status.textContent = `Could not start: ${message}`;
  }
  console.error(error);
});
