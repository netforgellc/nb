/**
 * Typed asset manifest, loader, and sprite-sheet slicing.
 *
 * Every path in ART_REQUEST.md is declared here. Loading is FAIL LOUD: a
 * missing or renamed file throws at boot rather than silently rendering a blank
 * sprite (IMPLEMENTATION_PLAN §6).
 */

import { Assets as PixiAssets, Rectangle, Texture } from 'pixi.js';

/**
 * Asset root, derived from the deploy base (`vite.config.ts` -> `base`).
 *
 * Must stay absolute. A bare `assets/...` would resolve relative to the current
 * page URL, which silently 404s when the app is served from a subpath without a
 * trailing slash (e.g. `/apache-thunder` rather than `/apache-thunder/`).
 * `BASE_URL` is always normalised with a trailing slash by Vite.
 */
const ROOT = `${import.meta.env.BASE_URL}assets/`;

/**
 * Single-frame textures. Keys are the stable ids gameplay code refers to.
 *
 * Not listed: `units/enemy_heli_rotor.png` (ART_REQUEST §12.1) — requested but
 * not yet generated. Adding it here before the file exists would fail the boot
 * load by design.
 */
const TEXTURE_PATHS = {
  'heli.body': 'sprites/helicopter/apache_body.png',
  'heli.rotor': 'sprites/helicopter/apache_rotor.png',
  'heli.shadow': 'sprites/helicopter/heli_shadow.png',
  'heli.damage': 'sprites/helicopter/apache_damage_overlay.png',

  'unit.infantry': 'sprites/units/infantry.png',
  'unit.jeep': 'sprites/units/jeep.png',
  'unit.apc': 'sprites/units/apc.png',
  'unit.tankHull': 'sprites/units/tank_hull.png',
  'unit.tankTurret': 'sprites/units/tank_turret.png',
  'unit.samMobile': 'sprites/units/sam_mobile.png',
  'unit.patrolBoat': 'sprites/units/patrol_boat.png',
  'unit.enemyHeliBody': 'sprites/units/enemy_heli_body.png',
  'unit.enemyHeliShadow': 'sprites/units/enemy_heli_shadow.png',
  'unit.civilian': 'sprites/units/civilian.png',

  'struct.baseHq': 'structures/base_hq.png',
  'struct.enemyHq': 'structures/enemy_hq.png',
  'struct.aaTurret': 'structures/aa_turret.png',
  'struct.samSite': 'structures/sam_site.png',
  'struct.bunker': 'structures/bunker.png',
  'struct.radarTower': 'structures/radar_tower.png',
  'struct.fuelDepot': 'structures/fuel_depot.png',
  'struct.barracks': 'structures/barracks.png',
  'struct.warehouse': 'structures/warehouse.png',
  'struct.watchtower': 'structures/watchtower.png',
  'struct.bridge': 'structures/bridge.png',
  'struct.bridgeDestroyed': 'structures/bridge_destroyed.png',
  'struct.powCamp': 'structures/pow_camp.png',
  'struct.villageHouse': 'structures/village_house.png',
  'struct.friendlyTurret': 'structures/friendly_turret.png',
  'struct.rubble': 'structures/rubble.png',

  'tile.sand': 'tiles/sand.png',
  'tile.hardpan': 'tiles/hardpan.png',
  'tile.rock': 'tiles/rock.png',
  'tile.riverbed': 'tiles/riverbed.png',
  'tile.scrub': 'tiles/scrub.png',
  'tile.water': 'tiles/water.png',
  'tile.waterEdge': 'tiles/water_edge.png',
  'tile.roadStraight': 'tiles/road_straight.png',
  'tile.roadCorner': 'tiles/road_corner.png',
  'tile.roadTee': 'tiles/road_tee.png',
  'tile.roadCross': 'tiles/road_cross.png',

  'prop.palmTree': 'sprites/props/palm_tree.png',
  'prop.cactus': 'sprites/props/cactus.png',
  'prop.rockSmall': 'sprites/props/rock_small.png',
  'prop.boulder': 'sprites/props/boulder.png',
  'prop.bushDead': 'sprites/props/bush_dead.png',
  'prop.crate': 'sprites/props/crate.png',
  'prop.barrel': 'sprites/props/barrel.png',
  'prop.sandbags': 'sprites/props/sandbags.png',
  'prop.tent': 'sprites/props/tent.png',
  'prop.wreck': 'sprites/props/wreck.png',

  'fx.decalCrater': 'effects/decal_crater.png',
  'fx.muzzleFlash': 'effects/muzzle_flash.png',
  'fx.tracer': 'effects/tracer.png',
  'fx.rocket': 'effects/rocket.png',
  'fx.missile': 'effects/missile.png',
  'fx.aaMissile': 'effects/aa_missile.png',

  'pickup.fuel': 'pickups/fuel.png',
  'pickup.ammo': 'pickups/ammo.png',
  'pickup.armor': 'pickups/armor.png',
  'pickup.cash': 'pickups/cash.png',
  'pickup.pow': 'pickups/pow.png',

  'ui.iconArmor': 'ui/icon_armor.png',
  'ui.iconFuel': 'ui/icon_fuel.png',
  'ui.iconChaingun': 'ui/icon_chaingun.png',
  'ui.iconRockets': 'ui/icon_rockets.png',
  'ui.iconMissiles': 'ui/icon_missiles.png',
  'ui.iconCash': 'ui/icon_cash.png',
  'ui.iconReputation': 'ui/icon_reputation.png',
  'ui.crosshair': 'ui/crosshair.png',
  'ui.warningArrow': 'ui/warning_arrow.png',
  'ui.minimapFrame': 'ui/minimap_frame.png',
  'ui.panel': 'ui/panel.png',
  'ui.slot': 'ui/slot.png',
  'ui.logo': 'ui/logo.png',
  'ui.titleBg': 'ui/title_bg.png',
} as const satisfies Record<string, string>;

export type TextureId = keyof typeof TEXTURE_PATHS;

interface SheetSpec {
  readonly path: string;
  readonly cols: number;
  readonly rows: number;
}

/**
 * Animation / state sheets. Cell size is DERIVED from the loaded texture
 * dimensions so a re-export at a different resolution cannot desync the
 * manifest (IMPLEMENTATION_PLAN §2).
 */
const SHEET_SPECS = {
  'fx.explosionSmall': { path: 'effects/explosion_small.png', cols: 4, rows: 4 },
  'fx.explosionLarge': { path: 'effects/explosion_large.png', cols: 4, rows: 4 },
  'fx.smokePuff': { path: 'effects/smoke_puff.png', cols: 4, rows: 1 },
  'fx.dust': { path: 'effects/dust.png', cols: 4, rows: 1 },
  'fx.splash': { path: 'effects/splash.png', cols: 4, rows: 1 },
  'fx.hitSpark': { path: 'effects/hit_spark.png', cols: 4, rows: 1 },
  'ui.blips': { path: 'ui/blips.png', cols: 4, rows: 1 },
  'ui.button': { path: 'ui/button.png', cols: 1, rows: 3 },
  'ui.loadbar': { path: 'ui/loadbar.png', cols: 1, rows: 2 },
} as const satisfies Record<string, SheetSpec>;

export type SheetId = keyof typeof SHEET_SPECS;

/** Terrain tiles use nearest sampling so repeated edges never bleed. */
const NEAREST_PREFIX = 'tile.';

class AssetRegistry {
  private readonly textures = new Map<string, Texture>();
  private readonly sheets = new Map<string, Texture[]>();
  private loaded = false;

  /** Loads the whole manifest. Reports progress in [0,1] for the load screen. */
  async load(onProgress?: (fraction: number) => void): Promise<void> {
    if (this.loaded) return;

    const entries: { alias: string; src: string; sheet?: SheetSpec }[] = [];
    for (const [id, path] of Object.entries(TEXTURE_PATHS)) {
      entries.push({ alias: id, src: ROOT + path });
    }
    for (const [id, spec] of Object.entries(SHEET_SPECS)) {
      entries.push({ alias: id, src: ROOT + spec.path, sheet: spec });
    }

    for (const entry of entries) {
      PixiAssets.add({ alias: entry.alias, src: entry.src });
    }

    const aliases = entries.map((entry) => entry.alias);
    let bundle: Record<string, Texture>;
    try {
      bundle = await PixiAssets.load<Texture>(aliases, onProgress);
    } catch (cause) {
      throw new Error(`asset load failed (check paths under public/${ROOT})`, { cause });
    }

    for (const entry of entries) {
      const texture = bundle[entry.alias];
      if (!texture) throw new Error(`asset missing after load: ${entry.alias} (${entry.src})`);

      if (entry.alias.startsWith(NEAREST_PREFIX)) {
        texture.source.scaleMode = 'nearest';
      }

      if (entry.sheet) {
        this.sheets.set(entry.alias, sliceGrid(texture, entry.sheet));
      } else {
        this.textures.set(entry.alias, texture);
      }
    }

    this.loaded = true;
  }

  tex(id: TextureId): Texture {
    const texture = this.textures.get(id);
    if (!texture) throw new Error(`texture not loaded: ${id}`);
    return texture;
  }

  frames(id: SheetId): readonly Texture[] {
    const list = this.sheets.get(id);
    if (!list) throw new Error(`sheet not loaded: ${id}`);
    return list;
  }
}

/** Cuts a uniform grid into frames, left-to-right then top-to-bottom. */
function sliceGrid(sheet: Texture, spec: SheetSpec): Texture[] {
  const cellWidth = sheet.width / spec.cols;
  const cellHeight = sheet.height / spec.rows;

  if (!Number.isInteger(cellWidth) || !Number.isInteger(cellHeight)) {
    throw new Error(
      `sheet ${spec.path} is ${sheet.width}x${sheet.height}, not divisible into ${spec.cols}x${spec.rows}`,
    );
  }

  const frames: Texture[] = [];
  for (let row = 0; row < spec.rows; row++) {
    for (let col = 0; col < spec.cols; col++) {
      frames.push(
        new Texture({
          source: sheet.source,
          frame: new Rectangle(col * cellWidth, row * cellHeight, cellWidth, cellHeight),
        }),
      );
    }
  }
  return frames;
}

export const Assets = new AssetRegistry();
