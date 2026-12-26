'use strict';
// Noodle numbers (tools/noodle-numbers.js, #183; SITE.md › Noodle numbers): the page and the guide pages' median line,
// drawn from the test fixture (invented figures), at 320 and 390 px in light and dark. The built site only has the page
// once data/noodle-numbers.json holds a month; SEO/NUMBERS in artifact.spec.js checks the published copy then.
const fs=require('node:fs'),path=require('node:path');
const {test,expect,H,goto}=require('./support');
const N=require('../../noodle-numbers'),GP=require('../../guide-pages'),{TYPES}=require('../../search-meta');
const FIXTURE=JSON.parse(fs.readFileSync(path.join(__dirname,'..','fixtures','noodle-numbers.json'),'utf8'));
const MODEL=N.model(FIXTURE,{now:new Date('2026-12-02T12:00:00Z')});
const read=f=>fs.readFileSync(path.join(H.REPO,f),'utf8');
// WCAG AA contrast of each selector's first element against the colour behind it
const contrast=(p,selectors)=>p.evaluate(sels=>{
 const rgb=s=>(s.match(/[\d.]+/g)||[]).slice(0,3).map(Number),lum=c=>{const [r,g,b]=c.map(v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4);});return .2126*r+.7152*g+.0722*b;};
 const back=el=>{for(;el;el=el.parentElement){const c=getComputedStyle(el).backgroundColor;if(!/rgba\(0, 0, 0, 0\)|transparent/.test(c))return rgb(c);}return [255,255,255];};
 return sels.map(s=>{const el=document.querySelector(s);if(!el)return [s,false,0];const a=lum(rgb(getComputedStyle(el).color)),b=lum(back(el));
  return [s,el.getBoundingClientRect().width>0,+((Math.max(a,b)+.05)/(Math.min(a,b)+.05)).toFixed(2)];});
},selectors);
async function serve(phone){
 const pages={'numbers.html':N.page(read('about.html'),MODEL,{site:H.REPO})};
 const guide=read('how-to-play.html');for(const type of Object.keys(TYPES))pages[GP.rel(type)]=GP.page(guide,type,MODEL);
 for(const [file,body] of Object.entries(pages))await phone.ctx.route('https://dailynoodle.co.uk/'+file,r=>r.fulfill({status:200,contentType:'text/html',body}));
 return pages;
}
test('NUMBERS-WEB-01: the page reads well on a phone, light and dark: figures, a table that fits, no sideways scroll, no errors',async({phone},testInfo)=>{
 test.setTimeout(120000);
 const p=phone.p,pages=await serve(phone),mo=MODEL.months[0];
 for(const [scheme,width] of [['light',320],['light',390],['dark',320],['dark',390]]){
  await p.emulateMedia({colorScheme:scheme});await p.setViewportSize({width,height:844});
  await goto(phone,'numbers.html');await p.evaluate(()=>document.fonts.ready);
  await expect(p.locator('h1')).toHaveCount(1);await expect(p.locator('h1')).toHaveText('Noodle numbers');
  await expect(p.locator('.lede')).toHaveText(N.lead(mo));
  await expect(p.locator('main > .figs li')).toHaveCount(N.figures(mo).length);
  await expect(p.locator('main > .nums-wrap tbody tr')).toHaveCount(mo.types.length);
  // the styles arrived (front.css and the page's own), and the accent is the puzzles' green, as on About
  expect(await p.locator('.figs li').first().evaluate(el=>getComputedStyle(el).borderRadius)).toBe('12px');
  expect(await p.evaluate(()=>{const s=getComputedStyle(document.documentElement);return s.getPropertyValue('--accent').trim()===s.getPropertyValue('--puzzles').trim();})).toBe(true);
  // no sideways scroll for the page, and the table fits its box without scrolling either
  expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),scheme+' '+width).toBe(true);
  expect(await p.locator('main > .nums-wrap').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'table fits at '+width).toBe(true);
  for(const [s,drawn,ratio] of await contrast(p,['.lede','.asof','.figs .fig','.figs span','.figs a','.nums caption','.nums thead th','.nums tbody th a','.nums td','main > ul:not(.figs) li','main > ul:not(.figs) a','summary','.foot .privacy a'])){
   expect(drawn,scheme+' '+width+' '+s+' drawn').toBe(true);expect(ratio,scheme+' '+width+' '+s+' contrast').toBeGreaterThanOrEqual(4.5);
  }
  // tap targets: the earlier-month toggle is a full 44 px; each table row (its puzzle link) at least WCAG 2.2's 24 px
  expect(await p.locator('summary').first().evaluate(el=>el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
  expect(Math.min(...await p.locator('main > .nums-wrap tbody tr').evaluateAll(es=>es.map(e=>e.getBoundingClientRect().height)))).toBeGreaterThanOrEqual(24);
  if(width===390)await testInfo.attach('numbers-'+scheme,{body:await p.screenshot({fullPage:true,scale:'css'}),contentType:'image/png'});
 }
 // earlier months open and close, and their table fits too
 await p.locator('summary').first().click();await expect(p.locator('details .nums tbody tr').first()).toBeVisible();
 expect(await p.locator('details .nums-wrap').first().evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
 // accessibility: axe's WCAG 2 A and AA rules, light and dark
 for(const scheme of ['light','dark']){
  await p.emulateMedia({colorScheme:scheme});
  await p.addScriptTag({content:fs.readFileSync(require.resolve('axe-core'),'utf8')});
  const found=await p.evaluate(async()=>(await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map(v=>v.id+': '+v.nodes.map(n=>n.target.join(' ')).join(', ')));
  expect(found,scheme).toEqual([]);
 }
 // every link on the page goes somewhere real: a source page, or a page the build writes
 const hrefs=await p.locator('main a, footer a').evaluateAll(es=>es.map(e=>e.getAttribute('href')));
 for(const href of hrefs){
  if(/^(mailto:|https:\/\/)/.test(href))continue;
  const file=href.split(/[?#]/)[0];
  expect(fs.existsSync(path.join(H.REPO,file))||file in pages,href).toBe(true);
 }
 await p.locator('.nums tbody th a',{hasText:'Mini'}).first().click();await p.waitForURL('**/'+GP.rel('mini'));
 await expect(p.locator('.guide-numbers')).toContainText('Median solve time in November 2026: 1:42');
 expect(phone.errors).toEqual([]);expect(phone.missing).toEqual([]);
});
test('NUMBERS-WEB-02: a guide page with figures shows its median under Good to know, readable in light and dark',async({phone})=>{
 test.setTimeout(120000);
 const p=phone.p;await serve(phone);
 for(const [scheme,width] of [['light',320],['light',390],['dark',320],['dark',390]]){
  await p.emulateMedia({colorScheme:scheme});await p.setViewportSize({width,height:844});
  for(const type of ['tally','tangle','borders']){
   await goto(phone,GP.rel(type));
   const med=N.median(MODEL,type);
   await expect(p.locator('.guide-numbers')).toHaveText(med.label+': '+med.value+'. More Noodle numbers');
   // still the same rows in the facts list (SEO/TYPE-PAGES counts them)
   await expect(p.locator('.guide-facts div')).toHaveCount(GP.PAGES[type].facts.length+2);
   await expect(p.locator('.foot a[href="numbers.html"]')).toHaveCount(1);
   for(const [s,drawn,ratio] of await contrast(p,['.guide-numbers','.guide-numbers b','.guide-numbers a'])){expect(drawn,s).toBe(true);expect(ratio,type+' '+scheme+' '+s).toBeGreaterThanOrEqual(4.5);}
   expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }
 }
 await p.locator('.guide-numbers a').click();await p.waitForURL('**/numbers.html');await expect(p.locator('h1')).toHaveText('Noodle numbers');
 expect(phone.errors).toEqual([]);expect(phone.missing).toEqual([]);
});
test('NUMBERS-WEB-03: the widest month the schema allows still fits a 320 px phone without sideways scrolling',async({phone})=>{
 // "1,000 points", an hour-long median and a gold rate under 1% (and five-figure plays, never shown): the table may wrap a cell, never overflow
 const d=JSON.parse(JSON.stringify(FIXTURE)),nov=d.months[1].types;
 for(const t of Object.values(nov))t.plays=12345;
 Object.assign(nov.reckon,{median_score:1000,gold_pct:0.4});Object.assign(nov.doku,{median_secs:3725,gold_pct:0.1});Object.assign(nov.tangle,{median_score:500});
 d.months[1].facts=[1,2,3,4].map(i=>({label:'A label of a good length '+i,value:'A value forty characters long, at most!',line:'A line that runs to the full two hundred characters the schema allows, so that the figure card has to wrap it over several lines on a narrow phone without pushing anything sideways at all. '+i,plays:400,players:40}));
 const m=N.model(d,{now:new Date('2026-12-02T12:00:00Z')});expect(N.validate(d,{now:new Date('2026-12-02T12:00:00Z')})).toEqual([]);
 const body=N.page(read('about.html'),m,{site:H.REPO});
 await phone.ctx.route('https://dailynoodle.co.uk/numbers.html',r=>r.fulfill({status:200,contentType:'text/html',body}));
 for(const [scheme,width] of [['light',320],['dark',320],['light',390]]){
  await phone.p.emulateMedia({colorScheme:scheme});await phone.p.setViewportSize({width,height:844});
  await goto(phone,'numbers.html');await phone.p.evaluate(()=>document.fonts.ready);
  await expect(phone.p.locator('main > .figs li')).toHaveCount(8);   // four worked out (no counts) and four facts
  expect(await phone.p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),scheme+' '+width).toBe(true);
  expect(await phone.p.locator('main > .nums-wrap').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'table fits at '+width).toBe(true);
 }
 expect(phone.errors).toEqual([]);expect(phone.missing).toEqual([]);
});
