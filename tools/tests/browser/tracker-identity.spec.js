'use strict';
// The tracker's reader id when the browser won't keep localStorage (#222, 2 Dec 2026).
// A phone with storage blocked (Safari with all cookies blocked, a sandboxed frame) got a
// new reader and session on every event, so one page load showed up as two to five "new
// readers", most of them sending only page_exit. Live data, 28 Nov 2026 23:13-23:27 UTC:
// nine exit-only readers, each sharing its page load (pv) with a page_view sent under
// another reader id. The morning check counts exit-only readers to catch test leaks, so
// these looked like one.
const { test, expect, H } = require('../browser/support');

const ABOUT = 'https://dailynoodle.co.uk/about.html';
const PUZZLES = 'https://dailynoodle.co.uk/puzzles.html';

async function phoneWith(browser, { blocked }) {
  const events = [];
  const ctx = await H.newPhone(browser, { events });
  // As Safari with all cookies blocked: reaching localStorage at all throws.
  if (blocked) await ctx.addInitScript(() => {
    const no = () => { throw new DOMException('The operation is insecure.', 'SecurityError'); };
    Object.defineProperty(window, 'localStorage', { get: no, configurable: true });
  });
  return { ctx, p: await ctx.newPage(), events };
}

// The reader switches to another app and back, as on a phone: the page is hidden, then shown.
async function awayAndBack(p) {
  await p.evaluate(() => {
    const vis = v => Object.defineProperty(document, 'visibilityState', { value: v, configurable: true });
    vis('hidden'); document.dispatchEvent(new Event('visibilitychange'));
    vis('visible'); document.dispatchEvent(new Event('visibilitychange'));
  });
}

const of = (events, ev) => events.filter(e => e.ev === ev);

test('TRACK-ID-01: with storage blocked, every event of a page load is one reader and one session', async ({ browser }) => {
  const { ctx, p, events } = await phoneWith(browser, { blocked: true });
  await p.goto(ABOUT);
  expect(await p.evaluate(() => { try { void window.localStorage; return 'open'; } catch (e) { return 'blocked'; } })).toBe('blocked');
  await expect.poll(() => of(events, 'page_view').length).toBe(1);
  // Two visits away, more than a second of reading apart, so each sends its own page_exit.
  await p.waitForTimeout(1200);
  await awayAndBack(p);
  await p.waitForTimeout(1200);
  await awayAndBack(p);
  await expect.poll(() => of(events, 'page_exit').length).toBe(2);

  const [view] = of(events, 'page_view');
  expect(view.x.new, 'a browser that keeps nothing is a new reader').toBe(true);
  expect([...new Set(events.map(e => e.x.pv))], 'one page load').toEqual([view.x.pv]);
  expect([...new Set(events.map(e => e.a))], 'readers sent for one page load').toEqual([view.a]);
  expect([...new Set(events.map(e => e.s))], 'sessions sent for one page load').toEqual([view.s]);
  expect(view.a).toMatch(/^[0-9a-f-]{36}$/);
  await ctx.close();
});

test('TRACK-ID-02: where storage works, the stored reader carries across page loads as before', async ({ browser }) => {
  const { ctx, p, events } = await phoneWith(browser, { blocked: false });
  await p.goto(ABOUT);
  await expect.poll(() => of(events, 'page_view').length).toBe(1);
  await p.waitForTimeout(1200);
  await awayAndBack(p);
  await expect.poll(() => of(events, 'page_exit').length).toBe(1);
  await p.goto(PUZZLES);
  await expect.poll(() => of(events, 'page_view').length).toBe(2);

  const stored = await p.evaluate(() => localStorage.getItem('digi.aid'));
  const [first, second] = of(events, 'page_view');
  expect(stored).toMatch(/^[0-9a-f-]{36}$/);
  expect([...new Set(events.map(e => e.a))], 'one stored reader').toEqual([stored]);
  expect(first.x.new).toBe(true);
  expect(second.x.new, 'the second page knows this reader').toBe(false);
  expect(second.s, 'the same visit').toBe(first.s);
  await ctx.close();
});
