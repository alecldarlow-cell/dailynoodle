# ADR: The Daily Noodle in chat apps (MCP App), phase 1

- Status: proposed (PR on `queue/182-in-chat-app`, waiting for Alec's review; issue #182 is `careful`)
- Date: 28 Nov 2026
- Plan: Claude Project doc `claude/ai-discoverability-plan-2026-11-28.md` (workstream 1); issue #182 and its comments (Alec's hard rule and safety rules)
- Code: `mcp/noodle-mcp/` (its README says how to run, test and deploy it)

## Context

Alec approved an in-chat Daily Noodle on 28 Nov 2026: people play the day's puzzles inside Claude (then ChatGPT) without leaving the chat. The MCP Apps extension (stable spec 2026-01-26) lets one remote MCP server show an interactive HTML view (a `ui://` resource) in both. The Claude directory needs an HTTPS server, a `title` and `readOnlyHint` on every tool, a privacy policy and 3–5 screenshots.

Rules this design must keep (issue #182):

- **Hard rule, no communication between players.** Tools take only a puzzle type (one of nine) and an optional date. No free text anywhere; nothing a user types is stored or shown to anyone else; no leagues, nicknames or comments.
- **Nothing on the site or app may break.** Never deploy to or change the Supabase project `digi` (the app's sign-in, sync and leagues). No play tracking in this version. The code lives where the site build never reads it. No secrets in the repo. Never touch the app repo, `engines/`, `dn-track.js`, `sw.js`, the manifest, `reports/`, storage keys, ids, paths or share text.

## Decision

1. **A stateless, read-only remote MCP server** (streamable HTTP, no sign-in) with three tools, each with a `title` and annotations `readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false`:
   - `list_todays_puzzles` `{ date? }`: the day's nine with names, the house line and links.
   - `play_puzzle` `{ type, date? }`: links to the player view (`_meta.ui.resourceUri = ui://daily-noodle/player.html`) and returns only the page's name, date and path. The answer never reaches the model.
   - `how_to_play` `{ type }`: that type's section of `how-to-play.html` as plain text.
   - Inputs are zod schemas with `.strict()`: `type` is an enum of the nine daily types, `date` must match `YYYY-MM-DD` and be a real calendar day. Unknown keys are refused, so there is no free-text field to smuggle anything through. Refusals come back as tool errors before the site is asked for anything.
2. **Hosted as a Supabase Edge Function in its own new free project `noodle-mcp`** (eu-west-2), never in `digi`, with JWT verification off (public and read-only) and no database use, secrets or environment variables.
3. **The player view renders the site's own released page and engine.** The view fetches `https://dailynoodle.co.uk/<path>` and loads it into a nested `srcdoc` frame with `<base href="https://dailynoodle.co.uk/reports/">`, so `engines/<type>.js` (and the `house.js`, `finish.js` and CSS it loads) run exactly as on the website. It keeps an **allowlist** of scripts: the page's one `window.DN_PUZZLE = {…}` data script and its one `../engines/<type>.js`. Everything else is dropped, including `dn-track.js` (no tracking), and `window.dnApp` is a no-op (no "Get the app" line in a chat). Links never navigate inside the chat: they go to the host's `ui/open-link`, which opens a browser tab.
4. **Minimal Content Security Policy**, declared on the resource (`_meta.ui.csp`): `connectDomains` and `baseUriDomains` = the site; `resourceDomains` = the site plus `fonts.googleapis.com` and `fonts.gstatic.com` (the two font hosts the site already uses). No `frameDomains`. So even a mistake cannot reach `*.supabase.co` from the view.

### Hosting: separate Supabase project vs a Cloudflare Worker

| | Supabase Edge Function, own project (chosen for phase 1) | Cloudflare Worker |
| --- | --- | --- |
| Isolation from `digi` | Separate project: no code, keys, database or settings shared. **But free-plan quotas are per organisation** (500,000 function invocations and 5 GB egress a month, shared with `digi`). | Fully separate account and quotas. |
| Free plan | $0 (checked with the Supabase connector before creating it). **Free projects with no database activity are paused after about a week** (warning email first), which would stop the server until resumed. | 100,000 requests a day free; never paused. |
| Who can deploy | Claude, today, through the Supabase connector. | Needs Alec to create an API token or run `wrangler` once; the connector here can't deploy Workers. |
| Address | `https://<ref>.supabase.co/functions/v1/noodle-mcp` | Could be `https://mcp.dailynoodle.co.uk` (the domain's DNS is already at Cloudflare). |
| Code | `index.ts` (3 lines) + `src/` | Same `src/`; the entry is `export default { fetch: createHandler() }`. |

Supabase is right for phase 1: it is what Alec asked for, Claude can deploy and check it now, and nothing in it touches `digi`. **Before the public listing (target 15 Jan 2027) Alec should decide** between moving the project into its own free Supabase organisation (separate quotas; transfers keep the URL) and accepting the weekly pause risk, or moving to a Cloudflare Worker on `mcp.dailynoodle.co.uk` (no pausing, no shared quota, a nicer address). The handler is a web-standard `(Request) => Response`, so moving is small.

### Dependencies (Alec approved the MCP SDK dependencies, 28 Nov 2026)

All pinned exactly, with a lockfile, in `mcp/noodle-mcp/` only (the site's `package.json` is unchanged):

- Runtime: `@modelcontextprotocol/server` 2.4.0 (with `@modelcontextprotocol/core` 2.4.0) and `zod` 4.6.7. `deno.json` pins the same versions for the Edge Function.
- Test only: `@modelcontextprotocol/client` 2.4.0 (the official client calls the server in tests), `@modelcontextprotocol/ext-apps` 2.1.0 (its `AppBridge` is the reference host the view is tested against) and `esbuild` 0.28.2 (bundles `AppBridge` for the browser test).
- Not used at run time: `ext-apps`. Its server helpers only set two metadata keys (`_meta.ui.resourceUri` and the older `_meta["ui/resourceUri"]`), which the server sets itself, and its view-side `App` class would add ~500 kB to the view; the view's 100-line bridge follows the spec and is tested against the official `AppBridge`.

## Data flow

```
Chat app (Claude, later ChatGPT)
  │ MCP over HTTPS: initialize, tools/list, tools/call {type, date?}, resources/read ui://…
  ▼
noodle-mcp Edge Function (own Supabase project, stateless, no database)
  │ GET only, no credentials, 8 s timeout, cached 5–60 min:
  │   https://dailynoodle.co.uk/puzzles-today.json   (today's nine)
  │   https://dailynoodle.co.uk/feed-lite.json       (released puzzles, for a past date)
  │   https://dailynoodle.co.uk/how-to-play.html     (the guide)
  ▼
Tool result: name, date, page path, links, rules text (never the puzzle's answers)

Player view (the chat app's sandboxed frame; CSP: the site + 2 font hosts)
  │ GET https://dailynoodle.co.uk/reports/<page>.html (only reports/YYYY-MM-DD-*.html)
  ▼
Nested srcdoc frame: the page's DN_PUZZLE + engines/<type>.js from the site
  (no dn-track.js, no leagues, no sync, no app promo; links open in a new tab)
```

The server never fetches puzzle pages, never reads any database and never contacts `digi`. Forward-dated puzzles can't leak: the server only reads files the site has released (`feed-lite.json` and `puzzles-today.json` list released puzzles only), and refuses dates after today's release.

## Privacy

- No accounts, cookies, sessions or server storage. The server keeps nothing between requests except an in-memory cache of the three public site files.
- Tool arguments are a type and a date; the server code logs no arguments (only "site unreachable" style errors). Supabase keeps its own short-lived platform request logs (time, path, status, IP), as for any Edge Function.
- In the chat, the player is the website's own: puzzle progress may be saved in the chat app's frame storage on the player's own device (the engines' usual saves), and is never sent anywhere. The view loads the site's pages, images and the Google fonts the site uses.
- The chat app (Claude or ChatGPT) sees the conversation under its own privacy terms.
- **Proposed line for `privacy.html`** (in the PR for Alec to approve; not added to the site in this change): "**Playing in Claude or ChatGPT.** If you play The Daily Noodle inside a chat app, our in-chat player only asks our server for a puzzle type and date. It doesn't sign you in, record your plays or results, or store anything you type; your progress stays on your own device. The chat app's own privacy policy covers your conversation."

## Tracking (left for later: a decision for Alec)

Version 1 sends nothing to `digi`: the view drops `dn-track.js` and its CSP can't reach Supabase. Options for later, cheapest first:

1. Count tool calls in the `noodle-mcp` project's own logs (aggregate, no user data, nothing added to `digi`).
2. Add `?via=claude` to links that open the website, so site visits from chats show in the existing admin as a source (records only what the site already records).
3. Record in-chat plays in `digi` like web plays (`via=claude`), as #182 first proposed. Needs the view's CSP to allow `digi`, the tracker to run in the frame, and a privacy-page change; the riskiest, as it touches the app's backend and quotas.

## What could break, and how it is prevented

| Risk | Prevention | Checked by |
| --- | --- | --- |
| The site's build or deploy picks up the new code | `mcp/` is not in `tools/build-site.js`'s published folders (`icons`, `assets`, `engines`, `reports`, `.well-known`); `toolchain/` is never published; the Build feed workflow is unchanged. The new workflow `mcp-server.yml` runs only on pull requests that touch `mcp/**` and only reads. | The site's full suite (`npm test`, `content.js --all`) on this branch; `build-site.js` dry run listing no `mcp/` file |
| The app's backend (`digi`) is touched or its quotas used | Separate project; the server reads only three fixed site URLs; the view's CSP allows only the site and font hosts; the tracker and every other script are stripped. | Unit tests (fetches only the three URLs, GET, no credentials); browser tests (every request recorded: none off-site, none to `supabase`, no `dn-track.js`) |
| Shared free-plan org quota with `digi` | Tiny responses, cached upstream reads, strict 64 kB body cap; listing not public yet. | Decision for Alec before the listing (own organisation or a Worker) |
| The free project is paused for no database activity | Only the in-chat app stops; the site and app are unaffected. | Decision for Alec before the listing |
| Free text reaches the server or other players | Enum + date only, strict objects, no storage, no output shown to others. | `test/inputs.test.mjs` (bad types, dates, extra keys, non-objects, unknown tools: all refused before any fetch) |
| Puzzle answers spoil the chat | The server never fetches the puzzle page; only the view does, inside the frame. | `tools.test.mjs` (no `DN_PUZZLE` data in any result) |
| An engine or page change on the site breaks the in-chat player | The view checks the page shape (one data script, one engine) and otherwise offers "Play it on dailynoodle.co.uk". | `test/browser/view.test.mjs` plays all nine types and solves a Tally through the real engine |
| `how-to-play.html` is rewritten (issue #179) | The reader takes any paragraphs, lists, captions and headings in `<section id="<type>">`; if none, a link to the guide. | `units.test.mjs` against the repo's own guide |
| Saves, keys, ids, paths or share text change | No site file is edited except `SITE.md` and this ADR. | `git diff --stat main` |
| Secrets leak | None are needed or used. | Review |

## Rollback

Nothing on the site to roll back. To take the in-chat app down: delete or redeploy the `noodle-mcp` function (or pause the `noodle-mcp` project) in Supabase, and remove the custom connector in Claude.
