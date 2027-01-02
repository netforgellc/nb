# Voxel space: mining test

**Status:** step 1 (the proof) is built and waiting to be played on a computer and an iPhone. Voxel Space is a working title.

Run it with `npm run dev`. `npm test` checks the rules and `npm run measure` lets scripted miners dig.

This covers one small test map for the mining loop only. The wider idea (flying between planets,
trading, pirates, bases) stays in [`IDEAS.md`](../../IDEAS.md) until mining is fun by itself.

Anything marked **[assumed]** was filled in without being discussed.

## Pitch

Fly a small hover ship over a rusty desert moon. Read the stains in the rock, plant charges, back off
and blow the ground open. Blast near enough to free the ore, but not so near that you shatter it. Then
sink into the crater and haul the ore up with a tractor beam.

## Design rules

1. **Read the rock, not a screen.** No scanner, blast preview or ore markers.
2. **The rock tells the truth.** A stronger stain always means a nearer vein.
3. **The same blast always does the same thing,** so blast size can be learned by feel.
4. **Mistakes are easy to read.** You can see afterwards that you were too close.
5. **No pressure.** No clock, damage, fuel, cargo limit, charge limit [assumed] or way to fail.

## The loop

1. Fly over and spot stained ground.
2. Plant one or more charges, back off and set them all off.
3. Read the crater walls: a stronger stain says which way to go.
4. Sink in, plant on the new floor and repeat until the vein comes loose.
5. Pull the ore into the open cargo bed.
6. Drop it at the lander whenever you like, or go after the next stain.

## The map

- Rusty desert moon: orange rock, long shadows, a big ringed planet in the sky.
- Blocks are about 0.5 m, knee high. The ship is about 7 blocks long [assumed].
- About 192 x 192 blocks and 64 deep [assumed]. The first pitch said 64 x 64, but at this block size
  that is only 32 m across, too cramped for a ship.
- Made from a seed. The menu has "New map" and "Reset this map" [assumed].
- An unbreakable floor and a natural rim keep the player on the map [assumed].

## Clues

- Rock around a vein is stained in its ore's color, stronger towards the vein.
- Shallow veins stain the surface. Deeper ones show only on crater walls [assumed].
- Some deep veins lie under shallow ones, so a finished crater can lead to another [assumed].
- Every deep vein lies inside the stain of the one above it.
- Ore colors stay away from orange and also differ in brightness and pattern, so the clues work for
  color-blind players [assumed].

## Blasts

- Charges stick where they hit. One button sets off everything planted.
- All charges are the same size. Close together they add up; spread out they cut a wide, gentle trench.
- One rule covers this [assumed]: each block adds up `(5 / distance in blocks)^3` over all charges.
  Rock breaks at 1. One charge clears about 5 blocks around it, and eight in one spot clear about 10.
- Broken rock bursts into tumbling cubes. Pieces left without support break off and crash down whole.
- Falling rock never shatters ore, so dropping an overhang to expose a vein is the expert move
  [assumed].
- Loose rubble shrinks away after a few seconds, so craters stay clear [assumed].
- Each blast flashes a white-hot core exactly as large as the zone that shatters ore, inside a wider
  fireball [assumed]. Shattered ore also leaves pale shards in the rock. (A black scorch was planned,
  but that zone is always blown away, and soot on the crater walls would hide the stains.)
- Rock may stick out 4 blocks before it breaks off [assumed]. Hills are about 20 blocks high with steep
  sides, so there is something to undercut.
- A ship too close is thrown, tumbles and rights itself. No damage and no lost cargo.

## Ore

A vein is a cluster of nodules, each 2 to 4 blocks across [assumed]. A nodule comes out whole and
glowing, or shatters into small bits worth about a third [assumed].

| Ore [names, colors and numbers assumed] | Stain | Comes loose at | Too close |
|---|---|---|---|
| **Ironheart**, tough | Pale steel blue | 2.5: needs charges close or grouped | Shatters at 40, so it is hard to ruin |
| **Glasswing**, brittle | Bright mint | 0.75, or once 60% of it is uncovered | Shatters at 3, about 3.5 blocks from one charge |
| **Stormseed**, volatile | Violet | 1 | At 4 it explodes like two extra charges and is lost |

Stormseed can set off its neighbors, or be used on purpose as a free charge.

## Collecting

- Hold the tractor beam to pull loose ore up in a swirling stream. Big nodules swing and tug the ship.
- The beam favors ore near the aim point, so it needs no exact aiming [assumed].
- Ore piles up visibly in the open bed. There is no limit and no slowdown. Past a full-looking heap,
  the pile stops growing but still counts [assumed].
- Hovering over the lander pours the load out. It shows totals for whole and shattered ore of each
  kind [assumed]. There is no selling.

## Ship, camera and controls

- Seen from behind. The ship hovers by itself, leans as it turns and settles into craters.
- Rise and sink buttons adjust the height.
- In a pit the camera moves up and looks down, and rock in the way fades out [assumed].

| Action [layout assumed] | Computer | Phone |
|---|---|---|
| Move | WASD | Left thumb circle |
| Aim and turn | Mouse | Drag on the right side |
| Plant a charge | Left click | Plant button |
| Set off all charges | E | Boom button |
| Tractor beam | Hold right click | Hold Beam, and drag from it to aim |
| Rise / sink | Space / Shift | Two small buttons |

The console's D-pad layout is left until the loop is fun.

## Technical approach [assumed]

- TypeScript, Vite and Three.js, filling the window. Rules live apart from drawing, so scripted players
  can test them.
- One byte per block (about 2.4 MB for the map), drawn in 16-block chunks. Only changed chunks are
  rebuilt, off the main thread if needed.
- After a blast, a search from the unbreakable floor finds unsupported pieces. Each becomes one falling
  body, not thousands of loose blocks.
- Flying cubes are instanced, look-only and capped in number.
- Targets to measure, not facts: 60 fps while flying on the maintainer's iPhone, no drop below 30 fps
  in a big blast, and craters appearing within 100 ms.

## Build order

Each step is played on a computer and an iPhone before the next one starts.

1. **Proof:** simple shapes, ship, charges, blasts, falling overhangs, one brittle ore with its stain,
   and the tractor beam. **Stop here if** blasting and scooping isn't fun without rewards, or the phone
   misses its targets. Fix that before adding anything.
2. **Full loop:** all three ores, the cargo bed and the lander.
3. **Feel and look:** dust, light, shake, ship model, sky. Style is chosen from pictures.
4. **Sound,** auditioned first.

## How we'll know it works

- The maintainer keeps digging without being asked to.
- After about ten blasts, a player can guess what the next one will do.
- Scripted players: following the stain finds a vein far sooner than random digging, and careful
  blasting brings out far more whole ore per vein than carpet bombing.
- Over 200 seeds, every stain leads to a vein and every vein can be reached.

## Measured in step 1

Scripted miners on 40 maps with 60 charges each (`npm run measure`). They dig without flying.

| Miner | Charges to first ore | Whole | Shattered |
|---|---|---|---|
| Digs anywhere | 13 | 3.2 | 0.2 |
| Four charges at a time on the stain | 4 | 14.8 | 10.8 |
| One charge at a time on the strongest stain | 1 | 34.8 | 21.7 |
| The same, but keeps its distance from ore it can see | 1 | 48.3 | 7.8 |

These show that the choices matter, not that they are fun.

## Main risks

- **Learning by feel may just feel random.** Try stronger aftermath marks before adding a preview.
- **The camera in deep pits.** Craters must stay wide enough for the ship and the view.
- **Large collapses on a phone:** finding, cutting out and redrawing big pieces without a hitch.
- **Free bombing may still be the most fun.** If so, make careful blasting better, not bombing worse.

## Not in this test

Selling, upgrades, fuel, damage, enemies, bases, space flight, other planets, saving, and a cartridge
on the site.
