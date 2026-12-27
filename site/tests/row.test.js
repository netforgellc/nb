import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GAMES, isNew } from '../src/games.js';
import { CASE, cartWidth, caseSpot, hasCase, RACK, restAt, stretch } from '../src/row.js';

test('cartridges keep their size when they all fit', () => {
  assert.equal(cartWidth(100, 10, 430, 4), 100);
});

test('part of the next cartridge always shows when there are more, and they never get small', () => {
  for (let room = 300; room <= 1400; room += 7)
    for (let want = 76; want <= 116; want += 4) {
      const count = 20;
      const w = cartWidth(want, 9, room, count);
      if (count * (w + 9) - 9 <= room) continue;
      const part = ((room + 9) / (w + 9)) % 1;
      assert.ok(part > 0.34 && part < 0.66, `${room} wide, ${want}: ${part}`);
      assert.ok(w > want * 0.75 && w < want * 1.25, `${room} wide, ${want}: ${w}`);
    }
});

test('the row rests on a cartridge or at the end', () => {
  assert.equal(restAt(130, 100, 450), 100);
  assert.equal(restAt(-40, 100, 450), 0);
  assert.equal(restAt(430, 100, 450), 450);
  assert.equal(restAt(900, 100, 450), 450);
});

test('pulling past the end gives a little', () => {
  assert.equal(stretch(200, 450), 200);
  assert.ok(stretch(-500, 450) < 0 && stretch(-500, 450) > -60);
  assert.ok(stretch(950, 450) > 450 && stretch(950, 450) < 510);
});

test('the carry case arrives with the first game that does not fit on the rack', () => {
  assert.equal(hasCase(RACK), false);
  assert.equal(hasCase(RACK + 1), true);
});

test('every game has its own place in the case', () => {
  const holds = CASE.ACROSS * CASE.ROWS;
  assert.ok(GAMES.length <= holds, `The case holds ${holds}. Make it bigger in src/case.js first.`);
  const spots = Array.from({ length: holds }, (_, i) => caseSpot(i));
  assert.equal(new Set(spots.map((s) => `${s.column} ${s.row}`)).size, holds);
  for (const s of spots) assert.ok(s.column < CASE.ACROSS && s.row < CASE.ROWS);
});

test('a NEW sticker lasts a month', () => {
  const at = (day) => Date.parse(day);
  const game = { out: '2026-12-26' };
  assert.ok(isNew(game, at('2026-12-26')));
  assert.ok(isNew(game, at('2027-01-20')));
  assert.ok(!isNew(game, at('2027-01-26')));
  assert.ok(!isNew({}, at('2026-12-26')));
});

test('release dates are real, and newest come first', () => {
  const dates = GAMES.map((g) => g.out ?? '');
  for (const d of dates) assert.match(d, /^(\d{4}-\d\d-\d\d)?$/);
  assert.deepEqual(dates, [...dates].sort().reverse());
});
