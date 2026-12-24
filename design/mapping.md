# Names in the code and names here

Keep the names in the code. Only the values change. Checked against the website at 27cc68d and the app at 90250de; the website rows again after prompt 1 (dailynoodle#322, 24 December 2026).

## Website: `front.css`

| In the code | Here | Change needed |
| --- | --- | --- |
| `--canvas` | `canvas` | none |
| `--paper` | `paper` | none |
| `--ink` | `ink` | none |
| `--muted` | `muted` | none |
| `--faint` | `faint` | none |
| `--hair` | `hair` | none |
| `--play` | `play` | none |
| `--puzzles` | `accent` | none |
| `--puzzles-soft` | `accent-soft` | none |
| `--lab` | `lab` | none |
| `--lab-soft` | `lab-soft` | none |
| `--bad` | `bad` | none |
| `--on-play` | `on-play` | none |
| `--started-ink` | `started-ink` | none |

`engines/house.css`, `engines/finish.css` and each `engines/<type>.css` declare some of the same colours again; the light `canvas` is the puzzle pages’ `--paper` and the finish sheet’s `--f-bg`. It is also repeated outside CSS: `theme-color` tags on the root pages, `admin.html`, `manifest.webmanifest`, `sw.js` (the offline page), `tools/short-links.js` and `tools/tests/run.js` (`front:dark`). Change them together. The in-chat app (`mcp/noodle-mcp/src/view.js`) has its own copy and is not covered here.

## App: `src/shared/theme/tokens.ts`

| In the code | Here | Change needed |
| --- | --- | --- |
| `canvas` | `canvas` | none |
| `paper` | `paper` | none |
| `ink` | `ink` | none |
| `muted` | `muted` | none |
| `faint` | `faint` | none |
| `hair` | `hair` | none |
| `accent` | `accent` | none |
| `accentSoft` | `accent-soft` | none |
| `play` | `play` | none |
| `onPlay` | `on-play` | none |
| `bad` | `bad` | none |
| `badSoft` | `bad-soft` | none |
| `brand` | `brand` | light: #0f7a4e → #0e7a4b; dark: #0f7a4e → #0e7a4b |
| `onBrand` | `board-on-brand` | none |
| `startedInk` | `started-ink` | none |
| `onAccent` | `on-accent` | none |
| `tileFrame` | `tile-frame` | none |
| `tileCell` | `tile-cell` | none |
| `tileLock` | `tile-lock` | none |
| `switchOff` | `switch-off` | none |
| `labSoft` | `lab-soft` | none |
| `labInk` | `lab` | none |
| `labLine` | `lab-line` | none |

## App: `src/shared/theme/puzzle.ts`

| In the code | Here | Change needed |
| --- | --- | --- |
| `paper` | `canvas` | none |
| `card` | `board-card` | none |
| `ink` | `ink` | light: #141726 → #15171c |
| `inkSoft` | `board-ink-soft` | light: #5a5f73 → #545a6e |
| `line` | `board-line` | light: #141726 → #15171c |
| `lineSoft` | `board-line-soft` | none |
| `cellEdge` | `board-cell-edge` | none |
| `block` | `board-block` | light: #141726 → #15171c |
| `active` | `play` | none |
| `activeWord` | `board-active-word` | none |
| `onActive` | `on-play` | light: #141726 → #15171c; dark: #141726 → #15171c |
| `onWord` | `ink` | light: #141726 → #15171c |
| `good` | `accent` | light: #157a52 → #0e7a4b |
| `bad` | `board-bad` | none |
| `near` | `board-near` | none |
| `brand` | `board-brand` | none |
| `sheet` | `paper` | none |
| `onBrand` | `board-on-brand` | none |
| `brandTint` | `board-brand-tint` | none |
| `gold` | `board-gold` | none |
| `goldTint` | `board-gold-tint` | light: #ffefb8 → #fff0b8; dark: #3b3010 → #4a4220 |
| `goldInk` | `board-gold-ink` | none |
| `sheetSoft` | `board-ink-soft` | none |
| `sheetBad` | `bad` | light: #c2362b → #b3261e |

Not listed because they have no name here yet: `actInk`, `rule`, `hair`, `cellAlt`, `nearTint` and `badTint`. Leave them as they are.
