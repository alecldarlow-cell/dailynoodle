#!/usr/bin/env node
'use strict';
/* IndexNow: tell Bing and the other IndexNow engines which pages went live (28 Nov 2026, issue #176).

   Bing feeds Copilot and is ChatGPT's search provider on record; IndexNow tells it (and Yandex,
   Naver, Seznam, Yep and others) about new and changed addresses within minutes, instead of
   waiting for a crawl. Google does not use IndexNow; it reads sitemap.xml as before.

   Two halves:
   1. tools/build-site.js calls writeKey(site): the key file <KEY>.txt at the site root, holding
      just the key. IndexNow fetches it to check that a ping comes from the site's owner. The key
      is public by design (anyone can read the file), so it lives here, in the code.
   2. .github/workflows/indexnow.yml runs `node tools/indexnow.js --state <file> --send` after each
      successful Build feed run. It is its own workflow, so it can never fail, delay or block a
      deploy. It reads the live sitemap.xml and the hub and guide pages (every sitemap address
      outside reports/), compares them with what the previous run saw (the state file, kept in an
      Actions cache), and posts only what went live or changed to api.indexnow.org:
        - a puzzle page new to the sitemap, or whose <lastmod> moved (a correction);
        - a hub or guide page whose content changed (a hash of the page).
      With no saved state (the first run, or a cache GitHub has cleared), it sends the pages dated
      that day plus every hub and guide page, never the whole archive.

   It never fails: any problem is a warning and exit 0. The state is saved only after IndexNow has
   accepted the list (200 or 202), or when there was nothing to send, so a missed ping is sent
   again by the next run. Without --send it prints the list and posts nothing (local runs, tests).

   Usage: node tools/indexnow.js [--state FILE] [--send]
*/
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');

const KEY = 'a31e7a128da20daef126539f44842683';
const HOST = 'dailynoodle.co.uk';
const ORIGIN = 'https://' + HOST;
const KEY_FILE = KEY + '.txt';
const KEY_LOCATION = ORIGIN + '/' + KEY_FILE;
const ENDPOINT = 'https://api.indexnow.org/indexnow';
const MAX_URLS = 10000;          // IndexNow's limit per post
const STATE_VERSION = 1;
const TIMEOUT_MS = 15000;

// 1. The key file, written into the built site by tools/build-site.js.
function writeKey(site) {
  fs.writeFileSync(path.join(site, KEY_FILE), KEY);
  return KEY_FILE;
}

// 2. The address list.
const unescapeXml = s => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
function parseSitemap(xml) {
  const out = [];
  for (const m of String(xml || '').matchAll(/<url>\s*<loc>([^<]+)<\/loc>\s*(?:<lastmod>([^<]*)<\/lastmod>\s*)?<\/url>/g))
    out.push({ loc: unescapeXml(m[1].trim()), lastmod: (m[2] || '').trim() });
  return out;
}
const onSite = loc => typeof loc === 'string' && loc.startsWith(ORIGIN + '/');
const isReport = loc => onSite(loc) && loc.slice(ORIGIN.length).startsWith('/reports/');
const hash = text => crypto.createHash('sha256').update(String(text)).digest('hex');

// What this run saw: every sitemap address with its lastmod, and a hash of each hub and guide page
// (null when the page could not be read, in which case the previous hash is carried forward).
function snapshot(entries, hubHashes, prev, at = new Date().toISOString()) {
  const urls = {}, hashes = {};
  for (const e of entries) if (onSite(e.loc)) urls[e.loc] = e.lastmod || '';
  const before = (prev && prev.v === STATE_VERSION && prev.hashes) || {};
  for (const loc of Object.keys(urls)) {
    if (isReport(loc)) continue;
    const h = hubHashes[loc] || before[loc];
    if (h) hashes[loc] = h;
  }
  const home = entries.find(e => e.loc === ORIGIN + '/');
  return { v: STATE_VERSION, at, today: (home && home.lastmod) || '', urls, hashes };
}

// The addresses to send: new or corrected puzzle pages, and changed hub and guide pages.
// Pure, so the unit tests can drive it (tools/tests/unit/indexnow.test.js).
function changedUrls(prev, next, hubHashes = {}) {
  const fresh = !prev || prev.v !== STATE_VERSION || !prev.urls || typeof prev.urls !== 'object';
  const hubs = [], reports = [];
  for (const [loc, lastmod] of Object.entries(next.urls || {})) {
    if (!onSite(loc)) continue;
    if (isReport(loc)) {
      const send = fresh ? Boolean(next.today) && lastmod === next.today
        : !Object.prototype.hasOwnProperty.call(prev.urls, loc) || prev.urls[loc] !== lastmod;
      if (send) reports.push(loc);
    } else {
      const now = hubHashes[loc];
      if (fresh || (now && now !== (prev.hashes || {})[loc])) hubs.push(loc);
    }
  }
  return [...new Set([...hubs, ...reports])].slice(0, MAX_URLS);
}

function payload(urls) {
  return { host: HOST, key: KEY, keyLocation: KEY_LOCATION, urlList: urls };
}

// 3. The run, with fetch passed in so the tests never touch the network.
function readState(file) {
  if (!file || !fs.existsSync(file)) return null;
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}
function saveState(file, state) {
  if (!file) return false;
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  fs.writeFileSync(file + '.tmp', JSON.stringify(state) + '\n');
  fs.renameSync(file + '.tmp', file);
  return true;
}
const bust = url => url + (url.includes('?') ? '&' : '?') + 'indexnow=' + Date.now();   // past the CDN's copy

async function run({ state: stateFile = null, send = false, fetch = globalThis.fetch, log = console.log, warn = defaultWarn } = {}) {
  const get = async url => {
    const r = await fetch(bust(url), { signal: AbortSignal.timeout(TIMEOUT_MS), redirect: 'follow' });
    return { status: r.status, text: r.ok ? await r.text() : '' };
  };
  try {
    const sm = await get(ORIGIN + '/sitemap.xml');
    const entries = sm.status === 200 ? parseSitemap(sm.text) : [];
    if (!entries.some(e => e.loc === ORIGIN + '/')) { warn('IndexNow: could not read the live sitemap (HTTP ' + sm.status + '); nothing sent'); return { sent: false, saved: false, urls: [] }; }
    const prev = readState(stateFile);
    const prevCount = prev && prev.urls ? Object.keys(prev.urls).length : 0;
    if (prevCount && entries.length < prevCount / 2) { warn(`IndexNow: the live sitemap lists ${entries.length} address(es), under half of last time's ${prevCount}; nothing sent`); return { sent: false, saved: false, urls: [] }; }
    const hubHashes = {};
    await Promise.all(entries.filter(e => onSite(e.loc) && !isReport(e.loc)).map(async e => {
      try { const r = await get(e.loc); if (r.status === 200) hubHashes[e.loc] = hash(r.text); } catch { /* carried forward */ }
    }));
    const next = snapshot(entries, hubHashes, prev);
    const urls = changedUrls(prev, next, hubHashes);
    log(`IndexNow: ${entries.length} address(es) in the live sitemap; ${prev ? 'compared with the run of ' + (prev.at || 'unknown time') : 'no earlier run saved, so sending the day\'s pages (' + (next.today || 'no date') + ') and every hub and guide page'}`);
    if (!urls.length) {
      log('IndexNow: nothing new or changed since the last run; nothing sent');
      return { sent: false, saved: send && saveState(stateFile, next), urls };
    }
    log(`IndexNow: ${urls.length} address(es) went live or changed:\n` + urls.map(u => '  ' + u).join('\n'));
    if (urls.length >= MAX_URLS) warn(`IndexNow: the list reached IndexNow's limit of ${MAX_URLS} addresses per post; any beyond it are not sent`);
    if (!send) { log('IndexNow: dry run (no --send); nothing sent'); return { sent: false, saved: false, urls }; }
    const key = await get(KEY_LOCATION);
    if (key.status !== 200 || key.text.trim() !== KEY) { warn(`IndexNow: the key file ${KEY_LOCATION} is not live (HTTP ${key.status}); nothing sent`); return { sent: false, saved: false, urls }; }
    const r = await fetch(ENDPOINT, {
      method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify(payload(urls)), signal: AbortSignal.timeout(2 * TIMEOUT_MS),
    });
    if (r.status === 200 || r.status === 202) {
      log(`IndexNow answered ${r.status}: ${urls.length} address(es) accepted`);
      summary(`IndexNow answered ${r.status}: ${urls.length} address(es) sent.`);
      let saved = false;
      try { saved = saveState(stateFile, next); } catch (e) { warn('IndexNow: sent, but this run\'s view was not saved (' + (e && e.message || e) + '); the next run may send the same addresses again'); }
      return { sent: true, status: r.status, saved, urls };
    }
    let body = ''; try { body = (await r.text()).slice(0, 300); } catch { /* none */ }
    warn(`IndexNow answered ${r.status}${body ? ': ' + body.replace(/\s+/g, ' ') : ''}; the next run sends these again`);
    return { sent: false, status: r.status, saved: false, urls };
  } catch (e) {
    warn('IndexNow: ' + (e && e.message || e) + '; nothing sent, the next run tries again');
    return { sent: false, saved: false, urls: [] };
  }
}

function defaultWarn(msg) { console.log((process.env.GITHUB_ACTIONS === 'true' ? '::warning::' : 'warning: ') + msg); }
function summary(line) {
  try { if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, line + '\n'); } catch { /* optional */ }
}

module.exports = { KEY, HOST, ORIGIN, KEY_FILE, KEY_LOCATION, ENDPOINT, MAX_URLS, STATE_VERSION, writeKey, parseSitemap, snapshot, changedUrls, payload, run };

if (require.main === module) {
  const args = process.argv.slice(2), at = args.indexOf('--state');
  run({ state: at >= 0 ? args[at + 1] : null, send: args.includes('--send') })
    .catch(e => defaultWarn('IndexNow: ' + (e && e.message || e)))
    .finally(() => { process.exitCode = 0; });
}
