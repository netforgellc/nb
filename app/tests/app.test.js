import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { changeGame, changeHome } from '../pages.mjs';
import { forSharing } from '../src/links.js';
import { restore, snapshot } from '../src/saves.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const games = JSON.parse(read('../games.json'));

class Storage {
  map = new Map();
  get length() { return this.map.size; }
  key(i) { return [...this.map.keys()][i] ?? null; }
  getItem(k) { return this.map.get(k) ?? null; }
  setItem(k, v) { this.map.set(k, String(v)); }
}

test('the home page keeps only the games in the app, and the shell starts it', () => {
  const html = changeHome(read('../../site/public/index.html'), games);
  assert.deepEqual([...html.matchAll(/<li><a href="\/([a-z0-9-]+)\/index\.html"/g)].map((m) => m[1]).sort(), [...games].sort());
  assert.match(html, /viewport-fit=cover/);
  assert.match(html, /app-shell\.js" data-main="\.\/main\.js"/);
  assert.doesNotMatch(html, /type="module" src="main\.js/);
});

test('every game gets the helpers before its own scripts', () => {
  for (const slug of games) {
    const html = changeGame(read(`../../games/${slug}/index.html`));
    assert.equal(html.search(/<script/), html.indexOf('<script src="/app-frame.js">'), slug);
  }
});

test('cleared storage gets its saves back', () => {
  const before = new Storage();
  restore(before, null);
  before.setItem('best', '42');
  const after = new Storage();
  assert.equal(restore(after, snapshot(before)), true);
  assert.equal(after.getItem('best'), '42');
});

test('an old copy never replaces newer saves', () => {
  const s = new Storage();
  restore(s, null);
  s.setItem('best', '99');
  assert.equal(restore(s, '{"best":"42"}'), false);
  assert.equal(s.getItem('best'), '99');
  const damaged = new Storage();
  assert.equal(restore(damaged, '{oops'), false);
});

test('shared links point at the public site', () => {
  const [app, site] = ['capacitor://localhost', 'https://example.org/'];
  assert.equal(forSharing(`${app}/yeti-or-not/index.html#s=1`, app, site), 'https://example.org/yeti-or-not/#s=1');
  assert.equal(forSharing(`${app}/skyburst/#f=abc`, app, site), 'https://example.org/skyburst/#f=abc');
  assert.equal(forSharing(`${app}/skyburst/#f=abc`, app, ''), '');
  assert.equal(forSharing('https://other.example/x', app, site), 'https://other.example/x');
  assert.equal(forSharing(undefined, app, site), '');
});
