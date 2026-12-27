# Skyburst: game concept and spec

**Status:** approved by the maintainer. Steps 1 (proof), 2 (bench) and 3 (outside) of the build order are
playable, and so are step 4 (all five types) and step 5 (the world). Of step 6, the request notes, the discovery book, sharing, star placement and the drone are in. Step 7, the launch pass, is done too.
Measured on the maintainer's iPhone after step 1: 60 frames per second, 55 during a Gold Willow.
**Tagline:** "Build it, light it, and run!"
**Cartridge:** NB-006 · **Folder and address:** `games/skyburst/`, `/skyburst/`

Items marked **[assumed]** were filled in by the writer and have not been discussed. Change them freely.

## 1. Pitch

Build fireworks by hand in a cluttered lakeside shed at dusk. Load them in a wheelbarrow, walk out to
the shore, set them up, light the fuses, back away and look up.

### Design rules

1. **Effects come from the parts.** There is no "willow" button. Slow-burning gold stars around a soft
   burst make a willow, and the game recognises it.
2. **Realistic light and sound, playful everything else.** The sky is believable. The labels, ducks,
   neighbours and failures are funny.
3. **Failure is entertainment.** A bad build is worth launching.
4. **Nothing is locked.** Every part is available from the first minute. Rewards are cosmetic.
5. **Every action works three ways:** mouse and keyboard, touch, and the console's D-pad and buttons.

## 2. The loop

Build at the bench → load the wheelbarrow → walk outside → place, turn and tilt → light by hand or wire
to the remote → watch → tweak, save or share.

Aim: a new player launches something within one minute, using a ready-made firework from the shelf.

## 3. The place

One continuous first-person space, with no loading between the shed and the shore.

- **The shed:** cozy, cluttered, warm lamplight. Holds the bench, a wall of favourites, the wheelbarrow, a
  corkboard of request notes, two books (discoveries and catalog), a clean-up lever and a radio (optional soft music). The open door shows
  the launch area.
- **Outside:** grass, a pebble shore, a wooden dock, dark water that reflects the bursts, a small town
  across the lake and some ducks. It is dusk in the shed and settles into night outside.
- **Placing:** anywhere on the shore and dock.
- **Later places**, earned as discovery rewards and added in updates: backyard, city skyline, desert.

## 4. Building

Step up to the bench and the camera moves into building mode, showing the piece cut in half. Drop parts
into its layers, and tap a part to tune it.

**Placing stars by hand:** choose the pattern "Picture" and a round tray covers the picture on the bench. Pick a jar, then
tap to place a star, tap a star to take it away, or drag to draw a line. Every star has its own color, up to 120 in a layer.
Mirror copies the left side to the right. Arrow keys and `E` work too, with `F` and `R` for the jars. The picture always
opens flat, upright and facing the shore, so it can be read. It works in shells, small shells and rockets, and in shells
inside cakes. The rules are in `src/spots.ts` and the tray is in `src/tray.ts`.

Undo and redo are always available.

### Shared parts

| Part | Choices | What it changes |
|---|---|---|
| Stars | Color, second color, burn time, trail, strobe, crackle, size | The look of the effect |
| Burst charge | Soft to violent | Spread and speed |
| Star layout | Sphere, ring, heart, spiral, by hand | Shape of the burst |
| Lift charge | Small to large | Height |
| Time fuse | Short to long | When it bursts |
| Rising tail | None, silver, glitter, whistle | The trail on the way up |
| Insert | A smaller shell | Second and third breaks |
| Wrapper | Paper, label, name | Cosmetic only |

### The five types

| Type | How it is built |
|---|---|
| **Aerial shell** | Round or cylinder casing, lift charge, time fuse, burst charge, stars in layers, inserts. Fired from a mortar tube, which is supplied. |
| **Stick rocket** | Stick, motor, nose cone and payload. Stick length and weight balance decide how straight it flies. |
| **Fountain** | A tube with stacked layers that burn from top to bottom. The nozzle sets height and spread. |
| **Roman candle** | A tube of repeating star, delay and lift. You set the number of shots and what each one is. |
| **Cake** | A grid of small tubes. You set the angle and firing order, and can load mini versions of your own shells. |

### How the bench works (built for shells)

The first version was hard to read, so these rules came out of the maintainer's playtest:

- **Every part has a label with a line to it**, and the label says what is in there now ("Red ball",
  "Empty", "2.8 s"). Read together, the labels are the whole recipe. Left of the shell is what you will
  see; right of it is how it flies.
- **The cut shell is a diagram.** Three rooms with clear walls: outer, middle and core. An empty room looks
  empty.
- **Pick a place, then fill it.** Tap a part, then tap a jar. A jar can also be dragged onto a layer. Each
  setting appears in one place only.
- **Outside first.** Whatever lands on the bench shows its finished, wrapped and labelled side, then turns round to the cut
  side in about two seconds. Any touch or key skips it, and it is skipped when the player asks for less motion.
- **A small preview bursts out of the shell after every change.** Tapping a layer shows only what that
  layer adds, with the rest as a faint ghost. The full-size burst, its sound and the lake are still saved
  for outside.
- **Plain words first:** Timer and Launch on the labels, not time fuse and lift charge.
- A shell without a name is named after its first launch, from the effects the game recognised.
- **Random** makes a wild shell that always opens high in the sky. **Chaos** promises nothing. Both can be undone.
- Loading a firework at the bench saves it to the catalog. The ready-made ones can be taken apart as a copy.
- **The catalog** is a blue book on the bench with everything in it: a tab for each type, and for each firework a
  picture of its burst, its name and colors. You press what is printed on the pages: Load, Take apart, the star, or
  the bin for your own. There is no limit: newest first, and a switch on every tab shows all, yours, ready-made or starred. The pictures come from the flight sums (`src/portrait.ts`).
- **The wall over the bench** has ten places for favourites, chosen with the star. One press loads a copy and the
  one on the wall stays. Each keeps its place.

### Fountains and Roman candles

- **They need no tube.** They are taken from the wheelbarrow, set straight on the ground, and get the next
  number on the remote. Burnt-out cases can be reloaded, moved, swapped, or thrown away at the wheelbarrow or stack.
- **The bench has a tab for each type,** and each type keeps its own unfinished piece. Undo works across tabs.
- **Fountain:** three layers, burning from the top down. Each has a color, plain, glitter or crackle sparks,
  power, burn time, a second color, and stars it can throw. The nozzle trades height for width.
- **Roman candle:** six shots, top one first. Each is a star, a comet or a small burst, with a second color
  and strobe or crackle. Launch powder, the time between shots, and one to three rounds are set for the
  whole candle.
- **Cake:** five rows of three to five tubes, 25 at most. A row holds stars, comets, small bursts, or small
  copies of a real shell. The copy is stored inside the cake, so editing the shell later changes nothing.
  Fan, launch powder, timing and firing order (sweep, zigzag or whole rows) are set for the whole cake. On the
  bench a green fuse runs through the tubes in firing order.
- **Stick rocket:** nose, payload (outer and core), burst, timer, motor and stick. The stick has to balance the
  weight on top, and the bench marks how long it should be. Too short and the rocket corkscrews, differently
  every time, and can skip across the lake. Firing it leaves an empty stand.
- **The bench keeps to four labels a side.** A fifth does not fit on the smallest phones.
- **Leaning way too far** tips them over like a tube. A fallen candle fires along the grass and can bowl you over.
- **The wheelbarrow never stacks.** A stacked piece hides the one behind it, so it could not be looked at.

### Limits **[assumed]**

Inserts nest two levels deep, and a cake has up to 25 tubes. Both limits keep phones smooth and share
links short.

### The world as built

- **Models** come from one script, `tools/world.py`. It runs in a background Blender and writes
  `public/world/world.glb`, about 1.7 MB for 28 models. Soft shadows and colors are baked into the corners of
  each shape, so only wood and ground need pictures. `src/models.ts` loads them before the game can start.
- **The numbers in `src/land.ts` are the master.** The script repeats the size of the shed, bench, shelves and
  dock. Change both together. `SOLID` in the same file lists what you bump into.
- **Water** is clear at the edge, with foam that slides up and down, rings where something splashes, and paths
  of light under the moon and under bursts. Its shader repeats `groundAt()`.
- **The crowd** (`src/crowd.ts`) is seen but not heard, because it is 360 m away. Cameras flash on the quay when
  a lot goes off, unless "Reduce flashing" is on, and the rowing boats' crews jump. Made-up voices, clapping
  and boat horns were tried and sounded wrong.

### Real-world safety

The game shows how fireworks are *structured* and may mention familiar facts such as "copper burns blue".
It never gives mixtures, quantities, or instructions that would work outside the game. The first launch
shows one friendly line: leave real ones to the professionals.

## 5. How a design becomes an effect

A design is plain data. The simulator turns it into launch height, burst time, burst speed, and a path and
color over time for each star. The same design and seed always give the same burst, which is what makes
sharing work.

### Recognised effects (first set)

| Name | Rough recipe |
|---|---|
| Peony | Sphere, no trails |
| Chrysanthemum | Sphere, with trails |
| Willow | Long-burning gold trails, soft burst |
| Palm | A few large trailing stars and a thick rising tail |
| Ring | Ring layout |
| Pistil | A small inner sphere in a contrasting color |
| Strobe | Mostly strobing stars |
| Crackle | Mostly crackling stars |
| Color-change | Stars with a second color |
| Multi-break | One or more inserts |
| Picture | Stars placed by hand |

A design can match several names at once ("Purple Strobe Willow"). Builds that match nothing get a
generated silly name, and the player can always rename them. Discoveries go into the **discovery book**.
It shows what you have found and how many remain, but does not list goals.

## 6. Outside

- **Wheelbarrow:** carries 10 pieces. A cake counts as one. A big show takes several trips.
- **Thirty can be set up at once**, in three sets of ten: A, B and C. New things join the set the remote is
  showing, take its first free number, and keep it (A1 to C10) for as long as they stand. The number is on a tag
  in the set's color.
- **Empties never block you.** They stay so that Reload all works, but when a set is full, a new thing replaces
  the one that has been empty longest. Something still waiting to be fired is never replaced.
- **Swapping:** holding a cake, fountain, candle or rocket in front of an empty puts it in exactly that place,
  with the same direction and number. A shell in front of a burnt-out case gets a tube there, already loaded.
- **Tubes and shells are separate**, as with real ones. Empty tubes are stacked by the shore, and the stack never runs out. A painted sign with a lantern says so: "Spare tubes. Take one. Take lots." Take one,
  set it down where the outline shows, and choose its lean. Then bring it a shell. A tube can be moved, aimed
  again, given a different shell, or put back on the stack at any time, and it keeps its number.
- **Choosing a shell:** the one you look at in the wheelbarrow is outlined and named, and that is the one you
  take. Taking it uses it up. More come from the bench.
- **Lighting by hand:** walk up, light the fuse, retreat while it burns.
- **The remote:** you hold it up in one hand and press its real buttons. A switch for sets A, B and C, then numbers
  1 to 10, All at once, One by one, and Reload all for the set showing. On a computer, C also changes set. On a computer the mouse is freed to press them, dragging
  looks around, and walking still works.
- **Watching:** after lighting, the view tilts up gently if you are not steering **[assumed]**. Slow motion
  is one button.
- **The drone** stands on a landing pad by the shore. Look at it and press, or use the Drone button on the remote, which
  works from anywhere. You fly it with the walking and looking controls, plus up and down, and it hovers when you let go.
  The number keys and the remote still set things off, so a shell can come up at you. A burst close by throws it about,
  with sparks and static, and then it steadies itself. It never crashes. Its screen shows the height, a battery that never
  runs out, and a red dot while it films. A film can be up to 40 seconds long, and opens the share sheet. Landing puts you
  back where you stood, and the drone flies itself home. It can't leave the lake, touch the ground or hit the shed; the
  rules are in `src/flyer.ts`. The far shore and its forest are only drawn while it is up.
- **The clean-up lever** by the shed door clears everything that is set out, in all three sets. Its label says how
  many, and how many were not fired. Those go back in the wheelbarrow until it is full, and the rest are put away.
  The lever stays down and offers "Put it all back" until something new is set out.
- **Launch again:** "Reload all" puts the same thing back in every empty of the set showing, without using up the wheelbarrow.
- **Two buttons do everything:** what they do depends on what you face and what you hold, and they say so.
- **Leaving the bench** after loading puts the wheelbarrow in your hands, facing the door.
- The set-up and the wheelbarrow are saved on the device.

### When it goes wrong

| Cause | Result |
|---|---|
| Big burst, little lift | Bursts low; scorched grass, startled ducks |
| Fuse too long | Bursts on the way down, or in the lake with a glowing splash |
| Fuse too short | Bursts just above the tube |
| No burst charge | Falls with a sad thud. A duck inspects it. |
| Rocket out of balance | Corkscrews or skims the water |
| Leaning "way too far", or a heavy shell with a big lean | Tips over, skims out and bursts just above the lake |
| Standing too close | Ringing ears, soot on the screen, knocked onto your backside, then up again |

No people or animals are hurt. Ducks are indignant, never injured.

## 7. Request notes

Notes from people around the lake hang on the corkboard in the shed, four at a time. There is no timer and no
fail state, and ignoring them is fine.

- **You take a note off the board and hold it up to read it.** Then you pin it back. Any note on the board can
  be done, whether you have read it or not.
- **A note is done by what goes up,** not by which parts were used, wherever that is possible. The rules are in
  `src/orders.ts`, and a test builds an answer to every note.
- **When one is done,** a message says so once the sky is quiet. The note is stamped, with a thank-you and a new
  wrapper on it. Keeping the wrapper takes the note down and another goes up.
- Twelve notes: changes its mind, a heart, loud, quiet, purple and droopy, six bangs from one shell, tasteful,
  wake the ducks, an all-pink cake, green above 100 m, Saturn, and eight at the same time.

**The discovery book** is the red one next to the catalog on the bench. It is called The Big Book of Booms, and its pages turn like the catalog's (`src/openbook.ts`). Effects are listed in
the order they were found, each with a small picture in the colors of the firework that first showed it, and that
firework's name. The rest are question marks, with no hints.

**Rewards** are patterned wrappers: one for each note, and one each at 7, 14 and 21 effects. They show on the
finished firework, on the sliced model, on the wall and in the catalog. Shed decorations and new places can come later.

## 8. First visit

The shelf holds eight ready-made fireworks to launch or take apart: a red peony, gold willow, ring,
crackling chrysanthemum, stick rocket, silver fountain, five-shot Roman candle and nine-shot cake. A short
first build is offered and can be skipped.

## 9. Sound

- Booms arrive late, by distance, and echo off the hills. Fuses hiss, tails whistle, crackle crackles.
- Crickets, lapping water and an owl. The crowd is too far away to hear.
- Optional soft music from the shed radio. None outside.

## 10. Saving and sharing

- Designs are saved on the player's device.
- **Sharing** starts from the arrow on a picture in the catalog, or from "Share it" (`P`), which shows for a few seconds
  after a launch. The sheet offers a link, a picture and a video.
- **Link:** the whole design is packed into the address after `#f=`, one byte for each setting (`src/sharecode.ts`). No
  server, no accounts. A shell is about 60 characters. Pictures add two bytes for each star, so a full one adds about 330. Opening one offers "Light it",
  "Take it apart" and "Play without it". The first two save it in the catalog, once. Link contents are untrusted: a
  checksum catches damage, every value is checked like saved data, and names are shown as plain text.
- **Picture:** a postcard made of the firework's own wrapping paper. The game takes a photo by itself when you watch a
  shell, rocket or fountain go off. Candles, cakes and anything not launched yet use the catalog's drawing.
- **Video:** "Film it" lights a copy on free ground by the shore, films it with sound for up to 20 seconds, then puts
  you back where you were. H.264 where the browser can make it, because phones can play that. If a browser can't record
  video, the button is not shown.
- Phones use their own share menu, which browsers only allow on secure (https) pages. Elsewhere the link is copied and
  files are saved.

## 11. Controls

The game always fills the window (section 12), so the console's own on-screen buttons are never used.

| Action | Computer | Phone | Gamepad |
|---|---|---|---|
| Walk | WASD, Shift to run | Left thumb | D-pad or stick, up and down |
| Look | Mouse, or drag | Right thumb | Left and right to turn; L and R to look down and up |
| Main action (take, load, set down, light, build) | Click, or E | Tap the thing itself, or the big button | A |
| Second action (push, lean, move, remote) | Q | Smaller button | B |
| Remote buttons | Click, or 1 to 9 and 0 | Tap | L and R choose, A presses, B puts it away |
| Slow motion | T | Button | |
| Drone | WASD and mouse, Space up, X down, Shift for speed, E to film, G to land | Thumbs, arrow buttons, Film, Land | D-pad goes where you look, A films, land with the remote |
| Menu | Esc | Button | Start |
| Build | Click or drag | Tap a part, tap its spot, swipe to spin | D-pad moves, A picks, B goes back, L and R change layer |

## 12. Fitting the site

- **Full window:** putting the cartridge in plays the usual start-up, then the camera keeps going into the
  TV until the picture fills the window and no console is left. On phones the screen grows out of the
  handheld in the same way. Any game can ask for this with `fill: true` in `site/src/games.js`.
- **Leaving:** the game's menu has "Back to the console". It sends the page the message `nb:exit`, and the
  console takes the cartridge out.
- **Mouse-look:** `Esc` puts away a book, note or remote if you hold one. Otherwise it releases the mouse and opens the game's menu. If the browser refuses to lock the
  mouse, dragging to look works instead.
- **Menu buttons:** the console's A and START buttons click any visible button whose label begins with
  Play, Start, Resume, Again, Retry or Restart. Avoid those words except where that is wanted.
- **Cartridge:** needs an entry in `site/src/games.js`, `site/public/art/skyburst.svg`, and a link in
  `site/public/index.html`.
- **Label:** vintage firework wrapper, bold red and gold print, with a shell bursting over a lake.

## 13. Technical approach

- **TypeScript, Three.js and Vite**, with its own `package.json` and lockfile. Three.js is already used by
  the home page.
- **Stars run on the graphics chip.** Each star's position is calculated from its launch values and the
  time, so slow motion and replays cost nothing extra. Trails are the same path at earlier times.
- **Simulation is separate from drawing,** so launch height, timing, effect names and share links can be
  tested without a screen.
- **Models** for the shed, dock and parts are made in Blender and exported as compressed glTF. Light,
  smoke, water and stars are made in code.
- **Quality levels** drop star count, smoke and reflections when the frame rate falls.
- **Starting targets, to be measured on real devices [assumed]:** 60 frames per second on a computer, at
  least 30 on a mid-range phone, and under 15 MB to download.

### Comfort and accessibility

- A **reduce flashing** setting, offered before the first launch, softens strobes and full-screen flashes.
- **Reduce motion** turns off head-bob, screen shake, falling over and swooping cameras. It starts on when the device
  asks for reduced motion.
- A volume slider, and a limit on how loud booms get. Videos keep their full sound.
- Every setting in the menu works from the keyboard. Color names appear beside color swatches.

## 14. Build order

Version one contains all five types. The order puts the riskiest parts first:

1. **Proof:** walk around a plain shore, light one shell, see a beautiful burst. Test it on a phone and
   inside both consoles. *Stop here if the burst isn't exciting or the phone can't keep up.*
2. **Bench:** cutaway shell building, saving, effect names.
3. **Outside:** wheelbarrow, placing, fuses, remote, failures.
4. **The other four types.**
5. **World:** Blender models, water, sound, ducks, crowd.
6. **Extras:** discovery book, request notes, star placement mode, drone, sharing.
7. **Launch:** cartridge, label, performance and accessibility pass.

The site's own checks require every folder in `games/` to have a working page, label art and a cartridge.
This spec-only branch therefore fails `npm run check` and must not be merged until step 1 adds them.

## 15. Not in version one

Show timeline, music-synced shows, public gallery, accounts, multiplayer, extra places.
