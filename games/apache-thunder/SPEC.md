# Apache Thunder: design

**Status:** three of five war zones are built: the desert coast with the warship, the canyon with the armored train, and the
river delta with the dam. The maintainer played and approved every step.

**Look:** [`docs/style-A.jpg`](docs/style-A.jpg), a Blender concept render, not a screenshot. Its pink fire is a render flaw;
fire should be orange with a near-white core.

Items marked **[assumed]** were filled in by the writer and have not been discussed. All numbers are starting points to
tune by playing, not facts.

## 1. Pitch

A tilted-camera 3D helicopter campaign in the spirit of *Desert Strike*. Five war zones, each generated from a seed as a
believable place. Pick objectives in any order, break the enemy's network piece by piece, winch people out under fire,
then take on a huge final target. Played straight-faced like an 80s action movie, with a co-pilot who has seen it all.

**Design rules**

1. **Every objective changes the map.** Destroying something always makes something else easier, and you can see it.
2. **The land is a weapon.** Hills block sight, for them and for you.
3. **Leaving base is a decision.** What you carry decides what you can do on this trip.
4. **You can always tell what is shooting at you, and why you died.**
5. **No mission can get stuck.** Every one ends in success or failure, and can be dropped.

## 2. What is wrong today

Measured on the current code: 200 generated maps, plus scripted play in a browser.

| Problem | Evidence | Fix |
|---|---|---|
| Maps are noise blobs in a square | Terrain is separate noise fields drawn as 128-unit tiles with hard square edges | New generator, section 6 |
| Roads go nowhere | Joined on their own grid; only 41% of land sites are within about 3 tiles of a road | Roads are built between places |
| Bridges are not over water | 91% of "bridge" sites had no water at the span | Bridges exist only where a road crosses a river |
| Convoys and escorts drive through anything | Straight-line travel: 76% of convoy routes and 48% of escort routes cross water | Vehicles follow the road network |
| A strike mission can lock up the game | Destroy the target from beyond the accept distance: the mission then starts, can never finish and blocks all others | Missions check the world's state, not one event |
| A rescue can lock up the game | Lose all the prisoners on the way home: it never fails and blocks all others | Explicit failure, and missions can be dropped |
| Rescue makes you blow up the prison | The prison itself counts as a guard, so prisoners board only once it is destroyed | Break the gate, then winch |
| Nothing leads you to a mission | A bearing is calculated but never shown, the map key does nothing, and offers appear only at close range | Campaign map and an edge arrow |
| No goal and no cost for dying | No ending; dying reloads the page, keeps the cash and restores every target | Campaign, limited helicopters, saved zone |
| It is silent | Sound is wired up but no sound files exist | Section 12 |
| Consoles and phones are an afterthought | No aiming on the D-pad, no layout for phones, pause panel not centered | Section 11 |
| Most upgrades are invisible | 21 upgrades, mostly small percentages | 8 upgrades you can see |

**Worth keeping:** drifting flight, separate aiming, smoke that thickens with damage, the tumbling crash, chain-reacting
fuel, watchtower alarms, flares, and the fixed-step loop and seeded random numbers.

## 3. The loop

1. **Campaign map:** see the zone, what is known, and what each target feeds.
2. **Loadout:** fill four wing slots.
3. **Sortie:** 4 to 7 minutes **[assumed]**. Fly out, do one or two things, get hurt, run low.
4. **Base:** land to refuel, repair, unload people and cargo, and buy upgrades.
5. After the main objectives, the **final target** opens. Beat it to reach the next zone.

A zone takes about 25 to 35 minutes: 5 or 6 main objectives plus optional side jobs. The final target opens after 4 main
objectives **[assumed]**; doing them all makes the finale easier.

**Helicopters.** Three per zone **[assumed]**. Losing one costs its cargo and passengers; destroyed targets stay
destroyed. A finished side rescue of a downed pilot earns one back, up to three **[assumed]**. Losing the last restarts the zone on
the same map: you keep your upgrades and half the cash you earned there.

**Saving.** The zone saves on every landing and every finished objective, so closing the browser is safe.

## 4. Flying and fighting

- **Movement:** any direction, with weight and drift. The nose follows the mouse or right thumb. Light aim assist bends
  shots a few degrees towards a target near the crosshair.
- **Height is automatic.** The helicopter rises over hills and buildings early enough that it never hits them by surprise.
  Shadow and dust show its height.
- **Line of sight is real.** Hills and large buildings block sight and shots. Enemies that lose you search where they last
  saw you, then return to their posts.
- **Camera:** fixed direction, about 50° down, never rotates. It leads in the direction of travel and pulls back with speed
  and in big fights. A see-through outline shows the helicopter behind a cliff **[assumed]**.
- **Fuel** stays as a gentle limit, a warning at 25%, and enough for about 8 minutes **[assumed]**. Fuel crates can be winched up.
- **Damage:** smoke, then sparks and a stutter. At zero you get about 2 seconds of tumbling, with no control.

**Winch.** Hover slowly over a person or crate and the cable drops by itself; the winch button drops or releases a
slung load. About 1.5 seconds per person **[assumed]**. Moving off or taking a heavy hit pauses it. Slung cargo swings,
slows you and can be knocked loose, but it lands and can be picked up again.

**Marking enemies.** The grounded look hides vehicles, so readability is designed in:

- A thin marker appears only on whatever is aiming at you or is under the crosshair.
- Moving vehicles raise dust; glass and metal glint; muzzle flashes are large; shadows are strong.
- The ground is kept lighter and less saturated than anything that can shoot.
- Enemy shots are red-orange, yours pale yellow. Every missile launch has a smoke trail and a warning tone.
- Test: in still pictures of each zone, someone new should find every threat on screen within 2 seconds.

### Weapons and slots

The gun is always fitted. Four wing slots take any mix:

| Slot item | Good for | Per slot [assumed] |
|---|---|---|
| Rockets | Groups, buildings, soft vehicles; area damage | 19 |
| Guided missiles | Tanks, bunkers, ships; needs a short lock | 4 |
| Air-to-air missiles | Helicopters and drones | 4 |
| Extra fuel | Long trips; slower, and burns if hit | +50% |
| Rescue cabin | 4 extra passengers beside the 2 you can always carry | +4 |

The loadout screen shows the helicopter with the parts hanging on it, and warns if the chosen objective cannot be done
with this load.

### Upgrades: 8, five with 6 levels and three with 3

The table shows the big steps. Since the easier start, each of them comes in two halves for the first five (`TIERS` in
`src/campaign.ts`); flares, winch and sensors have the three they had.

| Upgrade | Levels, each one visible |
|---|---|
| Armor | Side plates; belly armor stops rifle fire; survives one fatal hit per sortie |
| Engines | Faster; quicker to stop and turn; short boost |
| Gun | Faster; armor-piercing; explosive rounds |
| Rockets | Pairs become fours; wider blast; cluster rockets |
| Missiles | Faster lock; two targets; attack from above, over hills |
| Countermeasures | Flares; more flares; automatic flare on the first missile |
| Winch | Faster; lifts vehicles; armored cable that hits don't interrupt |
| Sensors | Longer radar; shows sight ranges; shows threats behind hills |

Cash comes from objectives first, then side jobs, then kills. Harming civilians costs cash **[assumed]**; reputation is
dropped as a separate number **[assumed]**. The first level costs $500 and the last $1,900
($500, $900 and $1,500 where there are three). All 39 cost $42,200, about what the first four zones pay, so that a player owns nearly
everything just in time for the fifth.

## 5. The enemy network

Each zone has working parts joined by visible links: power lines, roads, pipes and radio masts.

| Destroy | What happens | How you see it |
|---|---|---|
| Radar | SAM sites it feeds fire blind and only at close range | Dishes stop turning, sight rings shrink |
| Fuel depot | Tanks and trucks stop within a few minutes | Vehicles stranded on the roads |
| Power station | Base lights, searchlights and electric gates go off | The base goes dark |
| Bridge | Convoys turn back or take a longer road | Traffic reroutes on the map |
| Radio mast | Bases stop calling for help | Alarms stay local |
| Barracks | No more infantry from that base | No new patrols |

**The enemy reacts but never undoes your work.** As main objectives fall, an alert level rises from 1 to 4: more patrols,
rerouted convoys, stronger escorts, then hunter helicopters. A hunt is announced, can be outrun or hidden from, and never
starts within a minute of leaving base **[assumed]**.

**The hunter arc, agreed after step 3.** Hunters start out as something you run from and end as something you can beat.
Do not weaken them to make the early game easier; give the player tools instead:

1. **At first:** hide behind land, outrun them, or knock out the command posts that send them. A straight fight with the
   starting gun and rockets should be possible but costly.
2. **With the right load:** air-to-air missiles make it a fair fight, at the price of a wing slot.
3. **With upgrades:** gun, countermeasures and sensors turn the tables. Late zones may send pairs, so that the threat
   does not vanish **[assumed]**.

Check in step 4 with the scripted pilot: the share of hunter fights won should climb clearly across these three stages.

## 6. Making the maps

Every zone has one main map, the same for everybody, picked by the maintainer from a shortlist (`MAIN` in `src/campaign.ts`).
All other maps are random: any number or word makes one, and it can be shared. A zone is about 2.4 km square **[assumed]**, roughly a minute to cross.

**Order of work.** Each step uses the results of the one before.

1. **Shape of the land** from the zone's recipe: ridges, plateaus, coast or valley, as a height grid. Broad shapes come first,
   detail last.
2. **Water:** rivers run downhill from source to sea or map edge, widen as they go and cut their own valleys.
3. **Towns** on flat ground near water, crossings and the coast.
4. **Roads** joining towns by the cheapest route, avoiding steep ground and preferring existing roads. Crossing a river
   makes a bridge, placed square across it.
5. **Bases and sites** where they make sense: radar on high ground, checkpoints at bridges, depots on roads, SAMs covering
   what they protect. Each is built from hand-designed layouts with walls, gates, yards and a road entrance.
6. **The network:** links between sites, then the objectives, chosen to be spread out and of different types.
7. **Approaches:** every defended site needs at least one route hidden by land.
8. **Detail:** fields, palms, wrecks, fences, power lines, rocks at the feet of cliffs.

The player's base sits at an edge, and the final target lies far from it. The map edge is sea, cliffs or a sandstorm that
turns you back, never an invisible wall.

**Checks on every map.** A map that fails is rebuilt with the next number derived from the seed:

- Every town and base is joined by road; every bridge crosses water; no road is too steep.
- Every convoy and escort has a complete route.
- Every objective can be reached and finished on one tank of fuel from base.
- At least 5 main objectives of at least 4 types, none overlapping.
- Every defended site has a hidden approach.

An automated test runs these on 500 seeds per zone, prints the failure rate and saves a sheet of map pictures to look at.
**Target:** under 3 seconds to build a zone on a phone, in a background worker.

## 7. Missions

Main objectives are listed at the start of a zone and can be done in any order. Side jobs appear by radio or when found.

| Type | Examples | What makes it interesting | Ends in failure when |
|---|---|---|---|
| **Destroy** | Radar, fuel depot, SAM battery, bridge | Changes the network; several ways in | Never; it stays open |
| **Rescue** | POWs, downed pilot, rooftop hostages | Break the gate, hold off guards, hover on the winch, fly home gently | Everyone is lost |
| **Hunt** | Convoy, commander's car, missile truck | Real roads: cut the bridge ahead, ambush at a pass | They reach their exit |
| **Protect** | Friendly column, town, stranded crew | Read where the next wave comes from; clear the route first | What you protect is destroyed |
| **Capture** | Radar part, crate, stolen vehicle | Swinging load, slow flight, chased home | The cargo is destroyed |

Rules for all of them:

- State comes from the world. If the target is already gone when the mission starts, it counts as done.
- Several can be open at once; one is tracked, and any can be dropped.
- A failed main objective is replaced by another way to reach the same effect, so a zone can always be finished.
- Each has a 2 or 3 stage shape with a turn in it. Example: the prison is empty, the POWs are on a truck, stop it without
  destroying it.
- An arrow at the screen edge and a line on the map always show the tracked objective.

## 8. The five zones

| | Zone | Land | New here | Final target |
|---|---|---|---|---|
| 1 | **Desert coast** | Dunes, beach, wadis, oases, Bedouin camps, fishing town, coast road | Basics, winch, radar and SAMs | **Warship:** strip its guns and radar, then sink it before it leaves |
| 2 | **Canyon badlands** | Mesas, slot canyons, a railway | Hiding behind land, capture jobs | **Armored train:** runs a loop; cut track, kill it car by car |
| 3 | **River delta** | Channels, villages, rice fields, many bridges | Boats, civilians, protecting towns | **Dam and gunboats:** clear the lake, then breach the dam gates without flooding the town |
| 4 | **Oil fields at night** | Flares, pipelines, tanks, thick smoke | Searchlights, power cuts, enemy helicopters | **Burning refinery and an ace pilot:** a duel through smoke and exploding tanks |
| 5 | **Snowy mountain fortress** | Peaks, passes, frozen lake, tunnels | Snowstorms, everything combined | **Missile silo:** break in through three rings and stop the launch |

The final targets are built by hand and placed by the generator. Each has at least three stages, clear weak points and a
checkpoint **[assumed]**. The clock in a finale is always shown.

**Later:** difficulty levels, daily seed, a skirmish mode.

## 9. Story and tone

An 80s action movie played straight: big explosions, a synth score, title cards for each zone. The co-pilot talks in short
subtitles with a portrait and radio crackle; no recorded speech.

- Lines are short, dry and useful. About half carry information ("Radar's down. They're throwing rocks now.").
- No line repeats within a sortie, and none covers the action. Priority: danger, objective, joke.
- Fictional country and enemy, no real flags, nations or conflicts **[assumed]**. No blood; soldiers dive away or
  tumble, and crews bail out of vehicles **[assumed]**. The arcade is family-friendly.
- All lines are in `src/lines.ts`, several for each event. In danger the order comes first and the remark second. None is
  used twice before its set is through, and pure remarks run out. About once a minute of quiet flight brings an idle remark.

## 10. Look

Grounded and dusty: real proportions, worn paint, warm low sun, haze in the distance. Each zone has its own light: hard
noon, orange canyon evening, humid green morning, black night with fire, blue snow light.

- **Models** are built in Blender by script, as in the other 3D games here. Roughly 45 needed **[assumed]**: helicopter with
  its fitted parts, 12 vehicles, 5 finale sets, about 25 buildings and props.
- **Damage states:** whole, burning, wreck. Large buildings collapse in pieces.
- **Ground** blends sand, rock, grass and snow by slope and height, with road and track marks painted in. No tiles.
- **Effects:** layered fire, rolling smoke, dust from the rotor, water spray, scorch marks that stay.
- **Comfort settings:** screen shake, flashes and brightness **[assumed]**.

## 11. Controls

| Action | Computer | Phone, held sideways | Arcade buttons |
|---|---|---|---|
| Fly | WASD or arrows | Left thumb circle | D-pad |
| Aim | Mouse | Right thumb | Strong automatic aim |
| Gun | Left click or Space | Fires while aiming | A |
| Rockets | Right click or E | Tap the button, then the right thumb fires them | B |
| Missiles | Q | Button | L |
| Winch / release | F | Button | R |
| Flares | C | Button | Automatic |
| Map | M or Tab | Tap the small map | From pause |
| Pause | Esc | Button | START |

**The mouse stays in the window** while you fly, so it can't wander off to another screen. Any menu, Esc or switching to another
program frees it, and pauses the game. A setting turns this off. [assumed] It is on by default. Tab also closes the map again; before
takeoff and with Shift it walks through the buttons as usual.

**Two thumbs, never three.** On a phone, flying and aiming take both thumbs, so nothing that is needed in a fight may be a
button to hold. Weapon buttons change what the aiming thumb fires. Flares and dropping a load are single taps.

- The game takes over the **full window**, like Skyburst, with its own way out.
- Held upright, a phone asks to be turned.
- Every menu works with the D-pad and A alone.
- On-screen: health, fuel, ammo by slot, small map, tracked objective, co-pilot. Nothing else.

## 12. Sound

Rotor that follows speed and strain, gun, rockets, missiles, layered explosions with distance, warning tones, winch motor,
wind, radio crackle, and synth music that builds with danger. Free recordings with clear licenses, or sounds made in code;
sources listed in the repo. Missile warnings must be clear with the sound off as well.

**Sound pass, agreed after step 1:** many of the sounds made in code are not good enough. Replace them in step 5 with free
recordings, gun, explosions and rotor first, and let the maintainer pick between samples by ear.

## 13. Technical approach

- **Three.js, TypeScript and Vite**, the versions Skyburst already uses. PixiJS and Howler are dropped. A new dependency for this
  game, so say so in the pull request.
- **Rules separate from drawing.** The simulation runs without a screen, at a fixed step, from a seed. That allows thousands
  of automated test flights.
- **Reused:** seeded random numbers, game loop, and the ideas in flight, alarms and AI. World generation, missions, drawing,
  menus and art are rewritten.
- **Terrain** is a height grid in chunks, with less detail far away. The same grid answers height and line of sight.
- **Vehicles** move on the road graph; off-road units use a coarse grid.
- **Many objects** are drawn as instances. Shadows only near the camera.
- **Old saves** are not carried over, because the game is entirely different. The new save uses a new key and leaves the
  old one alone.
- **Targets to measure on real devices:** 60 fps on the maintainer's iPhone, never under 45 in the worst fight; download under
  12 MB, first zone playable after 5 MB.

## 14. Build order

Each step is playable, checked on a computer and an iPhone, and waits for a "go".

| Step | What you can play | Done when |
|---|---|---|
| **1. Proof** | One hand-made piece of desert, about 600 m, near-final look: flying, gun and rockets, hills that hide you, one base with tank, SAM and radar, one winch rescue | Flying is fun with nothing to shoot; threats are easy to spot; the iPhone holds its frame rate |
| **2. Map maker** | Fly freely over generated desert coasts; type any seed | 500 seeds pass every check, and the picture sheet looks like places |
| **3. Enemy network** | Vehicles on roads, sight, alarms, linked targets, alert levels | Killing the radar visibly changes how you attack |
| **4. Missions and base** | All five mission types, campaign map, loadout, upgrades, lives, saving | Scripted players finish or fail every mission; none gets stuck |
| **5. Zone 1 complete** | Desert coast with warship, sound, music and co-pilot | It takes 25 to 35 minutes and you want to play zone 2 |
| **6. Zones 2 and 3** | Badlands with train, delta with dam | As above |
| **7. Zones 4 and 5** | Night oil fields, snow fortress, ending | A full campaign plays start to finish |
| **8. Finish** | Balance, comfort settings, arcade entry, label art, README | `npm run check` passes; both arcade consoles tested |

**Left out of the step 1 proof on purpose:** fuel, loadout, guided missiles, flares, upgrades, saving, the campaign map, the
co-pilot's portrait, music, and recorded sound. Sounds are made in code for now.

**Step 2 as built:** maps come from `src/coast.ts` in the order of section 6 and are checked by `src/check.ts`. Differences
from section 6: all water lies at one level, so rivers cut gorges through the high country instead of falling; hilltop
posts have a track only to the foot of their hill; every base has a rock table or two placed for cover when the land alone
does not hide you. Maps have places, buildings and guards, but no moving traffic, missions or enemy network yet. The five
objectives are chosen and checked, but not shown. The same seed should give the same map on every device; that has only been
tested on one kind of browser.

**Step 3 as built** (`src/network.ts`): about 19 vehicles drive the roads: convoys, fuel trucks, patrols and civilian cars.
Differences from section 5:

- Power: the first zone is in daylight, so instead of going dark, big guns are cranked by hand (slower and wilder) and
  missile locks take nearly twice as long. In a scripted test this cut damage near a base by about 40%. Darkness comes with
  the night zone.
- Command posts, added: hunter helicopters only come while one of the two still stands.
- Alert levels go up after 1, 3 and 5 of the network's parts are out, bridges and SAM sites included.
- Destroyed patrols are not replaced. New ones only come with a new alert level, from barracks that still stand.
- Hitting civilians is counted and scolded; it will cost cash in step 4.
- Aim assist never picks civilian cars.

The generator also builds high bridges over gorges now, so some seeds give a different map than in step 2.

**Step 4 as built** (`src/missions.ts`, `src/campaign.ts`, `src/hangar.ts`): all five mission types, two side jobs, loadout,
eight upgrades with three levels each, money, fuel, three helicopters and saving. Differences and choices:

- Until the warship is built (step 5), the last target of the coast is the naval port.
- A failed main job is replaced by another target, so a zone can always be finished.
- The commander's convoy leaves when you take off with that job chosen. Attacks on the town start when you arrive.
- The game saves on every landing once everybody is out and no job's clock is running. One campaign per map, twelve kept.
  A new map starts with no upgrades.
- Hunters carry two flares, so air-to-air missiles make a fair fight and not a sure win.
- Guns on the ground hit 1.6 times as hard as in step 1 (gun trucks, which come in fours, 1.25 times) and get quicker and more exact with each alert level. Hunters were
  not changed.
- On the arcade's buttons flares drop by themselves; everywhere else that takes the third countermeasure level.

**Balance is judged with two scripted players** (`npm run campaigns`, `npm run hunters`), a sharp and a clumsy one. Their
crosshair trails behind moving targets, set so that the first hunter fight is as hard as the first real player found it.
Without that they won every fight and said nothing about people.

**Step 5, the warship as built** (`src/ship.ts`): it lies at the naval port from the start with its guns covered, and wakes
when four main jobs are done.

- Three stages: strip two rapid guns, the deck gun, the launcher and the radar; hit both engine stacks while it runs along
  the coast; hit the open missile hatches while it fires salvos.
- If it reaches open sea, your own navy turns it back and half the pay is gone. So the clock matters, but the zone can always
  be finished.
- Shooting its radar half blinds its launcher, as on land. Codes taken from the radio mast make the hatches a third weaker.
- What was shot off it stays off after a crash and in the saved game. Nothing is saved while it runs.
- `npm run ships -- 60 1` checks its way out to sea on many maps.
- The co-pilot is a Southerner with a light written drawl. His callsign comes from a pool (`CREW` in `src/lines.ts`, real
  pilot callsigns), a new one for every campaign and every new try; saved games keep theirs. All share one portrait.

**Step 5, sound as built** (`src/sound.ts`, `public/sounds/CREDITS.md`): 17 CC0 recordings, each picked by ear by the
maintainer from three or four. Only the missile warning, pings and the empty click are still made in code. Hits on your
helicopter change pitch every time. Your gun is one running loop of single rounds, because separate sounds stumbled; missile
warnings bypass the compressor and push the rest down. Music is calm in the air and changes to its driving part while anyone fights you, during a
town's defense and in the warship's chase; it has its own volume control.

**After release 1: shells, swinging loads, and everything breaks** (agreed with the maintainer)

- **Shells:** every round from your gun throws out a case that falls, bounces and lies there for about 20 seconds, then fades.
  Each sounds as it first hits the ground, with a recording the maintainer picked by ear.
- **Loads:** a carried crate is a pendulum. It tugs clearly in hard turns and stops, and flying smoothly calms it. It bumps off
  things without damage to either. The winch upgrade doesn't change the swing.
- **Everything built can be leveled**, and so can trees and bushes. Rocks, cliffs and your own base can't. Toughness goes by size: the
  gun shreds fences, crates, tents and trees; walls and houses take a long burst or a few rockets; big buildings more.
- Enemy fire destroys things too. Wrecking a house in a town costs money, unless the enemy did it. Enemy property pays a little.
- Big explosions do damage all around, also to you if you are low and close. Barrels, fuel and ammunition set each other off.
- What is leveled stays leveled for the campaign, after a crash and after a reload.
- As built: rounds fired at an enemy pass low walls and only damage them, so cover works as it did before. With nobody to shoot
  at, the thumb's aim finds enemy walls and crates, never houses. The scripted campaigns take as long as they did before.

**Step 6, agreed with the maintainer before building**

- **The canyon is built, played and released first.** The river delta follows in the same way, after its own round of questions.
- **Every zone is open from the start.** There is one hangar for everything: money and upgrades follow you to every zone and every
  new map. This replaces "one campaign per map, a new map starts with no upgrades" (step 4) and "beat it to reach the next
  zone" (section 3).
- **Difficulty is fixed per zone:** the coast is easy, the canyon medium, the oil fields hard and the delta very hard. The map says so, and the player chooses.
- **Losing the last helicopter** restarts the zone and costs half of what was earned there since it began, never upgrades.
- **Heights in the canyon:** you can fly over the mesas, but up there radar and missiles see you from far away. Down in the
  canyons you are hidden.
- **The armored train** circles the map on its railway from the start, too tough to kill, and you learn to dodge it.
- **Its finale:** blow up track or a bridge ahead to stop it, then wreck it car by car while a crew repairs the line. If they
  finish, it rolls again.
- **Special jobs:** steal a secret weapon crate from a narrow slot canyon and swing it home between the walls; rescue a crew
  from a cliff ledge in view of the guns; ambush a convoy in a pass by bringing the rocks down on it.
- **After the maintainer's first flights** (flying high cost nothing, a bit too easy, bare plateaus, unclear that the track is
  the target):
  - A **launcher off the map**, always somewhere north, that nobody can reach. In the open on the plateau it locks on in 6
    seconds, and its missile takes about 6 more. Flares and dodging don't beat it. A canyon or a tall rock does.
  - About 190 clusters of **tall rocks** on the plateau, and one beside each radar and the mast, as cover.
  - The **track to break** is lit ahead of the train, with a label.
- **As built, difficulty:** `Zone.hard` is 0 on the coast and 1 in the canyon. There the enemy starts at alert level 2, guns hit
  10% softer and spread 7% more than on the coast (they hit 30% harder until the zones were put in the order easy, medium, hard, very
  hard), and up to seven gun posts watch the loop. Measured before that change, on maps 1 to 6 with upgrades: a scripted
  player who stays low and hides averages 3 crashes and always wins. One who ignores the launcher averages 9 and gives up on 2 of 6.

**Zone 3, the river delta, agreed with the maintainer before building**

- **The dam finale:** sink the gunboats on the lake, shut the flood gate that protects the town, then rocket the dam gates. The
  flood races down the valley and wipes out the enemy's main base.
- **It stays flooded:** low fields and roads are under water, wrecks float about, and you fly home over it.
- **The delta's own danger is three things, each in its own part of the map:** gunboats that hunt along the channels and call each
  other over (sinking them, or dropping a bridge into a channel, makes that area safer); guns hidden in reeds and under palms that
  show themselves only when they fire; armed boats mixed in with fishing boats, so you look before you shoot.
- **Weather:** a light haze in the distance. It began as morning mist that burned off as jobs got done, but that washed out the
  colors at the start. Enemies still see less far at first (`Sim.mist`).
- **Special jobs:** lift a small patrol boat off the water and swing it home; escort a hospital boat down the channels past the
  gunboats.
- Breaching the dam with the town's flood gate still open is possible, floods the town and costs a heavy fine. The co-pilot warns
  first. The zone can still be finished. (Agreed)
- The dam has smaller overflow chutes beside the main gates, with water running down them. (Asked for after seeing the first dam)
- [assumed] Villages and the home base stand on ground above the flood. Only fields, low roads and the enemy's main base go under.
- [assumed] `Zone.hard` is 2, guns get 2.4 (`Zone.guns`), and guns that shoot from the reeds hit 40% softer. Mist shortens how far
  enemies see by up to a quarter.
- [assumed] Flooding the town costs $1,500. The hospital boat pays $1,200, the patrol boat $1,500.
- [assumed] About 9 in 10 clumps of reeds are only reeds. Fishermen stand up in their boats; armed longboats show nobody.
- Measured without upgrades on maps 1 to 8: a scripted player always wins, in 9 to 13 minutes with 1.25 crashes on average. It skips the
  special jobs.

**Bases, roads and the sea in every zone, agreed with the maintainer after zone 4 was playable**

- **Your base** is a rough field camp: tents, camouflage nets, sandbag nests, trucks, fuel and ammunition. The men in the nests and the
  two who walk about shoot at enemies that come close, but it is only for show, and they can't be killed.
- **Its missiles** scare off enemy helicopters within 240 m and never shoot one down. Viper leaves too, without a reward for you.
- **Town attackers** appear on the road about 400 m out, away from you, with their own fuel. So there is always an attack, whatever
  you have destroyed before.
- **Traffic** is about twice what it was, military and civilian. [assumed] Gun trucks get less of a zone's extra strength in return.
  Measured on maps 1 to 12 without upgrades, before and after all of this, average restarts: oil fields 2.3 and 2.7, canyon 3.8 and
  4.2, delta 2.3 and 3.3. Single maps swing by several restarts either way, so only the delta may really be harder.
- **The coast's desert** (`src/desert.ts`, `src/nomads.ts`): up to five fields of crescent dunes, 8 to 10 m tall with up to three of
  about 15 m in each; you fly 13 m above the ground, so only the big ones hide you well. Two or three wadis with steep sides and a flat
  floor, 6 m deep on the plain and up to 14 m in the high country. Two oases, three Bedouin camps, a caravan on its way
  between two of them, wells, a tomb and half-buried trucks. All of it is peaceful: people wave, and hitting one costs 400, a camel
  150, a goat 20. The oil fields share the coast's map maker but have none of this, and their maps must not change.
- **When a zone's land changes**, raise its number in `LAND` (`src/campaign.ts`): its maps under way start over, money and upgrades stay.
- **The warship's water** (`src/foam.ts`): jets at the bow and stern thrusters while it pushes off, then a bow wave and a trail that
  stays where it was made and fades.
- **At sea** on the coast and in the oil fields: two gunboats and three longboats wander about, with a few fishermen who mean no harm.
- **Trees, bushes and reeds** lean away from a low helicopter, and move in a light breeze.

**Screens, the commander and the guards, agreed with the maintainer. Goes out together with zone 4**

- **Style of every screen:** a modern Apache cockpit. It began as an olive field kit; see "Cockpit controls" below. Readable first.
- **Title:** your real base through the game's own camera, a little closer in, by daylight. The camera stands still; the rotor, guards
  and trees move. The name and Start are over the sand on the left. A close-up at dawn was tried first and looked cheap. A still
  picture of the same view stands in until the live one is ready, then fades. [assumed] Settings and Controls are here and on pause.
- **Order of screens:** title, Start, campaign map, Deploy, then in the game with the operations map open over your base.
- **Windows:** the campaign map, weapons, upgrades and settings are windows over the dimmed base on larger screens, framed like a
  cockpit instrument panel: dark metal, screws, small engraved labels. On phones a slimmer frame runs round the edge of the screen.
  [assumed] The operations map has the same frame but nearly fills the screen. The end screen has it too.
- **Difficulty** is named on the campaign map and in the zone's description, with one to four pips. `Zone.guns` sets how hard guns hit:
  -0.35 in the canyon, 2.4 in the delta. Measured without upgrades on 24 maps each (the coast 12), average restarts: coast 0.5, canyon
  1.0, oil fields 2.4, delta 3.6.
- **Campaign map** after Start: a satellite photo of the country with a glowing outline round each zone. Tap one for its picture,
  difficulty, last target and your progress, then Deploy. Zone 5 shows as not open yet. The main map can be flown again
  after it is won.
- **Random maps** have a screen of their own. It opens with a new map every time; "New map" makes another, and a number, a word or a
  saved map brings back an old one. The picture shows the land, roads, towns and your base, never what the enemy has there. Money and
  upgrades are shared with the main maps, and only main maps count as won. There is no free flight anymore.
- **Operations map** on arrival, before takeoff, and again whenever the small map is tapped: job pins on the map, a list beside it, tap
  one for its details, then "Accept and fly".
- **The base commander, "November Romeo actual"**, speaks only on the radio, with his own portrait: a stocky man in his sixties, gray
  mustache, headset over a worn cap, unlit cigar. A gruff old warhorse: "November Romeo actual. I've got a fuel depot that's still
  standing and it's ruining my morning. Five tanks. Fix it. Actual out." A few lines one after another for every job once you accept
  it, a word when it is done or failed, and the big moments. The co-pilot keeps jokes, warnings and tips.
  [assumed] Warnings cut in, and the briefing carries on after them.
- **After a job** nothing is picked for you: the strip says "Pick your next job" with a button, and the commander nudges you.
  [assumed] The last target is still picked by itself, because nothing else matters then.
- **In flight:** one strip at the top center with the job's icon, name, the one thing to do now, progress and distance. A marker floats
  over the target. Armor and fuel are bars with an icon (shield, fuel pump) and a number (%, minutes); low turns red and the icon
  blinks. Weapons have small icons.
- **Small map:** round, in a compass ring. North is always at the top, because the camera never turns; a white pointer on the ring shows
  where the nose points. Your base is a landing pad sign: on the map when near, on the ring in its direction when far, with the
  distance below. Away from base an arrow at the edge of the screen points home too. Far-off jobs show only if you picked them.
- **Radio picture:** snow, screen lines and a rolling bar, worst as somebody comes on and goes off the air. Lines stay up for 2.8
  seconds plus 0.05 for every letter. "Less screen shake and flashing" keeps the snow light and steady.
- **People brought home** step out one after another, walk to their own spot in front of the tents and stay until you have left.
- **Weapons and Upgrades** are two screens with two buttons when parked at base, and a tab from one to the other. Weapons shows the
  helicopter: tap a wing and pick from a list with pictures. Upgrades are cards with three bars, what you have, what comes next and
  the price.
- **Guards:** the men in the nests stay. Only two others walk, along bent paths, stopping to look round. The rest stand in small
  groups: talking, smoking, working on a truck, loading ammunition.

**Cockpit controls, agreed with the maintainer from pictures.** Realism first: a set drawn with gradients and glows was turned down
as arcade-like, so every part is modeled after photos of the real cockpit (`tools/cockpit.py`) and used as a picture (`src/panel`).

- **Keys** are flat push switches in a thin black rim, matt and almost black, worn only at the edges. A key goes down about a pixel.
  One that is on stays down and its words are lit in amber. No outline, except round the key chosen with the keyboard.
- **Start, Deploy, Fly and Play again** are larger, always lit, go down 1.5 pixels and act after 0.18 seconds. Raised lenses lit all
  over were the other choice.
- **Knobs** for sound and music: drag, scroll or arrow keys. **Bat switches** for everything that is on or off.
- **Sounds** are recordings chosen by ear: a push button, down and up, for the keys, a circuit breaker for the big ones, a metal toggle
  switch, the dial of a multimeter, one click for each mark, and the lid of a lighter for the covers. They follow the sound volume.
- **Guarded switches**, modeled after photos of real ones and as matt as the keys, for War zones, Start over and Main menu on the pause map, always, even with nothing to lose. The first press
  flips the red cover up and says what it costs, the second throws the switch. It shuts after 5 seconds or when you do anything else.
  A guard over the key itself, and one SAFE/ARM switch for all three, were the other choices.
- **Lists are screens:** jobs, zones and upgrades are text on black glass, with a key beside each line. The buy keys stay gray.
- **Phones:** round push buttons in a metal ring, see-through, and the chosen weapon is lit.
- The armor, fuel and ammunition display in flight is unchanged.
- Words on keys are in B612, made for airliner screens. Headings keep the stencil.

**Zone 4, the oil fields at night, agreed with the maintainer before building**

- **Land:** desert that runs down to a shallow gulf. Oil fields and pipelines inland, a refinery and a tanker harbor on the shore, a
  few platforms standing in the water.
- **Night:** moonlit blue, so the land can always be made out. Fires, gas flares and lamps give the strong light. Enemies show by
  their lights and muzzle flashes.
- **Searchlights** sweep the bases. Once one catches you, every gun nearby aims better until you break away or shoot the lamp out.
  Knocking out a power station blacks out all the bases it feeds, for good.
- **Smoke** from burning wells and tanks hides you: guns and missiles lose you inside it, but it slowly damages you. Burning a tank
  makes new cover where you want it.
- **The ace, callsign "Viper",** flies a black attack helicopter with a red stripe, slimmer than the hunters. He turns up two or three
  times during the zone and taunts you on the radio. Shoot him enough and he breaks off trailing smoke, for a small cash reward. He
  can't be killed early.
- **Finale:** he defends the refinery, a duel through the smoke while tanks blow up around you. Your guns always work on him, but
  slowly; a tank that blows up beside him is a big bonus. The refinery burns down in stages behind the duel, and dawn breaks as you
  fly home.
- **Special jobs:** blow out a burning well by dropping a big charge from the winch right on the flame; lift workers off a burning
  platform before it collapses; steal a fuel tanker truck and carry it home without letting it get hit; fly to a spy and back
  without a searchlight catching you.
- [assumed] `Zone.hard` is 3; guns get 1.6 of it.
- One patrol helicopter, on the maintainer's word: two were too much together with the hunters. While Viper is out no hunter comes, and
  the patrol goes home for the duel.
- Armed boats circle the platforms: a gunboat and a longboat at the one that burns, one gunboat at the others. The workers have three
  minutes from when you arrive.
- [assumed] Viper visits after the first, second and third main job, for $250 each time he is driven off. In the duel he has 1,100
  health, 940 with the stolen codes; a tank blown up within 25 m of him takes 170 and more. Landing for repairs doesn't heal him.
- Measured on maps 1 to 5: without upgrades the scripted player wins in 14 to 26 minutes with 1 or 2 restarts, about like the delta
  measured the same way. With a few upgrades it wins in 7 to 9 minutes with one crash. It skips the special jobs.

**An easier start** (`Zone.mercy`, tests in `tests/mercy.test.ts`). Playtesters died within minutes of starting and only had an easier
time with top upgrades. The goal: most first-timers finish the coast and lose 1 or 2 of their 3 helicopters.

- **Guns have to find their aim:** 5 seconds on the coast, 3 in the canyon, counted from when a gun has you in sight and in range. Its
  first rounds pass on one side and walk closer; nothing else shows it. About 3 seconds out of its sight and it starts over. The harm of a
  hit is unchanged, on purpose: that is the next thing to tune if this isn't enough.
- **Missiles** take 4 seconds to lock on at the coast instead of 2, and a bit longer than before in the canyon. A hit costs the same.
- **Repair crates** (coast and canyon) give back 60 armor. Hover for about 2 seconds to winch one up. There is one at each outpost
  that had at least two guns or fighting vehicles, once those are gone, and about 1 in 10 wrecked trucks leaves one. A crate at every
  outpost and 1 in 5 trucks was tried first and was far too many. Both maps show them, and they stay in a saved game.
- **Upgrades** have up to six smaller levels, so that they can follow you from zone to zone without maxing out by the second one. Replays
  pay in full. Everyone started over with none and no money when this came (`Hangar.v`); maps under way were kept, and a note says so.
- **Losing the last helicopter** costs half the money earned in the zone, not all of it.
- Hunter helicopters, the launcher off the map, the oil fields and the delta are as they were. Prices and the money rule count everywhere.
- Whole wars on maps 1 to 3, coast to delta, with money and upgrades carried along: 7 to 15 levels after the coast, 17 to 22 after the
  canyon, 23 to 29 after the oil fields, 27 to 35 after the delta, with $3,000 to $6,000 unspent. The scripted players skip side jobs.
- The harder zones suppose you bring something. A clumsy player loses 1 to 3 helicopters in the canyon after the coast, but 11 (median)
  starting there with nothing.
- Measured on maps 1 to 12 with the scripted players, each zone from nothing, before and after:

| Player and zone | Won at the first try | Helicopters lost, median |
|---|---|---|
| Clumsy, coast | 1 of 12, now 8 of 12 | 6, now 2 |
| Clumsy, canyon | 0 of 12, now 1 of 12 | 18, now 11 |
| Sharp, coast (before the smaller upgrade steps) | 7 of 12, now 12 of 12 | 1, now 0 |

**Stop condition for step 1:** if the grounded look can't be made readable, or the iPhone can't hold 45 fps after tuning,
stop and revisit the look ([style B](docs/style-B.jpg) is the fallback) before building anything else.

Zone 1 was released alone after step 5, in place of the earlier 2D game. The other zones follow as updates.

**Automated testing.** A scripted pilot with human-like reaction delay plays each zone over many seeds. It reports time per
zone, deaths by cause, stuck missions, money earned and unused weapons.

## 15. Biggest risks

1. **Readability in the grounded look.** Tackled first, in the proof.
2. **Generated maps that are correct but dull.** Hand-designed bases, zone recipes and looking at picture sheets, not only
   passing checks.
3. **Amount of work.** Five zones with five finales is large. Each zone stands alone, so the campaign could ship shorter.
4. **Phone speed** with terrain, shadows and smoke together. Measured from step 1.

## 16. Not included

Multiplayer, manual height control, several playable helicopters, recorded voices, upright phone play, online leaderboard.
