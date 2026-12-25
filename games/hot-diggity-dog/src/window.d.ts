import type { Game } from './game/Game';

declare global {
  interface Window {
    /** Browser-driven verification handle, assigned by main.ts after boot. */
    hdd: Game;
  }
}

export {};
