# Last Brick Standing: design

A brick breaker in the tradition of Breakout and Arkanoid. Get the ball in behind the wall, and it runs
wild: faster, hotter and worth more with every block, until it finds its way back to you.

**Status:** everything in the build order is built and liked: 40 levels in five worlds, five bosses, the endless
tower, the workshop, the start screen, the settings, and the cartridge.

**Why there was a second time.** The first test was about knocking out supports so that everything above
came down. The maintainer found that less fun than the original games' best moment: a good bounce that
takes out a lot of blocks by itself. To make aiming at supports pay off, ordinary blocks had been made
tough, which killed exactly that moment. So now the bounce is the game, and collapsing is the bonus.

Decisions marked **[assumed]** were filled in while writing and have not been discussed. Numbers are
starting points to tune by playing, and speeds are targets to measure, not facts.

## The rules behind the rules

1. **The best moment is the ball running wild behind the wall.** Every level has a way in, and whatever
   gets the ball there sooner, or keeps it there longer, is good.
2. **The ball always comes first.** No effect, piece of debris or camera move may hide it or make you
   lose it.
3. **Every material breaks like itself.**
4. **A collapse is a bonus.** Now and then a rattling ball also brings down something big.

## One go

1. You see a thick wall, and somewhere in it a shaft, a gap or a thin spot.
2. You aim for the way in, or dig one.
3. The ball gets in behind. It rattles around by itself, speeds up, glows hotter, and the counter climbs.
4. Perhaps it cuts a chain or breaks a support, and a whole section comes down and joins the streak.
5. It drops back out, still fast. You have to catch it.
6. When only a few blocks are left and you can't get at them, they let go one by one. The last break
   plays again in slow motion from a better angle. Then stars, and the next level.

A level should take 1 to 3 minutes. **[assumed]**

## The field

- A tall 3D scene seen almost straight on. The ball and blocks stay in one flat plane, so it reads like
  a classic. Blocks have real depth, and debris tumbles out toward you.
- 13.5 units wide and 16 high, close to the shape of the original games. A normal block is 0.75 x 0.44, so
  eighteen fit side by side. The first version was 9 wide, which the maintainer found too narrow.
- The bat is 2.84 wide, about a fifth of the field. A wider field needs a wider bat, or it gets much harder.
- **Phones:** upright, with the field going from edge to edge and a strip under the bat for your thumb, so
  your hand never covers the action.
- **Computers and sideways phones:** the same tall field in the middle, with the hall around it.
- The camera is still during play, apart from a light shake when something heavy lands. **[assumed]**

## Bat and ball

- Where the ball hits the bat sets its angle, from straight up in the middle to about 60 degrees at the
  ends.
- Moving the bat as it hits adds a little curve, which fades within a second.
- **Every block makes the ball faster,** up to nearly double after about 15 in a row. Once it drops out of
  the wall it quickly eases off to at most about 30% above normal, so it is still tense but can be caught.
  `npm run catch` measures how often.
- It can never get stuck: very flat angles are steepened, and a ball that has hit nothing for 8 seconds
  is nudged. **[assumed]**
- The ball is the brightest thing in the scene. It lights up what it passes and leaves a short trail.

**Lives:** three balls per level. Lose the last one and you restart that level, not the game. With
several balls in play, you only lose a life when the last one drops.

## Walls

- Dense, filling much of the upper field, with space above them where the ball can run wild.
- **Each wall has a way in:** an open shaft up one side, a gap, or a thin spot you can dig through.
- **Hard stone** with iron bands shapes the wall: it shows where not to dig, and keeps the ball in once it
  is behind.
- Some walls have rooms inside, with something hanging or standing in them.
- `npm run measure` plays a wall 60 times with a scripted player and tells how long the streaks get. Five
  shapes were compared: one open side shaft gave a best streak of 39, a shaft in the middle only 19.

## Hanging and standing sections

Blocks in the wall stay put until they break. A few things in it need holding up: a platform on chains, a
tower on posts. These are the bonus.

**Forge hammers** hang on one chain in the Foundry. Cut it, and the hammer goes straight through everything below
it, a little slower with each block.

### How a collapse works

- When a chain or a support goes, the game works out at once what is no longer held up.
- Those blocks fall together, tipping around whatever support is left, and break when they land.
- Nothing slumps by itself.
- Falling pieces also break the parts of the wall they land on. It all joins the streak.
- The ball knocks falling pieces aside without changing course.

### Reading the strain

No markers and no glowing weak points. Instead, the more a block carries:

- the more cracks it shows, with dust trickling out. Chains turn rusty instead
- the more it creaks, groans or pings, from its side of the screen
- the more it trembles when something nearby is hit

### Falling on the bat

- Small bits bounce off.
- It only happens with collapses, so it is rare.
- A big chunk stuns the bat: for half a second it moves slowly and sparks. **[assumed]**
- A soft shadow on the bat's line shows where a big chunk will land. **[assumed]**
- After a stun you can't be stunned again for 1.5 seconds. **[assumed]**
- Debris never costs a life directly.

### Finishing

A level is won when everything is down. With 10 or fewer blocks left and nothing broken for 3 seconds, one
lets go by itself, then the next. **[assumed: the numbers]**

## Materials

Each has its own job in a structure, not only its own look.

| Material | Hits | How it breaks | What it adds |
|---|---|---|---|
| **Glass** | 1 | Shatters into shards that ring on the way down | Never stops the ball: it flies straight through |
| **Wood** | 1 | Splinters along the grain | Platforms and posts. Burns |
| **Stone** | 1 | Crumbles with dust | The body of most walls |
| **Hard stone** | 2 | Cracks, then crumbles | Iron-banded. Shapes the wall |
| **Ice** | 1 | Cracks jump to the ice next to it | One hit clears a patch. Melts |
| **Steel** | 3 | Dents, rings and throws sparks | Rare. Keeps the ball in |

**[assumed: hits and details]**

## Worlds

Five worlds with eight levels each. The eighth is a boss, so there are 40 levels. Each world adds its
material, and later worlds mix in the earlier ones.

| World | Place and light | Adds | Boss |
|---|---|---|---|
| 1. **Glasshouse** | Morning sun through a huge greenhouse, with plants and drifting pollen | Glass, plus a little stone to stand on | **The Great Dome** |
| 2. **Timber Mill** | Late light through dusty boards, with sawdust in the air | Wood, chains, tipping platforms | **The Log Crane** |
| 3. **Castle** | Torchlight and deep shadow | Stone, bridges and arches | **The Gatehouse** |
| 4. **Ice Cavern** | Blue light from inside the ice, with frozen breath | Ice, sliding loads | **The Frozen Organ** |
| 5. **Foundry** | Red-hot glow from below, with sparks and heat haze | Steel, falling hammers | **The Blast Furnace** |

**[assumed: the order, which goes from easiest to break to hardest, and the boss names]**

### How a world teaches

1. Levels 1 and 2 have a wide open way in.
2. Levels 3 to 5 make you dig it yourself, or hide it.
3. Levels 6 and 7 combine rooms, hanging sections and hard stone.
4. Level 8 is the boss. **[assumed]**

### Bosses

Giant structures that fight back. You never wear them down by hitting them: you find what holds them
up, in three stages. Their attacks stun the bat or get in the way, and never cost a life directly.
**[assumed: stages and details]**

| Boss | How it fights back | What brings it down |
|---|---|---|
| The Great Dome | Mirrors around it open and close in a wave, quicker with every rib lost | Get in past the mirrors and break the three ribs, nine hits each. Each brings down its own third, the last one everything |
| The Log Crane | Lifts logs from a shelf and builds them into the holes in its tower, up to 14 pieces | Hit the hoist three times while it carries a load. The logs drop and the crane tips further. The third load brings it down. A tower with holes in it lifts more slowly |
| The Gatehouse | Two cannons take turns to fire stone balls at the bat, faster with every stage. The gate shuts now and then, and always behind a ball that gets in | Shutting stretches the gate's two chains next to the trapped ball: seven hits each. The gate falls, and eight hits on the keystone bring down everything |
| The Frozen Organ | Its three groups of pipes take turns to play. Every third note drops an icicle from under the pipe that sounds, and after each tune ice grows back, up to 48 blocks | Hit the group that plays, and glows: eight hits each. The cracks run into the ice around it. Each group falls by itself, and the last one takes everything with it |
| The Blast Furnace | Pours glowing metal from two spouts, in a curtain that sweeps outward over the bat's line. The spout glows for a second before. In the last stage both run at once | It rests on two arms, with a hammer over each. Six hits on a chain drop the hammer, which smashes the arm, and the furnace sags. Without arms it hangs by its collar: eight hits bring down everything |

## Power-ups

They feed the rattle. Each hides in a marked block that you can see
from the start, so reaching it is part of the plan. **[assumed]** It falls when the block breaks, and you
catch it with the bat.

| Power-up | What it does | Lasts |
|---|---|---|
| **Wrecking ball** | Ploughs straight through blocks instead of bouncing off | 8 seconds |
| **Fire ball** | Sets fire to the blocks it hits, and fire spreads to their neighbors | 10 seconds |
| **Three balls** | Splits every ball in three | Until they drop |
| **Explosive shots** | The next hits take the blocks around them too | 3 hits |
| **Magnet** | The bat catches the ball. Slide to aim for the way in, then let go | 3 catches |

- A new ball type replaces the one before. Three balls and the magnet work together with the others.
- Each has its own shape as well as its own color.

**[assumed: times and combinations]**

## Score and stars

- **Streaks:** the first block after the bat is worth 10 points, the second 20, the third 30, and so on.
  Forty in a row is worth 8,200.
- A collapse adds all its blocks to the streak.
- The bat ends the streak and shows what it was worth.
- **How it looks:** the ball goes from orange to white with a longer trail and more sparks, and a counter
  climbs under the wall. Every tenth block throws a ring of sparks.
- **Stars:** one for clearing the level, two and three for doing it with few bat hits. Targets are set
  per level.

**[assumed: the numbers]**

## Endless: the tower

- Open from the start.
- New walls from all five materials are lowered in as you clear the old ones. The tower never ends.
- It gets faster and trickier: narrower ways in, more hard stone and steel, less time between walls.
- Three balls to start with, plus one more for every third wall cleared, and never more than five. Every fifth wall was
  too rare: scripted players cleared about four walls, and now about seven.
- The world changes every third wall. Walls are put together by `tower.ts` from hand-made tops, rooms and floors, and
  always have a way in. `npm run climb` measures how far scripted players get.
- Your best height and best streak are kept.
- Walls are put together from hand-made pieces by rules, then checked, so each one has a way in. Never plain random blocks.

## Unlocks

Looks only: they never make the game easier. 15 bats, 12 balls and 10 trails, listed in `unlocks.ts`.

- **From the start:** the steel bar, the ember and firelight.
- **With stars:** 24 things, one for every 5 stars. The last one, the gold bar, takes all 120.
- **By silly feats:** 10 things, for example for being stunned three times in one level, or for losing a ball within
  three seconds of launching it. `npm run feats` measures how often scripted players earn each: 2% to 23% of games.
- **You choose them in a workshop:** bats hang on the wall, balls lie on shelves and trails are kept in jars. Tap the
  real thing to use it. Locked things are dark shapes that say what they take. No panels of buttons.
- **Every bat has two glowing marks,** because they show the magnet and being stunned. A power-up takes the place of
  what the ball wears, so that it can always be seen.

## The look

Realistic: real glass, wood, stone, ice and steel in a real place, lit partly by the ball. It was chosen
from four rendered looks. `tools/style-study.py` makes those pictures again.

- **Blocks stay lighter than what is behind them,** in every world. The background is darker, softer and
  less colorful.
- **Broken pieces fade out** soon after they pass the bat.
- **Glass and ice are not real see-through materials.** They use a cheaper look with highlights and
  reflections.

**The effects to spend on, in order:** the ball as a moving light, pieces that break like their
material, dust and sparks, glow, light shafts and haze.

**The last collapse:** the level is already won, so the camera is free to move. It replays about three
seconds in slow motion from below or from the side. Any key or tap skips it. It is left out when fewer than
four blocks break at the end (a falling boss is always shown), and with "Less shaking". **[assumed: the angles]**

## Sound

- **Status:** the first set was judged bad. The second was picked by ear by the maintainer, group by group.
- **Real recordings for each material,** with several versions, so that a big collapse doesn't sound
  like one sound repeated. Only free recordings we may use, listed in a credits file.
- **Creaks and groans** warn you what is under strain. They matter for play, so they come through
  clearly.
- **Music builds with the streak:** a calm level to begin with, fuller as the streak climbs. It stays up for
  14 seconds after a streak and then steps down one level at a time: dropping back at once left it muffled
  for three quarters of a level. Each world has its own instruments.
  **[assumed]**
- Very many sounds at once are thinned out, so the loudest and nearest are heard.

## Controls

| | Move the bat | Launch, or let go of the magnet | Pause |
|---|---|---|---|
| **Mouse** | Move the mouse | Click | Esc |
| **Keyboard** | Left and right arrows, or A and D | Space | Esc |
| **Touch** | Slide your thumb anywhere: the bat follows by the same distance | Tap | Pause button at the top |
| **Arcade console** | D-pad | A | START |

While you play, the mouse stays in the window, so it can't wander off to another screen. Esc or any menu frees it, and Esc or
switching to another program pauses. A setting turns this off.

With keys, the bat speeds up the longer you hold, so small corrections stay possible. **[assumed]**

## First visit

- No tutorial screen. The first level has a wide shaft right above the bat. The only words are "Slide to
  move, tap to launch". **[assumed]**
- The first shot, played straight, goes in behind the wall, and the game has explained itself.
- Later ideas are taught the same way: a level where the new thing is almost impossible to miss.

## Menus

- **The start screen is the hall itself,** with the name built out of blocks. The game plays by itself behind it until
  the name is gone, and then builds it again. Play goes to the last level, or to the next one if that is beaten.
- **Levels are chosen on one tall building** made of the five worlds. The Glasshouse is on the roof and the Foundry at the
  bottom, because it comes down from the top. Every room holds its real wall, small. A beaten one falls down on the next
  visit and leaves rubble and its stars. The endless tower rises out of the roof.
- **All 40 levels and the endless tower are open from the start.** Stars open things in the workshop instead.
- The pause card has Resume, Restart, Levels, Workshop, the settings, Start screen and, inside the arcade, a way
  back to the console.
- **Arrow keys move through every menu,** and Enter chooses. The arcade console's D-pad and B do the same.
- If a file fails to load at the start, the game says so and offers to try again.

## Comfort and access

- **Less shaking:** no camera shake, no slow-motion replay. Starts from the device's own setting.
- **Clearer ball:** a bold black and white outline around the ball and a darker background.
- **Slower ball:** 75% of the speed, with stars counted as usual.
- Volume for music and for effects.
- No fast flashing. Power-ups differ in shape, and strain can be seen as well as heard.

## Saved in the browser

Levels and stars, best scores, endless records, unlocks, the chosen bat, ball and trail, and settings.
There is no sharing, so there are no links to keep working.

## How it is built

TypeScript, Three.js and Vite, like Skyburst and Yeti or Not. It runs full window (`fill` in
`site/src/games.js`), and leaves through the `nb:exit` message.

| Part | Job |
|---|---|
| `structure.ts` | Blocks, what rests on what, how much each carries, what falls when one goes |
| `fall.ts` | Falling and tipping pieces, and what they hit |
| `game.ts` | Ball, bat, lives, score, power-ups, winning |
| `level.ts` | The 40 levels as small text drawings that people can read and edit |
| `boss.ts` | What the five bosses do |
| `tower.ts` | Building the endless tower |
| `unlocks.ts` | Stars, feats, and what they open |
| `view.ts` and what it uses | Everything drawn: blocks, breaking, light, dust, camera, and a file for each place and boss |
| `building.ts`, `workshop.ts`, `title.ts` | The levels, the workshop, the start screen |
| `sound.ts`, `mood.ts` | Recordings and music layers |

- **The rules never touch the drawing,** so they can be tested without a screen.
- **Standing structures are calculated, not simulated.** Stacks in a physics engine tremble and slump by
  themselves, cost a lot on a phone, and would break rule 4. Only falling pieces move, by simple rules
  in the flat plane, with extra tumbling for show.
- No physics package to start with. If falling pieces don't look right in step 1, a small one gets
  weighed up then.
- Broken pieces are prepared in advance for each material and reused, not cut up during play.

### Files

Recordings and textures are in `assets/`, and get a new name in the build whenever they change (`src/files.ts`), so a
returning player never gets old files with new code. `?test` in the address lets checks step the game by hand, and has
a save of its own.

### Tests

- The levels are played in one test file per world, side by side, because it takes minutes.

- Every level stands still at the start. The scripted player's usual best streak in it is at least 25.
- A scripted player with human reaction time clears every level, over 40 tries each. Its bat hits help
  set the star targets.
- Breaking any single block of any level never leaves something floating.
- The ball never gets stuck and never passes through a block, even at top speed.
- Every boss can be beaten with no power-ups.

### Speed targets

| | Computer | iPhone |
|---|---|---|
| Frame rate, biggest collapse | 60 | 60, never under 50 |
| Broken pieces at once | 400 | 150 |
| Ball casts shadows | Yes | Only if step 1 shows it can |

## Build order

Each step ends with something to play on a computer and an iPhone.

1. **The proof.** One castle wall with a shaft up the side, a room inside it, and a loaded platform hanging
   in the room. Streaks, speed and heat. No sound, no menu.
   - *Is it fun when the ball gets in behind the wall, and does it happen often enough?*
   - *Is the speed exciting but still fair?*
   - *Does an iPhone keep up?* The first version held 60.
   - **If any answer is no, we fix or rethink that before building more.**
2. **All the rules.** Five materials, five power-ups, lives, score, stars, falling chunks on the bat.
3. **The first world, finished.** Eight Glasshouse levels with the Great Dome, final graphics, sound and
   music, and the slow-motion replay. This sets the quality for the rest.
4. **The other four worlds,** one at a time.
5. **The endless tower.**
6. **Workshop and unlocks,** level building, start screen, settings.
7. **Launch.** Tuning, speed, comfort options, the cartridge and its label.

This is the arcade's eighth game, so the carry case appears on the desk when its cartridge is added.

**Label:** one brick still stands on a heap of rubble, and sees the glowing ball coming.

## Risks

1. **Speed.** The return was too fast in the first try and has been slowed. Needs another try by hand.
2. **Big collapses on phones.** Many pieces, dust and a moving light all come at the same moment.
3. **Losing the ball in the mess.** The realistic look makes this harder than neon would.
4. **40 hand-made levels and 5 bosses** are most of the work. A level that only looks different is not
   worth making.

## Not in the first release

Sharing, a level editor, online high scores, two players, and upgrades that make you stronger.
