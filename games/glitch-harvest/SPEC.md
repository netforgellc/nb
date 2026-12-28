# Glitch Harvest: redesign concept and spec

**Status:** a playable version is in `next/`, with the glitches, the visitors, the upgrades and the final models. Still to
come: the first visit (section 11), the label and the release.
The source of the first version is lost, so this is a new game under the old name. In `next/`: `npm install`, `npm run dev`,
and `npm run balance` prints how scripted players do. The rules are in `next/src/sim.ts`, the board in `next/src/board.ts`, glitch timing in `next/src/glitch.ts`, visitors in `next/src/visitors.ts`, upgrades in
`next/src/chips.ts`. Drawing starts in `next/src/view.ts`; the live game in `prebuilt/` is unchanged until this one is ready.

**Tagline:** "Haul the fruit. Mind the bugs." **[assumed]**
**Cartridge:** NB-005, as before · **Folder and address:** `games/glitch-harvest/`, `/glitch-harvest/`
**Look:** see [`docs/style-circuit-board.jpg`](docs/style-circuit-board.jpg), a Blender concept picture, not a screenshot

Items marked **[assumed]** were filled in by the writer and have not been discussed. All numbers are starting points to
tune by playing, not facts.

## 1. Pitch

You are a small harvester robot working a farm that grows inside a broken game cartridge. Fruit you pick up trails
behind you, and it only counts once you haul it to the open hopper. The line is your score, your ammunition and your
armor all at once. Meanwhile the cartridge glitches: the rules change, and things from other cartridges climb in.

### Design rules

1. **"One more?" is the heart of it.** A longer line is always tempting and always a risk.
2. **One line, three uses.** Every fruit delivered, thrown or lost is the same fruit. There is no separate ammo or health.
3. **The clock is real.** It is always shown, it runs down, and only deliveries fill it.
4. **Losing is your own fault.** Threats are seen coming, also from off screen. Safe means safe: nothing hurts you while
   the robot blinks.
5. **Glitches change what you do, not only how it looks.** Each is named before it starts.
6. **Unlocks are cosmetic.** Upgrades last for one run.
7. **Quick restart:** under a second.
8. **Every action works on keyboard, touch and the console's D-pad and buttons.**

### What was wrong with the first version

The shown clock was stuck at 60.0. All fruit was the same. Any missed fruit reset the combo, even one out of reach. The
"shield" after a hit did not protect. The skulls in the instructions never appeared. A robot that did nothing lasted
almost a minute. None of these may come back, and each gets a test where one is possible.

## 2. The loop

Roam and pick up fruit → decide when to turn back → fight or dodge your way to the open hopper → deliver for points and
seconds → the hopper closes and another opens → every few deliveries, choose an upgrade → glitches and visitors → the
clock runs out, or you are hit with an empty line → score, unlocks → again.

A decent run lasts 3 to 5 minutes and a great one 10 or more. There is no ending.

## 3. The board

- One board, about 3 by 3 screens on a computer **[assumed]**, seen from a fixed high angle. The camera follows the
  robot, looks a little ahead, and never rotates.
- Dark green with gold traces. It stays dark and plain so that fruit and threats stand out.
- **Scenery is electronics:** chips, capacitors and resistors are solid. They block the robot, bugs and shots, so they
  are cover. The line follows the robot's own path and never snags. **[assumed]**
- The edge of the board is a low wall.
- The layout is made from a seed for each run. Every place on it must be reachable, with no dead ends narrower than the
  robot can turn in.

## 4. The line

| Rule | Detail |
|---|---|
| Picking up | Drive close and the fruit joins the **tail** |
| Weight | About 1.5% slower per fruit, never below 65% speed **[assumed]** |
| Tail hit | An enemy touching a fruit cuts the line there. Everything behind it scatters |
| Robot hit, with a line | The whole line scatters. The robot blinks and is truly safe for 1.5 seconds |
| Robot hit, empty line | The run ends |
| Scattered fruit | Lies there for about 5 seconds and can be picked up again, blinking before it vanishes **[assumed]** |

Fruit kinds differ only in delivery value. **[assumed]** numbers:

| Fruit | Value | Where |
|---|---|---|
| Cherry | 10 | Everywhere |
| Strawberry, lemon | 20 | Everywhere |
| Orange, apple | 30 | Everywhere |
| Grapes | 50 | Further from the open hopper |
| Pineapple, melon | 80 | Far away, or near bugs |
| Crown | 250 | Rare. Mostly in tears |

Value is shown by size and by how strongly the fruit stands out, so it can be judged without reading. **[assumed]**

## 5. Throwing

- One button. The fruit at the **tail**, the last one picked up, zips up the line to the robot's arm and flies.
- It goes to the nearest threat within about 45° of the driving direction, otherwise straight ahead. The current target
  is marked. **[assumed]**
- All fruit is the same shot. So the order matters: a cherry on the tail is cheap ammo, and a crown picked up early is
  safest near the robot.
- A thrown fruit is used up, hit or miss. **[assumed]**
- With an empty line you cannot throw.

## 6. Hoppers and the clock

- Five hoppers stand around the board and one is open. **[assumed]** number. An arrow at the screen edge points to it,
  with the distance.
- Drive onto its pad and the whole line goes in, one fruit after another, each with a rising note. The robot is safe
  while on the pad during a delivery. **[assumed]**
- After a delivery it closes, and another opens at least one screen away.
- **Points:** the values added up, times a line bonus: ×1 for up to 4 fruit, then ×0.25 more per fruit up to ×5 at 20.
  **[assumed]** Two lines of 5 must always be worth clearly less than one of 10.
- **Clock:** starts at 60 seconds. Each fruit adds 2 seconds, whatever its kind and without the line bonus, up to a
  maximum of 90 on the clock. The seconds per fruit fall slowly through the run (half after 320 seconds), which is what ends good runs.
  **[assumed]**
- The last 10 seconds tick, and the board's lights fade in from the edges.

## 7. Threats

| Who | Behavior | One throw |
|---|---|---|
| Bug | Drifts, then heads for you when near | Smashed |
| Fake fruit | Rare, one at a time, from 60 seconds on. An apple that only shivers now and then. When a robot with fruit comes close it jumps back, grows teeth in 0.8 seconds and gives chase for 8. It never wakes for a robot without fruit, so it can't end a run by surprise | Smashed, and it drops a crown. Also in its sleep, but it is never marked as a target there |
| Moth, later | Goes for the middle of your line, not for you **[assumed]** | Smashed |
| Armored beetle, later | Slow, blocks narrow ways **[assumed]** | Cracks; the second one smashes it |

Bugs rise out of the board with a one-second warning, never within the robot's reach. **[assumed]** Their number and
speed grow all through the run, without a point where it stops getting harder.

### Visitors from other cartridges

One at a time, the first after 75 seconds, each once in a shuffled order before any comes again. They arrive between
whole-board glitches but may stay into one. **[assumed]** Each has its own sound, and an arrow while it is off screen.

| Visitor | What it does | How to deal with it |
|---|---|---|
| Yeti (Yeti or Not) | Chases the tail and eats fruit off it, one by one, chewing in between. Never hurts the robot | Each throw makes him stop to eat. After three he sits down, full, and leaves a crown as thanks **[assumed]** |
| Helicopter (Apache Thunder) | Three passes. A red strip shows for 1.7 seconds, then it strafes along it. The strip lies across your way, never straight along it, or a long line could not get clear | Leave the strip, or lead bugs onto it. It can't be shot down **[assumed]** |
| Fireworks (Skyburst) | 12 shells. Each lands on a red circle after 2 seconds, hits whatever is inside and blows loose fruit about | Leave the circle, or lure bugs into it |
| Hot dog snake (Hot Diggity Dog) | Harvests loose fruit and carries it on its back. Its body is solid. Never hurts the robot | A hit makes it drop everything it carries **[assumed]** |

## 8. Glitches

**Tears, from the start.** Patches of the board break up into magenta, cyan and black blocks. The changed rule applies
only inside, and the best fruit grows there. The first opens after 20 seconds, and
from 90 seconds on two can be open at once, each for 25 seconds. All but wrap tears are guarded by two bugs. New ones
wait while the whole board is glitching. **[assumed]**

**Whole-board glitches, from minute 2 [assumed]** (first planned for minute 3, which many runs would hardly have reached)**.** A three-second warning names the rule, then the whole board
follows it for about 20 seconds.

| Glitch | Effect | In a tear |
|---|---|---|
| Ice | Everything slides, robot and enemies | Yes |
| Wrap | The walls sink. Drive off one edge and come out on the other. The line, shots and enemies do too, and the hopper arrow takes the short way | A linked pair: drive into one and come out of the other, line and all. (Joined edges round one tear would have trapped you inside) |
| Low battery | Dark except for a circle round you, the open hopper and glowing eyes. The eyes always show, whichever way a bug faces, also while it rises | Yes, inside it |
| Tilt | The board tips like a tray, another way every 5 seconds. Robot, enemies and loose fruit slide downhill, and fruit heaps up against walls and parts. The tipping camera shows the way: arrows on the board were tried and dropped as too much. The line stays on your path | A pit: everything inside slides to the middle |

The whole-board glitches come in a shuffled order, so all four appear before one repeats. **[assumed]** After about
minute 7, two may overlap. **[assumed]**

**Dropped:** Rewind (skulls running back along their paths) was built and played. The maintainer found that it added
little, and chose Tilt instead.

**Practice:** the start card offers each glitch and each visitor on its own, soon and often. Practice runs don't count for records.

## 9. Upgrades

After every third delivery the game pauses and offers three upgrade chips. They last for this run. How good they are
depends on the fruit those three deliveries brought in together, so that many tiny loads don't pay (agreed with the
maintainer; without tiers, loads of 3 scored nearly as much as loads of 12). The count so far is under the score, in the
color of the tier it has reached. Numbers and effects are **[assumed]**:

| Tier | Fruit in three deliveries | What it offers |
|---|---|---|
| Copper | Under 15 | Copper chips |
| Silver | 15 to 35 | Copper and silver chips, at least one silver |
| Gold | 36 or more | All chips, at least one gold, and chips that stack count double |

| Chip | Tier | Effect | Most |
|---|---|---|---|
| Magnet | Copper | Fruit joins from further away | 3 |
| Spring arm | Copper | Shots fly faster and further | 2 |
| Glue | Copper | Scattered fruit lies there longer | 2 |
| Tread grip | Copper | You slide less on ice and slopes | 1 |
| Motor | Silver | A long line slows you less | 3 |
| Clock crystal | Silver | One more second for every 4 fruit delivered | 3 |
| Refund | Silver | A throw that hits has a 1 in 3 chance of giving the fruit back | 2 |
| Double throw | Gold | One fruit makes two shots | 1 |
| Tough stems | Gold | The first cut after each delivery does nothing | 1 |

An offer never holds a chip that is already at its most. When too few are left, it is filled with points (250, 500 or
1,500) or seconds (5, 10 or 15).

## 10. Unlocks

Only looks: robots, baskets, paint and what is on the antenna, in any combination. Earned by playing and by doing silly
things, never bought. They stand on shelves on the workbench as real objects to tap; locked ones are dark shapes that say
what they need. The list is in `next/src/unlocks.ts`. Practice runs don't count.

| Unlock | Needs |
|---|---|
| Paint: lime, grape, chrome | 50, 200 and 1,000 fruit delivered |
| Shopping cart basket | One line of 20 |
| Top hat basket | Deliver 3 crowns in one run |
| Bathtub basket | Drive over the edge 25 times during Wrap |
| Toaster robot | Last 5 minutes in one run |
| Lawnmower robot | 10 runs |
| Snowplow robot | Fill up the yeti 5 times |
| Hot dog cart robot | Win back 25 fruit from the snake |
| Traffic cone on the antenna | Lose 15 fruit at once |

`?all` in the address opens everything for a look, without saving it as earned. **Remove before the release.**

## 11. First visit

- The robot already stands on the board. Pushing any direction starts the run. The title is printed on the board like
  the lettering on a real one.
- Three short hints printed on the ground on the way to the first hopper: haul, deliver, throw. They use the control
  names of the device and stop after a few runs. **[assumed]**
- The first hopper is close, and no bug comes before the first delivery or 15 seconds. **[assumed]**

## 12. Art

Agreed with the maintainer, except where marked. **The rule: toys on real electronics, and whatever doesn't belong
flickers.** So a glance tells what a thing is: real and matt is scenery, glossy is yours to use, broken is a threat.

| Element | Look |
|---|---|
| Board | Real electronics up close: dark green, solder, traces, printed lettering, chips with legs, capacitors, resistors, small LEDs that blink slowly. The traces are dark until something happens: a delivery sends a wave of light out across the board, and a hopper that opens lights its own traces once, from the hopper outwards. (Pulses running all the time were tried: too busy) |
| Light | Dark and glowing. One soft lamp from the side; the hopper, the tears and the waves of light on the traces light up what is around them |
| Robot | Boxy yellow toy on treads, as in the concept picture. A screen face whose two glowing eyes show how it feels, and a basket on its back. **[assumed]** faces: calm, happy on a delivery, wide-eyed when hunted, dizzy after a hit, tired in the last 10 seconds |
| Fruit | Glossy toys without faces, told apart by shape as well as color. The crown is shiny gold and sparkles |
| Hoppers | A clean glossy funnel on a low base, without a face. You can see down into it. Its main feature is a big screen on the front with the total score, which counts up as fruit goes in. A small squash and light from inside for each fruit. Closed ones are dark with the screen off. Dark with gold trim. The score also stays in the corner of the screen, because the hopper is often out of sight. (A red and cream machine with eyes and toothed jaws was tried: weird) |
| Bugs | Cute little blue beetles with circuit lines on their shells, big eyes and a smile. On the hunt they throw their wings open over a red body, and their pupils glow red. Dazed ones lie on their backs. They break into blocks when smashed. (Skulls came first: they had no tie to the theme) |
| Fake fruit | An ordinary apple, then a moldy pink one with big eyes, round teeth and a tongue, hopping and snapping |
| Visitors | As in their own games, torn and flickering at the edges. The yeti and the helicopter use their real models. Hot Diggity Dog is drawn flat, so its sausage dog gets a new 3D model with head, ears, paws and tail |
| Tears | Broken blocks round the rim, and a real place inside: a frozen lake (ice), a night sky (low battery), a deep pit (tilt), a swirling tunnel (wrap) |
| Fireworks | A shell falls with a tail of sparks into its red circle and bursts into a ball of stars in two colors, with one soft glow |
| Screen and menus | Parts of the board: the clock is a glowing segment display, the score is printed like board lettering, and upgrades are real chips in copper, silver or gold that plug in |

**Limits [assumed]**

- The board must stay darker than everything on it, except for the moment a wave of light passes. Low battery must still be clearly darker.
- Tearing is light: about one band in five is shifted, holes are small and dark inside, and magenta and cyan are only accents. (Twice as much was tried: too much.)
- Flicker never flashes: pieces shift at most twice a second, and Calm glitches holds them still.
- Glow comes from soft spots and bright materials first. Extra picture passes only if the maintainer's iPhone keeps 60 fps.
- Warnings (strips, circles, bugs' eyes, the target ring) are drawn over everything and keep their own red.

**Order:** pictures for approval come before anything moves. First the robot, fruit, hopper and board together from the
game's camera; then bugs and visitors; then tears; then the screen and menus.

## 13. Screen

Clock at the top, large. Score beside it. Next to the robot, small: the fruit count and line bonus. The hopper arrow at
the edge. The active glitch's name under the clock. Pause always covers the game with a clear card: Resume, Restart,
Settings, How to play, Back to the console.

Built in `next/index.html`, `next/src/style.css` and `next/src/screen.ts` (segment clock and chip icons). Cards are small
boards with gold contacts, settings are slide switches, and a chosen upgrade flies to its place under the score. How to
play, Practice and Settings are pages of the same card. Lettering is Chakra Petch (Open Font License, in `public/fonts`).

## 14. Sound

Chiptune, chosen by the maintainer. Music and effects are made in code from pulse waves, a triangle and coarse noise
(`next/src/tune.ts`, `music.ts`, `sound.ts`). The tune is about a minute and a half long and has five layers: bass and
chords, drums, running notes, the melody and a second voice. A longer line adds them at once; after a delivery they stay
for 12 seconds and then leave one by one. It speeds up in the last 10 seconds.

- **Glitches break the music up:** ice makes it high and echoing, wrap repeats half of each bar, low battery sags to bass
  and drums, tilt bends it.
- **Effects:** treads, a rising scale for fruit joining and delivered, a chitter from the nearest hunting bug, a different
  call for each glitch. What is to the left is heard on the left, and what is far away is quieter.
- **Visitors** bring recordings from their own games, made a little coarser. All CC0, listed in
  `next/public/sounds/CREDITS.md`. No synthesized voices.
- Music and effects have their own volume. Every cue that matters is also visible.

## 15. Controls

| Action | Keyboard | Mouse | Touch | Console |
|---|---|---|---|---|
| Drive | Arrows or WASD | Towards the pointer while the left button is held | Stick, bottom left | D-pad |
| Throw | Space | Right button, also while driving | Button, bottom right | A |
| Pause | Esc or P | Pause button | Pause button | START |

B, L and R stay unused. The first version's boost is gone: speed now depends on the line. **[assumed]**

**Comfort settings [assumed]:** calm glitches (no flashing or picture tearing, the rules stay the same), no camera
shake, volume for music and effects, left-handed layout. Reduce motion follows the device at first. No flash is ever
faster than three a second, with or without the setting.

## 16. Saving and sharing

- Best score, longest line, longest run, unlocks and settings, on the device only. The first version's record is not
  carried over, as the points mean something else.
- **Challenge link:** `/glitch-harvest/#c=...` holds the seed, a rules version and a score to beat, checked and limited
  like the links of Yeti or Not. Raise `RULES_NO` in `next/src/sim.ts` when a change makes old links unfair.

## 17. Technical approach

- TypeScript, Vite and Three.js with the game's own lockfile, like Yeti or Not. **Full window** (`fill: true`).
- Rules run at a fixed time step in files with no drawing code: line, enemies, clock, glitches, upgrades. Randomness
  comes from the seed only.
- The robot's path is stored as points, and each fruit sits at a fixed distance along it. Wrap and tears must keep that
  distance right across a jump.
- Models are made in Blender by script into one GLB (`next/tools/models.py`). The yeti and the helicopter are copied out of their own games by `next/tools/borrow.py`. Fruit, bugs and board parts are instanced.
- **Targets to measure:** 60 fps on the maintainer's iPhone with 60 fruit, 40 bugs and one visitor. First load under 4 MB.
- **Cartridge:** update the entry in `site/src/games.js` (tag, keys, help, `fill`) and the label art. Remove the notes
  about the lost source from `AGENTS.md` and this folder's `README.md`.

## 18. Build order

1. **Proof:** a plain board with simple shapes. Drive, pick up, the line with weight and cuts, throw, moving hopper,
   the clock and basic bugs. Playable on a computer and the iPhone.
   **Stop and rethink if** the choice to turn back or carry on isn't exciting without any glitches, the line can't be
   followed on an upright phone, or throwing at the nearest threat feels random.
2. **Glitches:** tears and the four rules, then whole-board glitches.
3. **Visitors and upgrades,** balanced with scripted players.
4. **Art:** robot, fruit, bugs, visitors, board and parts, tears, light.
5. **Around it:** start, pause and results, workbench, unlocks, sound, music, challenge links, comfort settings.
6. **Release:** label, phone checks, `npm run check`, replace `prebuilt/`, pull request.

**Tests:** the shown clock is the real one; a blinking robot can't be hurt; missing a fruit costs nothing; cutting the
line drops exactly what is behind the cut; every hopper can be reached on every seed; the line keeps its spacing through
Wrap; the same seed and inputs give the same run; bad links are rejected.

**Scripted players:** idle, clumsy and sharp, over 60 seeds. Idle must end within about 60 seconds with no points, clumsy
should last 2 to 4 minutes, and sharp 8 or more. Always delivering lines of 3 must score far less than lines of 10.

## 19. Main risks

1. **Three jobs for one line.** If throwing feels like a waste, players only dodge. If it is too cheap, the danger goes.
2. **A long line on an upright phone** may leave the screen, so cuts happen unseen.
3. **Low battery and tears against readability:** the board is dark already.
4. **Too much at once** late in a run: a glitch, a visitor and bugs.

## 20. Out of scope for the first release

A campaign or ending, daily runs, online leaderboard, multiplayer, throwing effects per fruit, permanent upgrades.
