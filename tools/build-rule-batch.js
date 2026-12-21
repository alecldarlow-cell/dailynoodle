'use strict';
/* Rule pages: sixteen tiles and a hidden rule a day, from tools/rule.js (Lab, Dec 2026).

     node tools/build-rule-batch.js --check                    # exit 1 if any Rule page fails the gate, repeats a board or differs from its seed
     node tools/build-rule-batch.js --through D [--from D0]    # continue from the newest page to date D (from D0, serial 1, when there are none; a later D0 leaves a gap); never touches an existing page
     add --lab to write pages with the "In development" badge (Lab cards; the Puzzles page is untouched)

   Every board passes tools/rule.js's gate (SITE.md › Rule): sixteen different tiles, six
   rules lighting six different sets, a two-part right rule lighting 5–10, par 3 or 4.
   Seeds are fixed per serial ("rule-0001", then "rule-0001-<k>"), so --check proves no
   page was edited by hand. */
const fs = require('fs'), path = require('path');
const T = require('./rule.js');
const ROOT = path.resolve(__dirname, '..'), REPORTS = path.join(ROOT, 'reports');
const pad = n => String(n).padStart(4, '0');
const addDay = (d, k) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + k); return x.toISOString().slice(0, 10); };
const esc = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

function boardFor(serial, seen) {
  for (let k = 0; k < 4000; k++) {
    const p = T.generate('rule-' + pad(serial) + (k ? '-' + k : ''));
    if (!p) continue;
    const fp = T.fingerprint(p); if (seen && seen.has(fp)) continue;
    if (seen) seen.add(fp);
    return p;
  }
  throw new Error('no board found for serial ' + serial);
}
function page({ serial, date, board, lab }) {
  const id = 'DP·RULE·' + pad(serial), num = pad(serial);
  const stand = require('./standfirst').TEXT.rule;
  const data = '{type:"rule",id:"' + id + '",band:"medium",tiles:[' + board.tiles.map(t => '{s:' + t.s + ',k:' + t.k + ',n:' + t.n + '}').join(',') +
    '],options:' + JSON.stringify(board.options) + ',a:' + board.a + ',par:' + board.par + '}';
  return `<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="dn:headline"   content="Rule ${num}">
<meta name="dn:standfirst" content="${esc(stand)}">
<meta name="dn:topic"      content="Logic">
<meta name="dn:date"       content="${date}">
<meta name="dn:kind"       content="puzzle">
<meta name="dn:read"       content="~1 min">
<meta name="dn:thumb"      content="assets/rule-thumb.svg">${lab ? '\n<meta name="dn:badge"      content="In development">' : ''}
<meta name="theme-color" content="#2E5BFF">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="Rule">
<title>Rule — Noodle Puzzles</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="../engines/rule.css">
</head>
<body>
<div class="app" id="app">
<header>
  <div class="masthead">
    <div class="mono-mark">DP</div>
    <div class="mh-text">
      <div class="mh-name">Noodle<span class="accent">Puzzles</span></div>
      <div class="mh-eyebrow">Rule</div>
    </div>
  </div>
  <div class="streakbox">🔥 <b id="streakn">0</b></div>
</header>
<div class="meta">
  <span class="tag">Rule</span>
  <span id="pid">${id}</span>
  <span>·</span>
  <span id="pband">medium</span>
  <span id="timer">0:00</span>
</div>
<main>
  <div class="play" id="board">
    <div class="tiles" id="tiles" aria-label="Sixteen tiles"></div>
  </div>
  <div class="counts"><b id="tests">0</b><span id="parline">tests</span></div>
  <p class="msg" id="msg"></p>
  <p class="lead">A tile lights if it…</p>
  <div class="opts" id="opts"></div>
  <div class="tools"><button id="lockBtn" type="button" class="go">Lock in</button></div>
</main>
<footer>SHELL — Rule v1 · ${id} · verified in code, not by eye</footer>
</div>

<div class="modal" id="modal"><div class="modalcard">
  <h2>Solved</h2>
  <div class="sub" id="modalsub">${id} · MEDIUM</div>
  <div class="statrow">
    <div class="stat"><b id="statScore">0</b><span>Tests</span></div>
    <div class="stat"><b id="statTime">0:00</b><span>Time</span></div>
    <div class="stat"><b id="statStreak">0</b><span>Streak</span></div>
  </div>
  <div class="modalbtns">
    <button id="shareBtn">Share result</button>
    <button class="primary" id="closeBtn">Nice</button>
  </div>
</div></div>

<script>
/* This puzzle's data. The player is ../engines/rule.js, shared by every rule. */
window.DN_PUZZLE=${data};
</script>
<script src="../engines/rule.js"></script>
</body></html>
`;
}
const FILE = /^(\d{4}-\d{2}-\d{2})-logic-rule-(\d{4})\.html$/;
function existing() {
  return fs.readdirSync(REPORTS).map(f => f.match(FILE)).filter(Boolean).map(m => ({ file: m[0], date: m[1], serial: +m[2] })).sort((a, b) => a.serial - b.serial);
}
function readPage(file) {
  const html = fs.readFileSync(path.join(REPORTS, file), 'utf8'), m = html.match(/\nwindow\.DN_PUZZLE=(\{.*\});\n/);
  if (!m) throw new Error('no DN_PUZZLE in ' + file);
  return require('vm').runInNewContext('(' + m[1] + ')', {}, { timeout: 200 });
}
const same = (a, b) => JSON.stringify([a.tiles, a.options, a.a, a.par]) === JSON.stringify([b.tiles, b.options, b.a, b.par]);
function check() {
  const errs = [], seen = new Set(), wanted = new Set(), list = existing();
  if (!list.length) errs.push('no Rule pages');
  for (const e of list) {
    const p = readPage(e.file);
    for (const x of T.check(p)) errs.push(e.file + ': ' + x);
    if (p.id !== 'DP·RULE·' + pad(e.serial)) errs.push(e.file + ' id ' + p.id);
    const fp = T.fingerprint(p); if (seen.has(fp)) errs.push(e.file + ' repeats an earlier board'); seen.add(fp);
    if (!same(boardFor(e.serial, wanted), p)) errs.push(e.file + ' differs from its seed');
    const html = fs.readFileSync(path.join(REPORTS, e.file), 'utf8');
    if (!html.includes('content="' + e.date + '"')) errs.push(e.file + ' dn:date mismatch');
  }
  return errs;
}
function writeThrough(through, opts) {
  opts = opts || {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(through)) throw new Error('--through needs a date, YYYY-MM-DD');
  const list = existing(), seen = new Set(), out = [];
  for (const e of list) {
    const p = readPage(e.file), errs = T.check(p);
    if (errs.length) throw new Error(e.file + ': ' + errs.join('; '));
    seen.add(T.fingerprint(p));
  }
  let serial, date;
  if (list.length) {
    const last = list[list.length - 1]; serial = last.serial + 1; date = addDay(last.date, 1);
    // --from later than the next day leaves a gap and the serials carry on (21 Dec 2026: the trial starts on a
    // day of its own, after Archive-only boards 1–3, without back-filling days no player saw it running)
    if (/^\d{4}-\d{2}-\d{2}$/.test(opts.from || '') && opts.from > date) date = opts.from;
  }
  else { if (!/^\d{4}-\d{2}-\d{2}$/.test(opts.from || '')) throw new Error('no Rule pages yet: --from D0 names the first day'); serial = 1; date = opts.from; }
  for (; date <= through; serial++, date = addDay(date, 1)) {
    const board = boardFor(serial, seen), file = date + '-logic-rule-' + pad(serial) + '.html';
    const errs = T.check(board); if (errs.length) throw new Error(file + ': ' + errs.join('; '));
    fs.writeFileSync(path.join(REPORTS, file), page({ serial, date, board, lab: !!opts.lab }), { flag: 'wx' });
    out.push(file + ' par ' + board.par + ' rule: lit if it ' + T.text(board.options[board.a]) + ' (' + board.seed + ')');
  }
  return out;
}
if (require.main === module) {
  const a = process.argv.slice(2);
  if (a.includes('--check')) { const errs = check(); if (errs.length) { console.error(errs.join('\n')); process.exit(1); } console.log('Rule: ' + existing().length + ' pages pass the gate and match their seeds'); }
  else if (a.includes('--through')) {
    const out = writeThrough(a[a.indexOf('--through') + 1], { from: a.includes('--from') ? a[a.indexOf('--from') + 1] : null, lab: a.includes('--lab') });
    console.log(out.join('\n') + '\n' + out.length + ' pages written');
    const errs = check(); if (errs.length) { console.error(errs.join('\n')); process.exit(1); }
  }
  else { console.log('usage: --check | --through D [--from D0] [--lab]'); process.exit(2); }
}
module.exports = { boardFor, page, check, existing, readPage, writeThrough };
