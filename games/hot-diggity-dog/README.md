# Hot Diggity Dog

You're a wiener dog in a huge arena: gobble hot dogs to grow, grab power-ups, and
out-slither the other dogs. TypeScript + PixiJS 8 + Vite.

## Run it

```bash
npm install
npm run dev        # live-reloading dev server (served at /)
```

| Command             | What it does                                                            |
| ------------------- | ----------------------------------------------------------------------- |
| `npm test`          | Unit tests (Vitest). Run these after changing game logic.               |
| `npm run lint`      | ESLint + Prettier check                                                 |
| `npm run format`    | Auto-format with Prettier                                               |
| `npm run typecheck` | TypeScript check                                                        |
| `npm run build`     | Production build into `dist/` (served at `/hot-diggity-dog/`)           |
| `npm run atlas`     | Regenerate the sprite atlas from `art/` (only needed after art changes) |
| `npm run sounds`    | Regenerate the sound effects after editing `tools/make-sounds.ts`       |
| `npm run test:e2e`  | Browser tests (Playwright, needs Chrome)                                |

## Where things are

- `src/systems/`: game rules (movement, collisions, power-ups, scoring, AI)
- `src/config/`: tunable numbers (`GameConfig.ts`), game modes and skins
- `src/render/`: drawing; `src/ui/`: menus and HUD; `src/audio/`: sound routing
- `tests/`: unit tests
- `art/`: source SVG art. `public/atlas/`, `public/textures/` and `src/generated/` are generated
  from it, and committed so builds look the same on every computer.

Add `?debug` to the game's address to see frame rate and entity counts while you play.

Design docs: [`SPEC.md`](SPEC.md) (how the game should work), [`PLAN.md`](PLAN.md) (architecture
and decisions) and [`ART.md`](ART.md) (art pipeline).

**Sound:** the effects in `public/audio/` are made by `tools/make-sounds.ts`. Change a recipe and
run `npm run sounds`, or replace a `.wav` with your own recording. There is no music yet.
