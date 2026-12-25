import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { GAMES } from '../src/games.js';

const here = (path) => new URL(path, import.meta.url);
const slugs = GAMES.map((game) => game.slug).sort();

test('every folder in games/ has a cartridge', () => {
  const folders = readdirSync(here('../../games/'), { withFileTypes: true });
  assert.deepEqual(
    slugs,
    folders
      .filter((f) => f.isDirectory())
      .map((f) => f.name)
      .sort(),
  );
});

test('every cartridge has label art', () => {
  for (const slug of slugs)
    assert.ok(existsSync(here(`../public/art/${slug}.svg`)), `art/${slug}.svg is missing`);
});

test('the plain list links to every game', () => {
  const html = readFileSync(here('../public/index.html'), 'utf8');
  assert.deepEqual([...html.matchAll(/href="\/([a-z0-9-]+)\/"/g)].map((m) => m[1]).sort(), slugs);
});
