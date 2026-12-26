'use strict';
/* LEAGUE-OFFER (dn-board.js, 28 Nov 2026; SITE.md › League offer): a player in no league with results on
   3+ different days sees a "Start a league" card on a fresh finish sheet, in place of the small
   "Start a league with friends ›" line. 3–6 days: "Play with your family?"; 7+: "<N> days of puzzles…".
   Asked once, then once more 30+ days later; never after Start or Join, never on a reopened result,
   never in the app's web view, never for a league member. Not now puts the small line back. */
const { test, expect, H } = require('./support');
const play = require('../play');

const TIME = '2026-10-18T14:30:00+01:00', NOW = Date.parse(TIME), DAY_MS = 864e5;
const MINI = 'reports/2026-10-18-crossword-mini-0099.html';
const SITE = 'https://dailynoodle.co.uk/';
/* earlier finished Sweeps on `n` days before 18 Oct (saves carry their ISO dates) */
function sweeps(n) {
  const done = {};
  for (let i = 1; i <= n; i++) {
    const d = new Date(Date.UTC(2026, 9, 18 - i)).toISOString().slice(0, 10);
    done['DP·SWEEP·' + d] = { o: 'win', s: 80, b: 7, d };
  }
  return { v: 1, done };
}
async function phone(browser, { days = 2, offer = null, board = null, app = false } = {}) {
  const events = [];
  const ctx = await H.newPhone(browser, { events });
  await ctx.addInitScript(([s, o, b]) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('digi-sweep-v1', JSON.stringify(s));
    if (o) localStorage.setItem('noodle-leagueoffer-v1', JSON.stringify(o));
    if (b) localStorage.setItem('noodle-board-v1', JSON.stringify(b));
  }, [sweeps(days), offer, board]);
  if (app) await ctx.addInitScript(() => { window.__DN_APP = 2; });
  const p = await ctx.newPage();
  p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
  await p.clock.install({ time: new Date(TIME) });
  return { ctx, p, events };
}
/* finish today's Mini through its real controls (a fresh finish: the tracker fires dn:puzzle_end) */
async function finishMini(P) {
  await P.p.goto(SITE + MINI); await H.wait(P.p, 800);
  await play.start(P.p);
  await play.grid(P.p);
  await expect(P.p.locator('#winModal.on')).toHaveCount(1);
  await expect(P.p.locator('.fin-box.fin-open .fin-board-slot .nn-board-wrap')).toHaveCount(1);
  await H.wait(P.p, 400);
}
const card = P => P.p.locator('.fin-board-slot .nn-offer');
const small = P => P.p.locator('.fin-board-slot .nn-board-link');
const state = P => P.p.evaluate(() => JSON.parse(localStorage.getItem('noodle-leagueoffer-v1') || 'null'));
const sent = async (P, re) => { await H.wait(P.p, 1500); return P.events.filter(e => re.test(e.ev)).map(e => { const { pv, ...x } = e.x; return [e.ev, x]; }); };   // pv is the tracker's page-view id

test.describe('LEAGUE-OFFER', () => {
  test.setTimeout(90000);

  test('LEAGUE-OFFER-01: GIVEN results on 2 days, no league WHEN a fresh finish THEN no card, the small line stays', async ({ browser }) => {
    const P = await phone(browser, { days: 1 });   // 17 Oct + today = 2 days
    try {
      await finishMini(P);
      await expect(card(P)).toHaveCount(0);
      await expect(small(P)).toBeVisible();
      await expect(small(P)).toHaveText(/^Start a league with friends›$/);
      expect(await state(P)).toBeNull();
      expect(P.p.errs).toEqual([]);
    } finally { await P.ctx.close(); }
  });

  test('LEAGUE-OFFER-02: GIVEN 3 days, no league WHEN a fresh finish THEN the card asks once; Not now puts the small line back', async ({ browser }) => {
    const P = await phone(browser, { days: 2 });   // 16, 17 Oct + today = 3 days
    try {
      await finishMini(P);
      await expect(card(P)).toBeVisible();
      await expect(card(P).locator('h2')).toHaveText('Play with your family?');
      await expect(card(P).locator('p')).toContainText('No sign-up, just a nickname.');
      await expect(small(P)).toBeHidden();
      await expect(card(P).getByRole('link', { name: 'Start a league' })).toHaveAttribute('href', '../board.html?from=offer&go=start');
      await expect(card(P).getByRole('link', { name: /Join instead/ })).toHaveAttribute('href', '../board.html?from=offer&go=code');
      expect(await P.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const s = await state(P);
      expect(s.a).toHaveLength(1); expect(s.a[0]).toBeGreaterThanOrEqual(NOW); expect(s.t).toBeUndefined();
      await H.tap(P.p, card(P).getByRole('button', { name: 'Not now' }));
      await expect(card(P)).toHaveCount(0);
      await expect(small(P)).toBeVisible();
      expect(await sent(P, /^league_offer_/)).toEqual([
        ['league_offer_view', { days: '3-6', n: 1 }], ['league_offer_dismiss', { days: '3-6', n: 1 }]]);
      expect(P.p.errs).toEqual([]);
    } finally { await P.ctx.close(); }
  });

  test('LEAGUE-OFFER-03: GIVEN 8 days played WHEN a fresh finish THEN the card names the days and says past results come too', async ({ browser }) => {
    const P = await phone(browser, { days: 7 });
    try {
      await finishMini(P);
      await expect(card(P).locator('h2')).toHaveText('8 days of puzzles. Bring your people in?');
      await expect(card(P).locator('p')).toContainText('Your past results go on the board too.');
      await H.tap(P.p, card(P).getByRole('link', { name: 'Start a league' }));
      await P.p.waitForURL(/board\.html\?from=offer&go=start/);
      expect((await state(P)).t).toBeGreaterThan(0);
      await expect(P.p.locator('#f h2')).toHaveText('Start a league');
      await expect(P.p.locator('input[name="lname"]')).toBeVisible();
      expect(await sent(P, /^league_offer_tap$/)).toEqual([['league_offer_tap', { act: 'start', days: '7+', n: 1 }]]);
      expect(P.p.errs).toEqual([]);
    } finally { await P.ctx.close(); }
  });

  test('LEAGUE-OFFER-04: GIVEN one ask 31 days ago THEN it asks a second time; GIVEN asked 10 days ago, twice, or tapped THEN never', async ({ browser }) => {
    const cases = [
      [{ a: [NOW - 31 * DAY_MS] }, 1],
      [{ a: [NOW - 10 * DAY_MS] }, 0],
      [{ a: [NOW - 90 * DAY_MS, NOW - 40 * DAY_MS] }, 0],
      [{ a: [NOW - 40 * DAY_MS], t: NOW - 40 * DAY_MS }, 0],
    ];
    for (const [offer, want] of cases) {
      const P = await phone(browser, { days: 3, offer });
      try {
        await finishMini(P);
        await expect(card(P), JSON.stringify(offer)).toHaveCount(want);
        if (want) { expect((await state(P)).a).toHaveLength(2); await expect(small(P)).toBeHidden(); }
        else await expect(small(P)).toBeVisible();
      } finally { await P.ctx.close(); }
    }
  });

  test('LEAGUE-OFFER-05: GIVEN a reopened finished puzzle, the app\'s web view or a league member THEN no card', async ({ browser }) => {
    // reopened: today's Mini already finished in the saves, so the sheet opens without a fresh finish
    const R = await phone(browser, { days: 3 });
    try {
      await finishMini(R);
      await R.p.evaluate(() => localStorage.removeItem('noodle-leagueoffer-v1'));
      await R.p.reload(); await H.wait(R.p, 1500);
      await expect(R.p.locator('.fin-box.fin-open')).toBeVisible();
      await expect(card(R)).toHaveCount(0);
    } finally { await R.ctx.close(); }
    const A = await phone(browser, { days: 3, app: true });
    try { await finishMini(A); await expect(card(A)).toHaveCount(0); } finally { await A.ctx.close(); }
    const M = await phone(browser, { days: 3, board: { pid: '00000000-0000-4000-8000-000000000001',
      leagues: [{ code: 'ABCD2345', name: 'Testers', nick: 'Ada' }], cur: 'ABCD2345', fill: { n: 99, aids: [] } } });
    try {
      await finishMini(M);
      await expect(card(M)).toHaveCount(0);
      await expect(small(M)).toHaveText(/Testers/);
    } finally { await M.ctx.close(); }
  });

  test('LEAGUE-OFFER-06: GIVEN board.html?go=start or go=code WHEN it opens THEN the Start or Join form shows', async ({ browser }) => {
    const P = await phone(browser, { days: 3 });
    try {
      await P.p.goto(SITE + 'board.html?from=offer&go=start'); await H.wait(P.p, 1500);
      await expect(P.p.locator('#f h2')).toHaveText('Start a league');
      await H.tap(P.p, P.p.locator('#f [data-go="back"]'));
      await expect(P.p.locator('[data-go="start"]').first()).toBeVisible();
      await P.p.goto(SITE + 'board.html?from=offer&go=code'); await H.wait(P.p, 1500);
      await expect(P.p.locator('#f h2')).toHaveText('Join a league');
      expect(P.p.errs).toEqual([]);
    } finally { await P.ctx.close(); }
  });
});
