/* ---------------------------------------------------------------------------
   Browser tests for the puzzle players. Plays real puzzles through their real
   controls with jittered taps, then checks what players and the tracker see.

     node tools/tests/run.js                 # everything
     node tools/tests/run.js finish:tangle   # tests whose name contains the text
     node tools/tests/run.js --shard=1/3      # first balanced scenario group
     node tools/tests/run.js --shard=2/3      # second group (also run 3/3)

   Fixtures are the 18-19 Oct 2026 puzzles, played on a fake clock set to
   those days, so the tests mean the same thing whenever they run.
--------------------------------------------------------------------------- */
'use strict';
const { launch, newPhone, open, tap, wait, engineOf } = require('./harness');
const play = require('./play');
/* DN_BROWSER=webkit runs the same cases in WebKit presenting as an iPhone (see harness.js).
   A check WebKit can't do in Playwright is skipped by name with its reason, never passed;
   a check that fails because of a real WebKit bug in the site is listed in KNOWN with the bug. */
let skipped = 0, known = 0;
const skip = (m, why) => { skipped++; console.log('  skip', m, '—', why); };
const chromiumOnly = (b, m, why) => { if (engineOf(b) === 'chromium') return false; skip(m, why); return true; };
const KNOWN = {   // { [engine]: { [check message prefix]: 'site bug: …' } }
  webkit: {
    // Tangle and Borders build the line with Intl weekday+day+month; Safari's Intl writes "Sunday 18 October",
    // Chromium "Sunday, 18 October". Cosmetic: iPhone readers see a different date line from Android readers.
    'tangle: home date line': 'site bug (cosmetic): Tangle home date line has no comma after the weekday in Safari (engines/tangle.js longDate, Intl en-GB)',
    'borders: home date line': 'site bug (cosmetic): Borders home date line has no comma after the weekday in Safari (engines/borders.js longDate, Intl en-GB)',
  },
};
const F = {
  mini: '2026-10-18-crossword-mini-0099.html', mini2: '2026-10-19-crossword-mini-0100.html', doku: '2026-10-18-logic-doku-0097.html',
  sweep: '2026-10-18-logic-sweep.html', path: '2026-10-18-logic-path-0092.html', path2: '2026-10-19-logic-path-0093.html',
  link: '2026-10-18-word-link-0071.html', tangle: '2026-10-18-word-tangle-0012.html', borders: '2026-10-18-geo-borders-0014.html',
  reckon: '2026-10-20-quiz-reckon-0001.html', reckon2: '2026-10-21-quiz-reckon-0002.html',
  tally: '2026-11-03-logic-tally-0010.html',
};
const TALLY_DAY = '2026-11-03T12:00:00Z';   // a page that already carries the tracker line the publish step adds
const RECKON_DAY = '2026-10-20T14:30:00Z', RECKON_DAY2 = '2026-10-21T14:30:00Z';   // Reckon's first two days (15:30 BST)
let pass = 0, fail = 0;
const ENGINE_NOW = process.env.DN_BROWSER || 'chromium';
const ok = (c, m) => {
  if (c) { pass++; console.log('  ok  ', m); return; }
  const k = Object.entries(KNOWN[ENGINE_NOW] || {}).find(([pre]) => m.startsWith(pre));
  if (k) { known++; console.log('  KNOWN', m, '—', k[1]); } else { fail++; console.log('  FAIL', m); }
};
const text = (p, sel) => p.locator(sel).first().textContent().then(t => (t || '').trim()).catch(() => '');
const ends = ev => ev.filter(e => e.ev === 'puzzle_end');
const honest = s => (s.verdict === 'mine') === (s.truth === 'mine');   // Hint's verdict on the square it marks matches the real board
const nbHas = (i, j) => i !== j && Math.abs(Math.floor(i / 6) - Math.floor(j / 6)) <= 1 && Math.abs(i % 6 - j % 6) <= 1;
const ls = (p, k) => p.evaluate(k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, k);

/* ---- what every finish sheet must do, whatever the type ---- */
async function sheetChecks(p, ev, { type, boxId = 'winModal', ids, shareRe, endCheck }) {
  const s = await p.evaluate(({ boxId, ids }) => {
    const box = document.getElementById(boxId), fin = document.getElementById('dnFin');
    const legacyShown = box ? [...box.children].filter(c => c !== fin && getComputedStyle(c).display !== 'none').length : -1;
    return {
      open: !!box && box.classList.contains('fin-open'), on: !!box && box.classList.contains('on'),
      inBox: !!fin && box.contains(fin), legacyShown,
      ids: ids.map(id => [id, document.querySelectorAll('#' + id).length, box && box.contains(document.getElementById(id))]),
      share: (document.querySelector('.fin-share-text') || {}).textContent || '',
      next: (document.querySelector('.fin-next-main') || {}).textContent || '', nextSub: (document.querySelector('.fin-next-sub') || {}).textContent || '',
      nextHref: (document.querySelector('.fin-next') || {}).getAttribute && document.querySelector('.fin-next').getAttribute('href'),
      clock: (document.querySelector('.fin-clock') || {}).textContent || '',
      board: !!document.querySelector('.fin-board-slot .nn-board-link'),
      order: [...document.querySelectorAll('#dnFin > *')].map(e => [...e.classList].find(c => /^fin-(result|recap|share|save|board-slot|next|foot|keep|top)$/.test(c)) || e.className).filter(c => !/^fin-(top|keep|save|foot)$/.test(c)),
      solved: (document.getElementById('dnFin') || { getAttribute: () => '' }).getAttribute('data-solved'),
      scrollW: document.documentElement.scrollWidth, vw: innerWidth,
    };
  }, { boxId, ids });
  ok(s.open && s.inBox, `${type}: finish sheet is open inside the tracker's box`);
  ok(s.legacyShown === 0, `${type}: the old result layout is hidden (${s.legacyShown} visible)`);
  for (const [id, n, inBox] of s.ids) ok(n === 1 && inBox, `${type}: #${id} exists once, inside the box`);
  ok(shareRe.test(s.share), `${type}: share line "${s.share}"`);
  // The harness serves the list for the page's fake London date, just as a
  // successful daily build would. Yesterday's real file is not today's list.
  const day = await p.evaluate(() => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()));
  // AF-019 (29 Oct 2026): "Play Borders 24" with "6 of 8 done today" under it; footer "New Mini in 3h 38m"
  ok(/^Play \w+ \d+$/.test(s.next) && /^\d of [789] done today$/.test(s.nextSub) && (s.nextHref || '').startsWith('../reports/' + day + '-'), `${type}: next row "${s.next}" (${s.nextSub}) → ${s.nextHref}`);
  ok(/^New \w+ in (\d+h )?\d+m$/.test(s.clock), `${type}: countdown "${s.clock}"`);
  ok(s.board, `${type}: the league line sits in the sheet`);
  ok(s.order[0] === 'fin-result' && s.order.indexOf('fin-share') < s.order.indexOf('fin-board-slot') && s.order.indexOf('fin-board-slot') < s.order.indexOf('fin-next'),
    `${type}: result, share, league line, play more, in that order (${s.order.join(' > ')})`);
  ok(s.solved === 'no' ? s.order.indexOf('fin-recap') === 1 : s.order.indexOf('fin-recap') < 0 || s.order.indexOf('fin-recap') > s.order.indexOf('fin-next'),
    `${type}: the answer is first only when the round wasn't solved (solved: ${s.solved}; ${s.order.join(' > ')})`);
  ok(s.scrollW <= s.vw, `${type}: no sideways scroll (${s.scrollW} > ${s.vw})`);
  ok(ends(ev).length === 1, `${type}: tracker logged exactly one puzzle_end`);
  if (endCheck) endCheck(ends(ev)[0] && ends(ev)[0].x, s);
  return s;
}
/* `invite` is the shared message's second line (#285, 4 Dec 2026): "Can you beat me?" after solving today's puzzle,
   "Have a go:" after losing today's round, '' on an archive puzzle or after help */
async function shareClipboard(p, ctx, type, invite) {
  const engine = engineOf(p);
  if (engine === 'chromium') await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://dailynoodle.co.uk' });
  else {
    // WebKit has a share sheet whenever it has navigator.share; this case is the no-share-sheet path, so take it away.
    await p.evaluate(() => { try { delete Navigator.prototype.share; } catch (e) {} try { Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }); } catch (e) {} });
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://dailynoodle.co.uk' }).catch(e => console.log('  note  ', engine, 'refuses clipboard permissions:', e.message.split('\n')[0]));
  }
  const line = await text(p, '.fin-share-text'), url = 'dailynoodle.co.uk/' + type, want = line + (invite ? '\n' + invite : '') + '\n' + url;
  ok(!line.includes(invite || '\n'), `${type}: the sheet's line is the result alone ("${line}")`);
  ok(await text(p, '.fin-share-url') === url, `${type}: the short link shows under the line`);
  await tap(p, p.locator('.fin-share-btn')); await p.waitForTimeout(200);
  const got = await p.evaluate(() => navigator.clipboard.readText()).catch(e => ({ err: String(e && e.message || e) }));
  if (engine !== 'chromium' && got && got.err) skip(`${type}: Share copies the line and the short link when there is no share sheet`, `${engine} in Playwright won't let a page read the clipboard back (${got.err.slice(0, 80)}); the Copied label below still proves the copy succeeded`);
  else ok(got === want, `${type}: Share copies the line and the short link when there is no share sheet`);
  ok(await text(p, '.fin-share-label') === 'Copied' && await text(p, '.fin-live') === 'Copied', `${type}: button says Copied, and so does the screen-reader line`);
  await wait(p, 2500);
  ok(await text(p, '.fin-share-label') === 'Share result', `${type}: button goes back to Share result`);
}
async function shareNative(browser, file, driver, type, invite, { time } = {}) {
  const events = [];
  const ctx = await newPhone(browser, { events });
  await ctx.addInitScript(() => { window.__shared = []; navigator.share = d => { window.__shared.push(d.text); return Promise.resolve(); }; });
  const { p } = await open(browser, file, time ? { ctx, time } : { ctx });
  await driver(p);
  const want = await text(p, '.fin-share-text') + (invite ? '\n' + invite : '') + '\ndailynoodle.co.uk/' + type;
  await tap(p, p.locator('.fin-share-btn')); await p.waitForTimeout(200);
  const got = await p.evaluate(() => window.__shared);
  ok(got.length === 1 && got[0] === want, `${type}: on a phone, Share opens the share sheet with the line and the short link`);
  await p.evaluate(() => { try { window.digi.flush(); } catch (e) {} }); await p.waitForTimeout(400);
  const sh = events.filter(e => e.ev === 'share_click' || e.ev === 'share_done');
  ok(sh.some(e => e.ev === 'share_click' && e.x.method === 'native' && e.x.type === type) && sh.some(e => e.ev === 'share_done' && e.x.type === type),
    `${type}: the share is recorded (share_click and share_done)`);
  await ctx.close();
}
async function reopen(p, ev, type, boxId = 'winModal') {
  await p.reload(); await wait(p, 1500);
  const s = await p.evaluate(boxId => { const b = document.getElementById(boxId); return { open: b.classList.contains('fin-open'), on: b.classList.contains('on') }; }, boxId);
  ok(s.open && !s.on, `${type}: reopening shows the sheet without the tracker's "on"`);
  ok(ends(ev).length === 1, `${type}: reopening logs no second puzzle_end`);
  ok(!!(await p.locator('.fin-board-slot .nn-board-link').count()), `${type}: board link on reopen too`);
}

/* ---- the house chrome: slim bar, start card, dark mode (Mini, Doku, Sweep, Path, Link) ---- */
async function houseChecks(b, type, file, firstTap, driver) {
  const ev = []; const { ctx, p } = await open(b, file, { events: ev });
  const s = await p.evaluate(() => {
    const bar = document.querySelector('.dn-bar'), card = document.querySelector('.dn-start'), hdr = document.querySelector('.app>header');
    return { bar: !!bar, timer: !!bar && bar.contains(document.getElementById('timer')), pid: !!bar && bar.contains(document.getElementById('pid')),
      hdrHidden: !hdr || getComputedStyle(hdr).display === 'none', card: !!card && !card.hidden && getComputedStyle(card).display !== 'none',
      title: (document.querySelector('.dn-start-title') || {}).textContent, date: (document.querySelector('.dn-start-date') || {}).textContent,
      font: getComputedStyle(document.body).fontFamily, scrollW: document.documentElement.scrollWidth, vw: innerWidth,
      flame: getComputedStyle(document.querySelector('.dn-streak')).display };
  });
  ok(s.bar && s.timer && s.pid && s.hdrHidden, `${type}: slim bar holds the number and the clock; old masthead hidden`);
  ok(s.card && /^No\. \d+, Sunday 18 October$/.test(s.date || ''), `${type}: start card up before play ("${s.title}", "${s.date}")`);
  ok(/^Archivo/.test(s.font), `${type}: Archivo for the interface`);
  ok(s.flame === 'none', `${type}: no flame while the streak is 0`);
  ok(s.scrollW <= s.vw, `${type}: no sideways scroll on the start card`);
  await tap(p, p.locator('#dnPlay')); await wait(p, 600);
  const starts = () => ev.filter(e => e.ev === 'puzzle_start').length;
  const flush = async () => { await p.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('pagehide')); }); await wait(p, 600); };
  ok(!(await p.locator('.dn-start').isVisible()), `${type}: Play takes you to the board`);
  const small = await p.evaluate(() => [...document.querySelectorAll('.app button')].filter(e => { if (e.closest('.fin-box') || e.matches('.cell,.key')) return false;
    const r = e.getBoundingClientRect(); return r.width && r.height && getComputedStyle(e).visibility !== 'hidden' && r.height < 44; }).map(e => (e.id || e.className) + ' ' + Math.round(e.getBoundingClientRect().height)));
  ok(!small.length, `${type}: every control on the board is at least 44px tall ${small.join(', ')}`);
  await flush(); const afterPlay = starts();
  await firstTap(p); await wait(p, 600); await flush();
  ok(afterPlay === 0 && starts() === 1, `${type}: the first tap on the board starts the puzzle, Play does not (${afterPlay}, then ${starts()})`);
  await driver(p);
  await p.reload(); await wait(p, 1500);
  ok(!(await p.locator('.dn-start').count()), `${type}: no start card once finished`);
  ok(await p.evaluate(() => getComputedStyle(document.querySelector('.dn-streak')).display) !== 'none', `${type}: flame shows once there is a streak`);
  ok(!p.errs.length, `${type}: no page errors ` + p.errs.join(' | '));
  await ctx.close();
  /* dark */
  const d = await open(b, file, { scheme: 'dark' });
  const k = await d.p.evaluate(() => ({ bg: getComputedStyle(document.body).backgroundColor, card: getComputedStyle(document.querySelector('.dn-start')).backgroundColor }));
  ok(k.bg === 'rgb(17, 19, 26)' && k.card === 'rgb(17, 19, 26)', `${type}: dark mode follows the phone (${k.bg})`);
  await d.ctx.close();
}

const TESTS = {
  /* ---------- house chrome, per type ---------- */
  async 'house:link'(b) { await houseChecks(b, 'link', F.link, p => tap(p, p.locator('#board .tile').first()), play.link); },
  async 'house:mini'(b) { await houseChecks(b, 'mini', F.mini, p => tap(p, p.locator('#grid .cell:not(.block)').first()), play.grid); },
  async 'house:doku'(b) { await houseChecks(b, 'doku', F.doku, p => tap(p, p.locator('#grid .cell:not(.block):not(.locked)').first()), play.grid); },
  async 'house:sweep'(b) { await houseChecks(b, 'sweep', F.sweep, async p => { const P = await play.puzzle(p); await tap(p, p.locator('#grid .cell').nth((P.start[0] - 1) * 6 + P.start[1] - 1)); }, play.sweep); },
  async 'house:path'(b) { await houseChecks(b, 'path', F.path, async p => { const P = await play.puzzle(p); const i = P.solution.flat().indexOf(1); await tap(p, p.locator('#grid .cell').nth(i)); }, play.path); },

  async 'house:tangle-borders-home'(b) {
    for (const [type, file, bg] of [['tangle', F.tangle, 'rgb(17, 19, 26)'], ['borders', F.borders, 'rgb(15, 24, 29)']]) {
      const { ctx, p } = await open(b, file);
      const s = await p.evaluate(() => ({ date: document.getElementById('dateLine').textContent, back: document.querySelector('#home a.back').textContent,
        stats: document.querySelectorAll('#home .stats div, #home .hstats div').length, how: !!document.querySelector('#home details.how'),
        sw: document.documentElement.scrollWidth, vw: innerWidth }));
      ok(/^No\. \d+, Sunday, 18 October$/.test(s.date) && s.back === '← Puzzles', `${type}: home date line "${s.date}", back "${s.back}"`);
      ok(s.stats === 3 && s.how && s.sw <= s.vw, `${type}: three stats, How to play, no sideways scroll`);
      ok(!p.errs.length, `${type}: no page errors ` + p.errs.join(' | '));
      await ctx.close();
      const d = await open(b, file, { scheme: 'dark' });
      const k = await d.p.evaluate(() => getComputedStyle(document.body).backgroundColor);
      ok(k === bg, `${type}: dark mode follows the phone (${k})`);
      await d.ctx.close();
    }
  },

  async 'front:dark'(b) {
    for (const pg of ['index', 'puzzles', 'lab', 'board', 'privacy'])   // games.html forwards to games.dailynoodle.co.uk (22 Nov 2026)
      for (const sc of ['light', 'dark']) {
      const { ctx, p } = await open(b, `../${pg}.html`, { scheme: sc }); await wait(p, 1200);
      const k = await p.evaluate(() => ({ bg: getComputedStyle(document.body).backgroundColor, sw: document.documentElement.scrollWidth, vw: innerWidth,
        tc: [...document.querySelectorAll('meta[name="theme-color"]')].filter(m => matchMedia(m.media || 'all').matches).map(m => m.content)[0] }));
      const want = sc === 'dark' ? ['rgb(17, 19, 26)', '#11131A'] : ['rgb(252, 252, 251)', '#FCFCFB'];
      ok(k.bg === want[0] && k.tc === want[1] && k.sw <= k.vw && !p.errs.length, `${pg} ${sc}: canvas ${k.bg}, bar ${k.tc}` + (p.errs.length ? ' ' + p.errs.join(' | ') : ''));
      await ctx.close();
    }
  },

  /* every painted frame while opening puzzles in dark mode: none light, none showing the old result layout */
  async 'flash:dark'(b) {
    if (chromiumOnly(b, 'opening Path, Tangle and Mini in dark: no light frame', 'records every painted frame with the Chromium DevTools screencast (CDP), which WebKit does not offer')) return;
    const ctx = await newPhone(b, { scheme: 'dark' });
    const { p } = await open(b, F.path, { ctx }); await play.path(p);
    await p.goto('https://dailynoodle.co.uk/reports/' + F.tangle); await wait(p, 1200); await play.tangle(p, { n: 2 });
    await p.goto('https://dailynoodle.co.uk/puzzles.html'); await wait(p, 1500);
    const cdp = await ctx.newCDPSession(p), frames = [];
    cdp.on('Page.screencastFrame', async f => { frames.push(f.data); try { await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }); } catch (e) {} });
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 40, everyNthFrame: 1, maxWidth: 195, maxHeight: 422 });
    for (const f of ['reports/' + F.path, 'puzzles.html', 'reports/' + F.tangle, 'reports/' + F.mini]) {
      await p.goto('https://dailynoodle.co.uk/' + f, { waitUntil: 'commit' });
      for (let i = 0; i < 25; i++) { await p.clock.runFor(50); await p.waitForTimeout(40); }
    }
    await cdp.send('Page.stopScreencast');
    // mean brightness of each frame, measured in the page itself
    const lum = await p.evaluate(async fs => { const out = []; for (const d of fs) { const im = new Image(); im.src = 'data:image/jpeg;base64,' + d; await im.decode();
      const c = document.createElement('canvas'); c.width = 20; c.height = 40; const x = c.getContext('2d'); x.drawImage(im, 0, 0, 20, 40);
      const px = x.getImageData(0, 0, 20, 40).data; let t = 0; for (let i = 0; i < px.length; i += 4) t += (px[i] + px[i + 1] + px[i + 2]) / 3; out.push(Math.round(t / 800)); } return out; }, frames);
    ok(frames.length > 5 && Math.max(...lum) < 90, `opening Path, Tangle and Mini in dark: ${frames.length} frames, brightest ${Math.max(...lum)} of 255 (a light frame is 200+)`);
    await ctx.close();
  },

  /* a reopened finish sheet on a slow connection: shown once, already in its own fonts, nothing re-flowing after */
  async 'flash:fonts'(b) {
    for (const [type, file, drive] of [['path', F.path, p => play.path(p)], ['tangle', F.tangle, p => play.tangle(p, { n: 2 })]]) {
      const c1 = await newPhone(b, { scheme: 'dark' }); const { p } = await open(b, file, { ctx: c1 }); await drive(p);
      const ls = await p.evaluate(() => JSON.stringify(Object.assign({}, localStorage))); await c1.close();
      const c2 = await newPhone(b, { scheme: 'dark' });
      await c2.addInitScript(ls => { if (!localStorage.length) { const o = JSON.parse(ls); for (const k in o) localStorage.setItem(k, o[k]); } }, ls);
      await c2.route(/__fonts\//, async r => { await new Promise(z => setTimeout(z, 700)); await r.fallback(); });   // font files 700 ms late
      await c2.addInitScript(() => { window.__seen = []; const t0 = performance.now(); (function tick() {
        const el = document.querySelector('.fin-title'), n = document.querySelector('.fin-next');
        if (el && getComputedStyle(document.body).visibility !== 'hidden' && getComputedStyle(el).visibility !== 'hidden') {
          const rg = document.createRange(); rg.selectNodeContents(el); const r = rg.getBoundingClientRect();
          const k = Math.round(r.width) + ',' + Math.round(r.height) + ',' + (n ? Math.round(n.getBoundingClientRect().top) : -1);
          if (window.__seen[window.__seen.length - 1] !== k) window.__seen.push(k); }
        if (performance.now() - t0 < 2500) requestAnimationFrame(tick); })(); });
      const p2 = await c2.newPage(); await p2.goto('https://dailynoodle.co.uk/reports/' + file); await p2.waitForTimeout(2600);
      const seen = await p2.evaluate(() => window.__seen);
      ok(seen.length === 1, `${type}: reopened with slow fonts, the sheet appears once and doesn't move (${seen.join(' -> ')})`);
      await c2.close();
    }
  },

  /* full-screen app: Android brings its bars back for a moment on each page load; the page must not move */
  async 'flash:flick'(b) {
    if (chromiumOnly(b, 'Android system-bar flick moves nothing (3 pages)', 'an Android full-screen case driven by Chromium DevTools safe-area overrides (CDP); WebKit has no such override and iPhones have no flicking bar')) return;
    for (const [name, file, sel] of [['puzzles page', '../puzzles.html', '.mast'], ['mini start', F.mini, '.dn-start-title'], ['link board', F.link, '#board']]) {
      const ctx = await newPhone(b, { scheme: 'dark' }); await ctx.addInitScript(() => { window.__dnPinTest = 1; });   // as display-mode: fullscreen
      const p = await ctx.newPage(); const c = await ctx.newCDPSession(p);
      await c.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 28, bottom: 16 } });
      await p.goto('https://dailynoodle.co.uk/reports/' + file); await p.waitForTimeout(1200);
      if (sel === '#board') { await tap(p, p.locator('#dnPlay')); await p.waitForTimeout(800); }
      await p.evaluate(sel => { window.__pos = []; const go = () => { const e = document.querySelector(sel); if (e) { const r = e.getBoundingClientRect(); const k = Math.round(r.top) + ',' + Math.round(r.height);
        if (window.__pos[window.__pos.length - 1] !== k) window.__pos.push(k); } if (!window.__stop) requestAnimationFrame(go); }; go(); }, sel);
      await p.setViewportSize({ width: 390, height: 800 }); await c.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 44, bottom: 0 } });
      await p.waitForTimeout(220);
      await p.setViewportSize({ width: 390, height: 844 }); await c.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 28, bottom: 16 } });
      await p.waitForTimeout(1500);
      const flick = await p.evaluate(() => window.__pos.slice());
      await c.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 48, bottom: 16 } }); await p.waitForTimeout(2600);
      const all = await p.evaluate(() => { window.__stop = 1; return window.__pos; });
      ok(flick.length === 1, `${name}: a 0.2 s flick of the system bars moves nothing (${flick.join(' -> ')})`);
      ok(all.length === 2, `${name}: a lasting inset change is taken up once (${all.join(' -> ')})`);
      await ctx.close();
    }
  },

  /* ---------- finish sheet, per type ---------- */
  async 'finish:tangle'(b) {
    const ev = []; const { ctx, p } = await open(b, F.tangle, { events: ev });
    const words = await play.tangle(p);
    const score = words.reduce((n, w) => n + w.length - 2, 0);
    await sheetChecks(p, ev, { type: 'tangle', ids: ['winTitle', 'winTime', 'rBig', 'rWords'],
      shareRe: new RegExp(`^🧶 Tangle #12, 18 Oct — ${score} points, ${words.length} words$`),
      endCheck: x => ok(x && x.outcome === 'scored' && x.score === score && x.words === words.length, `tangle: tracker read score ${x && x.score}, words ${x && x.words}`) });
    ok(await text(p, '#winTitle') === 'Time’s up', 'tangle: title Time’s up');
    const bank = await p.evaluate(() => ({ got: document.querySelectorAll('.fin-w.got').length, miss: document.querySelectorAll('.fin-w.miss').length,
      over: [...document.querySelectorAll('.fin-w.over')].filter(e => getComputedStyle(e).display !== 'none').length, more: document.querySelectorAll('.fin-more').length }));
    ok(bank.got === words.length && bank.over === 0 && bank.more >= 1, `tangle: word bank shows ${bank.got} found, ${bank.miss} missed, long groups collapsed`);
    await tap(p, p.locator('.fin-more').first()); await wait(p, 200);
    ok(await p.locator('.fin-wl.open').count() === 1, 'tangle: Show more opens its group');
    // TANGLE-BOARD (20 Dec 2026): the day's board shows at the end; a tapped word lights its trace in order, again clears it
    const tiles = await p.evaluate(() => [...document.querySelectorAll('.fin-tg-grid i')].map(i => i.firstChild.textContent));
    const P = await p.evaluate(() => window.DN_PUZZLE || PUZZLE);
    ok(tiles.length === 16 && tiles.join('') === P.tiles.map(t => t === 'QU' ? 'Qu' : t).join(''), 'tangle: the finish sheet shows the day’s board');
    const star = p.locator('.fin-w.star'); await tap(p, star); await wait(p, 150);
    const lit = await p.evaluate(() => [...document.querySelectorAll('.fin-tg-grid i')].map((i, k) => [k, i.classList.contains('on'), i.querySelector('b').textContent]).filter(x => x[1]).sort((a, b) => a[2] - b[2]).map(x => x[0]));
    ok(JSON.stringify(lit) === JSON.stringify(P.starPath) && await star.getAttribute('aria-pressed') === 'true', `tangle: tapping the longest word traces it on the board (${lit})`);
    ok(/^[A-Z]+, \d+ points, (found|missed)\./.test(await text(p, '.fin-tg-cap')) && await p.locator('.fin-tg.pin').count() === 1, 'tangle: the caption names the word and the board stays in view');
    await tap(p, star); await wait(p, 150);
    ok(await p.locator('.fin-tg-grid i.on').count() === 0 && await p.locator('.fin-tg.pin').count() === 0, 'tangle: tapping it again clears the trace');
    await shareClipboard(p, ctx, 'tangle', 'Can you beat me?');
    await reopen(p, ev, 'tangle');
    ok(await text(p, '#winTitle') === 'Your score', 'tangle: reopened later, the title says Your score, not Time’s up');
    ok(!p.errs.length, 'tangle: no page errors ' + p.errs.join(' | '));
    await ctx.close();
    await shareNative(b, F.tangle, p2 => play.tangle(p2, { n: 3 }), 'tangle', 'Can you beat me?');
  },

  async 'finish:link'(b) {
    const ev = []; const { ctx, p } = await open(b, F.link, { events: ev });
    await play.link(p, { wrong: 1 });
    ok(!/replay/i.test(await text(p, '#winSub')), 'link: first win is not labelled replay');
    await sheetChecks(p, ev, { type: 'link', ids: ['winTitle', 'winTime', 'winStreak', 'winBest'],
      shareRe: /^🔗 Link #71, 18 Oct — 🟩❌🟦🟨⬛ · \d:\d\d$/,
      endCheck: x => ok(x && x.outcome === 'solved' && x.mistakes === 1, `link: tracker read solved, ${x && x.mistakes} mistake`) });
    ok(await text(p, '#winTitle') === 'Linked', 'link: title Linked');
    ok(await p.locator('.fin-guess i').count() === 5 && await p.locator('.fin-guess .fin-gx').count() === 1, 'link: five guess squares, one miss');
    ok(/one mistake\. Hedgerow fruit caught you out\./.test(await text(p, '.fin-note')), 'link: note names the group that caught you out');
    ok(/^All four groups in \d:\d\d, with one mistake\./.test(await text(p, '.fin-note')), 'link: note gives the solve time (gold is timed)');
    ok(await p.locator('.fin-band').count() === 4, 'link: four groups in the recap');
    await shareClipboard(p, ctx, 'link', 'Can you beat me?');
    await reopen(p, ev, 'link');
    ok(await text(p, '#rank') === '', 'link: reopened shows no replay label');
    ok(/^All four groups in \d:\d\d, with one mistake\./.test(await text(p, '.fin-note')), 'link: reopened note keeps the solve time');
    ok(/^🔗 Link #71, 18 Oct — 🟩❌🟦🟨⬛ · \d:\d\d$/.test(await text(p, '.fin-share-text')), 'link: reopened sheet shares the same line');
    ok(!p.errs.length, 'link: no page errors ' + p.errs.join(' | '));
    await ctx.close();
    await shareNative(b, F.link, p2 => play.link(p2, { wrong: 0 }), 'link', 'Can you beat me?');
  },
  /* the celebration jingle (AF-013, 29 Oct 2026): a fresh win on the five grid types plays it once; a loss,
     a reopened puzzle and Sound off play nothing. From 7 Nov 2026 the Sound switch is on account.html
     (dn-sound), not on the start card or the sheet */
  async 'finish:jingle'(b) {
    /* a stand-in AudioContext that counts what the jingle builds (from 21 Dec 2026 the "Marimba hop": nine mallet
       notes of four sine partials and a struck click each, in one room, faded out by 1.09 s) */
    const stub = () => { window.__notes = 0; window.__clicks = 0; window.__rooms = 0; window.__fadeEnd = 0; window.__waves = {};
      const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime(v, t) { if (v === 0) window.__fadeEnd = t; } });
      const node = extra => Object.assign({ connect: x => x }, extra);
      const A = function () { return { state: 'running', currentTime: 0, sampleRate: 22050, destination: {}, resume: () => Promise.resolve(),
      createOscillator: () => { window.__notes++; const o = node({ frequency: param(), start() {}, stop() {} });
        Object.defineProperty(o, 'type', { set(v) { window.__waves[v] = (window.__waves[v] || 0) + 1; } }); return o; },
      createGain: () => node({ gain: param() }), createStereoPanner: () => node({ pan: param() }),
      createBiquadFilter: () => node({ type: '', frequency: param(), Q: param() }),
      createConvolver: () => { window.__rooms++; return node({ normalize: true, buffer: null }); },
      createBuffer: (ch, n) => { const x = new Float32Array(n); return { getChannelData: () => x }; },
      createBufferSource: () => { window.__clicks++; return node({ buffer: null, start() {} }); } }; };
      window.AudioContext = A; window.webkitAudioContext = A; };
    const jingles = p => p.evaluate(() => +(document.documentElement.getAttribute('data-dn-jingle') || 0));
    let { ctx, p } = await open(b, F.mini, {}); await ctx.addInitScript(stub); await p.reload(); await wait(p, 800);
    ok(await p.locator('#dnSound').count() === 0 && await p.locator('.dn-sound').count() === 0, 'jingle: no Sound switch on the Mini start card (Account settings)');
    await play.grid(p); await wait(p, 600);
    const built = await p.evaluate(() => ({ notes: window.__notes, clicks: window.__clicks, rooms: window.__rooms, fadeEnd: window.__fadeEnd, waves: window.__waves }));
    ok(await jingles(p) === 1 && built.notes === 36 && built.clicks === 9 && built.rooms === 1,
      `jingle: a fresh Mini win plays the jingle once: 9 mallet notes (36 sine partials, 9 clicks) in one room (${await jingles(p)}, ${JSON.stringify(built)})`);
    ok(Object.keys(built.waves).join() === 'sine' && Math.abs(built.fadeEnd - 1.12) < 0.001, `jingle: sine partials only, silent 1.09 s after it starts (${JSON.stringify(built)})`);
    ok(await p.locator('.fin-sound').count() === 0, 'jingle: no Sound switch on the sheet (Account settings)');
    await p.reload(); await wait(p, 1500);
    ok(await jingles(p) === 0, 'jingle: reopening the finished Mini plays nothing');
    await ctx.close();
    ({ ctx, p } = await open(b, F.link, {})); await ctx.addInitScript(stub);
    await ctx.addInitScript(() => { try { localStorage.setItem('dn-sound', '0'); } catch (e) {} }); await p.reload(); await wait(p, 800);
    await play.link(p, { wrong: 0 }); await wait(p, 600);
    ok(await jingles(p) === 0, 'jingle: with Sound off a Link win plays nothing');
    await ctx.close();
    ({ ctx, p } = await open(b, F.link, {})); await ctx.addInitScript(stub); await p.reload(); await wait(p, 800);
    await play.link(p, { wrong: 4 }); await wait(p, 600);
    ok(await jingles(p) === 0, 'jingle: a lost Link plays nothing');
    ok(await p.evaluate(() => document.getElementById('dnFin').getAttribute('data-solved')) === 'no', 'jingle: a lost Link is marked not solved');
    ok(!p.errs.length, 'jingle: no page errors ' + p.errs.join(' | '));
    await ctx.close();
  },
  /* no replays on Link (15 Nov 2026, Alec): a lost Link ends on its sheet, Done closes it, and a reload
     reopens the result (replaced 'the sheet after Play again keeps its title and stats', 25 Oct 2026) */
  async 'finish:replay-sheet-link'(b) {
    const ev = []; const { ctx, p } = await open(b, F.link, { events: ev });
    await play.link(p, { wrong: 4 });
    ok(await text(p, '#winTitle') === 'So close.' && ends(ev)[0] && ends(ev)[0].x.outcome === 'failed', 'link: loss keeps the exact title and logs failed');
    ok(/^You found one group of four\./.test(await text(p, '.fin-note')), `link: loss note "${await text(p, '.fin-note')}"`);
    ok(await p.getByText('Play again', { exact: false }).count() === 0, 'link: no Play again after a loss');
    ok(await text(p, '#winNew') === 'Done', `link: the end button says Done after a loss ("${await text(p, '#winNew')}")`);
    await p.reload(); await wait(p, 1500);
    ok(await p.locator('#board .tile').count() === 0 && await text(p, '#rank') === '', 'link: a reopened loss stays finished, with no board to replay');
    ok(!p.errs.length, 'link: no page errors ' + p.errs.join(' | '));
    await ctx.close();
  },
  /* #285 (4 Dec 2026, Alec): the shared message's second line goes between the result and the short link, never on
     the sheet. A lost round of today's puzzle invites, help or an archive puzzle adds nothing, the league tag stays on
     line 1, and a lost Link keeps its time. The wins of today's puzzles are checked in each finish:<type>. */
  async 'finish:share-invite'(b) {
    const phone = async (file, opts = {}) => {
      const ctx = await newPhone(b);
      await ctx.addInitScript(() => { window.__shared = []; navigator.share = d => { window.__shared.push(d.text); return Promise.resolve(); }; });
      return open(b, file, Object.assign({ ctx }, opts));
    };
    const shared = async p => { await p.evaluate(() => { window.__shared = []; }); await tap(p, p.locator('.fin-share-btn')); await p.waitForTimeout(200); return p.evaluate(() => window.__shared); };
    // GIVEN today's Link, WHEN it is lost, THEN line 1 keeps the time, the sheet shows it alone, and the message says "Have a go:"
    let { ctx, p } = await phone(F.link);
    await play.link(p, { wrong: 4 });
    const lost = await text(p, '.fin-share-text');
    ok(/^🔗 Link #71, 18 Oct — (🟩|🟦|🟨|⬛|❌)+ · \d:\d\d$/u.test(lost), `invite: a lost Link keeps its time on line 1 ("${lost}")`);
    let got = await shared(p);
    ok(got.length === 1 && got[0] === lost + '\nHave a go:\ndailynoodle.co.uk/link', `invite: a lost Link shares "Have a go:" (${JSON.stringify(got)})`);
    // WHEN a league record tags the result, THEN 🏆 stays at the end of line 1
    await p.evaluate(() => window.dnFinish.tag('🏆'));
    got = await shared(p);
    ok(got[0] === lost + ' 🏆\nHave a go:\ndailynoodle.co.uk/link', `invite: the 🏆 tag stays on line 1 (${JSON.stringify(got)})`);
    ok(await text(p, '.fin-share-text') === lost + ' 🏆', 'invite: the sheet shows the tagged line alone');
    ok(!p.errs.length, 'invite: no page errors ' + p.errs.join(' | '));
    await ctx.close();
    // GIVEN today's Sweep, WHEN it booms, THEN the message says "Have a go:"
    ({ ctx, p } = await phone(F.sweep));
    await play.sweep(p, { boom: true });
    got = await shared(p);
    ok(got.length === 1 && got[0] === '💥 Sweep 18 Oct — boom\nHave a go:\ndailynoodle.co.uk/sweep', `invite: a boomed Sweep shares "Have a go:" (${JSON.stringify(got)})`);
    await ctx.close();
    // GIVEN today's Mini, WHEN Reveal all finishes it (help, saved as h), THEN there is no second line
    ({ ctx, p } = await phone(F.mini));
    await play.start(p);
    await p.evaluate(() => document.getElementById('revealAll').click()); await wait(p, 2500);
    const rec = ((await ls(p, 'digi-mini-v1')) || { done: {} }).done['DP·MINI·0099'];
    got = await shared(p);
    ok(rec && rec.h === 1 && got.length === 1 && /^✏️ Mini #99, 18 Oct — \d:\d\d\ndailynoodle\.co\.uk\/mini$/.test(got[0]), `invite: after help the share has no second line (${JSON.stringify(got)}, ${JSON.stringify(rec)})`);
    await ctx.close();
    // GIVEN the 18 Oct Mini, WHEN it is solved on 19 Oct (an archive puzzle), THEN line 1 keeps its own date and there is no second line
    ({ ctx, p } = await phone(F.mini, { time: '2026-10-19T14:30:00+01:00' }));
    await play.grid(p);
    got = await shared(p);
    ok(got.length === 1 && /^✏️ Mini #99, 18 Oct — \d:\d\d\ndailynoodle\.co\.uk\/mini$/.test(got[0]), `invite: an archive puzzle shares no second line (${JSON.stringify(got)})`);
    ok(!p.errs.length, 'invite: no page errors ' + p.errs.join(' | '));
    await ctx.close();
  },
  /* ---------- Tally: the ninth daily, from 5 Nov 2026 ---------- */
  async 'finish:tally'(b) {
    const ev = []; const { ctx, p } = await open(b, F.tally, { events: ev, time: TALLY_DAY });
    await play.tally(p);
    await sheetChecks(p, ev, { type: 'tally', boxId: 'modal', ids: ['winTitle', 'statTime', 'statStreak'],
      shareRe: /^🧮 Tally #10, 3 Nov — \d:\d\d$/u,
      endCheck: x => ok(x && x.outcome === 'solved' && x.secs >= 0, `tally: tracker read solved in ${x && x.secs}s`) });
    ok(await text(p, '.fin-share-url') === 'dailynoodle.co.uk/tally', 'tally: shares the short link');
    ok(await p.locator('.fin-tally i').count() === 16, 'tally: the board in the recap');
    await shareClipboard(p, ctx, 'tally', 'Can you beat me?');
    await reopen(p, ev, 'tally', 'modal');
    ok(!p.errs.length, 'tally: no page errors ' + p.errs.join(' | '));
    await ctx.close();
  },

  /* ---------- Reckon (20 Oct 2026): the daily of Ballpark ---------- */
  async 'finish:reckon'(b) {
    const ev = []; const { ctx, p } = await open(b, F.reckon, { events: ev, time: RECKON_DAY });
    await play.reckon(p, { wrong: [2, 5] });
    await sheetChecks(p, ev, { type: 'reckon', ids: ['winTitle', 'winTime', 'rBig', 'rPts', 'rStreak', 'rBulls', 'rZones'],
      shareRe: /^🎯 Reckon #1, 20 Oct — 🎯🎯⬜🎯🎯⬜🎯🎯🎯🎯 · 800 pts$/u,
      endCheck: x => ok(x && x.outcome === 'scored' && x.score === 800 && x.bulls === 8 && x.zones === '0040040000' && x.secs > 0,
        `reckon: tracker read ${x && x.score} pts, ${x && x.bulls} bullseyes, zones ${x && x.zones}, ${x && x.secs}s`) });
    ok(await text(p, '#winTitle') === 'Reckoned' && /^800\s*pts$/.test(await text(p, '#rBig')), 'reckon: Reckoned, 800 pts');
    ok(/^Eight bullseyes/.test(await text(p, '.fin-note')), `reckon: note "${await text(p, '.fin-note')}"`);
    ok(await p.locator('.fin-rk button').count() === 10, 'reckon: ten questions in the recap');
    ok(await p.locator('.fin a.fin-link').count() === 0, 'reckon: no link out to a game in the recap (puzzles only, 22 Nov 2026)');
    const save = await ls(p, 'digi-reckon-v1'), rec = save && save.done && save.done['DP·RECK·0001'];
    ok(rec && rec.p === 800 && rec.b === 8 && rec.d === '2026-10-20' && rec.z.length === 10 && rec.g.length === 10 && !save.cur, 'reckon: first result saved with its London day; no round left open');
    ok(save && save.streak && save.streak.n === 1 && save.streak.last === '2026-10-20', 'reckon: streak 1 for a round finished on its day');
    /* look back at a question from the recap, then come back */
    await tap(p, p.locator('.fin-rk button').nth(2)); await wait(p, 600);
    ok(await p.locator('#play').isVisible() && await text(p, '#act') === 'Back to results' && !(await p.locator('#rvt').isHidden()), 'reckon: a recap row opens that question for review');
    ok(await text(p, '#fbV') === 'Miss' && await p.locator('#slz.show').count() === 1, 'reckon: review shows the miss and the scale with its zones');
    await tap(p, p.locator('#act')); await wait(p, 800);
    ok(await p.evaluate(() => document.getElementById('winModal').classList.contains('fin-open')), 'reckon: Back to results reopens the sheet');
    ok(ends(ev).length === 1, 'reckon: reviewing logs no second puzzle_end');
    await shareClipboard(p, ctx, 'reckon', 'Can you beat me?');
    await reopen(p, ev, 'reckon');
    ok(await p.evaluate(() => document.documentElement.hasAttribute('data-dn-done')), 'reckon: a reopened round is marked done, so taps are not a new start');
    ok(!p.errs.length, 'reckon: no page errors ' + p.errs.join(' | '));
    await ctx.close();
    await shareNative(b, F.reckon, p2 => play.reckon(p2), 'reckon', 'Can you beat me?', { time: RECKON_DAY });
  },
  /* The imperial switch (16 Nov 2026): one remembered setting per kind of unit; flipping keeps the guess where it is,
     works on the reveal too, and the score is the metric one (Reckon 1: q2 Severn tide m, q5 Underground km, q7 Statue m). */
  async 'reckon:units'(b) {
    const { ctx, p } = await open(b, F.reckon, { time: RECKON_DAY });
    await play.reckon(p, { wrong: [], stop: 1 });
    const sw = () => p.evaluate(() => { const w = document.getElementById('unitSw'); return w && !w.hidden ? [...w.children].map(b => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')) : null; });
    const knob = () => p.evaluate(() => parseFloat(document.getElementById('th').style.left));
    ok(JSON.stringify(await sw()) === '["m*","feet"]', `reckon: a metres question offers m | feet, metric first (${JSON.stringify(await sw())})`);
    const b0 = await p.locator('#unitSw button').first().boundingBox();
    ok(b0 && b0.height >= 44, 'reckon: the units switch is a thumb-sized target (' + (b0 && Math.round(b0.height)) + 'px)');
    const P = await play.puzzle(p), q = P.qs[1], at = (Math.log10(q.a) - q.lo) / 2;
    const t = await p.locator('#trk').boundingBox(), x = t.x + at * t.width, y = t.y + t.height / 2;
    await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + 1.5, y - 1); await p.mouse.move(x + 1, y + 1); await p.mouse.up(); await wait(p, 300);
    const k0 = await knob(), m0 = await text(p, '#rv');
    await tap(p, p.locator('#unitSw button[data-u="i"]')); await wait(p, 400);
    ok(/, in feet\?$/.test(await text(p, '#q')), `reckon: the question asks in feet ("${await text(p, '#q')}")`);
    ok(Math.abs(await knob() - k0) < 1.5, `reckon: flipping keeps the guess where it is (${k0.toFixed(1)}% → ${(await knob()).toFixed(1)}%)`);
    ok(await text(p, '#ru') === 'ft' && Math.abs(parseFloat(await text(p, '#rv')) - parseFloat(m0) * 3.2808) / (parseFloat(m0) * 3.2808) < 0.03, `reckon: ${m0} m reads ${await text(p, '#rv')} ${await text(p, '#ru')}`);
    ok(JSON.stringify(await sw()) === '["m","feet*"]', 'reckon: feet now pressed');
    ok(/^Lengths stay in feet and inches/.test(await text(p, '#unitTip')) && await p.locator('#unitTip').isVisible(), 'reckon: a one-off tip says lengths stay in feet');
    const un = await p.evaluate(() => JSON.parse(localStorage.getItem('digi-reckon-v1')).un);
    ok(un && un.len === 'i' && Object.keys(un).length === 1, 'reckon: the setting is saved for lengths only ' + JSON.stringify(un));
    const sc0 = +(await text(p, '#sc'));
    await tap(p, p.locator('#act')); await wait(p, 900);
    ok(+(await text(p, '#sc')) - sc0 === 100 && await text(p, '#fbV') === 'Bullseye', `reckon: a bullseye in feet scores as in metres (${await text(p, '#fbV')}, ${await text(p, '#sc')})`);
    ok(await text(p, '#av') === '49.2' && await text(p, '#au') === 'ft', `reckon: the answer reads 49.2 ft (${await text(p, '#av')} ${await text(p, '#au')})`);
    await tap(p, p.locator('#unitSw button[data-u="m"]')); await wait(p, 400);
    ok(await text(p, '#av') === '15' && await text(p, '#au') === 'm' && /, in metres\?$/.test(await text(p, '#q')), 'reckon: flipping back on the reveal shows 15 m');
    ok(await p.evaluate(() => document.getElementById('slz').classList.contains('show')), 'reckon: the reveal stays shown after a flip');
    await tap(p, p.locator('#unitSw button[data-u="i"]')); await wait(p, 400);
    await tap(p, p.locator('#act')); await wait(p, 700);
    ok(await sw() === null, 'reckon: no switch on a percentage question');
    await play.reckon(p, { wrong: [], stop: 4 });
    ok(/, in kilometres\?$/.test(await text(p, '#q')) && JSON.stringify(await sw()) === '["km*","miles"]', 'reckon: distances stay metric (a separate setting)');
    await play.reckon(p, { wrong: [], stop: 6 });
    ok(/, in feet\?$/.test(await text(p, '#q')) && JSON.stringify(await sw()) === '["m","feet*"]' && !(await p.locator('#unitTip').isVisible()), 'reckon: the next metres question opens in feet, with no second tip');
    await play.reckon(p, { wrong: [] });
    ok(/^1000\s*pts$/.test(await text(p, '#rBig')), `reckon: ten bullseyes with two of them in feet still make 1000 pts (${await text(p, '#rBig')})`);
    const rk = await p.locator('.fin-rk .ra').allTextContents();
    ok(/ft · answer 49\.2 ft$/.test(rk[1]) && / m$/.test(rk[0] + ' m') && /km$/.test(rk[4]), `reckon: the recap shows each question in its chosen unit ("${rk[1]}", "${rk[4]}")`);
    ok(!p.errs.length, 'reckon: no page errors ' + p.errs.join(' | '));
    await ctx.close();
  },
  async 'reckon:start-resume'(b) {
    const ev = []; const { ctx, p } = await open(b, F.reckon, { events: ev, time: RECKON_DAY });
    const s = await p.evaluate(() => ({ title: (document.querySelector('.st-title') || {}).textContent, date: document.getElementById('dateLine').textContent,
      play: document.getElementById('playCard').textContent, font: getComputedStyle(document.body).fontFamily, scrollW: document.documentElement.scrollWidth, vw: innerWidth }));
    ok(s.title === 'Reckon' && s.date === 'No. 1, Tuesday 20 October' && s.play === 'Play', `reckon: start screen ("${s.title}", "${s.date}", ${s.play})`);
    ok(/^Archivo/.test(s.font) && s.scrollW <= s.vw, 'reckon: Archivo, no sideways scroll');
    const small = await p.evaluate(() => [...document.querySelectorAll('#home button, #home summary, #home a')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.height && r.height < 44; }).map(e => (e.id || e.className || e.tagName) + ' ' + Math.round(e.getBoundingClientRect().height)));
    ok(!small.length, 'reckon: start-screen controls are at least 44px tall ' + small.join(', '));
    /* Only the track band picks a value (7 Nov 2026): a thumb that lands on the label strip, or just above Lock in,
       must leave the guess alone; a press on the track itself still picks the nearest step. */
    await tap(p, p.locator('#playCard')); await wait(p, 800);
    const press = async (x, y) => { await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + 1.5, y - 1); await p.mouse.move(x + 1, y + 1); await p.mouse.up(); await wait(p, 150); };
    const trk = await p.locator('#trk').boundingBox(), labs = await p.locator('#labs').boundingBox(), act = await p.locator('#act').boundingBox();
    const was = await text(p, '#rv'), px = act.x + act.width * 0.8;           // where a right thumb lands on Lock in
    await press(px, labs.y + labs.height * 0.65);                               // on the label strip
    await press(px, act.y - 2);                                                 // just above Lock in
    ok(await text(p, '#rv') === was, `reckon: a press on the label strip or just above Lock in leaves the guess at ${was} (${await text(p, '#rv')})`);
    ok(act.y - (trk.y + trk.height) >= 44, `reckon: ${Math.round(act.y - trk.y - trk.height)}px between the scale and Lock in`);
    await press(trk.x + trk.width * 0.9, trk.y + trk.height / 2);
    ok(await text(p, '#rv') !== was, `reckon: a press on the track still picks a value (${await text(p, '#rv')})`);
    await play.reckon(p, { wrong: [], stop: 3 });
    await p.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('pagehide')); }); await wait(p, 600);
    ok(ev.filter(e => e.ev === 'puzzle_start').length === 1, 'reckon: Play starts the round once');
    const ctl = await p.evaluate(() => [...document.querySelectorAll('#play button')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.height && getComputedStyle(e).visibility !== 'hidden' && !e.closest('.pips') && r.height < 44; }).map(e => e.id + ' ' + Math.round(e.getBoundingClientRect().height)));
    ok(!ctl.length, 'reckon: play controls are at least 44px tall ' + ctl.join(', '));
    await p.reload(); await wait(p, 1500);
    ok(await text(p, '#playCard') === 'Resume' && /^Question 4 of 10, 300 points so far\.$/.test(await text(p, '#playStatus')), `reckon: reload offers Resume ("${await text(p, '#playStatus')}")`);
    await tap(p, p.locator('#playCard')); await wait(p, 800);
    ok(await text(p, '#qn') === '4/10' && await text(p, '#sc') === '300', 'reckon: resumes at question 4 with 300 points');
    await tap(p, p.locator('#prevB')); await wait(p, 400);
    ok(await text(p, '#qn') === '3/10' && await text(p, '#act') === 'Back to question 4', 'reckon: an answered question can be looked back at mid-round');
    await tap(p, p.locator('#act')); await wait(p, 400);
    await tap(p, p.locator('#pauseBtn')); await wait(p, 400);
    ok(await p.locator('#pause').isVisible(), 'reckon: Pause opens');
    await tap(p, p.locator('#quitBtn')); await wait(p, 400);
    ok(await p.locator('#home').isVisible() && await text(p, '#playCard') === 'Resume', 'reckon: Back to start keeps the round');
    await play.reckon(p, { wrong: [] });
    ok(await p.evaluate(() => document.getElementById('winModal').classList.contains('on')) && /^1000\s*pts$/.test(await text(p, '#rBig')), 'reckon: the resumed round finishes, 1000 pts');
    ok(!p.errs.length, 'reckon: no page errors ' + p.errs.join(' | '));
    await ctx.close();
  },
  async 'reckon:streak-and-dark'(b) {
    const ctx = await newPhone(b, { scheme: 'dark' });
    const d1 = await open(b, F.reckon, { ctx, time: RECKON_DAY });
    const k = await d1.p.evaluate(() => ({ bg: getComputedStyle(document.body).backgroundColor, card: getComputedStyle(document.querySelector('.st-card')).backgroundColor }));
    ok(k.bg === 'rgb(22, 20, 15)' && k.card === 'rgb(36, 33, 27)', `reckon: dark mode follows the phone (${k.bg}, card ${k.card})`);
    await play.reckon(d1.p, { wrong: [0] });
    ok(await d1.p.evaluate(() => getComputedStyle(document.getElementById('winModal')).backgroundColor) === 'rgb(17, 19, 26)', 'reckon: the finish sheet uses the puzzles\' shared dark');
    await d1.p.close();
    const d2 = await open(b, F.reckon2, { ctx, time: RECKON_DAY2 });
    ok(await text(d2.p, '#homeStreak') === '1-day streak', 'reckon: the next day shows yesterday\'s streak');
    await play.reckon(d2.p, { wrong: [] });
    ok(/^🎯 Reckon #2, 21 Oct — 🎯{10} · 1000 pts · 🔥2$/u.test(await text(d2.p, '.fin-share-text')), `reckon: day two shares the streak ("${await text(d2.p, '.fin-share-text')}")`);
    ok(!d1.p.errs.length && !d2.p.errs.length, 'reckon: no page errors ' + d1.p.errs.concat(d2.p.errs).join(' | '));
    await ctx.close();
  },
  async 'finish:borders'(b) {
    const ev = []; const { ctx, p } = await open(b, F.borders, { events: ev });
    await play.borders(p);
    await sheetChecks(p, ev, { type: 'borders', ids: ['winTitle', 'winTime', 'rBig', 'rPts', 'rStreak'],
      shareRe: /^🌍 Borders #14, 18 Oct — 7\/10 · \d+ pts$/,
      endCheck: x => ok(x && x.outcome === 'scored' && x.got === 7 && x.of === 10 && x.score > 0, `borders: tracker read ${x && x.got} of ${x && x.of}, ${x && x.score} pts`) });
    ok(await text(p, '#winTitle') === 'Spotted' && await text(p, '#rBig') === '7 of 10', 'borders: Spotted, 7 of 10');
    // 100 a right answer, 50 with Show on map, no bonus for answers in a row (Alec, 26 Oct 2026): six plain + one hinted.
    ok(await text(p, '#rPts') === '650', `borders: 650 points with no run bonus, got ${await text(p, '#rPts')}`);
    ok(/^You missed \w[\w ]*, [\w ]+ and [\w ]+\./.test(await text(p, '.fin-note')), `borders: note "${await text(p, '.fin-note')}"`);
    ok(await p.locator('.fin-outl figure').count() === 10 && await p.locator('.fin-outl figure.x').count() === 3, 'borders: ten outlines, three missed');
    ok(await p.locator('.fin a.fin-link, .endbtns a[href*="borderline"]').count() === 0, 'borders: no link out to Borderline (puzzles only, 22 Nov 2026)');
    await shareClipboard(p, ctx, 'borders', 'Can you beat me?');
    await reopen(p, ev, 'borders');
    ok(!p.errs.length, 'borders: no page errors ' + p.errs.join(' | '));
    await ctx.close();
    await shareNative(b, F.borders, p2 => play.borders(p2), 'borders', 'Can you beat me?');
  },
  /* ---------- 29 Oct 2026: Borders shows the locator map large (AF-016) ---------- */
  async 'borders:big-map'(b) {
    const { ctx, p } = await open(b, F.borders);
    const P = await play.puzzle(p);
    await tap(p, p.locator('#playCard')); await wait(p, 1500);
    const big = () => p.evaluate(() => { const m = document.getElementById('bigMap'), s = m && m.querySelector('svg'), r = s && s.getBoundingClientRect();
      return { on: !!m && m.classList.contains('on'), w: r ? r.width : 0, vw: innerWidth, vb: s && s.getAttribute('viewBox'), name: ((m && m.querySelector('.bm-name')) || {}).textContent || '',
        land: !!(m && m.querySelector('.bm-land')), go: ((m && m.querySelector('.bm-go')) || {}).textContent }; });
    const pick = async (i, right) => { const q = P.qs[i], names = await p.locator('#opts .opt').allTextContents();
      await tap(p, p.locator('#opts .opt').nth(right ? names.indexOf(q.n) : names.findIndex(n => n !== q.n))); await wait(p, 1200); };
    // GIVEN a question, WHEN Show on map is used, THEN the small map opens large on a tap, without naming the country
    await tap(p, p.locator('#hintBtn')); await wait(p, 800);
    await tap(p, p.locator('#inset')); await wait(p, 400);
    let m = await big();
    ok(m.on && m.go === 'Close' && !m.name && m.land, `borders: tapping the small map opens it large, country drawn, not named (${m.vb})`);
    await tap(p, p.locator('#bigMap .bm-go')); await wait(p, 400);
    ok(!(await big()).on && await p.locator('#opts .opt:not(.dim)').count() === 4, 'borders: Close goes back to the same question, still unanswered');
    // WHEN the answer is right, THEN no big map by itself
    await pick(0, true);
    ok(!(await big()).on, 'borders: a right answer does not open the big map');
    await tap(p, p.locator('#nextBtn')); await wait(p, 1000);
    // WHEN the answer is wrong, THEN the map opens near full width, zoomed to the region, the country highlighted and named, and waits
    await pick(1, false);
    m = await big();
    const vbw = m.vb ? +m.vb.split(' ')[2] : 600;
    ok(m.on && m.w >= m.vw * 0.85 && vbw < 600 && m.land && m.name === P.qs[1].n && m.go === 'Next',
      `borders: a wrong answer opens the map large (${Math.round(m.w)} of ${m.vw}px), zoomed (${Math.round(vbw)} of 600), ${m.name} highlighted and named`);
    await wait(p, 30000);
    const st = await p.evaluate(() => ({ n: document.querySelectorAll('#ticks i.ok,#ticks i.bad').length, on: document.getElementById('bigMap').classList.contains('on') }));
    ok(st.on && st.n === 2, 'borders: it waits for a tap rather than moving on');
    await tap(p, p.locator('#bigMap')); await wait(p, 1000);
    const after = await p.evaluate(() => ({ on: document.getElementById('bigMap').classList.contains('on'), answered: document.querySelectorAll('#opts .opt.right').length, ticks: document.querySelectorAll('#ticks i.cur').length }));
    ok(!after.on && after.answered === 0 && after.ticks === 1, 'borders: a tap goes on to the next question');
    const s = await ls(p, 'digi-borders-v1');
    ok(s.cur && s.cur.i === 2 && s.cur.ans.length === 2 && s.cur.pts === 50 && s.cur.ans[0].h === true && s.cur.ans[1].ok === false, `borders: scores and the saved round as before (${JSON.stringify(s.cur && { i: s.cur.i, pts: s.cur.pts })})`);
    // the big map after a wrong answer, on a small phone in the dark: still inside the screen
    ok(!p.errs.length, 'borders: no page errors ' + p.errs.join(' | '));
    await ctx.close();
    const d = await open(b, F.borders, { scheme: 'dark', width: 320, height: 568 });
    await tap(d.p, d.p.locator('#playCard')); await wait(d.p, 1500);
    const q0 = P.qs[0], n0 = await d.p.locator('#opts .opt').allTextContents();
    await tap(d.p, d.p.locator('#opts .opt').nth(n0.findIndex(n => n !== q0.n))); await wait(d.p, 1200);
    const r = await d.p.evaluate(() => { const c = document.querySelector('#bigMap .bm-card').getBoundingClientRect(), g = document.querySelector('#bigMap .bm-go').getBoundingClientRect(); return { l: c.left, r: c.right, b: g.bottom, vw: innerWidth, vh: innerHeight }; });
    ok(r.l >= 0 && r.r <= r.vw && r.b <= r.vh, `borders: on a 320×568 phone the big map and its button fit (${JSON.stringify(r)})`);
    await d.ctx.close();
  },
  async 'start:teach'(b) {
    // app #288 (4 Dec 2026, draft for Alec): GIVEN a puzzle you haven't started, WHEN its open page shows, THEN under the
    // house line the card says the type's one teaching line (Mini and Sweep have none), the house line itself unchanged
    const S = require('../standfirst');
    const want = { doku: 'Sudoku with letters, not numbers.', path: 'Tap the 1 or the 36 to grow from either end.',
      link: 'Three right gets a ‘one away’. Guessing the same four twice costs nothing.', tally: 'Each cage must make its number: 12× means multiply to 12.',
      mini: null, sweep: null };
    for (const [t, line] of Object.entries(want)) {
      const { ctx, p } = await open(b, F[t], { width: 320, height: 568 });
      const r = await p.evaluate(() => { const q = s => document.querySelector(s), go = q('#dnPlay').getBoundingClientRect();
        return { line: (q('.dn-start-card h2+p') || {}).textContent, teach: (q('.dn-start-card .dn-start-teach') || {}).textContent || null,
          n: document.querySelectorAll('.dn-start-teach').length, play: Math.round(go.bottom), vh: innerHeight,
          lines: [...document.querySelectorAll('.dn-start-card h2~p')].map(e => Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight))) }; });
      ok(r.teach === line && r.n === (line ? 1 : 0) && (t === 'link' ? r.line.startsWith(S.link(0)) : r.line === S.TEXT[t]),
        `start: ${t} teaches ${line ? `"${r.teach}"` : 'nothing extra'} under "${r.line}"`);
      // measured, not asserted: the site's start card scrolls on a short phone (SITE.md › Small phones), and #288 asks
      // to be told rather than shrink the text if a line pushes Play below the fold
      console.log(`  info  start: ${t} at 320×568: Play's bottom at ${r.play} of ${r.vh}${r.play > r.vh ? ' (below the fold)' : ''}; card lines ${r.lines.join(' + ')}`);
      await ctx.close();
    }
    const { ctx, p } = await open(b, F.borders, { width: 320, height: 568 }); await wait(p, 800);
    const r = await p.evaluate(() => { const go = document.getElementById('playGo').getBoundingClientRect();
      return { line: (document.getElementById('playStatus') || {}).textContent, teach: (document.getElementById('playTeach') || {}).textContent,
        lines: ['playStatus', 'playTeach'].map(id => { const e = document.getElementById(id); return e ? Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)) : 0; }),
        n: document.querySelectorAll('#playTeach').length, play: Math.round(go.bottom), vh: innerHeight }; });
    ok(r.line === S.TEXT.borders && r.teach === 'Stuck? Show on map for half points.' && r.n === 1, `start: borders teaches "${r.teach}" under "${r.line}"`);
    console.log(`  info  start: borders at 320×568: Play's bottom at ${r.play} of ${r.vh}${r.play > r.vh ? ' (below the fold)' : ''}; card lines ${r.lines.join(' + ')}`);
    await ctx.close();
  },
  async 'start:house-line'(b) {
    // Alec, 8 Nov 2026: GIVEN a puzzle you haven't started, WHEN its open page shows, THEN the card says the house line
    // (tools/standfirst.js) and the old rule sentence, counts and all, leads How to play; a paused round keeps its progress line
    const fs = require('node:fs'), path = require('node:path'), S = require('../standfirst'), { parseDnPuzzle } = require('../puzzle-json');
    const src = f => fs.readFileSync(path.join(__dirname, '..', '..', 'reports', f), 'utf8');
    const grid = { mini: [F.mini, /^Ten clues, across and down\./], doku: [F.doku, /^Place the \w+ letter tiles/], sweep: [F.sweep, /^Clear the board without hitting one of the seven mines\./],
      path: [F.path, /^Join 1 to 36/], link: [F.link, /^Sixteen words, four hidden groups of four\./], tally: [F.tally, /^Fill the grid with 1 to 4/],
      doku32: ['2026-08-14-logic-doku-0032.html', /^Place the \w+ letter tiles/] };
    for (const [k, [file, rule]] of Object.entries(grid)) {
      const t = k === 'doku32' ? 'doku' : k, P = parseDnPuzzle(src(file), file);
      const want = t === 'link' ? S.link((P.traps || []).length) : S.TEXT[t];
      const { ctx, p } = await open(b, file);
      const r = await p.evaluate(() => ({ line: (document.querySelector('.dn-start-card h2+p') || {}).textContent, how: [...document.querySelectorAll('.dn-how p')].map(e => e.textContent) }));
      ok(r.line === want && rule.test(r.how[0] || '') && r.how.length >= 3, `start: ${k} opens on "${r.line}", How to play starts "${(r.how[0] || '').slice(0, 50)}…"`);
      await ctx.close();
    }
    const own = { tangle: [F.tangle, /^90 seconds\. Longer words score more; the \w+-letter word scores double\.$/], borders: [F.borders, /^Ten country outlines, easiest first\./], reckon: [F.reckon, /^Ten numbers to guess/] };
    for (const [t, [file, rule]] of Object.entries(own)) {
      const { ctx, p } = await open(b, file); await wait(p, 800);
      const r = await p.evaluate(() => ({ line: (document.getElementById('playStatus') || {}).textContent, how: [...document.querySelectorAll('.how p')].map(e => e.textContent) }));
      ok(r.line === S.TEXT[t] && rule.test(r.how[0] || '') && r.how.length >= 3, `start: ${t} opens on "${r.line}", How to play starts "${(r.how[0] || '').slice(0, 50)}…"`);
      if (t === 'reckon') ok(!/^Ten numbers/.test(r.how[2] || '') && r.how.length === 4, `start: reckon keeps its three own How to play paragraphs after the rule (${r.how.length})`);
      await ctx.close();
    }
    // a Borders round part-played keeps its progress line, not the house line
    const { ctx, p } = await open(b, F.borders);
    const id = await p.evaluate(() => window.DN_PUZZLE.id);
    await ctx.addInitScript(id => { if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1');
      localStorage.setItem('digi-borders-v1', JSON.stringify({ v: 1, done: {}, cur: { id, i: 2, ans: [{ ok: true }, { ok: true }], pts: 200, run: 2, secs: 20 } })); }, id);
    await p.reload(); await wait(p, 1200);
    ok(await text(p, '#playStatus') === 'Question 3 of 10, 200 points so far.' && await text(p, '#playGo') === 'Resume', `start: a paused Borders keeps its progress line ("${await text(p, '#playStatus')}")`);
    await ctx.close();
  },
  async 'path:words'(b) {
    // AF-026: GIVEN a Path, WHEN it is read and played, THEN its words call the line a path; "thread" is left to Tangle
    const { ctx, p } = await open(b, F.path);
    const card = await p.evaluate(() => [...document.querySelectorAll('.dn-start-card p,.dn-how p')].map(e => e.textContent).join(' | '));
    ok(/Join 1 to 36 in one unbroken path, through every given number\./.test(card) && /grow the path from either end/.test(card) && /checkpoints the path must pass through/.test(card) && !/thread/i.test(card),
      `path: start card rule and How to play say path ("${card.slice(0, 80)}…")`);
    await play.start(p);
    const P = await play.puzzle(p), at = {}; P.solution.forEach((row, r) => row.forEach((v, c) => at[v] = [r, c]));
    await tap(p, p.locator('#grid .cell').nth(at[1][0] * 6 + at[1][1])); await wait(p, 300);
    const far = P.solution.flat().findIndex((v, i) => { const r = Math.floor(i / 6), c = i % 6; return Math.abs(r - at[1][0]) > 1 || Math.abs(c - at[1][1]) > 1; });
    await tap(p, p.locator('#grid .cell').nth(far)); await wait(p, 300);
    ok(await text(p, '#msg') === 'Not next to the active end — the path grows one square at a time.', `path: play message "${await text(p, '#msg')}"`);
    await tap(p, p.locator('#grid .cell').nth(at[1][0] * 6 + at[1][1])); await wait(p, 300);
    const m = await text(p, '#msg');
    ok(!/thread/i.test(m), `path: no "thread" in "${m}"`);
    const meta = await p.evaluate(() => [document.querySelector('meta[name="dn:standfirst"]').content, document.querySelector('meta[property="og:description"]').content]);
    ok(meta.every(t => t === require('../standfirst').TEXT.path), 'path: the card line is the house blurb, released days too (7 Nov 2026)');
    ok(!p.errs.length, 'path: no page errors ' + p.errs.join(' | '));
    await ctx.close();
  },
  async 'finish:mini'(b) {
    const ev = []; const { ctx, p } = await open(b, F.mini, { events: ev });
    await play.grid(p);
    await sheetChecks(p, ev, { type: 'mini', ids: ['winTitle', 'winTime', 'winStreak', 'winBest'],
      shareRe: /^✏️ Mini #99, 18 Oct — \d:\d\d$/,
      endCheck: x => ok(x && x.outcome === 'solved' && x.secs > 0, `mini: tracker read solved in ${x && x.secs}s`) });
    ok(await text(p, '#winTitle') === 'Solved' && /^\d:\d\d$/.test(await text(p, '#winTime')), 'mini: Solved, time as 0:00');
    ok(await text(p, '.fin-note') === 'No checks, no reveals.', 'mini: note');
    ok(await p.locator('.fin-grid.g5 i').count() === 25, 'mini: solved grid in the recap');
    await shareClipboard(p, ctx, 'mini', 'Can you beat me?');
    await reopen(p, ev, 'mini');
    ok(await text(p, '.fin-streak') === '🔥 1-day Mini streak', 'mini: reopened sheet shows the streak');
    ok(!p.errs.length, 'mini: no page errors ' + p.errs.join(' | '));
    await ctx.close();
    await shareNative(b, F.mini, p2 => play.grid(p2), 'mini', 'Can you beat me?');
  },
  async 'track:app-inst'(b) {
    /* Inside the Daily Noodle app's WebView (window.__DN_APP = 2 before load) page views carry inst 2 (25 Oct 2026) */
    const ev = [], ctx = await newPhone(b, { events: ev });
    await ctx.addInitScript(() => { window.__DN_APP = 2; });
    const { p } = await open(b, F.mini, { ctx, events: ev });
    await play.grid(p);
    const pv = ev.find(e => e.ev === 'page_view');
    ok(pv && pv.x && pv.x.inst === 2, `track: an app page view carries inst 2 (got ${pv && pv.x && pv.x.inst})`);
    ok(ends(ev).length === 1, 'track: the app play still logs its puzzle_end');
    await ctx.close();
    const ev2 = []; const r2 = await open(b, F.mini, { events: ev2 });
    await play.grid(r2.p);
    const pv2 = ev2.find(e => e.ev === 'page_view');
    ok(pv2 && pv2.x && pv2.x.inst === 0, `track: a browser page view still carries inst 0 (got ${pv2 && pv2.x && pv2.x.inst})`);
    await r2.ctx.close();
  },
  async 'doku:full-wrong'(b) {
    /* a full grid that isn't today's answer says so (19 Oct 2026); sending a letter back clears it */
    const { ctx, p } = await open(b, F.doku);
    await play.start(p);
    const P = await play.puzzle(p), locked = new Set((P.locked || []).map(([r, c]) => `${r - 1},${c - 1}`));
    const cells = []; for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) if (P.grid[r][c] !== '#' && !locked.has(`${r},${c}`)) cells.push([r, c]);
    const L = ([r, c]) => P.grid[r][c], j = cells.findIndex(x => L(x) !== L(cells[0]));
    const want = cells.map(L); [want[0], want[j]] = [want[j], want[0]];   // swap two different letters: full, but wrong
    for (let k = 0; k < cells.length; k++) { const [r, c] = cells[k]; await tap(p, p.locator('#grid .cell').nth(r * 5 + c)); await wait(p, 200); await p.keyboard.press(want[k].toLowerCase()); await wait(p, 400); }
    await wait(p, 800);
    const m = await text(p, '#msg');
    ok(/full, but 2 squares aren.t today.s answer/.test(m), `doku: a full wrong grid says so (${m})`);
    ok(!(await play.boxOn(p)), 'doku: no win on a full wrong grid');
    await tap(p, p.locator('#grid .cell').nth(cells[0][0] * 5 + cells[0][1])); await wait(p, 600);
    ok((await text(p, '#msg')) === '', `doku: the note clears once a letter goes back (${await text(p, '#msg')})`);
    ok(!p.errs.length, 'doku: no page errors ' + p.errs.join(' | '));
    await ctx.close();
  },
  async 'finish:doku'(b) {
    const ev = []; const { ctx, p } = await open(b, F.doku, { events: ev });
    await play.grid(p);
    await sheetChecks(p, ev, { type: 'doku', ids: ['winTitle', 'winTime', 'winStreak', 'winBest'],
      shareRe: /^🔢 Doku #97, 18 Oct — \d:\d\d$/,
      endCheck: x => ok(x && x.outcome === 'solved', `doku: tracker read ${x && x.outcome}`) });
    ok(await text(p, '.fin-note') === 'All twelve tiles placed.', 'doku: note');
    ok(await p.locator('.fin-grid i.giv').count() === 5, 'doku: five given letters shaded');
    await shareClipboard(p, ctx, 'doku', 'Can you beat me?');
    await reopen(p, ev, 'doku');
    ok(!p.errs.length, 'doku: no page errors ' + p.errs.join(' | '));
    await ctx.close();
    await shareNative(b, F.doku, p2 => play.grid(p2), 'doku', 'Can you beat me?');
  },
  async 'finish:sweep'(b) {
    const ev = []; const { ctx, p } = await open(b, F.sweep, { events: ev });
    await play.sweep(p);
    ok(!/replay/i.test(await text(p, '#winSub')), 'sweep: first win is not labelled replay');
    await sheetChecks(p, ev, { type: 'sweep', ids: ['winTitle', 'winTime', 'winStreak', 'winBest'],
      shareRe: /^💣 Sweep 18 Oct — swept in \d:\d\d$/,
      endCheck: x => ok(x && x.outcome === 'solved', `sweep: tracker read ${x && x.outcome}`) });
    ok(await text(p, '#winTitle') === 'Swept' && await text(p, '.fin-note') === 'All seven mines found.', 'sweep: Swept, note');
    ok(await p.locator('#hint').count() === 0, 'sweep: no Hint button (removed 21 Nov 2026)');
    ok(await p.locator('.fin-grid.sw i.flag').count() === 7, 'sweep: board with seven flags');
    await shareClipboard(p, ctx, 'sweep', 'Can you beat me?');
    await reopen(p, ev, 'sweep');
    ok(!p.errs.length, 'sweep: no page errors ' + p.errs.join(' | '));
    await ctx.close();
    await shareNative(b, F.sweep, p2 => play.sweep(p2), 'sweep', 'Can you beat me?');
  },
  async 'finish:sweep-boom'(b) {
    const ev = []; const { ctx, p } = await open(b, F.sweep, { events: ev });
    await play.sweep(p, { boom: true });
    ok(await text(p, '#winTitle') === 'Boom.' && ends(ev)[0] && ends(ev)[0].x.outcome === 'failed', 'sweep: loss keeps the exact title and logs failed');
    ok(/^💥 Sweep 18 Oct — boom$/.test(await text(p, '.fin-share-text')) && await p.locator('.fin-grid.sw i.boom').count() === 1, 'sweep: boom share line and the mine marked');
    await tap(p, p.locator('.fin > .fin-link').first());
    // wait for the result (up to 5 s) rather than a fixed 800 ms, which the parallel release suite sometimes outran (#302, 21 Dec 2026)
    const replayed = await p.waitForFunction(() => !document.getElementById('winModal').classList.contains('fin-open') && (document.getElementById('rank') || {}).textContent.trim() === '· replay', null, { timeout: 5000 }).then(() => true, () => false);
    ok(replayed, 'sweep: Play again closes the sheet and marks the replay');
    await ctx.close();
  },
  async 'finish:path'(b) {
    const ev = []; const { ctx, p } = await open(b, F.path, { events: ev });
    await play.path(p);
    await sheetChecks(p, ev, { type: 'path', boxId: 'modal', ids: ['winTitle', 'statTime', 'statStreak'],
      shareRe: /^〰️ Path #92, 18 Oct — \d:\d\d$/,
      endCheck: x => ok(x && x.outcome === 'solved' && x.secs > 0, `path: tracker read solved in ${x && x.secs}s`) });
    // AF-026 (29 Oct 2026): Path calls its line a path, not a thread
    ok(await text(p, '#winTitle') === 'Path complete' && await text(p, '.fin-note') === 'Every square, one to 36.', 'path: title and note');
    ok(await p.locator('#hintBtn').count() === 0, 'path: no Hint button (removed 21 Nov 2026)');
    ok(await p.locator('.fin-path .fin-grid i').count() === 36 && await p.locator('.fin-path polyline').count() === 1, 'path: the path in the recap');
    ok(await text(p, '.fin-recap h3') === 'The path', `path: recap heading "${await text(p, '.fin-recap h3')}"`);
    await shareClipboard(p, ctx, 'path', 'Can you beat me?');
    await reopen(p, ev, 'path', 'modal');
    ok(await text(p, '.fin-streak') === '🔥 1-day Path streak', 'path: reopened sheet keeps the streak');
    ok(!p.errs.length, 'path: no page errors ' + p.errs.join(' | '));
    await ctx.close();
    await shareNative(b, F.path, p2 => play.path(p2), 'path', 'Can you beat me?');
  },
  /* ---------- streaks ---------- */
  async 'streak:doku-own'(b) {
    const ctx = await newPhone(b);
    await ctx.addInitScript(() => { if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1');
      localStorage.setItem('digi-mini-streak', JSON.stringify({ last: '2026-10-17', streak: 5, best: 5, dates: ['2026-10-17'], tz: 'L' }));
      localStorage.setItem('digi-doku-v1', JSON.stringify({ v: 1, done: { 'DP·LEXI·0095': { s: 40, d: '2026-10-16' }, 'DP·LEXI·0096': { s: 50, d: '2026-10-17' } } })); });
    const { p } = await open(b, F.doku, { ctx });
    ok(await text(p, '#streak') === '2', `doku: streak rebuilt from its own results (${await text(p, '#streak')})`);
    await play.grid(p);
    const d = await ls(p, 'digi-doku-streak'), m = await ls(p, 'digi-mini-streak');
    ok(d && d.streak === 3 && d.best === 3 && d.last === '2026-10-18', 'doku: solving today takes its own streak to 3');
    ok(m && m.streak === 5 && m.last === '2026-10-17', 'doku: the Mini streak is left alone');
    await ctx.close();
  },
  async 'streak:overall-run'(b) {
    const ctx = await newPhone(b);
    await ctx.addInitScript(() => { if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1');
      localStorage.setItem('digi-mini-v1', JSON.stringify({ v: 1, done: { 'DP·MINI·0097': { s: 30, d: '2026-10-16' } } }));
      localStorage.setItem('digi-borders-v1', JSON.stringify({ v: 1, done: { 'DP·BORD·0013': { c: 6, p: 500, on: '2026-10-17' } } })); });
    const { p } = await open(b, F.link, { ctx });
    await play.link(p, { wrong: 0 });
    // AF-019 took the run sentence off the sheet; the run it counted is still checked here and on Puzzles
    ok(await p.evaluate(() => window.dnFinish._test.overallRun()) === 3, `run: the sheet's overall run is 3 days`);
    await p.goto('https://dailynoodle.co.uk/puzzles.html'); await wait(p, 1500);
    ok(/3-day daily streak/.test(await text(p, '#run')), `run: Puzzles page "${await text(p, '#run')}"`);
    await ctx.close();
  },
  /* ---------- 29 Oct 2026: Link keeps its round and pauses while away (AF-029, R10, AF-028) ---------- */
  async 'link:waiting-clock'(b) {
    // GIVEN a fresh Link, WHEN it opens, THEN the clock reads 0:00 the house way, dimmed, and waits
    const { ctx, p } = await open(b, F.link);
    const t = await p.evaluate(() => { const e = document.getElementById('timer'); return { text: e.textContent, waiting: e.classList.contains('waiting'), op: +getComputedStyle(e).opacity }; });
    ok(t.text === '0:00' && t.waiting && t.op < 0.6, `link: clock waits at "${t.text}", dimmed (opacity ${t.op})`);
    // WHEN the start card is skipped (it failed to load), THEN the line under the board says what starts the clock
    await p.evaluate(() => { document.documentElement.classList.remove('dn-starting'); const c = document.querySelector('.dn-start'); if (c) c.hidden = true; });
    ok(await text(p, '#msg') === 'Starts when you tap a word', `link: "${await text(p, '#msg')}" under the board until the first tap`);
    await wait(p, 20000);
    ok(await text(p, '#timer') === '0:00', 'link: no time passes before the first tap');
    await tap(p, p.locator('#board .tile').first()); await wait(p, 3000);
    const after = await p.evaluate(() => { const e = document.getElementById('timer'); return { text: e.textContent, waiting: e.classList.contains('waiting') }; });
    ok(/^0:0[34]$/.test(after.text) && !after.waiting, `link: first tap starts the clock, undimmed (${after.text})`);
    ok(await text(p, '#msg') === '', 'link: the waiting line goes once the clock starts');
    ok(!p.errs.length, 'link: no page errors ' + p.errs.join(' | '));
    await ctx.close();
  },
  async 'link:pause-resume'(b) {
    const ev = []; const { ctx, p } = await open(b, F.link, { events: ev });
    const away = hide => p.evaluate(hide => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => hide ? 'hidden' : 'visible' });
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => hide });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hide);
    const secs = async () => { const [m, s] = (await text(p, '#timer')).split(':').map(Number); return m * 60 + s; };
    await play.start(p);
    const P = await play.puzzle(p), G = P.groups.map(g => g.members.map(m => m.toUpperCase()));
    const pick = async ws => { if (await p.locator('#board .tile.sel').count()) { await tap(p, p.locator('#clear')); await wait(p, 300); } for (const w of ws) { await tap(p, p.locator(`#board .tile[data-w="${w}"]`)); await wait(p, 300); }
      await tap(p, p.locator('#submit')); await wait(p, 1500); await p.waitForTimeout(1500); await wait(p, 400); };
    await pick(G[0]);                                  // one group found
    await pick([G[1][0], G[1][1], G[1][2], G[2][0]]);  // one mistake ("one away")
    await tap(p, p.locator(`#board .tile[data-w="${G[3][0]}"]`)); await wait(p, 300);   // a tile left selected
    const before = await secs();
    // GIVEN a round part-played, WHEN the page goes away for five minutes, THEN the clock stands still
    await away(true); await wait(p, 300000); await away(false); await wait(p, 200);
    const back = await secs();
    ok(back >= before && back <= before + 1, `link: five minutes away cost no time (${before}s → ${back}s)`);
    await wait(p, 4000);
    ok(await secs() >= back + 3, 'link: the clock carries on on return');
    // the round is kept beside done, which stays untouched
    const s1 = await ls(p, 'digi-link-v1');
    ok(s1 && s1.v === 1 && s1.cur && s1.cur.id === P.id && JSON.stringify(s1.cur.f) === '[1]' && s1.cur.m === 1 && s1.cur.g.length === 2 && !(s1.done && s1.done[P.id]),
      `link: the unfinished round is kept in digi-link-v1.cur (${JSON.stringify(s1 && s1.cur && { f: s1.cur.f, m: s1.cur.m, s: s1.cur.s })})`);
    // WHEN the page is closed and reopened, THEN it shows the round paused with Resume, time unchanged
    await away(true); const kept = (await ls(p, 'digi-link-v1')).cur.s;
    await p.reload(); await wait(p, 1500);
    const card = await p.evaluate(() => ({ play: (document.getElementById('dnPlay') || {}).textContent, shown: !!document.querySelector('.dn-start') && !document.querySelector('.dn-start').hidden,
      rule: (document.querySelector('.dn-start-card h2+p') || {}).textContent }));
    ok(card.shown && card.play === 'Resume' && /^Paused at \d+:\d\d\. One group found so far/.test(card.rule || ''), `link: reopening offers Resume ("${card.rule}")`);
    await wait(p, 60000);
    ok(await secs() === kept, `link: the paused clock stays at ${kept}s while the card is up`);
    ok(await p.evaluate(() => document.getElementById('timer').classList.contains('waiting')), 'link: the paused clock is dimmed');
    await tap(p, p.locator('#dnPlay')); await wait(p, 600);
    const st = await p.evaluate(() => ({ bands: document.querySelectorAll('#board .band').length, tiles: document.querySelectorAll('#board .tile').length,
      sel: document.querySelectorAll('#board .tile.sel').length, pips: document.querySelectorAll('#pips .pip.gone').length }));
    ok(st.bands === 1 && st.tiles === 12 && st.sel === 0 && st.pips === 1, `link: resumed with 1 group, 12 tiles, nothing selected, 1 mistake (${JSON.stringify(st)})`);
    ok(await secs() >= kept && await secs() <= kept + 1, 'link: Resume carries on from the saved time');
    // the same guess again still costs nothing after the reload
    await pick([G[1][0], G[1][1], G[1][2], G[2][0]]);
    ok(await p.locator('#pips .pip.gone').count() === 1, 'link: a guess tried before leaving is still "already tried"');
    await pick(G[1]); await pick(G[2]); await pick(G[3]);
    await wait(p, 4000); await p.waitForTimeout(1500); await wait(p, 2000);
    const s2 = await ls(p, 'digi-link-v1'), rec = s2.done && s2.done[P.id];
    ok(rec && rec.o === 'win' && rec.m === 1 && JSON.stringify(rec.r) === '[1,2,3,4]' && rec.g.length === 5 && !s2.cur, `link: the finish is saved as before and the round is cleared (${JSON.stringify(rec)})`);
    const total = rec ? rec.t.split(':').reduce((m, s) => +m * 60 + +s) : 1e9;
    ok(total < 60, `link: the finished time leaves out the time away (${rec && rec.t})`);
    ok(/^🔗 Link #71, 18 Oct — 🟩❌🟦🟨⬛ · \d:\d\d$/.test(await text(p, '.fin-share-text')), 'link: the share line is unchanged in form');
    ok(ends(ev).length === 1 && ends(ev)[0].x.mistakes === 1 && ends(ev)[0].x.outcome === 'solved', 'link: one puzzle_end, solved, 1 mistake');
    ok(!p.errs.length, 'link: no page errors ' + p.errs.join(' | '));
    await ctx.close();
  },
  async 'link:round-kept-loss'(b) {
    // GIVEN a round kept with three mistakes, WHEN it is resumed and lost, THEN the loss is saved as before and the round cleared
    const { ctx, p } = await open(b, F.link);
    await play.start(p);
    const P = await play.puzzle(p), G = P.groups.map(g => g.members.map(m => m.toUpperCase()));
    const pick = async ws => { if (await p.locator('#board .tile.sel').count()) { await tap(p, p.locator('#clear')); await wait(p, 300); } for (const w of ws) { await tap(p, p.locator(`#board .tile[data-w="${w}"]`)); await wait(p, 300); }
      await tap(p, p.locator('#submit')); await wait(p, 1500); await p.waitForTimeout(1500); await wait(p, 400); };
    const W = [[G[1][0], G[1][1], G[1][2], G[2][0]], [G[1][0], G[1][1], G[2][0], G[2][1]], [G[1][0], G[2][0], G[3][0], G[3][1]], [G[2][1], G[2][2], G[3][0], G[1][3]]];
    for (const w of W.slice(0, 3)) await pick(w);
    await p.reload(); await wait(p, 1500); await play.start(p);
    ok(await p.locator('#pips .pip.gone').count() === 3, 'link: three mistakes kept over a reload');
    await pick(W[3]); await wait(p, 4000); await p.waitForTimeout(1500); await wait(p, 2000);
    const s = await ls(p, 'digi-link-v1'), rec = s.done && s.done[P.id];
    ok(rec && rec.o === 'loss' && rec.m === 4 && rec.g.length === 4 && !s.cur, `link: loss saved, round cleared (${JSON.stringify(rec)})`);
    ok(await text(p, '#winTitle') === 'So close.', 'link: loss title unchanged');
    // no replays from 15 Nov 2026 (was: Play again, then "a replay is never kept as a round")
    await p.reload(); await wait(p, 1500);
    ok(await p.locator('#board .tile').count() === 0 && !(await ls(p, 'digi-link-v1')).cur, 'link: the reopened loss stays finished, with no round kept');
    ok(!p.errs.length, 'link: no page errors ' + p.errs.join(' | '));
    await ctx.close();
  },
  async 'link:one-left'(b) {
    // App #289 (4 Dec 2026): with one mistake left the line says so in words, not only by the last pip
    const { ctx, p } = await open(b, F.link);
    await play.start(p);
    const P = await play.puzzle(p), G = P.groups.map(g => g.members.map(m => m.toUpperCase()));
    const ONE = 'One mistake left. Choose carefully.';
    const tapW = async w => { await tap(p, p.locator(`#board .tile[data-w="${w}"]`)); await wait(p, 300); };
    const pick = async ws => { if (await p.locator('#board .tile.sel').count()) { await tap(p, p.locator('#clear')); await wait(p, 300); } for (const w of ws) await tapW(w);
      await tap(p, p.locator('#submit')); await wait(p, 300); };
    const W = [[G[1][0], G[1][1], G[1][2], G[2][0]], [G[1][0], G[1][1], G[2][0], G[2][1]], [G[1][0], G[2][0], G[3][0], G[3][1]]];
    // GIVEN two mistakes, WHEN the line clears, THEN it stays blank (two left is not the warning)
    await pick(W[0]); await wait(p, 3200); await pick(W[1]); await wait(p, 3200); await tapW(W[1][0]);   // a wrong four stays held: let one go
    ok(await text(p, '#msg') === '', `link: two mistakes left keeps the line blank ("${await text(p, '#msg')}")`);
    // WHEN the third mistake lands, THEN its verdict has the line for its moment
    await pick(W[2]);
    ok(await text(p, '#msg') === 'Not a group', `link: the third mistake's verdict shows first ("${await text(p, '#msg')}")`);
    // WHEN a tile is tapped and the verdict's time is up, THEN the line says one mistake is left, in plain style
    await tapW(W[2][0]); await wait(p, 3200);
    ok(await text(p, '#msg') === ONE, `link: one left is said in words ("${await text(p, '#msg')}")`);
    ok(await p.evaluate(() => document.getElementById('msg').className) === 'msg', 'link: the warning is a plain line, not a verdict pill');
    // WHEN Deselect is pressed or a right four lands, THEN the warning stays
    await tap(p, p.locator('#clear')); await wait(p, 300);
    ok(await text(p, '#msg') === ONE, 'link: Deselect keeps the warning');
    for (const w of G[0]) await tapW(w);
    await tap(p, p.locator('#submit')); await wait(p, 1500); await p.waitForTimeout(1500); await wait(p, 400);
    ok(await p.locator('#board .band').count() === 1 && await text(p, '#msg') === ONE, `link: a right four keeps the warning ("${await text(p, '#msg')}")`);
    // WHEN the page is reopened, THEN the paused line shows, and the warning returns once play carries on
    await p.reload(); await wait(p, 1500); await play.start(p); await wait(p, 300);
    ok(await text(p, '#msg') === ONE, `link: a resumed round with three mistakes says so ("${await text(p, '#msg')}")`);
    ok(!p.errs.length, 'link: no page errors ' + p.errs.join(' | '));
    await ctx.close();
  },
  /* ---------- 29 Oct 2026: Tangle flashes green for every accepted word, gold for the star (AF-027) ---------- */
  async 'tangle:flash-colours'(b) {
    const { ctx, p } = await open(b, F.tangle);
    const P = await play.puzzle(p);
    await tap(p, p.locator('#playCard')); await wait(p, 4500);
    const say = async w => { for (const ch of w) await p.keyboard.press(ch); await p.keyboard.press('Enter');
      return p.evaluate(() => ({ good: document.querySelectorAll('#board .tile.good').length, gold: document.querySelectorAll('#board .tile.gold').length,
        meh: document.querySelectorAll('#board .tile.meh').length, bonus: document.querySelectorAll('#board .tile.bonus').length,
        bg: (document.querySelector('#board .tile.good, #board .tile.gold, #board .tile.meh') || {}).className, toast: document.getElementById('toast').textContent })); };
    const settle = () => wait(p, 600);
    const main = P.main.filter(w => w !== P.star).sort((a, b) => a.length - b.length)[0], rare = P.bonus.slice().sort((a, b) => a.length - b.length)[0];
    let f = await say(main);
    ok(f.good > 0 && !f.gold && !f.meh, `tangle: a common word flashes green (${main}: ${f.good} tiles)`);
    ok(f.toast === '+' + (main.length - 2) + ' ' + main.toUpperCase(), `tangle: common word message "${f.toast}"`);
    await settle();
    ok(await p.locator('#board .tile.good').count() === 0, 'tangle: the flash clears after about 420 ms');
    f = await say(rare);
    ok(f.good > 0 && !f.gold && !f.bonus && !f.meh, `tangle: a rarer word flashes green too, not yellow (${rare})`);
    ok(f.toast === '+' + (rare.length - 2) + ' ' + rare.toUpperCase() + ' · rarer word', `tangle: rarer word message "${f.toast}"`);
    await settle();
    f = await say(P.star);
    ok(f.gold === P.starPath.length && !f.good, `tangle: the star word flashes gold (${f.gold} tiles)`);
    ok(/^★ Longest word! \+\d+$/.test(f.toast), `tangle: star message "${f.toast}"`);
    await settle();
    f = await say(main);
    ok(f.meh > 0 && !f.good && f.toast === 'Already found', 'tangle: already found stays the grey flash');
    await settle();
    const bad = P.tiles.slice(0, 3).join('').toLowerCase();
    if (!P.main.includes(bad) && !P.bonus.includes(bad)) { f = await say(bad); ok(f.meh > 0 && f.toast === "Not in today's list", `tangle: not in the list stays grey (${bad})`); }
    await settle();
    ok(!p.errs.length, 'tangle: no page errors ' + p.errs.join(' | '));
    await ctx.close();
  },
  /* ---------- 29 Oct 2026: Mini typing skips filled squares (AF-031) ---------- */
  async 'mini:skip-filled'(b) {
    // 18 Oct Mini: BOX / TAX / ARISE / DUE / TEN across; BAR / OXIDE / TAP / FEE / SUN down
    const { ctx, p } = await open(b, F.mini);
    await play.start(p);
    const at = () => p.evaluate(() => { const c = document.querySelector('#grid .cell.active'); return c ? c.dataset.r + ',' + c.dataset.c + ' ' + (document.querySelector('#cluebar b') || {}).textContent : ''; });
    const type = async s => { for (const ch of s) { await p.keyboard.press(ch); await wait(p, 120); } };
    const cell = (r, c) => p.locator('#grid .cell').nth(r * 5 + c);
    ok(await at() === '0,1 1A', `mini: starts on 1A (${await at()})`);
    await type('box');
    ok(await at() === '1,0 3A', `mini: a full word moves to the next clue with a gap, at its first gap (${await at()})`);
    await type('tax');
    ok(await at() === '2,0 5A', `mini: then 5A (${await at()})`);
    // GIVEN 2D OXIDE with its X already in from 3A, WHEN O is typed, THEN the cursor skips the X
    await tap(p, cell(0, 2)); await wait(p, 200); await tap(p, cell(0, 2)); await wait(p, 200);
    ok(await at() === '0,2 2D', `mini: tapping a filled square selects it (${await at()})`);
    await type('o');
    ok(await at() === '2,2 2D', `mini: typing skips the filled X and lands on the next empty square (${await at()})`);
    ok(await p.evaluate(() => document.querySelectorAll('#grid .cell')[7].textContent.replace(/\d/g, '')) === 'X', 'mini: the crossing letter is kept');
    await type('ide');
    ok(await at() === '2,0 3D', `mini: a full down word moves to the next clue in the bar's order with a gap (${await at()})`);
    // Backspace unchanged: on an empty square it steps back one and clears it
    await p.keyboard.press('Backspace'); await wait(p, 150);
    ok(await at() === '1,0 3D' && await p.evaluate(() => document.querySelector('#grid .cell:nth-child(6) .ltr').textContent) === '', `mini: Backspace still steps back one square and clears it (${await at()})`);
    // the gap-wrap: earlier gaps in the same word come next when the end is full
    await tap(p, cell(4, 3)); await wait(p, 200); await tap(p, cell(4, 3)); await wait(p, 200);   // 6D, then a second tap turns it to 8A
    ok(await at() === '4,3 8A', `mini: on 8A's last square (${await at()})`);
    await type('n');
    ok(await at() === '4,1 8A', `mini: at a word's end, the cursor goes back to the word's first gap (${await at()})`);
    ok(!p.errs.length, 'mini: no page errors ' + p.errs.join(' | '));
    await ctx.close();
  },
  /* ---------- the five fixes of 18 Oct ---------- */
  async 'fix:tangle-yesterday'(b) {
    const { ctx, p } = await open(b, F.tangle);
    // Yesterday's answers left the Tangle home page on 7 Nov 2026 (as the app); the link stays hidden
    await wait(p, 800);
    ok(await p.locator('#yBtn').isHidden() && await p.locator('#homeToggles [role=switch]', { hasText: 'Sound' }).count() === 0, "tangle: no Yesterday's answers link or Sound switch on the home page");
    await ctx.close();
  },
  async 'fix:path-streak'(b) {
    const { ctx, p } = await open(b, F.path);
    await play.path(p);
    await p.reload(); await wait(p, 1200);
    ok(await text(p, '#streakn') === '1', 'path: streak survives reload');
    await p.close();
    const d2 = await open(b, F.path2, { ctx, time: '2026-10-19T09:00:00+01:00' });
    await play.path(d2.p);
    const s = await ls(d2.p, 'digi-path-streak');
    ok(s && s.streak === 2 && s.last === '2026-10-19', 'path: next day takes the streak to 2');
    await ctx.close();
  },
  async 'fix:london-day'(b) {
    const { ctx, p } = await open(b, F.mini, { time: '2026-10-18T12:00:00+01:00' });
    await play.grid(p); await p.close();
    const d2 = await open(b, F.mini2, { ctx, time: '2026-10-19T00:30:00+01:00' });
    await play.grid(d2.p);
    const s = await ls(d2.p, 'digi-mini-streak');
    ok(s && s.streak === 2 && s.last === '2026-10-19', 'mini: a 00:30 BST play counts for the London day');
    await ctx.close();
  },
};

async function run() {
  const fs=require('node:fs'),path=require('node:path');
  const names=require('./puzzle-plan').selection(Object.keys(TESTS),process.argv.slice(2));
  const timings=[],out=path.join(__dirname,'../../test-results',(process.env.DN_TEST_GROUP||'puzzles')+'-cases.json');
  fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,'[]\n');
  const b = await launch();
  try{for (const name of names) {
    const start=Date.now(),beforePass=pass,beforeFail=fail,beforeSkip=skipped,beforeKnown=known;
    console.log(name);
    try { await TESTS[name](b); } catch (e) { fail++; console.log('  FAIL threw:', e.message.split('\n')[0]); }
    timings.push({name,passed:pass-beforePass,failed:fail-beforeFail,...(skipped>beforeSkip?{skipped:skipped-beforeSkip}:{}),...(known>beforeKnown?{known:known-beforeKnown}:{}),seconds:+((Date.now()-start)/1000).toFixed(2)});
    fs.writeFileSync(out,JSON.stringify(timings,null,2)+'\n');
  }}finally{await b.close();}
  console.log(`\n${pass} passed, ${fail} failed` + (skipped ? `, ${skipped} skipped` : '') + (known ? `, ${known} known ${ENGINE_NOW} site bugs` : '') + ` (${ENGINE_NOW})`);
  process.exitCode=fail?1:0;
}
module.exports={TESTS};
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1;});
