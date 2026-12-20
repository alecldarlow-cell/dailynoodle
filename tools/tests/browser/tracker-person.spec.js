'use strict';
// A person first (#258, 20 Dec 2026, Alec's option 2). Crawlers that hid themselves walked the
// Archive and puzzle pages on 3-4 and 14 Dec: one page_view each, almost never a page_exit, and
// every load counted as a new reader. dn-track.js now holds every event, page_view first, until the
// page shows a person: a tap, key, wheel or touch ('act'), 2 s on screen ('time'), or the page hidden
// or left after it was on screen ('exit'). Inside the app it sends at once ('app').
const { test, expect, H } = require('../browser/support');

const ABOUT = 'https://dailynoodle.co.uk/about.html';
const of = (events, ev) => events.filter(e => e.ev === ev);

async function phone(browser, { hidden = false, app = false } = {}) {
  const events = [];
  const ctx = await H.newPhone(browser, { events });
  if (app) await ctx.addInitScript(() => { window.__DN_APP = 2; });
  // Opened in the background (a tab opened behind, or a page rendered off screen).
  if (hidden) await ctx.addInitScript(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
  });
  return { ctx, p: await ctx.newPage(), events };
}
const show = p => p.evaluate(() => {
  Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
});
const hide = p => p.evaluate(() => {
  Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
});

test('TRACK-PERSON-01: GIVEN a page on screen that nobody touches WHEN under 2 s pass THEN nothing is sent, and at 2 s the page_view goes, marked time', async ({ browser }) => {
  const { ctx, p, events } = await phone(browser);
  await p.goto(ABOUT);
  await p.waitForTimeout(1200);
  expect(events, 'nothing sent while no person has shown up').toEqual([]);
  await expect.poll(() => of(events, 'page_view').length, { timeout: 5000 }).toBe(1);
  expect(of(events, 'page_view')[0].x.seen).toBe('time');
  await ctx.close();
});

test('TRACK-PERSON-02: GIVEN a page just opened WHEN the reader taps it THEN the page_view goes at once, marked act, ahead of an event made before the tap', async ({ browser }) => {
  const { ctx, p, events } = await phone(browser);
  await p.goto(ABOUT);
  await p.evaluate(() => window.digi.track('card_click', { to: 'puzzles.html', pos: 1 }));
  await p.waitForTimeout(300);
  expect(events, 'an event before any person waits too').toEqual([]);
  await p.locator('main').tap({ position: { x: 10, y: 10 } });
  await expect.poll(() => events.length, { timeout: 1500 }).toBe(2);
  expect(events.map(e => e.ev), 'page_view first').toEqual(['page_view', 'card_click']);
  expect(events[0].x.seen).toBe('act');
  expect(events[1].x.pv).toBe(events[0].x.pv);
  await ctx.close();
});

test('TRACK-PERSON-03: GIVEN a page left after 1 s with nothing touched THEN the page_view, marked exit, goes with its page_exit', async ({ browser }) => {
  const { ctx, p, events } = await phone(browser);
  await p.goto(ABOUT);
  await p.waitForTimeout(1000);
  await hide(p);
  await expect.poll(() => events.length, { timeout: 1500 }).toBe(2);
  expect(events.map(e => e.ev)).toEqual(['page_view', 'page_exit']);
  expect(events[0].x.seen).toBe('exit');
  expect(events[1].x.pv).toBe(events[0].x.pv);
  await ctx.close();
});

test('TRACK-PERSON-04: GIVEN a page opened in the background WHEN it is closed unseen THEN nothing is sent', async ({ browser }) => {
  const { ctx, p, events } = await phone(browser, { hidden: true });
  await p.goto(ABOUT);
  await p.waitForTimeout(2500);
  await p.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await p.waitForTimeout(500);
  expect(events, 'never on screen, never counted').toEqual([]);
  await ctx.close();
});

test('TRACK-PERSON-05: GIVEN a page opened in the background WHEN it comes on screen THEN the 2 s start only then', async ({ browser }) => {
  const { ctx, p, events } = await phone(browser, { hidden: true });
  await p.goto(ABOUT);
  await p.waitForTimeout(2500);
  expect(events, 'off screen time does not count').toEqual([]);
  await show(p);
  await p.waitForTimeout(1000);
  expect(events, 'one second on screen is not enough').toEqual([]);
  await expect.poll(() => of(events, 'page_view').length, { timeout: 4000 }).toBe(1);
  expect(of(events, 'page_view')[0].x.seen).toBe('time');
  await ctx.close();
});

test('TRACK-PERSON-06: GIVEN the page runs inside the app THEN the page_view goes at once, marked app', async ({ browser }) => {
  const { ctx, p, events } = await phone(browser, { app: true });
  await p.goto(ABOUT);
  await expect.poll(() => of(events, 'page_view').length, { timeout: 1500 }).toBe(1);
  expect(of(events, 'page_view')[0].x).toMatchObject({ seen: 'app', inst: 2 });
  await ctx.close();
});
