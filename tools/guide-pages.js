'use strict';
/* One guide page per daily puzzle type, and the links to them (10 Nov 2026).

   Run by tools/build-site.js on the built site, after puzzle-discovery (so the
   Play buttons already point at today's files) and before search-meta.
   For each type it writes  _site/how-to-play/<type>.html  from that type's
   section of how-to-play.html, so the rules, example and tip are written once,
   in how-to-play.html, and can never drift. Around the section it adds what a
   page of its own needs: a search title and description, an <h1>, a first
   sentence saying what the puzzle is (v2, 28 Nov 2026, #179: answer first, in 25
   words or fewer) and an "Also called" line with the genre's other names, then
   after the rules a short "Good to know" list, six common questions, one
   sourced fact from the genre's history where there is a good one, and links on
   to the archive, the full guide, the comparison page (free-daily-puzzles.html, #180;
   an onward link, not in the footer: a longer footer wraps differently, and a wrapped
   footer link's 44 px tap target covers the line above it) and About (the footer also links the leagues page, puzzle-leagues.html,
   since 28 Nov 2026, #184). When the build has published Noodle numbers
   (tools/noodle-numbers.js, #183), Good to know ends with the type's median from the
   newest month and the footer links to that page. The pill row links the nine pages to
   each other. Only the generated pages change: how-to-play.html, which the app
   and the in-chat app read, is not edited.

   how-to-play.html itself keeps working exactly as before (the cards, the
   finish sheets and the app open it at #<type>); in the built copy each section
   gains one "More about <Type>" link to its page.

   Nothing is committed: the pages exist only in _site, like the short links.
   A new daily type needs an entry in PAGES here (the unit test fails if this
   list and search-meta.js TYPES differ) and a section in how-to-play.html.

   Usage: node tools/guide-pages.js [siteDir]   (default _site)
*/
const fs = require('node:fs'), path = require('node:path');
const { TYPES } = require('./search-meta');

const ORIGIN = 'https://dailynoodle.co.uk';
const DIR = 'how-to-play';
const FREE = 'Free, no adverts, no account needed';
const DAILY = 'Every day, overnight UK time';   // usually live by 5 am: SITE.md › Publishing (was "just after midnight", untrue in practice)
const LOGIC = 'One answer, found by logic alone';
const CLOCK = 'No. A clock records how long you take and stops when ';
const PLAY_APP = 'https://play.google.com/store/apps/details?id=uk.co.dailynoodle.app&referrer=' +
  encodeURIComponent('utm_source=dailynoodle&utm_medium=website&utm_campaign=guide');   // the install referrer dn-app.js uses, place "guide"
/* Per type (v2, 28 Nov 2026, issue #179):
     lede     the page's first sentence: what the puzzle is, in 25 words or fewer
     aka      the genre's other names, as descriptions only (no logos, no implied affiliation)
     time     the answer to "Is there a time limit?"
     ask      the type's own question and answer (one answer, a clue, getting stuck…)
     history  one checkable fact with its source, where there is a good one
   The common questions (free, when, past puzzles, the app) are written once, in faq(). */
const PAGES = {
  mini: { h1: 'Mini: a daily mini crossword', title: 'Mini: Daily Mini Crossword, Rules and How to Play',
    lede: 'Mini is a free daily mini crossword: a five by five grid with clues across and down, small enough for a coffee break.',
    facts: [['Grid', 'A small crossword, five squares across'], ['Scored by', 'Your time']], aka: 'mini crossword, 5×5 crossword, quick crossword',
    time: CLOCK + 'the grid is correct.',
    ask: ['What if I get stuck?', 'Check word or Check all marks any wrong letters, and Reveal word fills in an answer, so you can always finish.'],
    history: { text: 'The modern crossword was invented by Arthur Wynne, who was born in Liverpool. His Word-Cross Puzzle appeared in the New York World on 21 December 1913.',
      src: 'https://en.wikipedia.org/wiki/Arthur_Wynne', label: 'Arthur Wynne, Wikipedia' } },
  doku: { h1: 'Doku: a daily letter logic puzzle', title: 'Doku: Daily Letter Logic Puzzle, Rules and How to Play',
    lede: 'Doku is a free daily crossword with no clues: place letters from a bank so every line across and down spells a real word.',
    facts: [['Grid', 'Five by five, with some letters given'], ['Solving', 'One answer, from the letters and the words they must make'], ['Scored by', 'Your time']], aka: 'clueless crossword, letter-bank crossword, letter-placement puzzle',
    time: CLOCK + 'the grid is solved.',
    ask: ['Is there only one answer?', 'Yes. Each Doku is built to have exactly one answer, and you can work it out from the letters and the words they must make.'] },
  sweep: { h1: 'Sweep: daily minesweeper with no guessing', title: 'Sweep: Daily No-Guess Minesweeper, Rules and How to Play',
    lede: 'Sweep is a free daily minesweeper puzzle you can always solve without guessing: clear a six by six grid hiding seven mines.',
    facts: [['Grid', 'Six by six'], ['Solving', LOGIC], ['Scored by', 'Your time, if you clear the grid']], aka: 'no-guess minesweeper, minesweeper puzzle, mines',
    time: CLOCK + 'every safe square is open. Opening a mine ends the round.',
    ask: ['Will I ever have to guess?', 'No. Every grid is checked to be solvable by deduction from the highlighted opening square, so a guess is never needed.'],
    history: { text: 'Minesweeper was first released in Microsoft’s Entertainment Pack in 1990, and came with Windows itself from Windows 3.1 in 1992.',
      src: 'https://en.wikipedia.org/wiki/Minesweeper_(Windows)', label: 'Microsoft Minesweeper, Wikipedia' } },
  path: { h1: 'Path: a daily number path puzzle', title: 'Path: Daily Number Path Puzzle, Rules and How to Play',
    lede: 'Path is a free daily number puzzle: join 1 to 36 in one unbroken path through every square of a six by six grid.',
    facts: [['Grid', 'Six by six, numbered 1 to 36'], ['Solving', LOGIC], ['Scored by', 'Your time']], aka: 'number path, number maze, number trail',
    time: CLOCK + 'the path from 1 to 36 is complete.',
    ask: ['Is there only one answer?', 'Yes. Every Path is checked to have exactly one route from 1 to 36, and it can be found by logic alone.'],
    history: { text: 'A well-known puzzle of this kind is Hidato, invented by the Israeli mathematician Gyora Benedek. Hidato lets the path step diagonally; Path, like the Numbrix puzzles in Parade magazine, keeps to up, down, left and right.',
      src: 'https://en.wikipedia.org/wiki/Hidato', label: 'Hidato, Wikipedia' } },
  link: { h1: 'Link: a daily word groups puzzle', title: 'Link: Daily Word Groups Puzzle, Rules and How to Play',
    lede: 'Link is a free daily word groups puzzle: sort sixteen words into four hidden groups of four before you make four mistakes.',
    facts: [['Board', 'Sixteen word tiles, four groups'], ['Scored by', 'Your guesses and your time']], aka: 'word groups, connecting words, word categories puzzle',
    time: 'No. A clock records your time, and the round ends when you have found all four groups or made four mistakes.',
    ask: ['Is there only one way to group the words?', 'Yes. Every word belongs to exactly one group, even when it looks as if it fits another. The groups run from easiest to hardest: green, blue, yellow, then black.'] },
  tangle: { h1: 'Tangle: a daily 90-second word grid', title: 'Tangle: Daily Word Grid Game, Rules and How to Play',
    lede: 'Tangle is a free daily word game: find as many words as you can in a four by four letter grid in ninety seconds.',
    facts: [['Board', 'Four by four letters, 90 seconds'], ['Scored by', 'Points for every word found'], ['Plays', 'One round a day']], aka: 'timed word grid, word-finding game, letter grid game',
    time: 'Yes: ninety seconds. There is one round a day, and it ends when the clock runs out.',
    ask: ['Is there one right answer?', 'No. Every board hides lots of words, and each one you find scores points: its length minus two. The board’s longest word scores double.'],
    past: 'Like today’s, each past board is one round, played once.' },
  borders: { h1: 'Borders: a daily country outline quiz', title: 'Borders: Daily Country Outline Quiz, Rules and How to Play',
    lede: 'Borders is a free daily country outline quiz: name ten countries from their shapes, choosing from four answers each time.',
    facts: [['Round', 'Ten countries'], ['Scored by', 'Correct answers out of ten, and points']], aka: 'country shapes quiz, geography quiz, map outline quiz',
    time: 'No. There is no countdown, so take as long as you like over each outline.',
    ask: ['Can I get a clue?', 'Yes. Show on map gives you a location clue, but makes that question worth half points. Each right answer scores 100, so a perfect round is 1,000.'] },
  reckon: { h1: 'Reckon: a daily estimation quiz', title: 'Reckon: Daily Estimation Quiz, Rules and How to Play',
    lede: 'Reckon is a free daily estimation quiz: guess ten numbers from all sorts of topics, and score more the closer you get.',
    facts: [['Round', 'Ten questions'], ['Scored by', 'Points for how close you are']], aka: 'estimation quiz, guesstimate game, numbers quiz',
    time: 'No. There is no countdown, so take as long as you like over each question.',
    ask: ['Do I need to know the answers?', 'No. Reckon rewards getting close, not knowing: the nearer your guess, the more it scores, and any guess within three times the answer earns points.'],
    history: { text: 'In a 1907 article, the statistician Francis Galton looked at 787 guesses, made at a show in Plymouth, of an ox’s weight once butchered. The middle guess, 1,207 lb, was just 9 lb over the real 1,198 lb.',
      src: 'https://galton.org/cgi-bin/searchImages/search/essays/pages/galton-1907-vox-populi_1.htm', label: 'Francis Galton, “Vox Populi”, Nature, 7 March 1907' } },
  tally: { h1: 'Tally: a daily calcudoku puzzle', title: 'Tally: Daily Calcudoku Puzzle, Rules and How to Play',
    lede: 'Tally is a free daily calcudoku puzzle: fill a four by four grid with 1 to 4 so every outlined cage makes its number.',
    facts: [['Grid', 'Four by four, numbers 1 to 4'], ['Solving', LOGIC], ['Scored by', 'Your time']], aka: 'calcudoku, mathdoku, maths sudoku',
    time: CLOCK + 'the board is right.',
    ask: ['Is there only one answer?', 'Yes. Every Tally has exactly one solution, and it can be finished by logic alone, without a guess.'],
    history: { text: 'Calcudoku was invented in 2004 by Tetsuya Miyamoto, a Japanese maths teacher.',
      src: 'https://en.wikipedia.org/wiki/KenKen', label: 'KenKen, Wikipedia' } },
  tumbler: { h1: 'Tumbler: a daily hidden word puzzle', title: 'Tumbler: Daily Hidden Word Puzzle, Rules and How to Play',
    lede: 'Tumbler is a free daily word puzzle: find the four-letter word hidden in four wheels of letters, from the clues each word you make gives.',
    facts: [['Wheels', 'Four, with seven letters each'], ['Clues', 'Green, amber and grey, for each word you submit'], ['Scored by', 'Your time']], aka: 'hidden word puzzle, word wheel puzzle, word lock puzzle',
    time: CLOCK + 'you find the hidden word.',
    ask: ['What counts as a word?', 'Any everyday English word you can make on the outlined line. Made-up words, names and repeats aren’t counted, so they never cost you a clue.'] }
};
const esc = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const rel = type => DIR + '/' + type + '.html';

/* The page's six questions, as [question, answer HTML]: four common to every type (written
   once, here) and the type's own two (PAGES time and ask). Every answer is a fact the site
   keeps (SITE.md › Archive and personal stats, Getting the app, Type guide pages). */
function faq(type) {
  const meta = PAGES[type], name = TYPES[type].name;
  const link = (href, text) => '<a href="' + esc(href) + '">' + esc(text) + '</a>';
  return [
    ['Is ' + name + ' free?', 'Yes. ' + name + ' is free to play in your browser, with no adverts and no account needed. You can sign in with your email if you want your results on every device.'],
    ['When does a new ' + name + ' come out?', 'Every day, overnight UK time: the new puzzles are usually up by 5 am. Everyone gets the same puzzle, so you can compare results with friends, or in a ' + link('board.html', 'league') + '.'],
    ['Is there a time limit?', esc(meta.time)],
    [meta.ask[0], esc(meta.ask[1])],
    ['Can I play past puzzles?', 'Yes. Every past ' + name + ' is in the ' + link('archive.html', 'archive') + ', free to play.' + (meta.past ? ' ' + esc(meta.past) : '')],
    ['Is there an app?', 'Yes, on Android: Daily Noodle is ' + link(PLAY_APP, 'on Google Play') + '. Sign in with the same email on the website and in the app to bring your streaks and leagues with you. There is no iPhone app yet, but the website works in Safari.']
  ];
}
/* The <section id="type"> … </section> of the guide, whole. */
function section(guide, type) {
  const m = guide.match(new RegExp('<section class="guide-panel" id="' + type + '"[\\s\\S]*?</section>'));
  if (!m) throw new Error('guide-pages: how-to-play.html has no section for ' + type);
  return m[0];
}
/* numbers: the Noodle numbers the build published (tools/noodle-numbers.js write(), #183), or null. With them, Good to
   know ends with the type's median from the newest month and the footer links to the page; without, nothing changes. */
function page(guide, type, numbers = null) {
  const meta = PAGES[type], name = TYPES[type].name, url = ORIGIN + '/' + rel(type);
  const median = numbers ? require('./noodle-numbers').median(numbers, type) : null;
  const head = guide.match(/<head\b[^>]*>[\s\S]*?<\/head\s*>/i);
  const mast = guide.match(/<header class="mast">[\s\S]*?<\/header>/);
  if (!head || !mast) throw new Error('guide-pages: how-to-play.html has lost its head or masthead');   // no section row since 22 Nov 2026
  const description = meta.lede + (section(guide, type).includes('class="guide-example"') ? ' Rules, a worked example and a first move.' : ' Rules and a first move.');
  const headHtml = head[0]
    .replace(/<meta charset="UTF-8">/i, '<meta charset="UTF-8">\n<base href="/">')
    .replace(/<title\b[^>]*>[\s\S]*?<\/title\s*>/i, '<title>' + esc(meta.title) + ' | Daily Noodle</title>')
    .replace(/(<meta name="description" content=")[^"]*(")/, '$1' + esc(description) + '$2')
    .replace(/(<meta property="og:title" content=")[^"]*(")/, '$1' + esc(meta.h1) + ' — The Daily Noodle$2')
    .replace(/(<meta property="og:description" content=")[^"]*(")/, '$1' + esc(meta.lede) + '$2')
    .replace(/(<meta property="og:url" content=")[^"]*(")/, '$1' + url + '$2')
    .replace(/(<link rel="canonical" href=")[^"]*(")/, '$1' + url + '$2');
  if (!headHtml.includes('<base href="/">') || !headHtml.includes('href="' + url + '"')) throw new Error('guide-pages: could not address the page for ' + type);
  const chips = Object.keys(PAGES).map(t => '        <a class="chip" href="' + rel(t) + '"' + (t === type ? ' aria-current="true"' : '') + '>' + TYPES[t].name + '</a>').join('\n');
  // The section as written, with its heading promoted to the page's <h1>.
  const body = section(guide, type)
    .replace(/<section class="guide-panel" id="[^"]*" aria-labelledby="[^"]*">/, '<section class="guide-panel guide-solo" id="' + type + '" aria-labelledby="' + type + '-title">')
    .replace(/<h2 id="([^"]*)" tabindex="-1">[\s\S]*?<\/h2>/, '<h1 id="$1">' + esc(meta.h1) + '</h1>')
    .replace(/(<p class="guide-intro">)[\s\S]*?(<\/p>)/, '$1' + esc(meta.lede) + '$2');
  if (!body.includes('<h1 id="' + type + '-title">')) throw new Error('guide-pages: no heading to promote for ' + type);
  // Straight after the first sentence: the genre's other names (v2).
  const solo = body.replace(/(<p class="guide-intro">[\s\S]*?<\/p>)/, '$1\n      <p class="guide-aka">Also called: ' + esc(meta.aka) + '.</p>');
  if (!solo.includes('<p class="guide-aka">')) throw new Error('guide-pages: no first sentence to follow for ' + type);
  const facts = [['New puzzle', DAILY], ...meta.facts, ['Cost', FREE]]
    .map(([k, v]) => '        <div><dt>' + esc(k) + '</dt><dd>' + esc(v) + '</dd></div>').join('\n');
  const questions = faq(type).map(([q, a]) => '      <h3>' + esc(q) + '</h3>\n      <p>' + a + '</p>').join('\n');
  const history = meta.history
    ? '    <section class="guide-more guide-history" aria-labelledby="history-title">\n      <h2 id="history-title">A bit of history</h2>\n'
      + '      <p>' + esc(meta.history.text) + '</p>\n      <p class="guide-source">Source: <a href="' + esc(meta.history.src) + '">' + esc(meta.history.label) + '</a></p>\n    </section>\n'
    : '';
  return '<!DOCTYPE html>\n<html lang="en" data-section="puzzles">\n' + headHtml + '\n<body class="guide-page">\n<div class="wrap">\n  ' + mast[0] + '\n\n'
    + '  <nav class="controls" aria-label="Puzzle guides">\n'
    + '    <div class="chips" id="guide-pills" role="group" aria-label="Puzzle type">\n' + chips + '\n    </div>\n  </nav>\n\n'
    + '  <main id="guide-content">\n    ' + solo + '\n'
    + '    <section class="guide-more" aria-labelledby="facts-title">\n      <h2 id="facts-title">Good to know</h2>\n      <dl class="guide-facts">\n' + facts + '\n      </dl>\n'
    + (median ? '      <p class="guide-numbers">' + esc(median.label) + ': <b>' + esc(median.value) + '</b>. <a href="numbers.html">More Noodle numbers</a></p>\n' : '')
    + '    </section>\n'
    + '    <section class="guide-more guide-faq" aria-labelledby="faq-title">\n      <h2 id="faq-title">Common questions</h2>\n' + questions + '\n    </section>\n'
    + history
    + '    <nav class="guide-more guide-onward" aria-label="More puzzles">\n'
    + '      <p class="guide-links"><a href="archive.html">Every past ' + name + ' in the archive ›</a></p>\n'
    + '      <p class="guide-links"><a href="how-to-play.html">How to play every puzzle ›</a></p>\n'
    + '      <p class="guide-links"><a href="free-daily-puzzles.html">Compared with NYT Games ›</a></p>\n    </nav>\n  </main>\n\n'
    + '  <footer class="foot">\n    <p class="privacy"><a href="puzzles.html">← All puzzles</a> · <a href="puzzle-leagues.html">Leagues for family and friends</a> · <a href="about.html">About</a>' + (numbers ? ' · <a href="numbers.html">Noodle numbers</a>' : '') + ' · <a href="privacy.html">Privacy</a> · <a href="mailto:contact@dailynoodle.co.uk">Contact us</a></p>\n  </footer>\n</div>\n'
    + '<script src="dn-track.js" defer></script>\n</body>\n</html>\n';
}
/* The built copy of the full guide: one link from each section to its own page. */
function linkGuide(guide) {
  let out = guide.replace(/\s*<p class="guide-links"><a href="how-to-play\/[a-z]+\.html">[^<]*<\/a><\/p>/g, '');
  for (const type of Object.keys(PAGES)) {
    const old = section(out, type);
    out = out.replace(old, old.replace(/\s*<\/section>$/, '\n      <p class="guide-links"><a href="' + rel(type) + '">More about ' + TYPES[type].name + ' ›</a></p>\n    </section>'));
  }
  return out;
}
function write(out, numbers = null) {
  const file = path.join(out, 'how-to-play.html');
  if (!fs.existsSync(file)) return 0;
  const guide = fs.readFileSync(file, 'utf8').replace(/\s*<p class="guide-links"><a href="how-to-play\/[a-z]+\.html">[^<]*<\/a><\/p>/g, '');
  fs.mkdirSync(path.join(out, DIR), { recursive: true });
  for (const type of Object.keys(PAGES)) fs.writeFileSync(path.join(out, rel(type)), page(guide, type, numbers));
  fs.writeFileSync(file, linkGuide(guide));
  console.log('guide-pages: ' + Object.keys(PAGES).length + ' type pages written to ' + DIR + '/');
  return Object.keys(PAGES).length;
}

module.exports = { PAGES, DIR, rel, page, faq, linkGuide, write };
if (require.main === module) write(path.resolve(process.argv[2] || '_site'));
