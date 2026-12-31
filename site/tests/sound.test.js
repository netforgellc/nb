import assert from 'node:assert/strict';
import { test } from 'node:test';

// A pretend browser that stays silent until someone presses something
const hear = {};
let started = 0,
  allowed = false,
  ctx;
const param = () => ({
  setValueAtTime() {},
  linearRampToValueAtTime() {},
  exponentialRampToValueAtTime() {},
});
const node = () => ({
  gain: param(),
  frequency: param(),
  Q: {},
  connect: (to) => to,
  start: () => started++,
  stop() {},
});
globalThis.addEventListener = (type, f) => (hear[type] = f);
globalThis.AudioContext = class {
  state = 'suspended';
  currentTime = 0;
  sampleRate = 100;
  constructor() {
    ctx = this;
  }
  resume() {
    if (!allowed) return;
    this.state = 'running';
    this.onstatechange?.();
  }
  createGain = node;
  createOscillator = node;
  createBufferSource = node;
  createBiquadFilter = node;
  createBuffer = (_, n) => ({ getChannelData: () => new Float32Array(n) });
};
const { sfx, isWaiting, soundStarted, tryStart } = await import('../src/sound.js');

test('noises before the first press are skipped, and any press starts the sound', async () => {
  tryStart();
  assert.equal(isWaiting(), true);
  for (let i = 0; i < 5; i++) sfx.tick();
  assert.equal(started, 0, 'nothing piles up to play later');

  allowed = true;
  hear.pointerdown({ type: 'pointerdown' });
  assert.equal(ctx.state, 'running');
  assert.equal(isWaiting(), false);
  await soundStarted; // the room waits for this to switch its lights on
  sfx.tick();
  assert.equal(started, 1);
});
