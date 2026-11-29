'use strict';
// Tangle rebuild (Alec, 29 Nov 2026): failing forthcoming boards rebuilt in place by tools/tangle-rebuild.js,
// which works out each board's word lists the kit's way from the repo's own data.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { lists, letterFaults } = require('../../tangle-rebuild.js');
const { tangleQuality } = require('../../tangle-quality.js');

const REPORTS = path.join(__dirname, '../../../reports');
const boards = () => fs.readdirSync(REPORTS).filter(f => /^\d{4}-\d{2}-\d{2}-word-tangle-\d{4}\.html$/.test(f)).sort()
  .map(f => vm.runInNewContext('(' + fs.readFileSync(path.join(REPORTS, f), 'utf8').match(/window\.DN_PUZZLE=(\{.*\});/)[1] + ')'));

test('TANGLE-REBUILD-01: GIVEN every board WHEN its lists are worked out from the repo data THEN the main list is the board\'s own', () => {
  const bad = boards().filter(b => { const L = lists(b.tiles, b.star); return JSON.stringify(L.main) !== JSON.stringify(b.main.slice().sort((x, y) => x.length - y.length || (x < y ? -1 : 1))); });
  assert.deepEqual(bad.map(b => b.n), []);
});

test('TANGLE-REBUILD-02: GIVEN boards from 8 Nov 2026 WHEN their rarer lists are worked out THEN only three known obscure Yarn words differ', () => {
  // Yarn's rarer list holds a handful of words the kit's dictionary lacks; a rebuilt board may score them.
  const known = new Set(['portaled', 'botchier', 'troublings']);
  for (const b of boards().filter(x => x.date >= '2026-11-08')) {
    const L = lists(b.tiles, b.star), have = new Set(b.bonus);
    assert.deepEqual([...b.bonus].filter(w => !L.bonus.includes(w)), [], 'Tangle ' + b.n + ' lost a rarer word');
    assert.deepEqual(L.bonus.filter(w => !have.has(w) && !known.has(w)), [], 'Tangle ' + b.n + ' gained a rarer word');
  }
});

test('TANGLE-REBUILD-03: GIVEN tiles WHEN the kit\'s letter rules are checked THEN limits are enforced', () => {
  assert.deepEqual(letterFaults('ABCDEFGHIKLMNOPR'.split('')), []);
  assert.ok(letterFaults('AAABCDEFGHIKLMNO'.split('')).includes('3+ of a tile'));
  assert.ok(letterFaults('AXZBCDEFGHIKLMNO'.split('')).includes('2+ of J/X/Z'));
  assert.ok(letterFaults(['QU', 'QU', ...'ABCDEFGHIKLMNO'.split('')]).includes('2+ Qu'));
  assert.ok(letterFaults('BCDFGHKLMNPRSTVW'.split('')).some(f => /vowels/.test(f)));
});

test('TANGLE-REBUILD-04: GIVEN the forthcoming stock WHEN checked THEN no board from 30 Nov 2026 has two or more dead tiles', () => {
  const bad = boards().filter(b => b.date >= '2026-11-30' && !tangleQuality(b).ok);
  assert.deepEqual(bad.map(b => b.n), []);
});
