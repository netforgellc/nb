import assert from 'node:assert/strict';
import { test } from 'node:test';

globalThis.matchMedia = () => ({ matches: false }); // the browser parts player.js expects
const { Player } = await import('../src/player.js');

test("a game's exit button works, and other sites can't press it", () => {
  let hear;
  globalThis.location = { origin: 'https://example.org' };
  globalThis.addEventListener = (type, f) => type === 'message' && (hear = f);
  globalThis.requestAnimationFrame = () => 0;
  const player = new Player(null);
  let exits = 0;
  player.onExit = () => exits++;

  hear({ origin: 'https://example.org', source: {}, data: 'nb:exit' });
  assert.equal(exits, 0, 'no game is on');
  player.frame = { contentWindow: {} };
  hear({ origin: 'https://other.example', source: player.frame.contentWindow, data: 'nb:exit' });
  hear({ origin: 'https://example.org', source: {}, data: 'something else' });
  assert.equal(exits, 0);
  // iOS 27 can give a source that is not the frame's window
  hear({ origin: 'https://example.org', source: {}, data: 'nb:exit' });
  assert.equal(exits, 1);
});
