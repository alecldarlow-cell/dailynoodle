'use strict';
// feed-today.json, the front pages' first screen (tools/feed-today.js, #150, 4 Dec 2026).
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {frontFeed}=require('../../feed-today'),{daySet}=require('../../card-renderer'),{dayBefore}=require('../../../dn-core');
const ROOT=path.join(__dirname,'../../..');
const P=(type,date,extra={})=>({path:'reports/'+date+'-'+type+'.html',kind:'puzzle',type,headline:type+' '+date,standfirst:'',date,updated:'',mask:'',...extra});
const LAB={badge:'In development'};

test('FEED-TODAY-01: GIVEN a feed of many days WHEN cut down THEN it keeps the newest daily day and the day before, in feed order, items unchanged',()=>{
 const items=[P('mini','2026-12-04'),P('tilt','2026-12-04',LAB),P('mini','2026-12-03'),P('cryptic','2026-12-03',LAB),P('mini','2026-12-02'),P('doku','2026-11-01')];
 const out=frontFeed({built:'b',today:'2026-12-04',timezone:'Europe/London',count:items.length,items});
 assert.equal(out.day,'2026-12-04');assert.equal(out.from,'2026-12-03');
 assert.deepEqual(out.items,items.slice(0,4));assert.equal(out.count,4);
 assert.equal(out.built,'b');assert.equal(out.today,'2026-12-04');assert.equal(out.timezone,'Europe/London');
 for(const it of out.items)assert.equal(it,items[items.indexOf(it)],'the same item objects, not copies with fields dropped');
});

test('FEED-TODAY-02: GIVEN the day\'s dailies are not out yet but a Lab trial is WHEN cut down THEN the day is the last day of dailies, so the page still has a full set',()=>{
 const items=[P('tilt','2026-12-05',LAB),P('mini','2026-12-04'),P('doku','2026-12-04'),P('mini','2026-12-03'),P('mini','2026-12-01')];
 const out=frontFeed({today:'2026-12-05',items});
 assert.equal(out.day,'2026-12-04');assert.equal(out.from,'2026-12-03');
 assert.deepEqual(out.items.map(it=>it.path),items.slice(0,4).map(it=>it.path));
});

test('FEED-TODAY-03: GIVEN a preview feed with forward-dated cards (FEED_INCLUDE_FUTURE) WHEN cut down THEN the day is still today\'s, never a future one',()=>{
 const items=[P('mini','2026-12-09'),P('mini','2026-12-04'),P('mini','2026-12-03')];
 const out=frontFeed({today:'2026-12-04',items});
 assert.equal(out.day,'2026-12-04');
 assert.ok(out.items.some(it=>it.date==='2026-12-04'));
});

test('FEED-TODAY-04: GIVEN an empty or broken feed WHEN cut down THEN there is no day and no items, so front.js falls back to feed.json',()=>{
 for(const feed of [{today:'2026-12-04',items:[]},{today:'2026-12-04'},{today:'2026-12-04',items:[P('tilt','2026-12-04',LAB),{path:'x',kind:'puzzle',date:'soon'}]}]){
  const out=frontFeed(feed);assert.equal(out.day,'');assert.equal(out.from,'');assert.deepEqual(out.items,[]);assert.equal(out.count,0);
 }
});

test('FEED-TODAY-05: GIVEN the committed feed.json WHEN cut down THEN it gives the committed feed-today.json, and the day\'s set it implies is the full feed\'s',()=>{
 const feed=JSON.parse(fs.readFileSync(path.join(ROOT,'feed.json'),'utf8'));
 const lite=JSON.parse(fs.readFileSync(path.join(ROOT,'feed-today.json'),'utf8'));
 assert.deepEqual(lite,frontFeed(feed),'feed-today.json is written with feed.json (tools/build-feed.js) and committed with it (tools/release.js)');
 assert.ok(fs.statSync(path.join(ROOT,'feed-today.json')).size<60*1024,'small: about two days of cards');
 // the page's day's set and Lab rows come out the same from either file, today and tomorrow (before the nightly build)
 const dailies=f=>f.items.filter(it=>it.kind==='puzzle'&&!/in development/i.test(it.badge||''));
 for(const day of [lite.day,next(lite.day)]){
  const a=daySet(dailies(feed),day),b=daySet(dailies(lite),day);
  assert.equal(b.day,a.day);assert.deepEqual(b.items.filter(it=>it.date===b.day),a.items.filter(it=>it.date===a.day));
  const lab=f=>f.items.filter(it=>/in development/i.test(it.badge||'')&&it.date<=day&&(it.date===day||it.date===dayBefore(day))).map(it=>it.path).sort();
  assert.deepEqual(lab(lite),lab(feed),'From the Lab has the same trials to choose from on '+day);
 }
});
function next(day){const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+1);return d.toISOString().slice(0,10);}

test('FEED-TODAY-06: GIVEN build-feed.js and release.js WHEN they run THEN feed-today.json is written beside feed.json and committed with it',()=>{
 assert.match(fs.readFileSync(path.join(ROOT,'tools/build-feed.js'),'utf8'),/require\('\.\/feed-today'\)\.frontFeed\(feed\)[\s\S]*'feed-today\.json'/);
 assert.match(fs.readFileSync(path.join(ROOT,'tools/release.js'),'utf8'),/git\(\['add','feed\.json','feed-today\.json','puzzles-today\.json','reports'\]\)/);
 assert.match(fs.readFileSync(path.join(ROOT,'sw.js'),'utf8'),/'\/feed\.json', '\/feed-today\.json'/,'the service worker keeps both for offline');
});
