'use strict';
// Share and invite taps on the privacy page (20 Dec 2026, app #309): privacy.html › What is recorded
// lists them, and the share events the site sends carry only the fields that line describes.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.resolve(__dirname, '../../..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

// What the line covers: how it was shared, what it was for (and which game), never the message or the league.
const DESCRIBED = new Set(['method', 'type', 'game']);
const SHARE_EVENTS = /'(share_click|share_done|board_share|board_invite)'/;

function keysOf(obj) {
  return [...obj.matchAll(/([A-Za-z_$][\w$]*)\s*:/g)].map(m => m[1]);
}

test('PRIVACY-SHARE-01: GIVEN the privacy page WHEN What is recorded is read THEN it lists Share and invite taps, and never the message', () => {
  const html = read('privacy.html');
  const a = html.indexOf('<h2>What is recorded</h2>'), b = html.indexOf('</ul>', a);
  assert.ok(a > 0 && b > a, 'What is recorded list found');
  const items = html.slice(a, b).split('<li>').slice(1).map(s => s.replace(/\s+/g, ' '));
  const line = items.find(s => /tap Share/.test(s) && /invite someone to a league/.test(s));
  assert.ok(line, 'a line for Share and invite taps');
  assert.match(line, /on the site or in the app/);
  assert.match(line, /Never the message itself, who it went to, or which league/);
  const app = html.slice(html.indexOf('<h2>The Daily Noodle app</h2>'), html.indexOf('</ul>', html.indexOf('<h2>The Daily Noodle app</h2>')));
  assert.match(app.replace(/\s+/g, ' '), /The app also counts Share and league-invite taps as the website does/);
});

test('PRIVACY-SHARE-02: GIVEN every share or invite event the site sends WHEN its fields are read THEN each is one the privacy line describes', () => {
  // The finish sheet and the games' share pill send through one helper each.
  const helpers = { 'engines/finish.js': /function log\(ev, method\) \{[^\n]*?track\(ev, (\{[^}]*\})\)/, 'engines/game-share.js': /function track\(ev, method\) \{[^\n]*?track\(ev, (\{[^}]*\})\)/ };
  for (const [file, re] of Object.entries(helpers)) {
    const src = read(file);
    assert.match(src, SHARE_EVENTS, file + ' sends share events');
    const m = src.match(re);
    assert.ok(m, file + ': share helper found');
    for (const k of keysOf(m[1])) assert.ok(DESCRIBED.has(k), file + ' sends "' + k + '", which the privacy page does not describe');
  }
  // Leagues and Your year call track() directly with the event's own fields.
  let calls = 0;
  for (const file of ['board.html', 'dn-year.js', 'stats.js']) {
    for (const m of read(file).matchAll(/track\('(share_click|share_done|board_share|board_invite)',\s*(\{[^}]*\})\)/g)) {
      calls++;
      for (const k of keysOf(m[2])) assert.ok(DESCRIBED.has(k), file + ' ' + m[1] + ' sends "' + k + '", which the privacy page does not describe');
    }
  }
  assert.ok(calls >= 6, 'board share and invite, and both year shares, found (' + calls + ')');
});
