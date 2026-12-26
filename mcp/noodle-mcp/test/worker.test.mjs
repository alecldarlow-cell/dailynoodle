// The Cloudflare Worker build: bundle it, then drive it the way Workers does (fetch(req, env)).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PKG, fakeFetch, parseReply, textOf, TODAY } from './helpers.mjs';

let worker;
before(async () => {
  execFileSync(process.execPath, [path.join(PKG, 'scripts', 'build-worker.mjs')], { stdio: 'pipe' });
  globalThis.fetch = fakeFetch();
  worker = (await import(pathToFileURL(path.join(PKG, 'dist', 'worker.js')).href + '?t=' + Date.now())).default;
});

const rpc = async (method, params = {}, env = {}) => parseReply(await (await worker.fetch(new Request('https://mcp.dailynoodle.co.uk/mcp', {
  method: 'POST',
  headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-06-18' },
  body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
}), env)).text());

test('WORKER-01 the bundle answers initialize and lists the three tools', async () => {
  const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } });
  assert.equal(init.result.serverInfo.name, 'daily-noodle');
  const list = await rpc('tools/list');
  assert.deepEqual(list.result.tools.map((t) => t.name).sort(), ['how_to_play', 'list_todays_puzzles', 'play_puzzle']);
});

test('WORKER-02 a tool call reads the site through the global fetch', async () => {
  const r = await rpc('tools/call', { name: 'list_todays_puzzles', arguments: {} });
  assert.match(textOf(r.result), /Daily Noodle puzzles for/);
  assert.ok(TODAY);
});

test('WORKER-03 the OpenAI challenge is the bare token when set, 404 when not', async () => {
  const url = 'https://mcp.dailynoodle.co.uk/.well-known/openai-apps-challenge';
  const none = await worker.fetch(new Request(url), {});
  assert.equal(none.status, 404);
  const set = await worker.fetch(new Request(url), { OPENAI_APPS_CHALLENGE: '  tok_123abc\n' });
  assert.equal(set.status, 200);
  assert.equal(await set.text(), 'tok_123abc');
  assert.match(set.headers.get('content-type'), /^text\/plain/);
});

test('WORKER-04 any path is the MCP endpoint; a plain GET describes the server', async () => {
  for (const p of ['/', '/mcp']) {
    const res = await worker.fetch(new Request('https://mcp.dailynoodle.co.uk' + p), {});
    assert.equal(res.status, 200);
    assert.equal((await res.json()).name, 'The Daily Noodle');
  }
  const robots = await worker.fetch(new Request('https://mcp.dailynoodle.co.uk/robots.txt'), {});
  assert.match(await robots.text(), /Disallow: \//);
});

// Workers' fetch throws on RequestInit fields it doesn't implement, which broke every tool call
// on the first deploy (28 Nov 2026). This fake behaves like it.
function workersLikeFetch(inner) {
  return async (url, init = {}) => {
    if ('credentials' in init) throw new Error("The 'credentials' field on 'RequestInitializerDict' is not implemented.");
    if (init.redirect && !['follow', 'manual'].includes(init.redirect)) throw new TypeError(`Invalid redirect value, must be one of "follow" or "manual" ("${init.redirect}" will be implemented in the future)`);
    return inner(url, init);
  };
}

test('WORKER-05 tool calls work under Workers-style fetch rules, and redirects are still refused', async () => {
  const saved = globalThis.fetch;
  try {
    globalThis.fetch = workersLikeFetch(fakeFetch());
    const fresh = (await import(pathToFileURL(path.join(PKG, 'dist', 'worker.js')).href + '?w5=' + Date.now())).default;
    const res = await fresh.fetch(new Request('https://mcp.dailynoodle.co.uk/', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-06-18' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'list_todays_puzzles', arguments: {} } }),
    }), {});
    assert.match(textOf(parseReply(await res.text()).result), /Daily Noodle puzzles for/);

    const { workerFetch } = await import(pathToFileURL(path.join(PKG, 'worker-fetch.js')).href);
    const seen = [];
    const redirecting = workerFetch(workersLikeFetch(async (url, init) => { seen.push(init); return new Response(null, { status: 301, headers: { location: 'https://elsewhere.example/' } }); }));
    await assert.rejects(redirecting('https://dailynoodle.co.uk/feed-lite.json', { method: 'GET', redirect: 'error', credentials: 'omit' }), /redirect refused \(301\)/);
    assert.equal(seen[0].redirect, 'manual');
    assert.ok(!('credentials' in seen[0]));
  } finally {
    globalThis.fetch = saved;
  }
});
