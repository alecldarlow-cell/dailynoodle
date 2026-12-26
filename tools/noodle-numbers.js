'use strict';
/* Noodle numbers: a monthly page of the site's own puzzle statistics (28 Nov 2026, issue #183).

   Writers and AI answer engines quote original figures, and the site has a year of
   play data nobody else has. Once a month the "Noodle numbers" scheduled task writes
   aggregate figures into data/noodle-numbers.json (committed; the schema is below and
   in SITE.md › Noodle numbers). This tool turns that file into:

     - _site/numbers.html: an indexable page with an answer-first lead, four to eight
       headline figures each with one plain line, a table by puzzle, how the figures
       are counted, and earlier months below; with Dataset structured data
     - one link to it in the built copy of About (before "On your phone")
     - for tools/guide-pages.js: each type's median for its "Good to know" section

   The page never reads the database, and nothing here runs in a browser. With no file,
   an empty file or no month that can be shown, nothing is written and nothing links to
   the page: the site builds exactly as before. A file that can't be read never stops a
   build (write() warns and carries on); the unit test NUMBERS-01 fails a pull request
   whose committed file breaks the schema, so a bad month never reaches main.

   Privacy: aggregates only, never anything about one player. A puzzle with fewer than
   MIN finished plays, or fewer than MIN_PLAYERS different players, in a month is not shown
   at all, and nor is a fact built on fewer.

   No counts in public (Alec, 8 Dec 2026): the site shows medians, gold-star rates and the
   month's facts, never how many plays or players there were. "plays" and "players" stay
   in the file only so the minimums above can be checked, and a fact whose text says how
   many (a number followed by "solves", "players" and the like) is refused.

   Schema (version 1):
     { "version": 1,
       "months": [ { "month": "2026-11",                        last full calendar month, UK time
                     "types": { "<type>": { "plays": 512,        finished plays, one per player per puzzle (>= MIN)
                                            "players": 64,       different players who finished one that month (>= MIN_PLAYERS)
                                            "median_secs": 102,  timed types only: median solve time of solved plays
                                            "median_score": 34,  Tangle and Reckon: points; Borders: countries named, of 10
                                            "gold_pct": 16.4 }   % of finished plays that earned a gold star, one decimal
                                 … },
                     "facts": [ { "label": "Quickest Path of the month",   up to four; plain text; never an answer
                                  "value": "0:31",
                                  "line": "The median for Path 119 on 14 November, the quickest Path of the month.",
                                  "plays": 44, "players": 44,               what the figure is built from (never shown)
                                  "path": "reports/2026-11-14-logic-path-0119.html" } ] } ] }   path optional

   Usage: node tools/noodle-numbers.js [siteDir]   (default _site; reads data/noodle-numbers.json)
*/
const fs = require('node:fs'), path = require('node:path');
const { TYPES } = require('./search-meta');

const ORIGIN = 'https://dailynoodle.co.uk';
const FILE = path.join('data', 'noodle-numbers.json');
const PAGE = 'numbers.html';
const MIN = 20;   // no figure from fewer finished plays (issue #183)
const MIN_PLAYERS = 10;   // and none from fewer different players: a few regulars could otherwise make a month's 20 plays
const MAX_FACTS = 4;
// Timed puzzles show a median solve time; scored rounds a median score. A new daily type goes in one or the other (NUMBERS-02).
const TIMED = ['mini', 'doku', 'sweep', 'path', 'link', 'tally', 'tumbler'];
const SCORED = { tangle: { max: 500, unit: n => fmt(n) + (n === 1 ? ' point' : ' points') },
  reckon: { max: 1000, unit: n => fmt(n) + (n === 1 ? ' point' : ' points') },
  borders: { max: 10, unit: n => n + ' of 10' } };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const COUNT = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const PATH_RE = /^reports\/\d{4}-\d{2}-\d{2}-[a-z]+-[a-z]+(?:-\d+)?\.html$/;

const esc = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const fmt = n => Number(n).toLocaleString('en-GB');
const int = x => Number.isInteger(x);
const has = (o, k) => o != null && o[k] != null;
/* 102 -> "1:42", 3725 -> "1:02:05" */
function clock(secs) {
  const s = Math.round(secs), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = String(s % 60).padStart(2, '0');
  return h ? h + ':' + String(m).padStart(2, '0') + ':' + r : m + ':' + r;
}
const pct = x => (x > 0 && x < 1 ? '<1%' : Math.round(x) + '%');
const monthName = m => MONTHS[Number(m.slice(5, 7)) - 1] + ' ' + m.slice(0, 4);
const lastDay = m => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).getUTCDate();
const and = names => (names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1]);
/* The London month now, as YYYY-MM. */
function thisMonth(now) { return require('../dn-core').londonDay(now).slice(0, 7); }

/* One rule per field, shared by validate() (which says what is wrong) and model() (which shows only what passes),
   so the page never shows a figure the check would refuse. */
const OK = {
  plays: x => int(x) && x >= MIN,
  players: x => int(x) && x >= MIN_PLAYERS,
  median_secs: (x, type) => TIMED.includes(type) && int(x) && x >= 1 && x <= 4 * 3600,
  median_score: (x, type) => !!SCORED[type] && int(x) && x >= 0 && x <= SCORED[type].max,
  gold_pct: x => typeof x === 'number' && x >= 0 && x <= 100 && Math.abs(Math.round(x * 10) - x * 10) < 1e-9
};
const FACT_TEXT = [['label', 3, 60], ['value', 1, 40], ['line', 10, 200]];
const plain = (s, lo, hi) => typeof s === 'string' && s.trim().length >= lo && s.length <= hi && !/[<>\n]|https?:|www\./i.test(s);
// A number followed by what was counted ("from 44 solves", "61 players", "1,200 finished plays"): the page never says how many.
const COUNTED = /\d[\d,]*\s+(?:different\s+|finished\s+)?(?:solves?|solvers?|plays?|players?|rounds?|finishes|finishers|attempts?|starts?|games?|people|times)\b/i;
const uncounted = s => !COUNTED.test(s);
const factOk = f => !!f && typeof f === 'object' && FACT_TEXT.every(([k, lo, hi]) => plain(f[k], lo, hi) && uncounted(f[k]))
  && OK.plays(f.plays) && OK.players(f.players) && (f.path == null || PATH_RE.test(String(f.path)));

/* Everything wrong with a parsed file, as plain sentences (empty when it is fine). A type that is no longer
   a daily one is an error in the newest month only: older months keep whatever types they had. */
function validate(data, { now } = {}) {
  const errors = [], err = s => errors.push(s);
  if (!data || typeof data !== 'object' || Array.isArray(data)) return ['the file is not a JSON object'];
  if (data.version !== 1) err('version must be 1');
  if (!Array.isArray(data.months)) { err('months must be a list'); return errors; }
  const seen = new Set(), current = thisMonth(now);
  const newest = data.months.map(mo => mo && String(mo.month)).filter(m => MONTH_RE.test(m)).sort().pop();
  data.months.forEach((mo, i) => {
    const at = 'months[' + i + ']';
    if (!mo || typeof mo !== 'object') return err(at + ' is not an object');
    if (!MONTH_RE.test(String(mo.month))) return err(at + '.month must be YYYY-MM');
    const where = mo.month;
    if (seen.has(where)) err(where + ' appears twice'); seen.add(where);
    if (where >= current) err(where + ' has not finished yet (only full months are published)');
    if (!mo.types || typeof mo.types !== 'object' || Array.isArray(mo.types)) return err(where + '.types must be an object');
    for (const [type, t] of Object.entries(mo.types)) {
      const w = where + ' ' + type;
      if (!TYPES[type]) { if (where === newest) err(w + ': not a daily type'); continue; }
      if (!t || typeof t !== 'object') { err(w + ' is not an object'); continue; }
      for (const k of Object.keys(t)) if (!['plays', 'players', 'median_secs', 'median_score', 'gold_pct'].includes(k)) err(w + ': unknown field ' + k);
      if (!OK.plays(t.plays)) err(w + ': plays must be a whole number of at least ' + MIN + ' (leave the type out below that)');
      if (!OK.players(t.players)) err(w + ': players must be a whole number of at least ' + MIN_PLAYERS + ' (leave the type out below that)');
      if (has(t, 'median_secs') && !OK.median_secs(t.median_secs, type))
        err(w + (TIMED.includes(type) ? ': median_secs must be whole seconds from 1 to 14400' : ': median_secs is for timed puzzles only'));
      if (has(t, 'median_score') && !OK.median_score(t.median_score, type))
        err(w + (SCORED[type] ? ': median_score must be a whole number from 0 to ' + SCORED[type].max : ': median_score is for Tangle, Borders and Reckon only'));
      if (has(t, 'gold_pct') && !OK.gold_pct(t.gold_pct)) err(w + ': gold_pct must be a percentage from 0 to 100, to one decimal place');
    }
    if (!Object.keys(mo.types).length) err(where + ' has no puzzle types');
    if (mo.facts != null) {
      if (!Array.isArray(mo.facts)) err(where + '.facts must be a list');
      else {
        if (mo.facts.length > MAX_FACTS) err(where + ': at most ' + MAX_FACTS + ' facts');
        mo.facts.forEach((f, j) => {
          const w = where + ' facts[' + j + ']';
          if (!f || typeof f !== 'object') return err(w + ' is not an object');
          for (const k of Object.keys(f)) if (!['label', 'value', 'line', 'plays', 'players', 'path'].includes(k)) err(w + ': unknown field ' + k);
          for (const [k, lo, hi] of FACT_TEXT) {
            const v = f[k];
            if (typeof v !== 'string' || v.trim().length < lo || v.length > hi) err(w + '.' + k + ' must be ' + lo + ' to ' + hi + ' characters');
            else if (!plain(v, lo, hi)) err(w + '.' + k + ' must be plain text on one line, with no web addresses');
            else if (!uncounted(v)) err(w + '.' + k + ' must not say how many plays or players there were (the page shows no counts)');
          }
          if (!OK.plays(f.plays)) err(w + ': plays must be a whole number of at least ' + MIN);
          if (!OK.players(f.players)) err(w + ': players must be a whole number of at least ' + MIN_PLAYERS);
          if (f.path != null && !PATH_RE.test(String(f.path))) err(w + '.path must be a daily puzzle in reports/');
        });
      }
    }
  });
  return errors;
}

/* The file, parsed; null when there is none. Throws when it can't be read or parsed. */
function read(root = process.cwd()) {
  const file = path.join(root, FILE);
  if (!fs.existsSync(file)) return null;
  const text = fs.readFileSync(file, 'utf8');
  return text.trim() ? JSON.parse(text) : null;
}

/* What the page shows: the months that can be shown, newest first, each with its puzzles in the daily order.
   The same rules as validate(), field by field, whatever the file says: a puzzle below the play or player
   minimum is left out, and a figure that fails its rule is shown as not counted. Null when nothing is left. */
function model(data, { now } = {}) {
  if (!data || !Array.isArray(data.months)) return null;
  const order = Object.keys(TYPES), current = thisMonth(now), months = [], seen = new Set();
  for (const mo of data.months) {
    if (!mo || !MONTH_RE.test(String(mo.month)) || mo.month >= current || seen.has(mo.month) || !mo.types || typeof mo.types !== 'object') continue;
    const types = order.filter(type => mo.types[type] && OK.plays(mo.types[type].plays) && OK.players(mo.types[type].players)).map(type => {
      const t = mo.types[type], row = { type, name: TYPES[type].name };   // no plays: the page shows no counts
      if (OK.median_secs(t.median_secs, type)) row.median_secs = t.median_secs;
      if (OK.median_score(t.median_score, type)) row.median_score = t.median_score;
      if (OK.gold_pct(t.gold_pct)) row.gold_pct = t.gold_pct;
      return row;
    });
    if (!types.length) continue;
    seen.add(mo.month);
    const facts = (Array.isArray(mo.facts) ? mo.facts : []).filter(factOk).slice(0, MAX_FACTS)
      .map(f => ({ label: f.label.trim(), value: f.value.trim(), line: f.line.trim(), path: f.path || '' }));
    months.push({ month: mo.month, label: monthName(mo.month), types, facts, all: types.length === order.length });
  }
  months.sort((a, b) => (a.month < b.month ? 1 : -1));
  return months.length ? { months } : null;
}

/* The median a type's guide page shows (tools/guide-pages.js), from the newest month; null if none. */
function median(m, type) {
  const mo = m && m.months[0], t = mo && mo.types.find(r => r.type === type);
  if (!t) return null;
  if (t.median_secs) return { label: 'Median solve time in ' + mo.label, value: clock(t.median_secs) };
  if (t.median_score != null) return { label: 'Median score in ' + mo.label, value: SCORED[type].unit(t.median_score) };
  return null;
}
const medianCell = t => (t.median_secs ? clock(t.median_secs) : t.median_score != null ? SCORED[t.type].unit(t.median_score) : '');

/* The puzzles that share the top place by key ("high" or "low"), compared as shown (show), in the daily order. */
function top(list, key, dir, show = x => x) {
  const vals = list.map(t => t[key]), best = dir === 'high' ? Math.max(...vals) : Math.min(...vals);
  return list.filter(t => show(t[key]) === show(best));
}
const level = names => (names.length > 1 ? ' (level with ' + and(names.slice(1)) + ')' : '');
const shown = mo => 'the ' + (COUNT[mo.types.length] || mo.types.length) + ' Daily Noodle puzzles shown below';

/* The headline figures for a month, as [value, one plain line]: worked out from the table, then the
   month's own facts. Four to eight when every puzzle has its figures; never a count of plays or players. */
function figures(mo) {
  const out = [], names = list => list.map(t => t.name);
  const timed = mo.types.filter(t => t.median_secs);
  if (timed.length) {
    const quick = top(timed, 'median_secs', 'low'), slow = top(timed, 'median_secs', 'high');
    out.push([clock(quick[0].median_secs), 'median ' + quick[0].name + ' solve' + (timed.length > 1 ? ', the quickest of the timed puzzles' + level(names(quick)) : '')]);
    if (slow[0].median_secs !== quick[0].median_secs) out.push([clock(slow[0].median_secs), 'median ' + slow[0].name + ' solve, the longest of the timed puzzles' + level(names(slow))]);
  }
  const gold = mo.types.filter(t => t.gold_pct != null);
  if (gold.length > 1) {
    const most = top(gold, 'gold_pct', 'high', pct), least = top(gold, 'gold_pct', 'low', pct);
    if (pct(most[0].gold_pct) !== pct(least[0].gold_pct)) {
      out.push([pct(most[0].gold_pct), 'of ' + most[0].name + ' finishes earned a gold star, the highest rate' + level(names(most))]);
      out.push([pct(least[0].gold_pct), 'of ' + least[0].name + ' finishes earned a gold star, the lowest rate' + level(names(least))]);
    }
  }
  return out.concat(facts(mo));
}
const facts = mo => mo.facts.map(f => [f.value, f.label + '. ' + f.line, f.path]);
/* The answer-first opening: the quickest and slowest timed puzzles of the month (never a count). A month without
   every puzzle says how many it covers, rather than implying a cut. */
function lead(mo) {
  const timed = mo.types.filter(t => t.median_secs), at = 'In ' + mo.label + ', ' + (mo.all ? '' : 'of ' + shown(mo) + ', ');
  if (timed.length > 1) {
    const quick = top(timed, 'median_secs', 'low'), slow = top(timed, 'median_secs', 'high'), q = quick[0].median_secs, l = slow[0].median_secs;
    if (q !== l) return at + and(quick.map(t => t.name)) + (quick.length > 1 ? ' were' : ' was') + ' the quickest'
      + (mo.all ? ' Daily Noodle puzzle' + (quick.length > 1 ? 's' : '') : '') + ' to solve, with a median of ' + clock(q)
      + (quick.length > 1 ? ' each' : '') + ', and ' + and(slow.map(t => t.name)) + ' the slowest, at ' + clock(l) + '.';
    return 'In ' + mo.label + ', every timed puzzle on The Daily Noodle' + (mo.all ? '' : ' shown below') + ' had a median solve time of ' + clock(q) + '.';
  }
  if (timed.length) return 'In ' + mo.label + ', the median ' + timed[0].name + ' on The Daily Noodle took ' + clock(timed[0].median_secs) + '.';
  return 'Median scores and gold-star rates for ' + (mo.all ? 'The Daily Noodle’s daily puzzles' : shown(mo)) + ' in ' + mo.label + '.';
}
const NONE = '<span aria-hidden="true">–</span><span class="vh">not counted</span>';
function table(mo, caption) {
  const gold = mo.types.some(t => t.gold_pct != null);
  const rows = mo.types.map(t => '          <tr><th scope="row"><a href="how-to-play/' + t.type + '.html">' + esc(t.name) + '</a></th>'
    + '<td>' + (medianCell(t) ? esc(medianCell(t)) : NONE) + '</td>'
    + (gold ? '<td>' + (t.gold_pct != null ? esc(pct(t.gold_pct)) : NONE) + '</td>' : '') + '</tr>').join('\n');
  return '      <div class="nums-wrap">\n        <table class="nums">\n          <caption>' + esc(caption) + '</caption>\n'
    + '          <thead><tr><th scope="col">Puzzle</th><th scope="col">Median</th>' + (gold ? '<th scope="col">Gold stars</th>' : '') + '</tr></thead>\n'
    + '          <tbody>\n' + rows + '\n          </tbody>\n        </table>\n      </div>\n';
}
function figureList(list, site) {
  return '    <ul class="figs">\n' + list.map(([value, line, file]) => '      <li><b class="fig">' + esc(value) + '</b> <span>' + esc(line)
    + (file && site && fs.existsSync(path.join(site, file)) ? ' <a href="' + esc(file) + '">Play that puzzle</a>' : '') + '</span></li>').join('\n') + '\n    </ul>\n';
}
/* Dataset structured data for the page (one block; seo-check.js reads it like the others). */
function dataset(m) {
  const newest = m.months[0], oldest = m.months[m.months.length - 1];
  return { '@context': 'https://schema.org', '@type': 'Dataset', '@id': ORIGIN + '/' + PAGE + '#data',
    name: 'Noodle numbers: how The Daily Noodle’s daily puzzles are played',
    description: 'Monthly figures from The Daily Noodle, a free set of ' + (COUNT[Object.keys(TYPES).length] || Object.keys(TYPES).length) + ' daily puzzles in British English: median solve times or scores, and how often players earn a gold star, for each puzzle. Aggregates only; no figure comes from fewer than ' + MIN + ' finished plays or ' + MIN_PLAYERS + ' players.',
    url: ORIGIN + '/' + PAGE, inLanguage: 'en-GB', isAccessibleForFree: true,
    temporalCoverage: oldest.month + (oldest === newest ? '' : '/' + newest.month),
    variableMeasured: ['Median solve time', 'Median score', 'Gold star rate'],
    creator: { '@type': 'Organization', '@id': ORIGIN + '/#org', name: 'The Daily Noodle', url: ORIGIN + '/' },
    isPartOf: { '@type': 'WebSite', '@id': ORIGIN + '/#site', name: 'The Daily Noodle', url: ORIGIN + '/' } };
}

const STYLE = `<style>
  /* Noodle numbers (tools/noodle-numbers.js): About's page, with figures and a table. */
  .numbers .asof{font-size:14px;color:var(--muted)}
  .figs{list-style:none;padding:0;margin-top:12px;display:grid;gap:10px}
  @media(min-width:520px){.figs{grid-template-columns:1fr 1fr}}
  .figs li{margin:0;padding:12px 14px;border:1px solid var(--hair);border-radius:12px;background:var(--paper);font-size:15px;color:var(--muted)}
  .figs .fig{display:block;font-family:var(--display);font-weight:800;font-size:26px;letter-spacing:-.01em;line-height:1.15;color:var(--ink);overflow-wrap:anywhere}
  .nums-wrap{overflow-x:auto;margin-top:12px;border:1px solid var(--hair);border-radius:12px;background:var(--paper)}
  .nums{width:100%;border-collapse:collapse;font-size:15px;font-variant-numeric:tabular-nums}
  .nums caption{text-align:left;padding:10px 12px 4px;font-size:14px;color:var(--muted)}
  .nums th,.nums td{padding:9px 10px;text-align:right;border-top:1px solid var(--hair);white-space:nowrap}
  .nums thead th{border-top:0;font-size:13px;font-weight:600;color:var(--muted);white-space:normal;vertical-align:bottom}
  .nums th:first-child{text-align:left}
  .nums tbody th{font-family:var(--display);font-weight:700}
  .nums tbody th a{color:var(--ink)}
  @media(max-width:389px){.nums td{white-space:normal}}
  @media(max-width:359px){.nums th,.nums td{padding:9px 6px}.nums{font-size:14px}}
  .numbers details{margin-top:12px;border:1px solid var(--hair);border-radius:12px;background:var(--paper)}
  .numbers summary{cursor:pointer;padding:13px 14px;font-weight:600}
  .numbers details .nums-wrap{margin:0;border:0;border-top:1px solid var(--hair);border-radius:0;background:none}
  .numbers details .figs{margin:0;padding:12px}
  .numbers .vh{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
</style>`;

/* The page, from About's head and masthead so the two stay alike. */
function page(about, m, { site } = {}) {
  const head = about.match(/<head\b[^>]*>[\s\S]*?<\/head\s*>/i), mast = about.match(/<header class="mast">[\s\S]*?<\/header>/);
  if (!head || !mast) throw new Error('noodle-numbers: about.html has lost its head or masthead');
  const mo = m.months[0], url = ORIGIN + '/' + PAGE;
  const description = 'Median solve times, scores and gold-star rates for each Daily Noodle puzzle in ' + mo.label + ', updated every month.';
  let headHtml = head[0]
    .replace(/<title\b[^>]*>[\s\S]*?<\/title\s*>/i, '<title>Noodle numbers: daily puzzle statistics | Daily Noodle</title>')
    .replace(/(<meta name="description" content=")[^"]*(")/, '$1' + esc(description) + '$2')
    .replace(/(<meta property="og:title" content=")[^"]*(")/, '$1Noodle numbers — The Daily Noodle$2')
    .replace(/(<meta property="og:description" content=")[^"]*(")/, '$1' + esc(description) + '$2')
    .replace(/(<meta property="og:url" content=")[^"]*(")/, '$1' + url + '$2')
    .replace(/(<link rel="canonical" href=")[^"]*(")/, '$1' + url + '$2')
    .replace(/\s*<\/head\s*>$/i, '\n' + STYLE + '\n</head>');
  if (!headHtml.includes('<link rel="canonical" href="' + url + '">') || !headHtml.includes('Noodle numbers: daily puzzle statistics')) throw new Error('noodle-numbers: could not address the page');
  headHtml = require('./structured-data').updateHtml(headHtml + '<body></body>', dataset(m)).replace(/<body><\/body>$/, '');
  const masthead = mast[0].replace(/<div class="kick">[\s\S]*?<\/div>/, '<div class="kick">Numbers</div>');
  const earlier = m.months.slice(1).map(e => '    <details>\n      <summary>' + esc(e.label) + '</summary>\n'
    + table(e, e.label + ', by puzzle') + (e.facts.length ? figureList(facts(e), site) : '') + '    </details>').join('\n');
  const timed = mo.types.some(t => t.median_secs), scored = mo.types.some(t => t.median_score != null);
  const counted = [
    'A finished play is one player finishing one daily puzzle: solving it, or reaching the end of a scored round. A puzzle started and left, or a Sweep or Link lost, isn’t counted, and playing the same puzzle again counts once. A player here is one browser or one copy of the app.',
    'Plays are counted by the day they happened, UK time, so a past puzzle played from the archive counts in the month it was played. Plays on the website and in the Android app count alike; automated test runs are left out.',
    timed ? 'Times are medians of solved puzzles: half the solvers were quicker, half slower. A median isn’t pulled out of shape by a puzzle left open for an hour, as an average would be.' : '',
    scored ? 'Tangle, Borders and Reckon are scored rounds, so they show the median score instead: points for Tangle and Reckon, countries named out of ten for Borders.' : '',
    'A gold star goes to a really good result, by a fixed rule for each puzzle (a Path in 20 seconds or less, say, or a perfect ten in Borders). The rate is the share of finished plays that earned one.',
    'No figure comes from fewer than ' + MIN + ' finished plays or fewer than ' + MIN_PLAYERS + ' players, and nothing here is about any one player. The figures come from the site’s anonymous visit records: the <a href="privacy.html">privacy page</a> says what is recorded and how to switch it off.'
  ].filter(Boolean).map(s => '      <li>' + (s.includes('<a ') ? s : esc(s)) + '</li>').join('\n');
  return '<!DOCTYPE html>\n<html lang="en" data-section="site">\n' + headHtml + '\n<body>\n<div class="wrap">\n\n  ' + masthead + '\n\n'
    + '  <main class="doc numbers">\n    <h1>Noodle numbers</h1>\n    <p class="lede">' + esc(lead(mo)) + '</p>\n'
    + '    <p class="asof">Figures for ' + esc(mo.label) + ' (1 to ' + lastDay(mo.month) + ' ' + MONTHS[Number(mo.month.slice(5, 7)) - 1] + ', UK time). Updated each month.</p>\n\n'
    + '    <h2>' + esc(mo.label) + ' at a glance</h2>\n' + figureList(figures(mo), site) + '\n'
    + '    <h2>Puzzle by puzzle</h2>\n' + table(mo, mo.label + ', by puzzle') + '\n'
    + '    <h2>How these are counted</h2>\n    <ul>\n' + counted + '\n    </ul>\n'
    + (earlier ? '\n    <h2>Earlier months</h2>\n' + earlier + '\n' : '')
    + '\n    <p><a href="about.html">About The Daily Noodle</a> · <a href="how-to-play.html">How to play every puzzle</a></p>\n  </main>\n\n'
    + '  <footer class="foot">\n    <p class="privacy"><a href="puzzles.html">← All puzzles</a> · <a href="about.html">About</a> · <a href="privacy.html">Privacy</a> · <a href="mailto:contact@dailynoodle.co.uk">Contact us</a></p>\n  </footer>\n</div>\n'
    + '<script src="dn-track.js" defer></script>\n</body>\n</html>\n';
}

/* About's built copy: one short section linking to the page, before "On your phone". A second run changes nothing. */
const ABOUT_AT = '\n    <h2>On your phone</h2>';
const ABOUT_LINK = '\n    <h2>In numbers</h2>\n    <p>How long each puzzle takes to solve and how often players earn a gold star, month by month: <a href="' + PAGE + '">Noodle numbers</a>.</p>\n';
function linkAbout(about) {
  if (about.includes('href="' + PAGE + '"')) return about;
  if (!about.includes(ABOUT_AT)) throw new Error('noodle-numbers: about.html has no "On your phone" heading to put the link before');
  return about.replace(ABOUT_AT, ABOUT_LINK + ABOUT_AT);
}

/* Build step: numbers.html and About's link, or nothing. Never throws: a site without the page is fine.
   Returns the model the page was built from (for guide-pages), or null. */
function write(out, { root = process.cwd(), now } = {}) {
  try {
    const data = read(root);
    if (!data) { console.log('noodle-numbers: no ' + FILE + ', so no numbers page'); return null; }
    const problems = validate(data, { now });
    if (problems.length) console.warn('noodle-numbers: ' + FILE + ' has ' + problems.length + ' problem(s), e.g. ' + problems[0] + '; the page shows only the figures that pass');
    const m = model(data, { now });
    if (!m) { console.log('noodle-numbers: no month to show, so no numbers page'); return null; }
    const aboutFile = path.join(out, 'about.html');
    if (!fs.existsSync(aboutFile)) { console.warn('noodle-numbers: no about.html in the site, so no numbers page'); return null; }
    const about = fs.readFileSync(aboutFile, 'utf8'), html = page(about, m, { site: out }), linked = linkAbout(about);
    fs.writeFileSync(path.join(out, PAGE), html);
    fs.writeFileSync(aboutFile, linked);
    console.log('noodle-numbers: ' + PAGE + ' written for ' + m.months[0].label + (m.months.length > 1 ? ' and ' + (m.months.length - 1) + ' earlier month(s)' : ''));
    return m;
  } catch (e) {
    try { fs.rmSync(path.join(out, PAGE), { force: true }); } catch (x) { /* nothing to undo */ }
    console.warn('noodle-numbers: page not written: ' + e.message);
    return null;
  }
}

module.exports = { FILE, PAGE, MIN, MIN_PLAYERS, TIMED, SCORED, validate, read, model, median, figures, lead, page, dataset, linkAbout, write, clock };
if (require.main === module) write(path.resolve(process.argv[2] || '_site'));
