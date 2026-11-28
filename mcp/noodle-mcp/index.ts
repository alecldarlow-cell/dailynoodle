// Supabase Edge Function entry point (Deno). Deployed as "noodle-mcp" to the separate
// Supabase project "noodle-mcp", never to "digi". JWT verification is off: this is a public,
// read-only server with no sign-in. It needs no secrets or environment variables.
import { createHandler } from './src/server.js';

// The app's own project. If this function were ever deployed there by mistake, it serves
// nothing (Supabase sets SUPABASE_URL to the project's own address).
const APP_PROJECT = 'gnehttjheoyutrfsvslq';
const wrongProject = (Deno.env.get('SUPABASE_URL') ?? '').includes(APP_PROJECT);

const handle = createHandler({ fetch: globalThis.fetch.bind(globalThis) });

Deno.serve((req: Request) =>
  wrongProject ? new Response('This server does not run in this project.', { status: 503 }) : handle(req));
