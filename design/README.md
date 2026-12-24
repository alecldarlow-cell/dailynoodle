# The Daily Noodle design system

The one place for how The Daily Noodle looks and reads, on the website and in the app. Nothing in this folder is published or loaded by a page.

| File | What it is |
| --- | --- |
| `README.md` | The style guide |
| `tokens.json`, `tokens.css` | Every colour, text style, space and corner size, in light and dark. `tokens.json` is the source; the CSS is a copy of it |
| `components.md`, `components.css` | The shared pieces, from the masthead to the finish sheet |
| `mapping.md` | Which name in the code goes with which name here |
| `prompts.md` | Prompts for putting it to use |

The browsable version is Alec’s Daily Noodle design system in Claude. Change the two together.

A small set of daily puzzles for friends and family. The look is a tidy printed puzzle page: warm paper, dark ink, one green, one dab of marigold, and big serif type for the moments that matter.

## Voice

- Plain, warm and brief, in British English. Speak to the player as you.
- A puzzle’s line is a hook in plain words, then what you do. No rules and few numbers: rules live in How to play.
  - “A crossword small enough for a coffee break. Fill every square from the clues.”
  - “Guesstimate your way to winning. What do you reckon?”
- Sentence case everywhere. Only the kicker is in capitals.
- Buttons start with a verb: Play, Share result, Join with a code.
- Celebrate a streak; never nag someone to keep one.
- Puzzle names are single words with a number: Mini 165. The product is The Daily Noodle in text and Daily Noodle in the masthead.
- Use puzzle icons, not emoji, in the interface.

## Principles

- The same every day, so nobody has to relearn a page.
- Less on screen: if something is one step away, leave it off.
- Label on the left, action on the right.
- One main action per screen.

## Colour

- Set pages on `canvas` and cards on `paper`. Write in `ink`, then `muted`, then `faint`.
- `accent` green is the interface colour: buttons, results and links. Text on it is `on-accent`, which is dark in the dark theme.
- `play` marigold marks where you are: the active square, a started round, the noodle’s dot. It is a fill only, with `on-play` on top.
- `board-brand` cobalt belongs to boards and puzzle icons. Don’t use it for buttons.
- `lab` pink means a puzzle on trial, and nothing else.
- Never signal right, wrong or played by colour alone: add a tick, a cross or words.
- Every colour has a light and a dark value. Pages follow the phone’s setting.

## Type

- **Archivo** for names, headings and buttons, and for all interface text inside puzzles.
- **Inter** for reading text on list, league and account pages.
- **Instrument Serif** only for big moments in the players: the puzzle’s name, the result, the stats. Never for body text or buttons.
- Use tabular figures for clocks and scores.

## Layout and shape

- Design for a phone first. Lists stop at `size-page`, start and finish pages at `size-player`.
- Buttons and chips are full pills. Panels use `radius-panel`; the start card and Lab panel use `radius-sheet`.
- Separate list rows with a `hair` rule, not boxes. White cards take `shadow-card` in the light theme; the dark theme has no shadows.
- Everything tappable is at least `size-tap` high, with 8px between targets.
- Focus is a solid 3px `accent` ring, 2px clear of the control.
- Motion is short and quiet, and stops when the phone asks for reduced motion.

## Icons

- Each puzzle has one square icon with dark outlines, white squares, cobalt and marigold. A new puzzle needs one in the same style.
- Interface icons are 24px line drawings with a 1.8px stroke and round ends.

## Where the website and app differ

This guide follows the app where the two disagree, because its light theme is the newer choice (29 November 2026) and its code says the website is to follow. Until it does, match the live site if you are editing the site.

The website’s colours were brought into line on 24 December 2026 (prompt 1, dailynoodle#322): `canvas`, `faint`, `hair`, `lab` and `lab-soft` now match in both themes. What still differs:

| What | Website now | This guide and the app |
| --- | --- | --- |
| Start card, light | #f1f0ec, no shadow | #ffffff with `shadow-card` |
| Button label | Inter 600, 14px | Archivo 700, 15px |
| Second button | White or green-tinted, with an outline | `accent-soft`, no outline |
| Text field corners | 8px | 10px |

The colours match in both, apart from the start card’s own background.

## Shades merged on purpose

These near-duplicates are gone from the website’s stylesheets and `engines/` (24 December 2026, dailynoodle#322); the puzzle pages in `reports/`, the puzzle icons and the logo keep them. They are still in the app until prompt 3 is run. Replace them as you touch each file.

| In the code | Use instead |
| --- | --- |
| Green #0f7a4e (app icon tile) and #157a52 (right answers), light theme | `accent` #0e7a4b |
| Ink #141726 (puzzle pages) | `ink` #15171c |
| Pale yellow #ffefb8 (gold star) | `board-active-word` #fff0b8 |

Keep both reds: `bad` is for text, `board-bad` marks a wrong answer on a board.

## Not covered

- The individual puzzle boards and keyboards, apart from their shared colours.
- Leagues tables, the archive calendar, the stats page and Your year in Noodle.
- The News and Games sites.
- Components are pictures of the real ones written by hand, not the live code.
