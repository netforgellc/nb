# AGENTS.md: instructions for AI coding assistants

You are helping someone who is **learning to program** make a change to one of the games in this
repo. Favor small, understandable changes and explain what you did in plain language.

## Repo map

- `site/`: the home page, a console you plug the games into. Plain JavaScript bundled with esbuild.
  - `src/games.js`: the list of cartridges. **Start here to add or change one.**
  - `src/room.js`: the 3D living room (Three.js), used on computers. `src/pocket.js`: the handheld,
    used on phones and tablets. Add `?console=tv` or `?console=pocket` to the address to force one.
  - `src/player.js`: runs a game in the screen. `src/crt.js`: static, boot logo. `src/sound.js`: noises.
  - `public/`: HTML, CSS, fonts and label art, copied as-is.
- `games/<name>/`: one folder per game, served at `/<name>/` on the site.
  - `hot-diggity-dog/`: TypeScript, PixiJS 8, Vite. Has unit tests (Vitest), ESLint and Prettier.
    Read `SPEC.md` (design) and `PLAN.md` (architecture and decisions) before larger changes.
  - `apache-thunder/`: TypeScript, Three.js, Vite. A helicopter campaign; read `SPEC.md` first. `src/sim.ts` (rules),
    `src/coast.ts` (maps), `src/network.ts` (the enemy), `src/missions.ts`, `src/scenery.ts` (what breaks) and `src/ship.ts` decide what happens and are
    unit tested. `src/view.ts` and `src/fx.ts` only draw it. Raise `RULES` in `src/campaign.ts` if a change would break
    saved games. Runs full window (`fill`).
  - `scorched-earth/`: plain JavaScript in `js/`, loaded with `<script>` tags. No build, no modules.
    See `README.md` and `HANDOFF.md`.
  - `neon-drift/`: a single plain-JavaScript file, `game.js`. No build.
  - `skyburst/`: TypeScript, Three.js, Vite. A fireworks workshop; read `SPEC.md` first.
    `src/recipe.ts` (shells), `src/pieces.ts` (everything that stands on its own), `src/sim.ts` (flight) and `src/launchpad.ts` (tubes, wheelbarrow)
    hold the rules and are unit tested.
    `src/fx.ts` draws the bursts, `src/bench.ts` is the building screen. Runs full window (`fill` in
    `site/src/games.js`).
  - `yeti-or-not/`: TypeScript, Three.js, Vite. An endless ski run with a yeti; read `SPEC.md` first.
    `src/sim.ts` (rules and tuning), `src/mountain.ts` (the slope) and `src/crowd.ts` (other people) decide what
    happens and are unit tested. `src/view.ts`, `src/ragdoll.ts` and `src/endings.ts` only draw it. Raise `WORLD` in
    `src/mountain.ts` if a change makes old challenge links unfair. Runs full window (`fill`).
  - `glitch-harvest/`: TypeScript, Three.js, Vite. Haul fruit across a glitching circuit board; read `SPEC.md` first.
    `src/sim.ts` (rules and tuning), `src/board.ts`, `src/glitch.ts`, `src/visitors.ts`, `src/chips.ts` (upgrades) and
    `src/unlocks.ts` decide what happens and are unit tested. `src/view.ts` and what it uses only draw it. Raise
    `RULES_NO` in `src/sim.ts` if a change makes old challenge links unfair. Runs full window (`fill`).
  - `nice-things/`: TypeScript, Three.js, Vite. A bull wrecks a china shop; read `SPEC.md` first. `src/sim.ts` (rules),
    `src/room.ts` (what stands in each room), `src/stars.ts` and `src/receipt.ts` decide what happens and are unit tested.
    The rest only draws it or plays sounds. After changing a room, run `npm run measure`. Runs full window (`fill`).
- `app/`: the Android and iPhone app, a packed copy of the site. See `app/README.md`. `app/games.json` lists its games.
  - `last-brick-standing/`: TypeScript, Three.js, Vite. A brick breaker with 40 levels and an endless tower; read
    `SPEC.md` first. `src/level.ts` (levels as small text drawings), `src/structure.ts` (what holds up what), `src/game.ts`
    (rules), `src/boss.ts`, `src/tower.ts` and `src/unlocks.ts` decide what happens and are unit tested. The rest only
    draws it. After changing a level, run `npm run measure`. Runs full window (`fill`).
- `scripts/build-site.mjs`: builds every game into `dist/`. `scripts/serve.mjs` serves it.

## Commands

From the repo root:

- `npm start`: build everything and serve at http://localhost:8080/
- `npm run check`: tests, lint and full build. **Must pass before a PR.**

Inside a game folder that has a `package.json`:

- `npm install`, then `npm run dev` (live reload), `npm run build`, `npm run typecheck`
- Hot Diggity Dog also has `npm test`, `npm run lint` and `npm run format`.

## Rules

1. **Stay inside one game's folder** unless the task is explicitly about the site or the tooling.
2. **Keep the change small and focused** on what was asked. No drive-by refactors, renames or
   reformatting of code you weren't asked to touch.
3. **Never weaken or delete tests to make them pass.** Fix the code, or explain why a test is wrong.
4. **Add or update tests** in `games/hot-diggity-dog/tests/` when changing Hot Diggity Dog game logic.
5. **No new dependencies** without saying why in the PR description. Prefer what's already used.
6. **Don't hardcode deploy paths.** Games are served from a subpath (`/hot-diggity-dog/`). Use
   `import.meta.env.BASE_URL` (or the existing `assetUrl()` helper in Hot Diggity Dog) for runtime
   asset URLs, and relative paths in the plain-JS games.
7. **Don't commit generated output:** `dist/`, `node_modules/`, `test-results/`, `coverage/`.
8. **Hot Diggity Dog art:** `public/atlas/`, `public/textures/` and `src/generated/` are generated
   from `art/` but committed on purpose. Only run `npm run atlas` if you changed files in `art/`.
   The text in the logo and social card renders with the machine's fonts and can come out wrong,
   so check `public/textures/ui_logo@2x.png` afterwards and don't commit a broken one.
9. **Never add secrets** (API keys, tokens, passwords) to any file.
10. Run `npm run check` from the repo root and make sure it passes before saying you're done.

## Pull requests

Start the title with the game folder, e.g. `hot-diggity-dog: add a pickle power-up`. In the
description, say what changed, why, and how it was tested (commands run, what was played).
