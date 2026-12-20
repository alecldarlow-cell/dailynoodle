'use strict';
// JSON-LD written into the built site's <head>; tools/structured-data.js (SITE.md › Structured data).
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {entries,updateHtml,write,serialise}=require('../../structured-data');
const FEED={today:'2026-11-10',items:[
 {kind:'puzzle',type:'tally',topic:'Logic',headline:'Tally 15',date:'2026-11-10',path:'reports/tally.html'},
 {kind:'puzzle',type:'mini',topic:'Crossword',headline:'Mini 121',date:'2026-11-09',path:'reports/mini-old.html'},
 {kind:'puzzle',type:'mini',topic:'Crossword',headline:'Mini 122',date:'2026-11-10',path:'reports/mini.html'},
 {kind:'puzzle',type:'mini',topic:'Crossword',headline:'Mini 123',date:'2026-11-11',path:'reports/mini-future.html'},
 {kind:'puzzle',type:'tilt',topic:'Logic',headline:'Tilt 3',date:'2026-11-10',path:'reports/tilt.html',badge:'In development'},
 {kind:'game',topic:'Arcade',headline:'Paper Planes',standfirst:'Fold, throw, glide.',date:'2026-10-30',updated:'2026-11-02',path:'reports/planes.html'},
 {kind:'report',topic:'Economy',headline:'Rents </script> & "wages"',standfirst:'What the figures show.',date:'2026-11-08',updated:'',path:'reports/news.html'}
]};
const block=html=>JSON.parse(html.match(/<script type="application\/ld\+json" data-dn="ld">([\s\S]*?)<\/script>/)[1]);
test('STRUCT-01 every released page is described once; held and Lab pages never are',()=>{
 const map=new Map(entries(FEED));
assert.deepEqual([...map.keys()],['index.html','puzzles.html','reports/tally.html','reports/mini-old.html','reports/mini.html','reports/planes.html','reports/news.html']);
 // puzzles only (22 Nov 2026): "/" and its alternate puzzles.html carry the site and today's puzzles, then the app (#178)
 assert.deepEqual(map.get('index.html')['@graph'].map(n=>n['@type']),['WebSite','Organization','ItemList','MobileApplication']);
 assert.deepEqual(map.get('puzzles.html'),map.get('index.html'));
 const today=map.get('index.html')['@graph'][2];
 assert.equal(today.url,'https://dailynoodle.co.uk/');
 assert.deepEqual(today.itemListElement.map(e=>e.name),['Mini 122','Tally 15'],'the daily order, whatever the feed order');
 assert.match(map.get('index.html')['@graph'][0].description,/^Ten free daily puzzles/);   // the count follows search-meta TYPES (Tumbler the tenth from 21 Dec 2026)
 assert.deepEqual(map.get('index.html')['@graph'][1].founder,{'@type':'Person',name:'Alec'},'the maker named on About (28 Nov 2026)');
});
test('STRUCT-02 a puzzle is a free Game with its type and rules line; a game and a news piece keep their own words',()=>{
 const map=new Map(entries(FEED)),tally=map.get('reports/tally.html'),planes=map.get('reports/planes.html'),news=map.get('reports/news.html');
 assert.equal(tally['@type'],'Game');assert.equal(tally.name,'Tally 15');assert.equal(tally.alternateName,'Daily Number Logic Puzzle');
 assert.equal(tally.datePublished,'2026-11-10');assert.equal(tally.isAccessibleForFree,true);assert.match(tally.description,/cage/);
 assert.equal(planes['@type'],'VideoGame');assert.equal(planes.description,'Fold, throw, glide.');assert.equal(planes.dateModified,'2026-11-02');
 assert.equal(news['@type'],'NewsArticle');assert.equal(news.headline,'Rents </script> & "wages"');
 assert.equal(news.dateModified,'2026-11-08','an unrevised piece is modified on its publication day');
 assert.equal(news.mainEntityOfPage,'https://dailynoodle.co.uk/reports/news.html');
});
test('STRUCT-03 the block goes in the head only, cannot be closed by a headline, and a second run changes nothing',()=>{
 const html='<html><head><title>T</title>\n</head><body><p>Play</p></body></html>',data=new Map(entries(FEED)).get('reports/news.html');
 const once=updateHtml(html,data),twice=updateHtml(once,data);
 assert.equal(once,twice);assert.equal((once.match(/application\/ld\+json/g)||[]).length,1);
 assert.equal(once.slice(once.indexOf('</head>')),html.slice(html.indexOf('</head>')),'body unchanged');
 assert.ok(!serialise(data).includes('<'));assert.equal(block(once).headline,'Rents </script> & "wages"');
 assert.throws(()=>updateHtml('<body></body>',data),/no head/);
});
test('STRUCT-04 write() describes the pages that exist and skips the ones that are missing',t=>{
 const site=fs.mkdtempSync(path.join(os.tmpdir(),'ld-'));t.after(()=>fs.rmSync(site,{recursive:true,force:true}));
 fs.mkdirSync(path.join(site,'reports'));fs.writeFileSync(path.join(site,'feed.json'),JSON.stringify(FEED));
 for(const f of ['index.html','puzzles.html','reports/tally.html','reports/mini-future.html','reports/tilt.html'])fs.writeFileSync(path.join(site,f),'<html><head><title>x</title></head><body></body></html>');
 assert.equal(write(site),3);
 assert.equal(block(fs.readFileSync(path.join(site,'reports/tally.html'),'utf8')).url,'https://dailynoodle.co.uk/reports/tally.html');
 for(const f of ['reports/mini-future.html','reports/tilt.html'])assert.doesNotMatch(fs.readFileSync(path.join(site,f),'utf8'),/ld\+json/);
});
// #178: tie the site to its Play listing and repo, and set it apart from Daily Noodles restaurants.
test('STRUCT-05 the organisation names its Play listing and repo, and Home describes the free Android app',()=>{
 const PLAY='https://play.google.com/store/apps/details?id=uk.co.dailynoodle.app',REPO='https://github.com/alecldarlow-cell/dailynoodle';
 const map=new Map(entries(FEED)),graph=map.get('index.html')['@graph'],[site,org]=graph;
 for(const node of [site,org])assert.deepEqual(node.alternateName,['Daily Noodle','Daily Noodle puzzles'],node['@type']);
 assert.deepEqual(org.sameAs,[PLAY,REPO]);
 const apps=graph.filter(n=>n['@type']==='MobileApplication');
 assert.equal(apps.length,1);
 assert.deepEqual(apps[0],{'@type':'MobileApplication','@id':'https://dailynoodle.co.uk/#app',name:'Daily Noodle',url:PLAY,description:"The Daily Noodle's free daily puzzles, on Android.",
  operatingSystem:'Android',applicationCategory:'GameApplication',inLanguage:'en-GB',offers:{'@type':'Offer',price:'0',priceCurrency:'GBP'},publisher:{'@id':'https://dailynoodle.co.uk/#org'}});
 // with no puzzles out yet today, Home still names the site, its maker and the app
 assert.deepEqual(entries({today:'2026-11-12',items:[]})[0][1]['@graph'].map(n=>n['@type']),['WebSite','Organization','MobileApplication']);
 // a puzzle's publisher is the same organisation, links and all; the app is described on Home only
 const tally=map.get('reports/tally.html');
 assert.deepEqual(tally.publisher.sameAs,[PLAY,REPO]);assert.equal(tally.publisher['@id'],org['@id']);
 for(const [file,data] of map)if(file!=='index.html'&&file!=='puzzles.html')assert.doesNotMatch(JSON.stringify(data),/MobileApplication/,file);
 // the written block can't be closed early by anything in it, and reads back as the same data
 const home=map.get('index.html'),html=updateHtml('<html><head><title>T</title></head><body></body></html>',home);
 assert.ok(!serialise(home).includes('<'));assert.deepEqual(block(html),home);
});
