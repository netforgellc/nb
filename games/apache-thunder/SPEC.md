# Apache Thunder — Game Specification

A web-based, modern **top-down helicopter combat game** in the tradition of
*Desert Strike: Return to the Gulf* and *Cleared Hot*. The player pilots an
attack helicopter across a single, large, procedurally generated map, earning
money by destroying enemy forces and completing ad-hoc missions discovered in
the landscape, then flying back to base to spend that money on upgrades.

---

## 1. Design Pillars

1. **Momentum-driven flight.** The helicopter has weight and inertia. Movement
   is about managing drift, not pixel-perfect steering. It should *feel* like a
   heavy machine, never like a twin-stick spaceship.
2. **Explore-and-earn open map.** One seamless, seeded world. No level select.
   The player chooses where to go; danger and reward scale with distance from
   base.
3. **Risk vs. logistics.** Fuel, ammo, and armor are finite. Every sortie is a
   loop: leave base loaded, cause maximum destruction, return before you run
   dry. Death or ditching costs progress.
4. **Meaningful upgrades.** Money is the single currency. Upgrades are chunky
   and felt immediately (more rockets, tougher armor, longer range).
5. **Readable at a glance.** Top-down 3/4 orthographic view, high-contrast
   silhouettes, clear friend/foe/objective color language.

---

## 2. Platform & Tech Stack

| Concern            | Choice                                                        |
| ------------------ | ------------------------------------------------------------- |
| Target             | Desktop & tablet web browsers (Chrome, Edge, Firefox, Safari) |
| Language           | TypeScript (strict)                                           |
| Bundler / dev      | Vite                                                          |
| Renderer           | PixiJS v8 (WebGL, batched sprites)                            |
| Audio              | Howler.js                                                     |
| Procedural noise   | `simplex-noise`                                               |
| RNG                | Seedable PRNG (`mulberry32` / `alea`) for reproducible worlds |
| State/persistence  | `localStorage` (save slot: cash, upgrades, seed, discovered)  |
| Physics            | Custom lightweight arcade integrator (no heavy physics lib)   |
| Assets             | PNG sprites/tiles with alpha; JSON sprite atlases where noted  |

**Rendering model:** A single scrolling world layered as:
`terrain tiles → decals/roads → ground shadows → structures/props →
units (sorted by y) → projectiles → effects (explosions/smoke) → HUD`.
The camera follows the helicopter with a soft lead in the direction of travel.

**Coordinate system:** World units == pixels at 1.0 zoom. World is a bounded
square (see §5). Y increases downward. Structures and units are drawn with a
slight 3/4 top-down bias (tops visible, short front faces) for readability;
terrain tiles are flat orthographic.

---

## 3. Core Gameplay Loop

```
Spawn at BASE (fully fueled/armed)
        │
        ▼
Fly out into the map ──► engage enemies / discover mission markers
        │                        │
        │                        ▼
        │                 complete objective ──► earn cash + reputation
        ▼                        │
manage fuel / ammo / armor ◄─────┘
        │
        ▼
Return to BASE landing pad ──► auto refuel/rearm/repair (free, over time)
        │                       + open UPGRADE SHOP (spend cash)
        ▼
Repeat, pushing deeper into more dangerous territory
```

A run ends (soft) when the player lands at base; it ends (hard) when the
helicopter is destroyed or runs out of fuel away from base.

---

## 4. The Helicopter (Player)

### 4.1 Flight model
- **Top-down, always-visible rotor.** The airframe rotates to face its heading.
- **Thrust & drift:** Directional input applies acceleration; the craft carries
  velocity and decelerates via drag. Turning re-vectors thrust, so hard reversals
  produce visible drift.
- **Facing vs. movement:** With mouse aiming enabled, the nose tracks the cursor
  independently of movement direction (strafing), Cleared-Hot style. With
  keyboard-only, nose follows movement.
- **Altitude is abstracted:** The heli always flies at a fixed cruise height over
  ground; it casts a drop-shadow offset below it. It cannot land except on the
  base pad and designated helipads. (No manual altitude control in v1.)

### 4.2 Vitals (consumable resources)
| Resource | Behavior |
| -------- | -------- |
| **Armor (HP)** | Depletes from enemy fire/collisions. At 0 → destroyed. |
| **Fuel** | Drains continuously with time (faster under heavy thrust). Hits 0 → forced descent → destroyed if away from a pad. |
| **Chain gun ammo** | Large pool, cheap. Regenerates slowly? No — refill at base/ammo pickups. |
| **Rockets (Hydra)** | Medium pool, area damage. |
| **Missiles (Hellfire)** | Small pool, heavy single-target, lock-on. |

### 4.3 Weapons
1. **Chain gun** — rapid, low damage, hitscan-ish fast tracer rounds, slight
   spread. Primary trigger.
2. **Hydra rockets** — dumb-fire salvo, splash damage, arcs slightly. Secondary.
3. **Hellfire missiles** — lock onto the nearest/targeted enemy, high damage,
   limited count. Tertiary.

Weapon stats (rate, damage, capacity, range) are all upgrade targets (§7).

### 4.4 Controls
| Action | Keyboard/Mouse | Gamepad (nice-to-have) |
| ------ | -------------- | ---------------------- |
| Move | `WASD` / Arrows | Left stick |
| Aim | Mouse cursor | Right stick |
| Chain gun | Left click / `Space` | RT |
| Rockets | Right click / `E` | LT |
| Missiles | `Q` / Middle click | RB |
| Cycle target | `Tab` | LB |
| Map/pause | `M` / `Esc` | Start |

---

## 5. The World (Procedural Map)

- **Single bounded open map**, e.g. **8192 × 8192** world units, generated from a
  numeric **seed** (persisted; player can start a new seed for a fresh world).
- **Chunked generation:** world divided into e.g. 32×32 tile chunks streamed in
  around the camera; deterministic from `(seed, chunkX, chunkY)`.
- **Biomes** via layered simplex noise (elevation + moisture):
  - **Desert sand** (dominant), **cracked hardpan**, **rocky highlands**,
    **dry riverbed**, **oasis/scrub (green)**, **water (rivers/coast)**,
    **paved/road**.
- **Border:** map edges ring into impassable **water/ocean** or a mountain wall
  so the player cannot leave; a soft "return to combat area" nudge near edges.
- **Points of Interest (POIs)** placed by Poisson-disc sampling with density and
  threat scaling by distance from base:
  - Enemy **outposts, bases, SAM rings, convoys, patrol routes, bunkers,
    fuel depots, radar stations, bridges, villages (neutral), POW camps.**
- **Roads** connect major POIs (path-carved onto the tile map); convoys travel
  along them.
- **Fog of discovery:** the minimap only reveals POIs the player has scouted
  (persisted per seed).

### 5.1 Base (home)
The player's spawn. Contains the **landing pad** (auto refuel/rearm/repair while
grounded), the **upgrade shop** trigger, and defensive friendly turrets. Cannot
be destroyed. Always marked on the minimap.

---

## 6. Enemies & Structures

### 6.1 Mobile units
| Unit | Behavior | Threat |
| ---- | -------- | ------ |
| **Infantry** | Wander/patrol, small-arms fire, cheap kills | Low |
| **Technical/Jeep** | Fast, mounted MG, chases player | Low–Med |
| **APC** | Armored transport, drops infantry | Med |
| **Tank** | Slow, heavy cannon, high armor | High |
| **Mobile SAM (TEL)** | Fires guided AA missiles at the heli | High |
| **Patrol boat** | Water-only, MG + rockets | Med |
| **Enemy helicopter** | Aerial dogfight, mirrors player mobility | High |

### 6.2 Structures (static)
| Structure | Role |
| --------- | ---- |
| **Enemy HQ / base** | Objective hub, spawns units, high value |
| **AA turret** | Fixed anti-air gun, area denial |
| **SAM site** | Fixed guided-missile launcher |
| **Bunker** | Armored, houses infantry, mission target |
| **Radar tower** | Increases enemy accuracy in radius; disabling helps |
| **Fuel depot** | Explosive chain reaction, big cash on destruction |
| **Barracks** | Spawns infantry until destroyed |
| **Warehouse** | Loot: cash/ammo crates when destroyed |
| **Watchtower** | Spotter, sounds alarms |
| **Bridge** | Destructible; cutting it stops convoys (mission) |
| **POW camp / hut** | Rescue objective (see §8) |
| **Village (neutral)** | Non-combatants; damaging civilians penalizes reputation |

### 6.3 AI (arcade, lightweight)
- **States:** idle/patrol → alerted (in sensor range) → engaging → fleeing/dead.
- **Steering:** simple seek/flee + separation; ground units path along roads or
  straight-line with obstacle avoidance; AA/SAM lead the target.
- **Alarm propagation:** watchtowers/radar widen alert radius for nearby units.

---

## 7. Economy & Upgrades

### 7.1 Earning money
- **Kills:** each destroyed unit/structure grants cash by type (tank > jeep).
- **Missions:** ad-hoc objectives grant a lump sum + bonus for speed/no-damage.
- **Loot crates:** dropped by warehouses, convoys, and some structures.
- **Reputation** (secondary stat): rescuing POWs / sparing civilians raises it;
  higher rep unlocks better shop tiers and discounts. Harming civilians lowers it.

### 7.2 Spending (Upgrade Shop @ base)
Purchased between sorties. Each upgrade has tiers with rising cost.

| Category | Upgrades |
| -------- | -------- |
| **Airframe** | Max armor, armor regen rate, collision resistance |
| **Engine** | Top speed, acceleration, fuel capacity, fuel efficiency |
| **Chain gun** | Fire rate, damage, ammo capacity, reduced spread |
| **Rockets** | Salvo size, splash radius, capacity, reload |
| **Missiles** | Lock speed, damage, capacity, dual-lock |
| **Systems** | Radar range (minimap reveal), missile-warning receiver, flares (SAM countermeasure), cargo (loot value +%) |

Persisted in the save. Upgrades apply immediately on next undock.

---

## 8. Missions (ad-hoc, found in the world)

Missions are discovered by flying near their POI (a marker appears). Accept
implicitly by entering the trigger radius. Types:

1. **Destroy target** — level a specific structure (fuel depot, HQ, radar).
2. **Assassination** — destroy a specific marked vehicle before it escapes.
3. **Rescue POWs** — destroy the camp's guards, land on the adjacent pad, board
   POWs, fly them back to base (fragile cargo — taking hits can lose them).
4. **Convoy interdiction** — destroy N vehicles of a convoy before they reach
   their destination.
5. **Escort** — protect a friendly vehicle traveling a road to safety.
6. **Recon/Photograph** — hover within range of a target for T seconds under fire.
7. **Sabotage bridge** — drop the bridge to sever a supply line.
8. **Timed defense** — hold a captured point against waves for T seconds.

Each mission shows: title, objective count/progress, timer (if any), reward.
Failure states: target escaped, escortee destroyed, timer expired, POWs lost.

---

## 9. HUD & UI

- **Vitals bars:** armor, fuel (top-left cluster with icons).
- **Weapon readout:** current ammo for chain gun / rockets / missiles with icons.
- **Cash & reputation** counters.
- **Minimap/radar** (corner): player blip + heading, base marker, discovered
  POIs, active mission marker, enemy blips within radar range.
- **Missile-warning indicator** (directional) when a SAM lock is active.
- **Objective tracker** panel (current mission title + progress).
- **Crosshair** at the aim point.
- **Screens:** Title/menu, Upgrade Shop, Pause, Game Over/Debrief (payout summary).

Color language: **friendly = blue/green**, **enemy = red**, **objective = gold**,
**neutral/civilian = white**.

---

## 10. Audio (out of art scope, listed for completeness)
Rotor loop, chain gun, rocket whoosh, missile launch/lock tone, explosions
(small/large), metal hits, SAM warning, cash pickup, mission accept/complete,
ambient desert wind, UI clicks, engine start/land. Handled by Howler.js.

---

## 11. Project Structure (proposed)

```
apache-thunder/
├─ index.html
├─ SPEC.md
├─ ART_REQUEST.md
├─ src/
│  ├─ main.ts               # bootstrap, Pixi app, game loop
│  ├─ core/                 # loop, input, camera, RNG, save, assets loader
│  ├─ world/                # gen (noise, biomes, POIs, roads), chunks, tiles
│  ├─ entities/             # helicopter, enemies, structures, projectiles
│  ├─ systems/              # physics, combat, AI, economy, missions, spawner
│  ├─ ui/                   # hud, minimap, shop, menus
│  └─ data/                 # tuning tables (weapons, units, upgrades, prices)
├─ public/
│  └─ assets/
│     ├─ sprites/           # units, helicopter, props
│     ├─ tiles/             # terrain tileset(s)
│     ├─ structures/        # buildings
│     ├─ effects/           # explosions, muzzle, smoke, projectiles
│     ├─ pickups/           # fuel/ammo/armor/cash/POW
│     └─ ui/                # hud, icons, panels, title, crosshair
└─ package.json
```

Asset paths referenced in `ART_REQUEST.md` are all under `public/assets/`.

---

## 12. Milestones

1. **M0 – Skeleton:** Pixi app, game loop, camera, placeholder heli that flies
   with momentum, drop-shadow.
2. **M1 – World:** seeded terrain gen, chunk streaming, biomes, roads, borders.
3. **M2 – Combat:** chain gun/rockets/missiles, projectiles, first enemy (jeep,
   tank), damage/death, explosions.
4. **M3 – Economy loop:** base pad refuel/rearm/repair, cash on kill, upgrade
   shop, persistence.
5. **M4 – Content:** full enemy roster, structures, AI states, alarm propagation.
6. **M5 – Missions:** POI markers, all mission types, debrief screen.
7. **M6 – Polish:** minimap, warnings, audio, title/menu, balance pass, mobile
   input.

---

## 13. Definition of Done (v1)
- One seeded open map is fully explorable with streamed chunks and no leaks.
- Player can fly, fight with all three weapons, take/deal damage, and die.
- Cash is earned from kills, loot, and missions; spent on working upgrades that
  persist across sessions.
- Base refuel/rearm/repair loop works; at least 4 mission types are completable.
- HUD, minimap, and upgrade shop are functional and readable.
- All shipped art is loaded from `public/assets/` per `ART_REQUEST.md`.
