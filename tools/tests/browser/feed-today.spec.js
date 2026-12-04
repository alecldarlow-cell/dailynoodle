'use strict';
// FEED-TODAY: the Puzzles front page reads feed-today.json, not the whole feed.json (#150, 4 Dec 2026, Alec's go-ahead;
// SITE.md › Sections › A lighter first screen). feed.json is fetched only for a search, the Lab page, or as the fallback.
const fs=require('node:fs'),path=require('node:path');
const {test,expect,H,goto}=require('./support');
const lite=JSON.parse(fs.readFileSync(path.join(H.REPO,'feed-today.json'),'utf8'));
const full=JSON.parse(fs.readFileSync(path.join(H.REPO,'feed.json'),'utf8'));
const {daySet}=require('../../card-renderer');
const dailies=f=>f.items.filter(it=>it.kind==='puzzle'&&!/in development/i.test(it.badge||''));
function watch(phone){const got=[];phone.p.on('request',r=>{const u=new URL(r.url());if(/^\/feed(-today)?\.json$/.test(u.pathname))got.push(u.pathname.slice(1));});return got;}
async function on(phone,file,day){await phone.p.clock.setSystemTime(new Date(day+'T12:00:00Z'));await goto(phone,file);}
const shown=phone=>phone.p.locator('#feed > li:not([hidden]) a.card').evaluateAll(a=>a.map(x=>x.getAttribute('href')));

for(const page of ['puzzles.html','index.html'])
test('FEED-TODAY-WEB-01: GIVEN the phone is on feed-today.json\'s day WHEN '+page+' opens THEN it reads only feed-today.json and shows the day\'s set and From the Lab',async({phone})=>{
 const got=watch(phone);
 await on(phone,page,lite.day);
 expect(got).toEqual(['feed-today.json']);
 const want=daySet(dailies(full),lite.day),set=want.items.filter(it=>it.date===want.day).map(it=>it.path);
 expect(set.length).toBeGreaterThanOrEqual(9);
 expect(await shown(phone)).toEqual(set);
 await expect(phone.p.locator('#count')).toHaveText(set.length+' puzzles');
 await expect(phone.p.locator('#labpanel a.lp-row')).not.toHaveCount(0);
 expect(phone.errors).toEqual([]);expect(phone.missing).toEqual([]);
});

test('FEED-TODAY-WEB-02: GIVEN the phone\'s London day is before feed-today.json\'s (a wrong or test clock) WHEN Puzzles opens THEN it falls back to feed.json and shows that day\'s set',async({phone})=>{
 const got=watch(phone),day='2026-11-17';
 expect(day<lite.day).toBe(true);
 await on(phone,'puzzles.html',day);
 expect(got).toEqual(['feed-today.json','feed.json']);
 const want=daySet(dailies(full),day);
 expect(await shown(phone)).toEqual(want.items.filter(it=>it.date===want.day).map(it=>it.path));
 expect(phone.errors).toEqual([]);
});

test('FEED-TODAY-WEB-03: GIVEN feed-today.json can\'t be read WHEN Puzzles opens THEN it falls back to feed.json',async({phone})=>{
 const got=watch(phone);
 await phone.ctx.route('**/feed-today.json',r=>r.fulfill({status:404,body:'not found'}));
 await on(phone,'puzzles.html',lite.day);
 expect(got).toEqual(['feed-today.json','feed.json']);
 expect((await shown(phone)).length).toBeGreaterThanOrEqual(9);
 expect(phone.errors).toEqual([]);
});

test('FEED-TODAY-WEB-04: GIVEN Puzzles on feed-today.json WHEN a search is typed THEN feed.json is fetched once and older puzzles match',async({phone})=>{
 const got=watch(phone);
 await on(phone,'puzzles.html',lite.day);
 const older=dailies(full).find(it=>it.type==='doku'&&it.date<lite.from);
 const search=async q=>{await phone.p.evaluate(q=>{const el=document.getElementById('q');el.value=q;el.dispatchEvent(new Event('input',{bubbles:true}));},q);await H.wait(phone.p,400);};
 await search('doku');
 await expect(phone.p.locator('#feed a.card[href="'+older.path+'"]')).toHaveCount(1);
 await search('doku 1');
 expect(got).toEqual(['feed-today.json','feed.json']);
 expect(phone.errors).toEqual([]);
});

test('FEED-TODAY-WEB-05: GIVEN the Lab page, which lists every trial day WHEN it opens THEN it reads feed.json, not feed-today.json',async({phone})=>{
 const got=watch(phone);
 await on(phone,'lab.html',lite.day);
 expect(got).toEqual(['feed.json']);
 expect(phone.errors).toEqual([]);
});

test('FEED-TODAY-WEB-06: GIVEN no signal WHEN Puzzles opens THEN it offers Try again, and back online it loads feed-today.json',async({phone})=>{
 let offline=true;const got=watch(phone);
 await phone.ctx.route(/\/feed(-today)?\.json$/,r=>offline?r.abort():r.fallback());
 await on(phone,'puzzles.html',lite.day);
 await expect(phone.p.getByRole('button',{name:'Try again'})).toBeVisible();
 offline=false;got.length=0;
 await phone.p.evaluate(()=>dispatchEvent(new Event('online')));await H.wait(phone.p,600);
 expect(got).toEqual(['feed-today.json']);
 expect((await shown(phone)).length).toBeGreaterThanOrEqual(9);
 expect(phone.errors).toEqual([]);
});
