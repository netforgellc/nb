# Nate's Box

The source for Nate's Box: a little browser arcade of games
that run with nothing to install. This repo is where you make your own changes to the
games and send them back as pull requests.

## The games

| Game | Folder | What it's made with | Can you edit it? |
|---|---|---|---|
| Hot Diggity Dog | [`games/hot-diggity-dog`](games/hot-diggity-dog) | TypeScript + PixiJS + Vite | ✅ yes, has tests |
| Apache Thunder | [`games/apache-thunder`](games/apache-thunder) | TypeScript + Three.js + Vite | ✅ yes, has tests |
| Scorched Earth | [`games/scorched-earth`](games/scorched-earth) | Plain JavaScript, no build step | ✅ yes, easiest to start with |
| Neon Drift | [`games/neon-drift`](games/neon-drift) | One big plain JavaScript file | ✅ yes |
| Skyburst | [`games/skyburst`](games/skyburst) | TypeScript + Three.js + Vite | ✅ yes, has tests |
| Yeti or Not | [`games/yeti-or-not`](games/yeti-or-not) | TypeScript + Three.js + Vite | ✅ yes, has tests |
| Glitch Harvest | [`games/glitch-harvest`](games/glitch-harvest) | TypeScript + Three.js + Vite | ✅ yes, has tests |
| Last Brick Standing | [`games/last-brick-standing`](games/last-brick-standing) | TypeScript + Three.js + Vite | ✅ yes, has tests |
| Nice Things | [`games/nice-things`](games/nice-things) | TypeScript + Three.js + Vite | ✅ yes, has tests |

The home page (a console you plug the games into) lives in [`site/`](site).

## Get it running (about 5 minutes)

You need [Git](https://git-scm.com/downloads) and [Node.js](https://nodejs.org/) **22.12 or newer**
(check with `node -v`).

```bash
git clone https://github.com/netforgellc/nb.git
cd nb
npm start
```

Open **http://localhost:8080/**. That's the whole site, running on your computer exactly like
the live site. The first `npm start` takes a minute because it installs each game's tools.

### Working on one game

Rebuilding the whole site every time is slow, so while you're changing a game, run just that game:

| Game | Commands | Then open |
|---|---|---|
| Hot Diggity Dog | `cd games/hot-diggity-dog` → `npm install` → `npm run dev` | the URL it prints |
| Apache Thunder | `cd games/apache-thunder` → `npm install` → `npm run dev` | http://localhost:5176/apache-thunder/ |
| Scorched Earth / Neon Drift | `npm start` from the top folder | http://localhost:8080/scorched-earth/ (or `/neon-drift/`) |

`npm run dev` reloads the page every time you save a file.

## Making a change

The short version: **fork → branch → change → check → pull request.** The step-by-step guide,
including how to work with an AI assistant, is in [CONTRIBUTING.md](CONTRIBUTING.md).

Before opening a pull request, run this from the top folder:

```bash
npm run check
```

It runs every game's tests and lint, builds the whole site, and checks that nothing is broken.
If it ends with `✓ Site built`, you're good.

## How the repo is laid out

```
site/                 the home page: a 3D console on computers, a handheld on phones
games/<name>/         one folder per game; served at /<name>/ on the site
scripts/build-site.mjs  builds every game and puts the full site in dist/
scripts/serve.mjs       serves dist/ at http://localhost:8080
AGENTS.md             instructions for AI coding assistants (worth reading yourself too)
```

`dist/` and `node_modules/` are generated. Never edit or commit them.
