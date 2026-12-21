'use strict';
// LAB-PANEL-WEB: "From the Lab" on Puzzles and the tidied Lab page (17 Nov 2026, Alec: the app's
// Today panel on the website; the Lab was swamped with every past day of the trials).
const {test,expect,goto}=require('./support');
const feed=require('../../../feed.json');
// 20 Dec 2026: Tumbler went daily (its pages lost the badge) and Tilt was retired from 21 Dec, so these
// read the Lab as it stood on 20 Dec 2026, Tilt's last day: the running trials were Tilt and Cryptic.
const DAY='2026-12-20';
const lab=type=>(feed.items||[]).filter(it=>it.type===type&&/in development/i.test(it.badge||'')&&it.date<=DAY).sort((a,b)=>a.date<b.date?1:-1);
const tilt=lab('tilt')[0],cryptic=lab('cryptic')[0],redact=lab('redact')[0];
async function on(phone,file,saves){
 await phone.p.clock.setSystemTime(new Date(DAY+'T12:00:00Z'));
 if(saves)await phone.ctx.addInitScript(s=>{for(const k in s)try{localStorage.setItem(k,JSON.stringify(s[k]));}catch(e){}},saves);
 await goto(phone,file);
}

test('LAB-PANEL-WEB-01: GIVEN no Lab plays WHEN Puzzles opens THEN From the Lab sits under the day\'s set with the running trials, each Try it',async({phone})=>{
 expect(tilt&&cryptic,'a Tilt and a Cryptic by '+DAY).toBeTruthy();
 expect(tilt.date).toBe(DAY);
 await on(phone,'puzzles.html');
 const panel=phone.p.locator('#labpanel');
 await expect(panel).toBeVisible();
 await expect(panel.locator('h2')).toHaveText('From the Lab');
 await expect(panel).toContainText('your votes help decide which become permanent dailies');
 await expect(panel).not.toContainText('RATED');
 const rows=panel.locator('a.lp-row');
 await expect(rows).toHaveCount(2);
 expect(await rows.evaluateAll(a=>a.map(x=>x.dataset.type))).toEqual(['tilt','cryptic']);
 expect(await rows.evaluateAll(a=>a.map(x=>x.getAttribute('href')))).toEqual([tilt.path,cryptic.path]);
 await expect(panel.locator('.lp-call')).toHaveText(['Try it','Try it']);
 // the panel follows the feed, and the feed's cards are still only the dailies (Tumbler among them from 21 Dec)
 expect(await phone.p.evaluate(()=>document.getElementById('feed').nextElementSibling.id)).toBe('labpanel');
 await expect(phone.p.locator('#feed a.card[href*="logic-tilt"]:visible')).toHaveCount(0);
 await expect(phone.p.locator('#labpanel a.lp-row[data-type="tumbler"]')).toHaveCount(0);
 expect(phone.errors).toEqual([]);
});

test('LAB-PANEL-WEB-02: GIVEN Tilt finished and voted, Cryptic started WHEN Puzzles opens THEN the rows read Done and Continue; finished but not voted reads Rate it; a search hides the panel',async({phone})=>{
 await on(phone,'puzzles.html',{
  'digi-tilt-v1':{done:{[tilt.id]:{t:'0:42',s:42,n:14,d:DAY}}},
  'digi-cryptic-v1':{done:{},cur:{id:cryptic.id,g:'',h:0,s:5}},
  'noodle-lab-votes-v1':{tilt:{v:'yes',at:'2026-12-10T09:00:00Z'}}
 });
 const panel=phone.p.locator('#labpanel');
 await expect(panel.locator('.lp-call')).toHaveText(['✓ Done','Continue']);
 await expect(panel.locator('.lp-call.done')).toHaveCount(1);
 await expect(panel.locator('.lp-chev')).toHaveCount(1);
 await phone.p.evaluate(()=>{const q=document.getElementById('q');q.value='doku';q.dispatchEvent(new Event('input',{bubbles:true}));});
 await expect(panel).toBeHidden();
 expect(phone.errors).toEqual([]);
});

test('LAB-PANEL-WEB-02b: GIVEN Tilt finished with no vote WHEN Puzzles opens THEN its row asks Rate it',async({phone})=>{
 await on(phone,'puzzles.html',{'digi-tilt-v1':{done:{[tilt.id]:{t:'0:42',s:42,n:14,d:DAY}}}});
 await expect(phone.p.locator('#labpanel .lp-call')).toHaveText(['Rate it','Try it']);
 expect(phone.errors).toEqual([]);
});

test('LAB-PANEL-WEB-03: GIVEN weeks of trial puzzles WHEN the Lab page opens THEN today\'s trials lead and the older trial days are hidden but still in the page',async({phone})=>{
 await on(phone,'lab.html');
 const shown=phone.p.locator('#feed > li:not([hidden]) a.card');
 expect((await shown.evaluateAll(a=>a.map(x=>x.getAttribute('href')))).slice(0,2)).toEqual([tilt.path,cryptic.path]);
 const trialShown=await shown.evaluateAll(a=>a.filter(x=>/-(logic-tilt|word-redact|word-cryptic)-/.test(x.getAttribute('href'))).length);
 expect(trialShown).toBe(2);
 const older=lab('tilt')[1];
 await expect(phone.p.locator('#feed > li[hidden] a.card[href="'+older.path+'"]')).toHaveCount(1);
 // Tumbler is a daily from 21 Dec 2026: none of its cards is on the Lab page
 await expect(phone.p.locator('#feed a.card[href*="word-tumbler"]')).toHaveCount(0);
 // (until 22 Nov 2026 a game in development showed here too; games left the Lab with Games, games.dailynoodle.co.uk)
 await expect(phone.p.locator('#labpanel')).toHaveCount(0);
 // the count is what shows, not every trial day in the page
 const n=await phone.p.locator('#feed > li:not([hidden])').count();
 await expect(phone.p.locator('#count')).toHaveText(n+' items');
 expect(phone.errors).toEqual([]);
});

test('LAB-PANEL-WEB-04: GIVEN Redact retired on 21 Nov 2026 WHEN Puzzles opens that day THEN Redact is gone though its last puzzle was yesterday\'s',async({phone})=>{
 const D2='2026-11-21';
 const last=(feed.items||[]).filter(it=>it.type==='redact'&&/in development/i.test(it.badge||'')&&it.date<=D2).sort((a,b)=>a.date<b.date?1:-1)[0];
 expect(last.date).toBe('2026-11-20');
 await phone.p.clock.setSystemTime(new Date(D2+'T12:00:00Z'));
 await goto(phone,'puzzles.html');
 await expect(phone.p.locator('#labpanel a.lp-row[data-type="redact"]')).toHaveCount(0);
 expect(phone.errors).toEqual([]);
});

// 21 Dec 2026: Prism, Queue and Rule start their trials the day Tilt retires (#303/#306). The expected rows come
// from feed.json, as LAB-PANEL-WEB-01's do, because a PR is tested with the committed feed and a release with the
// one it rebuilds: a trial runs on D3 when the feed has a Lab puzzle of it dated D3 or the day before.
test('LAB-PANEL-WEB-05: GIVEN Tilt retired on 21 Dec 2026 WHEN Puzzles opens that day THEN Cryptic and the day\'s other trials run, and Tilt doesn\'t, though its last puzzle was yesterday\'s',async({phone})=>{
 const D3='2026-12-21',D2='2026-12-20';
 const runs=['cryptic','prism','queue','rule'].filter(t=>(feed.items||[]).some(it=>it.type===t&&/in development/i.test(it.badge||'')&&(it.date===D3||it.date===D2)));
 expect(runs[0]).toBe('cryptic');
 expect(lab('tilt')[0].date).toBe(D2);
 await phone.p.clock.setSystemTime(new Date(D3+'T12:00:00Z'));
 await goto(phone,'puzzles.html');
 const rows=phone.p.locator('#labpanel a.lp-row');
 await expect(rows).toHaveCount(runs.length);
 expect(await rows.evaluateAll(a=>a.map(x=>x.dataset.type))).toEqual(runs);
 await expect(phone.p.locator('#labpanel a.lp-row[data-type="tilt"]')).toHaveCount(0);
 expect(phone.errors).toEqual([]);
});
