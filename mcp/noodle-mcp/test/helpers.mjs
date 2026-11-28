// Shared test helpers: a stand-in for https://dailynoodle.co.uk built from this repo's own
// files (the same files the site publishes), and an MCP client wired straight to the handler.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createHandler } from '../src/server.js';

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const PKG = path.join(HERE, '..');
export const REPO = path.join(PKG, '..', '..');
const require = createRequire(import.meta.url);

const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8');

/** feed-lite.json as tools/puzzle-json.js writes it into the built site (not committed). */
export function feedLite() {
  const { parseDnPuzzle, jsonPath } = require(path.join(REPO, 'tools', 'puzzle-json.js'));
  const feed = JSON.parse(read('feed.json'));
  const items = [];
  for (const it of feed.items) {
    if (it.kind !== 'puzzle' || !it.type) continue;
    const html = read(it.path);
    const data = parseDnPuzzle(html, it.path);
    items.push({ path: it.path, type: it.type, id: it.id || '', date: it.date, headline: it.headline,
      standfirst: it.standfirst || '', read: it.read || '', mask: it.mask || '', json: data ? jsonPath(it.path) : null,
      band: (data && data.band) || '' });
  }
  return { built: feed.built, today: feed.today, count: items.length, items };
}

let liteCache;
/** The three files the server reads, as the live site serves them. */
export function siteFiles() {
  liteCache ||= JSON.stringify(feedLite());
  return {
    '/puzzles-today.json': read('puzzles-today.json'),
    '/feed-lite.json': liteCache,
    '/how-to-play.html': read('how-to-play.html'),
  };
}

/**
 * A fake fetch for https://dailynoodle.co.uk that records every call.
 * @param {{ files?: Record<string,string>, status?: number, fail?: boolean }} [opts]
 */
export function fakeFetch(opts = {}) {
  const files = opts.files || siteFiles();
  const calls = [];
  const f = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    if (opts.fail) throw new TypeError('fetch failed');
    const u = new URL(url);
    if (u.origin !== 'https://dailynoodle.co.uk') return new Response('wrong host', { status: 599 });
    if (opts.status) return new Response('error', { status: opts.status });
    const body = files[u.pathname];
    return body === undefined ? new Response('Not found', { status: 404 }) : new Response(body, { status: 200 });
  };
  f.calls = calls;
  return f;
}

/** The handler with a fake site, and a raw JSON-RPC POST helper. */
export function harness(opts = {}) {
  const fetch = fakeFetch(opts);
  const handle = createHandler({ fetch, onerror: () => {} });
  async function post(body, headers = {}) {
    const res = await handle(new Request('https://example.supabase.co/functions/v1/noodle-mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-06-18', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }));
    return res;
  }
  /** One JSON-RPC message's reply (JSON or a single SSE event). */
  async function rpc(method, params = {}, id = 1) {
    const res = await post({ jsonrpc: '2.0', id, method, params });
    return parseReply(await res.text());
  }
  return { fetch, handle, post, rpc };
}

export function parseReply(text) {
  const t = text.trim();
  if (t.startsWith('{')) return JSON.parse(t);
  const data = t.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('');
  return JSON.parse(data);
}

/** The text of a tool result. */
export const textOf = (r) => (r.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n');

export const TODAY = JSON.parse(read('puzzles-today.json'));
