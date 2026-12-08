# tools/data — game data the puzzle tools still use

On 22 Nov 2026 Noodle Games moved to its own site and repo (games.dailynoodle.co.uk,
`alecldarlow-cell/dailynoodle-games`). Three daily puzzles take data from a game:

- `ballpark.html` — Ballpark's fact bank (`const PACKS=` / `const TOUR=`), which the daily
  Reckon shares (`tools/build-reckon-batch.js`, `tools/apply-ballpark-fixes.js`).
- `borderline.html` — Borderline's atlas (`const DATA=`), which the daily Borders draws its outlines,
  tiers and nearby-country options from (`tools/build-borders-batch.js`; copied 8 Dec 2026, when the
  tool still read the forwarding page left in `reports/` and could not build; `--verify` reproduced all
  682 live days byte for byte from this copy).
- `yarn.html` — Yarn's level boards and word lists, which the daily Tangle must never
  repeat and keeps its word rule in step with (`tools/yarn-*.js`, `tools/tests/unit/yarn.test.js`).

These are copies of the game pages as they were at the split; they are not published.
The live games are in the games repo. When Ballpark's bank or Yarn's levels change there,
copy the page here too (and the reverse for a fix made here), so the two stay in step.

Also here (not a game page):

- `redact-tangle-words.json`: the daily Tangle's 3–7 letter common and rarer words as they were
  on 29 Nov 2026, before 150 forthcoming Tangle boards were rebuilt for the dead-tile rule.
  `tools/redact.js` reads its answer pool and alternative-solution words from this frozen copy
  instead of the live Tangle pages, so every Redact page still regenerates from its seed.
