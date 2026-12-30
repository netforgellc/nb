# Game ideas

Games we might make one day. Nothing here is promised, and rough is fine: one sentence is enough to
add an idea.

| Idea | In one line | Status |
|---|---|---|
| [Build it, then watch it go](#build-it-then-watch-it-go) | Build something, set it off, see what happens, change it, try again | Rough |
| [Voxel space](#voxel-space) | Fly a retro voxel galaxy, mine planets, build bases, and get your cargo past pirates | Needs fleshing out |
| [Last Brick Standing](#last-brick-standing) | A brick breaker where the ball gets in behind the wall and runs wild | Released |
| [Bull in a china shop](#bull-in-a-china-shop) | Charge around a place where everything can be broken, and enjoy breaking it | Rough |
| [House builder](#house-builder) | Build a house for real, block by block, and the simulation decides whether it stands | Rough |
| [Horse trainer](#horse-trainer) | Train horses and see the work show in how they move and perform | Rough |
| [Dirt bike game](#dirt-bike-game) | A game about riding dirt bikes | Rough |
| [Outdoors game](#outdoors-game) | A game about spending time outdoors | Rough |

**Status:** *Rough* (a feeling or a theme) → *Needs fleshing out* (we know roughly what it is) →
*Ready to design* (the big questions are answered) → *Being made* (it has a folder in `games/` with a
`SPEC.md`) → *Released* or *Dropped* (say why, so we don't go round again).

In each idea, **What we know** is decided. **Suggestions** are only that, and **To decide** is what
stands between the idea and a design.

---

## Build it, then watch it go

**What we know**

- You build something, set it off, and watch what it does.
- Lots of replayability, creativity and experimenting.
- What you actually build is still open.

**Suggestions**

- *Contraptions:* ramps, springs, fans, magnets and dominoes that set each other off.
- *Marble run:* build the track, let go, and follow the marble down.
- *Vehicles:* bolt together a strange machine and see how far it gets.
- *Creatures:* put together legs, wings and wheels, and see whether it can walk.
- For replayability: parts that affect each other in surprising ways, optional challenges with many
  answers, and sharing a creation by link.

**To decide**

- What do you build?
- Is it a free sandbox, a set of puzzles, or a sandbox with optional challenges?
- When it goes wrong, is that a failure or the best part?
- How is it different from Skyburst, which is also "build it, light it, and run"?
- 2D or 3D? Building has to work with a thumb on a phone too.

---

## Voxel space

**What we know**

- A retro space game made of voxels (small cubes), set in open space you can fly around freely.
- Planets you can fly to, build bases on and mine for resources. Possibly real, procedurally made
  planets.
- Trading posts in space buy your resources.
- Pirates may attack while you carry mined resources to sell.

**Suggestions**

- *The loop:* mine → load up → choose a route → get past the pirates → sell → buy a better ship, drill
  or base → go further out.
- *Make the cargo run the exciting part:* a fuller hold pays more, but makes the ship slower and more
  tempting to pirates. A short route is dangerous and a long one is safer.
- *Start small:* one star system, two planets, one trading post and one kind of pirate. If a single
  cargo run is fun, make it bigger.

**To decide**

- What is the main thrill: exploring, building, trading or fighting?
- Do you walk around on planets, or stay in the ship or a rover?
- Can you dig anywhere, or only at mining spots?
- Do you land without a break from space, or does the view change on the way down?
- What are bases for: storage, mining while you're away, defense, or looking good?
- What happens when pirates win: lose the cargo, lose the ship, or pay them off?
- Is there an ending, or do you play for as long as you like?
- First person, behind the ship, or from above?

**Hard parts**

- Digging and building on whole voxel planets is a lot for a phone's browser. Planet size and how much
  can be changed should be tested on a real phone first.
- Bases and dug-up ground have to be saved in the browser, where space is limited.
- This is a much bigger game than the others, so it needs a small first version.

---

## Last Brick Standing

Started as "Arkanoid and Breakout with modern graphics". The design is in
[`games/last-brick-standing/SPEC.md`](games/last-brick-standing/SPEC.md).

---

## Bull in a china shop

**What we know**

- You play a character let loose in a scene where everything can be broken.
- Breaking things is the point. It should feel like an arcade game, and it should be satisfying.
- Who the character is, is still open.

**Suggestions**

- *Every material breaks its own way:* china shatters, wood splinters, shelves tip over and take the
  next shelf with them.
- *Combos:* keep breaking things without a pause and the score climbs.
- *Chain reactions as the big prize:* one good charge that brings down the whole room.
- *Different places, different characters:* a bull in a china shop, a toddler in a museum, a cat in a
  kitchen.
- *A bill at the end:* an itemized receipt for everything you broke, as the score.

**To decide**

- Is it always the bull, or a choice of characters who break things differently?
- What pushes back: a clock, a shopkeeper chasing you, or nothing at all?
- What do you do besides run into things: charge, kick, throw, spin?
- Short score-chasing rounds, or a set of places to wreck completely?
- Seen from above at an angle, or from behind the character?
- What is the look: realistic materials, toys, or something else?

**Hard parts**

- Hundreds of loose pieces at once is a lot for a phone's browser. How many it can take should be
  tested on a real phone first.
- The satisfaction is in the details (sound, weight, a split-second pause on a big hit), so one room
  has to feel great before there is a second one.

---

## House builder

**What we know**

- You build a house, and it is fully simulated.
- You build with real materials: concrete, blocks, bricks and so on.

**Suggestions**

- *Built the way a real house is:* footings and slab, then walls course by course, lintels over
  openings, then floor joists, roof framing, sheathing and roofing. Each step needs the one before.
- *Real structure:* every piece carries load to the piece below it. A wall without a lintel sags over
  a window, a roof without ties pushes the walls out, a slab on soft ground cracks. Show the strain as
  colors on demand, like an engineer's view.
- *Real materials behave like themselves:* mortar and concrete need time to cure before they carry
  weight, bricks must be bonded (staggered) or the wall splits along the joint, timber spans only so
  far.
- *The weather as the test:* when the house is done (or whenever you like), send in wind, heavy rain,
  snow load or an earthquake and watch what holds. Collapses should be slow and readable, so you can
  see which piece gave way first.
- *First person and hands on:* carry blocks, spread mortar, tap a brick level, pour concrete from a
  mixer. Fits how other games here are played.
- *Modes:* a free sandbox with everything; jobs from clients written as funny notes ("a bungalow, a
  view of the lake, and it must survive my brother-in-law's parties"); and perhaps a budget.
- *Sharing:* a house as a link, and a challenge to survive the same storm.

**To decide**

- What is the fun: careful, satisfying building, or watching it fail and fixing it? Or both?
- How real is "fully simulated": every block a physics object, or a structural check that decides what
  holds and only goes loose when something fails?
- Do you lay every brick by hand, or drag out a wall and watch it built course by course?
- First person on site, or a camera floating over the plot like a model?
- Just the shell, or also wiring, plumbing and finishes inside?
- Sandbox, client jobs, a budget, or all three?
- Realistic look, or a model or toy look?

**Hard parts**

- A house has tens of thousands of bricks. Simulating each as a loose physics body is far too much for
  a phone's browser. More likely: a structural model over the whole building that turns pieces into
  loose bodies only where it fails. That should be tried first, on a real phone.
- Placing many small pieces with a thumb needs good tools (snap to courses, fill a wall) or it gets
  tedious fast.
- The simulation must be believable without being an engineering course: failures need a visible
  reason the player understands.

---

## Horse trainer

**What we know**

- A simulator where you train horses.
- The details are still to come.

**Suggestions**

- *Every horse is its own animal:* temperament, strengths and habits, so the same training works
  differently on each one.
- *Training you can see:* a horse that has been worked on moves better (smoother gaits, cleaner jumps),
  not only a number going up.
- *Care counts too:* feeding, grooming, rest and shoeing affect mood and form, and pushing too hard
  leads to a tired or sore horse.
- *Something to train for:* races, show jumping, dressage or trail rides, as optional events.

**To decide**

- Which kind of riding or competing is it about, or several?
- Do you ride the horse yourself, train it from the ground, or manage a whole stable?
- Is it a calm, caring game or a competitive one?
- Realistic or stylized look?

**Hard parts**

- Horses moving believably (walk, trot, canter, gallop, jumping, and the steps between them) is
  difficult to animate and the whole game depends on it.
- Making progress visible in movement, not just in numbers.
## Dirt bike game

**What we know**

- It's a game about riding dirt bikes.

**To decide**

- Where do you ride, and what do you do on the bike?
- Is it about racing, tricks, exploring, or something else?

---

## Outdoors game

**What we know**

- It's a game with an outdoors theme.

**To decide**

- Where is it set, and what do you do outdoors?
- Is it about exploring, camping, wildlife, survival, or something else?

---

## Adding an idea

Copy this above this section, add a row to the table at the top, and open a pull request.

```markdown
## Name of the idea

**What we know**

- What you do in it, and why that's fun.

**Suggestions**

- Directions it could go.

**To decide**

- Questions that need an answer first.
```
