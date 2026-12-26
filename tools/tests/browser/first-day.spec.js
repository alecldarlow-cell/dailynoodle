'use strict';
/* FIRST-DAY (engines/finish.js, 28 Nov 2026; SITE.md › First day: the Mini next): on a browser's first day
   (every finished result is from today), while today's Mini isn't done, the finish sheet says how many
   puzzles there are a day, points Play more at the Mini and adds "See all N ›". Not after an earlier day's
   result, not once the Mini is done, not in the app's web view. */
const { test, expect, H } = require('./support');
const play = require('../play');

const TIME = '2026-10-18T14:30:00+01:00';
const SITE = 'https://dailynoodle.co.uk/';
const PATH = 'reports/2026-10-18-logic-path-0092.html', MINI = 'reports/2026-10-18-crossword-mini-0099.html';

async function phone(browser, { earlier = false, app = false } = {}) {
  const events = [];
  const ctx = await H.newPhone(browser, { events });
  if (earlier) await ctx.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1');
    localStorage.setItem('digi-sweep-v1', JSON.stringify({ v: 1, done: { 'DP·SWEEP·2026-10-17': { o: 'win', s: 80, b: 7, d: '2026-10-17' } } }));
  });
  if (app) await ctx.addInitScript(() => { window.__DN_APP = 2; });
  const p = await ctx.newPage();
  p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
  await p.clock.install({ time: new Date(TIME) });
  return { ctx, p, events };
}
async function finish(P, file, drive) {
  await P.p.goto(SITE + file); await H.wait(P.p, 800);
  await play.start(P.p);
  await drive(P.p);
  await expect(P.p.locator('.fin-box.fin-open .fin-next')).toBeVisible();
  await expect(P.p.locator('.fin-next-main')).not.toHaveText('Today’s puzzles');
  await H.wait(P.p, 300);
}
const note = P => P.p.locator('.fin-box.fin-open .fin-first');
const sent = async (P, re) => { await H.wait(P.p, 1500); return P.events.filter(e => re.test(e.ev)).map(e => { const { pv, ...x } = e.x; return [e.ev, x]; }); };

test.describe('FIRST-DAY', () => {
  test.setTimeout(90000);

  test('FIRST-DAY-01: GIVEN a first visit WHEN a Path is finished THEN the sheet points at today\'s Mini, says how many a day, and offers See all', async ({ browser }) => {
    const P = await phone(browser);
    try {
      await finish(P, PATH, p => play.path(p));
      await expect(note(P).locator('h2')).toHaveText(/^There are [789] new puzzles every day$/);
      await expect(note(P).locator('p')).toHaveText('All free, fresh every morning. Try the Mini next: a 5×5 crossword that takes about a minute.');
      const row = P.p.locator('.fin-box.fin-open .fin-next');
      await expect(row.locator('.fin-next-main')).toHaveText('Play Mini 99');
      await expect(row).toHaveAttribute('href', '../' + MINI);
      const all = P.p.locator('.fin-box.fin-open .fin-first-all');
      await expect(all).toHaveText(/^See all [789] ›$/);
      await expect(all).toHaveAttribute('href', '../puzzles.html');
      // the note, Play more and See all sit together, in that order, after the league line
      const order = await P.p.locator('#dnFin > *').evaluateAll(es => es.map(e => e.className.split(' ')[0]));
      const i = order.indexOf('fin-first');
      expect(order.slice(i, i + 3)).toEqual(['fin-first', 'fin-next', 'fin-first-all']);
      expect(order.indexOf('fin-board-slot')).toBeLessThan(i);
      expect(await P.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await H.tap(P.p, all);
      await P.p.waitForURL(/puzzles\.html/);
      expect(await sent(P, /^first_next_/)).toEqual([['first_next_view', { type: 'path' }], ['first_next_tap', { act: 'all' }]]);
      expect(P.p.errs).toEqual([]);
    } finally { await P.ctx.close(); }
  });

  test('FIRST-DAY-02: GIVEN a result from an earlier day WHEN a Path is finished THEN no note, and Play more is the usual next puzzle', async ({ browser }) => {
    const P = await phone(browser, { earlier: true });
    try {
      await finish(P, PATH, p => play.path(p));
      await expect(note(P)).toHaveCount(0);
      await expect(P.p.locator('.fin-first-all')).toHaveCount(0);
      await expect(P.p.locator('.fin-next-main')).not.toHaveText(/^Play Mini /);
      expect(P.p.errs).toEqual([]);
    } finally { await P.ctx.close(); }
  });

  test('FIRST-DAY-03: GIVEN a first day with today\'s Mini done WHEN a Path is finished THEN no note', async ({ browser }) => {
    const P = await phone(browser);
    try {
      await finish(P, MINI, p => play.grid(p));
      await expect(note(P)).toHaveCount(0);   // the Mini's own sheet: the Mini is done
      await finish(P, PATH, p => play.path(p));
      await expect(note(P)).toHaveCount(0);
      await expect(P.p.locator('.fin-next-main')).not.toHaveText(/^Play Mini /);
      expect(P.p.errs).toEqual([]);
    } finally { await P.ctx.close(); }
  });

  test('FIRST-DAY-04: GIVEN the app\'s web view WHEN a first Path is finished THEN no note', async ({ browser }) => {
    const P = await phone(browser, { app: true });
    try {
      await finish(P, PATH, p => play.path(p));
      await expect(note(P)).toHaveCount(0);
    } finally { await P.ctx.close(); }
  });
});
