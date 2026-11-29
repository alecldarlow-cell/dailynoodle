/* tools/tangle-quality.js — Tangle dead-tile rule (puzzle quality review, 28 Nov 2026; Alec's call:
   "at most one dead tile, never two touching", for how a board feels rather than its score).
   A tile is DEAD when no common word runs through it. A common word is one on the board's own main
   list that is also in tools/tangle-common-words.json (wordfreq Zipf 4 or more). A word "runs through"
   a tile if any path that spells the word on the board uses that tile (a Qu tile spells two letters).
   Rule: a board passes with 0 or 1 dead tiles; it fails with 2 or more (and the report says when two
   of them touch, which feels worst).
   Back-test (29 Nov 2026): of 52 played boards 10 fail; their mean score was 24.2 against 25.5 for
   passing boards, so this is an experience rule, as the review found (dead tiles barely move scores).
   Tangle 40 (dead U and V) and Tangle 44 (three dead in a row) fail; Tangle 41 (one dead M) passes.
   Of the 626 boards from 30 Nov 2026, 150 fail (8 in December 2026).
   Not a publishing gate yet: the failing forthcoming boards are rebuilt first (SITE.md › Tangle dead tiles).
   Usage: node tools/tangle-quality.js [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--json] [--check]
          (--check exits 1 if any board in the range fails) */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.resolve(__dirname, '..'), REPORTS = path.join(ROOT, 'reports');
const LIST = require('./tangle-common-words.json');
const COMMON = new Set(LIST.words);
const NB = [...Array(16)].map((_, i) => [...Array(16).keys()].filter(j => j !== i &&
  Math.abs((i >> 2) - (j >> 2)) <= 1 && Math.abs((i & 3) - (j & 3)) <= 1));
const touch = (a, b) => NB[a].includes(b);

/* every tile that some path spelling `word` uses */
function covered(tiles, word) {
  const t = tiles.map(x => x.toLowerCase()), used = new Array(16).fill(false), cov = new Set(), path = [];
  function at(i, pos) {
    const s = t[i]; if (word.substr(pos, s.length) !== s) return;
    const np = pos + s.length; path.push(i);
    if (np === word.length) path.forEach(k => cov.add(k));
    else { used[i] = true; for (const k of NB[i]) if (!used[k]) at(k, np); used[i] = false; }
    path.pop();
  }
  for (let i = 0; i < 16; i++) at(i, 0);
  return cov;
}

function tangleQuality(p, common = COMMON) {
  const words = p.main.filter(w => common.has(w)), cov = new Set();
  for (const w of words) for (const i of covered(p.tiles, w)) cov.add(i);
  const dead = [...Array(16).keys()].filter(i => !cov.has(i));
  const touching = dead.some((a, x) => dead.slice(x + 1).some(b => touch(a, b)));
  const reasons = [];
  if (dead.length >= 2) reasons.push(`${dead.length} dead tiles (${dead.map(i => p.tiles[i]).join(', ')})` +
    (touching ? ', some touching' : ''));
  return { ok: reasons.length === 0, reasons, dead, deadLetters: dead.map(i => p.tiles[i]), touching,
           commonWords: words.length };
}

const parse = s => vm.runInNewContext('(' + s.match(/window\.DN_PUZZLE=(\{.*\});/)[1] + ')');
function boards(from = '0000', to = '9999') {
  return fs.readdirSync(REPORTS).filter(f => /^\d{4}-\d{2}-\d{2}-word-tangle-\d{4}\.html$/.test(f)).sort()
    .filter(f => f.slice(0, 10) >= from && f.slice(0, 10) <= to)
    .map(f => ({ file: f, ...parse(fs.readFileSync(path.join(REPORTS, f), 'utf8')) }));
}
module.exports = { tangleQuality, covered, boards, COMMON };

if (require.main === module) {
  const a = process.argv.slice(2), arg = k => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : undefined; };
  const rows = boards(arg('--from'), arg('--to')).map(b => ({ n: b.n, date: b.date, file: b.file, ...tangleQuality(b) }));
  const bad = rows.filter(r => !r.ok);
  if (a.includes('--json')) console.log(JSON.stringify(bad.map(({ n, date, dead, deadLetters, touching }) => ({ n, date, dead, deadLetters, touching }))));
  else {
    for (const r of bad) console.log(`${r.date}  Tangle ${r.n}  ${r.reasons.join('; ')}`);
    const count = k => rows.filter(r => r.dead.length === k).length;
    console.log(`${rows.length} boards: ${count(0)} with no dead tile, ${count(1)} with one, ${bad.length} failing` +
      ` (${bad.filter(r => r.touching).length} with dead tiles touching)`);
  }
  if (a.includes('--check') && bad.length) process.exit(1);
}
