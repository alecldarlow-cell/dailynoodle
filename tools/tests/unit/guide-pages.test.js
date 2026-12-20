'use strict';
// One guide page per puzzle type, written into the built site; tools/guide-pages.js (SITE.md › Type guide pages and About).
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {PAGES,rel,page,linkGuide,write}=require('../../guide-pages');
const {TYPES}=require('../../search-meta');
const ROOT=path.resolve(__dirname,'../../..'),GUIDE=fs.readFileSync(path.join(ROOT,'how-to-play.html'),'utf8');
const text=html=>html.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');
test('GUIDE-PAGES-01 the pages cover exactly the daily types, with distinct titles and headings',()=>{
 assert.deepEqual(Object.keys(PAGES),Object.keys(TYPES));
 for(const key of ['title','h1','lede','aka'])assert.equal(new Set(Object.values(PAGES).map(p=>p[key])).size,Object.keys(PAGES).length,key+' repeats');
 for(const [type,p] of Object.entries(PAGES)){assert.ok(p.h1.startsWith(TYPES[type].name+': '),type);assert.ok(p.title.length<=60,type+' title fits a search result');}
});
test('GUIDE-PAGES-02 a page carries the guide\'s own rules, example and tip, word for word, under one h1',()=>{
 for(const type of Object.keys(PAGES)){
  const html=page(GUIDE,type),source=GUIDE.match(new RegExp('<section class="guide-panel" id="'+type+'"[\\s\\S]*?</section>'))[0];
  for(const part of ['guide-rules','guide-example','guide-tip']){
   const chunk=source.match(new RegExp('<(ol|figure|p) class="'+part+'"[\\s\\S]*?</\\1>'));
   if(!chunk){assert.equal(part,'guide-example',type+' has no '+part);assert.ok(!html.includes('worked example'),type+' promises no example');continue;}   // Borders and Reckon have no worked example
   assert.ok(html.includes(chunk[0]),type+' '+part+' differs from the guide');
  }
  assert.equal((html.match(/<h1\b/g)||[]).length,1,type);assert.ok(html.includes('<h1 id="'+type+'-title">'+PAGES[type].h1+'</h1>'));
  assert.ok(html.includes('<link rel="canonical" href="https://dailynoodle.co.uk/'+rel(type)+'">'),type+' canonical');
  assert.equal((html.match(/<title>/g)||[]).length,1);assert.ok(html.includes('<title>'+PAGES[type].title.replace(/&/g,'&amp;')+' | Daily Noodle</title>'));
  assert.ok(html.includes('<base href="/">'),'links resolve from the site root');
  assert.doesNotMatch(html,/noindex/);assert.doesNotMatch(html,/href="#/,'no hash links: they would resolve to the home page');
  assert.equal((html.match(/aria-current="true"/g)||[]).length,1);assert.ok(html.includes('<a class="chip" href="'+rel(type)+'" aria-current="true">'));
  assert.doesNotMatch(html,/how-to-play\.js/,'the page needs no script to be read');
 }
});
test('GUIDE-PAGES-03 the full guide gains one link per section and is otherwise unchanged; a second run changes nothing',()=>{
 const once=linkGuide(GUIDE),twice=linkGuide(once);
 assert.equal(once,twice);
 for(const type of Object.keys(PAGES))assert.equal(once.split('href="'+rel(type)+'"').length-1,1,type);
 assert.equal(text(once.replace(/<p class="guide-links">[\s\S]*?<\/p>/g,'')),text(GUIDE));
 for(const type of Object.keys(PAGES))assert.equal((once.match(new RegExp('id="'+type+'"','g'))||[]).length,1);
});
test('GUIDE-PAGES-04 write() makes a page per daily (ten from 21 Dec 2026) beside the guide, and nothing without one',t=>{
 const site=fs.mkdtempSync(path.join(os.tmpdir(),'gp-'));t.after(()=>fs.rmSync(site,{recursive:true,force:true}));
 assert.equal(write(site),0);
 fs.writeFileSync(path.join(site,'how-to-play.html'),GUIDE);
 assert.equal(write(site),10);assert.equal(write(site),10);
 assert.deepEqual(fs.readdirSync(path.join(site,'how-to-play')).sort(),Object.keys(PAGES).map(t=>t+'.html').sort());
 assert.equal(fs.readFileSync(path.join(site,'how-to-play.html'),'utf8'),linkGuide(GUIDE));
 assert.doesNotMatch(fs.readFileSync(path.join(site,rel('mini')),'utf8'),/More about Mini/,'pages are built from the guide before its links are added');
});
test('GUIDE-PAGES-05 the About page names every type page and makes no claim the site cannot keep',()=>{
 const about=fs.readFileSync(path.join(ROOT,'about.html'),'utf8');
 for(const type of Object.keys(PAGES))assert.ok(about.includes('href="'+rel(type)+'"'),type);
 assert.equal((about.match(/<h1\b/g)||[]).length,1);assert.ok(about.includes('<link rel="canonical" href="https://dailynoodle.co.uk/about.html">'));
 assert.doesNotMatch(about,/noindex|TODO|\[YOUR/);
 // the puzzles' green without being counted as a puzzles page; the list's rows and dividers run the full width
 assert.match(about,/<html lang="en" data-section="site">/);assert.match(about,/html:root\{--accent:var\(--puzzles\)/);   // front.css sets --accent on :root, which a bare html rule can't outrank
 assert.match(about,/\.doc ul\.nine\{[^}]*padding:0/);   // was joined to the comment above, so it never ran (found in the #179 review)
});
// v2 (28 Nov 2026, issue #179): answer first, other names, common questions and one sourced fact.
const words=s=>s.trim().split(/\s+/).length;
const main=html=>html.slice(html.indexOf('<main'),html.indexOf('</main>'));
test('GUIDE-PAGES-06 each page opens by saying what the puzzle is, in 25 words or fewer, before the rules',()=>{
 for(const [type,p] of Object.entries(PAGES)){
  const name=TYPES[type].name,html=page(GUIDE,type),body=main(html);
  assert.ok(p.lede.startsWith(name+' is a free daily '),type+': "'+p.lede+'"');
  assert.ok(words(p.lede)<=25,type+' first sentence is '+words(p.lede)+' words');
  assert.equal((p.lede.match(/[.!?](\s|$)/g)||[]).length,1,type+' lede is one sentence');
  const intro=body.indexOf('<p class="guide-intro">'+p.lede+'</p>');
  assert.ok(intro>0&&intro<body.indexOf('<ol class="guide-rules">'),type+' says what it is before the rules');
  // the same sentence leads the search snippet and the link preview
  assert.ok(html.includes('<meta name="description" content="'+p.lede+' '),type);assert.ok(html.includes('<meta property="og:description" content="'+p.lede+'">'),type);
 }
});
test('GUIDE-PAGES-07 an "Also called" line follows the first sentence, once, and the facts list no longer repeats it',()=>{
 for(const [type,p] of Object.entries(PAGES)){
  const body=main(page(GUIDE,type)),line='<p class="guide-aka">Also called: '+p.aka+'.</p>';
  assert.equal(body.split('class="guide-aka"').length-1,1,type);
  assert.ok(body.includes('<p class="guide-intro">'+p.lede+'</p>\n      '+line),type+' aka straight after the first sentence');
  assert.match(p.aka,/^[a-z0-9×][^A-Z]*$/,type+' names are plain descriptions, lower case: no brand names');
  assert.doesNotMatch(p.aka,/[™®©]|official/i,type);
  assert.doesNotMatch(body,/Also known as/,type);
 }
});
test('GUIDE-PAGES-08 six common questions, each answered in three sentences at most, with links that resolve from the site root',()=>{
 for(const [type,p] of Object.entries(PAGES)){
  const qa=require('../../guide-pages').faq(type),body=main(page(GUIDE,type)),name=TYPES[type].name;
  assert.ok(qa.length>=4&&qa.length<=6,type+' has '+qa.length+' questions');
  assert.equal(new Set(qa.map(([q])=>q)).size,qa.length,type+' repeats a question');
  const faq=body.match(/<section class="guide-more guide-faq" aria-labelledby="faq-title">[\s\S]*?<\/section>/);
  assert.ok(faq,type+' has no questions section');assert.equal((faq[0].match(/<h3>/g)||[]).length,qa.length);
  for(const [q,a] of qa){
   assert.match(q,/\?$/,type+' '+q);
   assert.ok(faq[0].includes('<h3>'+q+'</h3>\n      <p>'+a+'</p>'),type+' '+q);
   if(/^(Is|Can|Do|Does|Will)\b/.test(q))assert.match(a,/^(Yes|No)\b/,type+' '+q+': a yes-or-no question is answered yes or no first');
   assert.ok(text(a).trim().split(/[.!?]\s+/).length<=3,type+' '+q+' answer is three sentences at most');
   for(const [,href] of a.matchAll(/href="([^"]+)"/g))assert.match(href,/^(board|archive)\.html$|^https:\/\/play\.google\.com\/store\/apps\/details\?id=uk\.co\.dailynoodle\.app&amp;referrer=/,type+' '+href);
  }
  assert.ok(qa.some(([q])=>q==='Is '+name+' free?'),type);
  assert.ok(qa.some(([q,a])=>q==='Is there a time limit?'&&/^(Yes|No)\b/.test(a)),type);
  // the answers agree with the facts list
  assert.ok(qa[0][1].includes('no adverts and no account needed'));assert.ok(qa[1][1].startsWith('Every day, overnight UK time'));
 }
 assert.match(require('../../guide-pages').faq('tangle')[2][1],/^Yes: ninety seconds/,'Tangle is the one with a clock that runs out');
});
test('GUIDE-PAGES-09 a fact from the genre\'s history only where there is a source, linked to it',()=>{
 let sourced=0;
 for(const [type,p] of Object.entries(PAGES)){
  const body=main(page(GUIDE,type)),box=body.match(/<section class="guide-more guide-history"[\s\S]*?<\/section>/);
  if(!p.history){assert.equal(box,null,type);continue;}
  sourced++;assert.ok(box,type);
  assert.match(p.history.src,/^https:\/\//,type);assert.ok(p.history.label.trim(),type);
  assert.ok(box[0].includes('<p class="guide-source">Source: <a href="'+p.history.src+'">'+p.history.label+'</a></p>'),type);
  assert.ok(words(p.history.text)<=45,type+' fact is short');
 }
 assert.ok(sourced>=5,'at least five of the nine carry a sourced fact');
});
test('GUIDE-PAGES-10 the page order: rules, Good to know, questions, history, then the onward links; nothing hash-linked',()=>{
 for(const type of Object.keys(PAGES)){
  const body=main(page(GUIDE,type)),at=s=>body.indexOf(s);
  const order=['class="guide-rules"','id="facts-title"','id="faq-title"',...(PAGES[type].history?['id="history-title"']:[]),'class="guide-more guide-onward"'];
  for(let i=1;i<order.length;i++)assert.ok(at(order[i-1])>=0&&at(order[i-1])<at(order[i]),type+': '+order[i-1]+' before '+order[i]);
  assert.doesNotMatch(body,/href="#/);
  assert.equal((body.match(/<h2\b/g)||[]).length,PAGES[type].history?3:2,type);
 }
});
