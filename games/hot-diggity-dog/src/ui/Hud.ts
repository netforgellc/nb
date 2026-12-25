import type { ModeConfig } from '../config/modes';
import type { World } from '../core/World';
import { leaderboard } from '../core/World';
import { POWER_UPS } from '../entities/Effect';
import { Minimap } from './Minimap';
import { boostFuel, comboRemaining, formatClock, formatScore } from './store';
import type { Callout, HudModel } from './store';
import type { Dog } from '../entities/Dog';
import { assetUrl } from '../assets';

const CALLOUT_LIFETIME = 1600;
/** Concurrent callouts. Beyond this the oldest is dropped rather than stacking. */
const MAX_CALLOUTS = 3;
/** Chips shown at once (SPEC §4). Effects past this stay active but unlabelled. */
const MAX_CHIPS = 3;
const ONBOARDING_DURATION = 15;
const ONBOARDING_STEP_SECONDS = 3.75;
const ONBOARDING_TIPS: readonly string[] = [
  'Steer toward the cursor — or drag the joystick.',
  'Hold Boost to sprint. It spends your length.',
  'Eat hot dogs to grow longer, then thicker.',
  'Green pickups help. Red ones bite back. Avoid other bodies.',
];
const LEADERBOARD_ROWS = 5;

/**
 * Screen-space HUD as a DOM overlay (SPEC §8/§15).
 *
 * DOM rather than Pixi so text stays crisp at any DPR, respects the user's font settings, and
 * is reachable by assistive tech. Chrome is CSS — the plate art is 9-sliced through
 * `border-image`, which needs whole files, which is why UI assets ship standalone.
 */
export class Hud {
  private readonly root: HTMLElement;
  private readonly scoreValue: HTMLElement;
  private readonly lengthValue: HTMLElement;
  private readonly tierValue: HTMLElement;
  private readonly comboValue: HTMLElement;
  private readonly comboFill: HTMLElement;
  private readonly boostFill: HTMLElement;
  private readonly boostBar: HTMLElement;
  private readonly calloutList: HTMLElement;
  private readonly chipList: HTMLElement;
  private readonly boardList: HTMLElement;
  private readonly clock: HTMLElement;
  private readonly modeName: HTMLElement;
  private readonly deathPanel: HTMLElement;
  private readonly deathTitle: HTMLElement;
  readonly touchJoystick: HTMLElement;
  readonly touchBoost: HTMLElement;
  readonly touchPause: HTMLButtonElement;
  private readonly deathSummary: HTMLElement;
  private readonly onboarding: HTMLElement;
  private readonly onboardingText: HTMLElement;
  private onboardingElapsed = 0;
  private readonly textCache = new WeakMap<HTMLElement, string>();
  private boardSignature = '';
  private lastMinimapTick = -1;
  private onboardingStep = -1;
  private onboardingDone: (() => void) | undefined;
  private readonly minimap: Minimap;

  private readonly callouts: Callout[] = [];
  private nextCalloutId = 1;

  constructor(host: HTMLElement) {
    host.innerHTML = TEMPLATE;
    this.root = host;

    this.scoreValue = this.require('[data-hud="score"]');
    this.lengthValue = this.require('[data-hud="length"]');
    this.tierValue = this.require('[data-hud="tier"]');
    this.comboValue = this.require('[data-hud="combo"]');
    this.comboFill = this.require('[data-hud="combo-fill"]');
    this.boostFill = this.require('[data-hud="boost-fill"]');
    this.boostBar = this.require('[data-hud="boost"]');
    this.calloutList = this.require('[data-hud="callouts"]');
    this.chipList = this.require('[data-hud="chips"]');
    this.boardList = this.require('[data-hud="board"]');
    this.clock = this.require('[data-hud="clock"]');
    this.modeName = this.require('[data-hud="mode"]');
    this.deathPanel = this.require('[data-hud="death"]');
    this.deathTitle = this.require('[data-hud="death-title"]');
    this.deathSummary = this.require('[data-hud="death-summary"]');

    this.touchJoystick = this.require('[data-hud="touch-joystick"]');
    this.touchBoost = this.require('[data-hud="touch-boost"]');
    this.touchPause = this.require<HTMLButtonElement>('[data-hud="touch-pause"]');
    this.onboarding = this.require('[data-hud="onboarding"]');
    this.onboardingText = this.require('[data-hud="onboarding-text"]');
    this.require<HTMLButtonElement>('[data-hud="onboarding-skip"]').addEventListener('click', () =>
      this.finishOnboarding(),
    );
    const canvas = this.root.querySelector('canvas');
    if (canvas === null) throw new Error('HUD template is missing its minimap canvas');
    this.minimap = new Minimap(canvas);
  }

  private require<T extends HTMLElement = HTMLElement>(selector: string): T {
    const element = this.root.querySelector<T>(selector);
    if (element === null) throw new Error(`HUD template is missing ${selector}`);
    return element;
  }

  private setText(element: HTMLElement, value: string): void {
    if (this.textCache.get(element) === value) return;
    this.textCache.set(element, value);
    element.textContent = value;
  }

  setVisible(visible: boolean): void {
    this.root.hidden = !visible;
  }

  setHandedness(handedness: 'left' | 'right'): void {
    this.root.dataset.handedness = handedness;
  }

  setMode(mode: ModeConfig): void {
    this.setText(this.modeName, mode.name);
    this.clock.hidden = mode.duration === null;
    this.calloutList.replaceChildren();
    this.callouts.length = 0;
    this.boardSignature = '';
    this.lastMinimapTick = -1;
  }

  startOnboarding(onDone: () => void): void {
    this.onboardingElapsed = 0;
    this.onboardingStep = -1;
    this.onboardingDone = onDone;
    this.onboarding.hidden = false;
    this.updateOnboarding(0);
  }

  updateOnboarding(dt: number): void {
    if (this.onboarding.hidden) return;
    this.onboardingElapsed += dt;
    const step = Math.min(
      ONBOARDING_TIPS.length - 1,
      Math.floor(this.onboardingElapsed / ONBOARDING_STEP_SECONDS),
    );
    if (step !== this.onboardingStep) {
      this.onboardingStep = step;
      this.setText(this.onboardingText, ONBOARDING_TIPS[step] ?? '');
    }
    if (this.onboardingElapsed >= ONBOARDING_DURATION) this.finishOnboarding();
  }

  stopOnboarding(): void {
    this.onboarding.hidden = true;
    this.onboardingDone = undefined;
  }

  private finishOnboarding(): void {
    if (this.onboarding.hidden) return;
    this.onboarding.hidden = true;
    const done = this.onboardingDone;
    this.onboardingDone = undefined;
    done?.();
  }

  /**
   * Push a transient callout.
   *
   * The stack is capped: a long combo chain would otherwise paper the arena with its own
   * congratulations, which is exactly when the player most needs to see the dog.
   */
  callout(text: string, tone: Callout['tone']): void {
    const id = this.nextCalloutId;
    this.nextCalloutId += 1;
    this.callouts.push({ id, text, tone });

    const node = document.createElement('li');
    node.className = `hud-callout hud-callout--${tone}`;
    node.textContent = text;
    node.dataset.id = String(id);
    this.calloutList.appendChild(node);

    while (this.calloutList.children.length > MAX_CALLOUTS) {
      this.calloutList.firstElementChild?.remove();
    }

    window.setTimeout(() => {
      node.remove();
      const index = this.callouts.findIndex((entry) => entry.id === id);
      if (index >= 0) this.callouts.splice(index, 1);
    }, CALLOUT_LIFETIME);
  }

  update(
    world: World,
    playerId: number,
    timeLeft: number | null,
    showResultsPanel: boolean,
  ): HudModel {
    const player = world.dogs.get(playerId);
    const combo = world.config.combo;

    const model: HudModel = {
      score: player?.score ?? 0,
      length: Math.round(player?.length ?? 0),
      tier: player?.tier ?? 1,
      comboMult: player?.comboMult ?? 1,
      comboRemaining: comboRemaining(
        world.time,
        player?.lastBiteAt ?? Number.NEGATIVE_INFINITY,
        combo.window,
      ),
      boostFuel: boostFuel(player?.length ?? 0, world.config.minBoostLength),
      boosting: player?.boosting ?? false,
      alive: player?.alive ?? false,
      bestLength: Math.round(player?.bestLength ?? 0),
      totalEaten: player?.totalEaten ?? 0,
    };

    this.setText(this.scoreValue, formatScore(model.score));
    this.setText(this.lengthValue, String(model.length));
    this.setText(this.tierValue, String(model.tier));
    this.setText(this.comboValue, `×${model.comboMult}`);
    this.comboFill.style.transform = `scaleX(${model.comboRemaining.toFixed(3)})`;
    this.root.dataset.combo = model.comboMult > 1 ? 'active' : 'idle';

    this.boostFill.style.transform = `scaleX(${model.boostFuel.toFixed(3)})`;
    this.boostBar.dataset.state = model.boosting
      ? 'burning'
      : model.boostFuel > 0
        ? 'ready'
        : 'empty';

    if (timeLeft !== null) {
      this.setText(this.clock, formatClock(timeLeft));
      this.clock.dataset.state = timeLeft <= 15 ? 'urgent' : 'normal';
    }

    this.drawChips(world, player);
    this.drawBoard(world, playerId);
    if (world.tick < this.lastMinimapTick || world.tick - this.lastMinimapTick >= 2) {
      this.minimap.draw(world, playerId);
      this.lastMinimapTick = world.tick;
    }

    this.deathPanel.hidden = !showResultsPanel;
    if (showResultsPanel) {
      this.setText(this.deathTitle, "Time's up");
      this.setText(
        this.deathSummary,
        `${formatScore(model.score)} · longest ${model.bestLength} · ${model.totalEaten} eaten`,
      );
    }
    return model;
  }

  /** One chip per active effect, with a countdown ring driven by a CSS conic gradient. */
  private drawChips(world: World, player: Dog | undefined): void {
    // SPEC §4: oldest effects stay active but are hidden once more than three exist.
    const shown = (player?.effects ?? []).slice(-MAX_CHIPS);

    while (this.chipList.children.length > shown.length) {
      this.chipList.lastElementChild?.remove();
    }
    while (this.chipList.children.length < shown.length) {
      const chip = document.createElement('li');
      chip.className = 'hud-chip';
      chip.innerHTML = '<span class="hud-chip-icon"></span>';
      this.chipList.appendChild(chip);
    }

    shown.forEach((effect, index) => {
      const node = this.chipList.children[index];
      if (!(node instanceof HTMLElement)) return;
      const def = POWER_UPS[effect.id];
      const total = def.duration || 1;
      const remaining = Math.max(0, effect.until - world.time);
      const fraction = Math.min(1, remaining / total);

      node.dataset.tone = def.positive ? 'good' : 'bad';
      node.style.setProperty('--chip-remaining', `${(fraction * 360).toFixed(1)}deg`);
      node.title = def.label;
      const icon = node.firstElementChild;
      if (icon instanceof HTMLElement) {
        icon.style.backgroundImage = `url('${assetUrl(`textures/chip_${chipSlug(effect.id)}@2x.png`)}')`;
      }
    });
  }

  private drawBoard(world: World, playerId: number): void {
    const full = leaderboard(world, 64);
    const playerRank = full.findIndex((dog) => dog.id === playerId);
    const top = full.slice(0, LEADERBOARD_ROWS);
    const player = playerRank >= 0 ? full[playerRank] : undefined;
    const ranked =
      player !== undefined && playerRank >= LEADERBOARD_ROWS
        ? [...top.slice(0, LEADERBOARD_ROWS - 1), player]
        : top;
    const signature = ranked
      .map((dog) => `${full.findIndex((entry) => entry.id === dog.id)}:${dog.id}:${dog.score}`)
      .join('|');
    if (signature === this.boardSignature) return;
    this.boardSignature = signature;

    while (this.boardList.children.length > ranked.length) {
      this.boardList.lastElementChild?.remove();
    }
    while (this.boardList.children.length < ranked.length) {
      const row = document.createElement('li');
      row.className = 'hud-board-row';
      row.innerHTML =
        '<span class="hud-board-rank"></span><span class="hud-board-name"></span><span class="hud-board-score"></span>';
      this.boardList.appendChild(row);
    }

    ranked.forEach((dog, index) => {
      const row = this.boardList.children[index];
      if (!(row instanceof HTMLElement)) return;
      const actualRank = full.findIndex((entry) => entry.id === dog.id) + 1;
      row.dataset.you = dog.id === playerId ? 'true' : 'false';
      const [rank, name, score] = row.children;
      if (rank instanceof HTMLElement) rank.textContent = String(actualRank);
      if (name instanceof HTMLElement) name.textContent = dog.name;
      if (score instanceof HTMLElement) score.textContent = formatScore(dog.score);
    });
  }
}

/** Chip files are named from the pickup art, which does not always match the effect id. */
function chipSlug(id: keyof typeof POWER_UPS): string {
  if (id === 'rotten') return 'rotten_dog';
  if (id === 'bone') return 'dizzy_bone';
  return id;
}

const TEMPLATE = `
<div class="hud-corner hud-corner--tl">
  <div class="hud-plate hud-plate--score">
    <span class="hud-label">Score</span>
    <strong class="hud-number" data-hud="score">0</strong>
  </div>
  <div class="hud-row">
    <div class="hud-plate hud-plate--pill">
      <span class="hud-label">Length</span>
      <strong class="hud-number hud-number--small" data-hud="length">0</strong>
    </div>
    <div class="hud-plate hud-plate--pill">
      <span class="hud-label">Tier</span>
      <strong class="hud-number hud-number--small" data-hud="tier">1</strong>
    </div>
  </div>
  <div class="hud-combo">
    <div class="hud-combo-track"><div class="hud-combo-fill" data-hud="combo-fill"></div></div>
    <span class="hud-combo-value" data-hud="combo">×1</span>
  </div>
  <ul class="hud-chips" data-hud="chips"></ul>
</div>

<div class="hud-corner hud-corner--tr">
  <div class="hud-status">
    <span class="hud-mode" data-hud="mode">Solo Romp</span>
    <span class="hud-clock" data-hud="clock" hidden>3:00</span>
  </div>
  <div class="hud-minimap"><canvas></canvas></div>
  <ol class="hud-board" data-hud="board"></ol>
</div>
<aside class="hud-onboarding" data-hud="onboarding" hidden aria-live="polite">
  <span class="hud-onboarding-dog">HOT TIP</span>
  <strong data-hud="onboarding-text"></strong>
  <button type="button" data-hud="onboarding-skip">Skip</button>
</aside>


<ul class="hud-callouts" data-hud="callouts"></ul>

<div class="hud-boost" data-hud="boost">
  <div class="hud-boost-track"><div class="hud-boost-fill" data-hud="boost-fill"></div></div>
  <span class="hud-boost-label">Boost</span>
</div>

<div class="touch-controls" aria-label="Touch controls">
  <div class="touch-stick" data-hud="touch-joystick" aria-label="Steering joystick">
    <span class="touch-stick-knob"></span>
  </div>
  <button type="button" class="touch-boost" data-hud="touch-boost" aria-label="Hold to boost"></button>
  <button type="button" class="touch-pause" data-hud="touch-pause" aria-label="Pause game">Ⅱ</button>
</div>

<div class="hud-death" data-hud="death" hidden>
  <strong data-hud="death-title">Wiped out</strong>
  <span data-hud="death-summary"></span>
  <em>Restarting…</em>
</div>
`;
