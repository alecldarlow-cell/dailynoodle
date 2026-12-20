// Small pieces: dates, the guide reader, the site client, and the facts copied from the site.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { TYPES, LINES, NAMES, isCalendarDate, longDate, PAGE_PATH } from '../src/types.js';
import { guideSection, decode } from '../src/guide.js';
import { createSite, FILES, SiteError } from '../src/site.js';
import { REPO, fakeFetch, siteFiles, TODAY } from './helpers.mjs';

const require = createRequire(import.meta.url);

test('GIVEN the site\'s house lines in tools/standfirst.js THEN the server uses them word for word', () => {
  const { TEXT, link } = require(path.join(REPO, 'tools', 'standfirst.js'));
  for (const t of TYPES) {
    if (t === 'link') assert.ok(link(3).startsWith(LINES.link), 'Link: the fixed part of the card line');
    else assert.equal(LINES[t], TEXT[t], t);
  }
});

test('GIVEN puzzles-today.json THEN the nine daily types match the site\'s daily set, in order', () => {
  // Tumbler, the site's tenth daily from 21 Dec 2026, isn't offered in chat until the frozen schemas are widened
  // (src/site.js leaves it out), so the site's set is the nine plus, from then, Tumbler at the end.
  const site = TODAY.items.map((i) => i.type);
  assert.deepEqual(site.filter((t) => t !== 'tumbler'), TYPES);
  for (const t of TYPES) assert.ok(NAMES[t]);
});

test('GIVEN dates THEN only real YYYY-MM-DD calendar days pass', () => {
  for (const ok of ['2026-11-28', '2028-02-29', '2026-01-01', '2026-12-31']) assert.ok(isCalendarDate(ok), ok);
  for (const bad of ['2026-02-29', '2026-02-30', '2026-04-31', '2026-13-01', '2026-11-28 ', '26-11-28', 'today', '', null, 20261128, '1999-12-31']) assert.ok(!isCalendarDate(bad), String(bad));
  assert.equal(longDate('2026-11-28'), 'Saturday 28 November 2026');
});

test('GIVEN page paths THEN only released report files pass', () => {
  for (const ok of ['reports/2026-11-28-logic-tally-0035.html', 'reports/2026-08-16-logic-sweep.html']) assert.ok(PAGE_PATH.test(ok));
  for (const bad of ['reports/../sw.js', '/reports/2026-11-28-x.html', 'https://evil.example/x.html', 'reports/2026-11-28-x.html?x=1', 'reports/x.html', 'dn-track.js']) assert.ok(!PAGE_PATH.test(bad), bad);
});

test('GIVEN the repo\'s how-to-play.html THEN every type has a readable section with rules and a tip', () => {
  const html = fs.readFileSync(path.join(REPO, 'how-to-play.html'), 'utf8');
  for (const t of TYPES) {
    const s = guideSection(html, t);
    assert.ok(s, t);
    assert.ok(s.blocks.length >= 4, t);
    assert.ok(s.blocks.some((b) => /^1\. /.test(b)), `${t} rules`);
    assert.ok(s.blocks.every((b) => !/[<>]/.test(b)), `${t} no markup`);
  }
  assert.equal(guideSection(html, 'tilt'), null, 'Lab types have no section');
});

test('GIVEN markup and entities THEN the guide reader keeps text only', () => {
  const html = '<section id="mini"><h2>Mini</h2><a class="guide-play" href="/mini">Play today’s Mini →</a><p>Fish &amp; chips &#8212; &#x2713;</p><script>alert(1)</script><ol><li><b>One</b></li><li>Two</li></ol><h3>Tip</h3><p>x</p><p class="guide-links"><a href="how-to-play/mini.html">More about Mini ›</a></p></section>';
  assert.deepEqual(guideSection(html, 'mini').blocks, ['Fish & chips — ✓', '1. One', '2. Two', 'Tip:', 'x']);
  assert.equal(decode('&nbsp;&unknown;'), ' &unknown;');
});

test('GIVEN the site client THEN it asks only for the three fixed public files with GET and no credentials', async () => {
  const f = fakeFetch();
  const site = createSite({ fetch: f });
  await site.today(); await site.feed(); await site.guide();
  assert.deepEqual(f.calls.map((c) => c.url), Object.values(FILES).map((p) => 'https://dailynoodle.co.uk' + p));
  for (const c of f.calls) {
    assert.equal(c.init.method, 'GET');
    assert.equal(c.init.credentials, 'omit');
    assert.equal(c.init.body, undefined);
    assert.equal(c.init.redirect, 'error');
    assert.ok(c.init.signal, 'has a timeout');
  }
});

test('GIVEN repeated calls THEN the client caches, and serves a stale copy if the site fails', async () => {
  let t = 0, fail = false;
  const base = fakeFetch();
  const f = async (u, i) => { if (fail) throw new TypeError('down'); return base(u, i); };
  const site = createSite({ fetch: f, now: () => t });
  await site.today(); await site.today();
  assert.equal(base.calls.length, 1, 'cached');
  t += 6 * 60e3; fail = true;
  assert.equal((await site.today()).today, TODAY.today, 'stale copy');
  const cold = createSite({ fetch: async () => { throw new TypeError('down'); } });
  await assert.rejects(cold.today(), SiteError);
});

test('GIVEN odd entries in the site files THEN they are dropped, never passed on', async () => {
  const files = { ...siteFiles(), '/puzzles-today.json': JSON.stringify({ today: '2026-11-28', items: [
    { type: 'mini', id: 'x', name: 'Mini 1', path: 'reports/2026-11-28-crossword-mini-0001.html' },
    { type: 'tilt', id: 'x', name: 'Tilt', path: 'reports/2026-11-28-logic-tilt-0001.html' },
    { type: 'doku', id: 'x', name: 'Doku', path: '../../etc/passwd' },
    { type: 'path', id: 'x', name: 'Path', path: 'https://evil.example/x.html' },
  ] }) };
  const today = await createSite({ fetch: fakeFetch({ files }) }).today();
  assert.deepEqual(today.items.map((i) => i.type), ['mini']);
});

test('GIVEN the site answers but the body fails or is huge THEN the client reports a site error (or serves its stale copy)', async () => {
  const broken = async () => new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('{"to')); c.error(new TypeError('terminated')); } }), { status: 200 });
  await assert.rejects(createSite({ fetch: broken }).today(), SiteError);
  const huge = async () => new Response('x', { status: 200, headers: { 'content-length': String(10 * 1024 * 1024) } });
  await assert.rejects(createSite({ fetch: huge }).today(), /unexpectedly large/);
  let t = 0, bad = false;
  const base = fakeFetch();
  const site = createSite({ fetch: (u, i) => (bad ? broken() : base(u, i)), now: () => t });
  await site.today(); t += 6 * 60e3; bad = true;
  assert.equal((await site.today()).today, TODAY.today, 'stale copy');
});
