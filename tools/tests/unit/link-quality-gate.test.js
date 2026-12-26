'use strict';
// Link quality rules R8/R9 in the release content gate (#226). R8: the hardest group holds at most
// one decoy tile from the traps ledger, unless it is a famous closed set on the allow-list in
// tools/link-quality.js. R9: at least one of ranks 1-3 is clean (no trap's `not` names it).
// tools/tests/content.js refuses a forthcoming Link that breaks either; linkGate is that check.
const test = require('node:test');
const assert = require('node:assert/strict');
const { linkGate } = require('../content.js');

const puzzle = (hardest, traps) => ({
  type: 'link', id: 'link-test', band: 'medium',
  groups: [
    { rank: 1, name: 'Shades of red', members: ['SCARLET', 'CRIMSON', 'RUBY', 'CLARET'] },
    { rank: 2, name: 'Pull', members: ['TUG', 'TOW', 'YANK', 'HAUL'] },
    { rank: 3, name: 'Breeds of cattle', members: ['ANGUS', 'JERSEY', 'HIGHLAND', 'LONGHORN'] },
    { rank: 4, name: hardest, members: ['VIXEN', 'COMET', 'CUPID', 'DANCER'] },
  ],
  traps,
});
const DAY = '2027-01-15';

test('LINK-R8R9-01: GIVEN two traps in the hardest group WHEN the content gate checks it THEN it is refused for R8', () => {
  const p = puzzle('Hidden things', [{ tile: 'VIXEN', not: 'Pull' }, { tile: 'COMET', not: 'Shades of red' }]);
  const reasons = linkGate(p, DAY);
  assert.equal(reasons.length, 1);
  assert.match(reasons[0], /2 decoys in the hardest group \(VIXEN, COMET\)/);
});

test('LINK-R8R9-02: GIVEN every easier group named by a trap WHEN checked THEN it is refused for R9', () => {
  const p = puzzle('Hidden things', [
    { tile: 'RUBY', not: 'Pull' }, { tile: 'HAUL', not: 'Breeds of cattle' }, { tile: 'JERSEY', not: 'Shades of red' },
  ]);
  assert.deepEqual(linkGate(p, DAY), ['no clean group to find first']);
});

test('LINK-R8R9-03: GIVEN one trap in the hardest group and a clean group WHEN checked THEN it passes', () => {
  const p = puzzle('Hidden things', [{ tile: 'VIXEN', not: 'Pull' }, { tile: 'HAUL', not: 'Hidden things' }]);
  assert.deepEqual(linkGate(p, DAY), []);
});

test('LINK-R8R9-04: GIVEN a famous closed set on the allow-list as the hardest group WHEN checked THEN it passes with two traps in it', () => {
  const traps = [{ tile: 'VIXEN', not: 'Pull' }, { tile: 'COMET', not: 'Shades of red' }];
  assert.deepEqual(linkGate(puzzle("Santa's reindeer", traps), DAY), []);
  assert.equal(linkGate(puzzle('Reindeer I made up', traps), DAY).length, 1);
});

test('LINK-R8R9-05: GIVEN a Link dated before the rules (28 Nov 2026) WHEN checked THEN it is history and not refused', () => {
  const p = puzzle('Hidden things', [{ tile: 'VIXEN', not: 'Pull' }, { tile: 'COMET', not: 'Shades of red' }]);
  assert.deepEqual(linkGate(p, '2026-11-27'), []);
  assert.equal(linkGate(p, '2026-11-28').length, 1);
});
