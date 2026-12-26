'use strict';
/* A plain-text line for crawlers on every released daily puzzle page (28 Nov 2026, issue #177).

   AI crawlers (GPTBot, OAI-SearchBot, ClaudeBot, PerplexityBot) don't run
   JavaScript, so they read only the raw HTML. A Tally page was 44 words, among
   them "DP·TALLY·0027" and "SHELL — Tally v1 · … verified in code, not by eye".

   Run by tools/build-site.js on the published artifact, after structured-data,
   so files in reports/ are never edited and the app's data files (puzzle-json)
   are read from untouched pages. On each released daily puzzle page it:

   1. puts one line straight after <body>:
        <p class="dn-about" data-dn="about" style="…">Tally 35, 28 November 2026:
        <the type's rules line from search-meta.js TYPES> A free daily puzzle
        from The Daily Noodle. <a href="../how-to-play/tally.html" tabindex="-1">How to play Tally</a></p>
      Visually hidden (MODE 'hidden', the default until Alec picks on #177):
      clipped to 1 px and out of the layout, so the page looks exactly as before;
      screen readers read it, and its link is out of the Tab order (tabindex -1),
      so keyboard players meet no invisible focus stop.
   2. on pages played by a shared engine (engines/<type>.js), swaps static text
      the player overwrites or hides anyway, so it no longer reads as a build log:
        #pid       the static serial ("DP·MINI·0140", sometimes a stale one) becomes
                   the label the engine writes on load ("Mini 140"): Mini, Doku,
                   Sweep, Path and Link use dnLabel(id), Tally "Tally " + number
        #modalsub  (Path, Tally) the serial in it becomes the same label; the
                   engine rewrites the whole line on load, before the box can open
                   (Path with the label, Tally with its id: "DP·TALLY·0035 · MEDIUM")
        <footer>   the build note ("THE DIGI MINI · SHELL v4 · … code, not eye")
                   is emptied; every engine's CSS hides footer (display:none), and
                   the element stays, so nothing that looks for it changes
      Old self-contained pages (no engine) get the line only.

   Never changed: <head> (search-meta and structured-data own it), the puzzle
   data script, element ids, puzzle ids, paths, storage keys, share text and
   anything on Lab, held-back, news or game pages. A second run gives the same
   bytes. Gate: tools/seo-check.js (one line per released daily, naming the
   puzzle and linking to its type page; the type pages themselves are checked
   there too). Tests: unit CRAWLER-01..08, build.js (the only body changes are
   these), browser SEO/CRAWLER-TEXT in artifact.spec.js (today's pages and two
   old ones look and read exactly as before once loaded).

   Usage: node tools/crawler-text.js [siteDir]   (default _site)
*/
const fs = require('node:fs'), path = require('node:path');
const { TYPES } = require('./search-meta');
const guide = require('./guide-pages');

// 'hidden' (no visible change) until Alec picks between a visible line and a hidden one on #177.
const MODE = 'hidden';
const HIDDEN = 'position:absolute;width:1px;height:1px;margin:-1px;padding:0;border:0;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const BLOCK = /<p class="dn-about" data-dn="about"[^>]*>[\s\S]*?<\/p>/g;
// Engines that write #pid on load, those that also rewrite #modalsub, and those whose CSS hides <footer>.
const PID = new Set(['mini', 'doku', 'sweep', 'path', 'link', 'tally']);
const MODALSUB = new Set(['path', 'tally']);
const FOOTER = new Set(['mini', 'doku', 'sweep', 'path', 'link', 'tangle', 'borders', 'tally']);

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const day = s => (/^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) ? s : '');
function longDate(s) { const d = day(s); return d ? Number(d.slice(8)) + ' ' + MONTHS[Number(d.slice(5, 7)) - 1] + ' ' + d.slice(0, 4) : ''; }
const typeOf = it => TYPES[it.type] ? it.type : String(it.headline || '').split(/\s/)[0].toLowerCase();

/* The player's number, as search-meta.js puzzleMeta numbers its title ("Tally 35"); the name alone when the headline has none. */
function label(it) {
  const type = TYPES[typeOf(it)]; if (!type) return '';
  const serial = String(it.headline || '').match(new RegExp('^' + type.name + '\\s+(\\d+)$', 'i'));
  return serial ? type.name + ' ' + Number(serial[1]) : type.name;
}
/* What each engine writes into #pid on load: a copy of dnLabel() in engines/{mini,doku,sweep,path,link}.js,
   and Tally's own line (engines/tally.js). CRAWLER-07 runs the engines' own code against this. */
function dnLabel(id, headline) {
  const s = String(id), m = s.match(/·(\d+)$/); let n = m ? parseInt(m[1], 10) : NaN;
  if (isNaN(n)) { const k = headline && String(headline).match(/(\d+)\s*$/); n = k ? parseInt(k[1], 10) : NaN; }
  const t = { MINI: 'Mini', LEXI: 'Doku', SWEEP: 'Sweep', PATH: 'Path', LINK: 'Link', BORD: 'Borders', TANG: 'Tangle' }[s.split('·')[1]] || '';
  return isNaN(n) ? s : (t ? t + ' ' + n : String(n));
}
function engineLabel(type, id, headline) {
  if (type === 'tally') { const n = parseInt(String(id).split('·').pop(), 10); return isNaN(n) ? '' : 'Tally ' + n; }
  return dnLabel(id, headline);
}

/* Every page that gets a line, as [file, item]: released daily puzzles of a known type with a type page. */
function entries(feed) {
  return (feed.items || []).filter(it => it && it.kind === 'puzzle' && !it.badge && /^reports\/[\w.-]+\.html$/.test(it.path || '')
    && (!feed.today || !day(it.date) || it.date <= feed.today) && TYPES[typeOf(it)] && guide.PAGES[typeOf(it)]).map(it => [it.path, it]);
}
function line(it) {
  const key = typeOf(it), type = TYPES[key], date = longDate(it.date);
  const text = label(it) + (date ? ', ' + date : '') + ': ' + type.rules + ' A free daily puzzle from The Daily Noodle.';
  return '<p class="dn-about" data-dn="about"' + (MODE === 'hidden' ? ' style="' + HIDDEN + '"' : '') + '>' + esc(text)
    + ' <a href="../' + guide.rel(key) + '"' + (MODE === 'hidden' ? ' tabindex="-1"' : '') + '>How to play ' + esc(type.name) + '</a></p>';
}
/* The page's own puzzle id, from its data script (the engine reads the same object). */
function pageId(html) { const m = html.match(/window\.DN_PUZZLE\s*=\s*\{[^]*?\bid\s*:\s*"(DP·[A-Z]+·[0-9-]+)"/); return m ? m[1] : ''; }
function headlineMeta(head) { const m = head.match(/<meta\s+name="dn:headline"\s+content="([^"]*)"/i); return m ? m[1] : ''; }

/* The body with the swaps of point 2 above; anything that doesn't match exactly is left as it is. */
function swap(body, head, type, html) {
  if (!new RegExp('<script src="\\.\\./engines/' + type + '\\.js"></script>').test(body)) return body;   // old self-contained page
  if (FOOTER.has(type)) body = body.replace(/(<footer>)[^<]*(<\/footer>)/, '$1$2');
  if (!PID.has(type)) return body;
  const id = pageId(html), name = id && engineLabel(type, id, headlineMeta(head));
  if (!/^[A-Z][a-z]+ \d+$/.test(name || '')) return body;
  body = body.replace(/(<span id="pid">)[^<]*(<\/span>)/, '$1' + esc(name) + '$2');
  if (MODALSUB.has(type)) body = body.replace(/(<div class="sub" id="modalsub">)([^<]*)/, (_, open, text) => open + text.replace(/DP·[A-Z]+·[0-9-]+/g, esc(name)));
  return body;
}
function updateHtml(html, it) {
  const head = html.match(/<head\b[^>]*>[\s\S]*?<\/head\s*>/i), open = html.match(/<body\b[^>]*>/i);
  if (!head || !open || open.index < head.index + head[0].length) throw new Error('crawler-text: no head and body in ' + it.path);
  const start = open.index + open[0].length, type = typeOf(it);
  const body = swap(html.slice(start).replace(BLOCK, ''), head[0], type, html);
  return html.slice(0, start) + line(it) + body;
}
function write(out) {
  const feed = JSON.parse(fs.readFileSync(path.join(out, 'feed.json'), 'utf8'));
  let count = 0;
  for (const [file, it] of entries(feed)) {
    const target = path.join(out, file);
    if (!fs.existsSync(target)) continue;
    fs.writeFileSync(target, updateHtml(fs.readFileSync(target, 'utf8'), it)); count++;
  }
  console.log('crawler-text: ' + count + ' released puzzle pages carry a plain-text line for crawlers');
  return count;
}

module.exports = { MODE, entries, typeOf, label, line, dnLabel, engineLabel, longDate, updateHtml, write };
if (require.main === module) write(path.resolve(process.argv[2] || '_site'));
