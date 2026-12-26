// Read-only client for the public Daily Noodle website. This is the server's only data
// source: three fixed, public files on https://dailynoodle.co.uk, fetched with GET and no
// credentials. It never talks to a database, the app's backend or any other host, and it
// never sends anything a user typed (tools only take a type and a date).
import { SITE, TYPES, PAGE_PATH, isCalendarDate } from './types.js';

// The only paths the server ever requests.
export const FILES = {
  today: '/puzzles-today.json', // today's nine (tools/build-feed.js)
  feed: '/feed-lite.json',      // every released puzzle card (tools/puzzle-json.js)
  guide: '/how-to-play.html',   // the type guides (SITE.md › Puzzle guides)
};

const TTL = { today: 5 * 60e3, feed: 10 * 60e3, guide: 60 * 60e3 };
const MAX_BYTES = 4 * 1024 * 1024; // feed-lite.json is ~0.3 MB; anything far bigger is wrong
const TIMEOUT_MS = 8000;

export class SiteError extends Error {}

/**
 * @param {{ fetch?: typeof fetch, now?: () => number, base?: string }} [deps]
 *   fetch and now are injectable for tests; base is fixed to the live site in production.
 */
export function createSite({ fetch: doFetch = globalThis.fetch, now = Date.now, base = SITE } = {}) {
  const cache = new Map(); // key -> { at, value }

  async function get(key, parse) {
    const hit = cache.get(key);
    if (hit && now() - hit.at < TTL[key]) return hit.value;
    let res;
    try {
      res = await doFetch(base + FILES[key], {
        method: 'GET',
        redirect: 'error',
        credentials: 'omit',
        headers: { accept: key === 'guide' ? 'text/html' : 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (e) {
      if (hit) return hit.value; // a stale copy beats an error
      throw new SiteError(`could not reach the site (${e && e.name === 'TimeoutError' ? 'timed out' : 'network error'})`);
    }
    if (!res.ok) {
      if (hit) return hit.value;
      throw new SiteError(`the site answered ${res.status} for ${FILES[key]}`);
    }
    let text;
    try {
      const declared = Number(res.headers.get('content-length') || 0);
      if (declared > MAX_BYTES) throw new SiteError(`${FILES[key]} is unexpectedly large`);
      const bytes = await res.arrayBuffer();
      if (bytes.byteLength > MAX_BYTES) throw new SiteError(`${FILES[key]} is unexpectedly large`);
      text = new TextDecoder().decode(bytes);
    } catch (e) {
      if (hit) return hit.value;
      throw e instanceof SiteError ? e : new SiteError(`the site's answer was cut short (${e && e.name === 'TimeoutError' ? 'timed out' : 'read error'})`);
    }
    const value = parse(text);
    cache.set(key, { at: now(), value });
    return value;
  }

  return {
    /** Today's set: { today: 'YYYY-MM-DD', items: [{ type, id, name, path }] } (daily types only). */
    today: () => get('today', parseToday),
    /** Released puzzles: { today, items: [{ type, date, path, headline, standfirst, json }] }. */
    feed: () => get('feed', parseFeed),
    /** The how-to-play page's HTML. */
    guide: () => get('guide', (t) => t),
  };
}

function parseToday(text) {
  const d = parseJson(text, FILES.today);
  if (!d || !isCalendarDate(d.today) || !Array.isArray(d.items)) throw new SiteError(`${FILES.today} has an unexpected shape`);
  const items = d.items
    .filter((it) => it && TYPES.includes(it.type) && typeof it.path === 'string' && PAGE_PATH.test(it.path))
    .map((it) => ({ type: it.type, id: String(it.id || ''), name: String(it.name || ''), path: it.path }));
  return { today: d.today, items };
}

function parseFeed(text) {
  const d = parseJson(text, FILES.feed);
  if (!d || !Array.isArray(d.items)) throw new SiteError(`${FILES.feed} has an unexpected shape`);
  const items = d.items
    .filter((it) => it && TYPES.includes(it.type) && isCalendarDate(it.date) && typeof it.path === 'string' && PAGE_PATH.test(it.path))
    .map((it) => ({
      type: it.type, date: it.date, path: it.path,
      headline: String(it.headline || ''), standfirst: String(it.standfirst || ''),
      json: typeof it.json === 'string' ? it.json : null,
    }));
  return { today: isCalendarDate(d.today) ? d.today : null, items };
}

function parseJson(text, label) {
  try { return JSON.parse(text); } catch { throw new SiteError(`${label} is not valid JSON`); }
}
