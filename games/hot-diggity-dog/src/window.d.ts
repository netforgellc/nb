import type { Game } from './game/Game';

declare global {
  interface Window {
    /** Browser-driven verification handle, assigned by main.ts after boot. */
    hdd: Game;
  }

  interface ImportMetaEnv {
    /** Set by `tools/asset-version.ts`; absent in unit tests. */
    readonly VITE_ASSET_VERSION?: string;
  }
}

export {};
