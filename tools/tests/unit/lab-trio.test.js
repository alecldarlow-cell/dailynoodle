'use strict';
/* Prism, Queue and Rule (Lab, Dec 2026; engines/prism.js, queue.js, rule.js): every page must pass its type's gate
   (tools/prism.js, queue.js, rule.js), be distinct, and be exactly what its batch builder makes from the serial's
   seed, so a regeneration can never quietly change a board players have results on. The gates must also refuse
   the boards a player would call broken or unfair. */
const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '../../..');
const P = require(path.join(ROOT, 'tools/prism.js')), PB = require(path.join(ROOT, 'tools/build-prism-batch.js'));
const Q = require(path.join(ROOT, 'tools/queue.js')), QB = require(path.join(ROOT, 'tools/build-queue-batch.js'));
const R = require(path.join(ROOT, 'tools/rule.js')), RB = require(path.join(ROOT, 'tools/build-rule-batch.js'));
const clone = x => JSON.parse(JSON.stringify(x));

for (const [name, T, B, thumb] of [['prism', P, PB], ['queue', Q, QB], ['rule', R, RB]]) {
  test('LAB3-' + name + '-01: GIVEN the ' + name + ' pages WHEN re-read THEN each passes its gate, matches its seed and is distinct', () => {
    const list = B.existing();
    assert.ok(list.length >= 3, 'at least three Lab pages');
    assert.deepStrictEqual(B.check(), []);
    const seen = new Set();
    for (const e of list) {
      const p = B.readPage(e.file);
      assert.deepStrictEqual(T.check(p), [], e.file);
      const f = T.fingerprint(p); assert.ok(!seen.has(f), 'repeat board ' + e.file); seen.add(f);
    }
  });
  test('LAB3-' + name + '-02: GIVEN the ' + name + ' pages THEN each is a thin Lab puzzle page on its engine', () => {
    for (const e of B.existing()) {
      const html = fs.readFileSync(path.join(ROOT, 'reports', e.file), 'utf8');
      const meta = n => (html.match(new RegExp('<meta name="' + n + '"\\s+content="([^"]*)"')) || [])[1];
      assert.strictEqual(meta('dn:kind'), 'puzzle', e.file);
      assert.strictEqual(meta('dn:badge'), 'In development', e.file);
      assert.strictEqual(meta('dn:thumb'), 'assets/' + name + '-thumb.svg', e.file);
      assert.match(html, new RegExp('<script src="\\.\\./engines/' + name + '\\.js'), e.file);
      assert.match(html, new RegExp('window\\.DN_PUZZLE=\\{type:"' + name + '",id:"DP·[A-Z]{4}·\\d{4}"'), e.file);
    }
  });
}

test('LAB3-prism-03: GIVEN a broken Prism board WHEN gated THEN the gate says what is wrong', () => {
  const p = PB.readPage(PB.existing()[0].file);
  let q = clone(p); q.p[1][0] = q.p[0][0];                       // two prisms in one square
  assert.ok(P.check(q).some(e => /share a square/.test(e)));
  q = clone(p); q.p[1][0] = q.p[0][0] + 1;                       // prisms side by side
  assert.ok(P.check(q).some(e => /touch/.test(e)));
  q = clone(p); q.p[0][1] = 7;                                    // no such orientation
  assert.ok(P.check(q).some(e => /wrong way round/.test(e)));
  q = clone(p); q.bot = p.bot + 1;                                // a solver count that isn't the solver's
  assert.ok(P.check(q).some(e => /not the solver/.test(e)));
});

test('LAB3-prism-05: GIVEN boards from Prism 6 WHEN read THEN each has its day\'s prisms and turns, and 1–5 keep three', () => {
  for (const e of PB.existing()) {
    const p = PB.readPage(e.file);
    if (e.serial < 6) { assert.strictEqual(p.r, undefined, e.file); assert.strictEqual(p.k, 3, e.file); continue; }
    const spec = PB.specFor(e.date);
    assert.strictEqual(p.r, 2, e.file); assert.strictEqual(p.k, spec.k, e.file);
    assert.strictEqual(P.pattern(p.n, new Map(p.p)), spec.turns, e.file);
  }
  assert.deepStrictEqual([PB.specFor('2027-01-03').k, PB.specFor('2027-01-10').k, PB.specFor('2027-01-17').k, PB.specFor('2027-01-24').k], [4, 5, 4, 5]);
});

test('LAB3-prism-06: GIVEN a broken r:2 board WHEN gated THEN it is refused, and solutions() finds every layout that fits', () => {
  const p = PB.readPage(PB.existing().find(e => e.serial === 6).file), quick = { quick: true };
  let q = clone(p); q.p[1][0] = q.p[0][0]; assert.ok(P.check(q, quick).some(e => /share a square/.test(e)));
  q = clone(p); q.p.pop(); assert.ok(P.check(q, quick).length > 0);
  q = clone(p); q.bot = p.bot + 1; assert.ok(P.check(q).some(e => /not the solver/.test(e)));
  // against every layout of three prisms, none touching, that a brute count finds from a few beams
  const three = PB.readPage(PB.existing()[0].file), M = new Map(three.p.map(([c, o]) => [c, o])), want = {};
  for (const port of ['T0', 'T1', 'L3', 'B4', 'R1', 'T5']) want[port] = P.result(P.fire(6, M, port));
  const apart = (a, b) => Math.abs(a % 6 - b % 6) > 1 || Math.abs(Math.floor(a / 6) - Math.floor(b / 6)) > 1;
  let brute = 0;
  for (let a = 0; a < 36; a++) for (let b = a + 1; b < 36; b++) if (apart(a, b)) for (let c = b + 1; c < 36; c++) if (apart(a, c) && apart(b, c))
    for (let t = 0; t < 64; t++) { const L = new Map([[a, t & 3], [b, t >> 2 & 3], [c, t >> 4]]); if (Object.keys(want).every(x => P.result(P.fire(6, L, x)) === want[x])) brute++; }
  assert.ok(brute > 1); assert.strictEqual(P.solutions(6, 3, want, Infinity).length, brute);
});

test('LAB3-prism-04: GIVEN any beam WHEN fired THEN it leaves the box and the reverse beam retraces it', () => {
  const p = PB.readPage(PB.existing()[0].file), n = p.n, M = new Map(p.p.map(([c, o]) => [c, o])), ports = P.ports(n);
  for (const port of ports) {
    const f = P.fire(n, M, port);
    assert.ok(['X', 'R'].includes(f.kind), 'beam ' + port + ' ended as ' + f.kind);
    if (f.kind === 'X') assert.strictEqual(P.fire(n, M, f.exit).exit, port, 'beam ' + port + ' is not reversible');
  }
});

test('LAB3-queue-03: GIVEN a broken Queue WHEN gated THEN the gate refuses it', () => {
  const p = QB.readPage(QB.existing()[0].file);
  let q = clone(p); q.clues = q.clues.slice(1);                   // a clue short: no longer one answer
  assert.ok(Q.check(q).length > 0);
  q = clone(p); q.clues.push(clone(q.clues[0]));                  // a spare clue
  assert.ok(Q.check(q).length > 0);
  q = clone(p); q.start = Q.answer(p);                            // starting already solved
  assert.ok(Q.check(q).length > 0);
  assert.strictEqual(Q.fitting(p.clues).length, 1);
});

test('LAB3-rule-03: GIVEN a broken Rule board WHEN gated THEN the gate refuses it', () => {
  const p = RB.readPage(RB.existing()[0].file);
  let q = clone(p); q.tiles[1] = clone(q.tiles[0]);               // two tiles alike
  assert.ok(R.check(q).some(e => /same/.test(e)));
  q = clone(p); q.options[(p.a + 1) % 6] = clone(p.options[p.a]); // two rules that light the same tiles
  assert.ok(R.check(q).some(e => /same tiles/.test(e)));
  q = clone(p); q.par = p.par - 1;                                // a par that isn't the fewest tests
  assert.ok(R.check(q).some(e => /fewest/.test(e)));
  assert.ok(['not', 'and', 'or'].includes(p.options[p.a][0]), 'the right rule is never a single word');
});

test('LAB3-04: GIVEN the trial WHEN its pages are listed THEN boards 1–3 are the Archive days 16–18 Dec and the trial runs from 21 Dec with no page on 19–20 Dec', () => {
  for (const B of [PB, QB, RB]) {
    const dates = B.existing().map((e) => e.date);
    assert.deepStrictEqual(dates.slice(0, 3), ['2026-12-16', '2026-12-17', '2026-12-18']);
    assert.ok(!dates.includes('2026-12-19') && !dates.includes('2026-12-20'), 'no back-filled days');
    const fourth = B.existing()[3];
    assert.strictEqual(fourth.date, '2026-12-21');
    assert.strictEqual(fourth.serial, 4);
  }
});
