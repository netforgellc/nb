# Handoff Log

Last updated: 2026-08-20

## Ricochet + Cluster — Live-Verified (closed)

Both weapons implemented end-to-end and verified through the natural UI input
path (real keydowns on `document`, real `fire()`).

### Live physics (in `updateProjectiles` stop-handler, `js/game.js`)

- **Ricochet** (`WEAPONS.ricochet = {ammo:3, bounces:3, speed: p=>86*√p,
  blast: p=>24+0.3p, dmg: p=>32+0.6p}`): ground bounce
  `bounces--, vx*=0.82, vy=-|vy|*0.55`, snap to `terrain.h[hx]-6`, dust ×4 +
  `Sound.tick()`; dies with a normal explosion when `|vy| < 35` or the bounce
  budget runs out. Wall bounce: `wallBounces < 6`, `vx = -vx*0.8`, never
  bottom-bounces. Direct tank hit short-circuits.
- **Cluster** (`{ammo:2, bomblets:5, speed: p=>76*√p, blast: p=>14+0.12p,
  dmg: p=>18+0.25p}`): parent explodes/craters at impact, then **5** bomblets
  spawn at `stop.y-26`, `v=rand(240,360)`, fan `40+i*25 ± rand(-8,8)`
  (i=0..4; i=4 at ~140° goes backward). `clusterBomblet` entry
  `{minPower:10, speed: ()=>0, blast: p=>16+0.16p, dmg: p=>26+0.5p}` —
  velocity set at split time. Bomblets push during `for...of` is safe.
- **`computeFlight` mirrors both**: ground bounce identical constants
  (`bounces--, vx*=0.82, vy=-|vy|*0.55, y=h[hx]-6`, explode when budget
  exhausted or `|vy|<35`), wall `vx=-vx*0.8` max 6, tank-hit short-circuit;
  cluster gets 5 deterministic preview arcs (speed 300, fan `D2R*(40+i*25)`,
  maxT 6, skipped when parent goes off-screen). `evalWeapon` cluster swarm
  model: cone damage at `bw.blast(pow)+90` with 2.2× per-bomblet damage,
  carved clone before scoring.

### Natural-flow UI smoke (through real inputs, boot fresh each time)

- **Ricochet**: key `5` → HUD weapon `ricochet`; Space → flight observed;
  exactly ONE ricochet explosion (503,245, power 60); `ammo.ricochet 3→2`;
  crater −102 px (h 187→289); no tank damage; turn advanced to Bot, then
  back to Human (turn 3). Bot's own later shotgun craters appeared as
  expected in the same telemetry.
- **Cluster**: key `6` → HUD weapon `cluster`; Space → flight observed;
  parent `cluster` (920,287) + **exactly 5** `clusterBomblet` explosions at
  (1015,275), (812,280), (1015,306), (890,376), (994,322); `ammo.cluster
  2→1`; bot alive on its subsequent turn; craters up to −122 px (merged
  where bomblets landed close).
- Harness pattern reused: reload → real `#start` click → inject ONE pump
  (`setInterval(() => { g.update(1/60); write mw; }, 16)`) + `g.explode`
  wrapper (dedupe by `x,y,w`) + `g.makeProj` wrapper counting `clusterBomblet`
  spawns. Read results the instant `projN===0 && cur==='Bot 1'` so the bot's
  response turn can't pollute the capture.

## V6 Crater Mystery — Resolution (closed)

Symptom: one projectile impact appeared to produce two crater regions on a
hillside, suggesting a possible double carve.

Resolution: **single carve, no double-carve.** The apparent two regions are one
circle carved against a steep cliff face:

- Impact at (939.17, 371.83), power 60 (R ≈ 60px blast + carve margin).
- Region A `x 930–975`, max depth 140.7 px @ x=954: circle bottom dips far
  below a cliff whose pre-impact ground was h0[954] = 556, while impact Y is
  ≈372 — the carve digs through the full cliff thickness there.
- Region B `x 903–914`, max 23.2 px @ x=908: same circle grazing a local gully
  (h0 ≈ 372) near circle-rise, carving only a shallow dent.
- Reconciliation formula per column i:
  `expRem = max(0, (impactY + sqrt(R² − dx²)) − h0[i])` — positive means the
  circle bottom is BELOW original ground; result matches both regions exactly.
- Center error 15 px ≤ 40 px tolerance. Both tanks HP 100, ammo 4→3, bot
  frozen (startTurn hook `thinkDelay=1e18`).

Verification note: `h0 − bot` has the sign inverted — that was a verification
bug, not a game bug.

## Features (verified live on :8123)

- **Out-of-ammo self-destruct** (uncommitted edit in `js/game.js`,
  +18 lines, file now 848): `nextPlayer()` kills every empty-alive tank
  (`toast(name + ' RAN OUT OF AMMO!')` + `kill(p, 0)`), recomputes the alive
  list, lone survivor wins even with empty stock, everyone-empty ends in a
  draw. `update()` aim-guard ends the turn immediately if current is dead or
  empty at aim time. `hasAmmo(t)` helper added.
- Probes: A (bot empties napalm → self-destruct → Human 1 wins), B (human
  last missile, bot empty → mutual destruct → `over`, winner null). Both
  green, no stall. Natural missile-only game ran turns 1–16 to `over` in
  10 s wall.
- Earlier mystery (bot "never fires") was a harness artifact: ticker only
  tracked missile ammo while the bot correctly fired napalm/shotgun.

## Harness Recipes (verified)

- Hidden tab: rAF never ticks — drive with main-world pump
  `setInterval(() => window.__game.update(1/60), 16)`; tickers via
  setInterval, never busy-wait in main world.
- `page.evaluate` is an isolated world: cannot read page globals
  (`window.__game` undefined) but CAN read `document.body.dataset.*`.
  Write state from the ticker to `dataset.mw`, read back with
  `JSON.parse(document.body.dataset.mw)`.
- `window.__toasts` style main-world side-state is also invisible to
  evaluate — read it through the DOM/dataset instead.
- Missile K=82, G=900, sub=2 — hardcode in probes; top-level `const` may not
  be visible to injected scripts.

## Working Tree State

- Server: `python -m http.server 8123` — 200 OK (also reachable at :8000).
- Uncommitted: `js/game.js` (self-destruct, ricochet/cluster runtime,
  `computeFlight` bounce/split mirroring, preview arcs, evalWeapon cluster
  model), `js/render.js` (clouds drift with wind direction), `js/main.js`
  (weapon keys 1–6), `index.html` (menu hint 1–6), `README.md` (changelog,
  features), `HANDOFF.md` (this file).
- `node --check js/game.js` → SYNTAX_OK after the computePreview arcs edit.
- Ricochet/cluster verified live: see the closed section above. Both the
  pure-sim preview/AI and the live stop-handler are end-to-end tested.
- Clouds verified live: pixel-diff on the shipped draw path — same-state
  control diff 0, wind-flip diff 16,841 px, drift diff 5,735 px; formula sim
  0 wrap violations over 6000 s, symmetric reversal.
