// The Daily Noodle MCP server: a public, read-only, stateless remote MCP server (streamable
// HTTP, no sign-in) for playing the day's puzzles inside chat apps (issue #182).
//
// It runs as a Supabase Edge Function in its own project (never the app's "digi" project) and
// reads only the public website. Nothing is stored: no database, no files, no logs of what
// anyone asks. See toolchain/adr/2026-11-28-in-chat-app.md.
import { McpServer, createMcpHandler } from '@modelcontextprotocol/server';
import { definitions, handlers, UI_URI } from './tools.js';
import { createSite } from './site.js';
import { VIEW_HTML } from './view.js';
import { SITE, viaFor } from './types.js';

export const VERSION = '1.0.0';
export const UI_MIME = 'text/html;profile=mcp-app';

// What the player view may load, enforced by the host's Content Security Policy. Only the
// site itself (page, engines, images) and the two Google Fonts hosts the site already uses.
// Nothing else, so the view cannot reach the app's backend even by mistake.
export const UI_META = {
  ui: {
    csp: {
      connectDomains: [SITE],
      resourceDomains: [SITE, 'https://fonts.googleapis.com', 'https://fonts.gstatic.com'],
      baseUriDomains: [SITE],
    },
    // The finish sheet's Share copies the player's own result line, as on the website.
    permissions: { clipboardWrite: {} },
    prefersBorder: true,
  },
  // ChatGPT asks every plugin with UI for its own origin for the view (OpenAI's reference,
  // read 28 Nov 2026: "required when submitting a plugin with UI; must be unique per plugin").
  // It goes in ChatGPT's alias, not in ui.domain: each host has its own ui.domain format and
  // Claude refuses one it doesn't recognise, while hosts ignore keys meant for others.
  'openai/widgetDomain': SITE,
};

const INSTRUCTIONS = 'The Daily Noodle: nine daily puzzles from dailynoodle.co.uk. ' +
  "Use list_todays_puzzles to see the day's set, play_puzzle to open one in the chat (it shows the site's own player), " +
  "and how_to_play for any question about a puzzle's rules: answer from it, not from memory or the web, " +
  'because these puzzles differ from similar games. Tools take only a puzzle type and, optionally, a past date. ' +
  'There are no accounts, scores tables or messages between players here. ' +
  'The player shows the puzzle itself: never add pictures, grids, solutions or answers of your own, ' +
  'from the web or anywhere else, because they would be wrong or spoil the puzzle.';

/** One fresh McpServer (the handler makes one per request: the server keeps no state). */
export function buildServer(site) {
  const server = new McpServer(
    {
      name: 'daily-noodle', title: 'The Daily Noodle', version: VERSION, websiteUrl: SITE,
      icons: [{ src: `${SITE}/icons/icon-192.png`, mimeType: 'image/png', sizes: ['192x192'] }],
    },
    {
      instructions: INSTRUCTIONS,
      // The lists never change while a client is connected: no change notifications, so
      // clients have no reason to hold a listen stream open (each would be a long invocation).
      capabilities: { tools: { listChanged: false }, resources: { listChanged: false } },
    },
  );
  for (const [name, def] of Object.entries(definitions)) {
    // The request's _meta says which chat is calling (viaFor), for the links' ?via= tag only.
    server.registerTool(name, def, (args, extra) => handlers[name](args, site, { via: viaFor(extra && extra.mcpReq && extra.mcpReq._meta) }));
  }
  server.registerResource('Daily Noodle player', UI_URI, {
    title: 'Daily Noodle player',
    description: "Plays a Daily Noodle puzzle with the site's own player.",
    mimeType: UI_MIME,
    _meta: UI_META,
  }, async () => ({ contents: [{ uri: UI_URI, mimeType: UI_MIME, text: VIEW_HTML, _meta: UI_META }] }));
  return server;
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type, accept, mcp-protocol-version, mcp-session-id, last-event-id',
  'access-control-expose-headers': 'mcp-session-id, mcp-protocol-version',
  'access-control-max-age': '86400',
};

function withCors(res) {
  const h = new Headers(res.headers);
  for (const [k, v] of Object.entries(CORS)) h.set(k, v);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

/**
 * The HTTP handler: (Request) => Promise<Response>.
 * @param {{ site?: ReturnType<typeof createSite>, fetch?: typeof fetch, now?: () => number,
 *           onerror?: (e: Error) => void }} [deps]
 */
export function createHandler(deps = {}) {
  const site = deps.site || createSite({ fetch: deps.fetch, now: deps.now });
  const mcp = createMcpHandler(() => buildServer(site), {
    maxRequestBodySize: 64 * 1024,     // the largest real request is a few hundred bytes
    maxSubscriptions: 8,               // the server never publishes change events
    onerror: deps.onerror || ((e) => console.error('noodle-mcp:', e && e.message)),
  });
  return async function handle(req) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    // A plain GET (a browser, an uptime check) gets a short description; an SSE GET (a client
    // asking for a server stream) goes to the SDK, which answers 405 as a stateless server.
    if (req.method === 'GET' && !(req.headers.get('accept') || '').includes('text/event-stream')) {
      return withCors(Response.json({
        name: 'The Daily Noodle', server: 'daily-noodle', version: VERSION, transport: 'streamable-http',
        tools: Object.keys(definitions), site: SITE, guide: `${SITE}/how-to-play.html`, privacy: `${SITE}/privacy.html`,
      }, { headers: { 'cache-control': 'no-store' } }));
    }
    if (req.method !== 'GET' && req.method !== 'POST') {   // stateless: no sessions to DELETE
      return withCors(new Response('Method not allowed', { status: 405, headers: { allow: 'GET, POST, OPTIONS' } }));
    }
    return withCors(await mcp.fetch(req));
  };
}
