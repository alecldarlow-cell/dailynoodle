'use strict';
// The leagues page, puzzle-leagues.html (#184; SITE.md › Leagues page): it reads well at 320 and 390 px in light and
// dark, passes axe's WCAG 2.1 A and AA rules and 4.5:1 contrast on every kind of text, and its buttons lead into
// Leagues' own intro and Start a league form. The published copy (structured data, the type pages' footer links)
// is SEO/LEAGUES-PAGE in artifact.spec.js.
const fs=require('node:fs'),path=require('node:path');
const {test,expect,H,goto}=require('./support');
const FILE='puzzle-leagues.html';
// WCAG AA contrast of each selector's first element against the colour behind it
const contrast=(p,selectors)=>p.evaluate(sels=>{
 const rgb=s=>(s.match(/[\d.]+/g)||[]).slice(0,3).map(Number),lum=c=>{const [r,g,b]=c.map(v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4);});return .2126*r+.7152*g+.0722*b;};
 const back=el=>{for(;el;el=el.parentElement){const c=getComputedStyle(el).backgroundColor;if(!/rgba\(0, 0, 0, 0\)|transparent/.test(c))return rgb(c);}return [255,255,255];};
 return sels.map(s=>{const el=document.querySelector(s);if(!el)return [s,false,0];const a=lum(rgb(getComputedStyle(el).color)),b=lum(back(el));
  return [s,el.getBoundingClientRect().width>0,+((Math.max(a,b)+.05)/(Math.min(a,b)+.05)).toFixed(2)];});
},selectors);

test('LEAGUES-WEB-01: the leagues page reads well on a phone, light and dark: no sideways scroll, AA contrast, axe clean, no errors',async({phone},testInfo)=>{
 test.setTimeout(120000);
 const p=phone.p,logged=[];
 p.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource/.test(m.text()))logged.push(m.text());});   // blocked test hosts aside
 for(const [scheme,width] of [['light',320],['light',390],['dark',320],['dark',390]]){
  await p.emulateMedia({colorScheme:scheme});await p.setViewportSize({width,height:844});
  await goto(phone,FILE);await p.evaluate(()=>document.fonts.ready);
  await expect(p.locator('h1')).toHaveCount(1);await expect(p.locator('h1')).toHaveText('Daily puzzles with your family or friends');
  await expect(p.locator('link[rel="canonical"]')).toHaveAttribute('href','https://dailynoodle.co.uk/'+FILE);
  await expect(p.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
  // styles loaded (front.css draws the masthead), and nothing runs off the side
  expect(await p.locator('.mast').evaluate(el=>getComputedStyle(el).display)).not.toBe('inline');
  expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),scheme+' '+width).toBe(true);
  for(const [s,drawn,ratio] of await contrast(p,['h1','.lede','.go','.doc h2','.doc h3','.doc ol li','.doc li a','.doc ul li','.doc .eg','.doc p a','.foot .privacy a'])){
   expect(drawn,scheme+' '+width+' '+s+' drawn').toBe(true);expect(ratio,scheme+' '+width+' '+s+' contrast').toBeGreaterThanOrEqual(4.5);
  }
  expect((await p.locator('.go').boundingBox()).height).toBeGreaterThanOrEqual(44);
  if(width===390)await testInfo.attach('leagues-page-'+scheme,{body:await p.screenshot({fullPage:true,scale:'css'}),contentType:'image/png'});
  // accessibility: axe's WCAG 2 A and AA rules
  await p.addScriptTag({content:fs.readFileSync(require.resolve('axe-core'),'utf8')});
  const found=await p.evaluate(async()=>(await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map(v=>v.id+': '+v.nodes.map(n=>n.target.join(' ')).join(', ')));
  expect(found,scheme+' '+width).toEqual([]);
 }
 // every link on the page goes somewhere real: a source page, or (how-to-play/) a type page the build writes
 const types=Object.keys(require('../../guide-pages').PAGES).map(require('../../guide-pages').rel);
 for(const href of await p.locator('main a, footer a').evaluateAll(es=>es.map(e=>e.getAttribute('href')))){
  if(/^(mailto:|https:\/\/)/.test(href))continue;
  const file=href.split(/[?#]/)[0];
  expect(fs.existsSync(path.join(H.REPO,file))||types.includes(file),href).toBe(true);
 }
 expect(phone.errors).toEqual([]);expect(phone.missing).toEqual([]);expect(logged).toEqual([]);
});

test('LEAGUES-WEB-02: its button opens Leagues on the intro, Start a league opens the form, and About leads to the page',async({phone})=>{
 test.setTimeout(60000);
 const p=phone.p;
 await goto(phone,'about.html');
 await p.getByRole('link',{name:'How leagues work'}).click();await p.waitForURL('**/'+FILE);
 await p.getByRole('link',{name:'Start or join a league'}).click();await p.waitForURL('**/board.html?from=leagues');
 // a browser in no league sees Leagues' own intro, as from the Leagues tab; nothing is started for it
 await expect(p.getByRole('heading',{name:'Daily leaderboards for your group'})).toBeVisible();
 await p.getByRole('button',{name:'Start a league'}).click();
 await expect(p.getByRole('heading',{name:'Start a league'})).toBeVisible();
 expect(await p.evaluate(()=>(JSON.parse(localStorage.getItem('noodle-board-v1')||'{}').leagues||[]).length)).toBe(0);
 await goto(phone,FILE);
 await p.getByRole('link',{name:'Play today’s puzzles ›'}).click();await p.waitForURL('**/puzzles.html?via=leagues');
 expect(phone.errors).toEqual([]);expect(phone.missing).toEqual([]);
});
