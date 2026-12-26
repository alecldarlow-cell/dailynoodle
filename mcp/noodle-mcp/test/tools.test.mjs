// The three tools, called the way a chat app calls them (tools/call over the real HTTP
// handler), against a stand-in for the public site built from this repo's own files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { harness, textOf, TODAY, REPO, feedLite, siteFiles } from './helpers.mjs';
import { createRequire } from 'node:module';
import { TYPES, NAMES, LINES } from '../src/types.js';

const require = createRequire(import.meta.url);

const call = (h, name, args) => h.rpc('tools/call', { name, arguments: args }).then((r) => r.result);
const yesterday = (() => {
  const dates = [...new Set(feedLite().items.map((i) => i.date))].filter((d) => d < TODAY.today).sort();
  return dates[dates.length - 1];
})();

test('GIVEN today\'s set on the site WHEN list_todays_puzzles is called with no date THEN it lists the nine in the daily order', async () => {
  const h = harness();
  const r = await call(h, 'list_todays_puzzles', {});
  assert.equal(r.isError, undefined);
  assert.equal(r.structuredContent.date, TODAY.today);
  assert.deepEqual(r.structuredContent.puzzles.map((p) => p.type), TYPES);
  for (const p of r.structuredContent.puzzles) {
    const src = TODAY.items.find((i) => i.type === p.type);
    assert.equal(p.name, src.name);
    assert.equal(p.url, `https://dailynoodle.co.uk/${src.path}?via=claude`, 'links to the site carry ?via=claude (28 Nov 2026)');
    assert.ok(p.blurb.length > 20);
  }
  assert.match(textOf(r), /Daily Noodle puzzles for today/);
  // "today" is in structuredContent, as in the live schema (OUTPUT-SCHEMAS in server.test.mjs), and in _meta too
  assert.equal(r._meta['daily-noodle/today'], true, 'the card says "today" and its Play buttons send no date');
  assert.equal(r.structuredContent.today, true);
  assert.deepEqual(h.fetch.calls.map((c) => c.url), ['https://dailynoodle.co.uk/puzzles-today.json']);
});

test('GIVEN the site lists a daily this server does not offer (Tumbler, from 21 Dec 2026) WHEN listing or playing THEN site.js leaves it out and the result still fits the frozen schema', async () => {
  // GIVEN today's set with a Tumbler item added, as the site's puzzles-today.json has from 21 Dec 2026
  const files = siteFiles(), today = JSON.parse(files['/puzzles-today.json']);
  today.items.push({ type: 'tumbler', id: 'DP·TUMB·0065', name: 'Tumbler 65', path: 'reports/2026-12-21-word-tumbler-0065.html' });
  const h = harness({ files: { ...files, '/puzzles-today.json': JSON.stringify(today) } });
  // WHEN the day is listed
  const r = await call(h, 'list_todays_puzzles', {});
  // THEN the result is the offered types only, in order, with no error
  assert.equal(r.isError, undefined, JSON.stringify(r));
  assert.deepEqual(r.structuredContent.puzzles.map((p) => p.type), TYPES);
  // AND a past day's Lab trials or later dailies in the feed are left out the same way
  const past = await call(harness(), 'list_todays_puzzles', { date: yesterday });
  assert.ok(past.structuredContent.puzzles.every((p) => TYPES.includes(p.type)));
});

test('GIVEN a past date WHEN list_todays_puzzles is called with it THEN it lists that day from the archive', async () => {
  const h = harness();
  const r = await call(h, 'list_todays_puzzles', { date: yesterday });
  assert.equal(r.structuredContent.date, yesterday);
  assert.equal(r._meta['daily-noodle/today'], false);
  // Today's date given explicitly still counts as today.
  assert.equal((await call(harness(), 'list_todays_puzzles', { date: TODAY.today }))._meta['daily-noodle/today'], true);
  const expected = feedLite().items.filter((i) => i.date === yesterday && TYPES.includes(i.type)).map((i) => i.path).sort();
  assert.deepEqual(r.structuredContent.puzzles.map((p) => p.url.replace('https://dailynoodle.co.uk/', '').replace('?via=claude', '')).sort(), expected);
});

test('GIVEN a date after the newest release WHEN listing or playing THEN it says it has not been released, and fetches nothing else', async () => {
  const h = harness();
  const future = `${Number(TODAY.today.slice(0, 4)) + 1}${TODAY.today.slice(4)}`;
  for (const [name, args] of [['list_todays_puzzles', { date: future }], ['play_puzzle', { type: 'mini', date: future }]]) {
    const r = await call(h, name, args);
    assert.equal(r.isError, true, name);
    assert.match(textOf(r), /hasn't been released/);
  }
  assert.ok(h.fetch.calls.every((c) => c.url === 'https://dailynoodle.co.uk/puzzles-today.json'));
});

test('GIVEN a date before the archive starts WHEN listing THEN it says there are none', async () => {
  const r = await call(harness(), 'list_todays_puzzles', { date: '2026-01-05' });
  assert.equal(r.isError, true);
  assert.match(textOf(r), /no Daily Noodle puzzles for Monday 5 January 2026\. The archive starts on Friday 10 July 2026\./);
});

// Every string in a puzzle's data (answers, words, clues, options, countries…), read the way
// tools/puzzle-json.js reads it, except its id/type/band labels.
function puzzleStrings(rel) {
  const { parseDnPuzzle } = require(path.join(REPO, 'tools', 'puzzle-json.js'));
  const data = parseDnPuzzle(fs.readFileSync(path.join(REPO, rel), 'utf8'), rel);
  const out = new Set();
  (function walk(v, key) {
    if (typeof v === 'string') { if (!['id', 'type', 'band', 'date'].includes(key) && v.trim().length >= 4) out.add(v.trim().toLowerCase()); }
    else if (Array.isArray(v)) v.forEach((x) => walk(x, key));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, k);
  })(data, '');
  return [...out];
}

// Words the tools always say whatever the puzzle (type names, house lines, URL words): a puzzle
// whose answer is "SWEEP" or "MINI" can't be told apart from them, so they are not checked.
const VOCAB = new Set([...TYPES, ...Object.values(LINES).join(' ').toLowerCase().match(/[a-z']+/g),
  'daily', 'noodle', 'today', 'crossword', 'logic', 'word', 'geo', 'quiz', 'reports', 'html', 'https', 'play', 'puzzles', 'rules']);

// Whole words only: a Link word like PORT must not match inside "reports/" in every URL.
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const says = (text, x) => new RegExp(`(^|[^a-z0-9])${esc(x)}($|[^a-z0-9])`).test(text);

// What tool replies say: every string value in them (the chat text, structuredContent, _meta),
// lower-cased, one per line. Not their raw JSON: its own syntax (true, false, null, and keys
// such as "name" or "date") is the server's schema, not puzzle data, and Tangle 62's TRUE
// (7 Dec 2026) "leaked" from "embeddable":true (#265). Real strings also keep a newline as a
// word boundary; raw JSON writes it "\n", so a word just after one went unseen.
function replyText(...replies) {
  const out = [];
  (function walk(v) {
    if (typeof v === 'string') out.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  })(replies);
  return out.join('\n').toLowerCase();
}

// The tools' own wording on a day: what play_puzzle and list_todays_puzzles say for a stand-in
// set that carries no puzzle at all (each item only its type's name and a made-up page). As with
// VOCAB, a puzzle word in it can't be told apart from it: ELSE in "Show nothing else of the
// puzzle" (Tangle 64, 9 Dec 2026, #265), or CARD, NEED, EACH, and the day and month names.
async function toolWording(date, type) {
  const items = TYPES.map((t) => ({ type: t, id: t, name: NAMES[t], path: `reports/${date}-${t}.html` }));
  const h = harness({ files: { '/puzzles-today.json': JSON.stringify({ today: date, items }) } });
  return replyText(await call(h, 'play_puzzle', { type }), await call(h, 'list_todays_puzzles', {}));
}

/** The puzzle's strings that the replies say and the tools' own wording doesn't. */
const leaked = (strings, said, wording) => strings.filter((x) => !VOCAB.has(x) && !says(wording, x) && says(said, x));

/** The site as it stood on a past day: that day's set as puzzles-today.json, from feed.json. */
function siteOn(date) {
  const items = JSON.parse(fs.readFileSync(path.join(REPO, 'feed.json'), 'utf8')).items
    .filter((i) => i.kind === 'puzzle' && i.date === date && TYPES.includes(i.type))
    .map((i) => ({ type: i.type, id: i.id, name: i.headline, path: i.path }));
  return { ...siteFiles(), '/puzzles-today.json': JSON.stringify({ today: date, items }) };
}

for (const type of TYPES) {
  test(`GIVEN today's ${type} WHEN play_puzzle and list_todays_puzzles are called THEN they name the page for the player and send none of the puzzle's data`, async () => {
    const h = harness();
    const r = await call(h, 'play_puzzle', { type });
    const src = TODAY.items.find((i) => i.type === type);
    assert.equal(r.isError, undefined);
    assert.deepEqual(r.structuredContent, {
      type, name: src.name, date: TODAY.today, path: src.path,
      url: `https://dailynoodle.co.uk/${src.path}?via=claude`, guideUrl: `https://dailynoodle.co.uk/how-to-play.html?via=claude#${type}`, embeddable: true,
    });
    const list = await call(h, 'list_todays_puzzles', {});
    assert.deepEqual(leaked(puzzleStrings(src.path), replyText(r, list), await toolWording(TODAY.today, type)), [], 'leaked');
    // The server never even fetches the page (so number-only puzzles like Sweep can't leak either).
    assert.ok(h.fetch.calls.every((c) => !c.url.includes('/reports/')));
  });
}

// #265: the weekly run on Mon 7 Dec 2026 failed on Tangle 62's TRUE, and on 9 Dec the same test
// failed on Tangle 64's ELSE. Both days are replayed as the site stood, so they stay covered.
for (const [date, rel, word] of [
  ['2026-12-07', 'reports/2026-12-07-word-tangle-0062.html', 'true'],
  ['2026-12-09', 'reports/2026-12-09-word-tangle-0064.html', 'else'],
]) {
  test(`GIVEN the site on ${date}, whose Tangle has ${word.toUpperCase()} among its words WHEN play_puzzle and list_todays_puzzles are called THEN the leak check finds nothing, where the raw JSON matched`, async () => {
    const h = harness({ files: siteOn(date) });
    const r = await call(h, 'play_puzzle', { type: 'tangle' });
    assert.equal(r.structuredContent.path, rel);
    const list = await call(h, 'list_todays_puzzles', {});
    const strings = puzzleStrings(rel);
    assert.ok(strings.includes(word), `the puzzle has ${word}`);
    assert.ok(says((JSON.stringify(r) + JSON.stringify(list)).toLowerCase(), word), `the raw JSON says ${word}: the old false alarm`);
    assert.deepEqual(leaked(strings, replyText(r, list), await toolWording(date, 'tangle')), []);
  });
}

test('GIVEN Tangle 62\'s words WHEN a reply carries one (on a line of its own, in a structured field, or TRUE as text) THEN the leak check names it', async () => {
  const date = '2026-12-07';
  const h = harness({ files: siteOn(date) });
  const r = await call(h, 'play_puzzle', { type: 'tangle' });
  const list = await call(h, 'list_todays_puzzles', {});
  const strings = puzzleStrings('reports/2026-12-07-word-tangle-0062.html');
  const wording = await toolWording(date, 'tangle');
  const check = (reply) => leaked(strings, replyText(reply, list), wording);
  assert.deepEqual(check(r), [], 'the real reply sends nothing');
  // The star word after a newline: in raw JSON that read "\nargument", which the old check missed.
  assert.deepEqual(check({ ...r, content: [{ type: 'text', text: `${textOf(r)}\nargument` }] }), ['argument']);
  assert.deepEqual(check({ ...r, structuredContent: { ...r.structuredContent, name: 'Tangle 62: garment' } }), ['garment']);
  // TRUE is still a puzzle word when a reply says it in words; only JSON's literal true is left out.
  assert.deepEqual(check({ ...r, _meta: { note: 'true' } }), ['true']);
});

test('GIVEN a past date WHEN play_puzzle is called THEN it opens that day\'s puzzle of the type', async () => {
  const r = await call(harness(), 'play_puzzle', { type: 'mini', date: yesterday });
  const src = feedLite().items.find((i) => i.date === yesterday && i.type === 'mini');
  assert.equal(r.structuredContent.path, src.path);
  assert.equal(r.structuredContent.date, yesterday);
  assert.equal(r.structuredContent.embeddable, true);
});

test('GIVEN a day before a type existed WHEN play_puzzle is called THEN it says when that type started', async () => {
  const r = await call(harness(), 'play_puzzle', { type: 'tally', date: '2026-08-16' });
  assert.equal(r.isError, true);
  assert.match(textOf(r), /no Tally for Sunday 16 August 2026\. The first Tally was on/);
});

test('GIVEN one of the earliest self-contained pages WHEN play_puzzle is called THEN it is marked as website-only', async () => {
  const r = await call(harness(), 'play_puzzle', { type: 'sweep', date: '2026-08-16' });
  assert.equal(r.isError, undefined);
  assert.equal(r.structuredContent.embeddable, false);
  assert.equal(r.structuredContent.path, 'reports/2026-08-16-logic-sweep.html');
  assert.match(textOf(r), /plays only on the website/);
});

for (const type of TYPES) {
  test(`GIVEN the site's guide WHEN how_to_play is called for ${type} THEN it returns that type's rules from the guide`, async () => {
    const h = harness();
    const r = await call(h, 'how_to_play', { type });
    assert.equal(r.isError, undefined);
    const html = fs.readFileSync(path.join(REPO, 'how-to-play.html'), 'utf8');
    const section = new RegExp(`<section[^>]*id="${type}"[\\s\\S]*?</section>`).exec(html)[0];
    const intro = /<p class="guide-intro">([\s\S]*?)<\/p>/.exec(section)[1].replace(/<[^>]+>/g, '');
    assert.ok(r.structuredContent.guide.includes(intro.trim()), 'intro');
    assert.match(r.structuredContent.guide, /^1\. /m);
    assert.equal(r.structuredContent.url, `https://dailynoodle.co.uk/how-to-play.html?via=claude#${type}`);
    assert.ok(!/Play today/.test(r.structuredContent.guide), 'the play link is left out');
    assert.deepEqual(h.fetch.calls.map((c) => c.url), ['https://dailynoodle.co.uk/how-to-play.html']);
  });
}

test('GIVEN the site is unreachable WHEN any tool is called THEN it answers with a friendly error, not a crash', async () => {
  for (const opts of [{ fail: true }, { status: 503 }, { files: { '/puzzles-today.json': 'not json', '/how-to-play.html': '<p>nothing</p>', '/feed-lite.json': '{' } }]) {
    const h = harness(opts);
    for (const [name, args] of [['list_todays_puzzles', {}], ['play_puzzle', { type: 'link' }], ['how_to_play', { type: 'link' }], ['play_puzzle', { type: 'link', date: '2026-10-01' }]]) {
      const r = await call(h, name, args);
      assert.equal(r.isError, true, `${name} ${JSON.stringify(opts).slice(0, 40)}`);
      assert.match(textOf(r), /dailynoodle\.co\.uk/);
    }
  }
});

test('TOOLS-VIA links say ?via=chatgpt when the call comes from ChatGPT (openai/ keys in _meta), ?via=claude otherwise', async () => {
  const h = harness();
  const fromChatGPT = { 'openai/locale': 'en-GB', 'openai/userAgent': 'ChatGPT/1.0 (iOS)' };
  const play = (await h.rpc('tools/call', { name: 'play_puzzle', arguments: { type: 'tally' }, _meta: fromChatGPT })).result;
  assert.match(play.structuredContent.url, /\?via=chatgpt$/);
  assert.match(play.structuredContent.guideUrl, /\?via=chatgpt#tally$/);
  assert.doesNotMatch(textOf(play), /via=claude/);
  const list = (await h.rpc('tools/call', { name: 'list_todays_puzzles', arguments: {}, _meta: fromChatGPT })).result;
  assert.ok(list.structuredContent.puzzles.every((p) => p.url.endsWith('?via=chatgpt')));
  const guide = (await h.rpc('tools/call', { name: 'how_to_play', arguments: { type: 'sweep' }, _meta: fromChatGPT })).result;
  assert.match(guide.structuredContent.url, /\?via=chatgpt#sweep$/);
  // Claude, or a client that sends other _meta (a progress token), keeps the default.
  const other = (await h.rpc('tools/call', { name: 'play_puzzle', arguments: { type: 'tally' }, _meta: { progressToken: 7 } })).result;
  assert.match(other.structuredContent.url, /\?via=claude$/);
});
