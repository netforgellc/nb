# Contributing to Nate's Box

Welcome! This is a place to learn by changing real games. Small changes are great:
a new power-up, a different color, a funnier death message, a bug fix. You don't have
to understand a whole game to improve one part of it.

## Ground rules

1. **One idea per pull request.** "Make the hot dogs bigger" is a good PR. "Bigger hot dogs,
   a new level and a rewritten menu" is three PRs.
2. **Only change the game you're working on.** Don't touch other games' folders in the same PR.
3. **Test it yourself.** Play your change before asking for review. Say what you tested in the PR.
4. **Be kind in reviews and comments.** Everyone here is learning.

## Step by step

### 1. Fork and clone (first time only)

1. Click **Fork** at the top right of the repo page on GitHub. That gives you your own copy.
2. Clone *your* copy (replace `YOUR-NAME`):
   ```bash
   git clone https://github.com/YOUR-NAME/nb.git
   cd nb
   git remote add upstream https://github.com/netforgellc/nb.git
   ```

If you've been added as a collaborator, you can skip forking and clone
`netforgellc/nb` directly. You still can't push to `main`; everything goes
through a pull request.

### 2. Start each change from a fresh branch

```bash
git checkout main
git pull upstream main        # or: git pull origin main, if you didn't fork
git checkout -b bigger-hotdogs
```

Name the branch after what you're doing.

### 3. Make your change

Run the game you're working on (see the [README](README.md#working-on-one-game)) and change
things until you like it.

### 4. Check it

From the top folder:

```bash
npm run check
```

If something fails, read the first error message. It usually names the file and line.

### 5. Commit and push

```bash
git add -A
git commit -m "hot-diggity-dog: make hot dogs 20% bigger"
git push -u origin bigger-hotdogs
```

Start the commit message with the game's folder name, then say what changed.

### 6. Open a pull request

GitHub shows a **Compare & pull request** button after you push. Fill in the template:
what you changed, why, and how you tested it. A screenshot or short clip is great.

GitHub then runs the same `npm run check` automatically. You'll see a **Check** status at the
bottom of the PR: a green ✓ means it passed. A red ✗ means something broke: click **Details**
to see the log, fix it, and push again (the PR updates by itself). If it's your first PR, the
check waits until a maintainer approves running it. That's normal.

A maintainer will look at it, maybe ask for changes, and merge it when it's ready.
Once merged, your change goes live on the site with the next deploy.

## Working with an AI assistant

Using Claude, ChatGPT, Copilot, Cursor or similar is encouraged. A few tips:

- **Point it at [AGENTS.md](AGENTS.md) first.** Most coding agents read it automatically. It explains
  how the repo works and the rules above.
- **Ask for small steps** and run the game after each one, instead of asking for a huge change at once.
- **Read what it changed before you commit** (`git diff`). You're responsible for your PR, not the AI.
  If you can't explain a change, ask the AI to explain it, or leave it out.
- **Don't let it "fix" tests by deleting or loosening them.** If a test fails, the code is probably wrong.
- **Never paste passwords, tokens or keys into a chat or into the code.**

## Ideas if you're looking for something to do

- **Hot Diggity Dog has no music yet**, and its sound effects are simple. Tweak the recipes in
  `games/hot-diggity-dog/tools/make-sounds.ts` and run `npm run sounds`, or record your own chomp
  and swap the `.wav` in `public/audio/`. Make sure you have the rights to any sounds you add.
- Read a game's `SPEC.md` or `PLAN.md`. They list features that were planned but never built.
- Got an idea for a whole new game? Add it to [IDEAS.md](IDEAS.md).
- Play a game, find something annoying, fix it.
