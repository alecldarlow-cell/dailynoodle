'use strict';
// Test browsers must never reach the live database (20 Oct 2026).
// From 19 to 20 Oct every CI run sent page_exit events from played-through test
// puzzles to the real Supabase: the tracker's last keepalive request, made as a
// test closed its page, escaped the routes that answer Supabase calls. Two locks
// now (tools/tests/harness.js): Chromium can't resolve *.supabase.co, and pages
// from newPhone() address Supabase as *.supabase.invalid, which no browser can
// resolve. The morning site check also watches the live data for exit-only bursts.
const { test, expect } = require('../browser/support');
const H = require('../harness');

test('ISOLATION-01: pages from the harness address Supabase only by a name that cannot resolve', async ({ phone }) => {
  const seen = [];   // one { host, via } for each Supabase request the browser reports
  phone.ctx.on('request', r => {
    const u = new URL(r.url());
    if (!/supabase/.test(u.hostname)) return;
    seen.push({ host: u.hostname, via: u.searchParams.get('via') || (u.pathname.endsWith('/rpc/log_events') ? 'tracker' : 'other') });
  });
  await phone.p.goto('https://dailynoodle.co.uk/puzzles.html');
  // From 20 Dec 2026 the tracker sends nothing until the page shows a person (#258), so touch
  // the page as a reader would: the tracker's own request (the keepalive fetch that leaked in
  // October) is checked along with the rest. Before, its page_view went at load, unasked.
  await H.tap(phone.p, phone.p.locator('h1').first());
  // Each other way a page can call Supabase, tagged so a failure names the one that went unseen,
  // with what the page itself got back (in WebKit the Request object was once refused unsent).
  const inPage = await phone.p.evaluate(async () => {
    const u = 'https://gnehttjheoyutrfsvslq.supabase.co/rest/v1/rpc/log_events?via=', got = {};
    const note = (k, call) => call.then(r => { got[k] = 'answered ' + r.status; }, e => { got[k] = 'failed: ' + e; });
    await note('keepalive', fetch(u + 'keepalive', { method: 'POST', keepalive: true, body: '{"batch":[]}' }));
    await note('request', fetch(new Request(u + 'request', { method: 'POST', body: '{}' })));
    got.beacon = navigator.sendBeacon ? (navigator.sendBeacon(u + 'beacon', '{}') ? 'queued' : 'refused') : 'no sendBeacon';
    return got;
  });
  const want = ['tracker', 'keepalive', 'request', 'beacon'];
  await expect.configure({ soft: true }).poll(() => want.filter(v => !seen.some(s => s.via === v)),
    { message: 'Supabase calls the browser never reported as requests (in the page: ' + JSON.stringify(inPage) + ')', timeout: 5000 }).toEqual([]);
  expect(seen.filter(s => !s.host.endsWith('.supabase.invalid')), 'requests to a live Supabase name').toEqual([]);
});

test('ISOLATION-02: every Chromium the tests launch refuses the live database', async () => {
  const cfg = require('../../../playwright.config.js');
  expect(JSON.stringify(cfg.use.launchOptions.args)).toContain('MAP *.supabase.co ~NOTFOUND');
  expect(require('fs').readFileSync(require.resolve('../harness'), 'utf8')).toMatch(/o\.args\.push\(NO_LIVE_DB\)/);
});
