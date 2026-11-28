// Supabase Edge Function entry point (Deno). Deployed as "noodle-mcp" to the separate
// Supabase project "noodle-mcp", never to "digi". JWT verification is off: this is a public,
// read-only server with no sign-in. It needs no secrets or environment variables.
import { createHandler } from './src/server.js';

const handle = createHandler({ fetch: globalThis.fetch.bind(globalThis) });

Deno.serve((req: Request) => handle(req));
