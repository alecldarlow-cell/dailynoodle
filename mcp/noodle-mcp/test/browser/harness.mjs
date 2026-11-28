// A reference chat-app host for the player view, in a real browser:
// - the host side is the official MCP Apps AppBridge (@modelcontextprotocol/ext-apps), so the
//   view's hand-written bridge is checked against the reference implementation;
// - the view is served with the Content Security Policy a host builds from the server's
//   declared csp (UI_META), so the declared domains are proven sufficient;
// - https://dailynoodle.co.uk is answered from a local copy of the site (SITE_DIR, default this
//   repo's own files), and every other request is refused and recorded.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import * as esbuild from 'esbuild';
import { VIEW_HTML } from '../../src/view.js';
import { UI_META } from '../../src/server.js';
import { harness, REPO, PKG } from '../helpers.mjs';

const require = createRequire(import.meta.url);
export const SITE_DIR = path.resolve(process.env.SITE_DIR || REPO);

/** The CSP a host derives from the resource's declared _meta.ui.csp. */
export function hostCsp(csp = UI_META.ui.csp) {
  const r = (csp.resourceDomains || []).join(' ');
  return [
    "default-src 'none'",
    `script-src 'self' 'unsafe-inline' ${r}`,
    `style-src 'self' 'unsafe-inline' ${r}`,
    `img-src 'self' data: ${r}`,
    `font-src 'self' data: ${r}`,
    `media-src 'self' data: ${r}`,
    `connect-src 'self' ${(csp.connectDomains || []).join(' ')}`,
    `frame-src ${(csp.frameDomains || []).join(' ') || "'none'"}`,
    `base-uri ${(csp.baseUriDomains || []).join(' ') || "'self'"}`,
    "form-action 'none'",
  ].join('; ');
}

const HOST = `<!doctype html><html><head><meta charset="utf-8"><title>Test host</title>
<style>body{margin:0;background:#E9E8E3;font:14px system-ui} #wrap{width:var(--w,760px);margin:24px auto;background:#fff;border-radius:14px;overflow:hidden;box-shadow:0 1px 3px #0002}
iframe{border:0;width:100%;display:block;height:200px}</style></head>
<body><div id="wrap"><iframe id="app"></iframe></div>
<script type="module">
import { AppBridge, PostMessageTransport } from '/bridge.js';
const cfg = window.__CFG;
const iframe = document.getElementById('app');
iframe.setAttribute('sandbox', cfg.sandbox);
window.__log = { initialized: false, sizes: [], links: [], modes: [], errors: [], calls: [], messages: [] };
const bridge = new AppBridge(null, { name: 'test-host', version: '1.0.0' },
  Object.assign({ sandbox: { csp: cfg.csp } }, cfg.openLinks ? { openLinks: {} } : {},
    cfg.serverTools ? { serverTools: {} } : {}, cfg.message ? { message: { text: {} } } : {}),
  { hostContext: { theme: cfg.theme, displayMode: 'inline', availableDisplayModes: ['inline', 'fullscreen'],
    containerDimensions: { maxHeight: 900 }, platform: 'web', locale: 'en-GB' } });
bridge.oninitialized = async () => {
  window.__log.initialized = true;
  await bridge.sendToolInput({ arguments: cfg.args });
  await bridge.sendToolResult(cfg.result);
};
bridge.onsizechange = ({ height }) => { if (!window.__log.initialized) window.__log.early = (window.__log.early || 0) + 1; window.__log.sizes.push(height); if (height) iframe.style.height = height + 'px'; };
bridge.onopenlink = async ({ url }) => { window.__log.links.push(url); return {}; };
bridge.onrequestdisplaymode = async ({ mode }) => { window.__log.modes.push(mode); return { mode }; };
// Tool calls from the view go to the real server code (exposed by the test as window.__callTool).
bridge.oncalltool = async (params) => { window.__log.calls.push(params); return window.__callTool(params); };
bridge.onmessage = async (params) => { window.__log.messages.push(params); return {}; };
window.__bridge = bridge;
await bridge.connect(new PostMessageTransport(iframe.contentWindow, iframe.contentWindow));
iframe.src = cfg.viewPath || '/view.html';
</script></body></html>`;

let bridgeJs;
async function bundleBridge() {
  if (bridgeJs) return bridgeJs;
  const out = await esbuild.build({
    stdin: { contents: "export { AppBridge, PostMessageTransport } from '@modelcontextprotocol/ext-apps/app-bridge';", resolveDir: PKG, loader: 'js' },
    bundle: true, format: 'esm', platform: 'browser', write: false, logLevel: 'silent',
  });
  bridgeJs = out.outputFiles[0].text;
  return bridgeJs;
}

/** The local host server (host page, view with CSP, bundled AppBridge). */
export async function startHost() {
  const js = await bundleBridge();
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/host.html') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(HOST); }
    if (u.pathname === '/bridge.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(js); }
    if (u.pathname === '/view.html') {
      // ?base=self: a host that ignores baseUriDomains (base-uri 'self'), as Claude seemed to
      // on 28 Nov 2026, so a <base> pointing at the site is refused inside the view.
      const csp = u.searchParams.get('base') === 'self' ? hostCsp({ ...UI_META.ui.csp, baseUriDomains: [] }) : hostCsp();
      res.writeHead(200, { 'content-type': 'text/html', 'content-security-policy': csp });
      return res.end(VIEW_HTML);
    }
    res.writeHead(404); res.end();
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { origin: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((r) => server.close(r)) };
}

const MIME = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', webmanifest: 'application/manifest+json', woff2: 'font/woff2' };

let fonts = null;
try { fonts = require(path.join(REPO, 'tools', 'tests', 'fonts.js')); fonts.file('archivo/archivo-latin-400-normal.woff2'); } catch { fonts = null; }

/** Answer the site and font hosts locally; refuse and record everything else.
    `slow` = { match: RegExp, ms } holds matching requests back (e.g. images, so the puzzle
    frame's load event hasn't fired yet). */
export async function routeWorld(context, hostOrigin, { slow } = {}) {
  const seen = [];
  context.on('request', (r) => seen.push(r.url()));
  await context.route('**/*', async (route) => {
    const u = new URL(route.request().url());
    if (u.origin === hostOrigin) return route.continue();
    if (slow && slow.match.test(u.href)) await new Promise((r) => setTimeout(r, slow.ms));
    if (slow && u.href === 'https://dailynoodle.co.uk/assets/__slow.svg') {
      return route.fulfill({ status: 200, headers: { 'content-type': 'image/svg+xml' }, body: '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>' });
    }
    if (u.origin === 'https://dailynoodle.co.uk') {
      const rel = decodeURIComponent(u.pathname).replace(/^\/+/, '') || 'index.html';
      const file = path.resolve(SITE_DIR, rel);
      if (!file.startsWith(SITE_DIR + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
        return route.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: 'Not found' });
      }
      let body = fs.readFileSync(file);
      // A slow image on the page keeps its frame from reaching "load" (see `slow`).
      if (slow && slow.page && /^reports\/.*\.html$/.test(rel)) body = Buffer.from(String(body).replace('</body>', '<img alt="" src="../assets/__slow.svg"></body>'));
      return route.fulfill({ status: 200, headers: { 'content-type': MIME[path.extname(file).slice(1)] || 'application/octet-stream', 'access-control-allow-origin': '*' }, body });
    }
    if (u.origin === 'https://fonts.googleapis.com') {
      const css = fonts ? fonts.css().replace(/url\('\/__fonts\//g, "url('https://fonts.gstatic.com/__fonts/") : '';
      return route.fulfill({ status: 200, headers: { 'content-type': 'text/css', 'access-control-allow-origin': '*' }, body: css });
    }
    if (u.origin === 'https://fonts.gstatic.com' && fonts && u.pathname.startsWith('/__fonts/')) {
      try { return route.fulfill({ status: 200, headers: { 'content-type': 'font/woff2', 'access-control-allow-origin': '*' }, body: fonts.file(u.pathname.slice(9)) }); } catch { /* fall through */ }
    }
    return route.abort('blockedbyclient');
  });
  return seen;
}

/** list_todays_puzzles's real result (for a date), from the real server code. */
export async function listResult(date) {
  const r = await harness().rpc('tools/call', { name: 'list_todays_puzzles', arguments: date ? { date } : {} });
  return r.result;
}

/** play_puzzle's real result for a type (and date), from the real server code. */
export async function playResult(type, date) {
  const h = harness();
  const r = await h.rpc('tools/call', { name: 'play_puzzle', arguments: date ? { type, date } : { type } });
  return r.result;
}

/** The browser engine to test in: BROWSER=chromium (default), firefox or webkit. */
export function chromium() {
  const name = process.env.BROWSER || 'chromium';
  if (!['chromium', 'firefox', 'webkit'].includes(name)) throw new Error(`BROWSER must be chromium, firefox or webkit, not ${name}`);
  return loadPlaywright()[name];
}

// This package's own playwright (CI installs it here), else a global one (NODE_PATH, as in
// Claude's cloud sessions, whose browsers match it), and only then whatever the repo root has
// (the site's test kit pins its own version, without these browsers).
function loadPlaywright() {
  const own = path.join(PKG, 'node_modules', 'playwright');
  if (fs.existsSync(own)) return require(own);
  for (const dir of (process.env.NODE_PATH || '').split(path.delimiter).filter(Boolean)) {
    if (fs.existsSync(path.join(dir, 'playwright'))) return require(path.join(dir, 'playwright'));
  }
  return require('playwright');
}

/**
 * Open the host with a tool result. Returns { page, frame (the view), game (the puzzle frame), seen, errors }.
 * @param {import('playwright').Browser} browser
 */
export async function openHost(browser, host, { result, args = {}, theme = 'light', sandbox = 'allow-scripts allow-same-origin', width = 760, scale = 1, colorScheme, slow, openLinks = true, baseSelf = false, serverTools = false, message = false } = {}) {
  const context = await browser.newContext({ viewport: { width: width + 80, height: 1000 }, deviceScaleFactor: scale, colorScheme: colorScheme || theme });
  const seen = await routeWorld(context, host.origin, { slow });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.exposeFunction('__callTool', async (params) => (await harness().rpc('tools/call', params)).result);
  await page.addInitScript((cfg) => { window.__CFG = cfg; }, { result, args, theme, sandbox, csp: UI_META.ui.csp, openLinks, serverTools, message, viewPath: baseSelf ? '/view.html?base=self' : '/view.html' });
  await page.goto(`${host.origin}/host.html`);
  await page.evaluate((w) => document.documentElement.style.setProperty('--w', w + 'px'), width);
  await page.waitForFunction(() => window.__log && window.__log.initialized, null, { timeout: 15000 });
  const frame = page.frameLocator('#app');
  return { context, page, frame, game: frame.frameLocator('#game'), seen, errors };
}
