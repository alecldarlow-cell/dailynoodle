#!/usr/bin/env node
// Listing screenshots: the player view in the reference host (test/browser/harness.mjs), each
// cropped to the app, 2x scale (1440 px wide), written to toolchain/in-chat-app/screenshots/.
// The puzzles are today's (or yesterday's) released pages from this repo's own files.
import fs from 'node:fs';
import path from 'node:path';
import { startHost, openHost, playResult, chromium } from '../test/browser/harness.mjs';
import { REPO } from '../test/helpers.mjs';

const OUT = path.join(REPO, 'toolchain', 'in-chat-app', 'screenshots');

async function start(game, type) {
  const btn = game.locator(['tangle', 'borders', 'reckon'].includes(type) ? '#playCard' : '#dnPlay');
  await btn.click();
  await game.locator('body').evaluate(() => new Promise((r) => setTimeout(r, 900)));
}

const SHOTS = [
  {
    file: '01-tally.png', type: 'tally', theme: 'light',
    prompt: "Give me today's Daily Noodle Tally",
    async play(game, page) {
      await start(game, 'tally');
      const sol = await game.locator('body').evaluate(() => window.DN_PUZZLE.sol);
      for (const i of [0, 1, 2, 4, 5, 8]) { await game.locator('#grid .cell').nth(i).click(); await page.keyboard.press(sol[i]); }
      await game.locator('#grid .cell').nth(9).click();
    },
  },
  {
    file: '02-link.png', type: 'link', theme: 'light',
    prompt: "Let's play the Daily Noodle Link",
    async play(game) {
      await start(game, 'link');
      const tiles = game.locator('#board .tile');
      await tiles.nth(1).click(); await tiles.nth(6).click();
    },
  },
  {
    file: '03-borders.png', type: 'borders', theme: 'dark',
    prompt: "Open today's Borders from the Daily Noodle",
    async play(game) { await start(game, 'borders'); },
  },
  {
    file: '04-sweep.png', type: 'sweep', theme: 'light',
    prompt: 'I fancy a Daily Noodle Sweep',
    async play(game) {
      await start(game, 'sweep');
      const P = await game.locator('body').evaluate(() => window.DN_PUZZLE);
      await game.locator('#grid .cell').nth((P.start[0] - 1) * 6 + (P.start[1] - 1)).click();
      await game.locator('body').evaluate(() => new Promise((r) => setTimeout(r, 1200)));
    },
  },
  {
    file: '05-mini.png', type: 'mini', theme: 'dark', yesterday: true,
    prompt: "Play yesterday's Daily Noodle Mini",
    async play(game) { await start(game, 'mini'); },
  },
];

const browser = await chromium().launch();
const host = await startHost();
fs.mkdirSync(OUT, { recursive: true });
const yesterday = (() => { const d = new Date(JSON.parse(fs.readFileSync(path.join(REPO, 'puzzles-today.json'), 'utf8')).today + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); })();
try {
  for (const s of SHOTS) {
    const date = s.yesterday ? yesterday : undefined;
    const result = await playResult(s.type, date);
    const { context, page, game } = await openHost(browser, host, { result, args: date ? { type: s.type, date } : { type: s.type }, theme: s.theme, width: 720, scale: 2 });
    await game.locator('#dnPlay, #playCard').first().waitFor({ timeout: 20000 });
    await page.waitForTimeout(800);
    await s.play(game, page);
    await page.waitForTimeout(700);
    const file = path.join(OUT, s.file);
    await page.locator('#wrap').screenshot({ path: file });
    console.log(`${path.relative(REPO, file)}  ← "${s.prompt}"`);
    await context.close();
  }
} finally {
  await browser.close();
  await host.close();
}
