'use strict';
// IndexNow (tools/indexnow.js, .github/workflows/indexnow.yml; SITE.md › IndexNow). No test here
// touches the network: run() is given a fake fetch.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { spawnSync } = require('node:child_process');
const IN = require('../../indexnow');
const ROOT = path.resolve(__dirname, '../../..');
const O = 'https://dailynoodle.co.uk';

const tmp = t => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'indexnow-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const xml = list => '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  list.map(([loc, lastmod]) => '  <url><loc>' + loc.replace(/&/g, '&amp;') + '</loc>' + (lastmod ? '<lastmod>' + lastmod + '</lastmod>' : '') + '</url>').join('\n') + '\n</urlset>\n';
const HUBS = [O + '/', O + '/how-to-play.html', O + '/how-to-play/mini.html', O + '/about.html'];

// A fake site: pages by address (query strings ignored, as GitHub Pages does), and a record of posts.
function fakeSite({ day, reports, pages = {}, status = {}, post = 202, down = false, key = IN.KEY }) {
  const sitemap = xml([[O + '/', day], ...HUBS.slice(1).map(l => [l]), ...reports]);
  const posts = [], gets = [];
  const reply = (code, body) => ({ status: code, ok: code >= 200 && code < 300, text: async () => body });
  const fetch = async (url, opts = {}) => {
    if (down) throw new Error('getaddrinfo ENOTFOUND');
    if (opts.method === 'POST') { posts.push({ url, opts, body: JSON.parse(opts.body) }); return reply(post, post === 403 ? 'Key not valid' : ''); }
    const bare = url.replace(/\?.*$/, '');
    gets.push(url);
    if (status[bare]) return reply(status[bare], 'error page');
    if (bare === O + '/sitemap.xml') return reply(200, sitemap);
    if (bare === IN.KEY_LOCATION) return key == null ? reply(404, '') : reply(200, key);
    if (HUBS.includes(bare)) return reply(200, pages[bare] || 'hub ' + bare + ' on ' + day);
    return reply(404, '');
  };
  return { fetch, posts, gets };
}
const quiet = { log: () => {}, warn: () => {} };
const archive = Array.from({ length: 40 }, (_, i) => [O + `/reports/2026-10-${String(i % 28 + 1).padStart(2, '0')}-logic-path-${String(i).padStart(4, '0')}.html`, `2026-10-${String(i % 28 + 1).padStart(2, '0')}`]);
const day = d => [[O + `/reports/${d}-crossword-mini-0001.html`, d], [O + `/reports/${d}-logic-doku-0001.html`, d]];

test('INDEXNOW-01: a 32-hex key, its file at the site root, and the post IndexNow expects', () => {
  assert.match(IN.KEY, /^[0-9a-f]{32}$/);
  assert.equal(IN.KEY_FILE, IN.KEY + '.txt');
  assert.equal(IN.KEY_LOCATION, O + '/' + IN.KEY + '.txt', 'at the root, so it covers every address on the host');
  assert.equal(IN.ENDPOINT, 'https://api.indexnow.org/indexnow');
  assert.deepEqual(IN.payload([O + '/a']), { host: 'dailynoodle.co.uk', key: IN.KEY, keyLocation: IN.KEY_LOCATION, urlList: [O + '/a'] });
});

test('INDEXNOW-02: reads the sitemap tools/sitemap.js writes, lastmod or none', t => {
  const site = tmp(t);
  fs.mkdirSync(path.join(site, 'reports'));
  fs.writeFileSync(path.join(site, 'reports/a&b.html'), 'x');
  fs.writeFileSync(path.join(site, 'how-to-play.html'), '<title>How to play</title>');
  fs.writeFileSync(path.join(site, 'feed.json'), JSON.stringify({ today: '2026-11-28', items: [{ path: 'reports/a&b.html', date: '2026-11-27' }] }));
  require('../../sitemap').write(site);
  assert.deepEqual(IN.parseSitemap(fs.readFileSync(path.join(site, 'sitemap.xml'), 'utf8')), [
    { loc: O + '/', lastmod: '2026-11-28' },
    { loc: O + '/how-to-play.html', lastmod: '' },
    { loc: O + '/reports/a&b.html', lastmod: '2026-11-27' },
  ]);
  assert.deepEqual(IN.parseSitemap('<html>Not found</html>'), []);
  assert.deepEqual(IN.parseSitemap(''), []);
});

test('INDEXNOW-03: with no earlier run, only the day\'s pages and the hubs, never the archive', () => {
  const entries = IN.parseSitemap(xml([[O + '/', '2026-11-28'], ...HUBS.slice(1).map(l => [l]), ...archive, ...day('2026-11-28')]));
  const next = IN.snapshot(entries, {}, null);
  assert.equal(next.today, '2026-11-28');
  const urls = IN.changedUrls(null, next, {});
  assert.deepEqual(urls, [...HUBS, ...day('2026-11-28').map(([l]) => l)]);
  assert.deepEqual(IN.changedUrls({ v: 0, urls: {} }, next, {}), urls, 'an old state format counts as no earlier run');
});

test('INDEXNOW-04: afterwards, only new or corrected puzzles and changed hubs', () => {
  const before = [[O + '/', '2026-11-27'], ...HUBS.slice(1).map(l => [l]), ...archive, ...day('2026-11-27')];
  const h1 = Object.fromEntries(HUBS.map(l => [l, 'h1-' + l]));
  const prev = IN.snapshot(IN.parseSitemap(xml(before)), h1, null, '2026-11-27T01:00:00Z');
  // Next night: two new puzzles, one correction, the home page and one guide changed, About unread.
  const corrected = [archive[3][0], '2026-11-28'];
  const after = [[O + '/', '2026-11-28'], ...HUBS.slice(1).map(l => [l]), ...archive.map(e => e[0] === corrected[0] ? corrected : e).slice(0, -1), ...day('2026-11-27'), ...day('2026-11-28'),
    ['https://example.com/reports/x.html', '2026-11-28']];
  const hashes = { ...h1, [O + '/']: 'h2', [O + '/how-to-play/mini.html']: 'h2' };
  delete hashes[O + '/about.html'];
  const next = IN.snapshot(IN.parseSitemap(xml(after)), hashes, prev);
  assert.deepEqual(IN.changedUrls(prev, next, hashes), [O + '/', O + '/how-to-play/mini.html', corrected[0], ...day('2026-11-28').map(([l]) => l)]);
  assert.equal(next.hashes[O + '/about.html'], 'h1-' + O + '/about.html', 'an unread page keeps its last hash');
  assert.ok(!('https://example.com/reports/x.html' in next.urls), 'other hosts are never kept or sent');
  // Nothing changed: nothing to send.
  assert.deepEqual(IN.changedUrls(next, next, hashes), []);
  // A new page in the sitemap (no earlier hash) is sent.
  const withNew = IN.snapshot(IN.parseSitemap(xml([...after, [O + '/new-page.html']])), { ...hashes, [O + '/new-page.html']: 'n' }, next);
  assert.deepEqual(IN.changedUrls(next, withNew, { ...hashes, [O + '/new-page.html']: 'n' }), [O + '/new-page.html']);
});

test('INDEXNOW-05: never more than IndexNow takes in one post, and no repeats', () => {
  const many = Array.from({ length: IN.MAX_URLS + 50 }, (_, i) => [O + `/reports/2026-11-28-x-${i}.html`, '2026-11-28']);
  const next = IN.snapshot(IN.parseSitemap(xml([[O + '/', '2026-11-28'], ...many, ...many.slice(0, 5)])), {}, null);
  const urls = IN.changedUrls({ v: IN.STATE_VERSION, at: 'x', urls: {}, hashes: {} }, next, {});
  assert.equal(urls.length, IN.MAX_URLS);
  assert.equal(new Set(urls).size, urls.length);
});

test('INDEXNOW-06: a run sends the list, saves its view once accepted, and the next run sends only what is new', async t => {
  const state = path.join(tmp(t), 'state', 'state.json');
  const night1 = fakeSite({ day: '2026-11-28', reports: [...archive, ...day('2026-11-28')] });
  const r1 = await IN.run({ state, send: true, fetch: night1.fetch, ...quiet });
  assert.equal(r1.sent, true); assert.equal(r1.status, 202); assert.equal(r1.saved, true);
  assert.equal(night1.posts.length, 1);
  const post = night1.posts[0];
  assert.equal(post.url, IN.ENDPOINT);
  assert.match(post.opts.headers['Content-Type'], /^application\/json/);
  assert.deepEqual(post.body, IN.payload([...HUBS, ...day('2026-11-28').map(([l]) => l)]));
  assert.ok(night1.gets.every(u => /[?&]indexnow=\d+$/.test(u)), 'every read goes past the CDN copy');
  assert.ok(night1.gets.some(u => u.startsWith(IN.KEY_LOCATION)), 'checks the key file is live before posting');

  const again = fakeSite({ day: '2026-11-28', reports: [...archive, ...day('2026-11-28')] });
  const r2 = await IN.run({ state, send: true, fetch: again.fetch, ...quiet });
  assert.equal(again.posts.length, 0, 'a second release on the same day with nothing new sends nothing');
  assert.equal(r2.saved, true);

  const night2 = fakeSite({ day: '2026-11-29', reports: [...archive, ...day('2026-11-28'), ...day('2026-11-29')], pages: { [O + '/about.html']: 'hub ' + O + '/about.html on 2026-11-28' } });
  await IN.run({ state, send: true, fetch: night2.fetch, ...quiet });
  assert.deepEqual(night2.posts[0].body.urlList, [O + '/', O + '/how-to-play.html', O + '/how-to-play/mini.html', ...day('2026-11-29').map(([l]) => l)],
    'the new day\'s puzzles and the hubs whose pages changed; About, unchanged, is not sent');
});

test('INDEXNOW-07: never throws, never posts on a problem, and keeps the last view so the next run sends again', async t => {
  const dir = tmp(t), state = path.join(dir, 'state.json');
  const site = { day: '2026-11-28', reports: [...archive, ...day('2026-11-28')] };
  const warnings = [];
  const opts = extra => ({ state, send: true, log: () => {}, warn: m => warnings.push(m), ...extra });
  const cases = [
    ['network down', fakeSite({ ...site, down: true }), /ENOTFOUND/, 0],
    ['sitemap unreadable', fakeSite({ ...site, status: { [O + '/sitemap.xml']: 500 } }), /sitemap \(HTTP 500\)/, 0],
    ['key file not live', fakeSite({ ...site, key: null }), /key file .* is not live \(HTTP 404\)/, 0],
    ['key file wrong', fakeSite({ ...site, key: 'something else' }), /is not live/, 0],
    ['key refused', fakeSite({ ...site, post: 403 }), /answered 403: Key not valid/, 1],
    ['rate limited', fakeSite({ ...site, post: 429 }), /answered 429/, 1],
    ['server error', fakeSite({ ...site, post: 500 }), /answered 500/, 1],
  ];
  for (const [name, fake, warning, posts] of cases) {
    warnings.length = 0;
    const r = await IN.run(opts({ fetch: fake.fetch }));
    assert.equal(r.sent, false, name); assert.equal(r.saved, false, name);
    assert.equal(fake.posts.length, posts, name);
    assert.match(warnings.join('\n'), warning, name);
    assert.ok(!fs.existsSync(state), name + ': nothing saved, so the next run sends the same list');
  }
  // A dry run (no --send) reads and lists, but neither posts nor saves.
  const dry = fakeSite(site);
  const r = await IN.run({ state, fetch: dry.fetch, ...quiet });
  assert.equal(dry.posts.length, 0); assert.ok(r.urls.length > 0); assert.ok(!fs.existsSync(state));
  // A sitemap that suddenly lists under half the addresses (a bad read) is not trusted.
  fs.writeFileSync(state, JSON.stringify(IN.snapshot(IN.parseSitemap(xml([[O + '/', '2026-11-27'], ...archive])), {}, null)));
  const shrunk = fakeSite({ day: '2026-11-28', reports: archive.slice(0, 5) });
  warnings.length = 0;
  const s = await IN.run(opts({ fetch: shrunk.fetch }));
  assert.equal(s.sent, false); assert.equal(shrunk.posts.length, 0); assert.match(warnings.join('\n'), /under half/);
  // The command line always exits 0, even with no network at all (fetch is stubbed before it loads).
  const stub = path.join(dir, 'offline.cjs');
  fs.writeFileSync(stub, 'globalThis.fetch = async () => { throw new Error("offline for the test"); };\n');
  const cli = spawnSync(process.execPath, ['--require', stub, path.join(ROOT, 'tools/indexnow.js'), '--state', path.join(dir, 'cli.json'), '--send'], { encoding: 'utf8', env: { ...process.env, GITHUB_ACTIONS: 'true' } });
  assert.equal(cli.status, 0, cli.stdout + cli.stderr);
  assert.match(cli.stdout, /^::warning::IndexNow: offline for the test; nothing sent/m, 'a warning annotation in the Actions log');
  assert.ok(!fs.existsSync(path.join(dir, 'cli.json')));
});

test('INDEXNOW-08: the built site carries the key file at its root, outside the sitemap', t => {
  const dir = tmp(t);
  fs.mkdirSync(path.join(dir, 'reports'));
  for (const file of ['puzzles.html', 'games.html']) fs.writeFileSync(path.join(dir, file), '<html><head></head><body><ul id="feed"></ul><p id="count"></p></body></html>');
  fs.writeFileSync(path.join(dir, 'index.html'), '<html><head><title>Puzzles</title></head><body><h1>Puzzles</h1></body></html>');
  fs.writeFileSync(path.join(dir, 'reports/2026-10-19-science-crispr.html'), '<html><head><title>CRISPR</title><meta name="dn:date" content="2026-10-19"><meta name="dn:kind" content="report"><meta name="dn:headline" content="CRISPR"><meta name="dn:topic" content="Science"><meta name="dn:standfirst" content="An example."><meta name="dn:read" content="~3 min"></head><body><h1>CRISPR</h1></body></html>');
  const env = { ...process.env, DN_TEST_TIME: '2026-10-19T12:00:00Z', NODE_OPTIONS: '--require ' + path.join(ROOT, 'tools/tests/fixtures/clock.cjs'), DN_HELD_OUT: path.join(dir, 'held.txt') };
  for (const [tool, args] of [['build-feed.js', []], ['build-site.js', ['held.txt', '_site']]]) {
    const r = spawnSync(process.execPath, [path.join(ROOT, 'tools', tool), ...args], { cwd: dir, encoding: 'utf8', env });
    assert.equal(r.status, 0, tool + '\n' + r.stdout + r.stderr);
  }
  assert.equal(fs.readFileSync(path.join(dir, '_site', IN.KEY_FILE), 'utf8'), IN.KEY, 'the file holds the key and nothing else');
  assert.doesNotMatch(fs.readFileSync(path.join(dir, '_site/sitemap.xml'), 'utf8'), /\.txt/);
});

test('INDEXNOW-09: the ping is its own workflow, after a successful Build feed, and can never hold up a deploy', () => {
  const wf = fs.readFileSync(path.join(ROOT, '.github/workflows/indexnow.yml'), 'utf8');
  const deploy = fs.readFileSync(path.join(ROOT, '.github/workflows/build-feed.yml'), 'utf8');
  const name = deploy.match(/^name:\s*(.+)$/m)[1].trim();
  assert.match(wf, new RegExp('workflow_run:\\s*\\n\\s*workflows:\\s*\\[' + name + '\\]\\s*\\n\\s*types:\\s*\\[completed\\]'), 'starts when "' + name + '" completes');
  assert.match(wf, /types:\s*\[completed\]\s*\n\s*branches:\s*\[main\]/, 'only for releases from main');
  assert.match(wf, /if: github\.event_name == 'workflow_dispatch' \|\| github\.event\.workflow_run\.conclusion == 'success'/, 'only after a successful release');
  assert.match(wf, /continue-on-error: true/);
  assert.ok(Number(wf.match(/timeout-minutes:\s*(\d+)/)[1]) <= 10, 'a short timeout');
  assert.match(wf, /^permissions:\s*\n\s*contents: read\s*$/m, 'read-only token');
  assert.match(wf, /node tools\/indexnow\.js --state \.indexnow\/state\.json --send/);
  assert.doesNotMatch(deploy, /indexnow/i, 'the deploy workflow does not know about IndexNow');
});

test('INDEXNOW-10: a corrupt saved view counts as a first run; an unreadable hub is not sent and keeps its hash; a failed save after a post is only a warning', async t => {
  const dir = tmp(t), state = path.join(dir, 'state.json');
  const site = { day: '2026-11-28', reports: [...archive, ...day('2026-11-28')] };
  fs.writeFileSync(state, '{ not json');
  const first = fakeSite(site);
  const r1 = await IN.run({ state, send: true, fetch: first.fetch, ...quiet });
  assert.equal(r1.sent, true);
  assert.deepEqual(first.posts[0].body.urlList, [...HUBS, ...day('2026-11-28').map(([l]) => l)]);
  const aboutHash = JSON.parse(fs.readFileSync(state, 'utf8')).hashes[O + '/about.html'];
  assert.match(aboutHash, /^[0-9a-f]{64}$/);
  // Next day About can't be read: it is not sent, and its last hash is kept for the run after.
  const next = fakeSite({ day: '2026-11-29', reports: [...site.reports, ...day('2026-11-29')], status: { [O + '/about.html']: 503 } });
  await IN.run({ state, send: true, fetch: next.fetch, ...quiet });
  assert.ok(!next.posts[0].body.urlList.includes(O + '/about.html'));
  assert.equal(JSON.parse(fs.readFileSync(state, 'utf8')).hashes[O + '/about.html'], aboutHash);
  // The post went through but the view can't be written (its folder is a file): sent, with a warning.
  const blocked = path.join(dir, 'a-file');
  fs.writeFileSync(blocked, 'x');
  const warnings = [];
  const r3 = await IN.run({ state: path.join(blocked, 'state.json'), send: true, fetch: fakeSite(site).fetch, log: () => {}, warn: m => warnings.push(m) });
  assert.equal(r3.sent, true); assert.equal(r3.status, 202); assert.equal(r3.saved, false);
  assert.match(warnings.join('\n'), /sent, but this run's view was not saved/);
});
