'use strict';
// ADMIN-TRAX: the admin Trax tab (27 Dec 2026): shared laps against published market benchmarks (admin-targets.json, trax).
const {test,expect,goto}=require('./support');
const F=require('./admin-fixtures');
async function open(phone,over){await F.auth(phone,over);await F.publishing(phone);await phone.p.clock.setSystemTime(new Date('2026-11-27T17:40:00Z'));await goto(phone,'admin.html#trax');}

test('ADMIN-TRAX-01: GIVEN laps from 12 phones WHEN the Trax tab opens THEN a figure below typical is flagged, one above is a guide only, and small samples show counts',async({phone})=>{
 await open(phone);const p=phone.p,m=k=>p.locator('#txMarket [data-m="'+k+'"]');
 await expect(p.locator('#txHead')).toContainText('12 phones sharing laps');
 await expect(p.locator('#txHead')).toContainText('Only players who said yes');
 await expect(m('d1').locator('.fig')).toHaveText('17%');
 await expect(m('d1').locator('.vp')).toHaveText('Below typical');
 await expect(m('d1')).toContainText('typical 20%, top quarter 28%+');
 await expect(m('d7').locator('.fig')).toHaveText('3 of 8');      // under 10 phones: a count, no verdict
 await expect(m('d7').locator('.vp')).toHaveText('Too few');
 await expect(m('stick').locator('.vp')).toHaveText('Too early');
 await expect(m('mins').locator('.vp')).toHaveText('Guide only');  // reads low by design, so never flagged
 await expect(m('fps').locator('.vp')).toHaveText('Slow for some');
 await expect(p.locator('#txFirst [data-step="touch"]')).toContainText('10 within a minute');
 await expect(p.locator('#txFirst [data-step="second"]')).toContainText('8 of 11');
 const row=t=>p.locator('#tTrax tbody tr').filter({hasText:t});
 await expect(row('Switchback')).toContainText('Too hard');
 await expect(row('Dusk Drop')).toContainText('In band');
 await expect(row('Daily race')).toContainText('Too few');
 await expect(p.locator('#txPlay')).toContainText('1.09%');
 expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await p.screenshot({path:'test-results/admin-trax-phone.png',fullPage:true});
 expect(phone.errors).toEqual([]);
});

test('ADMIN-TRAX-02: GIVEN no laps from Google Play yet WHEN the tab opens THEN it says why, and the other copies can still be chosen',async({phone})=>{
 await open(phone,{admin_trax:{data:F.trax({phones:0,laps:0,first_day:null,daily:[],tracks:[],models:[],copies:{play:{phones:0,laps:0},iphone:{phones:0,laps:0},test:{phones:3,laps:435}}})}});
 const p=phone.p;
 await expect(p.locator('#txHead')).toContainText('No shared laps yet');
 await expect(p.locator('#txBody')).toBeHidden();
 const b=p.getByRole('button',{name:/Test copies · 3/});
 await b.click();
 await expect(p.getByRole('button',{name:/Test copies · 3/})).toHaveAttribute('aria-pressed','true');
 expect((await p.evaluate(()=>window.__rpc)).filter(n=>n==='admin_trax').length).toBe(2);
 expect(phone.errors).toEqual([]);
});

test('ADMIN-TRAX-03: GIVEN the function not applied WHEN the tab opens THEN it names the migration',async({phone})=>{
 await open(phone,{admin_trax:{error:{code:'PGRST202',message:'Could not find the function public.admin_trax'}}});
 await expect(phone.p.locator('#txHead')).toContainText('apply migration admin_trax');
 expect(phone.errors).toEqual([]);
});
