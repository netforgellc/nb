# Hot Diggity Dog — Art Work Orders

Every graphical need and issue found while reviewing `SPEC.md` against the art on disk.
One entry per item: the prompt to execute it, and exactly where the result goes.

Companion documents: `SPEC.md` §12–13 (art direction), `PLAN.md` §2 (conflicts C1–C12).

---

## 0. How to use this file

### Lanes

Each item is tagged with the lane that suits it. Using the wrong lane is how a style
system falls apart.

| Lane              | Meaning                                                       | Why                                                                                  |
| ----------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `LANE: vector`    | Author or edit an SVG in `art/src/**`                         | Needed when geometry must be exact: seamless tiling, 9-slice, pivots, rig modularity |
| `LANE: image-gen` | Generate with ChatGPT image generation, then clean            | Suits illustrative one-offs where exact geometry does not matter                     |
| `LANE: procure`   | Download or license, do not draw                              | Fonts and audio                                                                      |
| `LANE: none`      | Deliberately no asset — derived at build time or procedurally | Prevents someone generating art we do not want                                       |

### Where things live

```
art/src/<group>/<name>.svg      vector masters        (dog | pickups | environment | ui | meta)
art/gen/inbox/                  raw generation output, never shipped
art/gen/<group>/<name>@3x.png   cleaned raster masters
public/fonts/                   vendored woff2
public/atlas/{game,ui,meta}.*   build output — never hand-edited
```

The P0 build script (`tools/build-atlas.ts`) **discovers** assets from the group
directories, consuming both `art/src/**/*.svg` and `art/gen/**/*@3x.png`. Dropping a file
into the right directory is enough to ship it — there is no inventory to update.
`art/asset-manifest.json` holds only routing and exceptions: which groups pack into which
atlas, which assets stay standalone, the chip source list, and font paths.

Two cases still need a manifest edit:

- A **seamless tile or fullscreen quad** must be added to `standaloneTextures`, or it gets
  packed into an atlas where it cannot wrap-repeat.
- A **new power-up** must be added to `chips.sources` to get its 24 px HUD frame.

Shipped `@font-face` rules live in `src/styles.css`. Do not add a second copy under `art/`.

### Atlas key rule (PLAN.md C1)

`prefix + '_' + filename.replace('-','_')`, with `dog→dog, pickups→pickup,
environment→env, ui→ui, meta→meta`. So `art/src/ui/plate-button.svg` → `ui_plate_button`.

### STYLE LOCK — paste into every `image-gen` prompt

> Match the attached Hot Diggity Dog style reference exactly.
> Sunny county-fair cookout, premium mobile-casual game art. Flat shapes with restrained
> soft gradients, no realism, no 3D rendering, no photographic texture.
> Near-top-down perspective at a 15-degree tilt. Light from the upper left, soft oval
> shadow below.
> Outlines: cocoa `#3A2A1A`, thick and rounded, consistent weight.
> Palette: mustard `#FFB627`, ketchup `#E4572E`, relish `#7CB518`, toasted bun `#E8B96A`,
> frankfurter `#C1440E`, cream `#FFF6E6`, cocoa `#3A2A1A`, mint `#38B000`, danger `#B23A48`,
> gold `#FFD23F`.
> Transparent background. No text, no labels, no watermark, no border, no scene, no extra props.

**Always attach:** a PNG render of `art/src/style-guide.svg` **and** a screenshot of
`art/preview.html`. Every generation without both references drifts.

---

## F — Fixes to existing assets

### ART-F1 — Remove the baked mouth from the dog head

`LANE: vector` · Fixes PLAN.md **C4** · Blocks P0

`head-base.svg` bakes a mouth curve while `mouth.svg` and six `eyes-*.svg` exist as
overlays, so layering draws two mouths.

> Edit `art/src/dog/head-base.svg`. Delete only the baked mouth path
> `<path d="M53 97Q64 105 75 97" class="thin" fill="none"/>`.
> Keep the skull, ear highlight, cream muzzle, nose ellipse, and nose shine untouched.
> Do not change the 128×128 viewBox or the neck pivot at (64, 105) — the rig depends on both.
> Result: a face with no mouth and no eyes, so expression state is composed entirely from
> overlay layers.

**Destination:** overwrite `art/src/dog/head-base.svg` → key `dog_head_base`
**Accept:** `mouth.svg` and each `eyes-*.svg` layer over the head with no doubled linework.

---

### ART-F2 — Rebuild UI assets as text-free 9-slice plates

`LANE: vector` · Fixes PLAN.md **C7** · Blocks P3 HUD and P5 menus

Current UI files bake live text and fake data (`PLAY`, `SETTINGS`, `QUIT`,
`SCORE 12,460`, `×3`, `TIER UP!`, three leaderboard rows, three minimap dots). They are
comps. Text and data must be live DOM so they can localize, animate, and update.

> Author six text-free 9-slice plates as SVGs in the Hot Diggity Dog style: cocoa `#3A2A1A`
> rounded outline, soft drop shadow, one restrained top highlight.
> Each plate needs uniform corner radii and flat, featureless middle bands so it survives
> 9-slice stretching without distortion. Emit the slice insets as `data-slice="top right bottom left"`
> on the root `<svg>`.
>
> 1. `plate-button.svg` — 320×96, radius 44, corner inset 44. Neutral cream fill `#FFFDF5`
>    designed for runtime tinting to mustard, cream, or ketchup.
> 2. `plate-panel.svg` — 640×440, radius 36, corner inset 36. Cream `#FFF6E6` card at 94% opacity.
> 3. `plate-pill.svg` — 256×80, radius 36, corner inset 36. Cream, for HUD score and length readouts.
> 4. `plate-bar.svg` — 320×56, radius 28, corner inset 28. Cocoa track plus a separate
>    stretchable fill element, no baked fill percentage.
> 5. `plate-ribbon.svg` — 420×120, gently arched top and bottom edge, corner inset 60.
>    Mustard fill, for callout toasts.
> 6. `minimap-bezel.svg` — 192×192. Cream ring, cocoa outline, park-green interior, bun-coloured
>    arena ring. No dots, no player marker.
>
> No text and no placeholder numbers in any plate.

**Destination:** `art/src/ui/` → keys `ui_plate_button`, `ui_plate_panel`, `ui_plate_pill`,
`ui_plate_bar`, `ui_plate_ribbon`, `ui_minimap_bezel`
**Then:** delete the superseded comps `button-primary.svg`, `button-secondary.svg`,
`button-danger.svg`, `hud-pill.svg`, `combo-meter.svg`, `boost-bar.svg`, `modal-card.svg`,
`toast-tier-up.svg`, `leaderboard.svg`, `minimap-frame.svg`, and drop them from
`art/asset-manifest.json`. Keep them out of the atlas; they survive only as design reference
in `art/preview.html` history.
**Accept:** each plate stretches from its natural size to 3× width and height with no corner
distortion and no visible seam in the middle bands.

---

### ART-F3 — Make skin overlays seamlessly tileable

> **Superseded.** Each skin now has one `art/src/dog/strip-<skin>.svg` (256×64, repeating
> left to right, ink outline in the top and bottom 4 px) that covers colour and pattern.

`LANE: vector` · Fixes PLAN.md **C8** · Blocks P5 cosmetics

`skins.json` references `skin-chicago.svg`, `skin-dalmatian.svg`, `skin-neon.svg`, and
`skin-golden.svg` as body overlays, but they are 64×64 presentation swatches. Applied along
a body they will visibly repeat and clip at segment edges.

> Author four seamless 64×64 tiling pattern SVGs for dog-body overlays. Each must tile
> perfectly on both axes: any shape crossing an edge is duplicated on the opposite edge at
> the same offset. No outline, no shadow, no background fill — pattern marks only, on
> transparency, so they can be multiplied over a tinted body.
>
> 1. `pattern-chicago.svg` — scattered relish-green `#7CB518` rounded flecks, roughly 12% coverage.
> 2. `pattern-dalmatian.svg` — irregular cocoa `#3A2A1A` spots in three sizes, roughly 18% coverage.
> 3. `pattern-neon.svg` — diagonal 45-degree light streaks in cream `#FFF6E6` at 60% opacity.
> 4. `pattern-corn.svg` — staggered golden `#FFD874` batter dimples, evenly distributed.
>
> Keep the existing 64×64 swatch files as shop thumbnails; these patterns are separate assets.

**Destination:** `art/src/dog/` → keys `dog_pattern_chicago`, `dog_pattern_dalmatian`,
`dog_pattern_neon`, `dog_pattern_corn`
**Then, in `art/skins.json`:** repoint the existing `overlay` fields on `chicago`,
`dalmatian`, and `neon` at the new pattern files; **add** an `overlay` field to `corn`
(it currently has none); **remove** the `overlay` from `golden` — `skin-golden.svg` is a
sheen presentation swatch, not a body pattern, so golden stays tint-only.
**Accept:** tiling a 4×4 grid of each pattern shows no seam and no visible grid rhythm.

---

### ART-F4 — Harden filters for headless rasterization

`LANE: vector` · De-risks PLAN.md P0 · Blocks P0

32 production assets reference `filter="url(#shadow)"`, `#glowMint`, or `#glowDanger`
(33 files including `style-guide.svg`). Two hazards:
`resvg` filter output may differ from Chromium, and a drop shadow can extend past the
viewBox and be clipped.

> Audit every SVG in `art/src/**` that references a filter. For each one:
> confirm the shadow and glow fall entirely inside the viewBox, and if not, expand the
> viewBox symmetrically and re-centre the artwork rather than moving it off-centre.
> Confirm each filter declares an explicit region covering the blur radius.
> Then rasterize every asset with `@resvg/resvg-js` and compare against the Chromium render
> in `art/preview.html`. Where `resvg` diverges visibly, replace the filter with baked
> vector geometry: a soft shadow becomes an offset ellipse or an offset copy at low opacity,
> a rim glow becomes a stroked halo.
> Preserve every existing pivot, size, and viewBox unless expanding it is the fix.

**Destination:** in place across `art/src/**`
**Accept:** a documented visual comparison for all filtered assets, with no unexplained
divergence between `resvg` and Chromium.

---

### ART-F5 — Verify the fence ring tiles radially

`LANE: vector` · Blocks P2 arena

`environment/fence-segment.svg` is 128×96 and gets instanced around a 4000 wu circle. Its
end pickets and rail must meet cleanly when rotated, not just when translated.

> Check `art/src/environment/fence-segment.svg` as a radial tile. The horizontal rail must
> reach both edges at the same height so consecutive rotated copies join continuously, and
> picket spacing must be symmetric so no double or missing gap appears at a seam.
> Adjust the rail end points and picket offsets if they do not meet. Keep the 128×96 viewBox.
> Also confirm `fence-danger-overlay.svg` still aligns to the corrected rail.

**Destination:** in place, `art/src/environment/`
**Accept:** 48 instances placed around a test circle show a continuous rail and even pickets
at every seam.

---

## N — New assets

### ART-N1 — Body girth strip (conditional, rope fallback only)

`LANE: vector` · Supports PLAN.md **C3** · Not needed unless rope rendering is adopted

Only build this if discrete overlapping sprites fail the §17 budget or show seams.

> Author `body-strip.svg`, 64×64, as a seamless girth cross-section for a Pixi MeshRope.
> The vertical axis maps across the body's thickness, the horizontal axis repeats along its
> length. Frankfurter gradient from `#F2834F` at the top through `#E86A33` to `#C1440E` at
> the bottom, with one soft cream highlight band in the upper third.
> It must tile seamlessly on the horizontal axis: the left and right edges are pixel-identical.
> No outline on the left or right edges. Top and bottom carry the cocoa `#3A2A1A` rim so the
> body silhouette stays outlined when stretched.

**Destination:** `art/src/dog/body-strip.svg` → key `dog_body_strip`
**Accept:** a 10× horizontal repeat shows no seam; top and bottom rims stay continuous.

---

### ART-N2 — Pickup burst set

`LANE: vector` · Fixes PLAN.md **C6** · Blocks P3 particles

§13.2 requires a pickup burst per item; only the generic `bite-burst.svg` exists. Three
category bursts, tinted per item at runtime, cover all 14 pickups.

> Author three 64×64 one-shot burst sprites, matching the existing `bite-burst.svg`
> treatment: chunky angular shards radiating from centre, cocoa `#3A2A1A` outline at 1.5px,
> readable at small scale, designed to be scaled and faded by a particle emitter.
>
> 1. `burst-positive.svg` — six mint `#38B000` and cream `#FFF6E6` shards in an even radial
>    fan, plus a small central ring. Reads as a clean, rewarding pop.
> 2. `burst-danger.svg` — five jagged danger-red `#B23A48` shards at uneven angles with a
>    small central puff. Reads as a sour, unwelcome hit.
> 3. `burst-golden.svg` — eight gold `#FFD23F` rays alternating long and short, three cream
>    four-point sparkles, and a bright centre. Reads as a jackpot.
>
> Keep all three on the same radial rhythm so they feel like one family.

**Destination:** `art/src/environment/` → keys `env_burst_positive`, `env_burst_danger`,
`env_burst_golden`
**Accept:** all three read correctly at 24 px and share a visible family resemblance with
`env_bite_burst`.

---

### ART-N3 — Splash / marketing key art

`LANE: image-gen` · Completes `SPEC.md` §13.5 · Blocks P5 store listing, not gameplay

§13.5 lists splash images; only `app-icon`, `favicon`, and `social-card` exist.

> [STYLE LOCK]
> Create one wide key-art illustration for the mobile game Hot Diggity Dog.
> A cheerful dachshund whose long body is a hot dog in a toasted bun curves through a sunny
> park arena, chasing a trail of small hot dogs. A watermelon wedge and a pizza slice float
> nearby as collectible power-ups. Mowed green grass with a picket fence ring in the
> background, warm summer light, confetti in the air.
> Energetic, adorable, premium mobile-game key art. The dog is the clear focal point.
> Leave the upper-left third visually calm and uncluttered so a logo can be placed there later.
> 1920×1080. No text, no logo, no watermark, no UI, no border.

**Destination:** raw output to `art/gen/inbox/`, cleaned master to
`art/gen/meta/splash@3x.png` → key `meta_splash`
**Post-processing:** normalize alpha, crop to exactly 16:9, export @1x 1920×1080 and @2x,
register in `art/asset-manifest.json` under the `meta` group.
**Accept:** the logo region stays legible when `ui_logo` is composited over the upper left.

---

### ART-N4 — Top-down boundary ring band

`LANE: vector` · Raised by P2/P3 verification · Blocks nothing; improves arena readability

> **Done.** Shipped as `boundary-band.svg` (kerb and hedge) with `boundary-glow.svg` for the
> danger warning. The picket and its overlay are gone.

`environment/fence-segment.svg` is drawn for a 15° tilted view, with pickets standing up
behind a rail. Instanced around the ring and rotated tangentially it is geometrically correct
for a top-down camera, but the pickets then radiate outward like arrows and fight the tilt the
rest of the art is drawn at. The boundary is lethal, so it deserves art that reads instantly.

> Author `boundary-band.svg`, 256×96, as a horizontally tileable strip for the arena edge seen
> from near-top-down.
> Read from inside out: a mown grass verge, a low toasted-bun `#E8B96A` kerb with a cocoa
> `#3A2A1A` outline, then a narrow band of darker out-of-bounds ground.
> No standing pickets and no radial elements — the strip is wrapped around a circle, so any
> vertical structure must read the same at every angle.
> It must tile seamlessly on the horizontal axis: left and right edges pixel-identical.
> Keep the outline weight and palette identical to `fence-segment.svg` so the two can coexist
> while the swap is verified.

**Destination:** `art/src/environment/boundary-band.svg` → key `env_boundary_band`
**Then:** add it to `standaloneTextures` in `art/asset-manifest.json` (it tiles, so it must not
be packed), and swap `ArenaView` from instanced posts to a tiled ring band.
**Accept:** wrapped around the 4000 wu ring the seam is invisible, and the boundary reads as
"do not cross" at play zoom without any element pointing radially.

---

## P — Procurement

### ART-P1 — Vendor the typefaces

`LANE: procure` · Fixes PLAN.md **C12** · Blocks P3 HUD

`SPEC.md` §12 specifies Fredoka / Baloo 2 for display and Nunito for HUD numerals. Nothing
is vendored, and the SVGs currently name these families in `font-family`, so any raster
render falls back silently.

> Obtain Fredoka (or Baloo 2) weight 700–800 and Nunito weight 600–800 under the SIL Open
> Font License. Subset to Latin, convert to woff2, and self-host — no runtime request to a
> third-party font CDN.
> Add an `@font-face` block for each and a fallback stack ending in `system-ui, sans-serif`.
> Ensure Nunito is loaded with `font-variant-numeric: tabular-nums` for HUD readouts so
> score digits do not jitter.
> Confirm the licence file ships alongside the fonts.

**Destination:** `public/fonts/*.woff2`, `public/fonts/OFL.txt`, `@font-face` in the app stylesheet
**Accept:** HUD and menu text render in the intended faces with no layout shift on load;
`resvg` renders of text-bearing SVGs resolve the same families.

---

## X — Deliberately no asset

Do not generate or author these. They are derived at build time or produced procedurally,
and adding files would create a second source of truth.

| Item                                                        | Why                            | Where it comes from                                                                    |
| ----------------------------------------------------------- | ------------------------------ | -------------------------------------------------------------------------------------- |
| Power-up HUD chips (`chip_*`)                               | PLAN.md **C2**                 | Build script rasterizes the 11 power-up SVGs at 24 px into the `ui` atlas              |
| Four paw sprites                                            | PLAN.md **C5**                 | One `dog_paw` frame, mirrored via `scale.x = -1` with per-leg offsets                  |
| Ear flap poses                                              | §13.1 allows skeletal rotation | `DogView` rotates `dog_ear_left` / `dog_ear_right` from heading angular velocity       |
| Trot, wag, squash, stretch, blink frames                    | §13.1 prefers procedural       | Driven by distance travelled and sim state in `DogView`                                |
| Death pose                                                  | Composed, not drawn            | `dog_eyes_dead` + `dog_tongue` + limp body tween                                       |
| Idle bob, pickup jitter, glow pulse                         | Runtime motion, not baked art  | `PickupView` animates position and tint                                                |
| Speed lines, dust, confetti motion                          | Emitter behaviour              | `ParticleFx` using `env_boost_particle` and `env_death_confetti`                       |
| Minimap dots and player marker                              | Live data                      | Drawn by `Minimap` from world state over `ui_minimap_bezel`                            |
| All UI text and numbers                                     | Live, localizable DOM          | `Hud` and `Menus` over the ART-F2 plates                                               |
| Skin colour variants of the head, ears, paws, tail and rump | One master, many skins         | `build-atlas` swaps the master's fur and sausage colours for the tints in `skins.json` |

---

## Execution order

| Order | Items                  | Gate                                              |
| ----- | ---------------------- | ------------------------------------------------- |
| 1     | ART-F1, ART-F4, ART-F5 | Must land inside P0, before the first atlas build |
| 2     | ART-N2, ART-P1         | Needed by P3 particles and HUD                    |
| 3     | ART-F2                 | Needed by P3 HUD and all of P5                    |
| 4     | ART-F3                 | Needed by P5 cosmetics                            |
| 5     | ART-N3                 | Needed only for the P5 store listing              |
| —     | ART-N1                 | Only if discrete body sprites fail the §17 budget |
