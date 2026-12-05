#!/usr/bin/env node
'use strict';
/* Content security policy for the pages that hold a sign-in session or a league identity
   (5 Dec 2026, security review, Alec's go-ahead): account.html, board.html and admin.html.

   GitHub Pages can't send headers, so the policy is a <meta http-equiv> tag, written straight
   after <meta charset> by this tool. It names exactly where the page may load script from
   (this site, jsDelivr for the pinned supabase-js and Chart.js) and where it may send data
   (this site, the Supabase project, and for admin the release feeds), and it lists a SHA-256
   hash for each inline <script>, so an injected script neither runs nor phones home. Nothing
   was found that needs it; it is a second line of defence.

     node tools/csp.js            write the tag into each page
     node tools/csp.js --check    exit 1 if a page's tag is missing or out of date
     node tools/csp.js --check --root _site    the same, for a built site

   An inline script's hash changes with every edit to it, so run this after editing one of
   these pages; `--check` is part of tools/prepare-site.js, so a stale tag blocks a release
   rather than breaking the page. Inline styles are allowed (the pages use style attributes).
   frame-ancestors can't be set from a meta tag. */
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');

// The second name never resolves anywhere (.invalid is reserved): the browser tests send the
// pages' database calls there (tools/tests/harness.js), so the policy is tested as shipped.
const DB = 'https://gnehttjheoyutrfsvslq.supabase.co https://gnehttjheoyutrfsvslq.supabase.invalid';
const CDN = 'https://cdn.jsdelivr.net';
const PAGES = {
  'account.html': { connect: [DB] },
  'board.html': { connect: [DB] },
  // admin-health.js reads the release runs and the sister sites' feeds.
  'admin.html': { connect: [DB, 'https://api.github.com', 'https://news.dailynoodle.co.uk', 'https://games.dailynoodle.co.uk'] }
};
const TAG = /[ \t]*<meta http-equiv="Content-Security-Policy" content="[^"]*">\n?/;
const CHARSET = /<meta charset="[^"]*">\n?/i;

/* The inline scripts a browser would run: no src, and a JavaScript type (or none). */
function inlineScripts(html) {
  const out = [], re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) {
    const attrs = m[1];
    if (/\bsrc\s*=/.test(attrs)) continue;
    const type = (/\btype\s*=\s*["']?([^"'\s>]+)/i.exec(attrs) || [])[1];
    if (type && !/^(text\/javascript|application\/javascript|module)$/i.test(type)) continue;
    out.push(m[2]);
  }
  return out;
}
const hash = s => "'sha256-" + crypto.createHash('sha256').update(s, 'utf8').digest('base64') + "'";

function policy(html, cfg) {
  const hashes = [...new Set(inlineScripts(html).map(hash))];
  return [
    "default-src 'self'",
    "script-src 'self' " + CDN + (hashes.length ? ' ' + hashes.join(' ') : ''),
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    // gstatic serves the real font files; the tests' stand-in serves them from the stylesheet's host.
    "font-src 'self' https://fonts.gstatic.com https://fonts.googleapis.com",
    "img-src 'self' data: blob:",
    "connect-src 'self' " + cfg.connect.join(' '),
    "worker-src 'self'", "manifest-src 'self'",
    "object-src 'none'", "frame-src 'none'", "base-uri 'self'", "form-action 'self'"
  ].join('; ');
}

function withTag(html, cfg) {
  const bare = html.replace(TAG, '');
  if (!CHARSET.test(bare)) throw new Error('no <meta charset> to put the policy after');
  // The policy must come before the first script; the charset tag is the first thing in <head>.
  const first = bare.search(/<script\b/i), cs = bare.search(CHARSET);
  if (first >= 0 && first < cs) throw new Error('a script comes before <meta charset>');
  return bare.replace(CHARSET, m => (m.endsWith('\n') ? m : m + '\n') + '<meta http-equiv="Content-Security-Policy" content="' + policy(bare, cfg) + '">\n');
}

function run({ root = path.join(__dirname, '..'), check = false } = {}) {
  const stale = [];
  for (const [file, cfg] of Object.entries(PAGES)) {
    const p = path.join(root, file), html = fs.readFileSync(p, 'utf8'), want = withTag(html, cfg);
    if (want === html) continue;
    if (check) stale.push(file); else fs.writeFileSync(p, want);
  }
  return stale;
}

module.exports = { PAGES, inlineScripts, policy, withTag, run };
if (require.main === module) {
  const a = process.argv.slice(2), i = a.indexOf('--root');
  const stale = run({ root: i >= 0 ? path.resolve(a[i + 1]) : undefined, check: a.includes('--check') });
  if (stale.length) { console.error('csp: out of date in ' + stale.join(', ') + '. Run: node tools/csp.js'); process.exit(1); }
  console.log(a.includes('--check') ? 'csp: up to date' : 'csp: written');
}
