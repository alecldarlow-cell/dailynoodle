// The player view in a real browser, inside a reference MCP Apps host (see harness.mjs).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startHost, openHost, playResult, listResult, chromium } from './harness.mjs';
import { TYPES } from '../../src/types.js';

let browser, host;
before(async () => { browser = await chromium().launch(); host = await startHost(); });
after(async () => { await browser?.close(); await host?.close(); });

// Hosts the view may reach (anything else is refused by the harness and must never be tried).
const ALLOWED = /^(https:\/\/dailynoodle\.co\.uk\/|https:\/\/fonts\.(googleapis|gstatic)\.com\/|http:\/\/127\.0\.0\.1:\d+\/|data:|about:)/;

function offHost(seen) { return seen.filter((u) => !ALLOWED.test(u)); }

async function puzzleReady(game, type) {
  // Every engine page has an element the engine fills in; wait until the engine has run.
  const sel = { tangle: '#playCard, #grid', borders: '#playCard, #home', reckon: '#playCard, #home' }[type] || '#dnPlay, .dn-start-card';
  await game.locator(sel).first().waitFor({ state: 'attached', timeout: 20000 });
}

// Two kinds of host: one that allows the declared baseUriDomains, and one that ignores it
// (base-uri 'self'), as Claude did on 28 Nov 2026: the page's <base> is refused there, so
// every address must already be a full one or the engine never loads.
const HOSTS = [
  { label: 'a host that allows the <base>', baseSelf: false },
  { label: "a host that refuses the <base> (base-uri 'self', like Claude)", baseSelf: true },
];
// The console line a refused <base> causes; expected, and harmless, on the second kind.
const BASE_REFUSED = /base URI|base-uri/i;

/** Nothing the frame asked for went to the chat's own host, apart from the view itself. */
function toHost(seen, origin) {
  return seen.filter((u) => u.startsWith(origin) && !/\/(host\.html|bridge\.js|view\.html)(\?|$)/.test(u.slice(origin.length)));
}

for (const kind of HOSTS) {
  for (const type of TYPES) {
    test(`GIVEN today's ${type} and ${kind.label} WHEN the host sends play_puzzle's result THEN the site's own player runs in the view, with no tracker and nothing off-site`, async () => {
      const result = await playResult(type);
      const { context, page, frame, game, seen, errors } = await openHost(browser, host, { result, args: { type }, baseSelf: kind.baseSelf });
      try {
        await puzzleReady(game, type);
        assert.equal(await frame.locator('#name').textContent(), result.structuredContent.name);
        // The page in the frame is the released page with only its data and engine scripts,
        // the engine's address written out in full.
        const scripts = await game.locator('script[src]').evaluateAll((s) => s.map((x) => x.getAttribute('src')));
        assert.ok(scripts.length >= 1 && scripts.every((s) => /^https:\/\/dailynoodle\.co\.uk\/engines\/[a-z]+\.js$/.test(s)), scripts.join(','));
        assert.ok(!scripts.some((s) => /dn-track/.test(s)));
        // Its styles loaded: the engine's own stylesheet is in effect, not the browser's default.
        assert.ok(await game.locator('body').evaluate(() => Array.prototype.some.call(document.styleSheets,
          (sh) => /\/engines\/[a-z]+\.css$/.test(sh.href || ''))), 'engine stylesheet loaded');
        assert.ok(await game.locator('body').evaluate(() => typeof window.DN_PUZZLE === 'object' && !!window.DN_PUZZLE.id));
        await page.waitForTimeout(800);
        assert.deepEqual(offHost(seen), [], 'nothing outside the site and its fonts');
        assert.deepEqual(toHost(seen, host.origin), [], 'no relative address fell back to the chat host');
        assert.ok(!seen.some((u) => /supabase|dn-track\.js|dn-board\.js|dn-sync\.js|dn-app\.js/.test(u)), 'no tracker, leagues, sync or app promo');
        assert.deepEqual(errors.filter((e) => !/favicon/.test(e) && !(kind.baseSelf && BASE_REFUSED.test(e))), []);
        const sizes = await page.evaluate(() => window.__log.sizes);
        assert.ok(sizes.length && sizes[sizes.length - 1] >= 700 && sizes[sizes.length - 1] <= 900, `size ${sizes}`);
      } finally { await context.close(); }
    });
  }
}

for (const kind of HOSTS) test(`GIVEN today's Tally and ${kind.label} WHEN it is solved in the view THEN the finish sheet shows, and its links open through the host, never inside the chat`, async () => {
  const result = await playResult('tally');
  const { context, page, frame, game, seen, errors } = await openHost(browser, host, { result, args: { type: 'tally' }, baseSelf: kind.baseSelf });
  try {
    await puzzleReady(game, 'tally');
    await game.locator('#dnPlay').click();
    const sol = await game.locator('body').evaluate(() => window.DN_PUZZLE.sol);
    for (let i = 0; i < sol.length; i++) {
      await game.locator('#grid .cell').nth(i).click();
      await page.keyboard.press(sol[i]);
    }
    const how = game.locator('.fin-how');
    await how.waitFor({ state: 'visible', timeout: 15000 });
    await how.click();
    await page.waitForFunction(() => window.__log.links.length > 0, null, { timeout: 5000 });
    assert.deepEqual(await page.evaluate(() => window.__log.links), ['https://dailynoodle.co.uk/how-to-play.html?via=finish#tally']);
    // The view and the puzzle are still where they were: nothing navigated.
    assert.equal(await game.locator('base').getAttribute('href'), 'https://dailynoodle.co.uk/reports/');
    assert.equal(await game.locator('#grid .cell').count(), sol.length);
    // The finish sheet's own requests (house and finish code, the day's list, the next
    // puzzle's icon) went to the site, never to the chat host.
    assert.ok(seen.includes('https://dailynoodle.co.uk/engines/finish.js'), 'finish.js from the site');
    assert.ok(seen.some((u) => u.startsWith('https://dailynoodle.co.uk/puzzles-today.json')), "the day's list from the site");
    assert.deepEqual(toHost(seen, host.origin), []);
    await frame.locator('#open').click();
    await page.waitForFunction(() => window.__log.links.length > 1);
    assert.equal((await page.evaluate(() => window.__log.links))[1], result.structuredContent.url);
    assert.deepEqual(offHost(seen), []);
    assert.ok(!seen.some((u) => /supabase/.test(u)));
    assert.deepEqual(errors.filter((e) => !(kind.baseSelf && BASE_REFUSED.test(e))), []);
  } finally { await context.close(); }
});

test("GIVEN today's Link in the view THEN its start card shows Play but not the site's back link or its always-zero counts", async () => {
  const result = await playResult('link');
  const { context, game } = await openHost(browser, host, { result, args: { type: 'link' } });
  try {
    await puzzleReady(game, 'link');
    await game.locator('#dnPlay').waitFor({ state: 'visible', timeout: 15000 });
    assert.equal(await game.locator('.dn-start-stats').count(), 1, 'the engine still drew them');
    assert.equal(await game.locator('.dn-start-stats').isVisible(), false);
    assert.equal(await game.locator('.dn-back-text').isVisible(), false);
  } finally { await context.close(); }
});

// The day's nine as a card (28 Nov 2026, Alec: "Why doesn't it use our images?").
test("GIVEN list_todays_puzzles' result THEN the view shows the nine with the site's own pictures, and Play opens the puzzle in the same view and back again", async () => {
  const result = await listResult();
  const { context, page, frame, game, seen, errors } = await openHost(browser, host, { result, serverTools: true });
  try {
    const rows = frame.locator('#list li');
    await rows.first().waitFor({ timeout: 15000 });
    assert.equal(await rows.count(), 9);
    assert.deepEqual(await frame.locator('#list .hl').allTextContents(), result.structuredContent.puzzles.map((p) => p.name));
    // As the app's Today: masthead with the day, a count, then the cards with the day and How to play.
    assert.equal(await frame.locator('#kick1').textContent(), 'Today');
    assert.match(await frame.locator('#kick2').textContent(), /^\w{3} \d{1,2} \w{3}$/);
    assert.equal(await frame.locator('#count').textContent(), '9 puzzles');
    assert.deepEqual(new Set(await frame.locator('#list .meta').allTextContents()), new Set(['Today']));
    assert.equal(await frame.locator('#list .guide').count(), 9);
    assert.equal(await frame.locator('#bar').isVisible(), false, 'the player bar (and Full screen) stays out of the card');
    // The site's own type: Archivo for the headlines, as in the app.
    assert.match(await frame.locator('#list .hl').first().evaluate((e) => getComputedStyle(e).fontFamily), /Archivo/);
    // How to play opens the guide (through the host) and doesn't open the puzzle.
    await frame.getByRole('link', { name: 'How to play Link' }).click();
    await page.waitForFunction(() => window.__log.links.length > 0, null, { timeout: 5000 });
    assert.deepEqual(await page.evaluate(() => window.__log.links), ['https://dailynoodle.co.uk/how-to-play.html?via=claude#link']);
    assert.deepEqual(await page.evaluate(() => window.__log.calls), []);
    const imgs = frame.locator('#list img');
    assert.deepEqual(await imgs.evaluateAll((a) => a.map((i) => i.getAttribute('src'))), TYPES.map((t) => `https://dailynoodle.co.uk/assets/${t}-thumb.svg`));
    await page.waitForFunction(() => {
      const v = document.getElementById('app').contentDocument;
      return v && Array.prototype.every.call(v.querySelectorAll('#list img'), (i) => i.complete && i.naturalWidth > 0);
    }, null, { timeout: 10000 });
    // Play on Tally: the host is asked to call play_puzzle (today's, so no date), and the view
    // turns into the player.
    await frame.getByRole('button', { name: /^Play Tally/ }).click();
    await game.locator('#dnPlay').waitFor({ state: 'visible', timeout: 20000 });
    assert.deepEqual(await page.evaluate(() => window.__log.calls), [{ name: 'play_puzzle', arguments: { type: 'tally' } }]);
    assert.match(await frame.locator('#name').textContent(), /^Tally \d+$/);
    assert.equal(await frame.locator('#bar').isVisible(), true);
    assert.equal(await frame.locator('#full').isVisible(), true, 'Full screen is back for the puzzle');
    assert.equal(await frame.locator('#today').isVisible(), false);
    // Back to the nine, and into the same puzzle again: it carries on where it was.
    await game.locator('#dnPlay').click();
    await frame.locator('#back').click();
    assert.equal(await frame.locator('#today').isVisible(), true);
    assert.equal(await frame.locator('#game').isVisible(), false);
    await frame.getByRole('button', { name: /^Play Tally/ }).click();
    await frame.locator('#game').waitFor({ state: 'visible', timeout: 15000 });
    assert.equal(await game.locator('#dnPlay').isVisible(), false, 'the started puzzle, not a fresh start card');
    assert.equal((await page.evaluate(() => window.__log.calls)).length, 2);
    await page.waitForTimeout(500);
    assert.deepEqual(offHost(seen), [], 'nothing outside the site and its fonts');
    assert.deepEqual(errors.filter((e) => !/favicon/.test(e)), []);
  } finally { await context.close(); }
});

test("GIVEN an earlier day's card and a host that can't call tools for the view THEN Play asks the chat in words, or else opens the page on the site", async () => {
  const today = (await listResult()).structuredContent.date;
  const yesterday = new Date(Date.parse(today + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10);
  const result = await listResult(yesterday);
  assert.equal(result._meta['daily-noodle/today'], false);
  const sweep = result.structuredContent.puzzles.find((p) => p.type === 'sweep');
  let { context, page, frame } = await openHost(browser, host, { result, message: true });
  try {
    await frame.locator('#list li').first().waitFor({ timeout: 15000 });
    assert.equal(await frame.locator('#kick1').textContent(), 'Archive');
    assert.notEqual(await frame.locator('#list .meta').first().textContent(), 'Today');
    await frame.getByRole('button', { name: /^Play Sweep/ }).click();
    await page.waitForFunction(() => window.__log.messages.length > 0, null, { timeout: 5000 });
    const msg = (await page.evaluate(() => window.__log.messages))[0];
    assert.equal(msg.role, 'user');
    assert.match(msg.content[0].text, new RegExp(`^Let's play the Daily Noodle ${sweep.name} from \\w+day \\d+ \\w+ \\d{4}\\.$`));
    assert.deepEqual(await page.evaluate(() => window.__log.calls), []);
  } finally { await context.close(); }
  ({ context, page, frame } = await openHost(browser, host, { result }));
  try {
    await frame.locator('#list li').first().waitFor({ timeout: 15000 });
    await frame.getByRole('button', { name: /^Play Sweep/ }).click();
    await page.waitForFunction(() => window.__log.links.length > 0, null, { timeout: 5000 });
    assert.deepEqual(await page.evaluate(() => window.__log.links), [sweep.url]);
  } finally { await context.close(); }
});

// The list says whether it's today's in the result's _meta and in structuredContent's `today` (kept, as live,
// 29 Nov 2026, #224). A host that passes neither on still gets the right card: the view works it out from the
// date, by the London calendar. So this result drops both, and keeps the rest of the real list.
test("GIVEN a list result with no _meta THEN the card still says Today for today's London date and Archive for an earlier one", async () => {
  const london = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const base = await listResult();
  const { today, ...rest } = base.structuredContent;
  for (const [date, kick] of [[london, 'Today'], ['2026-11-01', 'Archive']]) {
    const result = { content: base.content, structuredContent: { ...rest, date } };
    const { context, frame } = await openHost(browser, host, { result });
    try {
      await frame.locator('#list li').first().waitFor({ timeout: 15000 });
      assert.equal(await frame.locator('#kick1').textContent(), kick, date);
    } finally { await context.close(); }
  }
});

test('GIVEN a host that gives the view no storage (opaque origin) WHEN a puzzle opens THEN it still plays', async () => {
  const result = await playResult('mini');
  const { context, game, errors } = await openHost(browser, host, { result, args: { type: 'mini' }, sandbox: 'allow-scripts' });
  try {
    await puzzleReady(game, 'mini');
    await game.locator('#dnPlay').click();
    await game.locator('.cell, #grid *').first().waitFor({ timeout: 10000 });
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('GIVEN an error result WHEN the host sends it THEN the view shows the message and loads nothing', async () => {
  const result = { content: [{ type: 'text', text: "There's no Tally for Sunday 16 August 2026." }], isError: true };
  const { context, frame, seen } = await openHost(browser, host, { result });
  try {
    await frame.locator('#note.err').waitFor();
    assert.match(await frame.locator('#note').textContent(), /no Tally for Sunday 16 August 2026/);
    assert.equal(await frame.locator('#game').isHidden(), true);
    assert.ok(!seen.some((u) => u.startsWith('https://dailynoodle.co.uk/')));
  } finally { await context.close(); }
});

test('GIVEN a result naming a page off the site or outside reports/ THEN the view refuses it', async () => {
  for (const p of ['../dn-track.js', 'https://evil.example/x.html', 'reports/../sw.js', 'reports/2026-11-28-x.html?x=1']) {
    const result = { content: [{ type: 'text', text: 'x' }], structuredContent: { type: 'mini', name: 'Mini', date: '2026-11-28', path: p, url: 'x', guideUrl: 'x', embeddable: true } };
    const { context, frame, seen } = await openHost(browser, host, { result });
    try {
      await frame.locator('#note.err').waitFor();
      assert.ok(!seen.some((u) => u.startsWith('https://dailynoodle.co.uk/') || u.includes('evil')), p);
    } finally { await context.close(); }
  }
});

test('GIVEN an early website-only puzzle THEN the view offers the site instead of loading it', async () => {
  const result = await playResult('sweep', '2026-08-16');
  const { context, frame, page } = await openHost(browser, host, { result, args: { type: 'sweep', date: '2026-08-16' } });
  try {
    await frame.locator('#note a').waitFor();
    await frame.locator('#note a').click();
    await page.waitForFunction(() => window.__log.links.length > 0);
    assert.deepEqual(await page.evaluate(() => window.__log.links), ['https://dailynoodle.co.uk/reports/2026-08-16-logic-sweep.html?via=claude']);
  } finally { await context.close(); }
});

test('GIVEN the host is in dark mode WHEN the view opens THEN the view follows it, and Full screen asks the host', async () => {
  const result = await playResult('link');
  const { context, page, frame, game } = await openHost(browser, host, { result, args: { type: 'link' }, theme: 'dark', colorScheme: 'light' });
  try {
    await puzzleReady(game, 'link');
    assert.equal(await frame.locator('html').getAttribute('data-theme'), 'dark');
    const bg = await frame.locator('body').evaluate((b) => getComputedStyle(b).backgroundColor);
    assert.equal(bg, 'rgb(17, 19, 26)');
    await frame.locator('#full').click();
    await page.waitForFunction(() => window.__log.modes.length > 0);
    assert.deepEqual(await page.evaluate(() => window.__log.modes), ['fullscreen']);
    assert.equal(await frame.locator('#full').textContent(), 'Exit full screen');
  } finally { await context.close(); }
});

test('GIVEN slow images (the puzzle frame has not loaded) WHEN a link in the puzzle is tapped THEN it still goes to the host, and the frame never navigates', async () => {
  const result = await playResult('tally');
  const { context, page, game, seen } = await openHost(browser, host, { result, args: { type: 'tally' }, slow: { page: true, match: /__slow\.svg$/, ms: 8000 } });
  try {
    await game.locator('#dnPlay').waitFor({ timeout: 15000 });
    const link = game.locator('a.dn-back').first();
    await link.waitFor({ state: 'attached' });
    assert.notEqual(await game.locator('body').evaluate(() => document.readyState), 'complete', 'tapped before load');
    // While the page is still loading the house style keeps it covered, so a real tap can't land
    // yet; a scripted click has the same default action (navigate) and proves the guard is up.
    await link.evaluate((a) => a.click());
    await page.waitForFunction(() => window.__log.links.length > 0, null, { timeout: 5000 });
    assert.deepEqual(await page.evaluate(() => window.__log.links), ['https://dailynoodle.co.uk/puzzles.html?via=claude']);
    assert.equal(await game.locator('base').getAttribute('href'), 'https://dailynoodle.co.uk/reports/', 'still the puzzle');
    assert.ok(!seen.some((u) => u === 'https://dailynoodle.co.uk/puzzles.html'), 'the frame never fetched the link');
  } finally { await context.close(); }
});

test('GIVEN the puzzle frame WHEN its code tries to reach the view or the host bridge THEN it cannot', async () => {
  const result = await playResult('link');
  const { context, page, game } = await openHost(browser, host, { result, args: { type: 'link' } });
  try {
    await puzzleReady(game, 'link');
    const reach = await game.locator('body').evaluate(() => {
      let view = 'blocked'; try { view = String(window.parent.document.title); } catch (e) {}
      let top = 'blocked'; try { top = String(window.top.document.title); } catch (e) {}
      let store = 'none'; try { localStorage.setItem('k', 'v'); store = localStorage.getItem('k'); } catch (e) { store = 'threw'; }
      // A forged bridge message straight to the host must be ignored by the host.
      window.parent.parent.postMessage({ jsonrpc: '2.0', id: 99, method: 'ui/open-link', params: { url: 'https://dailynoodle.co.uk/forged' } }, '*');
      // And the view only opens site links.
      window.parent.postMessage({ dnPlayer: 'open', url: 'https://evil.example/x' }, '*');
      return { view, top, store, origin: window.origin };
    });
    assert.deepEqual(reach, { view: 'blocked', top: 'blocked', store: 'v', origin: 'null' });
    await page.waitForTimeout(500);
    assert.deepEqual(await page.evaluate(() => window.__log.links), []);
  } finally { await context.close(); }
});

test('GIVEN a host without openLinks WHEN the view starts THEN nothing is sent before the handshake', async () => {
  const result = await playResult('path');
  const { context, page, game } = await openHost(browser, host, { result, args: { type: 'path' }, openLinks: false });
  try {
    await puzzleReady(game, 'path');
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => window.__log.early || 0), 0, 'no size-changed before initialize');
  } finally { await context.close(); }
});
