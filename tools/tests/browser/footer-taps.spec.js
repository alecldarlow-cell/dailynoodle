'use strict';
// Footer tap targets (#262; front.css › Tap targets). Each footer link carries an invisible 44 px layer centred on its
// text. With 1.6 lines a footer that wrapped on a phone let a second-line link's layer reach over the line above: on a
// type page with Noodle numbers, a tap on "Leagues for family and friends" opened "Contact us" (SEO/LEAGUES-PAGE caught
// it only once data/noodle-numbers.json existed), and on Puzzles at 320 px a tap on "Privacy" pressed "Don't record my
// visits". These tests build the type pages from the fixture's figures, so the check never waits for real data.
// For every footer link, at 320–412 px: one line only, a 44 px layer, and every point across that layer (3 px either
// side of the text, 22 px above and below its middle) taps that link and nothing else. Two layers that overlapped
// would fail at least one of the two links, whichever is drawn on top.
const fs=require('node:fs'),path=require('node:path');
const {test,expect,H,goto}=require('./support');
const N=require('../../noodle-numbers'),GP=require('../../guide-pages'),{TYPES}=require('../../search-meta');
const FIXTURE=JSON.parse(fs.readFileSync(path.join(__dirname,'..','fixtures','noodle-numbers.json'),'utf8'));
const MODEL=N.model(FIXTURE,{now:new Date('2026-12-02T12:00:00Z')});
const read=f=>fs.readFileSync(path.join(H.REPO,f),'utf8');
const WIDTHS=[320,340,360,375,390,412];
// In the page: what is wrong with the footer's taps (nothing: an empty list), and the links checked.
const probe=()=>{
 const foot=document.querySelector('footer.foot');if(!foot)return {wrong:['no footer'],links:[]};
 foot.scrollIntoView({block:'center'});
 const wrong=[],links=[...foot.querySelectorAll('.privacy a, .optout')];
 for(const el of links){
  const name=el.textContent.trim(),boxes=[...el.getClientRects()],layer=parseFloat(getComputedStyle(el,'::after').height);
  if(boxes.length!==1){wrong.push(name+': broken over '+boxes.length+' lines');continue;}
  if(!(layer>=44))wrong.push(name+': a '+layer+' px tap layer');
  const r=boxes[0],mid=(r.top+r.bottom)/2,taps=new Set();
  for(let i=0;i<=8;i++)for(let j=0;j<=7;j++){
   const x=r.left-2+(r.width+4)*i/8,y=mid-21+42*j/7,hit=document.elementFromPoint(x,y),own=hit&&hit.closest('a,button');
   if(own!==el)taps.add(own?'"'+own.textContent.trim()+'"':hit?'<'+hit.tagName.toLowerCase()+'>':'nothing');
  }
  if(taps.size)wrong.push('a tap on "'+name+'" lands on '+[...taps].join(', '));
 }
 return {wrong,links:links.map(el=>el.textContent.trim())};
};
async function check(p,file){
 await p.evaluate(()=>document.fonts.ready);
 for(const width of WIDTHS){
  await p.setViewportSize({width,height:844});
  const {wrong,links}=await p.evaluate(probe);
  expect(links.length,file+' at '+width+' px: footer links').toBeGreaterThan(1);
  expect(wrong,file+' at '+width+' px').toEqual([]);
 }
}
test('FOOTER-TAPS-01: on the type pages, with Noodle numbers and without, every footer link gets its own 44 px tap at 320–412 px',async({phone})=>{
 // GIVEN the nine type pages built with the fixture's figures (the extra "Noodle numbers" footer link) and without, and the numbers page
 // WHEN each is laid out at every phone width from 320 to 412 px
 // THEN every footer link is on one line with a 44 px layer that taps it and nothing else, and a real tap on Leagues opens Leagues
 test.setTimeout(180000);
 const p=phone.p,guide=read('how-to-play.html'),pages={'numbers.html':N.page(read('about.html'),MODEL,{site:H.REPO})};
 for(const type of Object.keys(TYPES)){pages[GP.rel(type)]=GP.page(guide,type,MODEL);pages['how-to-play/plain-'+type+'.html']=GP.page(guide,type,null);}
 for(const [file,body] of Object.entries(pages))await phone.ctx.route('https://dailynoodle.co.uk/'+file,r=>r.fulfill({status:200,contentType:'text/html',body}));
 for(const file of Object.keys(pages)){
  // the pages with figures carry the extra link that made the footer wrap where it did (tools/guide-pages.js)
  if(file.startsWith('how-to-play/')&&!file.includes('plain-'))expect(pages[file],file).toContain('<a href="numbers.html">Noodle numbers</a> · <a href="privacy.html">');
  await goto(phone,file);await check(p,file);
 }
 // the tap from the issue, as a finger makes it: the middle of the Leagues link on the Path page at 360 px opens Leagues
 await p.setViewportSize({width:360,height:844});await goto(phone,GP.rel('path'));await p.evaluate(()=>document.fonts.ready);
 const leagues=p.locator('footer').getByRole('link',{name:'Leagues for family and friends',exact:true});
 await leagues.scrollIntoViewIfNeeded();const box=await leagues.boundingBox();
 await p.touchscreen.tap(box.x+box.width/2,box.y+box.height/2);await p.waitForURL('**/puzzle-leagues.html');
 expect(phone.errors).toEqual([]);
});
test('FOOTER-TAPS-02: on every source page with the shared footer, every footer link gets its own 44 px tap at 320–412 px',async({phone})=>{
 // GIVEN every page in the repo root whose footer is the shared one (found from the source, so a new page is checked too)
 // WHEN each is laid out at every phone width from 320 to 412 px
 // THEN no footer layer reaches another link: "Don't record my visits" no longer sits over "Privacy" on Puzzles at 320 px
 test.setTimeout(180000);
 // a page switched off in features.json (Stats, "stats": false) sends its visitors on to Puzzles, checked here anyway
 const FEATURES=JSON.parse(read('features.json'));
 const files=fs.readdirSync(H.REPO).filter(f=>f.endsWith('.html')).sort().filter(f=>/<footer class="foot">\s*[\s\S]*?<p class="privacy">/.test(read(f)))
  .filter(f=>FEATURES[f.replace(/\.html$/,'')]!==false);
 // the pages that wrap at 320 px and showed the bug: Puzzles (and its copy, index.html), Leagues, the comparison page, Lab
 for(const f of ['puzzles.html','index.html','board.html','lab.html','puzzle-leagues.html','free-daily-puzzles.html','about.html'])expect(files).toContain(f);
 for(const file of files){
  await goto(phone,file);await check(phone.p,file);
  expect(phone.p.url(),file+': still that page after the checks').toBe('https://dailynoodle.co.uk/'+file);
 }
});
