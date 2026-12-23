# Prompts

Paste one at a time into a Claude Code session that has the repo. Do them in order: 1 to 3 bring the site and app into line, 4 to 6 are for later. Prompts 1 to 3 change how things look, so if you queue one as a GitHub issue, don’t give it the label that lets it merge by itself.

## 1. Website colours

```text
In alecldarlow-cell/dailynoodle, bring the website’s colours into line with the design system.

Read SITE.md, then design/README.md, design/mapping.md and design/tokens.json.

Change colour values only: no layout, wording, sizes or variable names.
- Apply every change listed for the website in design/mapping.md, in light and dark.
- Apply the “Shades merged on purpose” table in design/README.md to front.css, the other root stylesheets and engines/.
- Carry the new light background through everywhere it is repeated: theme-color tags, manifest.webmanifest, sw.js, tools/short-links.js and the puzzle pages’ --paper.
- Leave the files in reports/, the puzzle icons and the logo alone.
- Leave the start card’s own background for the next job.

Check that body text still has at least 4.5:1 contrast in both themes.
If a test expects an old colour, or a screenshot baseline would need redrawing, list it and ask me before you change it.

Open a pull request with before and after screenshots of Puzzles, one start card and one finish sheet, at 390px wide in light and dark. Don’t merge it until I say so.
```

## 2. Website start card, buttons and fields

```text
In alecldarlow-cell/dailynoodle, bring the start card, buttons and text fields into line with the design system.

Read SITE.md, then design/README.md and the StartCard, Button and TextField sections of design/components.md. The matching styles are in design/components.css.

- Start card: white with the soft card shadow in the light theme. Dark stays as it is.
- Buttons on Leagues, Account and Archive: Archivo 700 at 15px. One filled button per screen, 52px tall. Others are 44px with a soft green fill and no outline. Destructive ones are soft red.
- Text fields: 10px corners, a visible edge and a label that is always shown.

Keep every id, link, saved-progress key and piece of wording. Keep every tap target at least 44px tall. Don’t touch the finish sheet’s Share button.
If a screenshot baseline would need redrawing, list it and ask me first.

Open a pull request with before and after screenshots at 390px wide in light and dark. Don’t merge it until I say so.
```

## 3. App shades

```text
In alecldarlow-cell/Daily-noodle-app, apply the merged shades from the design system.

Follow CLAUDE.md. The design system is in the website repo, alecldarlow-cell/dailynoodle, in design/: read README.md and mapping.md there.

- Apply every change listed for the app in mapping.md to src/shared/theme/tokens.ts and src/shared/theme/puzzle.ts. Keep the names in the code.
- Search src/ for the old values written directly into components and use the theme instead. Leave the launcher icon, splash screen and pictures alone.
- Keep both reds.

Some tests may expect the old values. List them and ask me before you change any.
Run npm run check. Open a pull request with before and after screenshots of Today, a start card and a finish sheet if you can make them; if not, say so. Don’t merge it until I say so.
```

## 4. Build something new

Fill in the first line.

```text
Build [what you want] for The Daily Noodle [website / app].

Read design/README.md, design/components.md and design/tokens.json in alecldarlow-cell/dailynoodle before you design anything.

- Use the existing pieces first. If you need a new one, say why and keep it in the same style.
- Use the colours, text styles, spaces and corners in tokens.json. Don’t add new ones without asking.
- Write in the voice the guide describes.
- Design for a 390px phone first, in light and dark.

Show me a picture of it in both themes before you write the final code.
```

## 5. A new puzzle’s icon and pages

Fill in the first line.

```text
Design the icon, start card and finish sheet for a new Daily Noodle puzzle called [name]. It works like this: [one or two sentences].

Read design/README.md and design/components.md in alecldarlow-cell/dailynoodle, and look at the existing icons in assets/*-thumb.svg.

- Icon: one square SVG in the same style, clear at 32px and at 132px. Give me three ideas to choose from.
- House line: a hook in plain words, then what you do. No rules.
- Start card and finish sheet: the same layout as the other puzzles, in light and dark.

Show me pictures first. Don’t change the site or app yet.
```

## 6. Check for drift

```text
Check whether The Daily Noodle website and app still match the design system. Report only: change nothing.

Compare design/tokens.json and design/components.md in alecldarlow-cell/dailynoodle with that site’s stylesheets and with src/shared/theme and src/shared/ui in alecldarlow-cell/Daily-noodle-app.

List, most noticeable first:
1. Colours, text styles, sizes or corners that differ, with the file and both values.
2. Colours used in the code that aren’t in the design system.
3. Text below 4.5:1 contrast.
4. Places where the code is the better choice and the design system should change.

Finish with the three fixes you would do first.
```
