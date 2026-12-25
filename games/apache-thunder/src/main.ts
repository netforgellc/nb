/**
 * Bootstrap: Pixi app, asset load, world generation, combat, economy, missions,
 * HUD/radar, and the game loop.
 *
 * Simulation runs at a fixed 60 Hz (gameplay); rendering interpolates and owns
 * presentation-only smoothing such as camera follow.
 */

import { Application, Container, Graphics, Text } from 'pixi.js';
// Pixi compiles shader/uniform/UBO/particle sync functions with `new Function`,
// which a Content-Security-Policy without `unsafe-eval` blocks. This
// side-effect import swaps in eval-free polyfills and must be evaluated before
// any renderer is created (module scope guarantees that).
import 'pixi.js/unsafe-eval';
import { GameAudio } from '@/audio/audio';
import { Assets } from '@/core/assets';
import { Camera } from '@/core/camera';
import { Input } from '@/core/input';
import { GameLoop } from '@/core/loop';
import { angleOf, vec2 } from '@/core/math';
import { makeRng } from '@/core/rng';
import { Save, createSave } from '@/core/save';
import type { Damageable } from '@/entities/combatTypes';
import { EnemyUnit } from '@/entities/enemy';
import { FriendlyVehicle } from '@/entities/friendlyVehicle';
import { Helicopter, type HeliCommand } from '@/entities/helicopter';
import { PickupField, type PickupSink } from '@/entities/pickups';
import { PowMarkers } from '@/entities/powMarkers';
import { ProjectilePool } from '@/entities/projectiles';
import { Structure } from '@/entities/structure';
import { BaseHq, PAD_OFFSET } from '@/entities/structures/baseHq';
import { AlarmNetwork } from '@/systems/alarm';
import { CollisionSystem } from '@/systems/collisions';
import { CombatSystem } from '@/systems/combat';
import { DecalField } from '@/systems/decals';
import { Economy } from '@/systems/economy';
import { EffectPool } from '@/systems/effects';
import { MissionSystem, missionKindFor } from '@/systems/missions';
import { applyBorderNudge } from '@/systems/physics';
import { SpatialHash } from '@/systems/spatialHash';
import { Spawner } from '@/systems/spawner';
import { Hud } from '@/ui/hud';
import { DebriefScreen } from '@/ui/menus';
import { Minimap } from '@/ui/minimap';
import { Shop } from '@/ui/shop';
import { TouchControls } from '@/ui/touchControls';
import { TitleScreen } from '@/ui/title';
import { WorldLayers } from '@/render/layers';
import { REPUTATION } from '@/data/prices';
import { WORLD_SIZE } from '@/data/tuning';
import { biomeAt, findLandNear } from '@/world/biomes';
import { ChunkManager } from '@/world/chunks';
import { WorldNoise } from '@/world/noise';
import { poisInWindow, type Poi } from '@/world/pois';
import { RoadNetwork } from '@/world/roads';
import { TerrainRenderer } from '@/world/terrain';

const BACKGROUND = 0x0d0f0e;
const TEAL = 0x2dbcbc;
const SAND_DARK = 0x967146;

/** Seed override for reproducibility checks: ?seed=12345 */
function resolveSeed(): number {
  const fromQuery = new URLSearchParams(window.location.search).get('seed');
  if (fromQuery !== null) {
    const parsed = Number.parseInt(fromQuery, 10);
    if (Number.isFinite(parsed)) return parsed;
  }

  const existing = Save.load();
  if (existing) return existing.seed;

  const fresh = createSave(Math.floor(Math.random() * 0x7fffffff));
  Save.write(fresh);
  return fresh.seed;
}

async function boot(): Promise<void> {
  const mount = document.querySelector<HTMLDivElement>('#app');
  if (!mount) throw new Error('#app mount point missing from index.html');

  const app = new Application();
  await app.init({
    resizeTo: window,
    antialias: false,
    background: BACKGROUND,
    resolution: window.devicePixelRatio || 1,
    autoDensity: true,
  });
  mount.appendChild(app.canvas);
  // Touch must not scroll or pinch-zoom the page while flying.
  app.canvas.style.touchAction = 'none';

  await loadWithProgress(app);

  const seed = resolveSeed();
  const noise = new WorldNoise(seed);
  const roads = new RoadNetwork(noise);
  const economy = new Economy(seed);
  const audio = new GameAudio();

  const layers = new WorldLayers(app.stage);
  const camera = new Camera();
  camera.resize(app.screen.width, app.screen.height);

  const terrain = new TerrainRenderer(layers, noise, roads);
  terrain.resize(app.screen.width, app.screen.height);
  const chunks = new ChunkManager(layers, noise, roads);

  const effects = new EffectPool(layers);
  const decals = new DecalField(layers);
  const projectiles = new ProjectilePool(layers);
  const pickups = new PickupField(layers);
  const powMarkers = new PowMarkers(layers);
  const hash = new SpatialHash();
  const dropRng = makeRng(seed ^ 0x10ce);
  const combat = new CombatSystem(projectiles, effects, hash, makeRng(seed ^ 0x51ce), economy.stats);

  let missions: MissionSystem | null = null;
  let powsRescued = 0;
  let killCount = 0;
  let civilianLosses = 0;

  const alarms = new AlarmNetwork();
  const collisions = new CollisionSystem(effects);

  // The world centre may be ocean; the seed decides where dry land is.
  const spawn = findLandNear(noise, WORLD_SIZE / 2, WORLD_SIZE / 2);
  let gameOver: string | null = null;
  // Spawn on the painted pad, not the base origin: the pad art sits south of
  // the structure's centre (see `PAD_OFFSET`).
  const heli = new Helicopter(vec2(spawn.x + PAD_OFFSET.x, spawn.y + PAD_OFFSET.y), economy.stats, {
    layers,
    effects,
    rng: makeRng(seed ^ 0xc4a6),
    // Control lost: kill the engine loop and siren immediately, but leave the
    // run alive so the death spiral can play out on screen.
    onCrash: () => {
      audio.setRotor(false);
      audio.setWarning(false);
    },
    /** Ground contact: this is the blast the player hears. */
    onImpact: () => audio.play('explosion'),
    // Fired only after the wreck has burned on the ground, which is what makes
    // the debrief wait for the crash instead of cutting over it.
    onDestroyed: (cause) => {
      gameOver = cause === 'fuel' ? 'OUT OF FUEL' : 'SHOT DOWN';
      missions?.abortActive('airframe lost');
    },
  });

  const base = new BaseHq(spawn.x, spawn.y, layers, projectiles, effects);

  /** Reused target registry; rebuilt each step without allocating. */
  const targets: Damageable[] = [];
  /** Small player-centred POI window reused by missions and the radar. */
  const missionPois: Poi[] = [];

  /** Area damage from a fuel-depot detonation, applied to whatever is nearby. */
  const applyBlast = (x: number, y: number, radius: number, damage: number): void => {
    for (const target of targets) {
      if (!target.alive) continue;
      const distance = Math.hypot(target.position.x - x, target.position.y - y);
      if (distance > radius) continue;
      target.applyDamage(damage * (1 - distance / radius));
    }
    audio.play('explosion');
  };

  let spawner: Spawner;
  spawner = new Spawner(
    noise,
    vec2(spawn.x, spawn.y),
    {
      layers,
      projectiles,
      effects,
      decals,
      alarms,
      noise,
      onDestroyed: (_unit, cash, x, y) => {
        killCount++;
        economy.addKill(cash);
        pickups.rollDrop(x, y, dropRng);
        audio.play('explosion');
      },
      onDeploy: (unit, x, y) => {
        spawner.spawnLoose(unit, x, y);
      },
    },
    {
      layers,
      projectiles,
      effects,
      decals,
      alarms,
      onDestroyed: (id, cash, x, y) => {
        killCount++;
        economy.addKill(cash);
        pickups.rollDrop(x, y, dropRng);
        missions?.notifyStructureDestroyed(id, x, y);
        audio.play('explosion');
      },
      onProduce: (unit, x, y, onGone) => {
        spawner.spawnLoose(unit, x, y, onGone);
      },
      onLoot: (x, y, drops) => {
        for (let i = 0; i < drops; i++) {
          pickups.spawn('cash', x + dropRng.spread(90), y + dropRng.spread(90));
        }
      },
      onCivilianLoss: () => {
        civilianLosses++;
        economy.adjustReputation(REPUTATION.civilianKilled);
      },
      onBlast: applyBlast,
    },
  );

  missions = new MissionSystem(heli, vec2(spawn.x, spawn.y), {
    onReward: (kind, cash, reputation, progress) => {
      economy.addMissionReward(cash);
      economy.adjustReputation(reputation);
      if (kind === 'rescue') powsRescued += Math.round(progress);
      audio.play('pickup');
    },
    requestUnit: (unit, x, y, destination) => spawner.spawnMissionUnit(unit, x, y, destination),
    requestEscort: (x, y, destination) =>
      new FriendlyVehicle(x, y, destination.x, destination.y, { layers, effects, decals, noise }),
    onDiscovered: (poiId) => economy.discover(poiId),
    showPows: (x, y, count) => powMarkers.show(x, y, count),
    boardPowMarker: () => {
      powMarkers.boardOne();
      audio.play('pickup');
    },
    clearPows: () => powMarkers.clear(),
  });
  const missionSystem = missions;

  combat.onGunFire = () => audio.play('gun');
  combat.onRocketFire = () => audio.play('rocket');
  combat.onMissileFire = () => audio.play('missile');
  combat.onFlare = () => {
    const spoofed = projectiles.spoofEnemyHoming();
    effects.spawn('smokePuff', heli.position.x, heli.position.y, { scale: 0.8 });
    audio.play('lock');
    void spoofed;
  };
  combat.rearm();

  const hud = new Hud(layers);
  const minimap = new Minimap(layers);
  const shop = new Shop(layers, economy);
  const debrief = new DebriefScreen(layers);
  const title = new TitleScreen(layers);
  const touch = new TouchControls(layers);

  const relayout = (): void => {
    camera.resize(app.screen.width, app.screen.height);
    terrain.resize(app.screen.width, app.screen.height);
    shop.layout(app.screen.width, app.screen.height);
    debrief.layout(app.screen.width, app.screen.height);
    minimap.layout(app.screen.width);
    title.layout(app.screen.width, app.screen.height);
    touch.layout(app.screen.width, app.screen.height);
  };
  relayout();

  camera.snapTo(heli.position);
  terrain.update(camera);
  chunks.update(camera);

  Input.attach(app.canvas);

  /** Optional engineering readout, off by default; F3 toggles. */
  const debug = new Text({
    text: '',
    style: { fill: 0xf2eedb, fontFamily: 'monospace', fontSize: 12 },
  });
  debug.position.set(12, app.screen.height - 92);
  debug.visible = false;
  layers.hud.addChild(debug);

  const command: HeliCommand = { move: vec2(), aim: null };

  const sink: PickupSink = {
    addFuel: (amount) => heli.addFuel(amount),
    addArmor: (amount) => heli.addArmor(amount),
    addAmmoFraction: (fraction) => combat.addAmmoFraction(fraction),
    addLoot: (base_) => {
      economy.addLoot(base_);
      audio.play('pickup');
    },
  };

  /**
   * Ram damage for a collision target. Units carry it in their spec; structures
   * are immovable masonry, so hitting one always hurts the same.
   */
  const STRUCTURE_RAM_DAMAGE = 16;
  const ramDamageOf = (obstacle: Damageable): number => {
    if (obstacle instanceof EnemyUnit) return obstacle.spec.ramDamage;
    if (obstacle instanceof Structure) return STRUCTURE_RAM_DAMAGE;
    return 0;
  };

  let nudging = false;
  let landed = false;
  let started = false;
  let paused = false;
  let warningAngle: number | null = null;

  /** Single place that flips pause, shared by ESC and the touch button. */
  const setPaused = (next: boolean): void => {
    if (gameOver) return;
    paused = next;
    if (paused) {
      title.showPause();
      audio.setRotor(false);
    } else {
      title.hidePause();
      audio.setRotor(true);
    }
  };

  title.showTitle();
  hud.setVisible(false);
  minimap.setVisible(false);
  touch.setVisible(false);

  touch.onShop = () => {
    if (landed && !paused && !gameOver) shop.toggle();
  };
  touch.onPause = () => setPaused(!paused);
  debrief.onRestart = () => window.location.reload();

  title.onStart = (chosen) => {
    if (chosen !== null && chosen !== seed) {
      // A different world needs a fresh generation pass; reload with the seed.
      window.location.search = `?seed=${chosen}`;
      return;
    }
    started = true;
    paused = false;
    title.hideTitle();
    hud.setVisible(true);
    minimap.setVisible(true);
    audio.setRotor(true);
  };
  title.onResume = () => setPaused(false);
  title.onQuit = () => window.location.reload();

  window.addEventListener('keydown', (event) => {
    if (!started) {
      title.typeSeed(event.code === 'Backspace' ? 'Backspace' : event.key);
      if (event.code === 'Enter') title.onStart?.(null);
      return;
    }

    if (event.code === 'F3') {
      debug.visible = !debug.visible;
      event.preventDefault();
      return;
    }

    if (event.code === 'KeyB' && landed && !paused) {
      shop.toggle();
      event.preventDefault();
      return;
    }

    if (event.code === 'Escape') {
      if (shop.isOpen) shop.hide();
      else setPaused(!paused);
      event.preventDefault();
    }
  });

  const loop = new GameLoop(
    (dt) => {
      const active = started && !paused && !gameOver;

      if (active) {
        // The shop is a modal pause: no flight input while it is open.
        if (!shop.isOpen) {
          const move = Input.axis();
          command.move.x = move.x;
          command.move.y = move.y;
          command.aim = Input.hasMouseAim ? Input.aimWorld(camera) : null;
        } else {
          command.move.x = 0;
          command.move.y = 0;
          command.aim = null;
        }

        heli.grounded = landed;
        heli.update(command, dt);
        nudging = applyBorderNudge(heli, dt);

        alarms.update(dt);
        spawner.update(heli.alive ? heli.position : null, dt);
        missionSystem.updateOwnedEntities(dt);
      }

      targets.length = 0;
      if (heli.alive) targets.push(heli);
      spawner.collectTargets(targets);
      missionSystem.collectTargets(targets);

      if (active) {
        poisInWindow(noise, base.position, heli.position.x, heli.position.y, 2400, missionPois);
        missionSystem.update(missionPois, targets, dt);

        spawner.updateEntities(
          heli.alive ? heli.position : null,
          heli.velocity,
          heli.alive ? heli : null,
          targets,
          dt,
        );

        collisions.update(
          heli.alive ? heli : null,
          targets,
          ramDamageOf,
          economy.stats.collisionResist,
          dt,
        );

        const wasLanded = landed;
        landed = base.update(
          heli.alive ? heli : null,
          targets,
          (fraction) => combat.addAmmoFraction(fraction),
          dt,
        );

        // Undock: push purchased upgrades to the airframe (SPEC §7.2).
        if (!landed && wasLanded) {
          combat.applyStats(economy.stats);
          heli.applyStats(economy.stats);
          shop.hide();
        }

        pickups.update(heli.alive ? heli.position : null, heli.radius, sink, dt);

        // Missile-warning receiver: only fitted once purchased (SPEC §7.2).
        const warnRange = economy.stats.warningRange;
        if (warnRange > 0 && heli.alive) {
          const inbound = projectiles.nearestIncoming(heli, warnRange);
          if (inbound) {
            warningAngle = angleOf({
              x: inbound.position.x - heli.position.x,
              y: inbound.position.y - heli.position.y,
            });
            audio.setWarning(true);
          } else {
            warningAngle = null;
            audio.setWarning(false);
          }
        } else {
          warningAngle = null;
          audio.setWarning(false);
        }
      }

      // Runs even once dead, with no shooter: rounds already in the air still
      // fly out and expire, and the stale missile lock is released.
      combat.update(active && heli.alive && !shop.isOpen ? heli : null, targets, dt);
      effects.update(dt);

      Input.endFrame();
    },
    (alpha, frameDt) => {
      heli.render(alpha);
      // Camera smoothing is presentation, so it runs per frame, not per sim step.
      camera.follow(heli.position, heli.velocity, frameDt);
      layers.applyCamera(camera);

      terrain.update(camera);
      chunks.update(camera);

      if (started) {
        hud.update(
          heli,
          combat,
          economy,
          missionSystem,
          Input.pointerX,
          Input.pointerY,
          app.screen.width,
          app.screen.height,
          warningAngle,
          landed,
          nudging,
        );

        minimap.update(
          heli,
          economy.stats.radarRange,
          targets,
          economy.discovered,
          missionPois,
          missionSystem,
          base.position.x,
          base.position.y,
        );

        // On-screen controls appear only once a touch is seen, and stand down
        // whenever a modal owns the screen (it supplies its own buttons).
        const wantTouch = Input.touchDetected && !paused && !gameOver && !shop.isOpen;
        if (wantTouch !== touch.isVisible) touch.setVisible(wantTouch);
        touch.setLanded(landed);
      } else if (touch.isVisible) {
        touch.setVisible(false);
      }

      if (debug.visible) {
        const biome = biomeAt(noise, heli.position.x, heli.position.y);
        debug.position.set(12, app.screen.height - 92);
        debug.text =
          `fps ${loop.stats.fps.toFixed(0)}  spd ${heli.speed.toFixed(0)}  seed ${seed}\n` +
          `pos ${heli.position.x.toFixed(0)},${heli.position.y.toFixed(0)}  biome ${biome}\n` +
          `units ${spawner.unitCount}  structs ${spawner.structureCount}  pois ${spawner.activePoiCount}  ` +
          `alarms ${alarms.activeCount}  proj ${projectiles.activeCount}  fx ${effects.activeCount}\n` +
          `kills ${killCount}  drops ${pickups.activeCount}  flares ${Math.floor(combat.flares)}`;
      }

      if (gameOver && !debrief.isOpen) {
        hud.setVisible(false);
        minimap.setVisible(false);
        debrief.show({
          cause: gameOver,
          kills: killCount,
          cashEarned: economy.cash,
          reputation: economy.reputation,
          powsRescued,
          civilianLosses,
          missions: missionSystem.log,
        });
      }
    },
  );

  app.ticker.add((ticker) => loop.frame(ticker.deltaMS / 1000));
  // Renderer resize fires AFTER `app.screen` updates; the raw window event does
  // not, which left panels centred for the previous viewport size.
  app.renderer.on('resize', relayout);

  // Read-only state for automated verification.
  Reflect.set(window, '__thunder', {
    seed,
    heli,
    camera,
    combat,
    economy,
    spawner,
    missions: missionSystem,
    debrief,
    title,
    hud,
    minimap,
    audio,
    alarms,
    projectiles,
    pickups,
    effects,
    base,
    shop,
    start: () => title.onStart?.(null),
    isPaused: () => paused,
    isStarted: () => started,
    isLanded: () => landed,
    warningAngle: () => warningAngle,
    biomeAt: (x: number, y: number) => biomeAt(noise, x, y),
    isRoad: (tx: number, ty: number) => roads.isRoad(tx, ty),
    counts: () => ({ chunks: chunks.residentCount, tiles: terrain.cellCount }),
    poisNear: (reach: number) =>
      poisInWindow(noise, base.position, heli.position.x, heli.position.y, reach, []).map((poi) => ({
        id: poi.id,
        kind: poi.kind,
        x: Math.round(poi.x),
        y: Math.round(poi.y),
        threat: Number(poi.threat.toFixed(2)),
        placements: poi.placements.length,
      })),
    missionOffers: (reach: number) =>
      poisInWindow(noise, base.position, heli.position.x, heli.position.y, reach, []).map((poi) => ({
        id: poi.id,
        kind: poi.kind,
        mission: missionKindFor(poi),
        x: Math.round(poi.x),
        y: Math.round(poi.y),
      })),
    stats: () => ({
      units: spawner.unitCount,
      structures: spawner.structureCount,
      pois: spawner.activePoiCount,
      alarms: alarms.activeCount,
      kills: killCount,
      civilianLosses,
      powsRescued,
      reputation: economy.reputation,
      cash: economy.cash,
      armor: heli.armor,
      fuel: heli.fuel,
      maxArmor: heli.maxArmor,
      maxFuel: heli.maxFuel,
      flares: combat.flares,
      projectiles: projectiles.activeCount,
      drops: pickups.activeCount,
      landed,
      gameOver,
    }),
  });
}

/** Minimal Pixi-drawn progress bar shown before the art-based UI is available. */
async function loadWithProgress(app: Application): Promise<void> {
  const width = 420;
  const height = 10;
  const overlay = new Container();
  const track = new Graphics()
    .rect(0, 0, width, height)
    .fill({ color: 0x000000, alpha: 0.55 })
    .stroke({ color: SAND_DARK, width: 2 });
  const fill = new Graphics();

  overlay.addChild(track, fill);
  overlay.x = Math.round((app.screen.width - width) / 2);
  overlay.y = Math.round(app.screen.height / 2);
  app.stage.addChild(overlay);

  const draw = (fraction: number): void => {
    fill.clear();
    if (fraction > 0) {
      fill.rect(2, 2, (width - 4) * fraction, height - 4).fill(TEAL);
    }
  };
  draw(0);

  await Assets.load(draw);

  app.stage.removeChild(overlay);
  overlay.destroy({ children: true });
}

boot().catch((error: unknown) => {
  console.error('[apache-thunder] boot failed', error);
  const message = error instanceof Error ? error.message : String(error);
  document.body.innerHTML =
    `<pre style="color:#cc4334;font:14px monospace;padding:24px;white-space:pre-wrap">` +
    `boot failed: ${message}</pre>`;
});
