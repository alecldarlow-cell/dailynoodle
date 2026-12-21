'use strict';
// ADMIN-LAB-WEB: the admin Lab tab (27 Nov 2026 rebuild; read-out from 17 Nov), on stubbed admin_lab and admin_ops.
const {test,expect,goto}=require('./support');
const F=require('./admin-fixtures');
async function at(phone){await phone.p.clock.setSystemTime(new Date('2026-11-27T17:40:00Z'));}

test('ADMIN-LAB-WEB-01: GIVEN the running trials WHEN the Lab tab opens THEN each gets a verdict against the bar, vote pace and the call for the review; promoted and retired trials are listed apart',async({phone})=>{
 await F.auth(phone);await F.publishing(phone);await at(phone);await goto(phone,'admin.html#lab');
 const p=phone.p;
 await expect(p.locator('#labHead')).toContainText('Decision due Sun 29 Nov');
 await expect(p.locator('#labHead')).toContainText('Votes have stalled');
 await expect(p.locator('.trial')).toHaveCount(2);
 await expect(p.locator('.trial[data-type="tumbler"]')).toHaveCount(0);   // a daily from 21 Dec 2026
 await expect(p.locator('.trial[data-type="tilt"] .vp')).toHaveText('Liked, fewer return');
 await expect(p.locator('.trial[data-type="cryptic"] .vp')).toHaveText('Too early');
 await expect(p.locator('.trial[data-type="tilt"]')).toContainText('6 short of 20 · 2 in 7 days');
 await expect(p.locator('.trial[data-type="cryptic"]')).toContainText('Extend: too early to call');
 await expect(p.locator('#labRetired')).toContainText('Promoted to a daily: Tumbler (21 Dec');
 await expect(p.locator('#labRetired')).toContainText('Retired: Redact');
 // the 17 Nov read-out is kept under Trial detail
 await p.locator('#labStats summary').click();
 await expect(p.locator('#labRead [data-type="tilt"]')).toContainText('79% Yes from 14 voters');
 await expect(p.locator('#tLab')).toContainText('58% · 6 on 3+ days');
 expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await p.screenshot({path:'test-results/admin-lab-phone.png',fullPage:true});
 expect(phone.errors).toEqual([]);
});

test('ADMIN-LAB-WEB-02: GIVEN admin_lab from before the read-out migration WHEN the tab opens THEN the votes still read and it says coming back needs the migration',async({phone})=>{
 const old=F.labRow('tilt',{players:4,starters:4,finishers:4,starts:4,pct_abandoned:0,yes:1,no:0,pct_yes:100,app:{yes:1,no:0}});
 ['pct_finished','trial_days','returners','regulars','pct_returned','avg_days'].forEach(k=>delete old[k]);
 await F.auth(phone,{admin_lab:{data:{types:[old]}}});await F.publishing(phone);await at(phone);await goto(phone,'admin.html#lab');
 await phone.p.locator('#labStats summary').click();
 await expect(phone.p.locator('#labRead')).toContainText('Too early to call');
 await expect(phone.p.locator('#labRead')).toContainText('apply migration lab_readout');
 expect(phone.errors).toEqual([]);
});

test('ADMIN-LAB-WEB-03: GIVEN trials that start today (Prism, Queue, Rule on 21 Dec 2026) WHEN the Lab tab opens THEN each is named with "first figures tomorrow", no day-before figures show, and the call names them once',async({phone})=>{
 const real=JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname,'../../../admin-targets.json'),'utf8'));
 real.lab.trials={cryptic:{from:'2026-11-21',review:'2027-01-17'},prism:{from:'2026-12-21',review:'2027-01-19'},queue:{from:'2026-12-21',review:'2027-01-19'},rule:{from:'2026-12-21',review:'2027-01-19'},tumbler:{from:'2026-11-15',review:'2026-11-29',promoted:'2026-12-21'}};
 await phone.ctx.route('**/admin-targets.json',r=>r.fulfill({json:real}));
 const one=t=>F.labRow(t,{players:1,starters:1,trial_days:1,pct_returned:0,pct_finished:0});
 await F.auth(phone,{keepTargets:true,admin_lab:{data:{types:[F.labRow('cryptic',{players:25,starters:25,finishers:18,pct_finished:72,median_solve_secs:40,yes:9,no:2,pct_yes:82,trial_days:30,returners:13,pct_returned:52}),one('prism'),one('queue'),one('rule')]}}});
 await F.publishing(phone);await phone.p.clock.setSystemTime(new Date('2026-12-21T18:06:00Z'));await goto(phone,'admin.html#lab');
 const p=phone.p;
 await expect(p.locator('.trial')).toHaveCount(4);
 for(const [t,n] of [['prism','Prism'],['queue','Queue'],['rule','Rule']]){
  await expect(p.locator('.trial[data-type="'+t+'"] h2')).toHaveText(n);
  await expect(p.locator('.trial[data-type="'+t+'"]')).toContainText('first figures tomorrow');
  await expect(p.locator('.trial[data-type="'+t+'"]')).not.toContainText('players');
 }
 await expect(p.locator('.trial[data-type="tumbler"]')).toHaveCount(0);
 await expect(p.locator('#labCall')).toContainText('Prism, Queue and Rule need their full trial, to 19 Jan.');
 await expect(p.locator('#labCall')).not.toContainText('needs its full trial');
 // only Cryptic's window is read: a trial that starts today isn't asked for the day before it
 expect((await p.evaluate(()=>window.__rpc)).filter(n=>n==='admin_lab').length).toBe(1);
 await p.screenshot({path:'test-results/admin-lab-day-one.png',fullPage:true});
 expect(phone.errors).toEqual([]);
});
