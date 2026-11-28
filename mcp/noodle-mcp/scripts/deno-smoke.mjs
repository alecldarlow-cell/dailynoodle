#!/usr/bin/env node
// Runs the exact files that are deployed to Supabase (DEPLOY_FILES) under Deno, the Edge
// Functions runtime, with the same deno.json import map: initialize, tools/list, each tool,
// the ui:// resource and a refused input, against a stand-in for the site built from this repo.
// Needs a deno binary: DENO=/path/to/deno, or deno on PATH.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { siteFiles } from '../test/helpers.mjs';

export const DEPLOY_FILES = ['index.ts', 'deno.json', 'deno.lock', 'src/server.js', 'src/tools.js', 'src/site.js', 'src/guide.js', 'src/types.js', 'src/view.js'];

const PKG = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

const SMOKE = `
import { createHandler } from './src/server.js';
const files = JSON.parse(await Deno.readTextFile('./site-files.json'));
const fetch = async (url) => { const u = new URL(url); const b = files[u.pathname];
  return b === undefined ? new Response('nf', { status: 404 }) : new Response(b, { status: 200 }); };
const handle = createHandler({ fetch, onerror: () => {} });
let id = 0;
async function rpc(method, params) {
  const res = await handle(new Request('https://x.supabase.co/functions/v1/noodle-mcp', { method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-06-18' },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) }));
  const t = (await res.text()).trim();
  return JSON.parse(t.startsWith('{') ? t : t.split('\\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5)).join(''));
}
const check = (ok, what) => { if (!ok) { console.error('FAIL', what); Deno.exit(1); } console.log('ok', what); };
const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'smoke', version: '1' } });
check(init.result.serverInfo.name === 'daily-noodle', 'initialize');
const list = await rpc('tools/list', {});
check(list.result.tools.length === 3 && list.result.tools.every((t) => t.annotations.readOnlyHint === true), 'tools/list');
const today = await rpc('tools/call', { name: 'list_todays_puzzles', arguments: {} });
check(today.result.structuredContent.puzzles.length === 9, 'list_todays_puzzles');
const play = await rpc('tools/call', { name: 'play_puzzle', arguments: { type: 'tally' } });
check(/^reports\\//.test(play.result.structuredContent.path), 'play_puzzle');
const how = await rpc('tools/call', { name: 'how_to_play', arguments: { type: 'sweep' } });
check(/How to play Sweep/.test(how.result.content[0].text), 'how_to_play');
const ui = await rpc('resources/read', { uri: 'ui://daily-noodle/player.html' });
check(ui.result.contents[0].mimeType === 'text/html;profile=mcp-app' && ui.result.contents[0].text.length > 5000, 'resources/read');
const bad = await rpc('tools/call', { name: 'play_puzzle', arguments: { type: 'mini', message: 'hello' } });
check(bad.result.isError === true, 'refuses free text');
const get = await handle(new Request('https://x.supabase.co/functions/v1/noodle-mcp'));
check(get.status === 200 && (await get.json()).server === 'daily-noodle', 'GET');
`;

// index.ts itself: serves normally in its own project, and refuses to serve in the app's.
const ENTRY = `
const port = Number(Deno.args[0]);
const real = Deno.serve; let served;
Deno.serve = (h) => { served = h; return { finished: Promise.resolve(), shutdown() {} }; };
await import('./index.ts');
Deno.serve = real;
const res = await served(new Request('http://localhost/'));
console.log(res.status);
`;

function deno() {
  if (process.env.DENO) return process.env.DENO;
  const r = spawnSync('deno', ['--version']);
  if (r.status === 0) return 'deno';
  console.error('deno-smoke: no deno binary (set DENO=/path/to/deno)');
  process.exit(2);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'noodle-mcp-deno-'));
  for (const f of DEPLOY_FILES) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.copyFileSync(path.join(PKG, f), path.join(dir, f));
  }
  fs.writeFileSync(path.join(dir, 'site-files.json'), JSON.stringify(siteFiles()));
  fs.writeFileSync(path.join(dir, 'smoke.ts'), SMOKE);
  fs.writeFileSync(path.join(dir, 'entry.ts'), ENTRY);
  const bin = deno();
  const env = { ...process.env, DENO_NO_UPDATE_CHECK: '1' };
  if (fs.existsSync('/root/.ccr/ca-bundle.crt') && !env.DENO_CERT) env.DENO_CERT = '/root/.ccr/ca-bundle.crt';
  const opts = { cwd: dir, stdio: 'inherit', env };
  // Type-check the entry point as Supabase will load it, then run the smoke test.
  let r = spawnSync(bin, ['check', '--config', 'deno.json', '--frozen', 'index.ts'], opts);
  if (r.status !== 0) process.exit(r.status || 1);
  r = spawnSync(bin, ['run', '--config', 'deno.json', '--frozen', '--allow-read=.', 'smoke.ts'], opts);
  if (r.status !== 0) process.exit(r.status || 1);
  for (const [url, want] of [['https://abcdefghijklmnopqrst.supabase.co', '200'], ['https://gnehttjheoyutrfsvslq.supabase.co', '503']]) {
    const e = spawnSync(bin, ['run', '--config', 'deno.json', '--frozen', '--allow-read=.', '--allow-env=SUPABASE_URL', 'entry.ts', '0'],
      { ...opts, stdio: ['ignore', 'pipe', 'inherit'], env: { ...env, SUPABASE_URL: url } });
    const got = String(e.stdout).trim().split('\n').pop();
    if (got !== want) { console.error(`FAIL index.ts with SUPABASE_URL=${url}: ${got}, wanted ${want}`); process.exit(1); }
    console.log(`ok index.ts answers ${want} when SUPABASE_URL is ${url}`);
  }
  fs.rmSync(dir, { recursive: true, force: true });
  process.exit(0);
}
