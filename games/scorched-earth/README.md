# Scorched Earth (Web)

A faithful, modern-graphics recreation of the classic artillery game — pure
client-side JavaScript, HTML and CSS. No build step, no dependencies.

## Run

Serve the directory with any static file server:

```sh
# Node
npx serve .          # then open http://localhost:3000

# Python
python -m http.server 8123
```

Then open the printed URL. Opening `index.html` directly from the filesystem
(`file://`) also works — all scripts are plain `<script>` tags.

## Controls

- **Roster screen**: add human and bot players, pick bot difficulty, press
  **Start Game**.
- **Aim**: drag the mouse — drag distance from the tank sets velocity; release
  to lock. Or use **← / →** to adjust angle and **↑ / ↓** power.
- **Fire**: **Space**.
- **Cycle weapon**: **Tab**, or keys **1–6**, or click a weapon in the bottom
  bar (1 missile, 2 napalm, 3 shotgun, 4 nuke, 5 ricochet, 6 cluster).
- **Menu**: **Esc**. **Resume** goes back to the match.
- **Mute**: **M**.
- **Touch screens**: the stick turns the turret (left/right) and sets the power (up/down); push
  further to go faster. Fire is on the right. You can still drag on the battlefield to aim.

## Features

- Procedurally generated terrain, destructible with craters; napalm burns a
  wind-blown scar, nukes carve huge holes.
- Turn-based play: hot-seat humans vs. AI bots. AI evaluates shots on a cloned
  terrain height array so the live battlefield is never mutated during
  planning.
- Wind changes each turn and pushes shells and napalm; clouds drift with the
  wind and reverse direction when it flips.
- Weapons: missile, napalm, shotgun, nuke, **ricochet**, **cluster** — each
  with distinct blast/damage/radius scaling from the firing tank's power.
  Ricochet bounces off terrain up to 3 times (horizontal restitution 0.82,
  vertical 0.55) before popping; cluster splits into a fan of 5 bomblets on
  impact. AI planning mirrors live physics for both (preview arcs included).
- Voxel-ish terrain dents, particle effects (fire, sparks, rings, smoke),
  screen shake, muzzle flash, gradient night sky with stars and vignette.
- WebAudio SFX (shot, explosion, impact, win/lose) with gesture-safe init.
- Health bars, per-tank ammo, up-to-date HUD (target, weapon, ammo, power,
  wind), and a game-over overlay.

## Files

| File            | Purpose                                        |
|-----------------|------------------------------------------------|
| `index.html`    | Page shell, HUD, menu, weapon bar              |
| `style.css`     | Layout and theming                             |
| `js/util.js`    | Math/random helpers (`rand`, `randi`, `pick`)  |
| `js/sound.js`   | WebAudio SFX engine                            |
| `js/terrain.js` | Height-map terrain generation and carving      |
| `js/game.js`    | Game state, turns, physics, AI, weapons        |
| `js/render.js`  | Canvas rendering (pre-rendered sky, particles) |
| `js/main.js`    | Boot, input wiring, roster menu, main loop     |

## Changelog

- **2026-08** — Clouds now drift in the direction of the current wind and
  reverse when the wind flips each turn (calm keeps a gentle ambient drift).
- **2026-08** — Out-of-ammo self-destruct: when turn resolution finds any
  surviving tank with zero ammo, it explodes on the spot ("RAN OUT OF AMMO!").
  A lone survivor still wins even with an empty stock; if everyone is empty
  the game ends in a draw. A guard in the main update loop also ends the turn
  immediately if the current player is dead or out of ammo at aim time.
- **2026-08** — New weapons: **ricochet** (3 ground bounces, or up to 6 wall
  bounces, then explodes when the hop dies) and **cluster** (splits into 5
  bomblets spread over a 40°–140° fan on impact). Weapon bar, projectile
  rendering, AI aim, and the aim preview all support them; AI simulates the
  cluster as a bomblet swarm cone. Select with keys 5–6 as well as Tab/click.
