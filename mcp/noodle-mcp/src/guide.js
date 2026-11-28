// Plain text of one type's section of how-to-play.html, the site's single guide page
// (SITE.md › Puzzle guides). Every section is in the static HTML: <section id="<type>"> with
// its intro, rules list, example caption and tips. The text is read live, so guide edits on
// the site show up here without a change to this server. No DOM is needed: the page is the
// site's own, and only text is taken from it (never markup or scripts).

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', mdash: '—', ndash: '–', hellip: '…', times: '×', divide: '÷', minus: '−' };

export function decode(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

const text = (html) => decode(html.replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();

/**
 * @returns {{ blocks: string[] } | null} the section's text blocks in reading order
 *   (paragraphs, numbered rules, "Example: …", headings ending with ":"), or null if the
 *   page has no section for the type.
 */
export function guideSection(html, type) {
  const open = new RegExp(`<section\\b[^>]*\\bid="${type}"[^>]*>`, 'i').exec(html);
  if (!open) return null;
  const start = open.index + open[0].length;
  const end = html.indexOf('</section>', start);
  let body = html.slice(start, end === -1 ? undefined : end);
  // Leave out the heading row (the type's name and its "Play today's …" link) and anything
  // that is not prose.
  body = body
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[\s\S]*?<\/style>/gi, '')
    .replace(/<h2\b[\s\S]*?<\/h2>/gi, '')
    .replace(/<a\b[^>]*class="[^"]*guide-play[^"]*"[\s\S]*?<\/a>/gi, '')
    // tools/guide-pages.js adds a "More about <Type> ›" link line at build time
    .replace(/<p\b[^>]*class="[^"]*guide-links[^"]*"[\s\S]*?<\/p>/gi, '');

  const blocks = [];
  const re = /<(ol|ul)\b[^>]*>([\s\S]*?)<\/\1>|<(p|h3|h4|figcaption)\b[^>]*>([\s\S]*?)<\/\3>/gi;
  let m;
  while ((m = re.exec(body))) {
    if (m[1]) {
      const items = [...m[2].matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)].map((x) => text(x[1])).filter(Boolean);
      items.forEach((t, i) => blocks.push(m[1].toLowerCase() === 'ol' ? `${i + 1}. ${t}` : `- ${t}`));
    } else {
      const t = text(m[4]);
      if (!t) continue;
      const tag = m[3].toLowerCase();
      if (tag === 'figcaption') blocks.push(/example/i.test(t) ? t : `Example: ${t}`);
      else if (tag === 'h3' || tag === 'h4') blocks.push(/[:?!.]$/.test(t) ? t : `${t}:`);
      else blocks.push(t);
    }
  }
  return blocks.length ? { blocks } : null;
}
