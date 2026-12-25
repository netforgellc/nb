# Apache Thunder — Implementation Plan

Companion to `SPEC.md`. Turns the spec into an ordered, buildable sequence.
All art in `public/assets/` is final (see `ART_REQUEST.md`); this plan covers
**code only**. Audio is stubbed until M6.

Status legend: `[ ]` todo · `[~]` in progress · `[x]` done.

---

## 0. Ground Rules & Conventions

- **TypeScript strict** everywhere (`"strict": true`, `noUncheckedIndexedAccess`,
  `exactOptionalPropertyTypes`). No `any` outside typed adapter boundaries.
- **PixiJS v8** for rendering only. No game logic in display objects; entities
  own a plain state struct plus a `view` (Pixi `Sprite`/`Container`) they sync.
- **Determinism:** every world/gameplay random draw goes through a seeded PRNG
  (`core/rng.ts`). No bare `Math.random()` in `world/`, `systems/`, `entities/`.
- **Data-driven tuning:** all numeric balance lives in `src/data/*` tables, never
  inline in systems. One edit site per tunable.
- **Units:** world units == pixels at zoom 1.0. `TILE = 128`. Y down. Angle 0 =
  pointing **up/north** (matches art authoring); clockwise positive.
- **World:** `WORLD_SIZE = 16384` (units, square) as the current default, chosen
  to be **scaled up further** (32768²+). Nothing may allocate O(world): all
  world state is lazily derived per chunk from `(seed, cx, cy)`. Memory and
  per-frame cost track the **visible window**, never the map area. `WORLD_SIZE`
  is a single `data/tuning.ts` constant; doubling it must require no other edit.
- **Update/render split:** fixed-timestep simulation (60 Hz) with render
  interpolation; Pixi ticker drives frames, an accumulator drives sim steps.
- **No new markdown/doc files** unless the spec asks. Code + this plan only.

### Canonical palette (mirror of `tools/generate_art.py`, for HUD/vector UI)
```
sand #CAA669  sandLight #E6C789  sandDark #967146  olive #525B3D
gun #2D3537   steel #7A827E      rust #8A482F      red #CC4334
teal #2DBCBC  gold #F3BF42       white #F2EEDB     water #287489
```
Friend = teal/blue · Enemy = red · Objective = gold · Neutral = white.

---

## 1. Scaffolding (pre-M0)

**Goal:** installable, hot-reloading Vite + Pixi app that boots to a black canvas.

Tasks:
- [x] `package.json` — deps: `pixi.js@^8`, `howler`, `simplex-noise`,
  `alea`; dev: `vite`, `typescript`, `@types/howler`, `vite-plugin-checker`.
  Scripts: `dev`, `build`, `preview`, `typecheck`.
- [x] `tsconfig.json` — strict flags above; `moduleResolution: bundler`;
  path alias `@/* → src/*`.
- [x] `vite.config.ts` — root at repo, `publicDir: public`, alias, checker plugin.
- [x] `index.html` — single `#app` mount, `<script type=module src=/src/main.ts>`.
- [x] `src/main.ts` — create `PIXI.Application` (resizeTo window, `antialias:false`
  for crisp pixels, `roundPixels:true`), append canvas, kick the loader → loop.
- [x] `.gitignore` — `node_modules`, `dist`.

**Acceptance:** `npm run dev` serves a full-window canvas; `npm run typecheck`
clean.

---

## 2. Core Engine (`src/core/`)

Built once, consumed by every milestone. Implement alongside M0.

| File | Responsibility | Key API |
| --- | --- | --- |
| `rng.ts` | seedable PRNG + spatial hash | `makeRng(seed)`, `hash2(seed,x,y)→rng`, `range/int/pick/chance` |
| `input.ts` | keyboard/mouse (+gamepad stub) polled state | `Input.axis()`, `Input.aimWorld(cam)`, `Input.pressed(action)`, edge events |
| `camera.ts` | follow target with velocity lead + clamp to world | `Camera.follow(pos,vel,dt)`, `worldToScreen`, `screenToWorld` |
| `loop.ts` | fixed-step accumulator + interpolation alpha | `GameLoop(update(dt), render(alpha))` |
| `assets.ts` | typed asset manifest, load, grid-sheet slicing | `Assets.load()`, `tex(id)`, `frames(id)` |
| `save.ts` | localStorage schema + migration guard | `Save.load()`, `Save.write(state)`, versioned |
| `math.ts` | vec2 helpers, lerp, angleTo, clamp, aabb, wrapAngle | pure functions |

**Input mapping** (from SPEC §4.4): move `WASD/Arrows`, aim = mouse world pos,
chain gun `Space`/LMB, rockets `E`/RMB, missiles `Q`/MMB, cycle target `Tab`,
map/pause `M`/`Esc`. Gamepad is a nice-to-have adapter behind the same `action`
enum.

**Save schema v1** (`save.ts`):
```ts
interface SaveV1 {
  version: 1;
  seed: number;
  cash: number;
  reputation: number;
  upgrades: Record<UpgradeId, number>; // tier per upgrade
  discovered: number[];                // POI ids revealed on minimap
}
```

**Asset manifest** (`assets.ts`) — declare every path from `ART_REQUEST.md`.
Animation sheets are sliced into frame arrays at load:

| id | path | grid | frame size | frames |
| --- | --- | --- | --- | --- |
| `fx.explosion_small` | effects/explosion_small.png | 4×4 | 128 | 16 |
| `fx.explosion_large` | effects/explosion_large.png | 4×4 | 256 | 16 |
| `fx.smoke_puff` | effects/smoke_puff.png | 4×1 | 128 | 4 |
| `fx.dust` | effects/dust.png | 4×1 | 128 | 4 |
| `fx.splash` | effects/splash.png | 4×1 | 128 | 4 |
| `fx.hit_spark` | effects/hit_spark.png | 4×1 | 64 | 4 |
| `ui.blips` | ui/blips.png | 4×1 | 32 | 4 |
| `ui.button` | ui/button.png | 1×3 | 384×64 | 3 |
| `ui.loadbar` | ui/loadbar.png | 1×2 | 512×64 | 2 |

All other paths load as single textures. Loader shows `ui/loadbar.png` progress.

**Acceptance:** `Assets.load()` resolves every manifested path (fail loud on a
missing file); `frames('fx.explosion_small').length === 16`.

---

## 3. Rendering Layers

One `Camera`-driven world `Container` with fixed child order (SPEC §2):
```
terrain → decals/roads → ground-shadows → structures/props
        → units (y-sorted) → projectiles → effects → [screen-space] HUD
```
- Each layer is its own `Container`. Unit layer is depth-sorted by world Y each
  frame (`sortableChildren` or manual zIndex = y).
- HUD lives in a separate top-level `Container` that ignores the camera.
- Use `TilingSprite` for terrain chunks where tiles repeat; individual `Sprite`s
  for structures/units/props.

---

## 4. Milestones

Each milestone is independently runnable and demoable. Order is strict; later
milestones depend on earlier ones. Within a milestone, `[ ]` tasks may be
parallelized where files don't overlap.

### M0 — Skeleton (flight feel)
Depends on: Scaffolding, Core, Rendering.
- [x] `entities/helicopter.ts` — state: pos, vel, heading, noseAngle, vitals.
  View = `apache_body.png` + `apache_rotor.png` (spinning overlay) + separate
  `heli_shadow.png` drawn on the ground-shadow layer at a fixed offset.
- [x] `systems/physics.ts` — arcade integrator: `accel = thrust·inputDir`,
  `vel += accel·dt`, `vel *= drag^dt`, clamp to `maxSpeed`. Turning re-vectors
  thrust so reversals drift (SPEC §4.1). All constants from `data/tuning.ts`.
- [x] Nose tracks mouse (strafe) when mouse active; else follows velocity.
- [x] Camera follow with lead; temporary flat sand background to read motion.
- [x] Rotor spin + shadow offset render.

**Acceptance:** heli flies with visible inertia/drift; rotor spins; shadow
tracks; 60 fps. Demo screenshot via `browser` tool.

### M1 — World (seeded terrain + streaming)
Depends on: M0.
- [x] `world/noise.ts` — layered simplex (elevation + moisture) seeded via
  `core/rng`.
- [x] `world/biomes.ts` — (elev,moist) → biome enum → tile id. Biomes: sand,
  hardpan, rock, riverbed, scrub, water (SPEC §5). Tiles from `tiles/*`.
- [x] `world/chunks.ts` — `ChunkManager` streams 32×32-tile chunks (`4096²`
  units each; `WORLD_SIZE/4096` chunks per side — 4×4 at 16384², 8×8 at 32768²)
  in a fixed ring around the camera. Each chunk is generated on demand,
  deterministic from `(seed,cx,cy)`; off-screen chunks recycle into a bounded
  pool. **Resident chunk count is constant regardless of `WORLD_SIZE`.** Bake
  each chunk's tiles to one `RenderTexture` (single draw) rather than thousands
  of live `Sprite`s.
- [x] `world/roads.ts` — connect major POI anchors, carve road tiles
  (`road_straight/corner/tee/cross`), align center lines. Road graph queried
  per chunk (no global tile array); road segments crossing a chunk are resolved
  from the deterministic POI set, not a materialized world map.
- [x] Border: ring outer edge into water/mountain; soft "return to combat area"
  nudge + minimap clamp near edges (SPEC §5).
- [x] `water_edge.png` shoreline overlay rotated to the four coast orientations.

**Acceptance:** same seed → identical world; fly to any edge without leaving;
resident chunk/sprite/entity counts stay flat while roaming and are **unchanged
when `WORLD_SIZE` doubles** (only travel time grows); no memory growth over a
long sortie.

### M2 — Combat (weapons, first enemies, death)
Depends on: M1.
- [x] `entities/projectiles.ts` — tracer, rocket, missile, aa_missile; pooled.
  Art from `effects/*`, authored nose-up, rotated to velocity.
- [x] `systems/combat.ts` — three weapons (SPEC §4.3): chain gun (fast spread
  tracers, `muzzle_flash` at barrel), Hydra rockets (salvo + splash via
  `explosion_small`), Hellfire missiles (lock-on nearest/targeted, `Tab` cycle).
  Damage, cooldowns, ammo pools from `data/weapons.ts`.
- [x] Broad-phase hit detection via uniform-grid spatial hash (`core/rng` hash
  reused for cell keys); circle/AABB overlap.
- [x] `entities/enemies/{jeep,tank}.ts` — first two units with armor/HP; death →
  `explosion_small/large` + `wreck.png` decal + `decal_crater.png`.
- [x] `systems/effects.ts` — frame-stepped animation player for sheet FX
  (explosions, smoke, dust, splash, hit_spark), auto-despawn on last frame.
- [x] Player death: armor 0 or fuel 0 away from pad → destroyed → Game Over hook.

**Acceptance:** all three weapons fire and kill jeep+tank; splash + lock-on
work; explosions animate through all 16 frames; player can die.

### M3 — Economy loop (base, cash, shop, persistence)
Depends on: M2.
- [x] `entities/structures/base_hq.ts` — landing pad; grounded state auto
  refuel/rearm/repair over time (SPEC §5.1); friendly turrets (`friendly_turret`).
- [x] `systems/economy.ts` — cash on kill by type, loot crates, reputation
  (SPEC §7.1). Values in `data/prices.ts`.
- [x] `entities/pickups.ts` — fuel/ammo/armor/cash/pow, gentle bob; collect on
  overlap.
- [x] `ui/shop.ts` — Upgrade Shop opened at pad; all categories/tiers
  (SPEC §7.2) from `data/upgrades.ts`; spend cash; apply on undock.
- [x] `core/save.ts` wired: cash, upgrades, seed, discovered persist across
  reload.

**Acceptance:** kill → cash rises; land → refuel/rearm/repair; buy upgrade →
effect applies next undock and survives page reload.

### M4 — Content (full roster, structures, AI)
Depends on: M3.
- [x] Remaining units: infantry, apc, sam_mobile, patrol_boat, enemy_heli
  (SPEC §6.1) — each with behavior + threat tuning in `data/units.ts`.
- [x] Remaining structures: enemy_hq, aa_turret, sam_site, bunker, radar_tower,
  fuel_depot (chain explosion + big payout), barracks (spawns infantry),
  warehouse (loot), watchtower (alarm), bridge(+destroyed), pow_camp,
  village_house (SPEC §6.2).
- [x] `systems/ai.ts` — state machine idle/patrol → alerted → engaging →
  fleeing/dead; seek/flee + separation steering; ground units path on roads;
  AA/SAM lead the target (SPEC §6.3).
- [x] `systems/spawner.ts` — bases/barracks spawn; POI threat scales with
  distance from base (SPEC §5).
- [x] Alarm propagation: watchtower/radar widen alert radius; radar boosts
  nearby enemy accuracy.

**Acceptance:** every rostered unit/structure spawns, fights, and dies with
correct payouts; alarms cascade; SAM/AA lead shots.

### M5 — Missions
Depends on: M4.
- [x] `world/pois.ts` — **region-local** Poisson-disc placement: sample POIs
  per chunk-region from `(seed, regionX, regionY)` with a small halo for
  cross-border spacing, so POI generation is O(visible regions), never O(world).
  Threat/density scale with distance from base. Stable POI ids derive from
  region coords so `discovered` persists correctly at any `WORLD_SIZE`.
- [x] `systems/missions.ts` — discover-by-proximity trigger; all 8 types
  (SPEC §8): destroy, assassination, rescue POWs, convoy interdiction, escort,
  recon, sabotage bridge, timed defense. Progress/timer/failure states.
- [x] POW rescue: land on adjacent pad, board (`pickups/pow`), fragile cargo,
  return to base.
- [x] `ui/menus.ts` Debrief/Game Over screen with payout summary.

**Acceptance:** ≥4 mission types completable end-to-end (DoD); markers appear on
approach; failure states fire correctly.

### M6 — Polish
Depends on: M5.
- [x] `ui/hud.ts` — vitals bars (armor/fuel), weapon readouts w/ icons, cash +
  reputation, objective tracker, crosshair (SPEC §9). Icons from `ui/icon_*`.
- [x] `ui/minimap.ts` — `minimap_frame` bezel, player/enemy/objective/base blips
  (`ui/blips` sheet), radar-range reveal, discovered POIs.
- [x] Missile-warning directional indicator (`ui/warning_arrow`) on SAM lock;
  flares countermeasure upgrade.
- [x] Title/menu (`ui/logo`, `ui/title_bg`, `ui/button`, `ui/panel`), Pause.
- [x] Audio via Howler.js (SPEC §10) — rotor loop, weapons, explosions, warnings,
  pickups, UI.
- [x] Balance pass across `data/*`; mobile/tablet touch input.

**Acceptance:** full DoD (SPEC §13) met; HUD/minimap/shop readable; audio wired;
plays on desktop + tablet.

---

## 5. Data Tables (`src/data/`)

Author early (stub in M0, fill per milestone). Single source of truth.

- `tuning.ts` — `TILE`, `WORLD_SIZE` (default 16384, scale-up target 32768²+),
  `CHUNK_TILES`, resident-ring radius, physics (thrust, drag, maxSpeed,
  turnRate), fuel drain, camera lead, zoom.
- `weapons.ts` — per weapon: rate, damage, capacity, range, spread, splash,
  projectile speed, lock time.
- `units.ts` — per unit: hp, armor, speed, sensor range, weapon ref, cash value,
  sprite id, threat.
- `structures.ts` — hp, role, cash value, spawn/loot behavior, sprite id.
- `upgrades.ts` — categories/tiers, per-tier effect deltas, sprite/icon.
- `prices.ts` — kill/loot/mission payouts, upgrade costs, reputation deltas.

---

## 6. Cross-Cutting Concerns

- **Object pooling:** projectiles, effects, pickups, chunk sprites — pre-allocate
  and recycle; never churn GC in the hot loop.
- **Spatial partitioning:** one uniform grid rebuilt each sim step for
  broad-phase (combat, sensors, pickups).
- **Determinism tests:** a smoke script that generates world `(seed=N)` twice and
  asserts identical tile+POI hashes.
- **Performance budget:** 60 fps with ~200 active entities; batch sprites, cap
  simultaneous effects, cull off-camera updates for distant idle units.
- **Fail-loud asset loading:** missing/renamed asset throws at boot, not silent
  blank sprite.

---

## 7. Verification Strategy

- **Per milestone:** run `npm run dev`, drive the actual game with the `browser`
  tool, capture a screenshot / interaction as proof (per harness rules for UI).
- **Determinism + tuning math:** small headless smoke checks (world hash equality,
  upgrade-delta application). No test theater — only behavior that would break.
- **`npm run typecheck`** green before each milestone is called done.
- **DoD gate (M6):** walk every SPEC §13 bullet against the running build.

---

## 8. Open Questions / Flags

- **World size — DECIDED:** overriding SPEC §5's `8192²`. Shipping at
  `WORLD_SIZE = 16384`, architected to grow (`32768²+`) by changing one
  constant. Verified: doubling it leaves resident chunk/tile counts unchanged.
- **Enemy rotor art — RESOLVED in practice:** the enemy gunship reuses
  `helicopter/apache_rotor.png` knocked back to `HELI.rotorAlpha`. It reads
  acceptably on the dark-olive airframe; the dedicated disc requested in
  ART_REQUEST §12.1 is still ungenerated and remains optional polish.
- **Audio — WIRED, FILES ABSENT:** `src/audio/audio.ts` owns rotor loop,
  weapon, explosion, pickup, lock, and RWR channels and is called from
  gameplay. No `public/assets/audio/*` files ship yet, so Howler resolves
  nothing and playback is silent by design (missing files fail quietly rather
  than blocking boot). Dropping the files in enables sound with no code change.
- **Gamepad:** still unimplemented. SPEC §4.4 marks it nice-to-have; keyboard,
  mouse, and a touch virtual-stick are all shipped and verified.

---

## 9. Suggested Execution Order (flat checklist)

1. [x] Scaffolding (§1)
2. [x] Core engine (§2) + Rendering layers (§3)
3. [x] M0 Skeleton
4. [x] M1 World
5. [x] M2 Combat
6. [x] M3 Economy
7. [x] M4 Content
8. [x] M5 Missions
9. [x] M6 Polish → DoD sign-off
