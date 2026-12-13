'use strict';
// YEAR: your year in Noodle as a story (dn-year.js + year.css, SITE.md › Your year as a story, 13 Dec 2026).
const {test,expect}=require('./support');
const H=require('../harness');
const pid=(t,n)=>'DP·'+t.toUpperCase()+'·'+String(n).padStart(4,'0');
function saves(n){
 const mini={};for(let i=1;i<=n;i++)mini[pid('mini',i)]={s:50+i,d:'2026-11-'+String(i+1).padStart(2,'0')};
 return {'digi-mini-v1':{v:1,done:mini},
  'digi-tally-v1':{v:1,done:{[pid('tally',31)]:{s:402,d:'2026-12-01'}}},
  'digi-sweep-v1':{v:1,done:{'DP·SWEEP·2026-11-03':{o:'lose',s:12,d:'2026-11-03'}}},
  'digi-link-v1':{v:1,done:{[pid('link',1)]:{o:'win',t:'0:52',m:2,d:'2026-10-05'}}}};
}
async function phone(browser,{map=saves(12),time='2026-12-14T09:00:00Z',opts={}}={}){
 const ctx=await H.newPhone(browser,opts);
 await ctx.addInitScript(s=>{const o=JSON.parse(s);if(!sessionStorage.getItem('__seeded')){for(const k in o)localStorage.setItem(k,JSON.stringify(o[k]));sessionStorage.setItem('__seeded','1');}
  const set=Storage.prototype.setItem;window.__writes=[];Storage.prototype.setItem=function(k,v){if(this===localStorage&&/^(digi-|dn-year)/.test(k))window.__writes.push(k);return set.call(this,k,v);};},JSON.stringify(map));
 const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.clock.install({time:new Date(time)});
 return {ctx,p,errors};
}
async function go(p,file){await p.goto('https://dailynoodle.co.uk/'+file);await H.wait(p,1500);}

test('YEAR-WEB-01: GIVEN December and 10+ results WHEN Leagues opens THEN the banner opens the story, card by card, and Done closes it',async({browser})=>{
 const {ctx,p,errors}=await phone(browser);
 await go(p,'board.html');
 const ban=p.locator('#dn-year-banner');
 await expect(ban).toBeVisible();await expect(ban).toContainText('Your 2026 in Noodle');
 await p.locator('#yb-go').click();await H.wait(p,200);
 const yr=p.locator('#yr');
 await expect(yr).toHaveAttribute('role','dialog');await expect(yr).toHaveAttribute('aria-label','Your 2026 in Noodle');
 const seen=[];
 for(let i=0;i<12;i++){seen.push(await yr.getAttribute('data-k'));await expect(yr.locator('.yr-logo svg')).toBeVisible();   // the mark is on every card
 const n=yr.locator('[data-yr="next"]');if(await n.isHidden())break;await n.click();await H.wait(p,80);}
 expect(seen).toEqual(['intro','finished','run','favourite','weekday','month','bests','nemesis','share']);
 await expect(p.locator('#yr-count')).toHaveText('9 of 9');
 await expect(yr.locator('.yr-card')).toContainText('15');await expect(yr.locator('.yr-card')).toContainText('Mini');
 await yr.locator('[data-yr="prev"]').click();await H.wait(p,80);
 await expect(yr).toHaveAttribute('data-k','nemesis');
 await expect(yr).toContainText('Tally 31');await expect(yr).toContainText('6:42');await expect(yr).toContainText('1 December');
 await expect(yr).toContainText('time blown up in Sweep');await expect(yr).toContainText('wrong guesses in Link');
 await p.keyboard.press('ArrowLeft');await H.wait(p,80);await expect(yr).toHaveAttribute('data-k','bests');
 await p.keyboard.press('Escape');await H.wait(p,80);
 await expect(p.locator('#yr')).toHaveCount(0);
 expect(await p.evaluate(()=>window.__writes)).toEqual([]);   // looking writes nothing
 expect(errors).toEqual([]);
 await ctx.close();
});

test('YEAR-WEB-02: GIVEN the story WHEN the card is tapped THEN the right goes on and the left goes back, and nothing is clipped at 320 wide',async({browser})=>{
 const {ctx,p,errors}=await phone(browser,{opts:{width:320,height:568}});
 await go(p,'board.html');
 await p.locator('#yb-go').click();await H.wait(p,200);
 const yr=p.locator('#yr');
 await p.mouse.click(260,300);await H.wait(p,80);await expect(yr).toHaveAttribute('data-k','finished');
 await p.mouse.click(40,300);await H.wait(p,80);await expect(yr).toHaveAttribute('data-k','intro');
 for(let i=0;i<9;i++){
  const wide=await p.evaluate(()=>{const b=document.getElementById('yr').getBoundingClientRect();return [...document.querySelectorAll('#yr .yr-slide *')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&(r.right>b.right+1||r.left<b.left-1);}).map(e=>e.className||e.tagName);});
  expect(wide,'card '+(i+1)+' fits the width').toEqual([]);
  const n=yr.locator('[data-yr="next"]');if(await n.isHidden())break;await n.click();await H.wait(p,60);
 }
 expect(errors).toEqual([]);
 await ctx.close();
});

test('YEAR-WEB-03: GIVEN the banner WHEN its X is tapped THEN it stays gone on this device, and Account still opens the story',async({browser})=>{
 const {ctx,p,errors}=await phone(browser);
 await go(p,'board.html');
 await p.locator('#yb-x').click();await H.wait(p,100);
 await expect(p.locator('#dn-year-banner')).toBeHidden();
 expect(await p.evaluate(()=>[window.__writes,localStorage.getItem('dn-year-banner')])).toEqual([['dn-year-banner'],'2026']);
 await go(p,'board.html');
 await expect(p.locator('#dn-year-banner')).toBeHidden();
 await go(p,'account.html');
 const row=p.locator('#ac-year');
 await expect(row).toBeVisible();await expect(row).toHaveText('Your 2026 in Noodle');
 await row.click();await H.wait(p,200);
 await expect(p.locator('#yr')).toHaveAttribute('data-k','intro');
 expect(errors).toEqual([]);
 await ctx.close();
});

test('YEAR-WEB-04: GIVEN the last card WHEN Share is tapped THEN one line with no link is copied',async({browser})=>{
 const {ctx,p}=await phone(browser);
 await ctx.addInitScript(()=>{Object.defineProperty(navigator,'clipboard',{value:{writeText:t=>{window.__copied=t;return Promise.resolve();}},configurable:true});});
 await go(p,'account.html');
 await p.locator('#ac-year').click();await H.wait(p,200);
 for(let i=0;i<8;i++){await p.keyboard.press('ArrowRight');await H.wait(p,40);}
 await p.evaluate(()=>{window.matchMedia=()=>({matches:false});});
 await p.locator('#yr-share').click();await H.wait(p,100);
 const t=await p.evaluate(()=>window.__copied);
 expect(t).toBe('🍜 My 2026 in Noodle — 15 puzzles · 14 days · 🔥12 best run · Mini most');
 expect(t).not.toMatch(/https?:|\.co\.uk/);
 await expect(p.locator('#yr-shared')).toHaveText('Copied');
 await ctx.close();
});

test('YEAR-WEB-05: GIVEN fewer than 10 results, or a day outside 1 Dec to 31 Jan, WHEN the pages open THEN there is no banner and no row',async({browser})=>{
 for(const c of [{map:saves(5)},{time:'2026-11-30T12:00:00Z'},{time:'2027-02-01T12:00:00Z'}]){
  const {ctx,p,errors}=await phone(browser,c);
  await go(p,'board.html');await expect(p.locator('#dn-year-banner')).toBeHidden();
  await go(p,'account.html');await expect(p.locator('#ac-year')).toBeHidden();
  expect(errors).toEqual([]);
  await ctx.close();
 }
 // January shows the year just gone.
 const {ctx,p}=await phone(browser,{time:'2027-01-31T12:00:00Z'});
 await go(p,'board.html');await expect(p.locator('#dn-year-banner')).toContainText('Your 2026 in Noodle');
 await ctx.close();
});
