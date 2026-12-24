#!/usr/bin/env node
/* Short links to today's puzzle of each type (20 Oct 2026).

   Every puzzle share ends with "dailynoodle.co.uk/<type>" (engines/finish.js),
   so a result posted anywhere gives a newcomer one tap to play. This writes
   <out>/<type>/index.html for each type: a tiny page that reads
   puzzles-today.json and replaces itself with today's puzzle of that type,
   tagged ?via=share so arrivals show in the tracker. If the list can't load
   it goes to the Puzzles page instead. It carries the site's link-preview tags
   (WhatsApp doesn't run scripts), and nothing else, so it adds no tracking of
   its own: the puzzle page records the visit.

   Games (20 Oct 2026): each published game gets one too, dailynoodle.co.uk/<slug>
   (slug from the file name, e.g. bubble-burst; ALIAS shortens a few), opening
   that game tagged ?via=share. engines/game-share.js shares these.

   Run by tools/build-site.js into _site/; nothing is committed to the repo root.
   Usage: node tools/short-links.js [outDir]      (default _site)
*/
const fs = require('fs');
const path = require('path');

const ORIGIN = 'https://dailynoodle.co.uk';
const TYPES = { mini: 'Mini', doku: 'Doku', sweep: 'Sweep', path: 'Path', link: 'Link', tangle: 'Tangle', borders: 'Borders', reckon: 'Reckon', tally: 'Tally', tilt: 'Tilt', redact: 'Redact', tumbler: 'Tumbler', cryptic: 'Cryptic', prism: 'Prism', queue: 'Queue', rule: 'Rule' };

function page(type, name) {
  const title = `Today's ${name} — Noodle Puzzles`;
  const desc = `Play today's ${name} on The Daily Noodle: a free daily puzzle, no sign-up.`;
  return `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<meta name="robots" content="noindex">
<link rel="canonical" href="${ORIGIN}/puzzles.html">
<meta property="og:site_name" content="The Daily Noodle">
<meta property="og:type" content="website">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${desc}">
<meta property="og:url" content="${ORIGIN}/${type}">
<meta property="og:image" content="${ORIGIN}/assets/share-card-v2.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="The Daily Noodle: daily puzzles">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#F4F3EF" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#11131A" media="(prefers-color-scheme: dark)">
<link rel="icon" href="/icons/icon-192.png">
<style>
:root{color-scheme:light dark}
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#F4F3EF;color:#15171C;font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
@media (prefers-color-scheme:dark){body{background:#11131A;color:#ECEEF4}a{color:#9DB8FF}}
p{margin:0 16px;text-align:center}
a{color:#2F5BD3}
</style>
</head>
<body>
<p>Opening today's ${name}… <a id="go" href="/puzzles.html?via=share">Puzzles</a></p>
<script>
(function(){
  var TYPE=${JSON.stringify(type)};
  var q=location.search.replace(/^\\?/,'');
  var tag=/(^|&)via=/.test(q)?q:('via=share'+(q?'&'+q:''));
  var fallback='/puzzles.html?'+tag;
  function go(u){try{location.replace(u);}catch(e){location.href=u;}}
  var done=false, timer=setTimeout(function(){if(!done){done=true;go(fallback);}},6000);
  try{
    fetch('/puzzles-today.json',{cache:'no-cache'}).then(function(r){return r.ok?r.json():null;}).then(function(j){
      if(done)return; done=true; clearTimeout(timer);
      var list=j&&Array.isArray(j.items)?j.items.concat(Array.isArray(j.added)?j.added:[]):[];   // added: Tumbler and later dailies (21 Dec 2026)
      var it=list.filter(function(x){return x&&x.type===TYPE&&x.path;})[0]||null;
      go(it?'/'+String(it.path).replace(/^\\/+/,'')+'?'+tag:fallback);
    },function(){if(!done){done=true;clearTimeout(timer);go(fallback);}});
  }catch(e){done=true;clearTimeout(timer);go(fallback);}
})();
</script>
</body>
</html>
`;
}

const ALIAS = { 'two-dots-landscape': 'two-dots' };   // keep in step with engines/game-share.js
/* Games born on games.dailynoodle.co.uk (10 Dec 2026): they never had a page here, so there is no moved page to open.
   Each gets a short link straight to the game. First: dailynoodle.co.uk/tv for Noodle TV (Alec chose the name), which is
   also the address Noodle TV shows on the television for people joining without a camera, so it is short enough to type.
   Anything after the "?" is passed on, so dailynoodle.co.uk/tv?j=ABCD opens the game with that room code. */
const DIRECT = [
  { link: 'tv', url: 'https://games.dailynoodle.co.uk/reports/2026-12-08-quiz-ballpark-party.html', name: 'Noodle TV', desc: 'Games for the TV, with your phones as the controllers. Free, no sign-up.' },
];
const GAME_RE = /^reports\/\d{4}-\d{2}-\d{2}-(?:arcade|strategy|quiz)-([a-z0-9-]+)\.html$/;
const escHtml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function gamePage(link, file, name) {
  const title = escHtml(name) + ' — Noodle Games';
  const target = '/' + file;
  return `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<meta name="robots" content="noindex">
<link rel="canonical" href="${ORIGIN}${target}">
<meta property="og:site_name" content="The Daily Noodle">
<meta property="og:type" content="website">
<meta property="og:title" content="${title}">
<meta property="og:description" content="Play ${escHtml(name)} on The Daily Noodle: free, no sign-up.">
<meta property="og:url" content="${ORIGIN}/${link}">
<meta property="og:image" content="${ORIGIN}/assets/share-card-v2.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="The Daily Noodle: daily puzzles">
<meta name="twitter:card" content="summary_large_image">
<noscript><meta http-equiv="refresh" content="0;url=${target}?via=share"></noscript>
</head>
<body>
<p><a href="${target}?via=share">Open ${escHtml(name)}</a></p>
<script>
(function(){var q=location.search.replace(/^\\?/,'');var tag=/(^|&)via=/.test(q)?q:('via=share'+(q?'&'+q:''));
try{location.replace(${JSON.stringify(target)}+'?'+tag);}catch(e){location.href=${JSON.stringify(target)}+'?'+tag;}})();
</script>
</body>
</html>
`;
}

function directPage(d) {
  const title = escHtml(d.name) + ' — Noodle Games';
  return `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<meta name="robots" content="noindex">
<link rel="canonical" href="${d.url}">
<meta property="og:site_name" content="The Daily Noodle">
<meta property="og:type" content="website">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${escHtml(d.desc)}">
<meta property="og:url" content="${ORIGIN}/${d.link}">
<meta property="og:image" content="${ORIGIN}/assets/share-card-v2.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="The Daily Noodle: daily puzzles">
<meta name="twitter:card" content="summary_large_image">
<noscript><meta http-equiv="refresh" content="0;url=${d.url}?via=share"></noscript>
</head>
<body>
<p><a href="${d.url}?via=share">Open ${escHtml(d.name)}</a></p>
<script>
(function(){var q=location.search.replace(/^\\?/,'');var tag=/(^|&)via=/.test(q)?q:('via=share'+(q?'&'+q:''));
try{location.replace(${JSON.stringify(d.url)}+'?'+tag+location.hash);}catch(e){location.href=${JSON.stringify(d.url)}+'?'+tag+location.hash;}})();
</script>
</body>
</html>
`;
}

function games(out) {
  // Games moved to games.dailynoodle.co.uk on 22 Nov 2026 and left this feed, but their short links
  // (dailynoodle.co.uk/astro-drop …) are in shared scores, so they stay: each opens the game's old
  // address here, whose forwarding page (tools/moved-pages.js) carries the player's saves across.
  const moved = require('./moved-pages.json').games || [];
  const list = [];
  for (const file of moved) {
    const p = 'reports/' + file, m = p.match(GAME_RE);
    if (!m || !fs.existsSync(path.join(out, p))) continue;
    const slug = m[1], name = slug.split('-').map(w => w[0].toUpperCase() + w.slice(1)).join(' ');
    list.push({ link: ALIAS[slug] || slug, file: p, name });
  }
  return list;
}

function write(outDir) {
  const out = path.resolve(outDir);
  for (const [type, name] of Object.entries(TYPES)) {
    const dir = path.join(out, type);
    if (fs.existsSync(path.join(dir, 'index.html'))) throw new Error(`short-links: ${type}/index.html already exists in ${out}`);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), page(type, name));
  }
  const g = games(out);
  for (const { link, file, name } of g) {
    if (TYPES[link]) throw new Error(`short-links: game link ${link} clashes with a puzzle type`);
    const dir = path.join(out, link);
    if (fs.existsSync(dir)) throw new Error(`short-links: ${link}/ already exists in ${out}`);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), gamePage(link, file, name));
  }
  for (const d of DIRECT) {
    if (TYPES[d.link]) throw new Error(`short-links: direct link ${d.link} clashes with a puzzle type`);
    const dir = path.join(out, d.link);
    if (fs.existsSync(dir)) throw new Error(`short-links: ${d.link}/ already exists in ${out}`);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), directPage(d));
  }
  return Object.keys(TYPES).length + g.length + DIRECT.length;
}

module.exports = { write, TYPES, page, games, ALIAS, DIRECT, directPage };
if (require.main === module) {
  const n = write(process.argv[2] || '_site');
  console.log(`short-links: ${n} short link page(s) written`);
}
