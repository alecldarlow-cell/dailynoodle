// The server as a chat app sees it: the official MCP client over streamable HTTP, plus the
// raw HTTP edges (GET, OPTIONS, bad bodies). No network: the handler is called directly.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { harness, parseReply, textOf, TODAY, feedLite } from './helpers.mjs';
import { TYPES } from '../src/types.js';
import { VIEW_HTML } from '../src/view.js';
import { UI_META, UI_MIME } from '../src/server.js';

const URL_ = 'https://example.supabase.co/functions/v1/noodle-mcp';

async function connect(h) {
  const client = new Client({ name: 'test-client', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL(URL_), {
    fetch: (url, init) => h.handle(new Request(url, init)),
  });
  await client.connect(transport);
  return client;
}

test('GIVEN the official MCP client WHEN it connects THEN it sees the Daily Noodle server with tools and resources, no session', async () => {
  const h = harness();
  const client = await connect(h);
  const info = client.getServerVersion();
  assert.equal(info.name, 'daily-noodle');
  assert.equal(info.title, 'The Daily Noodle');
  const caps = client.getServerCapabilities();
  assert.deepEqual(caps.tools, { listChanged: false });
  assert.deepEqual(caps.resources, { listChanged: false });
  assert.equal(caps.prompts, undefined);
  assert.equal(caps.logging, undefined);
  await client.close();
});

test('GIVEN tools/list THEN there are exactly three read-only tools with titles, strict inputs and only type/date fields', async () => {
  const client = await connect(harness());
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), ['how_to_play', 'list_todays_puzzles', 'play_puzzle']);
  for (const t of tools) {
    assert.ok(t.title && t.title.length <= 60, t.name);
    assert.ok(t.description.length > 50);
    assert.deepEqual(t.annotations, { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false });
    assert.equal(t.inputSchema.type, 'object');
    assert.equal(t.inputSchema.additionalProperties, false, t.name);
    for (const [k, v] of Object.entries(t.inputSchema.properties || {})) {
      assert.ok(['type', 'date'].includes(k), `${t.name}.${k}`);
      if (k === 'type') assert.deepEqual(v.enum, TYPES);
      if (k === 'date') assert.equal(v.pattern, '^\\d{4}-\\d{2}-\\d{2}$');
    }
    assert.ok(t.outputSchema, t.name);
  }
  const play = tools.find((t) => t.name === 'play_puzzle');
  assert.deepEqual(play.inputSchema.required, ['type']);
  // The list and the puzzle show the player view (the list as a card whose Play buttons call
  // play_puzzle from the view); how_to_play is text only.
  for (const name of ['play_puzzle', 'list_todays_puzzles']) {
    const t = tools.find((x) => x.name === name);
    assert.equal(t._meta.ui.resourceUri, 'ui://daily-noodle/player.html', name);
    assert.equal(t._meta['ui/resourceUri'], 'ui://daily-noodle/player.html', name);
    assert.deepEqual(t._meta.ui.visibility, ['model', 'app'], name);
    assert.equal(t._meta['openai/widgetAccessible'], true, name);
  }
  assert.equal(tools.find((x) => x.name === 'how_to_play')._meta, undefined);
  // ChatGPT answered a rules question from memory, with a web picture of ordinary Minesweeper,
  // when the plugin wasn't picked (28 Nov 2026): how_to_play claims every rules question.
  assert.match(tools.find((x) => x.name === 'how_to_play').description, /any question about how a Daily Noodle puzzle works/);
  assert.match(client.getInstructions(), /how_to_play for any question about a puzzle's rules/);
  await client.close();
});

test('GIVEN resources/list and resources/read THEN the player is one ui:// MCP App with the minimal CSP', async () => {
  const client = await connect(harness());
  const { resources } = await client.listResources();
  assert.equal(resources.length, 1);
  assert.equal(resources[0].uri, 'ui://daily-noodle/player.html');
  assert.equal(resources[0].mimeType, 'text/html;profile=mcp-app');
  const { contents } = await client.readResource({ uri: 'ui://daily-noodle/player.html' });
  assert.equal(contents.length, 1);
  assert.equal(contents[0].mimeType, UI_MIME);
  assert.equal(contents[0].text, VIEW_HTML);
  assert.deepEqual(contents[0]._meta, UI_META);
  assert.deepEqual(UI_META.ui.csp, {
    connectDomains: ['https://dailynoodle.co.uk'],
    resourceDomains: ['https://dailynoodle.co.uk', 'https://fonts.googleapis.com', 'https://fonts.gstatic.com'],
    baseUriDomains: ['https://dailynoodle.co.uk'],
  });
  assert.equal(UI_META.ui.csp.frameDomains, undefined, 'no remote frames');
  assert.deepEqual(UI_META.ui.permissions, { clipboardWrite: {} }, 'only copying a result line');
  assert.equal(UI_META.ui.prefersBorder, true);
  // ChatGPT's own origin for the view rides in its alias only: no ui.domain, whose format each
  // host sets for itself (Claude refuses a value it doesn't recognise).
  assert.equal(UI_META.ui.domain, undefined, 'no ui.domain');
  assert.equal(UI_META['openai/widgetDomain'], 'https://dailynoodle.co.uk');
  assert.deepEqual(Object.keys(UI_META).sort(), ['openai/widgetDomain', 'ui']);
  await client.close();
});

test('GIVEN the official client WHEN it calls each tool THEN each answers with text and structured content', async () => {
  const client = await connect(harness());
  const list = await client.callTool({ name: 'list_todays_puzzles', arguments: {} });
  assert.equal(list.structuredContent.puzzles.length, 9);
  const play = await client.callTool({ name: 'play_puzzle', arguments: { type: 'tally' } });
  assert.equal(play.structuredContent.type, 'tally');
  assert.equal(play.structuredContent.date, TODAY.today);
  const how = await client.callTool({ name: 'how_to_play', arguments: { type: 'tally' } });
  assert.match(textOf(how), /How to play Tally/);
  const bad = await client.callTool({ name: 'play_puzzle', arguments: { type: 'chat' } });
  assert.equal(bad.isError, true);
  await client.close();
});

test('GIVEN the view THEN it reaches only the site, never the app backend, and keeps the tracker out', () => {
  assert.ok(!/supabase/i.test(VIEW_HTML.replace(/<!--[\s\S]*?-->/g, '')), 'no backend address in the code');
  assert.ok(!/gnehttjheoyutrfsvslq/.test(VIEW_HTML));
  const hosts = new Set([...VIEW_HTML.matchAll(/https:\/\/([a-z0-9.-]+)/g)].map((m) => m[1]));
  for (const host of hosts) assert.ok(['dailynoodle.co.uk', 'fonts.googleapis.com'].includes(host), host);
  assert.match(VIEW_HTML, /var ENGINE = \/\^\\\.\\\.\\\/engines\\\/\[a-z\]\+\\\.js\$\//, 'only ../engines/<type>.js is kept');
  assert.ok(!/localStorage\.setItem\(/.test(VIEW_HTML.replace(/setItem: function/g, '')), 'the view itself stores nothing');
});

test('GIVEN a plain GET THEN it describes the server; OPTIONS answers CORS; other methods are refused', async () => {
  const h = harness();
  const get = await h.handle(new Request(URL_));
  assert.equal(get.status, 200);
  const body = await get.json();
  assert.equal(body.server, 'daily-noodle');
  assert.deepEqual(body.tools.sort(), ['how_to_play', 'list_todays_puzzles', 'play_puzzle']);
  assert.equal(get.headers.get('access-control-allow-origin'), '*');
  const opt = await h.handle(new Request(URL_, { method: 'OPTIONS' }));
  assert.equal(opt.status, 204);
  assert.match(opt.headers.get('access-control-allow-headers'), /mcp-protocol-version/);
  const sse = await h.handle(new Request(URL_, { headers: { accept: 'text/event-stream' } }));
  assert.equal(sse.status, 405);
  for (const method of ['PUT', 'PATCH']) assert.equal((await h.handle(new Request(URL_, { method, body: '{}' }))).status, 405, method);
  assert.equal((await h.handle(new Request(URL_, { method: 'DELETE' }))).status, 405, 'no sessions to delete');
  assert.equal(h.fetch.calls.length, 0);
});

test('GIVEN malformed or oversized bodies THEN they are refused with HTTP errors and nothing is fetched', async () => {
  const h = harness();
  assert.equal((await h.post('{not json')).status, 400);
  assert.equal((await h.post(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }), { 'content-type': 'text/plain' })).status, 415);
  const big = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'play_puzzle', arguments: { type: 'mini', pad: 'x'.repeat(70 * 1024) } } });
  assert.equal((await h.post(big)).status, 413);
  assert.equal(h.fetch.calls.length, 0);
});

test('GIVEN 2025-era clients without a session WHEN they post each request on its own THEN every request is served (stateless)', async () => {
  for (const pv of ['2025-03-26', '2025-06-18', '2025-11-25']) {
    const h = harness();
    const init = await h.post({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: pv, capabilities: {}, clientInfo: { name: 'c', version: '1' } } }, { 'mcp-protocol-version': pv });
    assert.equal(init.status, 200, pv);
    assert.equal(init.headers.get('mcp-session-id'), null, 'no session');
    assert.equal(parseReply(await init.text()).result.protocolVersion, pv);
    const call = parseReply(await (await h.post({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'play_puzzle', arguments: { type: 'path' } } }, { 'mcp-protocol-version': pv })).text());
    assert.equal(call.result.structuredContent.type, 'path', pv);
  }
});

// OUTPUT-SCHEMAS (29 Nov 2026). Chat apps may keep the output schema they first saw and reject a result
// that doesn't fit it (on 28 Nov a Claude session refused list results after `today` was added). So the
// schemas are frozen here as they are LIVE (Worker and Supabase copy since the 28–29 Nov 2026 deploys,
// commit 7ec4674b5): the Claude directory and ChatGPT's review have seen these, with `today` required on
// the list (#224; #220 had taken it out, which would have broken them). Every result must fit them
// exactly. Anything new goes in the result's _meta, which isn't checked against the schema.
const FIRST = {
  list_todays_puzzles: { date: 'string', today: 'boolean', puzzles: [{ type: 'string', name: 'string', blurb: 'string', url: 'string' }] },
  play_puzzle: { type: 'string', name: 'string', date: 'string', path: 'string', url: 'string', guideUrl: 'string', embeddable: 'boolean' },
  how_to_play: { type: 'string', name: 'string', guide: 'string', url: 'string' },
};
/** The schema's shape in FIRST's terms, so a change to any field, nested or not, shows up. */
function shapeOf(schema) {
  if (schema.type === 'array') return [shapeOf(schema.items)];
  if (schema.type === 'object') {
    assert.equal(schema.additionalProperties, false, 'objects stay strict');
    assert.deepEqual([...schema.required].sort(), Object.keys(schema.properties).sort(), 'every field required, none optional');
    return Object.fromEntries(Object.entries(schema.properties).map(([k, v]) => [k, shapeOf(v)]));
  }
  return schema.type;
}
/** Does a value fit a FIRST shape exactly: no field missing, none extra, every type right? */
function fits(value, shape, at = 'result') {
  if (Array.isArray(shape)) { assert.ok(Array.isArray(value), at + ' is a list'); value.forEach((v, i) => fits(v, shape[0], `${at}[${i}]`)); return; }
  if (typeof shape === 'object') {
    assert.ok(value && typeof value === 'object' && !Array.isArray(value), at + ' is an object');
    assert.deepEqual(Object.keys(value).sort(), Object.keys(shape).sort(), at + ' has exactly the first-published fields');
    for (const k of Object.keys(shape)) fits(value[k], shape[k], at + '.' + k);
    return;
  }
  assert.equal(typeof value, shape, at);
}
test('OUTPUT-SCHEMAS: the output schemas are exactly as first published, and every result fits them with no extra field', async () => {
  const client = await connect(harness());
  const { tools } = await client.listTools();
  for (const t of tools) assert.deepEqual(shapeOf(t.outputSchema), FIRST[t.name], t.name + ': an output schema must never change from the live one (see the note above)');
  const past = [...new Set(feedLite().items.map((i) => i.date))].filter((d) => d < TODAY.today).sort().pop();
  for (const [name, args] of [['list_todays_puzzles', {}], ['list_todays_puzzles', { date: past }], ['play_puzzle', { type: 'mini' }],
    ['play_puzzle', { type: 'tally', date: past }], ['how_to_play', { type: 'sweep' }]]) {
    const r = await client.callTool({ name, arguments: args });
    assert.equal(r.isError, undefined, name);
    fits(r.structuredContent, FIRST[name], name);
  }
  await client.close();
});
