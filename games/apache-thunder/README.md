# Apache Thunder

A top-down helicopter combat game in the tradition of *Desert Strike*. One large,
seeded, procedurally generated map; fly out, destroy things, complete contracts
found in the landscape, and return to base to spend the money on upgrades.

Built with TypeScript, PixiJS v8, and Vite. See [`SPEC.md`](SPEC.md) for the game
design and [`IMPLEMENTATION_PLAN.md`](IMPLEMENTATION_PLAN.md) for the build
history and architecture notes.

---

## Requirements

| Tool | Version |
| --- | --- |
| Node | `^20.19.0 \|\| >=22.12.0` (enforced via `engines`) |
| npm | 9+ (developed on 11) |
| Python + Pillow | only for the art pipeline in `tools/` |

---

## Quick start

```bash
npm install
npm run dev
```

Then open the URL Vite prints. **Note the base path:** the app is served from a
subdirectory, so the real URL is:

```
http://localhost:5173/apache-thunder/
```

Hitting `http://localhost:5173/` redirects there automatically.

> If `npm install` warns that `esbuild` has an unapproved install script, run
> `npm approve-scripts esbuild`. The approval is already recorded in
> `package.json` under `allowScripts`, so a clean clone should not need this.

### Scripts

| Command | Does |
| --- | --- |
| `npm run dev` | Dev server with HMR |
| `npm run typecheck` | `tsc --noEmit`, strict |
| `npm run build` | Typecheck, then production build into `dist/` |
| `npm run preview` | Serve the built `dist/` locally |

---

## Deploy root (base path)

The build root is configurable and defaults to **`/apache-thunder/`**.

Override it with the `BASE_PATH` environment variable:

```bash
# default: https://example.com/apache-thunder/
npm run build

# domain root: https://example.com/
BASE_PATH=/ npm run build

# nested path (leading/trailing slashes optional)
BASE_PATH=games/thunder npm run build

# assets served from a CDN origin
BASE_PATH=https://cdn.example.com/thunder npm run build
```

`vite.config.ts` normalises the value, so `apache-thunder`, `/apache-thunder`,
and `/apache-thunder/` all produce the same result.

**Do not hardcode paths in game code.** Runtime asset URLs are built from
`import.meta.env.BASE_URL` (see `src/core/assets.ts` and `src/audio/audio.ts`).
They must stay absolute — a bare `assets/...` would resolve relative to the
current page and 404 when the app is served from a subpath without a trailing
slash.

---

## Deploying

`npm run build` emits a fully static site in `dist/`. There is no server-side
component, no API, and no client-side router, so any static host works: Netlify,
Vercel, Cloudflare Pages, GitHub Pages, S3 + CloudFront, nginx, Caddy.

1. Build with the correct base for the target URL (above).
2. Upload the contents of `dist/`.
3. Confirm the deployed path matches `BASE_PATH`. A mismatch is the single most
   common failure: the page loads but the JS bundle 404s.

### Content-Security-Policy

PixiJS normally compiles shader, uniform, UBO, and particle sync functions with
`new Function`, so a host whose CSP omits `unsafe-eval` makes it refuse to start
with:

```
boot failed: Current environment does not allow unsafe-eval,
please use pixi.js/unsafe-eval module to enable support.
```

`src/main.ts` imports `pixi.js/unsafe-eval`, which installs eval-free polyfills,
so **no `unsafe-eval` grant is required**. A policy this strict is enough:

```
default-src 'self';
script-src 'self' blob:;
worker-src 'self' blob:;
img-src 'self' data: blob:;
style-src 'self' 'unsafe-inline';
connect-src 'self' data: blob:
```

`blob:` is needed for Pixi's worker creation, and `style-src 'unsafe-inline'`
for the inline stylesheet in `index.html`. To check a build against a CSP
locally:

```bash
npm run build
node tools/csp_server.mjs dist 4173 /apache-thunder
# open http://localhost:4173/apache-thunder/
```

That server sets the policy above and deliberately withholds `unsafe-eval`, so
a regression in the polyfill import fails loudly rather than only in production.


### Payload and caching

A build is roughly **9.4 MB**, dominated by art (~8 MB of PNGs). The largest
files are `ui/title_bg.png` (3.1 MB) and `effects/explosion_large.png` (1.5 MB).
Enable gzip/brotli on your host; PNGs will not compress much further, so plan on
the art being the real cost of a cold load.

`dist/assets/` mixes two kinds of file with different cache needs:

| Contents | Naming | Suggested `Cache-Control` |
| --- | --- | --- |
| JS bundles (`index-<hash>.js`) | content-hashed | `public, max-age=31536000, immutable` |
| Art copied from `public/` (`.png`) | **stable names, no hash** | `public, max-age=3600` |

Do not blanket-apply `immutable` to `dist/assets/**`, or replacing a sprite will
not reach clients that have already cached it.

### Known dead weight

`public/assets_old/` (0.7 MB, ~8% of the asset payload) is superseded placeholder
art. Nothing in `src/` references it, but Vite copies `public/` verbatim, so it
ships in every build. To drop it from deploys without deleting the files, move it
outside `public/`:

```bash
mkdir -p art_reference && mv public/assets_old art_reference/
```

---

## Controls

### Keyboard and mouse

| Action | Input |
| --- | --- |
| Fly | `W A S D` / arrows |
| Aim | mouse (nose decouples from travel — strafing) |
| Chain gun | left click / `Space` |
| Rockets | right click / `E` |
| Missiles | `Q` / middle click |
| Cycle lock target | `Tab` |
| Flares | `F` |
| Upgrade shop (while landed) | `B` |
| Pause | `Esc` |
| Debug overlay | `F3` |

### Touch (tablet)

- **Left half:** drag to steer with a virtual stick.
- **Right half:** touch to aim there and hold the chain gun.
- **On-screen buttons** appear after the first touch: rockets, missiles, `FLR`
  (flares), `TGT` (cycle target), pause, and a contextual shop button that shows
  only while landed on the pad.

Every action is reachable by touch alone. The one exception is typing a custom
seed on the title screen, which needs a hardware keyboard — use `?seed=N` in the
URL instead.

---

## Dev notes

**Seeds.** The world is fully determined by one integer seed. Force one with a
query parameter:

```
http://localhost:5173/apache-thunder/?seed=4242
```

Without it, the seed is read from the save, or generated once and stored. The
same seed always produces an identical map, POI layout, and mission set.

**Save data.** Cash, reputation, upgrade tiers, seed, and discovered POIs live in
`localStorage` under `apache-thunder.save`. To wipe progress:

```js
localStorage.clear()
```

**Debug overlay.** `F3` toggles a readout of fps, position, biome, resident
chunk/tile counts, live entity counts, and pool occupancy — useful for spotting
streaming or pooling regressions.

**World size.** `WORLD_SIZE` in `src/data/tuning.ts` is 16384 and designed to be
raised by editing only that constant; resident chunk and tile counts are
independent of it.

---

## Project layout

```
src/
  core/       loop, input, camera, rng, assets, save, math
  world/      noise, biomes, terrain, chunks, roads, POIs
  entities/   helicopter, enemies, structures, projectiles, pickups
  systems/    physics, combat, AI, alarms, collisions, economy, missions, spawner
  ui/         hud, minimap, shop, menus, title, touch controls, panel theme
  audio/      Howler façade
  data/       tuning tables (weapons, units, structures, upgrades, prices)
public/assets/  all shipped art, loaded fail-loud from a typed manifest
tools/          Python art pipeline (fit_sprite.py, generate_art.py)
```

Asset loading is deliberately **fail-loud**: a missing or renamed file throws at
boot rather than silently rendering a blank sprite. If the game refuses to start
after touching art, the thrown path is the answer.

---

## Current gaps

- **Audio is wired but silent.** `src/audio/audio.ts` owns rotor, weapon,
  explosion, pickup, lock, and missile-warning channels and is called from
  gameplay, but no files exist under `public/assets/audio/`. Missing sources fail
  quietly by design; adding the files needs no code change.
- **No gamepad support.** SPEC §4.4 lists it as nice-to-have. Keyboard, mouse,
  and touch are implemented.
- **`enemy_heli_rotor.png`** (ART_REQUEST §12.1) was specced but never generated;
  the enemy gunship reuses the player's rotor disc at reduced opacity.
