import type { ModeId } from '../config/modes';
import { MODES } from '../config/modes';
import type { SkinId } from '../config/skins';
import { SKINS, SKIN_IDS } from '../config/skins';
import type { SettingsStore, UserSettings } from './settings';
import { sanitizeName } from './settings';
import { formatScore } from './store';
import { assetUrl } from '../assets';

export interface RoundSummary {
  title: string;
  score: number;
  bestLength: number;
  tier: number;
  totalEaten: number;
  rank: number;
}

export interface MenuActions {
  play(mode: ModeId): void;
  resume(): void;
  restart(): void;
  mainMenu(): void;
}

type Screen = 'main' | 'settings' | 'cosmetics' | 'pause' | 'gameOver' | 'countdown' | 'hidden';

/**
 * Application shell: main menu, mode selection, settings, cosmetics, pause, countdown, and
 * game over.
 *
 * One DOM tree with hidden screens rather than re-creating dialogs on every transition. Focus is
 * moved to the active screen's first control, so keyboard users never land behind a modal.
 */
export class Menus {
  private readonly screens: Record<Exclude<Screen, 'hidden'>, HTMLElement>;
  private screen: Screen = 'main';
  private selectedMode: ModeId = 'solo';
  private returnScreen: 'main' | 'pause' = 'main';

  private readonly nameInput: HTMLInputElement;
  private readonly playButton: HTMLButtonElement;
  private readonly countdown: HTMLElement;
  private readonly summaryTitle: HTMLElement;
  private readonly summaryScore: HTMLElement;
  private readonly summaryStats: HTMLElement;
  private readonly previewBody: HTMLElement;
  private readonly previewHead: HTMLImageElement;
  private readonly soundButton: HTMLElement;
  private readonly cosmeticsGrid: HTMLElement;
  private readonly settingsStore: SettingsStore;

  constructor(
    private readonly host: HTMLElement,
    settingsStore: SettingsStore,
    private readonly actions: MenuActions,
  ) {
    this.settingsStore = settingsStore;
    host.innerHTML = TEMPLATE;

    this.screens = {
      main: this.requireScreen('main'),
      settings: this.requireScreen('settings'),
      cosmetics: this.requireScreen('cosmetics'),
      pause: this.requireScreen('pause'),
      gameOver: this.requireScreen('gameOver'),
      countdown: this.requireScreen('countdown'),
    };

    this.nameInput = this.require<HTMLInputElement>('[data-menu="name"]');
    this.playButton = this.require<HTMLButtonElement>('[data-action="play"]');
    this.countdown = this.require('[data-menu="countdown-value"]');
    this.summaryTitle = this.require('[data-menu="summary-title"]');
    this.summaryScore = this.require('[data-menu="summary-score"]');
    this.summaryStats = this.require('[data-menu="summary-stats"]');
    this.previewBody = this.require('[data-menu="preview-body"]');
    this.previewHead = this.require<HTMLImageElement>('[data-menu="preview-head"]');
    this.soundButton = this.require('[data-action="toggleSound"]');
    this.cosmeticsGrid = this.require('[data-menu="skins"]');

    this.buildSkins();
    this.bindActions();
    this.settingsStore.subscribe((settings) => this.renderSettings(settings));
    this.showMain();
  }

  private require<T extends Element = HTMLElement>(selector: string): T {
    const element = this.host.querySelector<T>(selector);
    if (element === null) throw new Error(`Menu template is missing ${selector}`);
    return element;
  }

  private requireScreen(name: Exclude<Screen, 'hidden'>): HTMLElement {
    return this.require(`[data-screen="${name}"]`);
  }

  private bindActions(): void {
    this.host.addEventListener('click', (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const button = target.closest<HTMLElement>('[data-action]');
      if (button === null) return;

      switch (button.dataset.action) {
        case 'play':
          this.commitName();
          this.actions.play(this.selectedMode);
          break;
        case 'mode': {
          const mode = button.dataset.mode;
          if (mode === 'solo' || mode === 'timeAttack') this.selectMode(mode);
          break;
        }
        case 'settings':
          this.returnScreen = this.screen === 'pause' ? 'pause' : 'main';
          this.show('settings');
          break;
        case 'cosmetics':
          this.show('cosmetics');
          break;
        case 'back':
          this.show(this.returnScreen);
          break;
        case 'resume':
          this.actions.resume();
          break;
        case 'restart':
          this.actions.restart();
          break;
        case 'mainMenu':
          this.actions.mainMenu();
          break;
        case 'toggleSound':
          this.settingsStore.update({ sfxEnabled: !this.settingsStore.value.sfxEnabled });
          break;
        case 'skin': {
          const skin = button.dataset.skin;
          if (skin !== undefined && Object.hasOwn(SKINS, skin)) {
            this.settingsStore.update({ skinId: skin as SkinId });
          }
          break;
        }
      }
    });

    this.nameInput.addEventListener('change', () => this.commitName());

    for (const input of this.host.querySelectorAll<HTMLInputElement>('[data-setting]')) {
      input.addEventListener('input', () => this.commitSetting(input));
      input.addEventListener('change', () => this.commitSetting(input));
    }
  }

  private commitName(): void {
    const playerName = sanitizeName(this.nameInput.value);
    this.nameInput.value = playerName;
    this.settingsStore.update({ playerName });
  }

  private commitSetting(input: HTMLInputElement): void {
    const key = input.dataset.setting;
    if (key === undefined) return;

    let patch: Partial<UserSettings> = {};
    switch (key) {
      case 'masterVolume':
      case 'sfxVolume':
      case 'musicVolume':
      case 'hudScale':
      case 'inputSensitivity':
        patch = { [key]: Number(input.value) };
        break;
      case 'sfxEnabled':
      case 'reduceMotion':
      case 'highContrast':
      case 'invertVertical':
      case 'holdMouse':
        patch = { [key]: input.checked };
        break;
      case 'handedness':
        if (input.value === 'left' || input.value === 'right') patch = { handedness: input.value };
        break;
    }
    this.settingsStore.update(patch);
  }

  private buildSkins(): void {
    const fragment = document.createDocumentFragment();
    for (const skinId of SKIN_IDS) {
      const skin = SKINS[skinId];
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'skin-card';
      button.dataset.action = 'skin';
      button.dataset.skin = skin.id;
      button.innerHTML =
        '<span class="skin-swatch"><img alt="" /></span><strong></strong><span>Use skin</span>';
      const swatch = button.querySelector<HTMLElement>('.skin-swatch');
      const portrait = button.querySelector('img');
      const name = button.querySelector('strong');
      if (swatch !== null) swatch.style.backgroundImage = textureCss(skin.stripKey);
      if (portrait !== null) portrait.src = assetUrl(`textures/${skin.portraitKey}@2x.png`);
      if (name !== null) name.textContent = skin.name;
      fragment.appendChild(button);
    }
    this.cosmeticsGrid.appendChild(fragment);
  }

  private renderSettings(settings: Readonly<UserSettings>): void {
    if (this.nameInput.value !== settings.playerName) this.nameInput.value = settings.playerName;

    for (const input of this.host.querySelectorAll<HTMLInputElement>('[data-setting]')) {
      const key = input.dataset.setting;
      if (key === undefined) continue;
      const value = settings[key as keyof UserSettings];
      if (input.type === 'checkbox') input.checked = value === true;
      else if (input.type === 'radio') input.checked = input.value === value;
      else if (typeof value === 'number') input.value = String(value);
    }

    for (const card of this.cosmeticsGrid.querySelectorAll<HTMLElement>('[data-skin]')) {
      const selected = card.dataset.skin === settings.skinId;
      card.dataset.selected = selected ? 'true' : 'false';
      card.setAttribute('aria-pressed', String(selected));
    }

    this.soundButton.textContent = `Sound effects: ${settings.sfxEnabled ? 'on' : 'off'}`;

    const skin = SKINS[settings.skinId];
    this.previewBody.style.backgroundImage = textureCss(skin.stripKey);
    this.previewHead.src = assetUrl(`textures/${skin.portraitKey}@2x.png`);
  }

  private selectMode(mode: ModeId): void {
    this.selectedMode = mode;
    for (const card of this.host.querySelectorAll<HTMLElement>('[data-mode]')) {
      const selected = card.dataset.mode === mode;
      card.dataset.selected = selected ? 'true' : 'false';
      card.setAttribute('aria-pressed', String(selected));
    }
    this.playButton.textContent = `Play ${MODES[mode].name}`;
  }

  showMain(): void {
    this.returnScreen = 'main';
    this.selectMode(this.selectedMode);
    this.show('main');
  }

  showPause(): void {
    this.returnScreen = 'pause';
    this.show('pause');
  }
  showGameOver(summary: RoundSummary): void {
    this.summaryTitle.textContent = summary.title;
    this.summaryScore.textContent = formatScore(summary.score);
    this.summaryStats.textContent = `Rank ${summary.rank || '—'} · longest ${summary.bestLength} · tier ${summary.tier} · ${summary.totalEaten} eaten`;
    this.show('gameOver');
  }

  showCountdown(value: string): void {
    this.countdown.textContent = value;
    this.show('countdown', false);
  }

  hide(): void {
    this.show('hidden', false);
  }

  private show(screen: Screen, focus = true): void {
    this.screen = screen;
    this.host.hidden = screen === 'hidden';
    for (const [name, element] of Object.entries(this.screens)) {
      element.hidden = name !== screen;
    }
    this.host.dataset.screen = screen;

    if (focus && screen !== 'hidden') {
      const active = this.screens[screen];
      window.setTimeout(() => active.querySelector<HTMLElement>('button, input')?.focus(), 0);
    }
  }
}

function textureCss(key: string): string {
  return `url('${assetUrl(`textures/${key}@2x.png`)}')`;
}

const TEMPLATE = `
<section class="menu-screen menu-main" data-screen="main" aria-labelledby="game-title">
  <h1 id="game-title" class="sr-only">Hot Diggity Dog</h1>
  <div class="menu-main-copy">
    <img class="menu-logo" src="${assetUrl('textures/ui_logo@2x.png')}" alt="Hot Diggity Dog" />
    <p class="menu-kicker">Eat. Grow. Outrun the pack.</p>
    <label class="name-field"><span>Dog name</span><input data-menu="name" maxlength="18" autocomplete="nickname" /></label>

    <div class="mode-picker" aria-label="Game mode">
      <button type="button" class="mode-card" data-action="mode" data-mode="solo" data-selected="true">
        <span class="mode-card-number">∞</span><strong>Solo Romp</strong><small>Endless · 25 rivals</small>
      </button>
      <button type="button" class="mode-card" data-action="mode" data-mode="timeAttack">
        <span class="mode-card-number">3:00</span><strong>Time Attack</strong><small>Dense food · score rush</small>
      </button>
    </div>

    <button type="button" class="menu-button menu-button--primary" data-action="play">Play Solo Romp</button>
    <div class="menu-actions">
      <button type="button" class="menu-button menu-button--quiet" data-action="cosmetics">Dress the dog</button>
      <button type="button" class="menu-button menu-button--quiet" data-action="settings">Settings</button>
    </div>
  </div>

  <div class="dog-preview" aria-hidden="true">
    <div class="dog-preview-track"></div>
    <div class="dog-preview-body" data-menu="preview-body"></div>
    <img class="dog-preview-head" data-menu="preview-head" alt="" />
    <span class="dog-preview-shadow"></span>
  </div>
</section>

<section class="menu-screen menu-panel-screen" data-screen="settings" hidden aria-labelledby="settings-title">
  <div class="menu-panel">
    <header><span class="menu-eyebrow">Options</span><h2 id="settings-title">Settings</h2></header>
    <div class="settings-grid">
      <fieldset><legend>Sound</legend>
        <label class="toggle"><input type="checkbox" data-setting="sfxEnabled" /><span>Sound effects</span></label>
        <label>Master <input type="range" min="0" max="1" step="0.05" data-setting="masterVolume" /></label>
        <label>Effects <input type="range" min="0" max="1" step="0.05" data-setting="sfxVolume" /></label>
        <label>Music <input type="range" min="0" max="1" step="0.05" data-setting="musicVolume" /></label>
      </fieldset>
      <fieldset><legend>Display</legend>
        <label class="toggle"><input type="checkbox" data-setting="reduceMotion" /><span>Reduce motion</span></label>
        <label class="toggle"><input type="checkbox" data-setting="highContrast" /><span>High contrast</span></label>
        <label>HUD size <input type="range" min="0.8" max="1.35" step="0.05" data-setting="hudScale" /></label>
      </fieldset>
      <fieldset><legend>Controls</legend>
        <label>Sensitivity <input type="range" min="0.6" max="1.6" step="0.1" data-setting="inputSensitivity" /></label>
        <label class="toggle"><input type="checkbox" data-setting="invertVertical" /><span>Invert vertical</span></label>
        <label class="toggle mouse-only"><input type="checkbox" data-setting="holdMouse" /><span>Keep mouse in window</span></label>
        <div class="radio-row"><span>Touch controls</span>
          <label><input type="radio" name="hand" value="left" data-setting="handedness" /> Left</label>
          <label><input type="radio" name="hand" value="right" data-setting="handedness" /> Right</label>
        </div>
      </fieldset>
    </div>
    <button type="button" class="menu-button menu-button--primary" data-action="back">Done</button>
  </div>
</section>

<section class="menu-screen menu-panel-screen" data-screen="cosmetics" hidden aria-labelledby="skins-title">
  <div class="menu-panel menu-panel--wide">
    <header><span class="menu-eyebrow">Your dog</span><h2 id="skins-title">Dress the dog</h2></header>
    <div class="skins-grid" data-menu="skins"></div>
    <button type="button" class="menu-button menu-button--primary" data-action="back">Done</button>
  </div>
</section>

<section class="menu-screen menu-panel-screen" data-screen="pause" hidden aria-labelledby="pause-title">
  <div class="menu-panel menu-panel--small">
    <span class="menu-eyebrow">Taking a breather</span><h2 id="pause-title">Paused</h2>
    <button type="button" class="menu-button menu-button--primary" data-action="resume">Resume</button>
    <button type="button" class="menu-button menu-button--quiet" data-action="toggleSound">Sound effects: on</button>
    <button type="button" class="menu-button menu-button--quiet" data-action="settings">Settings</button>
    <button type="button" class="menu-button menu-button--quiet" data-action="restart">Restart round</button>
    <button type="button" class="menu-button menu-button--danger" data-action="mainMenu">Main menu</button>
  </div>
</section>

<section class="menu-screen menu-panel-screen" data-screen="gameOver" hidden aria-labelledby="summary-title">
  <div class="menu-panel menu-panel--small menu-summary">
    <span class="menu-eyebrow">Round complete</span><h2 data-menu="summary-title" id="summary-title">Wiped out</h2>
    <strong class="summary-score" data-menu="summary-score">0</strong>
    <span class="summary-stats" data-menu="summary-stats"></span>
    <button type="button" class="menu-button menu-button--primary" data-action="restart">Play again</button>
    <button type="button" class="menu-button menu-button--quiet" data-action="mainMenu">Main menu</button>
  </div>
</section>

<section class="menu-screen menu-countdown" data-screen="countdown" hidden aria-live="assertive" aria-atomic="true">
  <strong data-menu="countdown-value">3</strong>
</section>
`;
