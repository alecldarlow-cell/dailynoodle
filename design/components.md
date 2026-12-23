# Components

How each shared piece should look and behave. The matching styles are in `components.css`, for reference only.

## Masthead

The header on every list page: noodle tile, wordmark and the page name. Supply the page name and, on Today, the date. The name reads Daily Noodle here, with Noodle in `accent`; in running text it is The Daily Noodle. It stays at the top as the page scrolls.

Hand-written from `front.css` `.mast` and the app’s `Screen.tsx`.

## TabBar

The five main places, fixed to the bottom on phones and a row under the masthead from 720px. Always in this order, always with labels. Show the current tab by colour only: `accent` icon, `ink` label, no animation.

Hand-written from `front.css` `.tabs`.

## PuzzleCard

One puzzle in a list: its icon, name, house line and one thing on the right. That one thing is How to play, then Continue once started, then the result once finished. Never show two. Supply the puzzle type, number, day and the player’s state. A finished puzzle gets a green tick, a started one a marigold dot, a gold star result the coin.

Hand-written from `front.css` `.puzzle-card` and the app’s `PuzzleRow.tsx`. Results shown are examples.

## Chip

A filter pill, used to pick a puzzle type on How to play. One is selected at a time, set with `aria-pressed`. The pill looks 34px tall, so give it a 44px tap area. Today’s list has no filters: don’t add them back there.

Hand-written from `front.css` `.chip`.

## LabPanel

The pink panel of puzzles on trial, under the day’s set. Pink means Lab and nothing else. Supply the running trials; hide the panel when there are none.

Hand-written from `front.css` `.labpanel`.

## Button

One button in four looks: filled, tonal, text and destructive.

- **Filled**, 52px: the one most likely action on a screen. Never two.
- **Tonal**, 44px: the second choice.
- **Text**: minor actions.
- **Destructive**: soft red, never solid.

Start labels with a verb: Share result, Join with a code. Keep 8px between buttons. The app makes up the tap area to 48px.

Hand-written from the app’s `Button.tsx`. The website’s own buttons still differ: see the main guide.

## TextField

A labelled text box with an optional line of help below. The label is always visible: a placeholder doesn’t replace it. The edge is `muted`, not `hair`, so it can be seen. An error turns the edge and help line `bad` and says what to do. Example wording is illustrative.

Hand-written from the app’s `TextField`. The error look is an addition, built from the site’s red message text.

## Switch

A setting that takes effect at once. Label on the left, switch on the right, and the whole row can be tapped. Off uses `switch-off`, which stays visible in both themes.

Hand-written from `account.css` `.ac-sw`.

## Board

A grid being played, under the slim bar with its name and clock. The current square is `play`, the rest of its word `board-active-word`. Letters on marigold stay dark in both themes. This shows the colours at rest, not a playable grid: each puzzle has its own engine.

Hand-written from `house.css` `.dn-bar` and `mini.css`.

## StartCard

The page before a puzzle starts: name, icon, house line and one Play button. The heading gives the state: Ready to play, Yesterday’s Mini, From the archive. Rules belong in How to play, not here. Supply the type, date, state and three stats. Figures shown are examples.

Hand-written from `house.css` `.dn-start` and the app’s start card.

## FinishSheet

The page after a puzzle: one label, one big result, one line, then Share. Share result is the only filled button; the next puzzle is tonal below it. Never let two figures compete for the hero size. Supply the puzzle, result, streak and next puzzle. Figures shown are examples.

Hand-written from `finish.css`.
