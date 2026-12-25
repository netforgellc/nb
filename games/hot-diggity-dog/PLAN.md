# Hot Diggity Dog — Implementation Plan

Derived from `SPEC.md` (778 lines, 18 sections) and the art actually on disk.
Graphical work items referenced here are specified in **`ART.md`**.

---

## 1. Status snapshot

| Area                      | State                                                                  |
| ------------------------- | ---------------------------------------------------------------------- |
| `SPEC.md`                 | Complete — gameplay, systems, art, audio, UX, perf, milestones         |
| `art/src/**`              | 75 production SVG masters + `style-guide.svg`                          |
| `art/asset-manifest.json` | Atlas groups: gameplay 57, ui 15, meta 3                               |
| `art/skins.json`          | 7 skin tint/overlay definitions                                        |
| `art/preview.html`        | Visual review surface, 75/75 assets load                               |
| Code                      | **None.** No `package.json`, `src/`, `public/`, tsconfig, or toolchain |
| Audio                     | **None.** No files, no manifest                                        |
| Fonts                     | **None.** Fredoka / Nunito not vendored                                |

---

## 2. Conflicts found in review, and their resolutions

These are genuine mismatches between the spec and the delivered art. Each is decided
here so implementation never stalls on them.

| #   | Conflict                                                                                                                                     | Resolution                                                                                                                                                                                 |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| C1  | Appendix B names `ui_btn_primary`; file is `ui/button-primary.svg`                                                                           | Derive atlas keys mechanically: `prefix + '_' + filename.replace('-','_')`, prefix map `dog→dog, pickups→pickup, environment→env, ui→ui, meta→meta`. **Amend Appendix B**; no alias table. |
| C2  | Appendix B expects `*_chip` frames; no chip files exist                                                                                      | Build script rasterizes each of the 11 power-up SVGs a second time at 24 px into the **ui** atlas as `chip_<name>`. One source, two frames.                                                |
| C3  | §8 specifies `MeshRope`; `dog/body-segment.svg` is a rounded blob with corner rounding and a bottom shading curve — it seams when tiled      | **Discrete overlapping sprites**, sorted tail→head. Spacing `0.55 × bodyRadius` gives ~45% overlap and reads as one sausage. Rope stays a fallback needing `dog_body_strip` (ART-N1).      |
| C4  | `dog/head-base.svg` bakes a mouth curve, but `mouth.svg` + 6 `eyes-*.svg` are separate overlays — layering double-draws the mouth            | Delete the baked mouth curve from `head-base.svg` (keep nose). Face poses become purely compositional. **ART-F1**.                                                                         |
| C5  | §13.1 specifies 4 paw sprites; 1 exists                                                                                                      | Procedural — one `dog_paw` frame, `scale.x = -1` mirroring plus per-leg offset. No new art.                                                                                                |
| C6  | §13.2 requires a pickup burst per item; only a generic `bite-burst` exists                                                                   | Three category bursts (positive / danger / golden) tinted per item. **ART-N2**.                                                                                                            |
| C7  | UI assets bake live text and data ("PLAY", "SCORE 12,460", "TIER UP!", leaderboard rows, minimap dots) — they are comps, not reusable frames | Rebuild as text-free 9-slice plates; all text and data render as live DOM. **ART-F2**.                                                                                                     |
| C8  | `skins.json` points at 64×64 swatches as body overlays; swatches are thumbnails, not tileable                                                | Rebuild overlays as seamless tiling patterns. **ART-F3**.                                                                                                                                  |
| C9  | §3 scoring reads `floor(length × sizeTier × comboMult)` "accumulated" — ambiguous                                                            | Per-pickup: `score += floor(foodValue × sizeTier × comboMult)`, plus kill bonus. `bestLength` tracked separately. Locked so tests can assert it.                                           |
| C10 | §6 sketches `segments: Vec2[]` — allocates every step, contradicts §17's no-GC bar                                                           | `Float32Array` for `segments` and the path ring buffer.                                                                                                                                    |
| C11 | No audio assets exist, but M1 calls for SFX                                                                                                  | `AudioBus` loads from a manifest and no-ops cleanly when files are absent. Real SFX authoring is a separate task, not a fake stub in code.                                                 |
| C12 | No fonts vendored                                                                                                                            | Self-host Fredoka + Nunito woff2 with a CSS fallback stack. **ART-P1**.                                                                                                                    |

---

## 3. Locked technical decisions

- **Loop:** fixed step `1/60`, accumulator clamped to `0.25 s`, render interpolation via `alpha`. Sim never reads render state.
- **Determinism:** all randomness through `world.rng` (mulberry32). No `Math.random`, no wall-clock inside the sim.
- **Hot data:** `PathBuffer` is a `Float32Array` ring with cumulative arc-length; `segments` is a `Float32Array`. Vectors, particles, and view objects pooled.
- **Broad phase:** uniform-grid spatial hash rebuilt per step over _segments_ (~1k entries at 25 bots). Heads are the only active queries.
- **Renderer:** PixiJS v8, 7 layers per §8. Verify `Application.init()` and `ParticleContainer` against installed types, not memory.
- **UI:** hand-rolled reactive store + DOM overlay on top of the canvas. No framework.
- **Art pipeline:** `@resvg/resvg-js` (deterministic, headless) + `maxrects-packer` + `sharp` → Pixi v8 spritesheet JSON. Padding 4, extrude 2 so `feDropShadow` bleed is not clipped.
- **Asset lanes:** vector masters in `art/src/**/*.svg`; raster-origin masters in `art/gen/**/*@3x.png`. The build script consumes both.

---

## 4. Phases

```mermaid
graph LR
  P0[P0 Scaffold + atlas] --> P1[P1 Sim core]
  P1 --> P2[P2 Render + input]
  P2 --> P3[P3 Dog view + juice]
  P2 --> P4[P4 Arena + powerups + AI]
  P3 --> P5[P5 Shell + polish]
  P4 --> P5
```

### P0 — Scaffold and art pipeline — **DONE**

Blocks everything else.

- `package.json`, `tsconfig.json` (strict, `noUncheckedIndexedAccess`), `vite.config.ts`,
  ESLint flat config, Prettier, Vitest.
- `tools/build-atlas.ts` + `tools/atlas-keys.ts` — discovers assets from the group
  directories, rasterizes SVG masters with `@resvg/resvg-js`, downscales `@3x` raster
  masters, packs with `maxrects-packer`, composites with `sharp`. Emits
  `public/atlas/{game,ui}@{1,2}x.{png,json}`, `public/textures/<key>@{1,2}x.png`, and
  `src/generated/atlas-keys.ts`.
- `src/main.ts` — atlas verification boot; asserts every generated key resolves. Replaced by
  the real renderer in P2.
- `tests/atlas-build.test.ts` — 11 tests over key derivation and the built output.

**Two decisions added during P0:**

- **D1 — Discovery over inventory.** The manifest was a hand-maintained file list that had
  already gone stale (it still named the ten UI comps ART-F2 deleted). It is now schemaVersion 2:
  groups, routing, standalone list, chip sources, fonts. Assets are discovered from disk, so
  a file cannot be silently omitted.
- **D2 — Standalone textures.** Seamless tiles and fullscreen quads must not be atlassed —
  atlas frames cannot wrap-repeat. `env_grass_tile`, `env_vignette`, the four
  `dog_pattern_*` overlays, and the whole `meta` group emit as standalone PNGs.

**Result:** 80 atlas frames (69 assets + 11 generated chips) across `game` (1024×512 @1x)
and `ui` (1024×1024 @1x), plus 10 standalone textures. Browser boot resolves **80/80 keys
with zero console errors**; grass wrap-sampling and Fredoka/Nunito rasterization both
confirmed. `npm run typecheck`, `npm test` (11 passed), `npm run lint`, and `vite build`
are all clean.

### P1 — Deterministic sim core (M0 logic) — **DONE**

- `core/`: `rng.ts` (mulberry32, restorable state), `math.ts`, `pathBuffer.ts`,
  `spatialHash.ts`, `events.ts`, `World.ts`, `step.ts`.
- `config/GameConfig.ts` — every §3 number and the 6-row tier table.
- `entities/Dog.ts`, `entities/Pickup.ts`.
- `systems/`: `steeringSystem`, `boostSystem`, `bodyFollowSystem`, `collisionSystem`,
  `scoreSystem`, `deathSystem`.
- `tools/bench-step.ts` (`npm run bench`) — step cost against the §17 budget.

**Three decisions added during P1:**

- **D3 — Boost and death moved forward from P3/P4.** `boostSystem` and `deathSystem` are
  small and gameplay-critical: without them P2's input would set a flag with no effect and
  collision could not resolve. P1 now owns the whole single-player sim; P3 is purely view
  and juice.
- **D4 — Head-to-head resolves before head-to-body.** Found by a failing test, not review.
  A dog's neck segments sit under its own head, so at spawn (or any time segments bunch) the
  spatial hash could surface a body segment before the neck and a genuine head-on would
  resolve as head-into-body — the _bigger_ dog dying, decided by bucket order. Head circles
  are now compared directly, before any body scan. Locked by a regression test.
- **D5 — No `pool.ts`.** Path buffers and segment arrays are allocated once per dog and
  pickups recycle through a free list in `World.ts`. A separate pooling module had no
  remaining caller.

**Result:** 63 tests pass, including the golden-seed gate (identical state after 600 steps
with three dogs, 240 pickups, scripted steering and boost) and a guard asserting that run
actually eats, tiers up, and drops scatter, so the determinism check cannot go vacuous.
Measured step cost at 26 dogs / 6552 segments / 800 pickups: **mean 0.171 ms, p99 0.448 ms
— 5.7% of the 3 ms budget.**

**Deferred to P4 with their systems:** `spawnSystem`, `aiSystem`, `powerupSystem`, bot
respawn. Power-up _kinds_ exist as spec data; nothing spawns one, so no effect is silently
skipped.

### P2 — Render and playable grey-box (M0 complete) — **DONE**

- `render/`: `Renderer.ts` (7 layers, culling, interpolation snapshots), `Camera.ts`
  (look-ahead, critically damped `smoothDamp`, tier zoom, trauma shake), `ArenaView.ts`,
  `PickupView.ts`, `DogView.ts`.
- `input/`: `inputMath.ts` (pure geometry), `InputManager.ts` (mouse, keyboard, touch stick),
  `systems/inputSystem.ts`.
- `game/Game.ts` — round lifecycle, fixed-step loop, death restart, camera trauma from events.
- `core/step.ts` gained a `beforeStep` hook so input sampling and snapshot capture happen at
  the right instant, making the leftover accumulator a true interpolation alpha.

**Two decisions added during P2:**

- **D6 — Art content metrics are generated, not guessed.** The head rendered visibly tiny
  because the masters carry transparent padding: the skull fills ~55% of its 128 px frame, so
  scaling the frame box to the collision diameter drew a head half the intended size. The
  build now measures each frame's opaque bounds with `sharp.trim` and emits
  `src/generated/art-metrics.ts`; views scale by measured content. One factor per rig keeps
  every attached part at its drawn proportion, and P3 gets exact anchors for paws and ears.
- **D7 — `npm run dev` self-heals its generated inputs.** `src/generated/` is gitignored build
  output that `DogView` imports, so a fresh clone would fail to boot. `predev` runs the atlas
  build with `--if-missing`, paying the cost once instead of on every dev start.

**Accept — verified in a real browser, not asserted:** mouse and keyboard steering both drive
heading; boost drains length and refuses below the minimum; planted food is eaten (len 6→19,
score 39, combo ×4); the fence ring draws at the boundary (9 posts culled in); wall contact
kills, shakes the camera, and scatters 3 pickups; the round restarts after the delay. A
10-second sustained run at tier 5 held **60 fps with ~200 pickups drawn and zero console
errors**, interpolation alpha stayed inside [0, 1), and the dog crossed its own body without
dying.

**Known polish item for P3:** fence segments are rotated tangentially, so pickets point
radially outward. It reads correctly as a top-down boundary but fights the art's 15° tilt; the
art direction wants a proper ring band.

### P3 — Dog view and juice (M1) — **DONE**

- `render/rigAnimation.ts` — pure trot, expression, stretch, ear-flap, and wag math.
- `render/DogView.ts` — 4-paw procedural trot, ear flap from angular velocity, 5 reachable eye
  states with blink, tongue on boost/eat, squash/stretch, tier pop.
- `render/ParticleFx.ts` — fixed-capacity pool; bite, golden, boost, tier-up, death bursts.
- `ui/Hud.ts`, `ui/store.ts`, `ui/Minimap.ts`, `src/hud.css` — DOM overlay with score, length,
  tier, draining combo meter, boost bar, callouts, death panel, circular minimap.
- `audio/cues.ts` + `audio/AudioBus.ts` — event→cue routing with combo pitch; silent until the
  SFX set exists (C11), routing covered by tests so it cannot rot.
- `ArenaView` boundary glow ramps in over the last 520 wu, using the previously unused
  `env_fence_danger_overlay`.

**Three decisions added during P3:**

- **D8 — the UI atlas is gone; DOM-facing art ships standalone.** The HUD is a DOM overlay per
  §8/§15, and CSS cannot slice an atlas frame for 9-slice `border-image`. Packing UI art was
  therefore unusable by its only consumer. `ui`, `meta`, and the chips now emit individual
  files; the atlas is gameplay-only (58 frames) and a test asserts no `ui_*`, `chip_*`, or
  `meta_*` key is ever packed.
- **D9 — rig pivot is the skull centre, and icons are sized against the head.** Verification at
  3.2× zoom exposed two mistakes: the head pivoted about its snout, so the skull sat off the
  collision circle, and the eye/tongue art are standalone icons whose natural size has no
  relation to a 128 px head, so inheriting the art-to-world factor drew them at icon
  proportions. Pivot moved to the skull centre; eyes and tongue now span a fixed fraction of
  head width from measured content.
- **D10 — callouts are capped and combos announce only on the climb.** A ×5 chain produced
  eight stacked banners covering the arena. The stack caps at 3 and a combo announces only when
  the multiplier increases, resetting when the chain lapses.

**Accept — verified in a real browser:** three successive frames show the paw cycle advancing
with distance travelled (diagonal pairs alternating); tier-up shows the expanding ring plus
confetti with `TIER 3!`/`TIER 4!` callouts; boost shows the tongue out, dust puffs behind the
head, stretched body, and a brightened bar while length drains. HUD matched sim exactly
(score 108, length 68, tier 4, combo ×5). **347 s of continuous play across multiple round
restarts held 60 fps with heap flat at 15 MB, the particle pool capped at 37 of 400, and
`dogViews`/`snapshots` at 1 — no leak on restart, zero console errors.**

**Deferred with their systems:** status chips and the leaderboard need power-ups and rivals, so
they land in P4 rather than shipping as permanently empty HUD furniture. The `dizzy` expression
is wired but unreachable until debuffs exist.

**Raised for art:** ART-N4 (top-down boundary ring band) replaces the radially-rotated pickets.

### P4 — Arena, power-ups, AI (M2) — **DONE**

- `entities/Effect.ts`, `systems/powerupSystem.ts` — all 6 positive + 5 negative pickups,
  timed effects, per-axis modifiers, refresh/cancel/Star-clear rules, Rotten instant shrink,
  Bacon/Vacuum food movement, Mustard slicks.
- `systems/spawnSystem.ts` — immediate round prefill, density target, rate-limited refill,
  Poisson power-up arrivals, field budget, safe spawn clearances, golden-dog events.
- `systems/aiSystem.ts` — 25 named bots, four personalities, `FORAGE / HUNT / FLEE / PANIC`,
  20 Hz decisions, three multi-depth whiskers, wall avoidance, lead pursuit, respawn.
- `config/modes.ts` — Solo Romp (25 bots, endless) and Time Attack (12 bots, 180 s, 1.8×
  food, 1.6× power-up budget).
- `render/DecalView.ts`, status chips, pinned-player leaderboard, timer/round-end panel,
  kill/golden/power-up callouts, mustard danger decals.

**Three decisions added during P4:**

- **D11 — prefill once, refill slowly.** The correct 14/s maintenance budget left a fresh
  round staring at bare grass for minutes. A round now bulk-fills to its density target once;
  the budgeted refill still governs the live economy. Solo opens at ~2400 food + 26 power-ups;
  Time Attack at ~4340 + 42.
- **D12 — events are consumed after every fixed step, not after the frame.** On a frame that
  advances twice, step two clears step one's queue. A Chili cancellation changed sim state but
  lost its callout. `advanceWorld` now has an `afterStep` hook and the Game consumes every event
  exactly once; a two-step regression test locks the bite event.
- **D13 — partial boost debt survives button release.** Resetting it let tapped boosts drain
  length without ever dropping food, leaking mass out of the arena. Fractional debt now carries
  across taps until a whole segment returns as scatter.

**Accept — verified in a real browser:** Watermelon produced 1.5× speed, Chili cancelled it
back to neutral with a delivered `Slow CANCELLED` callout; Pizza/Bacon/Bone/Mustard coexisted,
the HUD showed only the newest three chips, Mustard laid 15+ slicks, and Star removed Bone while
preserving the three positives and enabling phasing. Time Attack opened at **3:00 with 4343
food and 42 power-ups**, counted to 0:00, froze the round, and showed `Time's up`.

A 60-second Solo run held **60 fps at all 12 samples**, maintained ~2400 field items, exercised
all four bot states, showed deaths and respawns, and logged zero console errors. The steady-state
headless arena at 26 dogs / ~2000 pickups / the full 240-slick cap measures about **0.16 ms
mean and 0.45 ms p99** versus the 3 ms budget. Rare Windows/GC scheduling outliers have ranged
from 3–11 ms across separate 3600-sample runs; they are not reflected in p99. **141 P4-era
tests passed**, including every cancel/refresh rule,
Star clearing, score ×2, reversed controls, phasing, magnet/repel, lingering slick slow, spawn
budgets, all AI states, respawn, and multi-step event delivery.

### P5 — Shell and polish (M3 code complete; two external asset blockers)

- `ui/Menus.ts`, `menu.css` — boot splash, main menu, name entry, mode cards, settings,
  cosmetics, countdown, pause, game-over summary, replay/menu flow.
- `ui/settings.ts` — validated/localStorage-backed profile and accessibility settings.
- `config/skins.ts` + atlas derivation — seven skin previews and seven build-time body textures;
  pattern marks are alpha-clipped to the rounded sausage at no runtime draw-count cost.
- Visible mobile joystick, independent boost button, pause control, handedness swap, responsive
  phone HUD, first-run 15-second onboarding with skip/completion persistence.
- Reduce motion, high contrast, HUD scale, input sensitivity/invert, master/SFX/music sliders,
  keyboard focus states, form-control key isolation, auto-pause on tab hide.
- HUD text/leaderboard writes are cached and the minimap runs at 30 Hz.
- Playwright smoke lane uses installed Chrome: lifecycle flow plus a real 60-second 25-bot FPS
  run.

**Four decisions added during P5:**

- **D14 — explicit lifecycle, no auto-restart.** The runtime now freezes simulation in
  `menu / countdown / paused / gameOver`; death and Time Attack end at a summary with Play Again
  and Main Menu instead of silently replacing the round.
- **D15 — skins are derived at build time.** Pixi tint multiplies the orange source and turns
  green/blue skins muddy; runtime pattern overlays add a draw per segment and need masks.
  `build-atlas` recolours the source SVG gradients, composites the seamless pattern, clips it to
  body alpha, and packs one final texture per skin.
- **D16 — gameplay keys yield to forms.** The global WASD handler swallowed the `s` in
  `Relish`; keyboard controls now ignore inputs, textareas, selects, and editable content.
- **D17 — touch boost is independent.** The dedicated button originally set `touchBoost`, but
  sampling ignored it unless a joystick pointer was also active. A separate touch branch now
  drives boost correctly with one thumb.

**Accept — verified:** desktop flow Boot → Menu → settings/cosmetics → Time Attack → countdown
→ onboarding → pause/resume → wall death → ranked summary → replay/menu completed with persisted
`Relish` + Neon settings and zero console errors. At 390×844: zero horizontal overflow, right-
handed controls swapped, joystick changed heading, dedicated boost activated, leaderboard/debug
collapsed, and the derived Neon skin rendered in-game. Uninterrupted onboarding completed and
persisted at 15 s; interrupted onboarding correctly returned next round.

Playwright: lifecycle smoke passed; **25-bot arena held ≥55 FPS for all twelve 5-second samples
over 60 seconds**, zero browser errors. **154 unit/integration tests pass across nine files.**

**Later change, D18 — the body is a ribbon, not sprites (replaces C3 and D15).** Overlapping
sprites each brought an outline and a highlight, so a dog read as a caterpillar and its shading
swung round with the head. One ribbon per dog follows the spine, keeps toppings continuous, and
costs one draw per dog instead of one sprite per segment.

**External ship blockers:** no authored SFX/music files exist (AudioBus/cue routing/settings are
complete but deliberately silent), and ART-N4 boundary-ring art has not been delivered; the
current danger-glowing radial fence remains the verified fallback.

---

## 5. Verification strategy

- **Sim:** Vitest golden-seed snapshots and rule-level unit tests. Determinism is the contract.
- **Visual and interactive:** the `browser` tool drives the real game; screenshots are the proof for anything visual. No UI change is called done on the strength of a passing unit test.
- **Perf:** Playwright run asserting frame time and absence of console errors, per §17.

## 6. Risks

| Risk                                                              | Mitigation                                                                         |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `resvg` fidelity on `feDropShadow` / `feGaussianBlur` (32 assets) | Caught at P0 by visual diff against `art/preview.html`; ART-F4 hardens the sources |
| Draw count at tier 6 with 25 bots                                 | Viewport culling plus segment LOD (skip every Nth segment on distant dogs)         |
| Pixi v8 API churn                                                 | Verify against installed type definitions before writing render code               |
| Mobile thermal throttling                                         | Particle and entity caps behind a quality tier, chosen at boot                     |

## 7. Spec amendments this plan requires

1. Appendix B — atlas key convention updated to the derived form (C1).
2. §8 — body rendering documented as discrete overlapping sprites, rope noted as the fallback (C3).
3. §13 — chip frames documented as build-generated, not authored (C2).
4. §3 — scoring formula stated per-pickup (C9).
5. §6 — `segments` and path buffer documented as `Float32Array` (C10).
