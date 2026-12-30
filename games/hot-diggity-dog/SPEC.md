# Hot Diggity Dog — Game Specification

> A polished, modern browser game. You are a wiener dog racing around a huge arena,
> gobbling hot dogs to grow longer and thicker, grabbing power-ups, and out-slithering
> rival dogs. Snake mechanics × snake.io scale × a whole lot of charm.

---

## 0. Document Map

1. [Vision & Pillars](#1-vision--pillars)
2. [Core Gameplay](#2-core-gameplay)
3. [Game Mechanics (numbers)](#3-game-mechanics-numbers)
4. [Power-Ups & Pickups](#4-power-ups--pickups)
5. [Code Spec — Architecture](#5-code-spec--architecture)
6. [Code Spec — Data Model](#6-code-spec--data-model)
7. [Code Spec — Systems](#7-code-spec--systems)
8. [Code Spec — Rendering & Camera](#8-code-spec--rendering--camera)
9. [Code Spec — Input](#9-code-spec--input)
10. [Code Spec — AI Opponents](#10-code-spec--ai-opponents)
11. [Code Spec — Netcode (optional MP)](#11-code-spec--netcode-optional-multiplayer)
12. [Graphical Design Spec — Art Direction](#12-graphical-design-spec--art-direction)
13. [Graphical Design Spec — Asset Manifest](#13-graphical-design-spec--asset-manifest)
14. [Audio Spec](#14-audio-spec)
15. [UI / UX Spec](#15-ui--ux-spec)
16. [Progression, Meta & Monetization](#16-progression-meta--monetization)
17. [Performance & Quality Bar](#17-performance--quality-bar)
18. [Milestones](#18-milestones)

---

## 1. Vision & Pillars

**Elevator pitch:** _Hot Diggity Dog_ is a fast, juicy, cute-but-competitive arena
game where a dachshund ("wiener dog") is literally a wiener — a growing sausage-body
snake. Eat hot dogs, grow, and dominate a large shared arena against bots (and,
optionally, other players).

**Design pillars**

- **Juicy & Cute.** Every action gets feedback: bouncy feet, wagging tail, squash/stretch,
  particles, screen pop. The dog must be _adorable_.
- **Readable at speed.** Even in chaos, the player instantly reads their dog, threats,
  food, and power-up state.
- **Easy to play, deep to master.** One-thumb control. Mastery comes from boosting,
  cornering, power-up timing, and trapping opponents.
- **Session-friendly.** A round is 3–8 minutes. Instant restart. "One more run" loop.

**Target platforms:** Desktop + mobile web (Chrome, Safari, Firefox, Edge). Portrait and
landscape supported. 60 FPS target on a mid-tier 2021 phone.

---

## 2. Core Gameplay

- You control a wiener dog that moves **continuously** (never stops) around a large
  circular arena.
- Steering: the **head** turns toward a target direction; the **body segments follow**
  the head's path (classic trailing snake).
- **Eating hot dogs** adds length. Accumulated food crosses thresholds that increase the
  dog's **girth/size tier** (thicker body, bigger head).
- **Power-ups** temporarily buff or debuff you (speed, score multiplier, magnet — or
  slowdown, shrink, reversed controls).
- **Collisions:**
  - Head → another dog's **body** = you die (that dog scores your dropped food).
  - Head → **arena wall** = you die (or bounce, see [3](#3-game-mechanics-numbers) config).
  - Head → head = the **smaller/slower** dog dies (tie: both die).
- **Death** scatters your length into a trail of collectible hot dogs. Instant respawn or
  "Play Again."
- **Goal:** climb the leaderboard by length/score before the round timer ends (or endless
  in casual mode).

**Modes**

| Mode            | Description                                    | Players                 |
| --------------- | ---------------------------------------------- | ----------------------- |
| **Solo Romp**   | Single-player vs AI bots, no server needed.    | 1 + bots                |
| **Arena.io**    | Shared realtime arena.                         | up to 50 + bots to fill |
| **Time Attack** | 3-minute score rush, dense food.               | 1 + bots                |
| **Daily Dish**  | Fixed seed + modifier of the day, leaderboard. | 1 + bots                |

MVP ships **Solo Romp** + **Time Attack** (no server). Netcode is Phase 2.

---

## 3. Game Mechanics (numbers)

All values are **tunable** via a `GameConfig` object (see [6](#6-code-spec--data-model)).
Units: world units (wu). Arena is a circle.

| Parameter                   | Value                         | Notes                                                                     |
| --------------------------- | ----------------------------- | ------------------------------------------------------------------------- |
| Arena radius                | 4000 wu                       | Solo; scales with player count in MP                                      |
| Wall behavior               | `DEATH` (default) \| `BOUNCE` | Config per mode                                                           |
| Base move speed             | 220 wu/s                      | Size-tier scaled ×0.94 per tier                                           |
| Turn rate (max angular vel) | 260°/s                        | Lower at higher tiers (heavier feel)                                      |
| Boost speed                 | ×1.9 base                     | Consumes length while held                                                |
| Boost cost                  | 1 segment / 0.6 s             | Min length 5 to boost                                                     |
| Segment spacing             | 0.55 × body radius            | Overlap for smooth sausage look                                           |
| Start length                | 6 segments                    |                                                                           |
| Length per hot dog          | +1 segment                    | Big/golden hot dogs = +3 / +8. Past length 120, scaled by (120 / length)² |
| Size tiers                  | 6                             | See tier table below                                                      |
| Head–body self-collision    | OFF                           | You can't kill yourself on your own body                                  |
| Respawn invulnerability     | 2.0 s                         | Pulsing; can eat, cannot die                                              |
| Food value on death         | 60% of length                 | Rounded, scattered as hot dogs                                            |

**Size tiers** (girth grows as total eaten crosses thresholds):

| Tier | Total hot dogs eaten | Body radius (wu) | Head scale | Speed mult |
| ---- | -------------------- | ---------------- | ---------- | ---------- |
| 1    | 0                    | 14               | 1.00       | 1.00       |
| 2    | 15                   | 18               | 1.10       | 0.97       |
| 3    | 40                   | 23               | 1.20       | 0.94       |
| 4    | 80                   | 29               | 1.32       | 0.91       |
| 5    | 150                  | 36               | 1.45       | 0.88       |
| 6    | 260                  | 44               | 1.60       | 0.85       |

> Tier-up is a **celebrated moment**: brief slow-mo pop, "puff" particle ring, bark SFX,
> girth tween over 0.4 s.

**Scoring**

- Score accrues **per pickup**: `score += floor(foodValue × sizeTier × comboMult)`, plus a
  kill bonus of 50 × the victim's tier when you cut off another dog. `bestLength` is tracked separately.
  Leaderboard sorts by score.
- **Combo:** eating within 1.2 s of the last bite raises a combo meter (×1 → ×5). Missing
  the window decays it.

---

## 4. Power-Ups & Pickups

Pickups spawn across the arena and on a timed budget (see [7](#7-code-spec--systems)).
Each has a **world sprite**, a **HUD status chip** while active, and a **pickup burst**.

### 4.1 Food (always positive)

| Item              | Effect                         | Spawn weight | Visual cue                  |
| ----------------- | ------------------------------ | ------------ | --------------------------- |
| **Hot Dog**       | +1 length                      | common       | Small hot dog, gentle bob   |
| **Big Dog**       | +3 length                      | uncommon     | Larger, foil-wrapped        |
| **Golden Dog**    | +8 length, +brief sparkle      | rare         | Gold bun, radiant glow      |
| **Death Scatter** | dropped length from a dead dog | on-death     | Faint colored tint of owner |

### 4.2 Positive Power-Ups

| Item                   | Effect                                           | Duration | Stacking          |
| ---------------------- | ------------------------------------------------ | -------- | ----------------- |
| **Watermelon** 🍉      | Speed ×1.5 (independent of boost)                | 6 s      | Refresh, no stack |
| **Pizza** 🍕           | Score multiplier ×2 on all food                  | 8 s      | Refresh           |
| **Bacon** 🥓           | Magnet: pulls nearby food to you (radius 260 wu) | 7 s      | Refresh           |
| **Star / Sparkler** ✨ | Invincible + phase through bodies                | 4 s      | Refresh, no stack |
| **Coffee** ☕          | Turn rate +40% (tight cornering)                 | 6 s      | Refresh           |
| **Mustard Trail** 🌭   | Leaves a slick that slows dogs who cross it      | 5 s      | Refresh           |

### 4.3 Negative Power-Ups (hazards)

Negative pickups look **tempting but risky** (sit among food); readable by red/purple
aura and a distinct silhouette. Some are thrown by/left behind opponents.

| Item                    | Effect                                 | Duration | Counterplay                 |
| ----------------------- | -------------------------------------- | -------- | --------------------------- |
| **Chili Pepper** 🌶️     | Speed ×0.65 (sluggish)                 | 5 s      | Grab Watermelon to cancel   |
| **Ice Cube** 🧊         | Controls "slippery": reduced turn rate | 5 s      | Coffee cancels              |
| **Fly / Rotten Dog** 🪰 | Removes 20% length                     | instant  | Avoid; magnet won't pull it |
| **Dizzy Bone** 💫       | Reversed steering                      | 4 s      | Sparkler clears all debuffs |
| **Vacuum** 🌀           | Repels nearby food away from you       | 6 s      | Wait it out                 |

**Debuff rules**

- Positive and negative of the same axis (speed, turn) **cancel** on pickup.
- **Sparkler/Star** clears all active debuffs when grabbed.
- Max 3 simultaneous status effects shown as HUD chips (oldest hidden but active).
- Debuff pickups **never** appear inside the respawn-safe radius.

---

## 5. Code Spec — Architecture

**Language/tooling**

- **TypeScript**, strict mode.
- **Vite** for dev/build. ES modules. Zero heavyweight game engine.
- **Rendering:** `PixiJS v8` (WebGL/WebGPU 2D) for sprites, particles, filters. Canvas 2D
  fallback path is out of scope; require WebGL.
- **State/UI shell:** lightweight — plain TS + a small reactive store for menus/HUD
  (no React required; may use `lit` or hand-rolled). HUD overlays as DOM on top of the
  Pixi canvas for crisp text and accessibility.
- **Audio:** Web Audio directly; effects are generated WAVs (`tools/make-sounds.ts`).
- **Physics:** custom (no physics engine). Spatial hashing for broad-phase.
- **Testing:** `Vitest` (unit for math/systems), Playwright (smoke/perf).
- **Lint/format:** ESLint + Prettier.

**Design: fixed-timestep simulation, decoupled render**

```
main loop (requestAnimationFrame):
  accumulator += dt (clamped to 0.25s)
  while accumulator >= STEP (1/60):
      world.step(STEP)          // deterministic sim
      accumulator -= STEP
  renderer.draw(world, alpha)   // alpha = accumulator/STEP for interpolation
```

- Simulation is **deterministic** (seeded RNG) so Solo replays / Daily Dish are
  reproducible and MP can add rollback later.
- **ECS-lite**: entities are plain records held in typed arrays/pools; systems are pure
  functions over the world. Avoid per-frame allocation (pool vectors, reuse arrays).

**Module layout**

```
src/
  main.ts                 # bootstrap, RAF loop, scene switching
  config/
    GameConfig.ts         # all tunables (section 3/4)
    assets.ts             # asset manifest keys
  core/
    World.ts              # world state container
    step.ts               # fixed-step orchestrator (calls systems in order)
    rng.ts                # seeded PRNG (mulberry32/xoshiro)
    math.ts               # vec2, angleLerp, clamp, wrap
    pool.ts               # object/array pooling
    spatialHash.ts        # broad-phase grid
    events.ts             # typed event bus (bite, death, tierUp, powerup)
  entities/
    Dog.ts                # dog struct + segment ropes
    Pickup.ts             # food + powerups
  systems/
    inputSystem.ts
    steeringSystem.ts     # head heading -> movement
    bodyFollowSystem.ts   # segment trailing / rope
    boostSystem.ts
    powerupSystem.ts      # timers, apply/cancel/stack
    spawnSystem.ts        # food + powerup budget
    collisionSystem.ts    # head-vs-body, head-vs-head, wall, pickups
    aiSystem.ts           # bot brains
    scoreSystem.ts        # length, tier, combo, leaderboard
    deathSystem.ts        # scatter, respawn
  render/
    Renderer.ts           # Pixi stage, layers, camera
    DogView.ts            # sprite assembly + feet/tail animation
    PickupView.ts
    ParticleFx.ts
    Camera.ts
    Minimap.ts
  audio/
    AudioBus.ts
  ui/
    Hud.ts                # score, length, minimap, status chips, leaderboard
    Menus.ts              # main menu, mode select, game over
    store.ts              # reactive UI state
  net/                    # Phase 2
    NetClient.ts
    protocol.ts
    snapshotInterp.ts
```

**System execution order (per step)**

`input → ai → steering → boost → bodyFollow → spawn → collision → powerup → score → death`

---

## 6. Code Spec — Data Model

```ts
// Vectors are flat {x,y}; segments stored as ring buffers to avoid shifting.

interface GameConfig {
  arenaRadius: number;
  wallMode: 'DEATH' | 'BOUNCE';
  baseSpeed: number; // wu/s
  turnRateDeg: number; // deg/s
  boostMult: number; // 1.9
  boostCostPerSec: number; // segments/sec while boosting
  minBoostLength: number;
  segmentSpacing: number; // × bodyRadius
  startLength: number;
  tiers: SizeTier[];
  respawnInvuln: number; // s
  foodDropRatio: number; // 0.6
  spawn: SpawnConfig;
  powerups: Record<PowerUpId, PowerUpDef>;
  combo: { window: number; maxMult: number };
}

interface SizeTier {
  minEaten: number;
  bodyRadius: number;
  headScale: number;
  speedMult: number;
}

type DogId = number;

interface Dog {
  id: DogId;
  isPlayer: boolean;
  alive: boolean;
  // head
  pos: Vec2;
  heading: number; // radians
  targetHeading: number;
  speed: number; // current effective speed
  // body: path history + segment sampling
  path: PathBuffer; // recent head positions (ring buffer)
  length: number; // # segments
  segments: Float32Array; // sampled positions, xy interleaved (derived each step)
  totalEaten: number;
  tier: number;
  bodyRadius: number;
  // state
  boosting: boolean;
  invulnUntil: number; // sim time
  effects: ActiveEffect[]; // active powerups/debuffs
  combo: { mult: number; lastBiteAt: number };
  score: number;
  // cosmetic
  skinId: string;
  hatId?: string;
  // ai
  brain?: BotBrain;
  // render cache (not part of sim determinism)
  view?: DogView;
}

interface ActiveEffect {
  id: PowerUpId;
  until: number; // sim time
  magnitude: number;
  axis: 'speed' | 'turn' | 'score' | 'magnet' | 'invuln' | 'control' | 'none';
}

interface Pickup {
  id: number;
  kind: PickupKind; // 'hotdog' | 'bigdog' | 'golden' | 'watermelon' | ...
  pos: Vec2;
  value: number; // length or effect strength
  ownerTint?: number; // for death-scatter color
  bobPhase: number; // animation offset
}

interface World {
  time: number; // sim seconds
  rng: RNG;
  config: GameConfig;
  dogs: Map<DogId, Dog>;
  pickups: Pickup[];
  hash: SpatialHash; // rebuilt each step for collision
  events: EventBus;
  leaderboard: { id: DogId; name: string; score: number }[];
  mode: GameMode;
}
```

**Body representation (important):** store a **path history ring buffer** of head
positions with cumulative arc-length. Segment `i` samples the point at arc-length
`i × spacing` back along the path. This gives smooth, gap-free trailing independent of
frame rate and is O(length) per step. Cap path buffer length to
`maxLength × spacing / minSampleDist`.

---

## 7. Code Spec — Systems

**steeringSystem**

- Rotate `heading` toward `targetHeading` clamped by `turnRateDeg × turnMods × dt`.
- `angleLerp` via shortest signed delta. Apply `Dizzy Bone` by negating input delta,
  `Ice Cube`/`Coffee` by scaling turn rate.

**bodyFollowSystem**

- Push head pos into `path`. Resample `segments` at spacing intervals. Interpolate the
  tail segment for smooth growth/shrink (fractional length).

**boostSystem**

- While `boosting && length > minBoostLength`: `speed ×= boostMult`, drain length at
  `boostCostPerSec` (drop a hot dog behind the tail every whole segment lost — feeds the
  arena economy). Emit boost particles.

**spawnSystem**

- Maintain target food density: `targetFood = k × arenaArea`. Refill toward target with a
  per-second budget so it feels organic.
- Power-up budget: at most `N` active on the field; spawn on Poisson timer with weighted
  table; bias spawns toward mid-density areas (not on top of players, not in safe radius).
- Golden Dog: low fixed chance per spawn, at most 4 on the field, announced with a faint chime + minimap ping.

**collisionSystem** (uses spatial hash; only heads are active queries)

- **Head vs pickups:** radius test head vs pickup → apply effect, emit event, remove/respawn.
- **Head vs body:** query hash cells around head; test head circle vs each nearby foreign
  segment circle. Skip if invuln/Star. On hit → mark victim dead, credit killer.
- **Protected dogs** (respawn or Star) bounce off the wall instead of dying.
- **Head vs head:** compare tier then speed then coin-flip; smaller dies.
- **Wall:** distance from center > `arenaRadius − bodyRadius`. `DEATH` → die; `BOUNCE` →
  reflect heading, small speed penalty.

**powerupSystem**

- Tick `effects`, drop expired, recompute per-dog modifiers (speed/turn/score/magnet).
- Apply cancel rules (opposing axis), Sparkler clears debuffs, refresh-not-stack.
- Magnet (Bacon): pull pickups within radius toward dog each step.
- Every dog draws in food and positive pickups just beyond its bite, so nobody orbits a snack.

**scoreSystem**

- Update tier from `totalEaten`; on tier change emit `tierUp`.
- Combo: if `time − lastBiteAt ≤ window` on bite → `mult = min(mult+1, maxMult)`, else reset.
- Update leaderboard (top 10 by score).

**deathSystem**

- Scatter `floor(length × foodDropRatio)` hot dogs along the dead body path with jitter and
  owner tint. Emit `death`. Player → show Game Over overlay; bots → schedule respawn, clear of
  other bodies and off the player's screen, with their score back to zero.

**Determinism rules:** all randomness through `world.rng`; no `Math.random`, no wall-clock
in sim; systems never read render state.

---

## 8. Code Spec — Rendering & Camera

**Layers (back → front)**

1. Arena floor (tiled grass/park texture + subtle vignette + boundary fence ring).
2. Ground decals (mustard trails, shadows).
3. Pickups.
4. Dogs — bodies (tail→head so head draws on top).
5. Particles (bites, tier-up, boost, death confetti).
6. World-space labels (dog names, combo popups).
7. Screen-space HUD (DOM overlay).

**DogView assembly**

- Body = **one textured ribbon** (`bodyRibbon.ts`) along the interpolated spine, exactly
  `bodyRadius` wide each side, using the skin's repeating `dog_strip_<skin>` art. Tail triangles
  draw first, so a coiled dog overlaps itself correctly. Swallowed snacks travel down the body
  as a bulge. Head, ears, paws, tail, and rump are recoloured per skin at build time.
- Rivals carry a **name tag** that stays the same size on screen at any zoom.
- **Feet:** 4 small paw sprites attached at fixed body offsets, animated with a **procedural
  trot cycle** — vertical bob + fore/aft swing driven by distance traveled (so feet speed
  matches movement). Alternate diagonal pairs. Squash on "contact."
- **Head:** layered sprite (skull + snout + ears + eyes + tongue). Ears flap by heading
  angular velocity. Tongue lolls out while boosting/eating.
- **Tail:** wag sine driven by turn input + a happy wag burst on eating.
- **Squash & stretch:** stretch along travel when boosting; squash on tier-up.
- **Expressions:** neutral, happy (eating), dizzy (debuff), scared (near bigger dog / wall),
  dead (X eyes).

**Camera**

- Follows player head with **look-ahead** (lead by velocity) and smoothing (critically
  damped). Zoom scales with size tier (bigger dog → slightly zoomed out) with clamps.
- Screen shake on death/tier-up/collision (trauma model, decays).

**Minimap**

- Circular minimap top-right: arena ring, player (bright), bots (dim dots sized by length),
  golden dog ping, and a "danger" edge glow near walls.

**Interpolation:** render uses `alpha` to lerp head/segment positions between last two sim
states for buttery motion at any refresh rate.

**Performance:** cull off-screen dogs/pickups from draw (sim still runs). Batch pickups by
texture atlas. Cap particles with pooled emitter. Target < 4 ms/frame render on desktop.

---

## 9. Code Spec — Input

- **Mouse/trackpad (desktop):** `targetHeading` = angle from screen-center (player head) to
  cursor. **Left-click / Space** = boost.
  The mouse stays in the window during a round and the game draws its own pointer; Esc or any menu
  frees it. A setting turns this off.
- **Touch (mobile):** floating **virtual joystick** (drag anywhere on left/lower area) sets
  heading; a dedicated right-side **BOOST** button (or a second finger) = boost.
- **Keyboard (optional):** WASD/arrows set a discrete heading (smoothed), Shift = boost.
- **Gamepad (optional):** left stick heading, A/RT boost.
- Input is sampled each frame, fed into sim as `targetHeading` + `boostHeld`.
- Deadzone, sensitivity, and invert options in settings. Reversed-control debuff flips the
  mapping at the sim layer, not the input layer.

---

## 10. Code Spec — AI Opponents

Bots fill the arena and provide the "io" feel. Brains are cheap FSM + steering behaviors.

**States:** `FORAGE` (seek nearest good pickup), `HUNT` (cut off a smaller dog's head),
`FLEE` (avoid larger dog / wall), `PANIC` (imminent collision, hard turn + maybe boost).

**Steering behaviors (blended, weighted):**

- Seek nearest high-value pickup (weight ↑ for golden/powerups).
- Avoid walls (repulsion growing near boundary).
- Avoid foreign bodies (whisker raycasts ahead: 3 feelers; steer away from nearest hit).
- Encircle target (for HUNT): aim ahead of victim's head.
- Wander (Perlin/steer noise) so bots don't look robotic.

**Difficulty tiers:** reaction latency, whisker length, boost aggression, and mistake rate
scale by difficulty. Add human-like imperfection (occasional late reaction).

**Personality flavors** (cosmetic + weight tweaks): Greedy, Aggro, Cowardly, Trickster
(baits with mustard trails). Names from a pun pool: _Frank, Bun-Bun, Sir Barks, Relish,
Coney, Chili Dog, Sir Loin_…

**Budget:** cap active bots (e.g. 25 in solo). AI updates can run at 20 Hz (not every step)
with cached decisions to save CPU.

---

## 11. Code Spec — Netcode (optional multiplayer)

Phase 2. Authoritative server; clients render interpolated snapshots.

- **Server:** Node + `uWebSockets.js`, runs the same deterministic sim at 30 Hz ticks.
- **Transport:** WebSocket (binary). Optional WebTransport/UDP later.
- **Model:** server-authoritative. Client sends input (`targetHeading`, `boostHeld`) at
  30 Hz. Server broadcasts **delta snapshots** (only nearby entities via interest
  management using the spatial hash).
- **Client:** entity interpolation (100 ms buffer) for remote dogs; **client-side
  prediction** for local head with server reconciliation. Segments follow predicted head.
- **Protocol:** compact binary (varint IDs, quantized positions int16, heading uint8).
  Message types: `Join, Input, Snapshot, Event(bite/death/powerup/tierUp), Leave`.
- **Anti-cheat:** server validates speed/turn/boost; ignores impossible inputs. No
  client-trusted collisions.
- **Scale:** shard arenas at ~50 players; spin instances; matchmaker assigns least-full.
- **Fallback:** if no server/offline, seamlessly run Solo with bots.

---

## 12. Graphical Design Spec — Art Direction

**Overall style:** modern, **flat-with-soft-gradients** vector look, thick clean outlines
optional (2–3 px, slightly darker than fill), rounded corners, chunky friendly shapes,
subtle drop shadows for depth. Think "premium mobile casual" — glossy, bright, food-fair
energy. Vector-first (SVG source) rendered to a texture atlas.

**Mood:** sunny summer cookout / county fair. Playful, appetizing, energetic.

**Color palette**

| Role          | Name             | Hex                             |
| ------------- | ---------------- | ------------------------------- |
| Primary brand | Mustard Yellow   | `#FFB627`                       |
| Secondary     | Ketchup Red      | `#E4572E`                       |
| Accent        | Relish Green     | `#7CB518`                       |
| Bun           | Toasted Bun      | `#E8B96A`                       |
| Sausage       | Frankfurter      | `#C1440E` / highlight `#E86A33` |
| Arena grass   | Park Green       | `#5FA84E` / `#4E9440` stripes   |
| Sky/UI base   | Cream            | `#FFF6E6`                       |
| Ink/outline   | Cocoa            | `#3A2A1A`                       |
| Danger aura   | Chili Purple-Red | `#B23A48` glow                  |
| Positive aura | Fresh Mint       | `#38B000` glow                  |
| Gold          | Golden Bun       | `#FFD23F` + `#FFE9A8` sheen     |

**Typography**

- Display/logo: a chunky rounded **slab** (e.g. custom or "Baloo 2" / "Fredoka" weight
  700–800). Slight upward arc on the wordmark, a hot-dog dotting the "i".
- HUD numbers: clean geometric rounded sans (Fredoka / Nunito), tabular figures.
- All text high-contrast with a soft outline or shadow for readability on grass.

**Iconography rules:** each pickup silhouette must be distinguishable at ~24 px. Positive
items get a **mint rim-light**, negatives a **red/purple rim + slight jitter**. Consistent
3/4 top-down perspective matching the arena camera (near top-down with slight tilt).

**Perspective:** arena is top-down with a gentle ~15° tilt; sprites drawn as if seen from
above-front so feet and faces read. Shadows are soft ellipses beneath entities.

---

## 13. Graphical Design Spec — Asset Manifest

Every item to create. **Format:** SVG master → PNG, packed into a Pixi spritesheet at
@1x/@2x (`Spritesheet` + JSON), or emitted as a standalone texture when it tiles or fills
the screen. Sizes are at @1x; vector sources are resolution-independent, raster masters are
authored at @3x and downscaled. Animation is procedural unless a table says otherwise.
Power-up HUD chips are generated from the world sprites at build time, not authored —
see Appendix B.

### 13.1 The Dog (hero asset)

Modular so skins/tiers/expressions recombine.

| Asset                  | Description                                                                                   | Spec                                                                                                           |
| ---------------------- | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| **Head base**          | Dachshund head, 3/4 top-down, floppy ears, big friendly eyes, snout with nose.                | 128×128 @1x. Separate layers: skull/fur, ears (L/R), eyes, eyebrows, snout+nose, mouth, tongue. Pivot at neck. |
| **Ears (flap)**        | L/R ear pieces pivoted at base for angular-velocity flap.                                     | Attached; 3 flap poses or skeletal rotate.                                                                     |
| **Eyes (expressions)** | Sprite set: neutral, happy (^^), wide (scared), dizzy (spirals), dead (X), blink.             | 32×32 each, 6 frames.                                                                                          |
| **Tongue**             | Loll-out tongue for boost/eat.                                                                | 2 states (in/out) + wag.                                                                                       |
| **Body segment**       | Tileable sausage cross-section (frankfurter gradient + soft top highlight) for the rope mesh. | 64×64 tileable vertically; must tile seamlessly along body. Provide skin tints.                                |
| **Body end caps**      | Rounded nub for tail-end segment.                                                             | 64×64.                                                                                                         |
| **Tail**               | Wagging tail sprite attached to last segment.                                                 | 48×48, pivot at base; procedural sine wag.                                                                     |
| **Paws ×4**            | Front-L/R, back-L/R little paws for trot cycle.                                               | 40×40 each, 4-frame trot (lift, forward, plant, push) or procedural transform + squash.                        |
| **Shadow**             | Soft ellipse under dog (per segment, faded).                                                  | 96×32, multiply blend.                                                                                         |
| **Collar (optional)**  | Cosmetic collar near head.                                                                    | 64×24.                                                                                                         |

**Dog animations (procedural preferred, spritesheet fallback):**

- **Trot:** feet bob & swing driven by traveled distance; diagonal pairs alternate; 8-phase.
- **Wag:** tail sine; happy-burst on eat.
- **Ear flap:** rotation from turning.
- **Squash/stretch:** boost stretch, tier-up squash.
- **Blink:** every 3–6 s random.
- **Death:** X eyes, tongue out, body goes limp + confetti burst.

**Skins (color/pattern variants of body + head fur):** Classic Wiener, Chili Dog (reddish),
Chicago (green relish accents), Corn Dog (golden battered texture), Dalmatian-dog, Neon,
Golden (premium). Each = tint set + a body strip.

**Hats/cosmetics (optional slot on head):** party hat, chef toque, tiny bun-hat, sunglasses,
mustard-bottle backpack. 64×64 each with head-pivot anchor.

### 13.2 Food & Pickups (world sprites)

Each: **world sprite** (with idle bob), **pickup burst** particle, **HUD chip icon**
(24×24), and optional **minimap dot color**.

| Asset                  | Visual                                      | World size           | Aura              | Notes                           |
| ---------------------- | ------------------------------------------- | -------------------- | ----------------- | ------------------------------- |
| **Hot Dog**            | Classic bun + sausage + mustard zigzag.     | 40×40                | none              | Gentle bob + slow spin sparkle. |
| **Big Dog**            | Foil-wrapped larger dog.                    | 56×56                | faint mint        | Slight shine sweep.             |
| **Golden Dog**         | Gold bun, radiant rays, sparkles.           | 60×60                | strong gold glow  | Rotating ray halo + particles.  |
| **Watermelon** 🍉      | Juicy wedge, seeds.                         | 44×44                | mint rim          | Speed lines on pickup.          |
| **Pizza** 🍕           | Cheesy slice, pepperoni.                    | 44×44                | mint rim          | ×2 pops on pickup.              |
| **Bacon** 🥓           | Wavy strips.                                | 44×44                | mint rim          | Magnet ripple ring.             |
| **Star/Sparkler** ✨   | Bright star / sparkler stick.               | 46×46                | white/gold        | Twinkle anim.                   |
| **Coffee** ☕          | Steamy cup.                                 | 42×42                | mint rim          | Steam wisps.                    |
| **Mustard (trail)** 🌭 | Mustard bottle pickup + ground slick decal. | 42×42 / decal 128×64 | mint              | Decal fades over lifetime.      |
| **Chili Pepper** 🌶️    | Red pepper, sweat drop.                     | 44×44                | red/purple jitter | Looks tempting.                 |
| **Ice Cube** 🧊        | Frosty cube, shine.                         | 42×42                | cyan jitter       | Slippery shimmer.               |
| **Fly/Rotten Dog** 🪰  | Green-tinted dog + fly + stink lines.       | 44×44                | sickly green      | Buzzing fly loop.               |
| **Dizzy Bone** 💫      | Bone with spiral stars.                     | 44×44                | purple jitter     | Wobble idle.                    |
| **Vacuum** 🌀          | Little swirl/vacuum.                        | 44×44                | dark swirl        | Inward particle hint.           |

> **Readability contract:** at play zoom, positives read "grab me" (bright, mint rim,
> steady bob); negatives read "careful" (red/purple rim, subtle jitter/wobble). Silhouettes
> unique so no two are confused at 24 px.

### 13.3 Arena & Environment

| Asset                   | Description                                                                                                 | Spec                                                                    |
| ----------------------- | ----------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| **Grass floor**         | Tileable park grass with subtle mowed stripes.                                                              | 512×512 seamless tile; two-tone stripes.                                |
| **Boundary**            | Red-and-cream kerb with a hedge behind it, marking the wall.                                                | Tiled ring band; the ground inside glows red when you near it (danger). |
| **Ground decals**       | Non-collidable decor: picnic blankets, ketchup splats, chalk lines, flowers. Grills stand outside the kerb. | 88–256px, low density, no gameplay effect.                              |
| **Vignette / lighting** | Soft radial vignette + warm sunlight gradient overlay.                                                      | Fullscreen shader/quad.                                                 |
| **Boost particles**     | Little dust puffs + speed lines behind dog.                                                                 | Pooled emitter.                                                         |
| **Bite burst**          | Crumbs + mustard fleck pop on eating.                                                                       | 6–10 particles.                                                         |
| **Tier-up ring**        | Expanding "puff" ring + confetti.                                                                           | One-shot.                                                               |
| **Death confetti**      | Celebratory scatter + floating hot dogs.                                                                    | Pooled.                                                                 |
| **Golden ping**         | Minimap + world beacon for golden dog.                                                                      | Pulsing marker.                                                         |

### 13.4 UI Assets

| Asset                 | Description                                                                                             | Spec                                       |
| --------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| **Logo / wordmark**   | "HOT DIGGITY DOG" chunky slab, arc, hot-dog on the "i".                                                 | Vector, transparent PNG, multiple sizes.   |
| **Button set**        | Primary (mustard), secondary (cream), danger (ketchup); rounded, glossy, pressed/hover/disabled states. | 9-slice for scaling.                       |
| **HUD frame**         | Score pill, length pill, combo meter, boost/length bar.                                                 | Rounded pills, soft shadow.                |
| **Status chips**      | 24×24 icon + timer ring for each active power-up.                                                       | Reuse pickup icons; ring fills down.       |
| **Minimap frame**     | Circular bezel + arena ring + dots.                                                                     | Vector.                                    |
| **Leaderboard panel** | Top-10 list, medals for 1–3.                                                                            | Semi-transparent card.                     |
| **Virtual joystick**  | Base ring + thumb knob (mobile).                                                                        | 160/72 px, low opacity.                    |
| **Boost button**      | Round mobile boost button with flame icon.                                                              | 96×96, pressed state.                      |
| **Modals**            | Main menu, mode select, settings, game over, pause.                                                     | Card layouts, cream bg, mustard accents.   |
| **Toasts/callouts**   | "×2!", "TIER UP!", "GOLDEN DOG!", combo popups.                                                         | Animated text sprites/DOM.                 |
| **Loading screen**    | Animated dog running in place + progress bun-bar.                                                       | Bar fills like a bun filling with sausage. |

### 13.5 Marketing / Meta (optional)

App icon (dog head + hot dog), social share card, favicon, splash images.

---

## 14. Audio Spec

**Music:** upbeat, playful, county-fair/ragtime-meets-modern loop; a calmer menu track and
an energetic in-round track; light stinger on tier-up and death. Dynamic layer that adds
intensity as length grows.

**SFX (all short, punchy, cartoon-food themed):**

| Event                 | Sound                                                                                                       |
| --------------------- | ----------------------------------------------------------------------------------------------------------- |
| Eat hot dog           | "gulp/chomp" + tiny squeak; pitch rises with combo.                                                         |
| Big/Golden dog        | richer chomp + sparkle chime.                                                                               |
| Tier up               | ascending "puff/boing" + happy bark.                                                                        |
| Boost start/loop      | whoosh + panting loop.                                                                                      |
| Power-up (positive)   | bright "ding-up" per type (watermelon = juicy splash, pizza = "cha-ching", bacon = sizzle, star = twinkle). |
| Debuff (negative)     | comedic "wah-wah" / slip / buzz.                                                                            |
| Near miss             | subtle "whoosh" swell.                                                                                      |
| Kill (you eat a body) | satisfying "crunch" + coins.                                                                                |
| Death (you)           | sad trombone/whimper + confetti pop.                                                                        |
| UI                    | soft clicks, hover blips, panel woosh.                                                                      |
| Countdown/start       | "3-2-1 GO!" bark.                                                                                           |

Audio settings: master/music/sfx sliders, mute, respects tab-visibility (pause on blur).

---

## 15. UI / UX Spec

**Screen flow:** Boot/Loading → Main Menu → (Mode Select / Settings / Cosmetics) →
Countdown → In-Game (HUD) → Game Over → (Play Again / Menu).

**Main menu:** big animated logo, one prominent **PLAY** button, name input (with random pun
name), skin preview of your dog trotting, mode select, settings, cosmetics, leaderboard.

**In-game HUD (screen-space DOM overlay):**

- Top-left: **Score** pill + **Length** + **combo meter** (fills, shows ×N).
- Top-right: **circular minimap** + **leaderboard** (top 5, you highlighted).
- Bottom-center: **boost/length bar** (shows how much boost fuel you have).
- Left of center-bottom: active **status chips** with countdown rings.
- Mobile: joystick (lower-left), boost button (lower-right), auto-hide when idle.
- Transient callouts: "TIER UP!", "×2 PIZZA!", "GOLDEN DOG SPOTTED!", kill feed ("You
  chomped Frank!").

**Game Over screen:** final score, best length, "highest tier reached," rank on the board,
a fun stat ("hot dogs eaten: 128"), **Play Again** (instant), share button, cosmetics unlock
progress.

**Accessibility & options**

- Colorblind-safe pickup shapes (not color alone); high-contrast outline toggle.
- Reduce-motion toggle (less screen shake, calmer particles).
- Left/right joystick handedness, sensitivity, invert.
- Scalable HUD; SFX/music sliders; captions for callouts.
- Keyboard fully playable; focus states on menus.

**Onboarding:** first-run 15-second interactive tip overlay (steer to cursor, hold to boost,
eat hot dogs, avoid bodies, grab green power-ups / dodge red ones). Skippable.

---

## 16. Progression, Meta & Monetization

- **Cosmetics only** (no pay-to-win): skins, hats, collars, death-confetti themes, trail
  colors. Earned via **Bones** (soft currency from playing) + optional premium.
- **Daily Dish:** rotating modifier (e.g. "Giant Dogs," "Speed Day," "Golden Rush") with a
  daily leaderboard and bonus Bones.
- **Challenges:** rotating tasks ("reach Tier 4," "eat 3 golden dogs," "survive 5 min").
- **Unlock progression:** account level from XP; cosmetic unlocks at milestones.
- **No ads in-round;** optional rewarded ad for a cosmetic reroll or double daily Bones
  (clearly optional). Persist meta locally (`localStorage`) + cloud when accounts exist.

---

## 17. Performance & Quality Bar

- **60 FPS** desktop and mid-tier mobile; graceful degrade (particle/entity caps) on low-end.
- Sim step budget < **3 ms**; render < **4 ms** at 50 dogs + ~800 pickups on screen budget.
- No GC hitches: pool vectors, particles, path buffers; avoid per-frame allocations.
- Spatial hash keeps collision near O(n) with local density.
- Initial load < **3 s** on broadband (atlas + code split; lazy-load audio/music).
- WebGL required; detect & message unsupported browsers.
- Deterministic sim verified by golden-seed unit tests (same seed+inputs → same state).
- Input latency < 50 ms perceived (predictive local head).
- Memory stable over a 10-minute session (no leaks; view objects returned to pools on death).

**Testing**

- Unit: math (angleLerp, arc sampling), spawn budget, powerup cancel/stack rules, tier
  thresholds, combo, scatter counts, determinism.
- Integration: full step over N ticks with scripted inputs vs golden snapshot.
- Perf/smoke (Playwright): boot, play 60 s with scripted bot-only world, assert FPS &
  no console errors.

---

## 18. Milestones

**M0 — Prototype (grey-box):** RAF fixed loop, one dog, mouse steering, trailing body,
eat-to-grow, wall death, camera follow. No art (circles).

**M1 — Core juice:** DogView with feet trot + tail + head, tiers with celebration, boost,
particles, SFX, HUD (score/length/minimap), full art atlas v1.

**M2 — Arena & AI:** bots with steering behaviors, spawn budget, power-ups (all positive +
negative), combo, leaderboard, Solo Romp + Time Attack modes.

**M3 — Polish:** menus, game over, cosmetics/skins, settings, onboarding, accessibility,
audio pass, performance pass to hit the quality bar. **Ship web (Solo).**

**M4 — Multiplayer (Phase 2):** authoritative server, interest-managed snapshots, client
prediction/interpolation, matchmaking, anti-cheat. **Ship Arena.io.**

**M5 — Live ops:** Daily Dish, challenges, cosmetic drops, seasonal events.

---

### Appendix A — Naming & Voice

Puns everywhere but tasteful: modes ("Solo Romp," "Time Attack," "Daily Dish"), bot names
(Frank, Relish, Coney…), callouts ("Hot diggity!", "Well done!", "You're on a roll — er,
bun!"). Keep copy short and warm.

### Appendix B — File/Atlas Conventions

- **Sources.** Vector masters in `art/src/<group>/*.svg`; cleaned raster masters in
  `art/gen/<group>/*@3x.png`. Groups: `dog`, `pickups`, `environment`, `ui`, `meta`.
  Assets are **discovered from the group directory** by `tools/build-atlas.ts` — dropping a
  file in is enough to ship it. `art/asset-manifest.json` carries only routing and
  exceptions, never a file inventory.
- **Output.** `public/atlas/game@<scale>x.{png,json}` (the Pixi gameplay spritesheet at
  @1x/@2x) and `public/textures/<key>@<scale>x.png` for standalone assets.
  `src/generated/atlas-keys.ts` exports the key union and `art-metrics.ts` the measured opaque
  bounds used by the rig. Build output is never hand-edited or committed.
- **Key naming.** Derived mechanically: `prefix + '_' + basename`, kebab flattened to
  snake, extension and `@3x` stripped. Prefixes: `dog`, `pickup`, `env`, `ui`, `meta`.
  So `src/ui/plate-button.svg` → `ui_plate_button`, `gen/meta/splash@3x.png` → `meta_splash`.
- **Power-up chips** are **generated**, not authored: each of the 11 power-up SVGs is
  rasterized a second time at 24 px as standalone `chip_<name>` texture. One source, two uses.
- **DOM-facing UI is never packed.** CSS needs whole files for 9-slice `border-image`; `ui`,
  `meta`, and chips therefore ship under `public/textures/`.
- **Other never-packed assets.** Seamless tiles (`env_grass_tile`, `dog_strip_*`) and fullscreen quads (`env_vignette`) ship standalone — atlas frames cannot
  wrap-repeat, and fullscreen art blows the page budget.
- One gameplay atlas; standalone DOM/tiling/meta textures; one WAV per sound cue in
  `public/audio/`, loaded on the first gesture.
