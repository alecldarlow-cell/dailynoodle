#!/usr/bin/env node
/* The Daily Noodle — link-preview tags on every piece, puzzle and game.
   Run by .github/workflows/build-feed.yml on every push and nightly.

   When someone pastes a link into WhatsApp (or anywhere that shows previews),
   the preview card reads Open Graph tags. This keeps one marked block of them
   in each file's <head>, built from the piece's own dn:* metas:

     <!-- og:start (tools/og-tags.js — do not edit by hand) -->
     <meta property="og:title" ...> description, url, image, site name, type
     <!-- og:end -->

   - Idempotent: the block is rewritten only when it differs, so a changed
     headline or standfirst (e.g. a puzzle replaced in place) is picked up on
     the next run, and an unchanged file is never touched.
   - Values are copied from the dn:* content attributes exactly as written
     (already HTML-escaped there), so nothing is escaped twice.
   - Image: one banner per section (SECTION_IMAGES, issue #152), chosen from
     the page's own metas: Lab for a dn:badge of "In development", otherwise
     by dn:kind. A section without its own banner, or whose file is missing,
     falls back to the site-wide one (assets/share-card-v2.png, 1200x630),
     shown large in WhatsApp. Thumbnails are SVG, which preview cards don't show.
     Every section uses the site-wide banner until Alec approves its own design.
   - Not part of the in-page Share button, which stays text-only.

   Set DN_OG_DRY=1 to report what would change without writing.
*/
const fs = require('fs');
const path = require('path');

const ORIGIN = 'https://dailynoodle.co.uk';
const IMAGE = ORIGIN + '/assets/share-card-v2.png';
const IMAGE_ALT = 'The Daily Noodle: nine daily puzzles';
// Per-section link-preview banners (issue #152). Add a section's own card here as
// { file: 'assets/<name>.png', alt: '…' }: 1200x630, well under 300 KB, and always a NEW
// file name (WhatsApp keeps an image by its address). Change the matching front page's
// og:image tags in the same commit (lab.html for 'lab'; puzzles.html, then
// `node tools/sync-home.js`, for 'puzzles'); unit OG-SECTION-03 checks they agree.
// Sections left out use IMAGE.
const SECTION_IMAGES = {
  // puzzles: { file: 'assets/share-card-puzzles.png', alt: '…' },
  // lab:     { file: 'assets/share-card-lab.png', alt: '…' },
};
const SITE = 'The Daily Noodle';
const DIRS = ['reports'];
const DRY = process.env.DN_OG_DRY === '1';
const START = '<!-- og:start (tools/og-tags.js — do not edit by hand) -->';
const END = '<!-- og:end -->';
const BLOCK_RE = /<!-- og:start[^>]*-->[\s\S]*?<!-- og:end -->\n?/;

function metaRaw(html, name) {
  const re = new RegExp('<meta\\s+name="' + name + '"\\s+content="([^"]*)"', 'i');
  const m = html.match(re);
  return m ? m[1] : '';
}

// The page's section, as the front pages split it: Lab is "In development" (front.js), the rest by dn:kind.
function section(html) {
  if (metaRaw(html, 'dn:badge') === 'In development') return 'lab';
  const kind = metaRaw(html, 'dn:kind');
  return kind === 'report' ? 'news' : kind === 'game' ? 'games' : 'puzzles';
}

const warned = new Set();
// { url, alt } of a section's preview image; the site-wide banner when it has none, or its file is missing.
function imageFor(name, images = SECTION_IMAGES, root = process.cwd()) {
  const own = images[name];
  if (own && own.file && own.alt && fs.existsSync(path.join(root, own.file))) return { url: ORIGIN + '/' + own.file, alt: own.alt };
  if (own && !warned.has(name)) { warned.add(name); console.warn('og-tags: no ' + (own.file || 'file') + ' for section ' + name + '; using the site-wide banner'); }
  return { url: IMAGE, alt: IMAGE_ALT };
}

function block(file, html, images) {
  const headline = metaRaw(html, 'dn:headline');
  if (!headline) return null;                      // not a feed item: leave alone
  const standfirst = metaRaw(html, 'dn:standfirst');
  const kind = metaRaw(html, 'dn:kind');
  const image = imageFor(section(html), images);
  const lines = [
    START,
    '<meta property="og:site_name" content="' + SITE + '">',
    '<meta property="og:type" content="' + (kind === 'report' ? 'article' : 'website') + '">',
    '<meta property="og:title" content="' + headline + '">',
    standfirst ? '<meta property="og:description" content="' + standfirst + '">' : '',
    '<meta property="og:url" content="' + ORIGIN + '/' + file + '">',
    '<meta property="og:image" content="' + image.url + '">',
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    '<meta property="og:image:alt" content="' + image.alt + '">',
    '<meta name="twitter:card" content="summary_large_image">',
    END,
  ].filter(Boolean);
  return lines.join('\n') + '\n';
}

module.exports = { section, imageFor, block, main, SECTION_IMAGES, IMAGE, IMAGE_ALT };
if (require.main === module) main();

function main() {
// Legacy pages pinned by hash in the registry debt list (tools/tests/fixtures/registry-debt.json, "sha256")
// are frozen until someone re-reviews them; a change of link-preview wording must not touch them (22 Nov 2026).
const FROZEN = (() => { try { return new Set(require('./tests/fixtures/registry-debt.json').filter((d) => d.sha256).map((d) => d.file)); } catch (e) { return new Set(); } })();
let scanned = 0, written = 0, skipped = 0;
for (const dir of DIRS) {
  const abs = path.join(process.cwd(), dir);
  if (!fs.existsSync(abs)) continue;
  for (const name of fs.readdirSync(abs)) {
    if (!/\.html?$/i.test(name)) continue;
    scanned++;
    const p = path.join(abs, name);
    const html = fs.readFileSync(p, 'utf8');
    if (html.includes('<!-- moved-page:')) continue;   // forwarding page for a moved piece or game (tools/moved-pages.js)
    if (dir === 'reports' && FROZEN.has(name)) { skipped++; continue; }
    const want = block(dir + '/' + name, html);
    if (!want) { skipped++; continue; }
    let out;
    if (BLOCK_RE.test(html)) {
      out = html.replace(BLOCK_RE, want);
    } else {
      const i = html.toLowerCase().indexOf('</head>');
      if (i < 0) { skipped++; continue; }
      out = html.slice(0, i) + (html[i - 1] === '\n' ? '' : '\n') + want + html.slice(i);
    }
    if (out === html) continue;
    written++;
    if (DRY) { if (written <= 5) console.log('  would update ' + dir + '/' + name); }
    else fs.writeFileSync(p, out);
  }
}
console.log(`og-tags: ${scanned} scanned, ${written} ${DRY ? 'would be ' : ''}updated, ${skipped} skipped`);
}
