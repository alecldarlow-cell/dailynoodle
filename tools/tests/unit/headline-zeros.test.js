'use strict';
// HEADLINE-ZEROS (21 Dec 2026): puzzle numbers show without leading zeros everywhere a player reads them
// ("Tumbler 65", not "Tumbler 0065"; Alec, Oct 2026). tools/build-feed.js strips them for every puzzle type,
// so a type added later (Tumbler went daily on 21 Dec as "Tumbler 0065") can't miss out. Ids and paths keep
// the padded serial.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..', '..');
const read = f => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));

test('HEADLINE-ZEROS-01: GIVEN the built feed WHEN a puzzle card is named THEN its number has no leading zero, and its id keeps the padded serial', () => {
  const items = read('feed.json').items.filter(it => it.kind === 'puzzle' && /\s\d+$/.test(it.headline || ''));
  assert.ok(items.length > 100, 'puzzle cards in feed.json');
  const padded = items.filter(it => /\s0\d+$/.test(it.headline));
  assert.deepEqual(padded.map(it => it.path + ': ' + it.headline).slice(0, 5), []);
  const tumbler = items.find(it => it.type === 'tumbler');
  assert.ok(tumbler, 'a Tumbler card');
  assert.match(tumbler.headline, /^Tumbler [1-9]\d*$/);
  assert.match(tumbler.id, /^DP·TUMB·\d{4}$/);
});

test('HEADLINE-ZEROS-02: GIVEN puzzles-today.json WHEN the day\'s set is named THEN no name has a leading zero', () => {
  const names = read('puzzles-today.json').items.map(it => it.name);
  assert.ok(names.length >= 9);
  for (const n of names) assert.doesNotMatch(n, /\s0\d+$/, n);
});
