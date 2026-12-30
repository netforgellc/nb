# Apache Thunder

A helicopter campaign in 3D: break the enemy's network, bring people home, and take on each war zone's last target: the warship on
the desert coast, the armored train in canyon country, the dam in the river delta. The design and what is still to
come are in [`SPEC.md`](SPEC.md). The earlier 2D game is in the git history.

- `npm install`, then `npm run dev` (live reload), `npm run build`, `npm test`
- `npm run flights`: a scripted pilot flies the mission many times and prints wins, deaths and what caused the damage
- `npm run maps -- 100 1`: makes maps from seeds 1 to 100 and counts what fails. Add a folder to save the first 12, and draw
  them with `tools/sheet.py`
- Add `?seed=anything` to the address for a certain map, `&zone=canyon`, `&zone=delta` or `&zone=oil` for the other zones, or `?proof` for the step 1 mission
- `npm run roads -- 8 1`: watches traffic on maps 1 to 8 for ten minutes each and reports anything stuck or off the road
- `npm run campaigns -- 6 1 clumsy`: a scripted player plays maps 1 to 6 from start to finish; leave out `clumsy` for a good one
- `npm run ships -- 60 1`: checks the warship's way out to sea on maps 1 to 60
- `ZONE=canyon` in front of `npm run maps` or `npm run campaigns` uses canyons instead of coasts, `ZONE=delta` deltas and `ZONE=oil` oil fields. `OWN=1` starts the player with
  upgrades, and `HIGH=1` makes it ignore the launcher off the map
- `src/screens.ts` is the campaign map and the operations map, `src/hangar.ts` weapons and upgrades, `src/actual.ts` what the base
  commander says, `src/lines.ts` what the co-pilot says, `src/radio.ts` who gets to speak. `tools/country.py` joins maps of the four
  zones into the satellite photo
- `src/title.webp` is a still of the title scene, on screen until the live one is ready. After changing the base, photograph the title
  with `?test` at 2250 by 900 with `view.lens = 0.16`; `tests/title.test.ts` notices when the base has changed
- `tools/leaves.py` draws `public/leaves.webp`, the leaves on the cards that make up the canopy of the big trees
- The stencil font is Saira Stencil One, under the SIL Open Font License (`public/fonts/OFL.txt`)
- `src/ship.ts`, `src/train.ts` and `src/dam.ts` are the last targets; `src/boats.ts` is everything that sails in the delta; `tools/portrait.py` renders the co-pilot and the commander
- `npm run hunters`: how often hunters are beaten, with the gear of three stages
- `src/missions.ts` has the jobs, `src/campaign.ts` loadout, upgrades and saves
- `src/scenery.ts` knows every wall, house, crate and tree: how tough it is, whose it is, and what is left of it. New models that
  stand on the map need a line in its `MAKES` table; a test fails without one
- `src/network.ts` is the enemy network: traffic, what depends on what, alarms, alert levels and hunters
- `src/coast.ts`, `src/canyon.ts` and `src/delta.ts` make the maps, from the bases in `src/sites.ts` and the towns in `src/towns.ts`; `src/check.ts` says what a good map is
- `src/land.ts` is the ground, `src/sim.ts` the rules (no drawing), `src/view.ts`, `src/ground.ts` and `src/fx.ts` the picture
- `tools/models.py` builds `public/models.glb` in Blender
- Add `?test` to the address to drive the game step by step from a script (`window.game`)

Ground textures are from [Poly Haven](https://polyhaven.com) (CC0): Aerial Sand, Coast Sand 01, Dry Ground Rocks and
Marble Cliff 04, recolored and resized.
