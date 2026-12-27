# Last Brick Standing: design

A brick breaker in the tradition of Breakout and Arkanoid, where the walls are real structures.
Knock out the right support and everything it holds up comes down.

**Status:** step 1, the castle test, is built and waiting to be tried. Nothing else is.

Building it changed a few things:

- **Ordinary blocks are tough, supports are fragile.** At first a player who hit anything cleared the level
  as fast as one who aimed. Now stone takes 4 hits and wood 3, while a chain or a thin post takes 1.
  `npm run measure` compares the two: 7 bat hits against 14.
- **The bridge is a drawbridge** on one chain, with a gap beside it. A bridge from wall to wall blocked
  every clever shot until it was gone.
- **Loaded chains turn rusty and tremble,** because a chain can't show cracks.

Decisions marked **[assumed]** were filled in while writing and have not been discussed. Numbers are
starting points to tune by playing, and speeds are targets to measure, not facts.

## The rules behind the rules

1. **One smart hit beats fifty ordinary ones.** Whenever a choice comes up, pick what makes reading the
   structure pay off.
2. **The ball always comes first.** No effect, piece of debris or camera move may hide it or make you
   lose it.
3. **Every material breaks like itself.** You should know what you hit with your eyes shut.
4. **It fell because of you.** A collapse is always caused by something you can see, never by luck.

## One go

1. The camera shows the structure for a moment. You look for what holds it up.
2. You launch the ball and steer it with the bat.
3. Blocks crack and break. Loaded pieces creak and wobble, which tells you where to aim.
4. A support goes. Everything above it comes down and smashes what it lands on, which can set off the
   next collapse.
5. You dodge big chunks, catch a power-up, and go for the next weak point.
6. When only a few stray blocks are left, they fall by themselves. The last collapse plays again in slow
   motion from a better angle. Then stars, and the next level.

A level should take 1 to 3 minutes. **[assumed]**

## The field

- A tall 3D scene seen almost straight on. The ball and blocks stay in one flat plane, so it reads like
  a classic. Blocks have real depth, and debris tumbles out toward you.
- 9 units wide and 16 high. A normal block is 1 x 0.55. **[assumed]**
- **Phones:** upright, with the field filling the screen and a strip under the bat for your thumb, so
  your hand never covers the action.
- **Computers and sideways phones:** the same tall field in the middle, with the hall around it.
- The camera is still during play, apart from a light shake when something heavy lands. **[assumed]**

## Bat and ball

- Where the ball hits the bat sets its angle, from straight up in the middle to about 60 degrees at the
  ends.
- Moving the bat as it hits adds a little curve, which fades within a second.
- The ball speeds up slowly during a level and slows down again after a miss. **[assumed]**
- It can never get stuck: very flat angles are steepened, and a ball that has hit nothing for 8 seconds
  is nudged. **[assumed]**
- The ball is the brightest thing in the scene. It lights up what it passes and leaves a short trail.

**Lives:** three balls per level. Lose the last one and you restart that level, not the game. With
several balls in play, you only lose a life when the last one drops.

## Structures

Each level mixes three ways of holding things up, so the weak point is somewhere different every time:

- **Hanging** from chains and beams. Cut a chain and a platform tips, then slides its load off.
- **Standing** on ledges. Knock out the lower corner and the tower topples toward it.
- **Bridging** the side walls. Break the middle and both halves drop.

### How a collapse works

- Every block knows what it rests on and how much weight it carries. When a support goes, the game
  works out at once what is no longer held up.
- Those blocks fall together as one piece, tipping around whatever support is left, and break apart
  when they land.
- Standing blocks do not move at all until they lose their support. Nothing slumps by itself.
- Falling pieces damage what they land on, by weight and height.
- The ball knocks falling pieces aside without changing course, so a collapse never throws your aim
  off. **[assumed]**

### Reading the strain

No markers and no glowing weak points. Instead, the more a block carries:

- the more cracks it shows, with dust trickling out. Chains turn rusty instead
- the more it creaks, groans or pings, from its side of the screen
- the more it trembles when something nearby is hit

### Falling on the bat

- Small bits bounce off.
- A big chunk stuns the bat: for half a second it moves slowly and sparks. **[assumed]**
- A soft shadow on the bat's line shows where a big chunk will land. **[assumed]**
- After a stun you can't be stunned again for 1.5 seconds. **[assumed]**
- Debris never costs a life directly.

### Finishing

A level is won when everything is down. When 5 or fewer blocks are left and nothing rests on them, they
crack and fall by themselves. **[assumed: the number]**

## Materials

Each has its own job in a structure, not only its own look.

| Material | Hits | How it breaks | In a structure |
|---|---|---|---|
| **Glass** | 1 | Shatters into shards that ring on the way down | Carries little. Too much weight breaks it by itself |
| **Wood** | 3 | Splinters along the grain | Bends and creaks long before it goes. Burns |
| **Stone** | 4 | Cracks, then crumbles with dust | Carries a lot from above, but breaks easily as a bridge |
| **Ice** | 1 | Cracks jump to the ice next to it | Slippery: what stands on it slides when it tips. Melts |
| **Steel** | 5 | Dents, rings and throws sparks | Hardly worth hitting. Bring down what it rests on and use it as a hammer |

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

1. Levels 1 and 2 show the new material by itself, with a weak point you can hardly miss.
2. Levels 3 to 5 mix it with earlier materials.
3. Levels 6 and 7 hide the weak point behind something.
4. Level 8 is the boss. **[assumed]**

### Bosses

Giant structures that fight back. You never wear them down by hitting them: you find what holds them
up, in three stages. Their attacks stun the bat or get in the way, and never cost a life directly.
**[assumed: stages and details]**

| Boss | How it fights back | What brings it down |
|---|---|---|
| The Great Dome | Mirrored panes swing round to send the ball back | Break the three ribs behind the panes |
| The Log Crane | Picks up fallen logs and rebuilds its tower | Drop the load while it is lifting, and the crane tips |
| The Gatehouse | Fires stone balls at the bat and lowers a gate | Break the gate's chains, then the arch above it |
| The Frozen Organ | Drops icicles in time with its music and freezes new ice | Crack the pipes in the right place, and the cracks run |
| The Blast Furnace | Spits sparks and pours glowing metal | Drop steel on its legs, one after another |

## Power-ups

They change how things break, not how wide your bat is. Each hides in a marked block that you can see
from the start, so reaching it is part of the plan. **[assumed]** It falls when the block breaks, and you
catch it with the bat.

| Power-up | What it does | Lasts |
|---|---|---|
| **Wrecking ball** | A heavy iron ball that ploughs through glass, wood and ice, and breaks stone in one hit | 8 seconds |
| **Fire ball** | Sets wood alight, melts ice, and softens steel so it bends | 10 seconds |
| **Three balls** | Splits every ball in three | Until they drop |
| **Explosive shots** | The next hits blow up and push the blocks around them | 3 hits |
| **Magnet** | The bat catches the ball. Slide to aim, then let go | 3 catches |

- A new ball type replaces the one before. Three balls and the magnet work together with the others.
- Each has its own shape as well as its own color.

**[assumed: times and combinations]**

## Score and stars

- A block you break directly: 10 points.
- A collapse: 10 points per block, times the number of blocks that come down from that one hit. Ten at
  once is worth 1,000, ten one by one only 100.
- A collapse that sets off another keeps counting as the same one.
- The number climbs on screen where the pieces land, not in a corner.
- **Stars:** one for clearing the level, two and three for doing it with few bat hits. Targets are set
  per level.

**[assumed: the numbers]**

## Endless: the tower

- Opens after the first boss. **[assumed]**
- New structures from all five materials are lowered in on chains as you clear the old ones. The tower
  never ends.
- It gets faster and trickier: weak points further back, more steel, less time between structures.
- Three lives for the whole run, plus one more for every fifth structure cleared. **[assumed]**
- Your best height and best single collapse are kept.
- Structures are put together from hand-made pieces by rules, then checked, so each one stands up and
  can be brought down. Never plain random blocks.

## Unlocks

Looks only: they never make the game easier. Around 15 bats, 12 balls and 10 trails. **[assumed]**

- **With stars:** 120 in all, with something new about every 5.
- **By silly feats:** for example, win without touching a power-up, get stunned three times in one
  level, bring down a whole level with one hit, or break a boss with its own ammunition.
- **You choose them in a workshop:** bats hang on the wall and balls sit in a rack. Tap the real thing
  to use it. No panels of buttons.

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
seconds in slow motion from below or from the side. Any key or tap skips it. **[assumed: the angles]**

## Sound

- **Real recordings for each material,** with several versions, so that a big collapse doesn't sound
  like one sound repeated. Only free recordings we may use, listed in a credits file.
- **Creaks and groans** warn you what is under strain. They matter for play, so they come through
  clearly.
- **Music builds with the collapse:** one calm layer to begin with, more instruments as blocks come
  down, a full moment for the big one, then calm again. Each world has its own instruments.
  **[assumed]**
- Very many sounds at once are thinned out, so the loudest and nearest are heard.

## Controls

| | Move the bat | Launch, or let go of the magnet | Pause |
|---|---|---|---|
| **Mouse** | Move the mouse | Click | Esc |
| **Keyboard** | Left and right arrows, or A and D | Space | Esc |
| **Touch** | Slide your thumb anywhere: the bat follows by the same distance | Tap | Pause button at the top |
| **Arcade console** | D-pad | A | START |

With keys, the bat speeds up the longer you hold, so small corrections stay possible. **[assumed]**

## First visit

- No tutorial screen. The first level is a glass tower on one thin stone. The only words are "Slide to
  move, tap to launch". **[assumed]**
- The first shot, played straight, hits that stone. Everything comes down, and the game has explained
  itself.
- Later ideas are taught the same way: a level where the new thing is almost impossible to miss.

## Menus

As few as possible. **[assumed]**

- The start screen is the hall itself, with the name built out of blocks and a Play button.
- Levels are chosen on one tall building made of the five worlds. A finished level is a pile of rubble
  with its stars on it.
- The pause card has Resume, Restart level, Settings and Leave.

## Comfort and access

- **Reduce motion:** no camera shake, no slow-motion replay, fewer flying pieces. Starts from the
  device's own setting.
- **Clear ball:** a bold outline around the ball and a plainer background.
- **Relaxed speed:** the ball at 75%, with stars counted as usual.
- Volume for music and for effects.
- No fast flashing. Power-ups differ in shape, and strain can be seen as well as heard.

**[assumed: the options]**

## Saved in the browser

Levels and stars, best scores, endless records, unlocks, the chosen bat, ball and trail, and settings.
There is no sharing, so there are no links to keep working.

## How it is built

TypeScript, Three.js and Vite, like Skyburst and Yeti or Not. It runs full window (`fill` in
`site/src/games.js`), and leaves through the `nb:exit` message.

| Part | Job |
|---|---|
| `structure.ts` | Blocks, what rests on what, how much each carries, what falls when one goes |
| `ball.ts` | Ball, bat, angles, curve |
| `fall.ts` | Falling and tipping pieces, and what they hit |
| `rules.ts` | Lives, score, stars, power-ups, winning |
| `levels/` | The 40 levels as small text drawings that people can read and edit |
| `tower.ts` | Building the endless tower |
| `view/` | Everything drawn: blocks, breaking, light, dust, camera |
| `sound.ts` | Recordings and music layers |

- **The rules never touch the drawing,** so they can be tested without a screen.
- **Standing structures are calculated, not simulated.** Stacks in a physics engine tremble and slump by
  themselves, cost a lot on a phone, and would break rule 4. Only falling pieces move, by simple rules
  in the flat plane, with extra tumbling for show.
- No physics package to start with. If falling pieces don't look right in step 1, a small one gets
  weighed up then.
- Broken pieces are prepared in advance for each material and reused, not cut up during play.

### Tests

- Every level stands still at the start, and has at least one support that brings down a quarter of it.
- A scripted player with human reaction time clears every level, over 40 tries each. Its bat hits help
  set the star targets.
- Knocking out any single block of any level never leaves something floating.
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

1. **The proof.** One castle level with a hanging platform, a tower and a drawbridge. Stone and wood break
   properly, the ball is a light, and the strain can be read. Plain sounds, no menu.
   - *Is bringing down a support clearly more fun than breaking blocks one by one?*
   - *Can you tell where the weak point is without being told?*
   - *Does an iPhone keep up during the biggest collapse?*
   - **If any answer is no, we fix or rethink that before building more.**
2. **All the rules.** Five materials, five power-ups, lives, score, stars, falling chunks on the bat.
3. **The first world, finished.** Eight Glasshouse levels with the Great Dome, final graphics, sound and
   music, and the slow-motion replay. This sets the quality for the rest.
4. **The other four worlds,** one at a time.
5. **The endless tower.**
6. **Workshop and unlocks,** level building, start screen, settings.
7. **Launch.** Tuning, speed, comfort options, the cartridge and its label.

This is the arcade's eighth game, so the carry case appears on the desk when its cartridge is added.

**Label idea:** a single brick standing in a pile of rubble, with the glowing ball heading straight for
it. **[assumed]**

## Risks

1. **Reading the strain may be too subtle.** Without markers, players may just hit things at random. If
   so, make the cracks and trembling stronger before adding any marker.
2. **Big collapses on phones.** Many pieces, dust and a moving light all come at the same moment.
3. **Losing the ball in the mess.** The realistic look makes this harder than neon would.
4. **40 hand-made levels and 5 bosses** are most of the work. A level that only looks different is not
   worth making.

## Not in the first release

Sharing, a level editor, online high scores, two players, and upgrades that make you stronger.
