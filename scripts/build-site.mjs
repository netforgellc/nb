#!/usr/bin/env node
// Assemble the whole site into ./dist.
//
//   node scripts/build-site.mjs               build every game, then assemble dist/
//   node scripts/build-site.mjs --strip-maps  same, but delete *.map files (for deploys)
//   node scripts/build-site.mjs --check       also run each game's typecheck/tests/lint first
//
// Each folder in games/ is served at /<folder>/ on the site. A game is one of three kinds:
//   - has package.json  -> `npm ci` (first time), `npm run build`, its dist/ is copied
//   - has prebuilt/     -> copied as-is (we only have the built files for these)
//   - anything else     -> plain HTML/JS, copied as-is (README.md is skipped)
// The home page in site/ is built like a game with a package.json, and served at /.

import { execSync } from 'node:child_process';
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)); // also right when a folder's name has a space
const out = join(root, 'dist');
const stripMaps = process.argv.includes('--strip-maps');
const check = process.argv.includes('--check');
const skip = new Set(['README.md', 'HANDOFF.md', 'package.json', 'node_modules']);

/** Install (first time), check and build one folder that has a package.json. Leaves the result in its dist/. */
function buildPackage(name, dir) {
  const run = (cmd) => {
    try {
      execSync(cmd, { cwd: dir, stdio: 'inherit' });
    } catch {
      console.error(`\n✗ ${name}: \`${cmd}\` failed (see the output above). Fix it in ${relative(root, dir)}/ and run again.`);
      process.exit(1);
    }
  };
  const scripts = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).scripts ?? {};
  if (!existsSync(join(dir, 'node_modules'))) {
    console.log(`• ${name}: installing dependencies (first run only)`);
    run('npm ci --no-fund --no-audit');
  }
  if (check) {
    for (const script of ['lint', 'test']) {
      if (scripts[script]) {
        console.log(`• ${name}: npm run ${script}`);
        run(`npm run ${script}`);
      }
    }
  }
  console.log(`• ${name}: building`);
  run('npm run build');
}

rmSync(out, { recursive: true, force: true });
buildPackage('site', join(root, 'site'));
cpSync(join(root, 'site', 'dist'), out, { recursive: true });

const games = readdirSync(join(root, 'games')).filter((name) =>
  statSync(join(root, 'games', name)).isDirectory(),
);

for (const game of games) {
  const dir = join(root, 'games', game);
  const target = join(out, game);
  if (existsSync(join(dir, 'package.json'))) {
    buildPackage(game, dir);
    cpSync(join(dir, 'dist'), target, { recursive: true });
  } else if (existsSync(join(dir, 'prebuilt'))) {
    console.log(`• ${game}: copying prebuilt files`);
    cpSync(join(dir, 'prebuilt'), target, { recursive: true });
  } else {
    console.log(`• ${game}: copying`);
    cpSync(dir, target, {
      recursive: true,
      filter: (src) => !skip.has(src.split('/').pop()),
    });
  }
}

let removed = 0;
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (stripMaps && name.endsWith('.map')) {
      rmSync(path);
      removed += 1;
    }
  }
}
walk(out);
if (stripMaps) console.log(`• removed ${removed} source map files`);

// Sanity checks: every game has an index.html, and every game link on the home page works.
const problems = [];
for (const game of games) {
  if (!existsSync(join(out, game, 'index.html'))) problems.push(`${game}/index.html is missing`);
}
const home = readFileSync(join(out, 'index.html'), 'utf8');
for (const [, href] of home.matchAll(/href="\/?([a-z0-9-]+)\/"/g)) {
  if (!existsSync(join(out, href, 'index.html'))) problems.push(`home page links to /${href}/ but it does not exist`);
}
if (problems.length > 0) {
  console.error(`\nBuild check failed:\n  - ${problems.join('\n  - ')}`);
  process.exit(1);
}
console.log(`\n✓ Site built in dist/ (${games.length} games). Run \`npm start\` to play it locally.`);
