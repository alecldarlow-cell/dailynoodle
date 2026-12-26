'use strict';
// Content security policy on account.html, board.html and admin.html (5 Dec 2026, security
// review): tools/csp.js writes the tag; these check it is current and says what it should.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), crypto = require('node:crypto');
const CSP = require('../../csp');

const ROOT = path.join(__dirname, '../../..');
const tagOf = html => (/<meta http-equiv="Content-Security-Policy" content="([^"]*)">/.exec(html) || [])[1];
const parts = policy => Object.fromEntries(policy.split('; ').map(d => { const [k, ...v] = d.split(' '); return [k, v]; }));

test('CSP-01: GIVEN the three session pages WHEN checked THEN each carries an up-to-date policy before its first script', () => {
  assert.deepEqual(CSP.run({ root: ROOT, check: true }), []);
  for (const file of Object.keys(CSP.PAGES)) {
    const html = fs.readFileSync(path.join(ROOT, file), 'utf8');
    assert.ok(tagOf(html), file + ' has the tag');
    assert.ok(html.indexOf('Content-Security-Policy') < html.search(/<script\b/i), file + ': the tag comes before any script');
  }
});

test('CSP-02: GIVEN a page\'s policy WHEN read THEN scripts are this site, the pinned CDN and the page\'s own inline scripts by hash; nothing else', () => {
  for (const [file, cfg] of Object.entries(CSP.PAGES)) {
    const html = fs.readFileSync(path.join(ROOT, file), 'utf8'), p = parts(tagOf(html));
    const inline = CSP.inlineScripts(html);
    assert.ok(inline.length >= 1, file + ' has inline script to cover');
    const want = inline.map(s => "'sha256-" + crypto.createHash('sha256').update(s, 'utf8').digest('base64') + "'");
    assert.deepEqual(p['script-src'], ["'self'", 'https://cdn.jsdelivr.net', ...new Set(want)]);
    for (const d of Object.values(p)) for (const bad of ["'unsafe-eval'", '*', 'https:', 'http:']) assert.ok(!d.includes(bad), file + ' never allows ' + bad);
    assert.ok(!p['script-src'].includes("'unsafe-inline'") && !p['default-src'].includes("'unsafe-inline'"));
    assert.deepEqual(p['connect-src'], ["'self'", ...cfg.connect.join(' ').split(' ')]);
    assert.deepEqual([p['object-src'], p['frame-src'], p['base-uri'], p['form-action']], [["'none'"], ["'none'"], ["'self'"], ["'self'"]]);
  }
  assert.ok(!CSP.PAGES['board.html'].connect.join(' ').includes('github'), 'only admin may reach GitHub');
});

test('CSP-03: GIVEN an inline script is edited WHEN checked THEN the page is reported stale, and writing again fixes it once', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'csp-'));
  try {
    for (const f of Object.keys(CSP.PAGES)) fs.copyFileSync(path.join(ROOT, f), path.join(dir, f));
    const p = path.join(dir, 'board.html');
    fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace('</script>', '\n/* edited */</script>'));
    assert.deepEqual(CSP.run({ root: dir, check: true }), ['board.html']);
    assert.deepEqual(CSP.run({ root: dir }), []);
    assert.deepEqual(CSP.run({ root: dir, check: true }), []);
    const once = fs.readFileSync(p, 'utf8');
    CSP.run({ root: dir });
    assert.equal(fs.readFileSync(p, 'utf8'), once, 'writing twice changes nothing');
    assert.equal(once.match(/Content-Security-Policy/g).length, 1);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('CSP-04: GIVEN markup WHEN inline scripts are listed THEN data blocks and scripts with a src are left out', () => {
  const html = '<meta charset="UTF-8">\n<script type="application/ld+json">{"a":1}</script><script src="x.js"></script><script>one()</script><script type="module">two()</script>';
  assert.deepEqual(CSP.inlineScripts(html), ['one()', 'two()']);
  assert.throws(() => CSP.withTag('<script>x</script><meta charset="UTF-8">', { connect: [] }), /before <meta charset>/);
  assert.throws(() => CSP.withTag('<p>no head</p>', { connect: [] }), /no <meta charset>/);
});
