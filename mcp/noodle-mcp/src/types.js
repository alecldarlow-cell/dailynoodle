// The nine daily puzzle types, in the site's daily order (SITE.md › Puzzle cards), and the
// only values any tool accepts besides a date. Lab trials (Tilt, Tumbler, Cryptic…) are
// deliberately not offered: they are unfinished.
export const TYPES = ['mini', 'doku', 'sweep', 'path', 'link', 'tangle', 'borders', 'reckon', 'tally'];

export const NAMES = {
  mini: 'Mini', doku: 'Doku', sweep: 'Sweep', path: 'Path', link: 'Link',
  tangle: 'Tangle', borders: 'Borders', reckon: 'Reckon', tally: 'Tally',
};

// Each type's house line, word for word from tools/standfirst.js TEXT (a test keeps them in
// step). Link's card adds the day's trap count, which needs the page; this is its fixed part.
export const LINES = {
  mini: 'A crossword small enough for a coffee break. Fill every square from the clues.',
  doku: 'A crossword with no clues. Place every letter so each line spells a word.',
  sweep: 'Find the mines with logic alone. Flag them, then clear the grid.',
  path: 'One unbroken trail from 1 to 36. Tap square by square to build it.',
  link: 'Four hidden groups. Can you find the links?',
  tangle: 'Search for words before the clock runs out. The longer, the better.',
  borders: 'Name the country from its outline. Size, sea and shape are your clues.',
  reckon: 'Guesstimate your way to winning. What do you reckon?',
  tally: 'Sudoku with a maths twist. Can you make every cage hit its number?',
};

export const SITE = 'https://dailynoodle.co.uk';

// A released puzzle page: reports/YYYY-MM-DD-<slug>.html, nothing else (no ../, no query).
export const PAGE_PATH = /^reports\/\d{4}-\d{2}-\d{2}-[a-z0-9-]+\.html$/;

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** True for a real calendar date written YYYY-MM-DD (so 2026-02-30 is false). */
export function isCalendarDate(s) {
  const m = DAY.exec(typeof s === 'string' ? s : '');
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < 2000 || y > 2100) return false;
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const parts = (s) => { const [y, m, d] = s.split('-').map(Number); return { y, m, d, w: new Date(Date.UTC(y, m - 1, d)).getUTCDay() }; };

/** "Saturday 28 November 2026" for 2026-11-28 (a calendar day, so no time zone applies;
    written by hand so every runtime's locale data gives the same words). */
export function longDate(s) {
  const { y, m, d, w } = parts(s);
  return `${WEEKDAYS[w]} ${d} ${MONTHS[m - 1]} ${y}`;
}

/** "28 Nov 2026" for 2026-11-28. */
export function shortDate(s) {
  const { y, m, d } = parts(s);
  return `${d} ${MONTHS[m - 1].slice(0, 3)} ${y}`;
}

/** The page's public address. */
// Links shown to people carry ?via=claude, or ?via=chatgpt in ChatGPT, so the site's own tracker
// (dn-track.js viaTag) counts arrivals from each chat (Alec, 28 Nov 2026). Never used for the
// server's own fetches.
export const VIA = 'claude';
/** Which chat sent a tool call: ChatGPT adds `openai/…` keys (locale, user agent) to the request's
 *  _meta. Anything else counts as Claude, the default. */
export function viaFor(meta) {
  return meta && typeof meta === 'object' && Object.keys(meta).some((k) => k.startsWith('openai/')) ? 'chatgpt' : VIA;
}
export const pageUrl = (path, via = VIA) => `${SITE}/${path}?via=${via}`;
export const guideUrl = (type, via = VIA) => `${SITE}/how-to-play.html?via=${via}#${type}`;
