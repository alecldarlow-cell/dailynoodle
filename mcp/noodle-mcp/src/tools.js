// The three tools. HARD RULE (Alec, 28 Nov 2026, issue #182): no communication between
// players. Every input is a puzzle type from a fixed list of nine and/or a date; there is no
// free-text field anywhere, objects are strict (unknown keys are refused), and nothing a user
// sends is stored, logged or shown to anyone else. Every tool is read-only.
import * as z from 'zod';
import { TYPES, NAMES, LINES, PAGE_PATH, isCalendarDate, longDate, shortDate, pageUrl, guideUrl, SITE } from './types.js';
import { guideSection } from './guide.js';
import { SiteError } from './site.js';

export const UI_URI = 'ui://daily-noodle/player.html';
// Both tools show the player view: the list as a card of the nine, a puzzle in the site's player.
// The view may call play_puzzle itself (a Play button on the list card): `visibility` is the
// MCP Apps way to allow that and `openai/widgetAccessible` is ChatGPT's (28 Nov 2026).
const UI_LINK = { ui: { resourceUri: UI_URI, visibility: ['model', 'app'] }, 'ui/resourceUri': UI_URI, 'openai/widgetAccessible': true };

const Type = z.enum(TYPES).describe('Which daily puzzle: ' + TYPES.join(', ') + '.');
const DateArg = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .refine(isCalendarDate, 'Not a real calendar date')
  .describe('A past day in YYYY-MM-DD form (London calendar). Leave out for today.');

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

const TYPE_GUIDE = 'mini (a small crossword), doku (a crossword with no clues: place letter tiles so every line is a word), ' +
  'sweep (find the mines by logic, no guessing), path (a trail from 1 to 36 through every square), ' +
  'link (sort sixteen words into four hidden groups), tangle (find words in a letter grid against the clock), ' +
  'borders (name ten countries from their outlines), reckon (a ten-question estimation quiz) and ' +
  'tally (Sudoku with a maths twist: cages must hit their number).';

export const definitions = {
  list_todays_puzzles: {
    title: "Today's Daily Noodle puzzles",
    description: "List the day's nine Daily Noodle puzzles (daily puzzles from dailynoodle.co.uk): " + TYPE_GUIDE +
      ' Leave out date for today, or give a past date to list that day from the archive. ' +
      'The list is shown as a card of the nine, each with the site\'s own picture and a Play button.',
    inputSchema: z.object({ date: DateArg.optional() }).strict(),
    // Never change an outputSchema's fields. Chat apps may keep the schema they first saw and reject a
    // result that doesn't fit it. This is the schema live since 28–29 Nov 2026 (Worker and Supabase
    // copy, commit 7ec4674b5), `today` included and required: the Claude directory and ChatGPT's review
    // have seen it. Taking `today` out (#220) would break them, so it stays (#224). Anything new goes in
    // the result's _meta, which isn't checked against the schema (TODAY_META below). Test: OUTPUT-SCHEMAS.
    outputSchema: z.object({
      date: z.string(), today: z.boolean(),
      puzzles: z.array(z.object({ type: z.enum(TYPES), name: z.string(), blurb: z.string(), url: z.string() })),
    }),
    annotations: READ_ONLY,
    _meta: UI_LINK,
  },
  play_puzzle: {
    title: 'Play a Daily Noodle puzzle',
    description: 'Open a Daily Noodle puzzle to play right here in the chat, using the same player as dailynoodle.co.uk. ' +
      'Types: ' + TYPE_GUIDE + " Leave out date for today's puzzle, or give a past date to play one from the archive. " +
      'The answer is never sent to you, so you cannot spoil it.',
    inputSchema: z.object({ type: Type, date: DateArg.optional() }).strict(),
    outputSchema: z.object({
      type: z.enum(TYPES), name: z.string(), date: z.string(), path: z.string(),
      url: z.string(), guideUrl: z.string(), embeddable: z.boolean(),
    }),
    annotations: READ_ONLY,
    _meta: UI_LINK,
  },
  how_to_play: {
    title: 'How to play a Daily Noodle puzzle',
    description: "The rules and a first tip for one of the nine Daily Noodle puzzle types, from the site's own guide. " +
      'Use it for any question about how a Daily Noodle puzzle works, its rules or how to start, rather than ' +
      'answering from memory or the web: they differ from similar games (Sweep, for one, never needs a guess). ' +
      'Types: ' + TYPE_GUIDE,
    inputSchema: z.object({ type: Type }).strict(),
    outputSchema: z.object({ type: z.enum(TYPES), name: z.string(), guide: z.string(), url: z.string() }),
    annotations: READ_ONLY,
  },
};

const ok = (text, structuredContent, _meta) => ({ content: [{ type: 'text', text }], structuredContent, ...(_meta ? { _meta } : {}) });
// Whether a list is today's, for the view's card ("Today" or "Archive"; Play sends no date for today's).
export const TODAY_META = 'daily-noodle/today';
const fail = (text) => ({ content: [{ type: 'text', text }], isError: true });
const unreachable = (e) => fail(
  `The Daily Noodle site didn't answer just now (${e.message}). Try again in a minute, or play at ${SITE}/`);

/** The set for a day: today's from puzzles-today.json, earlier days from feed-lite.json. */
async function daySet(site, date) {
  const today = await site.today();
  if (!date || date === today.today) return { date: today.today, today: today.today, items: today.items.map((it) => ({ ...it, json: true })) };
  if (date > today.today) return { date, future: true, today: today.today, items: [] };
  const feed = await site.feed();
  const items = feed.items.filter((it) => it.date === date)
    .map((it) => ({ type: it.type, name: it.headline, path: it.path, json: it.json }));
  return { date, today: today.today, items, feed };
}

const order = (a, b) => TYPES.indexOf(a.type) - TYPES.indexOf(b.type);

export const handlers = {
  async list_todays_puzzles({ date } = {}, site, { via } = {}) {
    let set;
    try { set = await daySet(site, date); } catch (e) { if (e instanceof SiteError) return unreachable(e); throw e; }
    if (set.future) return fail(`${longDate(set.date)} hasn't been released yet. The newest puzzles are from ${longDate(set.today)}; each day's set usually appears by 5 am UK time.`);
    const seen = new Set();
    const puzzles = set.items.filter((it) => !seen.has(it.type) && seen.add(it.type)).sort(order)
      .map((it) => ({ type: it.type, name: it.name || NAMES[it.type], blurb: LINES[it.type], url: pageUrl(it.path, via) }));
    if (!puzzles.length) {
      const first = (set.feed ? set.feed.items : []).map((x) => x.date).sort()[0];
      return fail(`There are no Daily Noodle puzzles for ${longDate(set.date)}.` + (first ? ` The archive starts on ${longDate(first)}.` : ''));
    }
    const today = set.date === set.today;
    const when = today ? `today, ${longDate(set.date)}` : longDate(set.date);
    const lines = puzzles.map((p) => `- ${p.name}: ${p.blurb}`);
    return ok(`Daily Noodle puzzles for ${when}:\n${lines.join('\n')}\n\n` +
      'Any of them can be played here in the chat with play_puzzle. Where the chat shows the card with this message, ' +
      'the nine are already on it, each ready to play, so there is no need to list them again.',
      { date: set.date, today, puzzles }, { [TODAY_META]: today });
  },

  async play_puzzle({ type, date } = {}, site, { via } = {}) {
    let set;
    try { set = await daySet(site, date); } catch (e) { if (e instanceof SiteError) return unreachable(e); throw e; }
    if (set.future) return fail(`${longDate(set.date)} hasn't been released yet, so there's no ${NAMES[type]} for it. The newest is from ${longDate(set.today)}.`);
    const it = set.items.find((x) => x.type === type);
    if (!it) {
      const first = (set.feed ? set.feed.items : []).filter((x) => x.type === type).map((x) => x.date).sort()[0];
      return fail(`There's no ${NAMES[type]} for ${longDate(set.date)}.` + (first ? ` The first ${NAMES[type]} was on ${longDate(first)}.` : ''));
    }
    if (!PAGE_PATH.test(it.path)) return fail(`That puzzle can't be opened here. Play it at ${SITE}/`);
    const name = it.name || NAMES[type];
    const url = pageUrl(it.path, via);
    const embeddable = it.json !== null; // the 39 oldest pages predate the shared players
    const sc = { type, name, date: set.date, path: it.path, url, guideUrl: guideUrl(type, via), embeddable };
    const when = date ? shortDate(set.date) : `today, ${shortDate(set.date)}`;
    if (!embeddable) {
      return ok(`${name} (${when}) is one of the earliest puzzles and plays only on the website: ${url}`, sc);
    }
    return ok(`${name} (${when}) is ready to play in the player shown with this message. ${LINES[type]} ` +
      `Rules: ${guideUrl(type, via)}. If the player doesn't appear, it can be played at ${url}. ` +
      'Show nothing else of the puzzle: no pictures, grids or answers.', sc);
  },

  async how_to_play({ type } = {}, site, { via } = {}) {
    let html;
    try { html = await site.guide(); } catch (e) { if (e instanceof SiteError) return unreachable(e); throw e; }
    const s = guideSection(html, type);
    const url = guideUrl(type, via);
    if (!s) return fail(`The guide for ${NAMES[type]} couldn't be read just now. It's at ${url}`);
    const guide = s.blocks.join('\n');
    return ok(`How to play ${NAMES[type]}\n\n${guide}\n\nFull guide: ${url}`, { type, name: NAMES[type], guide, url });
  },
};
