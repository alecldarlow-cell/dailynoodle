'use strict';
// Tangle dead-tile rule (Alec, 28 Nov 2026, puzzle quality review): a tile is dead when no common
// word (on the board's main list and Zipf 4+, tools/tangle-common-words.json) runs through it; a
// board may have at most one. tools/tangle-quality.js holds the rule.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { tangleQuality, covered, COMMON } = require('../../tangle-quality.js');
const { unpack } = require('../../yarn-words.js');

const REPORTS = path.join(__dirname, '../../../reports');
const board = n => {
  const f = fs.readdirSync(REPORTS).find(x => x.endsWith(`-word-tangle-${String(n).padStart(4, '0')}.html`));
  return vm.runInNewContext('(' + fs.readFileSync(path.join(REPORTS, f), 'utf8').match(/window\.DN_PUZZLE=(\{.*\});/)[1] + ')');
};

test('TANGLE-DEAD-01: GIVEN the review\'s three examples WHEN checked THEN Tangle 40 and 44 fail and 41 passes', () => {
  const t40 = tangleQuality(board(40));
  assert.deepEqual(t40.deadLetters, ['U', 'V']);
  assert.equal(t40.ok, false); assert.equal(t40.touching, false);
  const t41 = tangleQuality(board(41));
  assert.deepEqual(t41.deadLetters, ['M']);
  assert.equal(t41.ok, true);
  const t44 = tangleQuality(board(44));
  assert.deepEqual(t44.dead, [12, 13, 14]);
  assert.equal(t44.ok, false); assert.equal(t44.touching, true);
  assert.match(t44.reasons[0], /3 dead tiles .*some touching/);
});

test('TANGLE-DEAD-02: GIVEN a made-up board WHEN the common list changes THEN dead tiles follow the words', () => {
  // row 0 C A T S, row 1 O X X X, rows 2–3 all Z: "cats" covers row 0, "coat" adds O
  const p = { tiles: ['C', 'A', 'T', 'S', 'O', 'X', 'X', 'X', ...Array(8).fill('Z')], main: ['cats', 'coat', 'zzz'] };
  const r = tangleQuality(p, new Set(['cats', 'coat']));
  assert.deepEqual(r.dead, [5, 6, 7, ...Array.from({ length: 8 }, (_, i) => 8 + i)]);
  assert.equal(r.ok, false); assert.equal(r.touching, true);
  // a word not on the board's own main list never counts, even if common
  assert.deepEqual(tangleQuality({ ...p, main: ['coat'] }, new Set(['cats', 'coat'])).dead.includes(3), true);
  // one dead tile passes
  const one = { tiles: ['C', 'A', 'T', 'S', 'O', 'D', 'O', 'G', 'R', 'A', 'T', 'S', 'B', 'E', 'E', 'Q'],
    main: ['cats', 'dog', 'rats', 'bee', 'cod', 'dot', 'sore', 'boa', 'tea', 'oat', 'dart', 'rat', 'bat', 'gas'] };
  const r1 = tangleQuality(one, new Set(one.main));
  assert.ok(r1.dead.length <= 1, `dead: ${r1.dead}`);
});

test('TANGLE-DEAD-03: GIVEN a Qu tile WHEN a word runs through it THEN it counts as two letters', () => {
  const tiles = ['QU', 'I', 'T', 'E', ...Array(12).fill('Z')];
  assert.deepEqual([...covered(tiles, 'quite')].sort((a, b) => a - b), [0, 1, 2, 3]);
  assert.equal(covered(tiles, 'qit').size, 0);
});

test('TANGLE-DEAD-04: GIVEN the common list WHEN read THEN it is sorted, lower case, Zipf 4 and only words Tangle or Yarn call common', () => {
  const list = require('../../tangle-common-words.json');
  assert.equal(list.zipfMin, 4);
  assert.ok(list.words.length > 3000);
  assert.deepEqual(list.words, [...new Set(list.words)].sort());
  for (const w of list.words) assert.match(w, /^[a-z]{3,16}$/);
  const html = fs.readFileSync(path.join(__dirname, '../../data/yarn.html'), 'utf8');
  const M = new Set(unpack(vm.runInNewContext('(' + html.match(/\nconst DICT=(\{.*?\});\n/)[1] + ')').M));
  const mains = new Set();
  for (const f of fs.readdirSync(REPORTS).filter(x => /word-tangle-\d{4}\.html$/.test(x)))
    vm.runInNewContext('(' + fs.readFileSync(path.join(REPORTS, f), 'utf8').match(/window\.DN_PUZZLE=(\{.*\});/)[1] + ')').main.forEach(w => mains.add(w));
  const stray = list.words.filter(w => !M.has(w) && !mains.has(w));
  assert.deepEqual(stray, []);
  assert.ok(COMMON.has('consultant'));
});
