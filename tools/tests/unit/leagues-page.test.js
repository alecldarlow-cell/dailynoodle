'use strict';
// The leagues page, puzzle-leagues.html (28 Nov 2026, #184; SITE.md › Leagues page): daily puzzles with a family or
// friends league. A source page at the root, like about.html. Its facts are the live league rules, so these tests tie
// its wording to board.html, privacy.html and the board's own SQL (LEAGUES-03 runs the page's worked example).
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {PAGES,rel,page}=require('../../guide-pages');
const sd=require('../../structured-data');
const {check}=require('../../seo-check');
const {boardDb}=require('../board-db');
const ROOT=path.resolve(__dirname,'../../..'),FILE='puzzle-leagues.html',URL_='https://dailynoodle.co.uk/'+FILE;
const HTML=fs.readFileSync(path.join(ROOT,FILE),'utf8'),BOARD=fs.readFileSync(path.join(ROOT,'board.html'),'utf8');
const text=html=>html.replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ').replace(/ ([.,:;])/g,'$1').trim();
const main=HTML.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)[1];
const links=html=>Array.from(html.matchAll(/<a\b[^>]*href="([^"]+)"/g),m=>m[1]);

test('LEAGUES-01 one page, addressed to itself, answer first, in the site\'s house frame',()=>{
 assert.match(HTML,/^<!DOCTYPE html>\n<html lang="en" data-section="site">/);   // not counted as a puzzle reader, as About
 assert.equal((HTML.match(/<h1\b/g)||[]).length,1);
 assert.equal((HTML.match(/<title>/g)||[]).length,1);
 assert.ok(HTML.includes('<link rel="canonical" href="'+URL_+'">'));assert.ok(HTML.includes('<meta property="og:url" content="'+URL_+'">'));
 assert.doesNotMatch(HTML,/noindex|TODO|\[YOUR/);
 assert.equal((HTML.match(/<meta name="description" content="[^"]{50,200}">/g)||[]).length,1,'one description, a search snippet long');
 // the first paragraph answers the question: what a league is, free, private, for family or friends, in 35 words or fewer
 const lede=text(main.match(/<p class="lede">([\s\S]*?)<\/p>/)[1]);
 assert.ok(lede.split(' ').length<=35,lede);
 for(const must of ['Daily Noodle league','free','private','family or friends','same nine puzzles'])assert.ok(lede.includes(must),'lede says '+must);
 assert.ok(main.indexOf('class="lede"')<main.indexOf('<h2'),'the answer comes before any section');
 // no hash-only links, no pictures (so no real player's name can appear in one), nothing loaded from another site
 assert.doesNotMatch(HTML,/href="#/);
 assert.doesNotMatch(HTML,/<img\b|<svg\b(?![^>]*class="noodle")/,'no pictures beyond the masthead mark');
 for(const href of Array.from(HTML.matchAll(/<link\b[^>]*href="(https?:[^"]+)"/g),m=>m[1]))assert.match(href,/^https:\/\/(dailynoodle\.co\.uk|fonts\.googleapis\.com|fonts\.gstatic\.com)\b/,href);
 for(const src of Array.from(HTML.matchAll(/<script\b[^>]*src="([^"]+)"/g),m=>m[1]))assert.doesNotMatch(src,/^https?:/,'site scripts only: '+src);
 // the questions: an <h3> each with its answer straight after
 const qs=main.slice(main.indexOf('Common questions')).match(/<h3>[^<]+\?<\/h3>\n\s*<p>[^<]+<\/p>/g)||[];
 assert.equal(qs.length,5,'five common questions, each answered');
});

test('LEAGUES-02 what it tells people to tap is what Leagues shows, and every link leads somewhere real',()=>{
 // the buttons and screens the page names are board.html's own, matched in its markup (not its comments), so a change there shows up here
 const all=text(main);
 const UI={'Start a league':'data-go="start">Start a league</button>','Invite people':'Invite people</button>','Join with a code':'data-go="code">Join with a code</button>',
  'League settings':'<h2>League settings</h2>'};
 for(const [name,markup] of Object.entries(UI)){assert.ok(all.includes(name),'the page names '+name);assert.ok(BOARD.includes(markup),'board.html still has '+markup);}
 assert.ok(all.includes('No sign-up, just a nickname.')&&BOARD.includes('<p>See how your family or friends did on each day’s puzzles. No sign-up, just a nickname.</p>'));
 assert.ok(all.includes('8-letter code')&&BOARD.includes('Ask someone in the league for its link or 8-letter code.'));
 assert.ok(BOARD.includes('<h3>Invite</h3><p>Code <span class="code">'),'League settings shows the code');
 // the honours, as the Records page names them
 for(const h of ['Longest streak','Current streak','Daily wins','Weekly titles','Perfect days','Clean sweeps','Puzzles finished'])assert.ok(BOARD.includes(h),'board.html still has '+h);
 for(const h of ['longest and current streak','daily wins','weekly titles','perfect days','clean sweeps','puzzles finished'])assert.ok(all.includes(h),'the page names '+h);
 // Hide (players, not the owner, on that browser only), Report for anyone, Change nickname, and the owner's tools
 for(const s of ['if (!L.owner && others.length)','data-act="hide"','Hide takes a player off your boards in this browser only.','data-report="1">Report</a>','Report it to us</a>',
  'data-go="nick">Change nickname</button>','data-act="newcode">New join code</button>','data-act="close"','data-act="rename"'])assert.ok(BOARD.includes(s),'board.html still has '+s);
 // the iPhone advice is the board's own (each place keeps its own leagues; sign in with your email)
 assert.match(BOARD,/Safari, the home-screen app and links opened inside WhatsApp each keep their own/);
 assert.ok(all.includes('Safari, the home-screen app and links opened inside WhatsApp each keep their own leagues'));
 // Leagues opens on its own intro: never go=start, which would count as the finish sheet's league offer (SITE.md › League offer)
 const board=links(HTML).filter(h=>h.startsWith('board.html'));
 assert.ok(board.length>=2);for(const h of board)assert.equal(h,'board.html?from=leagues');
 assert.match(BOARD,/from: Q\.get\('from'\)/,'board.html takes from= as the board_open source');
 // the league rules it links are on the privacy page
 assert.ok(HTML.includes('href="privacy.html#league-rules"'));assert.match(fs.readFileSync(path.join(ROOT,'privacy.html'),'utf8'),/<h2 id="league-rules">/);
 // the nine, linked in the daily order, and every other link a page the site publishes
 assert.deepEqual(links(main).filter(h=>h.startsWith('how-to-play/')),Object.keys(PAGES).map(rel));
 for(const href of links(HTML).filter(h=>!/^(https?:|mailto:)/.test(h)&&!h.startsWith('how-to-play/')))
  assert.ok(fs.existsSync(path.join(ROOT,href.split(/[?#]/)[0])),href);
});

// The page's points rules and worked example, run through the real board migrations (tools/tests/board-db.js).
test('LEAGUES-03 the points rules and the worked example are what the league functions give',async t=>{
 const all=text(main);
 assert.ok(all.includes('Say four of you finish today’s Path. The quickest scores 3, the next 2, then 1, and the slowest none.'));
 assert.ok(all.includes('Each puzzle you finish earns a point for every player in the league you beat on it, including anyone who failed it or revealed the answer.'));
 assert.ok(all.includes('If nobody else played it, or everyone else who played it finished ahead of you, it scores nothing, and players who tie don’t beat each other.'));
 assert.ok(all.includes('The quickest time comes first. On Link the fewest mistakes come first, and on Tangle, Borders and Reckon the highest score; between two equal results the quicker time wins, except on Tangle, where the same score is a tie. Only your first go at each puzzle counts, even a fail or a reveal.'));
 const db=await boardDb({today:'2026-10-21'});t.after(()=>db.close());   // a Wednesday: its week is Mon 19 to Sun 25 Oct
 const q=async(sql,params=[])=>(await db.query(sql,params)).rows;
 const rpc=async(name,args)=>(await q(`select public.${name}(${args.map((_,i)=>'$'+(i+1)).join(',')}) as value`,args))[0].value;
 await db.exec('set role anon');
 const [a,b,c,d,e]=['a1','b2','c3','d4','e5'].map(s=>'00000000-0000-4000-8000-0000000000'+s);
 const {code}=await rpc('board_create',[a,'Family','Ada']);
 for(const [p,n] of [[b,'Bob'],[c,'Cy'],[d,'Di'],[e,'Ed']])await rpc('board_join',[p,code,n]);
 const day=async date=>(await rpc('board_overall',[a,code,date])).day.map(r=>[r.nick,r.points]);
 // the worked example: four finish Wednesday's Path; Ed doesn't play, and isn't counted for or against anyone
 const path21='reports/2026-10-21-logic-path-0050.html';
 for(const [p,s] of [[a,60],[b,80],[c,100],[d,120]])await rpc('board_submit',[p,path21,'solved',s,null,null]);
 assert.deepEqual(await day('2026-10-21'),[['Ada',3],['Bob',2],['Cy',1],['Di',0]]);
 // only the first go counts: a quicker second go changes nothing
 await rpc('board_submit',[d,path21,'solved',10,null,null]);
 assert.deepEqual(await day('2026-10-21'),[['Ada',3],['Bob',2],['Cy',1],['Di',0]]);
 // Tuesday's Mini: a tie beats nobody between the two, a fail and a reveal are each beaten by both finishers
 const mini20='reports/2026-10-20-crossword-mini-0100.html';
 await rpc('board_submit',[a,mini20,'solved',50,null,null]);await rpc('board_submit',[b,mini20,'solved',50,null,null]);
 await rpc('board_submit',[c,mini20,'failed',40,null,null]);await rpc('board_submit',[d,mini20,'revealed',30,null,null]);
 const tue=Object.fromEntries(await day('2026-10-20'));
 assert.deepEqual(tue,{Ada:2,Bob:2,Cy:0,Di:0});
 // Monday's Mini, finished by Ed alone: no points
 await rpc('board_submit',[e,'reports/2026-10-19-crossword-mini-0099.html','solved',70,null,null]);
 assert.deepEqual(await day('2026-10-19'),[['Ed',0]]);
 // the week adds the days up, Monday to Sunday
 const week=Object.fromEntries((await rpc('board_overall',[a,code,'2026-10-21'])).week.map(r=>[r.nick,r.points]));
 assert.deepEqual(week,{Ada:5,Bob:4,Cy:1,Di:0,Ed:0});
 // a second league in a later week: the last of the finishers still beats someone who failed, so scores a point, not nothing
 const db2=await boardDb({today:'2026-10-27'});t.after(()=>db2.close());
 const q2=async(sql,params=[])=>(await db2.query(sql,params)).rows;
 const rpc2=async(name,args)=>(await q2(`select public.${name}(${args.map((_,i)=>'$'+(i+1)).join(',')}) as value`,args))[0].value;
 await db2.exec('set role anon');
 const lg=(await rpc2('board_create',[a,'Friends','Ada'])).code;
 for(const [p,n] of [[b,'Bob'],[c,'Cy'],[d,'Di']])await rpc2('board_join',[p,lg,n]);
 const day2=async date=>Object.fromEntries((await rpc2('board_overall',[a,lg,date])).day.map(r=>[r.nick,r.points]));
 await rpc2('board_submit',[a,'reports/2026-10-26-logic-sweep-0080.html','solved',60,null,null]);await rpc2('board_submit',[b,'reports/2026-10-26-logic-sweep-0080.html','solved',90,null,null]);
 await rpc2('board_submit',[c,'reports/2026-10-26-logic-sweep-0080.html','failed',20,null,null]);
 assert.deepEqual(await day2('2026-10-26'),{Ada:2,Bob:1,Cy:0});
 // equal Borders scores: the quicker wins the point; equal Tangle scores: a tie, so neither does
 await rpc2('board_submit',[a,'reports/2026-10-27-geo-borders-0055.html','scored',40,800,null]);await rpc2('board_submit',[b,'reports/2026-10-27-geo-borders-0055.html','scored',70,800,null]);
 await rpc2('board_submit',[c,'reports/2026-10-27-word-tangle-0040.html','scored',90,25,null]);await rpc2('board_submit',[d,'reports/2026-10-27-word-tangle-0040.html','scored',90,25,null]);
 assert.deepEqual(await day2('2026-10-27'),{Ada:1,Bob:0,Cy:0,Di:0});
 // each puzzle's own board: Link by fewest mistakes before time, Borders by highest score
 const link='reports/2026-10-21-word-link-0060.html',borders='reports/2026-10-21-geo-borders-0050.html';
 await rpc('board_submit',[a,link,'solved',40,null,2]);await rpc('board_submit',[b,link,'solved',90,null,0]);
 await rpc('board_submit',[a,borders,'scored',30,200,null]);await rpc('board_submit',[b,borders,'scored',90,300,null]);
 const order=async type=>(await rpc('board_day',[a,code,type,'2026-10-21'])).ranked.map(r=>r.nick);
 assert.deepEqual(await order('link'),['Bob','Ada']);assert.deepEqual(await order('borders'),['Bob','Ada']);
 assert.deepEqual(await order('path'),['Ada','Bob','Cy','Di'],'the quickest time first');
 // a league's boards are its players' only
 await assert.rejects(()=>rpc('board_overall',['00000000-0000-4000-8000-0000000000ff',code,'2026-10-21']),/not_member/);
});

test('LEAGUES-04 About and every type page link to it, and it is in the sitemap and the SEO gate, with its structured data',t=>{
 const about=fs.readFileSync(path.join(ROOT,'about.html'),'utf8');
 assert.equal(about.split('href="'+FILE+'"').length-1,1,'About links to it once');
 const guide=fs.readFileSync(path.join(ROOT,'how-to-play.html'),'utf8');
 for(const type of Object.keys(PAGES)){const foot=page(guide,type).match(/<footer class="foot">[\s\S]*?<\/footer>/)[0];assert.ok(foot.includes('<a href="'+FILE+'">Leagues for family and friends</a>'),type);}
 assert.ok(require('../../sitemap').PAGES.includes(FILE));assert.ok(sd.SELF.includes(FILE));
 // a built site with the page: listed once, and the gate accepts it with its structured data and refuses it without
 const site=fs.mkdtempSync(path.join(os.tmpdir(),'leagues-'));t.after(()=>fs.rmSync(site,{recursive:true,force:true}));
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
 assert.throws(()=>check(site),/missing structured data puzzle-leagues\.html/);
 fs.rmSync(p);require('../../sitemap').write(site);
 assert.doesNotMatch(fs.readFileSync(path.join(site,'sitemap.xml'),'utf8'),/puzzle-leagues/,'no page, no listing');
 assert.equal(check(site),2);
});

test('LEAGUES-05 its structured data is a WebPage read from the page itself',()=>{
 const data=sd.selfPage(FILE,HTML);
 assert.equal(data['@type'],'WebPage');assert.equal(data.url,URL_);assert.equal(data['@id'],URL_+'#page');assert.equal(data.inLanguage,'en-GB');
 assert.equal(data.name,'Daily puzzles with your family or friends');assert.equal(data.name,text(HTML.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/)[1]));
 assert.equal(data.description,HTML.match(/<meta name="description" content="([^"]*)"/)[1]);
 assert.deepEqual(data.about,{'@id':'https://dailynoodle.co.uk/#org'});assert.equal(data.publisher['@id'],'https://dailynoodle.co.uk/#org');
 // a second run replaces the block rather than adding one
 const once=sd.updateHtml(HTML,data),twice=sd.updateHtml(once,sd.selfPage(FILE,once));
 assert.equal(once,twice);assert.equal((twice.match(/application\/ld\+json/g)||[]).length,1);
 // a page with no description gets none, never an invented one
 assert.equal(sd.selfPage(FILE,HTML.replace(/<meta name="description"[^>]*>/,'')).description,undefined);
});
