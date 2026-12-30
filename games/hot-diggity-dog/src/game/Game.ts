import type { Ticker } from 'pixi.js';
import { AudioBus } from '../audio/AudioBus';
import { cueForEvent } from '../audio/cues';
import { DEFAULT_CONFIG } from '../config/GameConfig';
import type { GameConfig } from '../config/GameConfig';
import type { ModeConfig, ModeId } from '../config/modes';
import { MODES } from '../config/modes';
import { addDog, createWorld, leaderboard } from '../core/World';
import type { World } from '../core/World';
import { createRng } from '../core/rng';
import { FIXED_STEP, advanceWorld } from '../core/step';
import type { Dog } from '../entities/Dog';
import { POWER_UPS } from '../entities/Effect';
import { Grip } from '../input/Grip';
import { InputManager, isTypingTarget } from '../input/InputManager';
import { Renderer } from '../render/Renderer';
import { BOT_NAMES, createBrain } from '../systems/aiSystem';
import { inputSystem } from '../systems/inputSystem';
import { prefillField } from '../systems/spawnSystem';
import { deathTitle } from '../ui/deathCopy';
import { Hud } from '../ui/Hud';
import { Menus } from '../ui/Menus';
import type { RoundSummary } from '../ui/Menus';
import { SettingsStore } from '../ui/settings';
import type { UserSettings } from '../ui/settings';

const SKINS = ['classic', 'chili', 'chicago', 'corn', 'dalmatian', 'neon'];
const DEATH_TRAUMA = 0.9;
const TIER_UP_TRAUMA = 0.35;
const BOOST_PUFF_INTERVAL = 0.05;
const COUNTDOWN_SECONDS = 3.4;

type GamePhase = 'menu' | 'countdown' | 'playing' | 'paused' | 'gameOver';

export interface GameStats {
  phase: GamePhase;
  mode: string;
  fps: number;
  tick: number;
  alive: boolean;
  roundOver: boolean;
  timeLeft: number | null;
  length: number;
  tier: number;
  score: number;
  rank: number;
  combo: number;
  boosting: boolean;
  effects: number;
  bots: number;
  botRoster: number;
  source: string;
  pickups: number;
  slicks: number;
  pickupsDrawn: number;
  dogsDrawn: number;
  decalsDrawn: number;
  particlesActive: number;
}

/**
 * Owns application lifecycle and the active round.
 *
 * The fixed-step simulation only advances in `playing`; menus, countdown, pause, and game over
 * keep rendering the frozen arena behind their DOM surfaces. Sim events are the sole source for
 * particles, shake, sound, rig reactions, callouts, and round transitions.
 */
export class Game {
  readonly renderer = new Renderer();
  readonly input = new InputManager();
  readonly audio = new AudioBus();
  readonly settings: SettingsStore;

  private readonly config: GameConfig;
  private hud: Hud | undefined;
  private menus: Menus | undefined;
  private world: World;
  private mode: ModeConfig = MODES.solo;
  private phase: GamePhase = 'menu';
  private playerId = 0;
  private accumulator = 0;
  private countdownRemaining = 0;
  private countdownLabel = '';
  private boostPuffTimer = 0;
  /** Particles get their own randomness, so how a round looks never changes how it plays. */
  private readonly fxRng = createRng(1);
  private comboAnnounced = 0;
  private playerDeathTitle = 'Wiped out';
  private fps = 60;
  private lastSource = 'pointer';
  private grip: Grip | undefined;
  /** Drawn by the game while the mouse is locked, because the browser hides its own. */
  private readonly pointer = document.createElement('div');

  constructor(config: GameConfig = DEFAULT_CONFIG, storage: Storage | null = safeStorage()) {
    this.config = config;
    this.world = createWorld(Date.now() >>> 0, config);
    this.settings = new SettingsStore(storage);
  }

  get player(): Dog | undefined {
    return this.world.dogs.get(this.playerId);
  }

  async start(
    host: HTMLElement,
    hudHost: HTMLElement,
    shellHost: HTMLElement,
    assetScale: 1 | 2,
  ): Promise<void> {
    await this.renderer.init(host, assetScale);
    this.hud = new Hud(hudHost);
    this.menus = new Menus(shellHost, this.settings, {
      play: (mode) => this.beginRound(mode),
      resume: () => this.resume(),
      restart: () => this.beginRound(this.mode.id),
      mainMenu: () => this.mainMenu(),
    });

    this.grip = new Grip(this.renderer.app.canvas, () => this.pause());
    this.input.pointer = this.grip;
    this.pointer.className = 'mouse-pointer';
    this.pointer.hidden = true;
    hudHost.after(this.pointer);
    this.input.attach(this.renderer.app.canvas);
    this.input.attachTouchControls(this.hud.touchJoystick, this.hud.touchBoost);
    this.hud.touchPause.addEventListener('click', () => this.pause());
    this.settings.subscribe((settings) => this.applySettings(settings));
    this.bindLifecycleKeys();

    this.unlockAudioOnGesture();

    this.renderer.buildArena(this.config.arenaRadius);
    this.hud.setVisible(false);
    this.menus.showMain();
    this.renderer.app.ticker.add(this.tick);
  }

  /**
   * Browsers keep sound off until the player does something, and disagree on what counts:
   * Safari ignores a touch going down but accepts it lifting. Try each until one works.
   */
  private unlockAudioOnGesture(): void {
    const gestures = ['pointerdown', 'pointerup', 'click', 'keydown'] as const;
    const unlock = async (): Promise<void> => {
      if (!(await this.audio.unlock().catch(() => false))) return;
      for (const gesture of gestures) window.removeEventListener(gesture, onGesture);
    };
    const onGesture = (): void => void unlock();
    for (const gesture of gestures) window.addEventListener(gesture, onGesture);
  }

  private bindLifecycleKeys(): void {
    window.addEventListener('keydown', (event) => {
      if (event.code === 'KeyM' && !event.repeat && !isShortcutOrTyping(event)) this.toggleSound();
      if (event.code !== 'Escape') return;
      if (this.phase === 'playing') this.pause();
      else if (this.phase === 'paused') this.resume();
    });
    document.addEventListener('visibilitychange', () => {
      this.audio.setSuspended(document.hidden);
      if (document.hidden && this.phase === 'playing') this.pause();
    });
  }

  private toggleSound(): void {
    const { sfxEnabled } = this.settings.update({ sfxEnabled: !this.settings.value.sfxEnabled });
    if (this.phase === 'playing') this.hud?.callout(`Sound ${sfxEnabled ? 'on' : 'off'}`, 'good');
  }

  /** Gameplay input is live from the countdown on, so aim and held keys carry into "GO!". */
  private setPhase(phase: GamePhase): void {
    this.phase = phase;
    this.input.setActive(phase === 'countdown' || phase === 'playing');
  }

  /** Start a real round behind a short countdown. */
  beginRound(modeId: ModeId): void {
    this.createRound(modeId);
    this.setPhase('countdown');
    this.hud?.stopOnboarding();
    this.countdownRemaining = COUNTDOWN_SECONDS;
    this.countdownLabel = '';
    this.hud?.setVisible(true);
    this.updateCountdown();
  }

  private createRound(modeId: ModeId): void {
    this.mode = MODES[modeId];
    this.world = createWorld(Date.now() >>> 0, this.config);
    this.accumulator = 0;
    this.comboAnnounced = 0;
    this.playerDeathTitle = 'Wiped out';

    const profile = this.settings.value;
    const player = addDog(this.world, {
      x: 0,
      y: 0,
      heading: 0,
      isPlayer: true,
      name: profile.playerName,
      skinId: profile.skinId,
    });
    this.playerId = player.id;
    this.spawnBots();
    prefillField(this.world, this.mode);

    this.renderer.reset();
    this.renderer.fx.clear();
    this.renderer.buildArena(this.config.arenaRadius);
    this.renderer.camera.snapTo(
      {
        x: player.x,
        y: player.y,
        heading: player.heading,
        speed: player.speed,
        bodyRadius: player.bodyRadius,
      },
      this.renderer.viewportHeight,
    );
    this.hud?.setMode(this.mode);
  }

  /** Ring the player with rivals, spread out so nobody spawns inside anybody. */
  private spawnBots(): void {
    const radius = this.config.arenaRadius * 0.72;
    for (let index = 0; index < this.mode.botCount; index += 1) {
      const angle = (index / this.mode.botCount) * Math.PI * 2 + this.world.rng.next() * 0.2;
      const distance = radius * (0.45 + this.world.rng.next() * 0.5);
      addDog(this.world, {
        x: Math.cos(angle) * distance,
        y: Math.sin(angle) * distance,
        heading: angle + Math.PI,
        name: BOT_NAMES[index % BOT_NAMES.length] ?? `Dog ${index}`,
        skinId: SKINS[index % SKINS.length] ?? 'classic',
        brain: createBrain(index, this.world.rng),
      });
    }
  }

  pause(): void {
    if (this.phase !== 'playing') return;
    this.setPhase('paused');
    const player = this.player;
    if (player !== undefined) player.boostHeld = false;
    this.menus?.showPause();
  }

  resume(): void {
    if (this.phase !== 'paused') return;
    this.setPhase('playing');
    this.menus?.hide();
  }

  mainMenu(): void {
    this.setPhase('menu');
    this.hud?.stopOnboarding();
    this.accumulator = 0;
    const player = this.player;
    if (player !== undefined) player.boostHeld = false;
    this.hud?.setVisible(false);
    this.menus?.showMain();
  }

  private readonly tick = (ticker: Ticker): void => {
    const dt = Math.min(ticker.deltaMS / 1000, 0.25);
    this.fps = this.fps * 0.9 + (1 / Math.max(dt, 1e-6)) * 0.1;

    if (this.phase === 'countdown') {
      this.countdownRemaining -= dt;
      this.updateCountdown();
    } else if (this.phase === 'playing') {
      this.advanceSimulation(dt);
    }

    this.updatePointer();
    const player = this.player;
    if (player !== undefined && player.comboMult <= 1) this.comboAnnounced = 0;
    if (this.phase === 'playing') this.emitBoostPuffs(player, dt);
    this.renderer.draw(this.world, this.accumulator / FIXED_STEP, dt, player);

    if (this.phase !== 'menu' && player !== undefined) {
      this.hud?.update(this.world, this.playerId, this.timeLeft(), false);
    }
  };

  private updatePointer(): void {
    const { grip } = this;
    if (grip === undefined) return;
    grip.want(this.phase === 'countdown' || this.phase === 'playing');
    this.pointer.hidden = !grip.locked || this.lastSource !== 'pointer';
    this.pointer.style.transform = `translate(${grip.x}px, ${grip.y}px)`;
  }

  private updateCountdown(): void {
    if (this.countdownRemaining <= 0) {
      this.setPhase('playing');
      this.menus?.hide();
      if (!this.settings.value.onboardingDone) {
        this.hud?.startOnboarding(() => this.settings.update({ onboardingDone: true }));
      }
      return;
    }

    const label =
      this.countdownRemaining <= 0.7 ? 'GO!' : String(Math.ceil(this.countdownRemaining - 0.4));
    if (label !== this.countdownLabel) {
      this.countdownLabel = label;
      this.menus?.showCountdown(label);
    }
  }

  private advanceSimulation(dt: number): void {
    this.accumulator = advanceWorld(
      this.world,
      dt,
      this.accumulator,
      (world) => {
        this.renderer.capture(world);
        const player = world.dogs.get(this.playerId);
        const anchor = this.playerScreenPosition(player);
        const intent = this.input.sample(anchor.x, anchor.y);
        this.lastSource = intent.source;
        inputSystem(player, intent);
      },
      this.mode,
      () => this.consumeEvents(),
    );

    const player = this.player;
    this.hud?.updateOnboarding(dt);
    if (player !== undefined && !player.alive) {
      this.finishRound(this.playerDeathTitle);
      return;
    }
    const left = this.timeLeft();
    if (left !== null && left <= 0) this.finishRound("Time's up");
  }

  private finishRound(title: string): void {
    if (this.phase !== 'playing') return;
    this.setPhase('gameOver');
    const player = this.player;
    this.hud?.stopOnboarding();
    if (player !== undefined) player.boostHeld = false;
    // The live leaderboard drops dead dogs; rank the complete roster before showing summary so
    // a death never reports rank zero.
    const completeBoard = [...this.world.dogs.values()].sort((a, b) =>
      b.score - a.score !== 0 ? b.score - a.score : a.id - b.id,
    );
    const summary: RoundSummary = {
      title,
      score: player?.score ?? 0,
      bestLength: Math.round(player?.bestLength ?? 0),
      tier: player?.tier ?? 1,
      totalEaten: player?.totalEaten ?? 0,
      rank: completeBoard.findIndex((dog) => dog.id === this.playerId) + 1,
    };
    this.menus?.showGameOver(summary);
  }

  private timeLeft(): number | null {
    if (this.mode.duration === null) return null;
    return Math.max(0, this.mode.duration - this.world.time);
  }

  /** Turns sim events into shake, particles, sound, rig reactions, and callouts. */
  private consumeEvents(): void {
    for (const event of this.world.events.events) {
      const cue = cueForEvent(event, this.playerId);
      if (cue !== null) this.audio.play(cue);

      switch (event.type) {
        case 'bite': {
          const dog = this.world.dogs.get(event.dogId);
          if (dog === undefined) break;
          this.renderer.viewFor(event.dogId).onBite();
          this.renderer.fx.burst(
            event.kind === 'golden' ? 'biteGolden' : 'bite',
            dog.x,
            dog.y,
            this.fxRng,
            dog.bodyRadius / 14,
          );
          if (event.dogId === this.playerId) {
            if (event.kind === 'golden') this.hud?.callout('GOLDEN DOG!', 'great');
            else if (event.comboMult >= 3 && event.comboMult > this.comboAnnounced) {
              this.hud?.callout(`×${event.comboMult} COMBO`, 'good');
            }
            this.comboAnnounced = event.comboMult;
          }
          break;
        }
        case 'powerUp': {
          const dog = this.world.dogs.get(event.dogId);
          if (dog === undefined) break;
          const def = POWER_UPS[event.kind];
          this.renderer.fx.burst(
            def.positive ? 'powerUpGood' : 'powerUpBad',
            dog.x,
            dog.y,
            this.fxRng,
            dog.bodyRadius / 14,
          );
          if (event.dogId === this.playerId) {
            const text =
              event.outcome === 'cancelled' ? `${def.label} CANCELLED` : def.label.toUpperCase();
            this.hud?.callout(text, def.positive || event.outcome === 'cancelled' ? 'good' : 'bad');
          }
          break;
        }
        case 'tierUp': {
          const dog = this.world.dogs.get(event.dogId);
          if (dog === undefined) break;
          this.renderer.viewFor(event.dogId).onTierUp();
          this.renderer.fx.burst('tierUp', dog.x, dog.y, this.fxRng, dog.bodyRadius / 14);
          if (event.dogId === this.playerId) {
            if (!this.settings.value.reduceMotion) this.renderer.camera.addTrauma(TIER_UP_TRAUMA);
            this.hud?.callout(`TIER ${event.tier}!`, 'great');
          }
          break;
        }
        case 'death': {
          const dog = this.world.dogs.get(event.dogId);
          if (dog !== undefined) {
            this.renderer.fx.burst('death', dog.x, dog.y, this.fxRng, dog.bodyRadius / 14);
          }
          if (event.dogId === this.playerId) {
            this.playerDeathTitle = deathTitle(event, this.world.dogs.get(event.killerId)?.name);
            if (!this.settings.value.reduceMotion) this.renderer.camera.addTrauma(DEATH_TRAUMA);
          }
          break;
        }
        case 'kill': {
          if (event.dogId !== this.playerId) break;
          const victim = this.world.dogs.get(event.victimId)?.name.toUpperCase() ?? 'A RIVAL';
          this.hud?.callout(`CHOMPED ${victim} +${event.bonus}`, 'great');
          break;
        }
        case 'goldenSpawn':
          this.hud?.callout('GOLDEN DOG SPOTTED!', 'great');
          break;
        case 'respawn':
        case 'wallBounce':
        case 'boostDrop':
          break;
      }
    }
  }

  /** Dust behind a boosting dog, on a timer so the rate is frame-rate independent. */
  private emitBoostPuffs(player: Dog | undefined, dt: number): void {
    if (
      player === undefined ||
      !player.alive ||
      !player.boosting ||
      this.settings.value.reduceMotion
    ) {
      this.boostPuffTimer = 0;
      return;
    }
    this.boostPuffTimer += dt;
    while (this.boostPuffTimer >= BOOST_PUFF_INTERVAL) {
      this.boostPuffTimer -= BOOST_PUFF_INTERVAL;
      const behind = player.heading + Math.PI;
      this.renderer.fx.burst(
        'boost',
        player.x + Math.cos(behind) * player.bodyRadius * 1.2,
        player.y + Math.sin(behind) * player.bodyRadius * 1.2,
        this.fxRng,
        player.bodyRadius / 14,
      );
    }
  }

  private playerScreenPosition(player: Dog | undefined): { x: number; y: number } {
    const { camera, viewportWidth, viewportHeight } = this.renderer;
    if (player === undefined) return { x: viewportWidth / 2, y: viewportHeight / 2 };
    return {
      x: (player.x - camera.x) * camera.zoom + viewportWidth / 2,
      y: (player.y - camera.y) * camera.zoom + viewportHeight / 2,
    };
  }

  private applySettings(settings: Readonly<UserSettings>): void {
    this.audio.levels.master = settings.masterVolume;
    this.audio.levels.sfx = settings.sfxEnabled ? settings.sfxVolume : 0;
    this.renderer.setReducedMotion(settings.reduceMotion);
    this.audio.levels.music = settings.musicVolume;
    this.input.setSettings({
      sensitivity: settings.inputSensitivity,
      invertVertical: settings.invertVertical,
    });
    this.grip?.set(settings.holdMouse);
    this.hud?.setHandedness(settings.handedness);
    document.documentElement.style.setProperty('--hud-scale', String(settings.hudScale));
    document.body.dataset.reduceMotion = String(settings.reduceMotion);
    document.body.dataset.highContrast = String(settings.highContrast);
  }

  stats(): GameStats {
    const player = this.player;
    const board = leaderboard(this.world, 64);
    const rank = board.findIndex((dog) => dog.id === this.playerId) + 1;
    let bots = 0;
    let botRoster = 0;
    for (const dog of this.world.dogs.values()) {
      if (dog.brain === undefined) continue;
      botRoster += 1;
      if (dog.alive) bots += 1;
    }

    return {
      phase: this.phase,
      mode: this.mode.name,
      fps: Math.round(this.fps),
      tick: this.world.tick,
      alive: player?.alive ?? false,
      roundOver: this.phase === 'gameOver',
      timeLeft: this.timeLeft(),
      length: Math.round(player?.length ?? 0),
      tier: player?.tier ?? 0,
      score: player?.score ?? 0,
      rank,
      combo: player?.comboMult ?? 1,
      boosting: player?.boosting ?? false,
      effects: player?.effects.length ?? 0,
      bots,
      source: this.lastSource,
      pickups: this.world.pickups.length,
      slicks: this.world.slicks.length,
      pickupsDrawn: this.renderer.stats.pickupsDrawn,
      dogsDrawn: this.renderer.stats.dogsDrawn,
      botRoster,
      decalsDrawn: this.renderer.stats.decalsDrawn,
      particlesActive: this.renderer.stats.particlesActive,
    };
  }
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** An M that belongs to a dog's name or a browser shortcut, not to the game. */
function isShortcutOrTyping(event: KeyboardEvent): boolean {
  return event.ctrlKey || event.metaKey || event.altKey || isTypingTarget(event.target);
}
