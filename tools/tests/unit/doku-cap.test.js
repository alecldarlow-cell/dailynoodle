'use strict';
// Doku letter cap (Alec, 28 Nov 2026, puzzle quality review): at most 13 letters to
// place on a medium and 15 on a hard; easy has no cap. tools/doku-grade.js holds the
// rule, and tools/pinwheel-regen.js uses it for new grids.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { CAP, overCap, breaks, grade, ruleOK } = require('../../doku-grade.js');

const REPORTS = path.join(__dirname, '../../../reports');
function page(file) {
  const s = fs.readFileSync(path.join(REPORTS, file), 'utf8');
  const grab = re => JSON.parse(s.match(re)[1]);
  return {
    grid: grab(/\n\s*grid:\s*(\[[^\n]*\])/),
    locked: grab(/\n\s*locked:\s*(\[[^\n]*\])/),
    bank: grab(/\n\s*bank:\s*(\[[^\n]*\])/),
    band: s.match(/band:\s*"(\w+)"/)[1],
  };
}
// one lock fewer: that square's letter goes back in the bank
function unlockOne(pz) {
  const [r, c] = pz.locked[pz.locked.length - 1];
  return { ...pz, locked: pz.locked.slice(0, -1), bank: [...pz.bank, pz.grid[r - 1][c - 1]] };
}

test('DOKU-CAP-01: GIVEN the caps WHEN read THEN medium is 13, hard 15 and easy has none', () => {
  assert.deepEqual({ ...CAP }, { medium: 13, hard: 15 });
  assert.equal(overCap('easy', { bank: 25 }), false);
  assert.equal(overCap('medium', { bank: 13 }), false);
  assert.equal(overCap('medium', { bank: 14 }), true);
  assert.equal(overCap('hard', { bank: 15 }), false);
  assert.equal(overCap('hard', { bank: 16 }), true);
});

test('DOKU-CAP-02: GIVEN a medium with 13 letters to place WHEN one more square is unlocked THEN it breaks the rule on the cap alone', () => {
  const pz = page('2026-12-02-logic-doku-0142.html');   // re-locked for the cap on 28 Nov 2026
  assert.equal(pz.band, 'medium');
  assert.equal(pz.bank.length, 13);
  assert.ok(ruleOK(pz), 'meets the rule as published');
  const more = unlockOne(pz), g = grade(more);
  assert.equal(g.bank, 14);
  assert.ok(g.stalls <= 1 && !g.t1only, 'still fine on stalls and crossings');
  assert.ok(breaks('medium', g), 'but over the cap');
});

test('DOKU-CAP-03: GIVEN the two hards given new grids for the cap WHEN graded THEN each has at most 15 letters, no stall and a crossing deduction', () => {
  for (const f of ['2026-12-03-logic-doku-0143.html', '2026-12-04-logic-doku-0144.html']) {
    const pz = page(f), g = grade(pz);
    assert.equal(pz.band, 'hard', f);
    assert.ok(pz.bank.length <= CAP.hard, f + ' letters ' + pz.bank.length);
    assert.equal(g.stalls, 0, f + ' no stall');
    assert.equal(g.t1only, false, f + ' needs a crossing deduction');
  }
});
