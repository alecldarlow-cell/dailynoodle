# noodle-mcp: The Daily Noodle in chat apps

A public, read-only, stateless remote MCP server (streamable HTTP, no sign-in) with an MCP Apps
player view, so people can play the day's Daily Noodle puzzles inside Claude (and later ChatGPT).
Issue #182; design and decisions in `toolchain/adr/2026-11-28-in-chat-app.md`.

**Not part of the website.** `tools/build-site.js` never publishes `mcp/`, and nothing here is
loaded by the site, the app or their tests. Its public address is **https://mcp.dailynoodle.co.uk**,
a Cloudflare Worker (since 28 Nov 2026). The same code also runs as the Supabase Edge Function
`noodle-mcp` in its **own** Supabase project `noodle-mcp`, never in `digi`, until the Claude listing
has moved to the new address.

## Rules it keeps (issue #182)

- **No communication between players.** Tools take only `type` (one of the nine daily types) and an
  optional `date` (`YYYY-MM-DD`). Inputs are strict: any other key or value is refused. Nothing is
  stored, logged or shown to anyone else.
- **Read-only.** The server only `GET`s three public files on https://dailynoodle.co.uk
  (`puzzles-today.json`, `feed-lite.json`, `how-to-play.html`). No database, no secrets.
- **No tracking in this version.** The player view strips `dn-track.js` and every script except the
  page's puzzle data and its engine; its CSP allows only the site and the two Google Fonts hosts.
- **Output schemas never change.** Chat apps keep the output schema they first saw and reject a
  result with any field it didn't have: when `today` was added to the list's result on 28 Nov 2026,
  Claude refused every `list_todays_puzzles` call ("data must NOT have additional properties"). New
  data goes in the result's `_meta` (the list's `daily-noodle/today`), which isn't checked against the
  schema. `OUTPUT-SCHEMAS` in `test/server.test.mjs` holds the schemas as first published.

## Tools

| Tool | Input | Returns |
| --- | --- | --- |
| `list_todays_puzzles` | `{ date? }` | The day's nine: name, house line, link. Shown in the same view as a card with the site's pictures (`assets/<type>-thumb.svg`); each Play button asks the host to call `play_puzzle` from the view (MCP Apps `tools/call`), else sends a chat message, else opens the page |
| `play_puzzle` | `{ type, date? }` | The page to play, shown in the `ui://daily-noodle/player.html` view (no answers) |
| `how_to_play` | `{ type }` | That type's rules from `how-to-play.html` |

## Files

- `worker.js`: the Cloudflare Worker entry (also answers `/.well-known/openai-apps-challenge` and
  `/robots.txt`). `worker-fetch.js`: the fetch it gives the server, because Workers' fetch throws
  on `credentials` and on `redirect: 'error'`. `npm run build:worker` bundles both into
  `dist/worker.js` (not committed).
- `index.ts`: the Edge Function entry (`Deno.serve`).
- `src/server.js`: the MCP server (SDK v2 `createMcpHandler`), CORS, a plain `GET` description.
- `src/tools.js`: tool definitions (zod) and handlers. `src/site.js`: the read-only site client.
  `src/guide.js`: plain text from the guide. `src/types.js`: the nine types and dates.
- `src/view.html`: the player view (edit this). `src/view.js` is generated from it:
  `npm run build:view` (the tests fail if it is stale).
- `deno.json`: the import map Supabase uses (same pinned versions as `package.json`).

## Test

```sh
cd mcp/noodle-mcp
npm ci --ignore-scripts
npm test                 # unit + HTTP tests with the official MCP client (no network)
npm run test:browser     # the view inside a reference host (Playwright + AppBridge); BROWSER=firefox|webkit
DENO=/path/to/deno npm run test:deno   # the deployed files under Deno
```

The browser test needs `playwright` resolvable (preinstalled in Claude's cloud sessions; in CI the
workflow installs it). It serves https://dailynoodle.co.uk from this repo's own files
(`SITE_DIR=<folder>` to use a built `_site/` instead) and refuses every other host. Fonts come from
the site's pinned `@fontsource` test packages when the root `npm ci` has run.

## Deploy (Cloudflare Worker, https://mcp.dailynoodle.co.uk)

Worker `noodle-mcp` on the Cloudflare account that holds the `dailynoodle.co.uk` zone, with the
custom domain `mcp.dailynoodle.co.uk` (it is also on `noodle-mcp.alecreeder.workers.dev`).
Settings: compatibility date `2026-11-28`, no flags, no bindings, logs on. The only setting it
reads is the optional plain-text variable `OPENAI_APPS_CHALLENGE`, the token OpenAI's plugin portal
shows for domain verification; the Worker serves it at `/.well-known/openai-apps-challenge`.

```sh
cd mcp/noodle-mcp
npm ci --ignore-scripts && npm test && npm run build:worker
npx wrangler deploy dist/worker.js --name noodle-mcp --no-bundle --compatibility-date 2026-11-28 --keep-vars
```

(`wrangler` needs a Cloudflare login.) The first deploys (28 Nov 2026) uploaded `dist/worker.js`
through the Workers Script API from a signed-in dashboard session instead, after checking the
file's SHA-256 against the local build. Deploy from `main` once the change is merged, and redeploy
after any change to `src/`, or the Worker keeps serving the old code. Check it afterwards: a plain
`GET https://mcp.dailynoodle.co.uk/` returns the JSON description, and a client's
`list_todays_puzzles` returns the day's nine.

## Deploy (Supabase, project `noodle-mcp`, never `digi`)

Deploy the files listed in `scripts/deno-smoke.mjs` (`DEPLOY_FILES`: `index.ts`, `deno.json`,
`deno.lock` and `src/*.js`) as function `noodle-mcp`, entry `index.ts`, **JWT verification off**
(public, read-only, no sign-in). With the Supabase CLI, from this folder only:

```sh
cd mcp/noodle-mcp
supabase functions deploy noodle-mcp --project-ref <noodle-mcp project ref>   # never gnehttjheoyutrfsvslq
```

Deploy from a clean checkout (no `node_modules` in this folder), or deploy just `DEPLOY_FILES` as
the Supabase connector does, so Deno resolves packages from `deno.json` and `deno.lock` only.
`supabase/config.toml` here sets `verify_jwt = false`, the entry point and the import map, so a
later redeploy can't quietly turn sign-in checks back on. As a last guard, `index.ts` answers 503
to everything if it finds itself running in the app's project.

**Deploying exactly a commit with the Supabase connector** (how it was redeployed on 28 Nov 2026): upload only `deno.json` and an `index.ts` that is this folder's `index.ts` with its one import changed to `https://raw.githubusercontent.com/alecldarlow-cell/dailynoodle/<full commit sha>/mcp/noodle-mcp/src/server.js`. Supabase bundles that commit's files when deploying (nothing is fetched from GitHub while serving), so the live code is byte for byte the commit's; check it by reading `ui://daily-noodle/player.html` through a connected client and comparing it with `src/view.js`. Push the commit first, and never point it at a branch name.

Server URL: `https://<ref>.supabase.co/functions/v1/noodle-mcp`. A plain `GET` returns a short JSON
description; MCP clients `POST` to the same URL. Keep the URL out of the public repo until Alec
has settled the quota question (ADR › Hosting).

## Try it in Claude

Settings › Connectors › Add custom connector, paste `https://mcp.dailynoodle.co.uk`, then ask
"give me today's Daily Noodle Tally".

## ChatGPT plugin (`chatgpt-plugin/`)

The package OpenAI's plugin portal takes (platform.openai.com › Plugins › Upload): `plugin.json`
(listing, review test cases, publication), `mcp.json` (this server at
`https://mcp.dailynoodle.co.uk/`), the onboarding skill and the icons. `npm run build:plugin`
zips it to `dist/daily-noodle-chatgpt-plugin.zip`. `developerName` is Alec Darlow, the identity verified on OpenAI's platform (28 Nov 2026); it must match it. `test/plugin.test.mjs` checks the portal's
limits: field lengths, HTTPS URLs, square icons, exactly 5 positive and 3 negative test cases,
and positive cases that name real tools (`tools_triggered` is one string, comma-separated for
several tools: the portal refuses an array). Field names follow
https://developers.openai.com/codex/submit-plugins (28 Nov 2026).

Not in the package, by OpenAI's rules or because it's still to come: the demo video
(`review.demo_recording_url`, add it before submitting), reviewer credentials (none needed: no
sign-in) and the domain-verification token (the Worker's `OPENAI_APPS_CHALLENGE` variable). Run
every test case in ChatGPT on the web and on a phone before submitting, as reviewers do. When a
test case or the listing changes, bump `version` and upload the new ZIP to the same plugin.

## Screenshots

`npm run screenshots` writes the listing screenshots to `toolchain/in-chat-app/screenshots/`.
