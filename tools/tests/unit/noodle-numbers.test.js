'use strict';
// Noodle numbers: data/noodle-numbers.json, numbers.html, About's link and the guide pages' medians; tools/noodle-numbers.js (#183, SITE.md › Noodle numbers).
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const N=require('../../noodle-numbers');
const {TYPES}=require('../../search-meta');
const ROOT=path.resolve(__dirname,'../../..'),FIXTURE=path.join(__dirname,'..','fixtures','noodle-numbers.json');
const ABOUT=fs.readFileSync(path.join(ROOT,'about.html'),'utf8'),GUIDE=fs.readFileSync(path.join(ROOT,'how-to-play.html'),'utf8');
const NOW=new Date('2026-12-02T12:00:00Z');   // the fixture's months (Oct and Nov 2026) are both finished by then
const fixture=()=>JSON.parse(fs.readFileSync(FIXTURE,'utf8'));
const text=html=>html.replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ');
const main=html=>html.slice(html.indexOf('<main'),html.indexOf('</main>'));
const tmp=t=>{const d=fs.mkdtempSync(path.join(os.tmpdir(),'nn-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d;};

test('NUMBERS-01 the committed data/noodle-numbers.json, when there is one, keeps to the schema and has a month to show',()=>{
 // The monthly "Noodle numbers" task writes this file in a pull request; this is the check that stops a bad month reaching main.
 const data=N.read(ROOT);
 if(!data){assert.ok(!fs.existsSync(path.join(ROOT,N.FILE))||!fs.readFileSync(path.join(ROOT,N.FILE),'utf8').trim());return;}
 assert.deepEqual(N.validate(data),[]);
 assert.ok(N.model(data),'at least one month can be shown');
 assert.ok(!JSON.stringify(data).includes('anon_id')&&!/"(anon|aid|sid|email|nick)/.test(JSON.stringify(data)),'aggregates only: nothing that names a player');
});

test('NUMBERS-02 the schema: the fixture passes, and each kind of mistake is caught in plain words',()=>{
 assert.deepEqual(N.validate(fixture(),{now:NOW}),[]);
 const bad=(change,match)=>{const d=fixture();change(d);const errors=N.validate(d,{now:NOW});assert.ok(errors.some(e=>match.test(e)),match+' not in '+JSON.stringify(errors));};
 const nov=d=>d.months[1];
 bad(d=>{d.version=2;},/version must be 1/);
 bad(d=>{d.months='x';},/months must be a list/);
 bad(d=>{nov(d).month='2026-13';},/YYYY-MM/);
 bad(d=>{d.months[0].month='2026-11';},/appears twice/);
 bad(d=>{nov(d).month='2026-12';},/has not finished yet/);
 bad(d=>{nov(d).types.wordle={plays:40};},/not a daily type/);
 bad(d=>{nov(d).types.mini.plays=19;},/at least 20/);
 bad(d=>{nov(d).types.mini.plays=20.5;},/whole number/);
 bad(d=>{delete nov(d).types.mini.players;},/players must be a whole number of at least 10/);
 bad(d=>{nov(d).types.mini.players=9;},/at least 10/);
 bad(d=>{nov(d).types.tangle.median_secs=90;},/timed puzzles only/);
 bad(d=>{nov(d).types.mini.median_score=10;},/Tangle, Borders and Reckon only/);
 bad(d=>{nov(d).types.borders.median_score=11;},/0 to 10/);
 bad(d=>{nov(d).types.mini.median_secs=0;},/whole seconds/);
 bad(d=>{nov(d).types.mini.gold_pct=100.5;},/percentage/);
 bad(d=>{nov(d).types.mini.gold_pct=16.45;},/one decimal/);
 bad(d=>{nov(d).types.mini.people=3;},/unknown field people/);
 bad(d=>{nov(d).types={};},/no puzzle types/);
 bad(d=>{nov(d).facts=[1,2,3,4,5].map(()=>({...nov(d).facts[0]}));},/at most 4 facts/);
 bad(d=>{nov(d).facts[0].value='<b>keys</b>';},/plain text/);
 bad(d=>{nov(d).facts[0].line='See https://example.com for the rest of it';},/no web addresses/);
 bad(d=>{nov(d).facts[0].plays=12;},/at least 20/);
 bad(d=>{nov(d).facts[0].players=4;},/players must be a whole number of at least 10/);
 bad(d=>{nov(d).facts[0].line='More on www.example.com about this one';},/no web addresses/);
 bad(d=>{nov(d).facts[0].path='../admin.html';},/daily puzzle in reports/);
 bad(d=>{nov(d).facts[0].label='';},/label must be 3 to 60/);
 bad(d=>{nov(d).facts[0].line='The median for Path 119 on 14 November, from 44 solves.';},/must not say how many/);
 bad(d=>{nov(d).facts[1].line='Link 98 on 14 November: 52% of the 61 players who started it found all four groups.';},/must not say how many/);
 bad(d=>{nov(d).facts[0].value='1,204 finished plays';},/must not say how many/);
 assert.deepEqual(N.validate(null),['the file is not a JSON object']);
 // a type retired later doesn't break the months that had it: only the newest month must name today's daily types
 const old=fixture();old.months[0].types.astro={plays:40,players:12};assert.deepEqual(N.validate(old,{now:NOW}),[]);
 const cur=fixture();cur.months[1].types.astro={plays:40,players:12};assert.ok(N.validate(cur,{now:NOW}).some(e=>/not a daily type/.test(e)));
 // every daily type shows either a time or a score: a new daily type needs a place in TIMED or SCORED
 for(const type of Object.keys(TYPES))assert.ok(N.TIMED.includes(type)!==!!N.SCORED[type],type+' is in exactly one of TIMED and SCORED');
 // gold_pct to one decimal place, whatever floating point does with it
 for(const g of [0,0.1,12.3,33.3,99.9,100]){const d=fixture();nov(d).types.mini.gold_pct=g;assert.deepEqual(N.validate(d,{now:NOW}),[],String(g));}
});

test('NUMBERS-03 what can be shown: newest month first, puzzles in the daily order, nothing from fewer than 20 plays, nothing unfinished',()=>{
 const m=N.model(fixture(),{now:NOW});
 assert.deepEqual(m.months.map(mo=>mo.month),['2026-11','2026-10']);
 assert.deepEqual(m.months[0].types.map(t=>t.type),Object.keys(TYPES));
 assert.equal(m.months[0].all,true);assert.equal(m.months[1].all,false,'October had no Tally (it began on 5 November)');
 assert.ok(m.months.every(mo=>mo.total===undefined&&mo.types.every(t=>t.plays===undefined&&t.players===undefined)),'no counts reach the page');
 // suppression holds even if the file breaks the rule
 const d=fixture();d.months[1].types.doku.plays=19;d.months[1].types.sweep.players=9;d.months[1].facts[0].plays=5;d.months[1].facts[1].line='See www.example.com for this one';
 const s=N.model(d,{now:NOW});
 assert.ok(!s.months[0].types.some(t=>t.type==='doku'),'under 20 plays');assert.ok(!s.months[0].types.some(t=>t.type==='sweep'),'under 10 players');assert.equal(s.months[0].all,false);
 assert.deepEqual(s.months[0].facts,[],'facts under the minimum, or with a web address, are left out');
 const c=fixture();c.months[1].facts[0].line='The median for Path 119 on 14 November, from 44 solves.';
 assert.deepEqual(N.model(c,{now:NOW}).months[0].facts.map(f=>f.label),['Hardest Link to finish'],'a fact that says how many is left out');
 // a figure that fails its rule is not shown, as validate() would refuse it
 const r=fixture();r.months[1].types.mini.median_secs=5*3600;r.months[1].types.doku.gold_pct=2.85;
 const rm=N.model(r,{now:NOW}).months[0];assert.equal(rm.types.find(t=>t.type==='mini').median_secs,undefined);assert.equal(rm.types.find(t=>t.type==='doku').gold_pct,undefined);
 // figures of the wrong kind are dropped rather than shown
 const w=fixture();w.months[1].types.tangle.median_secs=90;w.months[1].types.mini.median_score=4;
 const wm=N.model(w,{now:NOW}).months[0];assert.equal(wm.types.find(t=>t.type==='tangle').median_secs,undefined);assert.equal(wm.types.find(t=>t.type==='mini').median_score,undefined);
 // a month still running is never shown; nothing left means no page
 assert.deepEqual(N.model(fixture(),{now:new Date('2026-11-20T12:00:00Z')}).months.map(mo=>mo.month),['2026-10']);
 assert.equal(N.model(fixture(),{now:new Date('2026-10-20T12:00:00Z')}),null);
 assert.equal(N.model({version:1,months:[]},{now:NOW}),null);assert.equal(N.model(null),null);
 const low=fixture();for(const mo of low.months)for(const t of Object.values(mo.types))t.plays=19;
 assert.equal(N.model(low,{now:NOW}),null);
 // London months, across the change from summer time: 22:30 UTC on 30 September is still September in London, 23:30 UTC is October
 const sep=fixture();sep.months=[{...sep.months[0],month:'2026-09'}];
 assert.equal(N.model(sep,{now:new Date('2026-09-30T22:30:00Z')}),null);
 assert.deepEqual(N.model(sep,{now:new Date('2026-09-30T23:30:00Z')}).months.map(mo=>mo.month),['2026-09']);
});

test('NUMBERS-04 the page: answer first, four to eight headline figures, a table by puzzle, how it is counted, earlier months',()=>{
 const m=N.model(fixture(),{now:NOW}),html=N.page(ABOUT,m,{site:ROOT}),body=main(html),mo=m.months[0];
 assert.equal((html.match(/<h1\b/g)||[]).length,1);assert.ok(body.includes('<h1>Noodle numbers</h1>'));
 assert.ok(html.includes('<link rel="canonical" href="https://dailynoodle.co.uk/numbers.html">'));
 assert.ok(html.includes('<meta property="og:url" content="https://dailynoodle.co.uk/numbers.html">'));
 assert.equal((html.match(/<title>/g)||[]).length,1);assert.ok(html.includes('<title>Noodle numbers: daily puzzle statistics | Daily Noodle</title>'));
 assert.ok(html.includes('<meta name="description" content="Median solve times, scores and gold-star rates for each Daily Noodle puzzle in November 2026, updated every month.">'));
 assert.doesNotMatch(html,/noindex/);assert.doesNotMatch(html,/href="#/);
 assert.match(html,/<html lang="en" data-section="site">/,'counted as a site page, like About');
 // the opening sentence answers the question: what was quickest and slowest (never how much was played)
 const lede=body.match(/<p class="lede">([^<]*)<\/p>/)[1];
 assert.equal(lede,'In November 2026, Path was the quickest Daily Noodle puzzle to solve, with a median of 0:48, and Doku the slowest, at 5:18.');
 assert.match(body,/Figures for November 2026 \(1 to 30 November, UK time\)/);
 const figs=(body.match(/<ul class="figs">[\s\S]*?<\/ul>/)[0].match(/<li>/g)||[]).length;
 assert.ok(figs>=4&&figs<=8,figs+' headline figures');
 for(const [value,line] of N.figures(mo)){assert.ok(value.length<=40);assert.ok(line.length<=220);assert.doesNotMatch(line,/\.\.|  /);}
 // one row per puzzle, each linked to its guide page, with its median as a time or a score
 const rows=body.match(/<tr><th scope="row">[\s\S]*?<\/tr>/g).slice(0,mo.types.length);
 assert.deepEqual(rows.map(r=>r.match(/how-to-play\/([a-z]+)\.html/)[1]),Object.keys(TYPES));
 assert.ok(body.includes('<thead><tr><th scope="col">Puzzle</th><th scope="col">Median</th><th scope="col">Gold stars</th></tr></thead>'));
 assert.ok(body.includes('<a href="how-to-play/mini.html">Mini</a></th><td>1:42</td><td>16%</td>'));
 assert.ok(body.includes('<a href="how-to-play/borders.html">Borders</a></th><td>8 of 10</td><td>13%</td>'));
 assert.ok(body.includes('<a href="how-to-play/reckon.html">Reckon</a></th><td>612 points</td><td>9%</td>'));
 assert.ok(body.includes('<caption>November 2026, by puzzle</caption>'));
 assert.match(text(body),/No figure comes from fewer than 20 finished plays or fewer than 10 players/);
 assert.ok(body.includes('<details>\n      <summary>October 2026</summary>'));
 // a fact links to its puzzle only when that page is published
 assert.ok(body.includes('<a href="reports/2026-11-14-logic-path-0119.html">Play that puzzle</a>'));
 assert.equal((body.match(/Play that puzzle/g)||[]).length,1,'the fact with no path has no link');
 assert.doesNotMatch(N.page(ABOUT,m,{site:fs.mkdtempSync(path.join(os.tmpdir(),'nn-empty-'))}),/Play that puzzle/);
 // structured data: one Dataset block, valid JSON, naming this page (tools/seo-check.js reads it)
 const blocks=[...html.matchAll(/<script type="application\/ld\+json" data-dn="ld">([\s\S]*?)<\/script>/g)];
 assert.equal(blocks.length,1);const ld=JSON.parse(blocks[0][1]);
 assert.equal(ld['@type'],'Dataset');assert.equal(ld.url,'https://dailynoodle.co.uk/numbers.html');assert.equal(ld.temporalCoverage,'2026-10/2026-11');
 assert.ok(ld.description.length>=50);
 // only About's own head script, the tracker and the data block: nothing new runs
 assert.deepEqual([...html.matchAll(/<script\b([^>]*)>/g)].map(s=>s[1].trim()),['','type="application/ld+json" data-dn="ld"','src="dn-track.js" defer']);
 // British English, plain words
 assert.doesNotMatch(text(body),/\b(color|favorite|analyze|behavior|center)\b/i);
});

test('NUMBERS-05 every figure is escaped, and a value that could close a tag can never reach the page',()=>{
 const d=fixture();Object.assign(d.months[1].facts[1],{label:'Tom & Jerry "quote"',value:'A & B',line:'A line with an ampersand & a quote " in it.'});
 const html=N.page(ABOUT,N.model(d,{now:NOW}),{site:ROOT});
 assert.ok(html.includes('<b class="fig">A &amp; B</b>'));assert.ok(html.includes('Tom &amp; Jerry &quot;quote&quot;. A line with an ampersand &amp; a quote &quot; in it.'));
 // a value with < or > is refused outright, never just escaped onto the page
 const t=fixture();t.months[1].facts[1].value='<script>';assert.doesNotMatch(N.page(ABOUT,N.model(t,{now:NOW}),{site:ROOT}),/&lt;script&gt;/);
 // a gold rate under 1% reads "<1%", escaped in the table
 const g=fixture();g.months[1].types.doku.gold_pct=0.4;assert.ok(N.page(ABOUT,N.model(g,{now:NOW}),{site:ROOT}).includes('<a href="how-to-play/doku.html">Doku</a></th><td>5:18</td><td>&lt;1%</td>'));
});

test('NUMBERS-06 write(): no file, an empty file or a broken one builds the site exactly as before; a good one adds the page and one About link',t=>{
 const site=tmp(t),root=tmp(t),about=path.join(site,'about.html');
 fs.writeFileSync(about,ABOUT);
 const quiet=()=>{const w=console.warn,l=console.log;console.warn=console.log=()=>{};return ()=>{console.warn=w;console.log=l;};};
 let undo=quiet();
 try{
  assert.equal(N.write(site,{root,now:NOW}),null);
  fs.mkdirSync(path.join(root,'data'));fs.writeFileSync(path.join(root,N.FILE),'  \n');
  assert.equal(N.write(site,{root,now:NOW}),null);
  fs.writeFileSync(path.join(root,N.FILE),'{"version":1,"months":[');   // not JSON
  assert.equal(N.write(site,{root,now:NOW}),null);
  fs.writeFileSync(path.join(root,N.FILE),JSON.stringify({version:1,months:[]}));
  assert.equal(N.write(site,{root,now:NOW}),null);
  assert.ok(!fs.existsSync(path.join(site,'numbers.html')));assert.equal(fs.readFileSync(about,'utf8'),ABOUT,'About untouched');
  fs.copyFileSync(FIXTURE,path.join(root,N.FILE));
  const m=N.write(site,{root,now:NOW});
  assert.equal(m.months[0].month,'2026-11');
  assert.ok(fs.existsSync(path.join(site,'numbers.html')));
  const linked=fs.readFileSync(about,'utf8');
  assert.equal(linked.split('href="numbers.html"').length-1,1);
  assert.ok(linked.indexOf('<h2>In numbers</h2>')<linked.indexOf('<h2>On your phone</h2>'));
  assert.equal(text(linked.replace(/\n    <h2>In numbers<\/h2>\n    <p>[\s\S]*?<\/p>\n/,'')),text(ABOUT),'About is otherwise unchanged');
  // a second run changes nothing
  N.write(site,{root,now:NOW});assert.equal(fs.readFileSync(about,'utf8'),linked);
  // no About in the site: no page either (nothing would link to it)
  const bare=tmp(t);assert.equal(N.write(bare,{root,now:NOW}),null);assert.ok(!fs.existsSync(path.join(bare,'numbers.html')));
 }finally{undo();}
 // the heading the link goes before is still in the source About
 assert.ok(ABOUT.includes('\n    <h2>On your phone</h2>'),'about.html must keep "On your phone", or About gets no link');
 assert.equal(N.linkAbout(N.linkAbout(ABOUT)),N.linkAbout(ABOUT));
});

test('NUMBERS-07 the guide pages: with figures, Good to know ends with the median and the footer links to the page; without, nothing changes',()=>{
 const gp=require('../../guide-pages'),m=N.model(fixture(),{now:NOW});
 for(const type of Object.keys(TYPES)){
  assert.equal(gp.page(GUIDE,type,null),gp.page(GUIDE,type),type+': no figures, no change');
  const html=gp.page(GUIDE,type,m),plain=gp.page(GUIDE,type),med=N.median(m,type);
  assert.ok(med,type+' has a median in the fixture');
  const line='<p class="guide-numbers">'+med.label+': <b>'+med.value+'</b>. <a href="numbers.html">More Noodle numbers</a></p>';
  assert.ok(html.includes('</dl>\n      '+line+'\n    </section>'),type+' line straight after the facts list');
  assert.ok(html.includes('<a href="about.html">About</a> · <a href="numbers.html">Noodle numbers</a> · <a href="privacy.html">Privacy</a>'),type+' footer');
  // nothing else moves: the same facts rows, headings and questions as without
  for(const re of [/<div><dt>/g,/<h2\b/g,/<h3>/g])assert.equal((html.match(re)||[]).length,(plain.match(re)||[]).length,type+' '+re);
  assert.equal(html.replace('      '+line+'\n','').replace(' · <a href="numbers.html">Noodle numbers</a>',''),plain);
 }
 assert.equal(N.median(m,'mini').label,'Median solve time in November 2026');assert.equal(N.median(m,'mini').value,'1:42');
 assert.equal(N.median(m,'tangle').value,'34 points');assert.equal(N.median(m,'borders').value,'8 of 10');
 // a type left out of the newest month gets no line
 const d=fixture();delete d.months[1].types.tally;assert.equal(N.median(N.model(d,{now:NOW}),'tally'),null);
 assert.equal(N.clock(48),'0:48');assert.equal(N.clock(318),'5:18');assert.equal(N.clock(3725),'1:02:05');
});

test('NUMBERS-08 a built site with figures passes the sitemap and the SEO gate; without, numbers.html is in neither',t=>{
 // A small site: the front page, About, the guide and its nine pages, through the same steps build-site.js runs.
 const make=withData=>{
  const site=tmp(t),root=tmp(t);
  for(const f of ['index.html','about.html','how-to-play.html'])fs.copyFileSync(path.join(ROOT,f),path.join(site,f));
  fs.writeFileSync(path.join(site,'feed.json'),JSON.stringify({today:'2026-12-02',items:[]}));
  if(withData){fs.mkdirSync(path.join(root,'data'));fs.copyFileSync(FIXTURE,path.join(root,N.FILE));}
  const w=console.warn,l=console.log;console.warn=console.log=()=>{};
  try{
   const numbers=N.write(site,{root,now:NOW});
   require('../../guide-pages').write(site,numbers);
   require('../../search-meta').write(site);
   require('../../structured-data').write(site);
   require('../../sitemap').write(site);
   require('../../seo-check').check(site);
  }finally{console.warn=w;console.log=l;}
  return site;
 };
 const plain=make(false),xml=fs.readFileSync(path.join(plain,'sitemap.xml'),'utf8');
 assert.ok(!fs.existsSync(path.join(plain,'numbers.html')));assert.doesNotMatch(xml,/numbers\.html/);
 assert.doesNotMatch(fs.readFileSync(path.join(plain,'about.html'),'utf8'),/numbers\.html/);
 assert.doesNotMatch(fs.readFileSync(path.join(plain,'how-to-play','mini.html'),'utf8'),/numbers\.html/);
 const full=make(true);
 assert.match(fs.readFileSync(path.join(full,'sitemap.xml'),'utf8'),/<loc>https:\/\/dailynoodle\.co\.uk\/numbers\.html<\/loc>/);
 // every link on the page resolves in the built site
 const html=fs.readFileSync(path.join(full,'numbers.html'),'utf8');
 for(const [,href] of main(html).matchAll(/href="([^"]+)"/g)){
  if(/^mailto:|^https:\/\//.test(href))continue;
  const file=href.split(/[?#]/)[0];
  if(/^reports\//.test(file))continue;   // a fact's puzzle: linked only when published (NUMBERS-04)
  assert.ok(fs.existsSync(path.join(full,file))||['puzzles.html','privacy.html'].includes(file)&&fs.existsSync(path.join(ROOT,file)),href);
 }
});

test('NUMBERS-09 ties read as ties: "level with" in the figures, and the opening names every puzzle that shares first place',()=>{
 const d=fixture(),nov=d.months[1].types;nov.sweep.median_secs=nov.path.median_secs;nov.doku.gold_pct=nov.sweep.gold_pct=2.8;
 const mo=N.model(d,{now:NOW}).months[0],figs=N.figures(mo).map(([v,l])=>v+' '+l);
 assert.ok(figs.includes('0:48 median Sweep solve, the quickest of the timed puzzles (level with Path)'),figs.join('\n'));
 assert.ok(figs.includes('3% of Doku finishes earned a gold star, the lowest rate (level with Sweep)'),figs.join('\n'));
 assert.equal(N.lead(mo),'In November 2026, Sweep and Path were the quickest Daily Noodle puzzles to solve, with a median of 0:48 each, and Doku the slowest, at 5:18.');
 // a month without every puzzle says how many it covers, rather than implying a cut
 assert.match(N.lead(N.model(fixture(),{now:NOW}).months[1]),/^In October 2026, of the eight Daily Noodle puzzles shown below, \w+ was the quickest to solve, with a median of \d+:\d\d, and \w+ the slowest, at \d+:\d\d\.$/);
});

test('NUMBERS-10 no counts in public: the page, its head and data block, About and the guide pages are the same whatever the play and player counts',t=>{
 // Alec, 8 Dec 2026: medians, gold-star rates and facts only. plays and players stay in the file for the minimums, and
 // change nothing a reader sees: built from the fixture, and again with every count changed, each page is identical.
 const gp=require('../../guide-pages');
 const build=data=>{
  const site=tmp(t),root=tmp(t);
  for(const f of ['index.html','about.html','how-to-play.html'])fs.copyFileSync(path.join(ROOT,f),path.join(site,f));
  fs.mkdirSync(path.join(root,'data'));fs.writeFileSync(path.join(root,N.FILE),JSON.stringify(data));
  const w=console.warn,l=console.log;console.warn=console.log=()=>{};
  try{const m=N.write(site,{root,now:NOW});assert.ok(m);gp.write(site,m);}finally{console.warn=w;console.log=l;}
  const pages={'numbers.html':0,'about.html':0};for(const type of Object.keys(TYPES))pages[gp.rel(type)]=0;
  for(const f of Object.keys(pages))pages[f]=fs.readFileSync(path.join(site,f),'utf8');
  return pages;
 };
 const a=fixture(),b=fixture();let k=0;
 for(const mo of b.months){
  for(const t of Object.values(mo.types)){t.plays+=1000+(k++)*37;t.players+=500+(k++)*13;}
  for(const f of mo.facts||[]){f.plays+=700+(k++);f.players+=300+(k++);}
 }
 assert.deepEqual(N.validate(b,{now:NOW}),[]);
 const one=build(a),two=build(b);
 for(const f of Object.keys(one)){
  assert.equal(two[f],one[f],f+' changes with the counts');
  // the only numbers of plays or players stated are the minimums ("no figure comes from fewer than 20 finished plays or 10 players")
  const said=text(one[f]).replace(new RegExp('fewer than ('+N.MIN+' finished plays|'+N.MIN_PLAYERS+' players)|or '+N.MIN_PLAYERS+' players','g'),'');
  assert.doesNotMatch(said,/\d[\d,]*\s+(finished\s+)?(plays|puzzles finished|finishes|players|solves)\b/i,f+' states a count');
 }
 assert.ok(one['numbers.html'].includes('<th scope="col">Median</th>')&&!one['numbers.html'].includes('<th scope="col">Finished</th>'));
 assert.ok(!N.dataset(N.model(a,{now:NOW})).variableMeasured.includes('Finished plays'));
});
