# Yeti or Not: game concept and spec

**Status:** design agreed with the maintainer. Steps 1 to 5 of the build order are playable: slope, tricks and hunt, art,
the four zones, and the lodge menu, trail signs, wardrobe, endings, sound, music and challenge links. The maintainer's
iPhone held 60 frames per second after step 4; step 5 still has to be measured there. The cartridge
is in; step 6 (polish) is still open. Run `npm install`
and `npm run dev` in this folder. Models: `tools/models.py`, run in a background Blender, writes `public/models.glb`.
Recordings and their licences: `public/sounds/CREDITS.md`.

**Tagline:** "Ready or not, here he comes." **[assumed]**
**Cartridge:** NB-007 (after Skyburst's NB-006) · **Folder and address:** `games/yeti-or-not/`, `/yeti-or-not/`
**Look:** see [`docs/style-toy-diorama.jpg`](docs/style-toy-diorama.jpg), a Blender concept picture, not a screenshot

Items marked **[assumed]** were filled in by the writer and have not been discussed. All numbers are
starting points to tune by playing, not facts.

## 1. Pitch

Carve down an endless toy-like mountain, throw tricks, dodge dogs and beginners, and keep an ear open.
At the end of every zone a yeti hunts you. Unlike the one in the 1991 game that inspired this, he can be
beaten. He comes back faster.

This is a new game with its own name, code, characters and art. It does not use SkiFree's name or assets.

### Design rules

1. **Only the yeti ends a run.** Crashes are funny and cost speed, combo and time.
2. **Losing is your own fault.** He is always heard and seen coming, and there is always a way to escape.
3. **No pickups or power-ups.** Skill, speed and terrain are the only tools.
4. **Unlocks are cosmetic.** Every character skis identically.
5. **Quick restart:** under a second from choosing to retry to skiing again.
6. **Every action works on keyboard, touch and the console's D-pad and buttons.**

## 2. The loop

Ski away from the lodge → build speed and combos → warning signs → hunt → escape into the next zone, or
get caught → score, unlocks → again.

A zone lasts about 2 minutes including its hunt. A good first run lasts 2 to 4 minutes, and seeing all
four zones takes about 8.

## 3. The mountain

Always in this order. After zone 4 it loops, harder and at a different time of day.

| # | Zone | Terrain | What is special **[assumed]** |
|---|---|---|---|
| 1 | Pine forest | Trees, rocks, gentle rolls, first ramps | Teaches carving and jumping |
| 2 | Ski village | Cabins, fences, lift line, slalom flags | Roofs to jump off; the most people and dogs |
| 3 | Frozen lake and ice cave | Open ice, then a wide blue tunnel | Ice turns wide and brakes badly; ice columns |
| 4 | Night ridge | Narrower ridge, big drops, northern lights | Biggest jumps; lamps and moonlight mark obstacles |

- Each zone is 1,800 m long and ends at a wooden **gate** with bunting. Passing it ends the hunt.
- **Village:** some houses are drifted over at the back. Ski up the arrows and jump off the roof; their side walls are
  solid. Flags and snowmen only cause a wobble. **Ice:** the first 760 m is the lake, the rest the cave. **Ridge:**
  big drops run right across, marked with red flags.
- **Shape:** the ground rolls in long swells and falls away at both sides of the run, gently in the forest and
  village and steeply on the ridge. The forest and village have a few small drops too. The lake and cave are flat.
- **Time of day:** morning, noon, morning and night on the first lap; dusk, night, dusk and dawn on the second; then
  night, dusk, noon and night. The cave has its own light. The camera never sees the sky, so the northern lights
  fall on the snow. At night there are lamps, lit windows and a headlamp.
- The mountain is generated from a **seed**, in chunks. The same seed always gives the same mountain,
  hazards and hunt positions.
- Every chunk is checked to have at least one clear route wide enough to ski at full speed.
- In the ice cave the roof is cut away so that the fixed camera can see in. **[assumed]**

## 4. Skiing

| Action | Effect |
|---|---|
| Hold left / right | Carve smoothly that way, as seen on the screen. Sharp turns scrub speed |
| Down | Tuck: faster, but turns wider |
| Up | Brake |
| Jump | Hop on flat snow; more height with speed or off a ramp |

**Speed builds.** A tuck starts at about 17 m/s and climbs to 22 over 13 seconds. Clean tricks add momentum; hard
turns, braking, wobbles and crashes spend it. Without tucking you do 13 to 15 m/s. The yeti's first hunt is at
21.6 m/s, and he gains 0.2 with each zone up to 23. Going faster also shows: the snow has faint marks that rush past, the skis throw plumes, the wind gets louder and higher, and the camera pulls back so there is still time to react. Devices set to
reduce motion get no camera shake. (Lines of wind in the air were tried and
dropped: they looked bad and seemed to turn with the skier.)

**Camera:** fixed high angle, only about 5° off the fall line, never rotates. (At 20° "straight on" drifted sideways
and the maintainer found the keys felt backwards.) The skier sits in the upper part of the picture so
there is more view downhill. It pulls back slightly with speed, and during a hunt it shifts to keep the
yeti in view. Portrait phones get a higher, further camera, so both shapes see about the same distance
ahead. **[assumed]**

### Tricks

In the air: left / right spins, up / down flips, and holding Grab grabs. More rotation and longer grabs
score more.

| Landing | Result |
|---|---|
| Roughly upright (within about 35° **[assumed]**) | Clean: combo goes up, small speed boost |
| Sloppy (about 35 to 75° **[assumed]**), or still grabbing | Wobble: points kept, combo lost, a little slower |
| Clearly bad | Tumble |

Only keys pressed **after** take-off do tricks. A tuck or turn still held from the ground does nothing in the
air until it is let go and pressed again; otherwise every hop out of a turn would end in a crash. Let go
near upright and the skier straightens up alone.

**Grabbing** uses the Jump control again: press and hold it in the air, and let go before landing. Jump pressed just
before touchdown hops again instead. **[assumed]**

### Crashes

What happens depends on what you hit and how squarely. Agreed with the maintainer:

| Hit | Result |
|---|---|
| Tree, lamp post or other tall thing, dead centre | Stops you dead. Usually a splat: you hug it, slide down, and a tree drops its snow on you. Sometimes you bounce off backwards |
| Lamp post, off centre | You swing once round it like a flag and are flung on down the hill |
| Tree, ice column or spire, off centre | It spins you off. Steer against the spin to save it and keep your combo, or be thrown aside in a tumble. The nearer the middle, the faster the spin, the more speed lost, the less time (0.8 down to 0.6 s) and the further you are thrown |
| Any of these, only the very edge | The same spin, but gentle, with a full second to save it |
| House or cave wall, off centre | Thrown off to the side |
| Rock, fence or ice block | Trips you: you fly over the top, further the faster you were going |
| Small tree | Snaps. You plough through, a little slower |
| Flag or snowman | A wobble |
| People, or a bad landing | A tumble |

- **Things react:** trees shake, drop snow and sometimes turn out birds, or a squirrel that
  stops to bark at you with its tail flicking before it runs off; lamp posts sway and flicker.
- **Impact:** hard hits stop the world for a split second, with a jolt of the camera and a thump.
- A flight of 6 m or more earns a few points for distance and height. The combo is still lost.
- **Everyone** follows the same rule, in `src/knock.ts`: other skiers, some of whom don't look where they are going, and
  the yeti.
- It takes about 2 seconds to get up, or about 1 if you press quickly, but never before you have landed. The yeti
  gains on you equally fast however far you are thrown.
- The ragdoll physics is only for looks: how long a crash takes and where the skier gets up come from the rules, so runs
  stay repeatable.

## 5. The yeti

He hunts once near the end of each zone. Escaping opens the next zone.

| Stage | What you notice |
|---|---|
| Signs, about 20 s before | Big footprints, a knocked-over sign, a distant roar, birds leaving, music thins out |
| Arrival | A roar, heavy steps, and he bursts out of the trees behind you |
| Hunt, up to 25 to 40 s | He is slightly faster than your tuck, so skiing straight is not enough |
| Escape | He gives up, sits down and sulks or throws his hands in the air. Big bonus |

**What gains distance:** big jumps, clean trick landings, and leading him into trees, rocks and cabins,
which he hits or has to go round. On ice he slides worse than you do. **What loses it:** sharp braking,
sloppy landings and crashes.

**Crashing in a hunt:** he gains a lot, but getting up quickly makes one crash survivable. Two usually
are not.

**He gives up** when you stay about 40 m ahead for 3 seconds, or when you reach the gate.
**[assumed]** Each later hunt is a little faster and longer, up to a limit that is always beatable.

### When he catches you

One of these at random, bloodless, about 4 seconds, and skippable at once:

- He swallows you whole, picks his teeth with a ski and burps out your hat.
- He shakes you and throws you off the mountain, with a tiny puff far below.
- He packs you into a snowball and rolls it downhill.
- He tucks you under his arm and carries you home like a teddy bear. **[assumed]**
- He puts on your skis, falls over at once, and blames you. **[assumed]**

## 6. Hazards and characters

Classic slope characters only. No avalanches, machines or wild animals.

| Who | Behaviour | If you hit them |
|---|---|---|
| Dogs | Wander, sit in the way, chase your scarf | You tumble; the dog is fine and licks your face |
| Beginners | Slow, wobbly snowplow turns, arms out | Both of you fall over |
| Snowboarders | Fast, cut across, use ramps | You tumble; they say something rude but harmless |

Chairlifts pass overhead in the forest and village, as scenery. (Riders dropping snow was tried and removed: it was
annoying and made the early zones too hard.)

They react to the yeti too: dogs run, beginners suddenly ski very well, and anyone in his way
is bowled over. **[assumed]** Dogs that aren't hit may run
along beside you for a few seconds. Skimming past or jumping over people counts as a near miss.

## 7. Score

One number: **distance + (trick points × combo) + bonuses**.

| Source | Points **[assumed]** |
|---|---|
| Distance | 1 per metre |
| 360° spin / flip | 100 / 150 |
| Grab | Right button | Hold Space again, Shift or E | Hold Jump again | Hold A again, or B |
| Near miss | 25, and keeps the combo alive |
| Escaping the yeti | 1000 × hunt number |

Two or more kinds of trick in one jump are worth half as much again. Repeating the same trick pays half and does not
raise the combo. **[assumed]** The combo rises by one with each clean trick, up to ×10. It ends on a wobble or crash, or after 6 seconds
without a trick or near miss. **[assumed]**

## 8. Characters and unlocks

- **From the start:** a girl and a boy, both in bright gear.
- **Unlocked by distance skied in all runs, and the silliest things by doing something.** No coins or shop.
  Meant to take about two hours for everything. The list and the numbers are in `src/unlocks.ts`.
- Anything opened under the first release's rules stays open.

| Unlock | Needs |
|---|---|
| Penguin, hot dog | 16 km, 36 km |
| Snowman (his head falls off in crashes) | Ski into 3 snowmen |
| The yeti, chased by a bigger yeti | Escape the yeti 10 times |
| Lime, candy and midnight jackets, raincoat | 1, 8, 28 and 4 km |
| Yeti sweater | Get caught 5 times |
| Propeller hat, traffic cone | Fly 20 m in one crash, hit 3 lamp posts |
| Viking helmet, wizard hat | Hit 25 trees, save 5 spins |
| Crown | 60 km |
| Bananas | Crash 20 times |
| Baguettes, neon skis, gold skis | 12, 22 and 44 km |

**The wardrobe is a room, not a menu** (`src/room.ts`): inside the lodge, with skis on a rack, jackets on pegs,
hats on a shelf and friends by the fire. Tap the real thing and it flies onto the skier, who reacts to it. Tap a
friend to ski as them. The only words are a small name tag. Locked things are dark shapes that say what they need
and how far along that is. New things light up on the next visit and say "New!" until tried on. On upright phones
the room is swiped sideways. The penguin, snowman, hot dog and yeti wear scarves instead of jackets.

The end screen shows how close the next unlock is.

## 9. First visit

The player is already standing at the top, next to a small lodge. There is no title screen: the game's
name is on the lodge sign. Pressing down or tapping starts the run.

The lodge is also the menu: wardrobe for characters and outfits, a trail map with records and the challenge
link, and settings. A clear way back to the console is always visible.

Hints are painted on trail signs in the first zone: carve, tuck, jump, trick. The last sign says "DO NOT
FEED THE YETI". They show the control names for the device in use, and stop after a few runs. **[assumed]**

## 10. Sound

Wind that rises with speed, the scrape of carving, thumps, dogs and distant roars. Quiet music while
skiing, thinning out at the warning signs and building through the hunt as he gets closer. Separate
music and effects volumes. The yeti's roar needs a recording with a suitable license, or layered
non-vocal sounds; do not synthesize voices.

Each sound cue that matters also has a visual one: a pulsing edge glow and footsteps shaking the snow
show how close he is.

## 11. Saving and sharing

- Records, unlocks and settings are saved on the device only.
- **Challenge link:** `/yeti-or-not/#c=...` holds the seed, the mountain generator's version, and the score
  to beat. A friend skis the same mountain, and passing the target is announced.
- Links are untrusted: check and limit every value. A link can be edited, so the score is a friendly claim,
  not proof.
- If the generator has changed since the link was made, say so instead of silently giving a different mountain.

## 12. Controls

| Action | Mouse | Keyboard | Touch | Console |
|---|---|---|---|---|
| Carve / spin | Ski towards the pointer / hold a button beside the skier | ← → or A D | Push the stick that way | D-pad ← → |
| Tuck / flip forward | Point far down / hold a button below | ↓ or S | Push the stick down | D-pad ↓ |
| Brake / flip back | Point behind the skier / hold a button above | ↑ or W | Push the stick up | D-pad ↑ |
| Jump | Click | Space | Jump button | A |
| Grab | Right button | Hold Space again, Shift or E | Hold Jump again | Hold A again, or B |
| Pause | Pause button | Esc | Pause button | START |

The touch stick is a circle in the bottom left corner; it points where to ski. Touching elsewhere on the left half
brings it to the thumb. The right half of the screen jumps. A push still held from take-off does no tricks until it
is let go or changes direction.

The mouse stays in the window during a run, so it can't wander off to another screen. Any menu or Esc frees it, and Esc or
switching to another program pauses. A setting turns this off.

**Comfort settings [assumed]:** camera shake off, reduced flashing, larger buttons, left-handed layout.

## 13. Technical approach

- TypeScript, Vite and Three.js, with the game's own lockfile, the same as Skyburst.
- **Full window** (`fill: true`), in portrait and landscape, using the same site code as Skyburst.
- The game sends `nb:exit` to return to the console.
- The simulation runs at a fixed time step and is kept separate from drawing. That makes the seeded mountain
  repeatable and lets tests run without a screen.
- Models are made in Blender by script and packed into one small GLB. Trees and rocks are instanced.
- Snow is one moving patch of ground. Ski tracks are drawn into a texture that follows the skier.
- One shadow-casting sun, with shadows only near the camera. Depth blur from the concept picture is left
  out on phones.
- **Targets to measure:** 60 fps on the maintainer's iPhone, first load under 5 MB.

**Cartridge:** an entry in `site/src/games.js`, a link in `site/public/index.html`, and
`site/public/art/yeti-or-not.svg` showing the happy skier mid-jump with the yeti's huge shadow falling
across the snow behind. `npm run check` fails for a folder without these.

## 14. Build order

1. **Proof:** one forest slope with carving, jumping, one spin and one flip, crashes, and a basic yeti hunt,
   using simple shapes. Playable on a computer and the iPhone.
   **Stop and rethink if** carving isn't fun without the yeti, obstacles can't be seen in time in portrait,
   or it can't hold 60 fps.
2. **Core:** all tricks, landings, combo, score, full hunt with warnings, restart, saving.
3. **Art:** Blender models for the skiers, yeti, trees and lodge; snow, tracks, spray, lighting.
4. **World:** all four zones, hazard characters, looping difficulty and time of day.
5. **Around it:** lodge menu, trail signs, unlocks, all endings, sound and music, challenge links.
6. **Release:** cartridge and label, comfort settings, phone testing, `npm run check`, pull request.

**Tests:** the same seed gives the same mountain; every chunk has a clear route; a simulated player can
escape every hunt up to the limit; landing angles are judged correctly; bad links are rejected.

### Later

- **Ski jump:** a trick mode of its own. Playable: see section 17.
- **Trail map:** a toy mountain with its stages, instead of rows of numbers. See section 18.

## 15. Main risks

1. **Seeing far enough ahead in portrait** with a fixed camera. This is why the proof includes the phone.
2. **Hunt balance:** too easy is dull, too hard feels like the unbeatable original.
3. **Shadows and many trees on phones.** Fall back to simple painted shadows for distant trees.

## 16. Out of scope for the first release

Online leaderboard, daily mountain, multiplayer, separate slalom or freestyle courses, pickups, gear with
different stats, avalanches, machines, wild animals, choosing your own route between zones.

## 17. Ski jump mode

**Status:** design agreed with the maintainer. All of it is playable: rules in
`src/jump.ts`, drawing in `src/jumpview.ts`,
the event around it in `src/arena.ts`. One huge jump off a giant ramp at a floodlit night
event: speed down the run-in, take off, 6 to 8 seconds of tricks, land. About 20 seconds, then back to the top.

**Rules to hold on to**

1. Tricks and distance multiply each other, so neither is worth much alone.
2. The mountain's controls carry over. Only what is listed here is new.
3. A crash is a show, not a punishment screen.

### A jump

| Part | What happens |
|---|---|
| Run-in | Tuck for speed: about 100 km/h at the edge, well above anything on the mountain. The track pulls you off balance, more as the curve presses you down: steer against it. The camera is behind, and shakes a little more the faster you go (not with "No camera shake"). It is still from the moment you leave the edge |
| Take-off | Hold Jump through the curve to load your legs, let go on the table. Too short is weak, too long and the legs tire |
| Bad take-off | Much less distance, and you tip over in the air. Push the other way to get steady; no tricks until then. The camera stays behind you for it, and a word says what went wrong |
| Air | The camera swings out to the side and pulls back to show the full height and the hill. (Slow motion at the top was tried and removed) |
| Landing | The camera comes in low. A shadow on the hill is the only help. The mountain's landing rules: clean, wobble, crash |
| Crash | Ragdoll all the way down the landing hill, with a few silly points for how far you bounce |

**The ramp follows a real flying hill,** Letalnica in Planica: 35° straight, a curve that tightens to about 100 m
radius, and an 8 m table that still points *down* by 11.25°, 3 m above the snow. Real jumpers have about 0.3 seconds
on the table, and feel the curve press them down at roughly 1.5 times their weight until just before it. The hill
gives no lift, so the height comes from the jumper. (The first ramp curved upwards and launched anybody.) A perfect
take-off flies about 210 m, a missed one about 90. Sources: the hill's entry on skisprungschanzen.com and the FIS
Jumping Hills Construction Norm 2018.

It is drawn in `src/inrun.ts` as real ones are built: an ice track with two grooves in groomed snow, timber sides on
trestles, a bar to start from with signals, and boards overhead. Everything that glows is a hint: yellow arrows and
lanterns where to hold, a table that turns green when to let go.

### Tricks

- Pushes spin and flip as on the mountain.
- **Hold Grab and push** to pick the kind of grab; no push is a plain grab. The body keeps the spin it already
  had. Let go of Grab and pushes spin again.
- **Double-tap Grab and hold: Superman,** flat out with arms ahead. It makes you glide further, and it is slow to
  get out of. The only pose.
- Four directions give four named grabs: tail, nose, method, Japan. **[assumed]**
- Pushes keep their direction on screen when the camera swings to the side. Played and confirmed.

### Score

- **Tricks × distance,** plus a style bonus of up to half from the judges.
- Three judges (penguin, snowman, yeti **[assumed]**) hold up cards out of 10 for variety, a clean landing and no repeats.
- After the second flip or spin of the same kind each is worth half, and long holds stop paying, so a mixed jump
  always beats one trick done all the way. Perfect means five kinds of trick, a clean landing and a perfect take-off. **[assumed]**
- **The yeti is the third judge.** He creeps from a 2 up to a 5 at most. A perfect jump makes him hold up a 10 and cry.
- Three jumps make a round and the best one counts. One press starts a new round.
- A crash loses the tricks and keeps only the bounce points. **[assumed]**

### Place

Night: floodlights, a packed crowd with cowbells, a big screen, northern lights, and fireworks for a new best.
The crowd's voices are recordings, never synthesized. After a landing the picture cuts to the judges' table while the
cards go up, then back to the skier. A crash is never interrupted.

### Around it

- A "Ski jump" button beside Start, open from the beginning. It keeps its own records.
- **Wind** differs from jump to jump, is shown by a windsock before take-off, and changes only distance. **[assumed]**
- **Challenge link:** the same three jumps with the same wind, and a score to beat. Checked like the mountain's links.
- **Wardrobe:** three things only the ski jump unlocks, on a stand of their own by the fire. The daredevil helmet for
  5 crashes, the Superman cape for 1,000 m flown as Superman (landed jumps only), and the gold medal for a jump of
  3,000 points. The cape and the medal go round the neck, so they can be worn with any hat and jacket.
- **Old links:** raise `RAMP` in `src/challenge.ts` whenever the ramp, the hill or the scoring changes.

### Build order

1. **Proof:** a plain ramp and hill with the take-off, the air, the new grabs, Superman, landing, ragdoll and the
   camera swing. Playable on a computer and the iPhone.
   **Stop and rethink if** the camera swing makes the controls confusing, or you can't judge the landing from the shadow.
2. **Score:** three jumps, wind, the judges' cards, records.
3. **Event:** the ramp, crowd (`src/stands.ts`, moved by the graphics card), floodlights, big screen, the judges with the yeti, fireworks, sound.
4. **Around it:** the wardrobe items, challenge links, phone checks, pull request.

## 18. Trail map

**Status:** design agreed with the maintainer. Drawn in `src/trailmap.ts`; the records are in `src/save.ts`.

A toy model of the whole mountain, like one on a table: forest, village, lake with the ice cave, and night ridge
stacked down one slope, with the ski jump and a chairlift at its sides.

- **Getting there:** the camera rises from the lodge until the whole mountain is in the picture, and flies back
  down when you are done. Opened from the pause and result cards it starts above the model, and returns at once.
- **Stages** are tapped to zoom in: the name, what to look out for, your record there, and "Practice here", which
  starts at the top of that stage. The pine forest starts from the top, so that is a real run. Practice is not
  offered in the middle of a run or during a challenge.
- **Record for a stage:** the most points in one visit, yetis escaped there, and times he caught you there, over all
  laps. An escape at the gate counts for the stage you are leaving. Counting starts with this version.
- **Stages not reached yet** lie under clouds, are called "???" and can't be practiced. The first time you open the
  map after getting further, the flag hops down to the new spot and the clouds blow away.
- **The flag** marks the furthest point ever, with its distance.
- **Laps:** from the second lap on it is night on the mountain. A button switches between the laps you have reached.
- **Overall numbers** are on a wooden sign: best score, best combo and distance skied.
- **Ski jump:** zooms in like a stage, with the best score, the longest jump and a "Jump" button.
- Dragging turns the mountain a little, and it swings back.
- **It should be fun:** it snows, chimneys smoke, and characters are up to something on every stage. They notice when
  you zoom in. Those under the clouds stay hidden.

## 19. Signs instead of menus

**Status:** design agreed with the maintainer from mock-ups. All of it is playable. The start scene is in
`src/camp.ts`; boards, planks and arrows are in `src/style.css`.

The white cards and round buttons look like a website lying on a toy mountain. The start card goes away, and what you
press is a thing in the world. Whatever has to be read is on painted wood, like the lodge and the trail signs.

- **Start scene:** three real signs stand in the snow by the lodge: a big red START, a yellow SKI JUMP with a small
  ramp, and TRAIL MAP. The lodge door is the wardrobe. The best score is painted on a small board on the lodge wall,
  under the game's name. Settings and How to play are small wooden tags in the top corner. **[assumed]** the way back
  to the console is a third tag there, and tapping the skier also opens the wardrobe.
- **START:** the skier smashes through the sign, planks fly, and the run begins, in under a second. Every run from
  the top gets it. The run itself begins at once, with full control: only the picture of the skier starts a few metres
  behind the sign and catches up within 1.5 seconds, so challenges stay the same for everybody. "Again" goes back to
  the top and straight through the sign. Practice runs further down have no sign to smash. **[assumed]**
- **SKI JUMP:** the skier hops onto a chairlift chair that swoops past, and arrives at the top of the ramp. About a
  second and a half; any press skips it.
- **Wardrobe:** the camera glides to the lodge door, it swings open, and you are in the room.
- **A friend's challenge:** the START sign reads "BEAT 4,200", with a note pinned below it. The note also has the way to
  forget the challenge. **[assumed]** For a ski jump challenge the SKI JUMP sign changes instead.
- **Pause:** a plank sign swings down on two ropes: Resume, Trail map, Wardrobe, Settings, How to play, To the lodge.
  A real run that is left for the lodge is saved like any other, without counting as caught.
- **End of a run:** a wooden results board drops into the snow beside the yeti scene, with Again as the big red plank.
  The camera moves aside so that the scene stays in view. Settings and How to play are not on it, as they are at the
  lodge. Unlocks, the next goal and "Challenge a friend" are. **[assumed]** The ski jump's results use the same board.
- **Trail map:** stage names are wooden arrow boards beside the mountain, with a stripe in the color of the run. Stage
  cards, the lap switch and the way back are wood too.
- **While skiing:** only the pause and Jump buttons and the lettering change. The score stays plain and see-through.
- **Lettering:** Lilita One for signs and Baloo 2 for reading, both under the Open Font License and served with the
  game. **[assumed]**
- **Unchanged:** every sign is also a real button, so keyboard, D-pad and screen readers work as before. "No camera
  shake" shortens the glides and the chairlift ride.
