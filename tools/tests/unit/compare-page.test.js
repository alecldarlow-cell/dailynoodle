'use strict';
// The comparison page, free-daily-puzzles.html (28 Nov 2026, #180; SITE.md › Comparison page): free daily puzzles in
// British English, and how they compare with NYT Games. A source page at the root, like about.html.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {PAGES,rel,page}=require('../../guide-pages');
const {TYPES}=require('../../search-meta');
const sd=require('../../structured-data');
const {check}=require('../../seo-check');
const ROOT=path.resolve(__dirname,'../../..'),FILE='free-daily-puzzles.html',URL_='https://dailynoodle.co.uk/'+FILE;
const HTML=fs.readFileSync(path.join(ROOT,FILE),'utf8');
const text=html=>html.replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim();
const main=HTML.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)[1];
const links=html=>Array.from(html.matchAll(/<a\b[^>]*href="([^"]+)"/g),m=>m[1]);
const SOURCES=['https://help.nytimes.com/','https://apps.apple.com/gb/'];   // NYT's own help centre and its own App Store listing

test('COMPARE-01 one page, addressed to itself, answer first, in the site\'s house frame',()=>{
 assert.match(HTML,/^<!DOCTYPE html>\n<html lang="en" data-section="site">/);   // not counted as a puzzle reader, as About
 assert.equal((HTML.match(/<h1\b/g)||[]).length,1);
 assert.equal((HTML.match(/<title>/g)||[]).length,1);
 assert.ok(HTML.includes('<link rel="canonical" href="'+URL_+'">'));assert.ok(HTML.includes('<meta property="og:url" content="'+URL_+'">'));
 assert.doesNotMatch(HTML,/noindex|TODO|\[YOUR/);
 assert.equal((HTML.match(/<meta name="description" content="[^"]{50,200}">/g)||[]).length,1,'one description, a search snippet long');
 // the first paragraph answers the question: what it is, free, British English, in 35 words or fewer
 const lede=text(main.match(/<p class="lede">([\s\S]*?)<\/p>/)[1]);
 assert.ok(lede.split(' ').length<=35,lede);
 for(const must of ['The Daily Noodle','free','British English','no adverts','no account'])assert.ok(lede.includes(must),'lede says '+must);
 assert.ok(main.indexOf('class="lede"')<main.indexOf('<h2'),'the answer comes before any section');
 // no hash-only links, and nothing that would load another site's logo, font or picture
 assert.doesNotMatch(HTML,/href="#/);
 assert.doesNotMatch(HTML,/<img\b/,'no pictures: no other brand\'s logo can appear');
 for(const href of Array.from(HTML.matchAll(/<link\b[^>]*href="(https?:[^"]+)"/g),m=>m[1]))assert.match(href,/^https:\/\/(dailynoodle\.co\.uk|fonts\.googleapis\.com|fonts\.gstatic\.com)\b/,href);
 for(const src of Array.from(HTML.matchAll(/<script\b[^>]*src="([^"]+)"/g),m=>m[1]))assert.doesNotMatch(src,/^https?:/,'site scripts only: '+src);
});

test('COMPARE-02 every statement about NYT Games is dated and sourced from NYT\'s own pages, and the page says it is independent',()=>{
 const section=main.slice(main.indexOf('How it compares with NYT Games'),main.indexOf('If you like'));
 assert.ok(section.length>500,'the comparison section is there');
 // the date the facts were checked: a real, past or present London day, shown and machine-readable
 const checked=section.match(/<time class="checked" datetime="(\d{4}-\d{2}-\d{2})">([^<]+)<\/time>/);
 assert.ok(checked,'a checked date');
 const day=new Date(checked[1]+'T12:00:00Z');
 assert.equal(day.toISOString().slice(0,10),checked[1]);
 assert.equal(day.toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'Europe/London'}),checked[2]);
 assert.ok(checked[1]>='2026-11-28'&&day<=new Date(Date.now()+864e5),'not in the future');
 // the sources: NYT's own help centre and its own App Store listing, nothing else outside the site in that section
 const out=links(section).filter(h=>/^https?:/.test(h));
 assert.ok(out.length>=2);
 for(const href of out)assert.ok(SOURCES.some(s=>href.startsWith(s)),'only NYT\'s own pages are cited: '+href);
 for(const s of SOURCES)assert.ok(out.some(h=>h.startsWith(s)),'cites '+s);
 // a table a screen reader can follow: a caption, column headers and row headers
 const table=section.match(/<table class="vs">[\s\S]*?<\/table>/)[0];
 assert.match(table,/<caption>[^<]+<\/caption>/);
 assert.equal((table.match(/<th scope="col">/g)||[]).length,2);
 const rows=(table.match(/<tr><th scope="row">/g)||[]).length;assert.ok(rows>=4);
 assert.equal((table.match(/<tbody>[\s\S]*<\/tbody>/)[0].match(/<td>[^<]+<\/td>/g)||[]).length,rows*2,'every row has both sides, filled');
 // independent, not affiliated, and the names used only to describe
 const all=text(main);
 assert.ok(all.includes('The Daily Noodle is independent. It is not made by, affiliated with or endorsed by The New York Times.'));
 assert.match(all,/names of its games are used here only to say what they are/);
});

test('COMPARE-03 every "If you like… try" pair leads to a real type page, and every type page link on the page is one',()=>{
 const pairs=main.slice(main.indexOf('If you like')).match(/<li>[\s\S]*?<\/li>/g)||[];
 assert.ok(pairs.length>=3);
 const known=new Set(Object.keys(PAGES).map(rel));
 for(const li of pairs){
  const ours=links(li);assert.equal(ours.length,1,li);assert.ok(known.has(ours[0]),ours[0]);
  const type=ours[0].match(/how-to-play\/([a-z]+)\.html/)[1];assert.match(li.replace(/<[^>]+>/g,''),new RegExp('Try '+(type==='mini'?'our ':'')+TYPES[type].name+'[:,] '),li);
 }
 for(const href of links(main).filter(h=>h.startsWith('how-to-play/')))assert.ok(known.has(href),href);
 // the "What you get" list names and links every daily, in the daily order (ten from 21 Dec 2026; no count in the copy from 20 Dec)
 const nine=links(main.match(/<li><b>[A-Z][a-z]+ puzzles (a|every) day,[\s\S]*?<\/li>/)[0]);
 assert.deepEqual(nine,Object.keys(PAGES).map(rel));
 // every other link on the page is a page the site publishes
 for(const href of links(HTML).filter(h=>!/^(https?:|mailto:)/.test(h)&&!h.startsWith('how-to-play/')))
  assert.ok(fs.existsSync(path.join(ROOT,href.split('?')[0])),href);
});

test('COMPARE-04 About and every type page link to it, and it is in the sitemap and the SEO gate',t=>{
 assert.ok(fs.readFileSync(path.join(ROOT,'about.html'),'utf8').includes('<a href="'+FILE+'">'));
 const guide=fs.readFileSync(path.join(ROOT,'how-to-play.html'),'utf8');
 for(const type of Object.keys(PAGES)){   // an onward link at the end of main, not a footer link (a longer footer wraps onto the leagues link's tap target)
  const html=page(guide,type),onward=html.match(/<nav class="guide-more guide-onward"[\s\S]*?<\/nav>/)[0];
  assert.ok(onward.includes('<p class="guide-links"><a href="'+FILE+'">Compared with NYT Games ›</a></p>'),type);
  assert.doesNotMatch(html.match(/<footer class="foot">[\s\S]*?<\/footer>/)[0],new RegExp(FILE),type+' footer unchanged');
 }
 // a built site with the page: listed once, and the gate accepts it with its structured data and refuses it without
 const site=fs.mkdtempSync(path.join(os.tmpdir(),'compare-'));t.after(()=>fs.rmSync(site,{recursive:true,force:true}));
 fs.mkdirSync(path.join(site,'reports'));
 for(const file of ['index.html','puzzles.html','reports/path.html'])fs.writeFileSync(path.join(site,file),'<html><head><title>Original</title></head><body><p id="count"></p><ul id="feed"></ul></body></html>');
 fs.writeFileSync(path.join(site,'feed.json'),JSON.stringify({today:'2026-10-20',items:[{kind:'puzzle',type:'path',headline:'Path 94',date:'2026-10-20',read:'~3 min',path:'reports/path.html'}]}));
 fs.copyFileSync(path.join(ROOT,FILE),path.join(site,FILE));
 require('../../puzzle-discovery').write(site);require('../../search-meta').write(site);sd.write(site);require('../../crawler-text').write(site);require('../../sitemap').write(site);
 const xml=fs.readFileSync(path.join(site,'sitemap.xml'),'utf8');
 assert.equal(xml.split('<loc>'+URL_+'</loc>').length-1,1);
 assert.equal(check(site),3);
 // the build touches only its head: the body is the source page's, byte for byte
 const built=fs.readFileSync(path.join(site,FILE),'utf8');
 assert.equal(built.slice(built.indexOf('</head>')),HTML.slice(HTML.indexOf('</head>')));
 const p=path.join(site,FILE);fs.writeFileSync(p,built.replace(/<script type="application\/ld\+json"[\s\S]*?<\/script>/,''));
 assert.throws(()=>check(site),/missing structured data free-daily-puzzles\.html/);
 fs.rmSync(p);require('../../sitemap').write(site);
 assert.doesNotMatch(fs.readFileSync(path.join(site,'sitemap.xml'),'utf8'),/free-daily-puzzles/,'no page, no listing');
 assert.equal(check(site),2);
});

test('COMPARE-05 its structured data is a WebPage read from the page itself, dated the day the facts were checked',()=>{
 const data=sd.compare(HTML);
 assert.equal(data['@type'],'WebPage');assert.equal(data.url,URL_);assert.equal(data.inLanguage,'en-GB');
 assert.equal(data.name,text(HTML.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/)[1]));
 assert.equal(data.description,HTML.match(/<meta name="description" content="([^"]*)"/)[1]);
 assert.equal(data.lastReviewed,HTML.match(/<time class="checked" datetime="([^"]+)"/)[1]);
 assert.deepEqual(data.about,{'@id':'https://dailynoodle.co.uk/#org'});assert.equal(data.publisher['@id'],'https://dailynoodle.co.uk/#org');
 assert.doesNotMatch(JSON.stringify(data),/nytimes|New York Times/,'the block describes this site only');
 // a second run replaces the block rather than adding one
 const once=sd.updateHtml(HTML,data),twice=sd.updateHtml(once,sd.compare(once));
 assert.equal(once,twice);assert.equal((twice.match(/application\/ld\+json/g)||[]).length,1);
 // with no checked date the field is left out, never invented
 assert.equal(sd.compare(HTML.replace(/<time class="checked"[^>]*>/,'<time>')).lastReviewed,undefined);
});
