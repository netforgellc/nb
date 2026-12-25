# Apache Thunder — Art Request Sheet

This file is the single source of truth for every graphical asset the game
needs. Each entry has a **path**, **canvas size**, **layout/frames**,
**transparency requirement**, and a **detailed generation prompt**.

> **Workflow:** Assets are generated separately and dropped into the listed
> paths (all under `public/assets/`). During the build, if a new asset is
> discovered, append a new entry to this file following the same template
> (see the very bottom, **§ Template for New Requests**) rather than editing
> code to fake it.

---

## 0. Global Style Guide (READ FIRST — prepend to every prompt)

**Master style string** (paste at the start of every asset prompt below):

> *"Modern hi-bit game art, top-down 3/4 orthographic view (camera looking down
> and slightly forward, tops of objects visible with short front faces), crisp
> clean digital painting with a light pixel-art influence, cohesive sun-bleached
> military desert palette (warm tans, ochre, dusty olive drab, gunmetal grey,
> rust, with red for enemy accents and teal/blue for friendly accents), soft
> ambient occlusion contact shadow, key light from the top of the frame (north,
> slightly north-west) with subtle warm rim light, high-contrast readable
> silhouette, no text, no logos, no UI, no background scenery, centered subject,
> fully transparent background (PNG, straight alpha)."*

**Universal rules**

- **Format:** PNG-32 with straight (non-premultiplied) alpha. Transparent
  background unless the entry says otherwise (tiles are opaque).
- **Orientation:** All **units, the helicopter, and directional props are
  authored facing UP (12 o'clock / north).** The engine rotates them at
  runtime. Do not bake a heading other than up.
- **Lighting is fixed** from the top of the frame so every asset agrees. Never
  light from below or the side.
- **Scale reference:** 1 terrain tile = **128 px** ≈ 4 meters. Keep cross-asset
  scale consistent (a tank reads bigger than a jeep; the helicopter is the
  hero and reads largest of the vehicles).
- **Contact shadow:** bake a soft, semi-transparent contact/AO shadow *directly
  under* ground objects (props, structures, ground units) into the sprite,
  centered/slightly south. **Exception:** flying objects (the helicopter,
  enemy helicopter, projectiles) have **no baked shadow** — their drop-shadow is
  a separate asset drawn by the engine.
- **Margins:** leave ~6 px transparent padding inside the canvas so rotation
  never clips.
- **Pixel discipline:** crisp edges, no soft anti-aliased halos against
  transparency, no drop-shadow onto the transparent bg (except the baked
  contact AO described above).
- **Sprite sheets:** where "grid N×M" is specified, use a uniform cell grid,
  each frame centered in its cell, equal cell size, left-to-right,
  top-to-bottom, transparent gutter of 0 px (tight grid). Also deliver a
  matching frame count.

---

## 1. Player Helicopter

### 1.1 Apache — airframe (hero)
- **Path:** `public/assets/sprites/helicopter/apache_body.png`
- **Size:** 192 × 192
- **Layout:** single frame, facing UP
- **Transparency:** yes, **no baked shadow** (flying)
- **Prompt:** *[master style]* A modern twin-engine attack helicopter (Apache
  AH-64 inspired but generic/original), viewed straight from above and slightly
  behind, nose pointing to the top of the frame. Slender fuselage in matte
  gunmetal-grey and desert-tan camo, stub wings carrying rocket pods and missile
  rails, a chin-mounted chain-gun turret at the nose, tandem cockpit canopy with
  dark blue-tinted glass reflecting sky, tail boom extending toward the bottom
  with a small tail rotor. Panel-line detail, subtle wear and dust, warm rim
  light along the top edges. Rotor mast hub visible at center but **blades NOT
  included** (blades are a separate layer). Clean heroic silhouette.

### 1.2 Rotor blades (spinning overlay)
- **Path:** `public/assets/sprites/helicopter/apache_rotor.png`
- **Size:** 256 × 256
- **Layout:** single frame (a full motion-blurred disc), centered on hub
- **Transparency:** yes, no baked shadow
- **Prompt:** *[master style]* A spinning main-rotor disc seen from directly
  above: a translucent grey motion-blur circle with faint blade streaks and a
  darker four-arm blade hint, a small crisp central hub. Mostly transparent
  (~30–45% opacity ring), so the airframe reads through it. No fuselage, just
  the rotor disc, centered.

### 1.3 Helicopter drop-shadow
- **Path:** `public/assets/sprites/helicopter/heli_shadow.png`
- **Size:** 192 × 192
- **Layout:** single frame
- **Transparency:** yes
- **Prompt:** *[master style, but flat]* A soft blurred solid dark-brown/black
  silhouette shadow of an attack helicopter with rotor disc, ~40% opacity, no
  detail, no rim light — just a blurred blob shaped like the aircraft seen from
  above. Used as the ground shadow offset beneath the flying heli.

### 1.4 Apache damaged overlay (optional, smoking)
- **Path:** `public/assets/sprites/helicopter/apache_damage_overlay.png`
- **Size:** 192 × 192
- **Layout:** single frame, aligned to 1.1
- **Transparency:** yes
- **Prompt:** *[master style]* A transparent overlay matching the Apache body
  footprint (nose up) showing battle damage: scorch marks, a few blackened
  dents, a small orange flame flicker and dark smoke wisp near one engine.
  Mostly transparent; only the damage marks are opaque. Aligns exactly on top
  of `apache_body.png`.

---

## 2. Enemy & Neutral Units (all authored facing UP)

### 2.1 Infantry
- **Path:** `public/assets/sprites/units/infantry.png`
- **Size:** 48 × 48
- **Layout:** single frame (top-down soldier), baked contact shadow
- **Prompt:** *[master style]* A single soldier seen from directly above:
  helmet and shoulders foremost, holding a rifle pointing up, desert-camo
  fatigues with a red armband/beret accent marking them as enemy, small kit
  webbing. Tiny, readable, strong silhouette. Baked soft round contact shadow.

### 2.2 Technical / armed jeep
- **Path:** `public/assets/sprites/units/jeep.png`
- **Size:** 96 × 96
- **Layout:** single frame facing UP, baked shadow
- **Prompt:** *[master style]* A fast light 4×4 technical truck from above,
  nose to the top: open-top desert-tan body with a rear-bed pintle-mounted
  heavy machine gun and gunner, roll bar, dusty tires, red enemy accent marking.
  Weathered, agile look. Baked contact shadow.

### 2.3 APC (armored personnel carrier)
- **Path:** `public/assets/sprites/units/apc.png`
- **Size:** 112 × 112
- **Layout:** single frame facing UP, baked shadow
- **Prompt:** *[master style]* A wheeled 8×8 armored personnel carrier from
  above, nose up: sloped armored hull in olive-drab/tan, small top turret with
  an autocannon, rear troop hatch, antenna. Chunky and armored. Red enemy
  accent. Baked contact shadow.

### 2.4 Main battle tank
- **Path:** `public/assets/sprites/units/tank_hull.png`
- **Size:** 128 × 128
- **Layout:** single frame facing UP (hull), baked shadow
- **Prompt:** *[master style]* A main battle tank hull seen from above, nose up:
  wide tracks, low sloped turretless hull deck in desert tan with olive
  mottling, tow cables and stowage. **Turret NOT included** (separate layer so
  it can aim independently). Red enemy accent. Baked contact shadow.

### 2.5 Tank turret (rotating layer)
- **Path:** `public/assets/sprites/units/tank_turret.png`
- **Size:** 96 × 96
- **Layout:** single frame, barrel pointing UP, pivot at image center
- **Transparency:** yes, **no baked shadow** (sits on hull)
- **Prompt:** *[master style]* A tank turret from above with a long main gun
  barrel pointing to the top of the frame, hatches and a small machine gun,
  matching the tank hull's desert-tan/olive palette. Pivot point centered on the
  turret ring. No hull, no ground shadow.

### 2.6 Mobile SAM launcher (TEL)
- **Path:** `public/assets/sprites/units/sam_mobile.png`
- **Size:** 128 × 128
- **Layout:** single frame facing UP, baked shadow
- **Prompt:** *[master style]* A tracked/wheeled mobile surface-to-air missile
  launcher from above, nose up: a flatbed vehicle carrying a raised box or rail
  launcher with several white anti-air missiles pointing up-and-out, a small
  radar dish. Menacing, high-tech look, red enemy accent. Baked contact shadow.

### 2.7 Patrol boat
- **Path:** `public/assets/sprites/units/patrol_boat.png`
- **Size:** 128 × 128
- **Layout:** single frame facing UP, baked soft wake/shadow
- **Prompt:** *[master style]* A small military patrol boat seen from above,
  bow to the top: grey/tan hull, forward machine-gun mount and a small rear
  rocket rack, cabin amidships, foamy white bow-wake hint baked at the nose. Red
  enemy accent. For use on water tiles.

### 2.8 Enemy helicopter
- **Path:** `public/assets/sprites/units/enemy_heli_body.png`
- **Size:** 160 × 160
- **Layout:** single frame facing UP
- **Transparency:** yes, **no baked shadow** (flying)
- **Prompt:** *[master style]* A menacing enemy gunship helicopter (Hind-style,
  original design) from above, nose up: bulky armored fuselage in dark olive
  with red accents, stub wings with rocket pods, stepped cockpit glass, tail
  boom to the bottom. Rotor hub at center, **blades excluded** (reuse the shared
  rotor disc). Clearly reads as the villain counterpart to the player.

### 2.9 Enemy heli rotor + shadow
- For the disc, use the dedicated **§12.1 enemy heli rotor** (supersedes the old
  "reuse `helicopter/apache_rotor.png`" note — the grey disc washed out on the
  dark-olive airframe).
- **Path:** `public/assets/sprites/units/enemy_heli_shadow.png`
- **Size:** 160 × 160 — same treatment as §1.3 but sized to the enemy heli.
- **Prompt:** *[master style, flat]* Soft blurred ~40% dark silhouette of the
  enemy gunship with rotor disc, seen from above. No detail.

### 2.10 Civilian (neutral)
- **Path:** `public/assets/sprites/units/civilian.png`
- **Size:** 48 × 48
- **Layout:** single frame, baked shadow
- **Prompt:** *[master style]* A civilian villager seen from directly above:
  plain robe/tunic in off-white or muted earth tones, no weapon, calm posture.
  Clearly non-combatant (white/neutral color language). Baked contact shadow.

---

## 3. Structures (static; baked contact shadow; authored top-down, no rotation)

> Structures are placed at fixed orientations, so bake a natural 3/4 top-down
> look with a soft ground shadow to the lower-right.

### 3.1 Player base — landing pad & HQ
- **Path:** `public/assets/structures/base_hq.png`
- **Size:** 384 × 384
- **Prompt:** *[master style]* A friendly forward operating base from above: a
  circular concrete **helipad with a painted white "H"** in the center, sandbag
  and HESCO-barrier perimeter, a command tent/prefab building with **teal/blue
  friendly markings and a small flag**, fuel drums, antenna mast, parked crates.
  Welcoming, clearly the player's home. Baked ground shadow.

### 3.2 Enemy HQ / main base
- **Path:** `public/assets/structures/enemy_hq.png`
- **Size:** 384 × 384
- **Prompt:** *[master style]* A fortified enemy headquarters from above: a
  large flat-roofed concrete bunker-building with red markings and a red flag,
  surrounded by sandbag walls, sensor masts, a vehicle depot, and search-light
  towers. High-value, imposing. Baked ground shadow.

### 3.3 AA turret (fixed)
- **Path:** `public/assets/structures/aa_turret.png`
- **Size:** 96 × 96
- **Layout:** base + gun; barrels pointing UP so engine can rotate, OR bake
  static — **deliver as one static piece with twin barrels pointing up**.
- **Prompt:** *[master style]* A fixed anti-aircraft gun emplacement from above:
  a sandbagged circular pit with a twin-barrel autocannon on a rotating mount,
  barrels pointing up, ammo boxes. Red enemy accent. Baked ground shadow.

### 3.4 SAM site (fixed)
- **Path:** `public/assets/structures/sam_site.png`
- **Size:** 128 × 128
- **Prompt:** *[master style]* A fixed surface-to-air missile site from above: a
  concrete pad with a multi-rail launcher of white AA missiles angled up and
  out, a rotating radar dish beside it, sandbag revetment. Red enemy accent.
  Baked ground shadow.

### 3.5 Bunker
- **Path:** `public/assets/structures/bunker.png`
- **Size:** 128 × 128
- **Prompt:** *[master style]* A low reinforced-concrete bunker from above:
  thick sloped walls, a dark firing slit, a steel door, sandbags piled at the
  entrance, dust and scorch wear. Armored and squat. Baked ground shadow.

### 3.6 Radar tower
- **Path:** `public/assets/structures/radar_tower.png`
- **Size:** 128 × 128
- **Prompt:** *[master style]* A radar station from above: a small building with
  a large rotating dish/antenna array on the roof, guy-wires, blinking beacon,
  red enemy accent. The dish is the dominant readable feature. Baked ground
  shadow.

### 3.7 Fuel depot
- **Path:** `public/assets/structures/fuel_depot.png`
- **Size:** 160 × 160
- **Prompt:** *[master style]* A fuel storage depot from above: two or three
  large cylindrical fuel tanks with catwalks, connecting pipes, warning
  stripes, stacked red fuel drums, a pump shed. Reads as highly explosive.
  Baked ground shadow.

### 3.8 Barracks
- **Path:** `public/assets/structures/barracks.png`
- **Size:** 160 × 160
- **Prompt:** *[master style]* A military barracks from above: a long
  prefab/Quonset hut with a corrugated curved roof, a few tents beside it, a
  drill-yard with vehicle tracks, red enemy accent. Baked ground shadow.

### 3.9 Warehouse (lootable)
- **Path:** `public/assets/structures/warehouse.png`
- **Size:** 192 × 192
- **Prompt:** *[master style]* A large supply warehouse from above: a wide flat
  metal roof with skylights and roof vents, loading doors, stacked shipping
  crates and pallets outside. Utilitarian, clearly full of loot. Baked ground
  shadow.

### 3.10 Watchtower
- **Path:** `public/assets/structures/watchtower.png`
- **Size:** 96 × 96
- **Prompt:** *[master style]* A wooden/steel guard watchtower from above: a
  square railed platform on four legs with a small roof, a searchlight and a
  mounted spotter, casting a tall thin shadow. Red enemy accent. Baked ground
  shadow.

### 3.11 Bridge (destructible)
- **Path:** `public/assets/structures/bridge.png`
- **Size:** 256 × 128
- **Layout:** horizontal span (road crossing water left↔right)
- **Prompt:** *[master style]* A road bridge seen from above spanning left to
  right: concrete/steel deck with side railings and support piers, a painted
  center line matching the road tiles, weathered. Neutral colors. Baked contact
  shadow onto the water beneath the piers.

### 3.12 Bridge — destroyed variant
- **Path:** `public/assets/structures/bridge_destroyed.png`
- **Size:** 256 × 128
- **Prompt:** *[master style]* The same road bridge but blown out in the middle:
  a collapsed central span with twisted rebar, broken deck edges, scorch marks,
  debris falling into the water. Same footprint as `bridge.png`.

### 3.13 POW camp / hut
- **Path:** `public/assets/structures/pow_camp.png`
- **Size:** 160 × 160
- **Prompt:** *[master style]* A small prison camp from above: a fenced compound
  with barbed-wire perimeter, a couple of dirty huts, a watch-post at the gate,
  and a small clear landing spot marked with a faded gold cross/circle beside
  it. Reads as a rescue objective (gold accent). Baked ground shadow.

### 3.14 Village house (neutral)
- **Path:** `public/assets/structures/village_house.png`
- **Size:** 128 × 128
- **Prompt:** *[master style]* A simple neutral desert dwelling from above:
  mud-brick/adobe walls, flat roof with a small courtyard, a water jar and
  woven mats, warm earth tones, no military markings. Peaceful. Baked ground
  shadow.

### 3.15 Friendly turret (base defense)
- **Path:** `public/assets/structures/friendly_turret.png`
- **Size:** 96 × 96
- **Prompt:** *[master style]* A friendly automated defense turret from above: a
  sandbagged emplacement with a twin autocannon, **teal/blue friendly markings**,
  barrels pointing up. Mirrors the enemy AA turret but in friendly colors.
  Baked ground shadow.

### 3.16 Generic building rubble (destroyed overlay)
- **Path:** `public/assets/structures/rubble.png`
- **Size:** 192 × 192
- **Prompt:** *[master style]* A pile of destroyed-building rubble seen from
  above: broken concrete slabs, twisted rebar, charred beams, scattered debris
  and ash on scorched ground, a few thin smoke wisps. Neutral greys and blacks.
  Used to replace any destroyed structure. Baked contact shadow.

---

## 4. Terrain Tiles (opaque, seamlessly tileable)

> **All terrain tiles: 128 × 128, fully OPAQUE, seamlessly tileable on all four
> edges (top↔bottom and left↔right wrap perfectly).** Flat orthographic top-down
> (no 3/4 bias, no baked object shadows). Keep noise subtle so tiling doesn't
> show; even, top-of-frame light.

### 4.1 Desert sand (base)
- **Path:** `public/assets/tiles/sand.png`
- **Prompt:** *[master style, flat opaque tileable]* Seamless top-down desert
  sand: fine warm tan grains with faint wind ripples, very subtle tonal
  variation, occasional tiny pebble. Low contrast so it tiles invisibly.

### 4.2 Cracked hardpan
- **Path:** `public/assets/tiles/hardpan.png`
- **Prompt:** *[master style, flat opaque tileable]* Seamless top-down cracked
  dry earth: pale ochre-grey clay with a network of thin drought cracks, dusty
  and flat. Tiles seamlessly.

### 4.3 Rocky highland
- **Path:** `public/assets/tiles/rock.png`
- **Prompt:** *[master style, flat opaque tileable]* Seamless top-down rocky
  ground: grey-brown stone with scattered small rocks, gravel and shallow
  fractures, subtle relief shading. Tiles seamlessly.

### 4.4 Dry riverbed
- **Path:** `public/assets/tiles/riverbed.png`
- **Prompt:** *[master style, flat opaque tileable]* Seamless top-down dry
  riverbed: smooth wind-and-water-worn sand and rounded pebbles in meandering
  tonal bands, slightly darker/damper than base sand. Tiles seamlessly.

### 4.5 Oasis scrub / grass
- **Path:** `public/assets/tiles/scrub.png`
- **Prompt:** *[master style, flat opaque tileable]* Seamless top-down dry-grass
  scrubland: patchy muted olive-green tufts over sandy soil, sparse and dusty.
  Tiles seamlessly.

### 4.6 Water (deep)
- **Path:** `public/assets/tiles/water.png`
- **Prompt:** *[master style, flat opaque tileable]* Seamless top-down water:
  teal-blue surface with gentle stylized ripple highlights and subtle darker
  depth mottling. Calm. Tiles seamlessly. (Engine may add a scroll animation.)

### 4.7 Water shoreline (transition, alpha edge)
- **Path:** `public/assets/tiles/water_edge.png`
- **Size:** 128 × 128
- **Transparency:** yes (transparent where land shows through)
- **Layout:** provide a single tile that fades from water (one edge) to
  transparent (opposite edge), plus note that engine will rotate it for the
  four cardinal edges.
- **Prompt:** *[master style]* A shoreline transition tile: wet-sand and foamy
  white water-line along the top edge blending down into transparency, so it
  can be laid over sand tiles to form a coast. Soft foam, damp darker sand band.

### 4.8 Paved road (straight)
- **Path:** `public/assets/tiles/road_straight.png`
- **Prompt:** *[master style, flat opaque tileable]* Seamless top-down paved
  desert road running vertically (top to bottom): worn grey asphalt with a
  faded center line, sandy dust drifting over the edges, tire wear. Tiles
  seamlessly top↔bottom.

### 4.9 Road corner
- **Path:** `public/assets/tiles/road_corner.png`
- **Prompt:** *[master style, flat opaque tileable]* Top-down 90° road corner
  connecting the top edge to the right edge, same asphalt/center-line style as
  the straight road, sandy dusted edges. Edges align with `road_straight.png`.

### 4.10 Road T-junction
- **Path:** `public/assets/tiles/road_tee.png`
- **Prompt:** *[master style, flat opaque tileable]* Top-down road T-junction
  (branches to top, left, and right edges), same asphalt/center-line style,
  sandy edges. Aligns with the other road tiles.

### 4.11 Road cross
- **Path:** `public/assets/tiles/road_cross.png`
- **Prompt:** *[master style, flat opaque tileable]* Top-down 4-way road
  crossroads (all four edges), same asphalt/center-line style, sandy edges.
  Aligns with the other road tiles.

---

## 5. Props & Decals (transparent, baked contact shadow unless noted)

### 5.1 Palm tree
- **Path:** `public/assets/sprites/props/palm_tree.png`
- **Size:** 96 × 96
- **Prompt:** *[master style]* A single date palm from directly above: a radial
  burst of green-brown fronds with a small visible trunk base at center, casting
  a soft baked contact shadow. Slightly dry/dusty foliage.

### 5.2 Cactus
- **Path:** `public/assets/sprites/props/cactus.png`
- **Size:** 64 × 64
- **Prompt:** *[master style]* A saguaro-style cactus from above: a thick green
  central column with a couple of raised arms, tiny spine texture, baked contact
  shadow.

### 5.3 Small rock
- **Path:** `public/assets/sprites/props/rock_small.png`
- **Size:** 48 × 48
- **Prompt:** *[master style]* A small weathered desert rock from above:
  grey-brown, faceted, sitting on sand with a baked contact shadow.

### 5.4 Boulder cluster
- **Path:** `public/assets/sprites/props/boulder.png`
- **Size:** 96 × 96
- **Prompt:** *[master style]* A cluster of two or three large desert boulders
  from above: grey-brown faceted stone with cracks and sand drift at the base,
  baked contact shadow. Reads as an obstacle.

### 5.5 Dead bush / tumbleweed
- **Path:** `public/assets/sprites/props/bush_dead.png`
- **Size:** 48 × 48
- **Prompt:** *[master style]* A dry brittle desert bush from above: tangled
  brown twigs, sparse, casting a faint baked contact shadow.

### 5.6 Supply crate
- **Path:** `public/assets/sprites/props/crate.png`
- **Size:** 48 × 48
- **Prompt:** *[master style]* A military supply crate from above: a square
  wooden/olive-drab box with stenciled markings and metal corner banding, baked
  contact shadow.

### 5.7 Fuel barrel
- **Path:** `public/assets/sprites/props/barrel.png`
- **Size:** 48 × 48
- **Prompt:** *[master style]* A 55-gallon fuel drum from above: a rusty
  red/olive cylindrical barrel with a ribbed top and bung caps, baked contact
  shadow. Reads as explosive.

### 5.8 Sandbag wall segment
- **Path:** `public/assets/sprites/props/sandbags.png`
- **Size:** 96 × 48
- **Prompt:** *[master style]* A short straight segment of stacked sandbag wall
  from above: rows of tan burlap bags, worn, baked contact shadow. Tileable
  along its long axis so segments can be chained.

### 5.9 Tent
- **Path:** `public/assets/sprites/props/tent.png`
- **Size:** 96 × 96
- **Prompt:** *[master style]* A military ridge tent from above: tan/olive
  canvas with guy-lines pegged out, a dark entrance flap, baked contact shadow.

### 5.10 Vehicle wreck
- **Path:** `public/assets/sprites/props/wreck.png`
- **Size:** 96 × 96
- **Prompt:** *[master style]* A burnt-out vehicle wreck from above: a
  blackened, gutted chassis with no wheels, rust and ash, thin cold smoke
  stain on the ground around it, baked contact shadow. Decorative hazard.

### 5.11 Scorch/crater decal
- **Path:** `public/assets/effects/decal_crater.png`
- **Size:** 96 × 96
- **Transparency:** yes (blends onto terrain)
- **Prompt:** *[master style, flat top-down]* A blast scorch decal: a dark
  charred blackened circle with a slightly cratered center and soot fading to
  transparent at the edges. No object, just a ground mark left after an
  explosion. Semi-transparent edges for blending.

---

## 6. Effects (transparent; animation sheets where noted)

### 6.1 Explosion — small (impact)
- **Path:** `public/assets/effects/explosion_small.png`
- **Size:** 512 × 512 sheet
- **Layout:** grid 4 × 4 = **16 frames**, 128 × 128 each, play once
- **Prompt:** *[master style, flat top-down, emissive]* A small explosion
  animation from above, 16 frames: ignition flash → orange fireball with
  bright yellow-white core → expanding smoke and sparks → dissipating grey
  smoke. Emissive bright center, transparent background, consistent centered
  origin. Frames left-to-right, top-to-bottom.

### 6.2 Explosion — large (structure/heavy kill)
- **Path:** `public/assets/effects/explosion_large.png`
- **Size:** 1024 × 1024 sheet
- **Layout:** grid 4 × 4 = **16 frames**, 256 × 256 each, play once
- **Prompt:** *[master style, flat top-down, emissive]* A large explosion
  animation from above, 16 frames: massive orange-red fireball with a bright
  core, shockwave ring, flying debris and dark billowing smoke column
  flattening out, fading to smoke. Dramatic, transparent background, centered
  origin. Frames left-to-right, top-to-bottom.

### 6.3 Muzzle flash (chain gun)
- **Path:** `public/assets/effects/muzzle_flash.png`
- **Size:** 64 × 64
- **Layout:** single frame, flash pointing UP
- **Prompt:** *[master style, emissive]* A small bright gun muzzle flash: a
  sharp yellow-white starburst with a short orange cone pointing up, tiny sparks,
  transparent background. Drawn at the gun barrel.

### 6.4 Chain-gun tracer round
- **Path:** `public/assets/effects/tracer.png`
- **Size:** 16 × 48
- **Layout:** single frame, streak pointing UP
- **Prompt:** *[master style, emissive]* A single glowing tracer round: a short
  hot yellow-white streak with a soft orange tail, pointing up, transparent
  background.

### 6.5 Rocket projectile
- **Path:** `public/assets/effects/rocket.png`
- **Size:** 32 × 64
- **Layout:** single frame, nose UP
- **Prompt:** *[master style]* A small unguided rocket seen from above, nose to
  the top: slim olive body, pointed warhead, tiny fins, a bright emissive
  yellow-orange exhaust flame and thin smoke trail at the tail. Transparent
  background.

### 6.6 Missile projectile (Hellfire)
- **Path:** `public/assets/effects/missile.png`
- **Size:** 32 × 80
- **Layout:** single frame, nose UP
- **Prompt:** *[master style]* A guided anti-tank missile from above, nose up:
  longer slim grey body with a seeker nose and mid/rear fins, bright emissive
  blue-white exhaust and thin smoke trail. Transparent background.

### 6.7 Enemy AA missile
- **Path:** `public/assets/effects/aa_missile.png`
- **Size:** 32 × 80
- **Layout:** single frame, nose UP
- **Prompt:** *[master style]* A surface-to-air missile from above, nose up:
  white body with red bands and fins, bright orange exhaust flame and smoke
  trail. Reads as the incoming enemy threat. Transparent background.

### 6.8 Smoke puff
- **Path:** `public/assets/effects/smoke_puff.png`
- **Size:** 512 × 128 sheet
- **Layout:** grid 4 × 1 = **4 frames**, 128 × 128, play once (rising/fading)
- **Prompt:** *[master style, flat top-down]* A soft grey smoke puff animation,
  4 frames: a small dense puff expanding and thinning to a wispy transparent
  cloud. Neutral grey, transparent background, centered.

### 6.9 Dust cloud (rotor wash / movement)
- **Path:** `public/assets/effects/dust.png`
- **Size:** 512 × 128 sheet
- **Layout:** grid 4 × 1 = **4 frames**, 128 × 128, loop
- **Prompt:** *[master style, flat top-down]* A low sandy dust cloud animation,
  4 frames: pale tan swirling dust kicked up, expanding and thinning,
  transparent background. Subtle, warm-toned. Used under the hovering
  helicopter and moving ground vehicles.

### 6.10 Water splash
- **Path:** `public/assets/effects/splash.png`
- **Size:** 512 × 128 sheet
- **Layout:** grid 4 × 1 = **4 frames**, 128 × 128, play once
- **Prompt:** *[master style, flat top-down]* A water splash animation, 4
  frames: a white foamy crown splash rising and falling back with ripple rings,
  teal-white, transparent background, centered. For projectile/debris hitting
  water.

### 6.11 Hit spark (bullet on armor)
- **Path:** `public/assets/effects/hit_spark.png`
- **Size:** 256 × 64 sheet
- **Layout:** grid 4 × 1 = **4 frames**, 64 × 64, play once
- **Prompt:** *[master style, emissive]* A metallic bullet-impact spark
  animation, 4 frames: a quick yellow-white spark burst with tiny debris,
  fading, transparent background, centered.

---

## 7. Pickups (transparent, baked contact shadow, gentle bob in-engine)

### 7.1 Fuel pickup
- **Path:** `public/assets/pickups/fuel.png`
- **Size:** 64 × 64
- **Prompt:** *[master style]* A fuel jerrycan pickup from a slight 3/4 top-down:
  a green/olive fuel can with a spout and a **glowing teal drop-pip/aura** to
  read as a collectible, baked contact shadow.

### 7.2 Ammo pickup
- **Path:** `public/assets/pickups/ammo.png`
- **Size:** 64 × 64
- **Prompt:** *[master style]* An ammo box pickup from a slight 3/4 top-down: an
  open olive ammo crate with brass rounds/rockets visible, a subtle glowing teal
  aura, baked contact shadow.

### 7.3 Armor / repair pickup
- **Path:** `public/assets/pickups/armor.png`
- **Size:** 64 × 64
- **Prompt:** *[master style]* A repair pickup from a slight 3/4 top-down: a
  crossed wrench-and-plate / toolbox icon-object with a glowing teal aura, baked
  contact shadow. Reads as "restore armor".

### 7.4 Cash / loot pickup
- **Path:** `public/assets/pickups/cash.png`
- **Size:** 64 × 64
- **Prompt:** *[master style]* A cash/loot pickup from a slight 3/4 top-down: a
  small open case of banded money and gold with a warm **gold glow/sparkle
  aura**, baked contact shadow. The reward color language is gold.

### 7.5 POW figure (rescue cargo)
- **Path:** `public/assets/pickups/pow.png`
- **Size:** 48 × 48
- **Prompt:** *[master style]* A rescued POW seen from above: a person in tattered
  clothing with hands raised or waving, a faint **gold objective glow** ring,
  baked contact shadow. Distinct from enemy infantry (no weapon, gold accent).

---

## 8. UI (transparent PNGs; crisp at native size; design for 1× and 2× DPI)

> UI art uses the same warm military palette but flatter/graphic. Icons should
> be legible at 32–48 px. Provide with transparent background. Keep a
> consistent 2 px inner stroke / rugged "stencil" feel.

### 8.1 HUD icon set — armor
- **Path:** `public/assets/ui/icon_armor.png`
- **Size:** 64 × 64
- **Prompt:** *[master style, flat graphic icon]* A rugged stencil-style shield
  icon representing armor/health, teal-blue on transparent, slight metal
  bevel, readable at 32 px.

### 8.2 HUD icon — fuel
- **Path:** `public/assets/ui/icon_fuel.png`
- **Size:** 64 × 64
- **Prompt:** *[master style, flat graphic icon]* A stencil fuel-pump/droplet
  icon, amber-tan on transparent, readable at 32 px.

### 8.3 HUD icon — chain gun
- **Path:** `public/assets/ui/icon_chaingun.png`
- **Size:** 64 × 64
- **Prompt:** *[master style, flat graphic icon]* A stencil bullet/rounds icon,
  grey-brass on transparent, readable at 32 px.

### 8.4 HUD icon — rockets
- **Path:** `public/assets/ui/icon_rockets.png`
- **Size:** 64 × 64
- **Prompt:** *[master style, flat graphic icon]* A stencil rocket icon (side
  profile), olive-orange on transparent, readable at 32 px.

### 8.5 HUD icon — missiles
- **Path:** `public/assets/ui/icon_missiles.png`
- **Size:** 64 × 64
- **Prompt:** *[master style, flat graphic icon]* A stencil guided-missile icon
  (side profile with fins), grey-blue on transparent, readable at 32 px.

### 8.6 HUD icon — cash
- **Path:** `public/assets/ui/icon_cash.png`
- **Size:** 64 × 64
- **Prompt:** *[master style, flat graphic icon]* A stencil coin/bill stack
  icon, gold on transparent, readable at 32 px.

### 8.7 HUD icon — reputation
- **Path:** `public/assets/ui/icon_reputation.png`
- **Size:** 64 × 64
- **Prompt:** *[master style, flat graphic icon]* A stencil star/medal icon
  representing reputation, gold-teal on transparent, readable at 32 px.

### 8.8 Crosshair
- **Path:** `public/assets/ui/crosshair.png`
- **Size:** 64 × 64
- **Prompt:** *[master style, flat graphic]* A military targeting reticle: a thin
  teal ring with four tick marks and a small center dot, crisp, transparent
  background. Not too busy.

### 8.9 Missile-warning arrow
- **Path:** `public/assets/ui/warning_arrow.png`
- **Size:** 96 × 96
- **Prompt:** *[master style, flat graphic]* A bold red directional warning
  chevron/arrow with a subtle glow, pointing UP (engine rotates it toward the
  incoming SAM), transparent background. Alarming and readable.

### 8.10 Minimap frame
- **Path:** `public/assets/ui/minimap_frame.png`
- **Size:** 256 × 256
- **Transparency:** yes (transparent center where the map draws)
- **Prompt:** *[master style, flat graphic]* A rugged circular radar/minimap
  bezel: a metal-and-rubber ring with tick marks and small stencil labels
  suggested (no real text), teal accent, transparent center hole for the live
  map, transparent outside. Corner-mounted look.

### 8.11 Minimap blips
- **Path:** `public/assets/ui/blips.png`
- **Size:** 128 × 32 sheet
- **Layout:** grid 4 × 1 = **4 frames**, 32 × 32: player (teal arrow), enemy
  (red dot), objective (gold diamond), base (teal house/H).
- **Prompt:** *[master style, flat graphic]* Four tiny crisp minimap blip icons
  in one row on transparent background: (1) a teal player arrow, (2) a red enemy
  dot, (3) a gold objective diamond, (4) a teal base/home marker. Simple,
  high-contrast, readable at 16 px.

### 8.12 Panel background (shop / menu)
- **Path:** `public/assets/ui/panel.png`
- **Size:** 512 × 512
- **Layout:** design as a **9-slice** (note safe corner/edge insets ~48 px)
- **Prompt:** *[master style, flat graphic]* A rugged UI panel background: a
  weathered metal/canvas plate with riveted corners, a subtle desert-tan
  gradient, a thin teal accent border, faint scratches. Neutral center for text.
  Designed to stretch as a 9-slice (keep corners in the outer 48 px).

### 8.13 Button (idle / hover / pressed)
- **Path:** `public/assets/ui/button.png`
- **Size:** 384 × 192 sheet
- **Layout:** grid 1 × 3 = **3 frames**, 384 × 64: idle, hover, pressed
- **Prompt:** *[master style, flat graphic]* A rugged rectangular UI button in
  three states stacked vertically: idle (tan metal with teal border), hover
  (brighter teal glow), pressed (darker, inset). Riveted corners, no text.
  9-slice friendly.

### 8.14 Upgrade shop item slot
- **Path:** `public/assets/ui/slot.png`
- **Size:** 128 × 128
- **Prompt:** *[master style, flat graphic]* A square inventory/upgrade slot
  frame: dark inset well with a teal beveled border and corner rivets,
  transparent center, for showing an upgrade icon. 9-slice friendly.

### 8.15 Title logo
- **Path:** `public/assets/ui/logo.png`
- **Size:** 1024 × 512
- **Transparency:** yes
- **Prompt:** *[master style, flat graphic, THIS ASSET MAY INCLUDE TEXT]* A game
  title logo reading **"APACHE THUNDER"** in a bold rugged military
  stencil/serif hybrid, weathered metal texture with tan and gunmetal, a teal
  underline accent and a small helicopter silhouette integrated into the
  lettering, subtle scorch wear. Transparent background. Heroic and punchy.

### 8.16 Title / menu background
- **Path:** `public/assets/ui/title_bg.png`
- **Size:** 1920 × 1080
- **Transparency:** no (full-bleed background)
- **Prompt:** *[master style, but a full scenic illustration]* A dramatic wide
  desert battlefield backdrop at golden hour seen from a high 3/4 angle: rolling
  dunes, a distant burning enemy base with smoke columns, an attack helicopter
  banking in silhouette against a warm hazy sky, sun flare. Cinematic, room at
  the top-center for the logo and space at the bottom for menu buttons. No text.

### 8.17 Loading / progress bar
- **Path:** `public/assets/ui/loadbar.png`
- **Size:** 512 × 128 sheet
- **Layout:** grid 1 × 2 = **2 frames**, 512 × 64: empty track, full fill
- **Prompt:** *[master style, flat graphic]* A loading bar in two stacked
  frames: (1) an empty rugged metal track/groove, (2) a teal energy fill. Rivets
  at the ends, transparent background, 9-slice friendly horizontally.

---

## 9. Delivery Checklist

- [ ] All paths exist under `public/assets/` exactly as written.
- [ ] Units, helicopter, and directional props authored **facing UP**.
- [ ] Terrain tiles are **opaque and seamlessly tileable**.
- [ ] Flying objects have **no baked shadow**; ground objects have baked AO.
- [ ] Animation sheets use the specified uniform grid and frame count.
- [ ] Straight-alpha PNG-32; no stray halos; ~6 px rotation padding on units.
- [ ] Palette matches the master style string (warm desert; red=enemy,
      teal/blue=friendly, gold=objective/reward, white=neutral).

---

## § Template for New Requests (append below during the build)

```
### <number>.<n> <Asset name>
- **Path:** `public/assets/<category>/<file>.png`
- **Size:** <W> × <H>
- **Layout:** single frame | sheet grid <cols> × <rows> = <frames> frames,
  <cellW> × <cellH> each (uniform cells, 0 px gutter, left→right, top→bottom)
- **Facing:** UP (units/heli/directional props/projectiles) | n/a (static)
- **Transparency:** yes/no — baked shadow? yes/no (flying = no; ground = yes)
- **Prompt:** *[master style]* <detailed description conveying subject,
  orientation (facing UP where applicable), materials, palette accents
  (red=enemy, teal/blue=friendly, gold=objective, white=neutral), and any
  emissive/animation notes>
- **Notes:** <alignment/pivot, tiling, 9-slice insets, reuse/supersedes, etc.>
```

<!-- New assets discovered during the build go here: -->

---

## 12. Assets Discovered During Build

### 12.1 Enemy heli rotor (dedicated spinning disc)
- **Path:** `public/assets/sprites/units/enemy_heli_rotor.png`
- **Size:** 224 × 224
- **Layout:** single frame (a full motion-blurred disc), centered on hub
- **Facing:** n/a (radially symmetric)
- **Transparency:** yes, **no baked shadow** (flying)
- **Prompt:** *[master style]* A spinning main-rotor disc seen from directly
  above, matching §1.2 but tuned to read over a **dark olive** airframe: a
  translucent motion-blur ring in cool gunmetal-grey with a faint **red hub
  accent** and a darker four/five-arm blade hint, a small crisp central hub.
  Slightly higher contrast and a touch brighter at the rim than the player
  rotor (~35–50% opacity ring) so it stays visible against the villain
  fuselage. No fuselage, just the rotor disc, centered.
- **Notes:** Pivot dead-center on the hub; scaled for the 160 × 160
  `enemy_heli_body.png` (disc overhangs the fuselage, same body-to-disc ratio
  as the player's 192 body / 256 disc). Supersedes the §2.9 "reuse
  `apache_rotor.png`" instruction. Post-process:
  `python tools/fit_sprite.py <src> public/assets/sprites/units/enemy_heli_rotor.png --width 224 --height 224 --pad 6 --fringe 0`.
