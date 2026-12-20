'use strict';
// Short links (dailynoodle.co.uk/mini …) that every puzzle share ends with; tools/short-links.js.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { write, TYPES, DIRECT } = require('../../short-links');

test('short links: one page per puzzle type, with link-preview tags and the today lookup', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'sl-'));
  assert.strictEqual(write(out), 16 + DIRECT.length);   // the nine dailies plus Tilt, Redact and Tumbler (Lab, 6 Nov 2026), Cryptic (Lab, 12 Nov 2026) and Prism, Queue and Rule (Lab, 20 Dec 2026), and the direct links (10 Dec 2026)
  for (const type of Object.keys(TYPES)) {
    const html = fs.readFileSync(path.join(out, type, 'index.html'), 'utf8');
    assert.match(html, new RegExp(`og:url" content="https://dailynoodle.co.uk/${type}"`));
    assert.match(html, /og:image" content="https:\/\/dailynoodle.co.uk\/assets\/share-card-v2.png"/);
    assert.match(html, /\/puzzles-today\.json/);
    assert.match(html, /via=share/);
    assert.match(html, new RegExp(`var TYPE="${type}"`));
  }
  assert.throws(() => write(out), /already exists/);
});

test('short links: every type the finish sheet names has a page', () => {
  const finish = fs.readFileSync(path.join(__dirname, '../../../engines/finish.js'), 'utf8');
  const names = Object.keys(eval('(' + finish.match(/var NAME = (\{[^}]+\})/)[1] + ')'));
  assert.deepStrictEqual(names.sort(), Object.keys(TYPES).sort());
});

test('short links: moved games keep one each, opening their forwarding page (aliases applied)', () => {
  // Games moved to games.dailynoodle.co.uk on 22 Nov 2026; their short links come from tools/moved-pages.json
  // and open the old address here, whose forwarding page carries the player's saves across.
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'slg-'));
  fs.mkdirSync(path.join(out, 'reports'));
  const files = ['2026-09-26-arcade-bubble-burst.html', '2026-10-17-arcade-two-dots-landscape.html', '2026-11-04-arcade-astro-drop.html'];
  for (const f of files) fs.writeFileSync(path.join(out, 'reports', f), 'x');
  fs.writeFileSync(path.join(out, 'feed.json'), JSON.stringify({ items: [] }));
  assert.strictEqual(write(out), 19 + DIRECT.length);   // 16 puzzle types + the 3 moved games whose forwarding page is in this site + the direct links
  const bb = fs.readFileSync(path.join(out, 'bubble-burst', 'index.html'), 'utf8');
  assert.match(bb, /location\.replace\("\/reports\/2026-09-26-arcade-bubble-burst\.html"\+'\?'\+tag\)/);
  assert.match(bb, /og:url" content="https:\/\/dailynoodle.co.uk\/bubble-burst"/);
  assert.ok(fs.existsSync(path.join(out, 'two-dots', 'index.html')));
  assert.ok(fs.existsSync(path.join(out, 'astro-drop', 'index.html')));
  assert.ok(!fs.existsSync(path.join(out, 'campfire-watch')), 'no forwarding page in the site, no short link');
});

test('short links: a game born on the games site gets a link straight to it (dailynoodle.co.uk/tv)', () => {
  // 10 Dec 2026: Noodle TV never had a page here, so there is no moved page to open. Its link goes to the game itself
  // and passes on a room code given either way (?j=ABCD or #j=ABCD).
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'sld-'));
  write(out);
  assert.deepStrictEqual(DIRECT.map(d => d.link), ['tv']);
  for (const d of DIRECT) {
    assert.ok(!TYPES[d.link], d.link + ' is not a puzzle type');
    assert.match(d.url, /^https:\/\/games\.dailynoodle\.co\.uk\/reports\/\d{4}-\d\d-\d\d-[a-z0-9-]+\.html$/);
    const html = fs.readFileSync(path.join(out, d.link, 'index.html'), 'utf8');
    assert.match(html, new RegExp(`og:url" content="https://dailynoodle.co.uk/${d.link}"`));
    assert.match(html, /<meta name="robots" content="noindex">/);
    assert.ok(html.includes(`<link rel="canonical" href="${d.url}">`));
    assert.ok(html.includes(`location.replace(${JSON.stringify(d.url)}+'?'+tag+location.hash)`), 'query and hash are passed on');
    assert.ok(html.includes(`<a href="${d.url}?via=share">`), 'a plain link for when scripts are off');
  }
  // What the page's own script does with the address it was opened at.
  const tag = q => (/(^|&)via=/.test(q) ? q : ('via=share' + (q ? '&' + q : '')));
  assert.strictEqual(tag(''), 'via=share');
  assert.strictEqual(tag('j=ABCD'), 'via=share&j=ABCD');
  assert.strictEqual(tag('via=tv&j=ABCD'), 'via=tv&j=ABCD');
});
