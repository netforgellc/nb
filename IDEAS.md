# Game ideas

Games we might make one day. Nothing here is promised, and rough is fine: one sentence is enough to
add an idea.

| Idea | In one line | Status |
|---|---|---|
| [Build it, then watch it go](#build-it-then-watch-it-go) | Build something, set it off, see what happens, change it, try again | Rough |
| [Voxel space](#voxel-space) | Fly a retro voxel galaxy, mine planets, build bases, and get your cargo past pirates | Needs fleshing out |
| [Brick breaker](#brick-breaker) | Arkanoid and Breakout, with modern graphics and spectacular effects | Rough |
| [Bull in a china shop](#bull-in-a-china-shop) | Charge around a place where everything can be broken, and enjoy breaking it | Rough |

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

## Brick breaker

**What we know**

- A bat, a ball and a wall of bricks, in the style of Arkanoid and Breakout.
- Modern graphics and high-end effects.

**Suggestions**

- *Bricks that break like the real thing:* glass shatters, stone crumbles, metal dents and rings, and
  the pieces tumble down past the bat.
- *Light as the star:* a glowing ball that lights up the bricks around it, with sparks, trails and
  reflections.
- *Power-ups that change the show as well as the score:* many balls at once, a ball that burns through
  bricks, a bat that shoots.
- *Big moments:* chain reactions, slow motion on the last brick, and boss walls that fight back.
- It suits phones well: one thumb slides the bat.

**To decide**

- What makes it more than a prettier Breakout? One new twist is worth more than ten power-ups.
- What is the look: neon, realistic materials, toys, or something else?
- Flat 2D, or a 3D scene seen at an angle?
- Hand-made levels, endless made-up ones, or both?
- Can players build and share their own levels?
- Upright or sideways on phones?

**Hard parts**

- The ball has to stay easy to follow through all the effects.
- High-end effects have to run smoothly on a phone, so they need a lighter version there.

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
