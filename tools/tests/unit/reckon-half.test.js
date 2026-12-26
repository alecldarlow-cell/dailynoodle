'use strict';
/* Reckon's finish note, second sentence (Alec, 4 Dec 2026, #290): "Half your guesses were within X: <band>."
   X is the fifth-best guess's gap, rounded up as offText rounds; the bands are rules 2's zone edges (20%, 60%,
   2.2 times) on every day. Left out after ten bullseyes. The app's model.ts noteFor matches word for word
   (its replay compares the note with this engine). */
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const ROOT = path.resolve(__dirname, '../../..');
const { read } = require('../read-puzzle');

const ENGINE = fs.readFileSync(path.join(ROOT, 'engines/reckon.js'), 'utf8');
function slice(src, from, to) { const a = src.indexOf(from), b = src.indexOf(to, a); assert.ok(a >= 0 && b > a, 'markers ' + from); return src.slice(a, b); }
const ctx = vm.createContext({});
vm.runInContext(slice(ENGINE, 'const NQ=10', 'const SQ=') + slice(ENGINE, 'const W=', '/* ---------- ship gate') + slice(ENGINE, 'function grp(', 'function longDate(') +
  'let P=null;' + slice(ENGINE, 'function noteFor(', 'function showResult(') +
  ';this.X={halfText,noteFor,useRules,setP:p=>{P=p}};', ctx);
const E = ctx.X;

// Reckon 46 (4 Dec 2026, rules 2), and the proposal's simulated rounds on it (guesses on the real slider).
const R46 = read(path.join(ROOT, 'reports/2026-12-04-quiz-reckon-0046.html'));
const A46 = R46.qs.map(q => q.a);
const ROUNDS = {
  '940 pts, 7 bullseyes': [[1600, 72500000, 40, 1600, 15000, 6, 85, 460, 200, 5200000], 'Half your guesses were within 15%: sharp reckoning.'],
  '880 pts, 6 bullseyes': [[1500, 67500000, 34, 1900, 20000, 3, 85, 320, 135, 4800000], 'Half your guesses were within 12%: sharp reckoning.'],
  '820 pts, 3 bullseyes': [[1200, 110000000, 54, 1000, 10000, 6, 58, 750, 160, 3800000], 'Half your guesses were within 32%: good reckoning.'],
  '580 pts, 1 bullseye': [[775, 440000000, 180, 800, 10500, 1, 82.5, 300, 200, 3000000], 'Half your guesses were within 67%: in the ballpark.'],
  '500 pts, 2 bullseyes': [[1700, 130000000, 92.5, 540, 48000, 7, 420, 1700, 160, 700000], 'Half your guesses were within 2.6 times either way: a tough round.'],
};

test('RECKON-HALF-01 GIVEN the proposal’s worked rounds on Reckon 46 WHEN described THEN each gets its line', () => {
  assert.equal(R46.r, 2, 'Reckon 46 is a rules 2 day');
  for (const [what, [g, line]] of Object.entries(ROUNDS)) assert.equal(E.halfText(g, A46), line, what);
});

test('RECKON-HALF-02 GIVEN the fifth-best gap at each band edge WHEN described THEN the edge is inside and rounding never crosses it', () => {
  const a = Array(10).fill(1000);
  const at = k => E.halfText([1, 1, 1, 1, k, 9, 9, 9, 9, 9].map((m, i) => a[i] * (m === 1 ? 1.01 : m === 9 ? 5 : m)), a);
  assert.equal(at(1.2), 'Half your guesses were within 20%: sharp reckoning.');
  assert.equal(at(1.2001), 'Half your guesses were within 21%: good reckoning.');
  assert.equal(at(1.6), 'Half your guesses were within 60%: good reckoning.');
  assert.equal(at(1.61), 'Half your guesses were within 61%: in the ballpark.');
  assert.equal(at(1.996), 'Half your guesses were within 100%: in the ballpark.');
  assert.equal(at(2), 'Half your guesses were within 2 times either way: in the ballpark.');
  assert.equal(at(2.2), 'Half your guesses were within 2.2 times either way: in the ballpark.');
  assert.equal(at(2.21), 'Half your guesses were within 2.3 times either way: a tough round.');
  assert.equal(at(1.01), 'Half your guesses were within 1%: sharp reckoning.');
});

test('RECKON-HALF-03 GIVEN a guess under the answer WHEN described THEN its gap is measured from the smaller number', () => {
  const a = Array(10).fill(100);
  // half the answer is as far out as double it: 2 times either way
  assert.equal(E.halfText([100, 100, 100, 100, 50, 300, 300, 300, 300, 300], a), 'Half your guesses were within 2 times either way: in the ballpark.');
  assert.equal(E.halfText([100, 100, 100, 100, 80, 300, 300, 300, 300, 300], a), 'Half your guesses were within 25%: good reckoning.');
});

test('RECKON-HALF-04 GIVEN five or more guesses spot on WHEN described THEN half were spot on', () => {
  const a = Array(10).fill(400);
  assert.equal(E.halfText([400, 400, 400, 400, 401, 2000, 2000, 2000, 2000, 2000], a), 'Half your guesses were spot on: sharp reckoning.');
  assert.equal(E.halfText([400, 400, 400, 400, 404, 2000, 2000, 2000, 2000, 2000], a), 'Half your guesses were within 1%: sharp reckoning.');
  assert.equal(E.halfText([], a), '', 'no guesses, no line');
});

test('RECKON-HALF-05 GIVEN a finished round WHEN the note is written THEN the line follows the existing sentence, except after ten bullseyes', () => {
  const rec = (g) => { const z = g.map((x, i) => { const k = Math.max(x / A46[i], A46[i] / x); return k <= 1.2 + 1e-9 ? 0 : k <= 1.6 + 1e-9 ? 1 : k <= 2.2 + 1e-9 ? 2 : k <= 3 + 1e-9 ? 3 : 4; });
    return { b: z.filter(x => x === 0).length, z, g }; };
  E.setP(R46); E.useRules(R46);
  assert.equal(E.noteFor(rec(A46.slice())), '<strong>Ten bullseyes.</strong> Perfect.');
  assert.equal(E.noteFor(rec(ROUNDS['820 pts, 3 bullseyes'][0])), '<strong>Three bullseyes</strong>. Half your guesses were within 32%: good reckoning.');
  const spot = A46.map((a, i) => (i < 2 ? a : a * 1.6));
  assert.equal(E.noteFor(rec(spot)), '<strong>Two bullseyes</strong>, all spot on. Half your guesses were within 60%: good reckoning.');
  const none = A46.map(a => a * 1.5);
  assert.equal(E.noteFor(rec(none)), '<strong>Ten of ten in range.</strong> Your closest was 50% out. Half your guesses were within 50%: good reckoning.');
  const wild = A46.map((a, i) => a * (i ? 4 : 2));
  assert.equal(E.noteFor(rec(wild)), '<strong>Your closest was 100% out.</strong> Half your guesses were within 4 times either way: a tough round.');
});

test('RECKON-HALF-06 GIVEN a rules 1 day WHEN described THEN the same edges apply (the line describes gaps, not points)', () => {
  const r1 = JSON.parse(JSON.stringify(R46)); delete r1.r;
  E.setP(r1); E.useRules(r1);
  const g = A46.map(a => a * 1.18);   // 18% out: a Close under rules 1 (15% edge), still "sharp" (20% edge)
  const rec = { b: 0, z: Array(10).fill(1), g };
  assert.equal(E.noteFor(rec), '<strong>Ten of ten in range.</strong> Your closest was 18% out. Half your guesses were within 18%: sharp reckoning.');
  E.setP(R46); E.useRules(R46);
});
