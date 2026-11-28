// Cloudflare Worker entry: the same server, served at https://mcp.dailynoodle.co.uk on the
// account that holds the dailynoodle.co.uk zone (issue #182, 28 Nov 2026). An address of our own
// lets ChatGPT verify the domain, and a Worker never pauses the way a quiet free Supabase project
// does. Public, read-only, no sign-in, no secrets: the only setting is the optional plain-text
// variable OPENAI_APPS_CHALLENGE, the token OpenAI's plugin portal shows for domain verification.
// Build: `npm run build:worker` writes dist/worker.js, one file to deploy.
import { createHandler } from './src/server.js';
import { workerFetch } from './worker-fetch.js';

const handle = createHandler({ fetch: workerFetch() });

export default {
  async fetch(req, env) {
    const { pathname } = new URL(req.url);
    if (pathname === '/.well-known/openai-apps-challenge') {
      const token = ((env && env.OPENAI_APPS_CHALLENGE) || '').trim();
      return token
        ? new Response(token, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } })
        : new Response('Not found', { status: 404 });
    }
    if (pathname === '/robots.txt') return new Response('User-agent: *\nDisallow: /\n', { headers: { 'content-type': 'text/plain' } });
    return handle(req);   // every other path is the MCP endpoint (the handler ignores the path)
  },
};
