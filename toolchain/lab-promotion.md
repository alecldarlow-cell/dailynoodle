# Ending a Lab trial: promote, extend or retire

Every Lab trial ends with one of three decisions, and each one is Alec's call (27 Nov 2026: trials are purposefully short).
This is the checklist for carrying out each decision. It was written on 20 Dec 2026, when Tumbler went daily and Tilt was retired. The two before were Tally (Lab to daily, 4–5 Nov 2026; `toolchain/tally-daily-launch-plan.md`) and Redact (retired, 20 Nov 2026).

If the repo and this list disagree, the repo is right. Before starting, list every place the type is wired in, in both repos:

```sh
git grep -il <type>                     # in dailynoodle and in Daily-noodle-app
git grep -il tally                      # the last type that went daily: nearly every daily touchpoint
```

Also read SITE.md › the type's own section, Lab trial votes, From the Lab, Archive and personal stats, and Changing something site-wide.

## Decisions to ask Alec first

Ask with the question tool (his preference), before building:

- **Promote:** which day it goes daily (the next day, or a set date), how far the bank runs (normally to the other dailies' end date), whether it joins the leagues (timed or scored), and its gold-star rule (draft it from the data as about one finish in ten).
- **Retire:** what happens to its unreleased pages. There are three options:
  - remove them, as Redact's were;
  - redate them into the Archive before the first page, as Tilt's were;
  - keep the trial running until they run out.
- **Extend:** the new review date, and whether more pages are needed.

## Promote (worked example: Tumbler, 20–21 Dec 2026)

Do the work in this order: database first (it is additive and harmless until a client uses it), then the website, then the app. The site merges first because the app vendors from it.

### Pages and bank

- Take `dn:badge` off every page of the type. Lab days become ordinary archive days; ids, paths and saves don't change.
- Make the batch tool's `--check` refuse a badge.
- Build the bank to the other dailies' end date (`build-<type>-batch.js --through D`, no `--lab`), then run `--check`.
- Read the new answers and secrets yourself. The gates miss contractions without their apostrophe (WONT), names, abbreviations and insults. Screen them in a way that leaves existing boards matching their seeds (Tumbler's `SECRET_NO` is checked after each draw).

### Database (Supabase `digi`), as `toolchain/sql/<date>-<type>-board.sql`

- Write each function out from its **live** definition (`pg_get_functiondef`), not from the repo's older files.
- Find every hard-coded type list: search `prosrc` for `tally` and `reckon`.
- `board.results` ptype check, `board_submit` (path → type; return false for rounds dated before the first daily), `board_day`.
- A scored type also joins the `('tangle','borders','reckon')` lists in `board_submit`, `board_day`, `board_moment`, `board_overall`, `board_records` and `rec_rows`. A timed type joins none of them.
- Gold in `insights.scorecard_window`, in its own file (the test database has no insights schema).
- Already done in the Lab, so only check: `sync.saves` key check, `admin_dashboard` and `insights.puzzle_types` regexes.
- Add the board file to `tools/tests/board-db.js` and write a backend test (TUMBLER-BOARD) before applying it to live. Write the rollback in the file header.

### Website (one pull request; `content.js --all` and the suite green)

- **Daily set:**
  - order: `tools/card-renderer.js` (then `node tools/sync-cards.js`)
  - `front.js`: out of `LAB_TYPES`, saves in the overall run
  - `archive.js`: `TYPES`, out of `LAB`
  - `tools/build-feed.js`: `puzzles-today.json` `TYPE_OF` and `ORDER`, and the name in the headline list that drops leading zeros ("Tumbler 0065" → "Tumbler 65"; FEED-ZEROS, #301)
  - `tools/build-registry.js`: drop `lab`
  - `tools/prepare-site.js` and `engine-shells.js`
  - `tools/seo-check.js`, `tools/search-meta.js`, `tools/guide-pages.js` (the type page; lede 25 words or fewer)
  - `dn-stats.js`, `tools/noodle-numbers.js` `TIMED`
  - `join.html`
  - `sw.js` (thumb in CORE; bump `VERSION`)
- **Gold:** `dn-core.js` `GOLD` and `GOLD_TARGET`, then `node tools/sync-core.js`. The guide's gold line and the Gold stars list in `how-to-play.html` must match (GUIDE-GOLD).
- **How to play:** a section and pill in `how-to-play.html`, and `engines/finish.js` `GUIDE_TYPES`.
- **Leagues:** `dn-board.js` (`TYPES`, path regex, `SAVES` reader, `PUZZLE_KEY`) and `board.html` (`dayCount` from the launch day).
- **Admin:**
  - `admin.html` `DAILY`
  - `tools/publishing-health.js` and `admin-health.js` (a daily, not Lab)
  - `admin-targets.json`: `types.<type>` targets, and `lab.trials.<type>.promoted` so the Lab tab lists it as promoted
- **Copy:** search for the count of dailies (`git grep -iE "\bnine\b|9 daily"`) in About, `free-daily-puzzles.html`, `puzzle-leagues.html`, README, `search-meta.js`, `board.html` and `dn-year.js`.
  - The share card image (`assets/share-card-v2.png`) shows the count and the icons. It needs a new design from Alec, so leave it and say so.
- **Inline scripts changed:** run `node tools/csp.js`.
- **The in-chat app (`mcp/noodle-mcp`)** has frozen output schemas. It drops types it doesn't offer (`src/site.js`), so a new daily is left out, not an error. Offering it in chat needs a schema change and a redeploy by Alec.
- **Tests:** update every daily-type list the change rightly moves (gold, guide, publishing health, structured data, noodle numbers fixture, guide pages, archive and board counts). Never edit a test or baseline just to get it green.
- **SITE.md:** in the same commit (the type's section gets a Launch entry).

### App (Daily-noodle-app; a second PR after the site; `npm run check`)

- `@noodle/core`:
  - the type moves from `LAB_TYPES` to `PUZZLE_TYPES` (ids, labels, gold and its parity test, played, stats, streaks, board)
  - vendored site files: `scripts/vendor-site.js`
- **Screens:** its player stops using the Lab start card, Lab finish sheet and vote, and shares its short link. Today lists it with the dailies. The Archive picker gains its tile.
- **Release:** over the air if the runtime fingerprint is unchanged. Publishing a production update is Alec's call (or his explicit go-ahead).

### Verify after the first daily goes live

- `puzzles-today.json` lists the type.
- `/<type>` opens today's puzzle.
- The guide link works.
- The registry shows no runway warning.
- A dry `board_day` read for the type returns without error.

## Retire (worked example: Tilt, 20 Dec 2026; Redact, 20 Nov 2026)

- Add `LAB_RETIRED.<type> = '<first day off>'` in `front.js`, `archive.js` and the app's `packages/core/src/lab.ts`.
- Keep the type in `LAB_TYPES`, `admin_lab`, `lab_vote` and sync, so released pages, saves and its figures stay.
- Released pages never change.
- For unreleased pages, do what Alec chose:
  - **remove** them;
  - **redate** them onto free days before the first page (file name, `dn:date` and `og:url`; boards, ids and seeds unchanged; then `--check`);
  - **back-fill** more boards into the Archive (Redact's 60).
- To list every past puzzle in the Archive's All, played or not, add the type to `LAB_IN_ALL` in `archive.js` and in the app.
- `tools/build-registry.js`: set `retired` (so no runway warning) and keep `lab`.
- `admin-targets.json` `lab.trials.<type>.retired`.
- SITE.md: the type's section gets a Retired entry.

## Extend

- Set a new `lab.trials.<type>.review` in `admin-targets.json`. Otherwise admin's Today shows "Lab decision overdue".
- If the pages run out before the new date, add more (`build-<type>-batch.js --through D --lab`).
- Record it in SITE.md › Lab trial votes.
