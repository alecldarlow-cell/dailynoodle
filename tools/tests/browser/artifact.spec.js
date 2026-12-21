'use strict';
const fs=require('node:fs'),path=require('node:path');
const {test,expect,H,goto}=require('./support');
const ROOT=path.resolve(__dirname,'../../..');
// Source-only browser runs remain usable; the suite also runs this against
// the freshly transformed _site with DN_TEST_ROOT set in a separate process.
for(const page of ['index.html','puzzles.html'])test('BUILD/FRONT: '+page+' has cards and every card opens',async({phone})=>{
 const file=path.join(H.REPO,'puzzles-today.json'),day=JSON.parse(fs.readFileSync(file)).today;
 await phone.p.clock.setSystemTime(new Date(day+'T12:00:00Z'));await goto(phone,page);
 const cards=phone.p.locator('a.card');expect(await cards.count()).toBeGreaterThan(0);
 const links=await cards.evaluateAll(es=>es.map(e=>e.getAttribute('href')));
 for(const link of links){const rel=new URL(link,'https://dailynoodle.co.uk/').pathname.slice(1);expect(fs.existsSync(path.join(H.REPO,rel)),rel).toBe(true);}
 await cards.first().click();await H.wait(phone.p,1000);expect(phone.p.url()).toContain('/reports/');
 expect(phone.errors).toEqual([]);expect(phone.missing).toEqual([]);
});
test('FRONT-01: offline feed gives a retry action and reconnect repairs it',async({phone})=>{
 let offline=true;await phone.ctx.route('**/feed.json',r=>offline?r.abort():r.fulfill({path:path.join(H.REPO,'feed.json'),contentType:'application/json'}));
 await goto(phone,'puzzles.html');await expect(phone.p.getByRole('button',{name:'Try again'})).toBeVisible();
 offline=false;await phone.p.evaluate(()=>dispatchEvent(new Event('online')));await H.wait(phone.p,600);
 expect(await phone.p.locator('a.card').count()).toBeGreaterThan(0);expect(phone.errors).toEqual([]);
});
test('BUILD: manifest retains standalone and correct site identity',async()=>{
 const m=JSON.parse(fs.readFileSync(path.join(H.REPO,'manifest.webmanifest')));expect(m.display).toBe('standalone');expect(m.name).toMatch(/Noodle/);
});

test('SEO/FRONT: static cards and the enhanced list have identical markup',async({phone})=>{
 test.skip(!process.env.DN_TEST_ROOT,'Published artifact is checked in the artifact group');
 const feed=JSON.parse(fs.readFileSync(path.join(H.REPO,'feed.json'),'utf8'));
 const items=feed.items.filter(it=>it.kind==='puzzle'&&!/^\s*in development\s*$/i.test(it.badge||''));
 await phone.p.clock.setSystemTime(new Date(feed.today+'T12:00:00Z'));
 await phone.ctx.route('**/front.js',r=>r.fulfill({contentType:'text/javascript',body:''}));
 await goto(phone,'puzzles.html');
 await expect(phone.p.locator('#feed a.card')).toHaveCount(items.length);
 const before=await phone.p.locator('#feed > li').evaluateAll(es=>es.map(e=>e.outerHTML));
 const links=await phone.p.locator('#feed a.card').evaluateAll(es=>es.map(e=>e.getAttribute('href')));
 // the day's set first in the daily order, then older cards (hidden) in feed order (7 Nov 2026)
 expect(links).toEqual(require('../../card-renderer').daySet(items,feed.today).items.map(it=>it.path));
 await phone.ctx.unroute('**/front.js');
 // the enhanced list reads feed-today.json and keeps the build's hidden older cards (#150); it never needs feed.json here
 const fetched=[];phone.p.on('request',r=>{if(/\/feed(-today)?\.json$/.test(new URL(r.url()).pathname))fetched.push(new URL(r.url()).pathname);});
 await Promise.all([phone.p.waitForResponse('**/feed-today.json'),phone.p.reload()]);
 await phone.p.waitForFunction(()=>document.getElementById('feed').innerHTML.startsWith('<li'));
 const after=await phone.p.locator('#feed > li').evaluateAll(es=>es.map(e=>e.outerHTML));
 expect(after).toEqual(before);expect(fetched).toEqual(['/feed-today.json']);expect(phone.errors).toEqual([]);
});
test('SEO/GUIDES: static guide buttons point directly to the published daily files',async()=>{
 test.skip(!process.env.DN_TEST_ROOT,'Published artifact is checked in the artifact group');
 const html=fs.readFileSync(path.join(H.REPO,'how-to-play.html'),'utf8'),list=JSON.parse(fs.readFileSync(path.join(H.REPO,'puzzles-today.json'),'utf8'));
 for(const it of list.items.concat(list.added||[])){   // added: Tumbler and later dailies (21 Dec 2026)
  expect(html).toContain('href="/'+it.path+'?via=how-to-play"');
  expect(fs.existsSync(path.join(H.REPO,it.path)),it.path).toBe(true);
 }
});
// One guide page per puzzle type and the About page (tools/guide-pages.js, 10 Nov 2026; SITE.md › Type guide pages and About).
test('SEO/TYPE-PAGES: each puzzle type has its own readable guide page, linked both ways, and About opens them',async({phone},testInfo)=>{
 test.skip(!process.env.DN_TEST_ROOT,'Published artifact is checked in the artifact group');
 test.setTimeout(180000);   // 36 page loads since v2 (two schemes), as SEO/CRAWLER-TEXT allows
 const {PAGES,rel,faq}=require('../../guide-pages'),p=phone.p,types=Object.keys(PAGES);
 // v2 (#179): light and dark, as the page follows the phone
 for(const [scheme,width] of [['light',320],['light',390],['dark',320],['dark',390]]){
  await p.emulateMedia({colorScheme:scheme});await p.setViewportSize({width,height:844});
  for(const type of types){
   await goto(phone,rel(type));
   await expect(p.locator('h1')).toHaveCount(1);await expect(p.locator('h1')).toHaveText(PAGES[type].h1);
   await expect(p.locator('#'+type+' ol li')).toHaveCount(3);
   await expect(p.locator('.guide-facts div')).toHaveCount(PAGES[type].facts.length+2);   // "Also known as" moved up to the "Also called" line (#179)
   // answer first, other names, the six questions and (where there is one) the sourced fact, all readable
   await expect(p.locator('.guide-intro')).toHaveText(PAGES[type].lede);
   await expect(p.locator('.guide-aka')).toHaveText('Also called: '+PAGES[type].aka+'.');
   await expect(p.locator('.guide-faq h3')).toHaveCount(faq(type).length);
   await expect(p.locator('.guide-history .guide-source a')).toHaveCount(PAGES[type].history?1:0);
   // the new text is drawn, and its colour passes WCAG AA (4.5:1) on the page's own background
   const ink=await p.evaluate(()=>{
    const rgb=s=>(s.match(/[\d.]+/g)||[]).slice(0,3).map(Number),lum=c=>{const [r,g,b]=c.map(v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4);});return .2126*r+.7152*g+.0722*b;};
    const back=el=>{for(;el;el=el.parentElement){const c=getComputedStyle(el).backgroundColor;if(!/rgba\(0, 0, 0, 0\)|transparent/.test(c))return rgb(c);}return [255,255,255];};
    return ['.guide-aka','.guide-faq h3','.guide-faq p','.guide-faq a','.guide-links a'].map(s=>{const el=document.querySelector(s),a=lum(rgb(getComputedStyle(el).color)),b=lum(back(el));
     return [s,el.getBoundingClientRect().width>0,(Math.max(a,b)+.05)/(Math.min(a,b)+.05)>=4.5];});
   });
   for(const [s,drawn,contrast] of ink){expect(drawn,type+' '+scheme+' '+s).toBe(true);expect(contrast,type+' '+scheme+' '+s+' contrast').toBe(true);}
   await expect(p.locator('#guide-pills [aria-current="true"]')).toHaveCount(1);
   await expect(p.locator('#guide-pills [aria-current="true"]')).toHaveAttribute('href',rel(type));
   await expect(p.locator('link[rel="canonical"]')).toHaveAttribute('href','https://dailynoodle.co.uk/'+rel(type));
   await expect(p.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
   // the shared styles arrived (a broken relative path would leave the page unstyled)
   expect(await p.locator('.guide-play').evaluate(el=>getComputedStyle(el).borderRadius)).not.toBe('0px');
   expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }
 }
 await p.evaluate(()=>document.fonts.ready);
 await testInfo.attach('type-page-tally-dark',{body:await p.screenshot({fullPage:true,scale:'css'}),contentType:'image/png'});
 await p.emulateMedia({colorScheme:'light'});await goto(phone,rel('tally'));await p.evaluate(()=>document.fonts.ready);
 await testInfo.attach('type-page-tally',{body:await p.screenshot({fullPage:true,scale:'css'}),contentType:'image/png'});
 // pills move between the nine pages; the full guide links to each page and back
 await p.locator('#guide-pills a',{hasText:'Mini'}).click();await p.waitForURL('**/'+rel('mini'));
 await p.getByRole('link',{name:'How to play every puzzle ›'}).click();await p.waitForURL('**/how-to-play.html');
 await p.locator('#mini .guide-links a').click();await p.waitForURL('**/'+rel('mini'));
 // inside the app (window.__DN_APP = 2) the guide hides the links that would leave for the browser
 await p.addInitScript(()=>{window.__DN_APP=2;});await goto(phone,'how-to-play.html#path');
 await expect(p.locator('#path')).toBeVisible();await expect(p.locator('#path .guide-links')).toBeHidden();
 await p.addInitScript(()=>{window.__DN_APP=0;});
 await goto(phone,'about.html');
 await expect(p.locator('h1')).toHaveCount(1);await expect(p.locator('.nine a')).toHaveCount(types.length);
 // rows and their dividers run the full width of the box, and the page wears the puzzles' green (not the News blue)
 expect(await p.locator('.nine').evaluate(el=>[getComputedStyle(el).paddingLeft,el.querySelector('li').getBoundingClientRect().left-el.getBoundingClientRect().left<2])).toEqual(['0px',true]);
 expect(await p.evaluate(()=>{const s=getComputedStyle(document.documentElement);return s.getPropertyValue('--accent').trim()===s.getPropertyValue('--puzzles').trim();})).toBe(true);
 expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await testInfo.attach('about',{body:await p.screenshot({fullPage:true,scale:'css'}),contentType:'image/png'});
 await p.locator('.nine a').last().click();await p.waitForURL('**/'+rel(types[types.length-1]));
 expect(phone.errors).toEqual([]);expect(phone.missing).toEqual([]);
});
// Noodle numbers (tools/noodle-numbers.js, #183; SITE.md › Noodle numbers): no page, and nothing pointing at one, until
// data/noodle-numbers.json has a month; then the published page reads well at 320 and 390 px in light and dark, is in the
// sitemap, About links to it once and every link on it opens. The fixture-drawn page is checked in noodle-numbers.spec.js.
test('SEO/NUMBERS: the numbers page is published only with figures, and then reads well and links both ways',async({phone})=>{
 test.skip(!process.env.DN_TEST_ROOT,'Published artifact is checked in the artifact group');
 test.setTimeout(120000);
 const at=f=>path.join(H.REPO,f),has=f=>fs.existsSync(at(f)),read=f=>fs.readFileSync(at(f),'utf8');
 const N=require('../../noodle-numbers'),{rel}=require('../../guide-pages'),m=N.model(N.read(ROOT));
 const sitemap=read('sitemap.xml'),about=read('about.html');
 if(!m){
  expect(has('numbers.html')).toBe(false);expect(sitemap).not.toContain('numbers.html');
  expect(about).not.toContain('numbers.html');expect(read(rel('mini'))).not.toContain('numbers.html');
  return;
 }
 expect(sitemap).toContain('<loc>https://dailynoodle.co.uk/numbers.html</loc>');
 expect(about.split('href="numbers.html"').length-1).toBe(1);
 const p=phone.p;
 for(const [scheme,width] of [['light',320],['light',390],['dark',320],['dark',390]]){
  await p.emulateMedia({colorScheme:scheme});await p.setViewportSize({width,height:844});
  await goto(phone,'numbers.html');
  await expect(p.locator('h1')).toHaveCount(1);
  await expect(p.locator('main > .nums-wrap tbody tr')).toHaveCount(m.months[0].types.length);
  // no sideways scroll (the table's own fit at every width the schema allows is NUMBERS-WEB-03's job, on invented figures)
  expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),scheme+' '+width).toBe(true);
 }
 for(const href of await p.locator('main a, footer a').evaluateAll(es=>es.map(e=>e.getAttribute('href')))){
  if(/^(mailto:|https:\/\/)/.test(href))continue;
  expect(has(href.split(/[?#]/)[0]),href).toBe(true);
 }
 await goto(phone,'about.html');await p.locator('a[href="numbers.html"]').click();await p.waitForURL('**/numbers.html');
 expect(phone.errors).toEqual([]);expect(phone.missing).toEqual([]);
});
// The comparison page, free-daily-puzzles.html (#180; SITE.md › Comparison page): it reads at phone widths in both
// schemes, its table fits, its text passes AA, and About, a type page and its own links lead where they should.
test('SEO/COMPARE-PAGE: the comparison page reads at 320 and 390 px in light and dark, and About and the type pages lead to it',async({phone},testInfo)=>{
 test.skip(!process.env.DN_TEST_ROOT,'Published artifact is checked in the artifact group');
 test.setTimeout(90000);
 const {rel}=require('../../guide-pages'),p=phone.p,FILE='free-daily-puzzles.html',logged=[];
 p.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource/.test(m.text()))logged.push(m.text());});   // blocked test hosts aside
 for(const [scheme,width] of [['light',320],['light',390],['dark',320],['dark',390]]){
  await p.emulateMedia({colorScheme:scheme});await p.setViewportSize({width,height:844});
  await goto(phone,FILE);
  await expect(p.locator('h1')).toHaveCount(1);await expect(p.locator('h1')).toHaveText('Free daily puzzles in British English');
  await expect(p.locator('link[rel="canonical"]')).toHaveAttribute('href','https://dailynoodle.co.uk/'+FILE);
  await expect(p.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
  await expect(p.locator('script[type="application/ld+json"]')).toHaveCount(1);
  await expect(p.locator('table.vs tbody tr')).toHaveCount(5);
  // no sideways scroll, and the table fits its column rather than running off the screen
  expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),scheme+' '+width).toBe(true);
  expect(await p.locator('table.vs').evaluate(t=>t.getBoundingClientRect().right<=t.parentElement.getBoundingClientRect().right+1),scheme+' '+width+' table fits').toBe(true);
  // every kind of text is drawn and passes WCAG AA (4.5:1) on its own background
  const ink=await p.evaluate(()=>{
   const rgb=s=>(s.match(/[\d.]+/g)||[]).slice(0,3).map(Number),lum=c=>{const [r,g,b]=c.map(v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4);});return .2126*r+.7152*g+.0722*b;};
   const back=el=>{for(;el;el=el.parentElement){const c=getComputedStyle(el).backgroundColor;if(!/rgba\(0, 0, 0, 0\)|transparent/.test(c))return rgb(c);}return [255,255,255];};
   return ['h1','.lede','.go','.doc li','.doc li a','.vs caption','.vs thead th','.vs tbody th','.vs tbody td','.checked','.src a','.foot a'].map(s=>{const el=document.querySelector(s),a=lum(rgb(getComputedStyle(el).color)),b=lum(back(el));
    return [s,el.getBoundingClientRect().width>0,(Math.max(a,b)+.05)/(Math.min(a,b)+.05)>=4.5];});
  });
  for(const [s,drawn,contrast] of ink){expect(drawn,scheme+' '+width+' '+s).toBe(true);expect(contrast,scheme+' '+width+' '+s+' contrast').toBe(true);}
  expect((await p.locator('.go').boundingBox()).height).toBeGreaterThanOrEqual(44);
  await p.evaluate(()=>document.fonts.ready);
  if(width===390)await testInfo.attach('compare-page-'+scheme,{body:await p.screenshot({fullPage:true,scale:'css'}),contentType:'image/png'});
  // no word is broken to fit: with breaking switched off (after the screenshot), nothing runs out of its cell
  expect(await p.locator('table.vs').evaluate(t=>{const cells=[...t.querySelectorAll('th,td')];cells.forEach(c=>{c.style.overflowWrap='normal';c.style.wordBreak='normal';});return cells.filter(c=>c.scrollWidth>c.clientWidth+1).map(c=>c.textContent);}),scheme+' '+width+' no word runs out of its cell').toEqual([]);
 }
 // its links lead on: a pair to its type page, whose onward links lead back; About leads here; Play opens today's puzzles
 await p.emulateMedia({colorScheme:'light'});
 await p.locator('li',{hasText:'Connections?'}).getByRole('link',{name:'Link',exact:true}).click();await p.waitForURL('**/'+rel('link'));
 await p.locator('nav.guide-onward').getByRole('link',{name:'Compared with NYT Games ›',exact:true}).click();await p.waitForURL('**/'+FILE);
 await goto(phone,'about.html');
 await p.getByRole('link',{name:'How The Daily Noodle compares with NYT Games ›'}).click();await p.waitForURL('**/'+FILE);
 await p.clock.setSystemTime(new Date(JSON.parse(fs.readFileSync(path.join(H.REPO,'puzzles-today.json'))).today+'T12:00:00Z'));   // today's set, as BUILD/FRONT
 await p.getByRole('link',{name:'Play today’s puzzles'}).click();await p.waitForURL('**/puzzles.html?via=compare');
 expect(phone.errors).toEqual([]);expect(phone.missing).toEqual([]);expect(logged).toEqual([]);
});
// The plain-text line for crawlers (tools/crawler-text.js, #177; SITE.md › Plain text for crawlers): on today's daily
// pages and two old self-contained ones it changes nothing a player sees or tabs to. Each page is drawn as published, and with the pass undone
// (the line taken out; #pid, #modalsub and the footer as in reports/), at 320 and 390 px in light and dark, and the two
// must match pixel for pixel; once loaded, the players' own text must match too.
test('SEO/CRAWLER-TEXT: today\'s puzzle pages look, read and tab exactly as they did before the crawler line',async({browser},testInfo)=>{
 test.skip(!process.env.DN_TEST_ROOT,'Published artifact is checked in the artifact group');
 test.setTimeout(300000);
 const feed=JSON.parse(fs.readFileSync(path.join(H.REPO,'feed.json'),'utf8'));
 const lined=new Map(require('../../crawler-text').entries(feed)),today=[...lined].filter(([,it])=>it.date===feed.today).map(([file])=>file);
 expect(today.length).toBe(Object.keys(require('../../search-meta').TYPES).length);
 // and two of the 39 old self-contained pages (their own players, no engine): they get the line only
 const pages=[...today,...['reports/DP-SWEEP-2026-07-17.html','reports/digi-path-0002.html'].filter(file=>lined.has(file))];
 expect(pages.length).toBe(today.length+2);
 const LINE=/<p class="dn-about" data-dn="about"[^>]*>[\s\S]*?<\/p>/,STATIC=[/(<span id="pid">)([^<]*)/,/(<div class="sub" id="modalsub">)([^<]*)/,/(<footer>)([^<]*)/];
 const look=async(file,html,width,scheme)=>{
  const ctx=await H.newPhone(browser,{width,height:844,scheme,reduced:true}),p=await ctx.newPage(),errors=[];
  // the same "random" numbers for both drawings, so a shuffled board lands the same way
  await ctx.addInitScript(()=>{let s=177;Math.random=()=>(s=(s*16807)%2147483647)/2147483647;});
  await ctx.route('https://dailynoodle.co.uk/'+file,r=>r.fulfill({status:200,contentType:'text/html',body:html}));
  p.on('pageerror',e=>errors.push(e.message));
  // a paused clock: the drawings are compared pixel for pixel, so a running timer must read the same in both
  await p.clock.install({time:new Date(feed.today+'T12:00:00Z')});await p.clock.pauseAt(new Date(feed.today+'T12:00:01Z'));
  await p.goto('https://dailynoodle.co.uk/'+file);await H.wait(p,1500);await p.evaluate(()=>document.fonts.ready);
  const still=()=>p.screenshot({fullPage:true,animations:'disabled',caret:'hide'});
  const shots=[await still()];   // the start screen
  // Tab from the top of the page (in both drawings, so they stay alike), then back out
  await p.keyboard.press('Tab');const tabbedIn=await p.evaluate(()=>{const a=document.activeElement,i=!!(a&&a.closest('.dn-about'));if(a&&a.blur)a.blur();return i;});
  // then the board itself, where #pid lives
  if(await p.locator('#dnPlay').count()){await p.click('#dnPlay');await H.wait(p,800);await p.mouse.move(1,1);shots.push(await still());}
  const facts=await p.evaluate(()=>{
   const line=document.querySelector('.dn-about'),box=line&&line.getBoundingClientRect();
   const about=line?{w:box.width,h:box.height,tab:line.querySelector('a').tabIndex,href:line.querySelector('a').getAttribute('href')}:null;
   if(line)line.style.display='none';
   const text=id=>{const el=document.getElementById(id);return el?el.textContent:null;};
   return {about,text:document.body.innerText.replace(/\s+/g,' ').trim(),pid:text('pid'),modalsub:text('modalsub'),winSub:text('winSub'),wide:document.documentElement.scrollWidth>innerWidth};
  });
  facts.tabbedIn=tabbedIn;facts.screens=shots.length;
  await ctx.close();
  return {shots,facts,errors};
 };
 for(const file of pages){
  const built=fs.readFileSync(path.join(H.REPO,file),'utf8'),source=fs.readFileSync(path.join(ROOT,file),'utf8');
  let before=built.replace(LINE,'');
  for(const re of STATIC){const was=source.match(re);if(was)before=before.replace(re,(m,open)=>open+was[2]);}
  for(const [width,scheme] of [[320,'light'],[390,'light'],[320,'dark'],[390,'dark']]){
   const now=await look(file,built,width,scheme),then=await look(file,before,width,scheme),at=file+' at '+width+' px, '+scheme;
   expect(now.errors,at).toEqual([]);expect(then.errors,at).toEqual([]);
   expect(now.facts.about,at).not.toBeNull();
   expect(now.facts.about.w<=1&&now.facts.about.h<=1,at+': the line is visually hidden').toBe(true);
   expect(now.facts.about.tab,at).toBe(-1);expect(now.facts.tabbedIn,at+': Tab never lands in the line').toBe(false);
   expect(fs.existsSync(path.join(H.REPO,'reports',now.facts.about.href)),at+' '+now.facts.about.href).toBe(true);
   expect(now.facts.wide,at+': no sideways scroll').toBe(false);
   // the grid types' engines (and Tumbler's, a daily from 21 Dec 2026) open on the house start screen; Tangle, Borders, Reckon and the old pages start on their own page
   expect(now.facts.screens,at+': the start screen and the board').toBe(/<script src="\.\.\/engines\/(mini|doku|sweep|path|link|tally|tumbler)\.js">/.test(built)?2:1);
   const {about,...read}=now.facts,{about:none,...was}=then.facts;
   expect(read,at+': the players\' text once loaded').toEqual(was);
   now.shots.forEach((shot,i)=>expect.soft(shot.equals(then.shots[i]),at+', '+['start screen','board'][i]+': drawn pixel for pixel as before').toBe(true));
   if(now.shots.some((shot,i)=>!shot.equals(then.shots[i])))for(const [name,{shots}] of [['published',now],['before',then]])
    for(const [i,shot] of shots.entries())await testInfo.attach(file+'-'+width+'-'+scheme+'-'+i+'-'+name,{body:shot,contentType:'image/png'});
  }
 }
});
// The leagues page, puzzle-leagues.html (#184; SITE.md › Leagues page), as published: one structured-data block naming
// it, in the sitemap, About and the type pages' footers lead to it, and its links to the nine type pages open. How it
// reads at 320 and 390 px in light and dark is LEAGUES-WEB-01 (puzzle-leagues.spec.js), on the source page.
test('SEO/LEAGUES-PAGE: the published leagues page is described for search, in the sitemap, and linked both ways',async({phone})=>{
 test.skip(!process.env.DN_TEST_ROOT,'Published artifact is checked in the artifact group');
 test.setTimeout(90000);
 const {rel}=require('../../guide-pages'),p=phone.p,FILE='puzzle-leagues.html',URL_='https://dailynoodle.co.uk/'+FILE;
 expect(fs.readFileSync(path.join(H.REPO,'sitemap.xml'),'utf8').split('<loc>'+URL_+'</loc>').length-1).toBe(1);
 await goto(phone,FILE);
 const ld=await p.locator('script[type="application/ld+json"]').allTextContents();
 expect(ld.length).toBe(1);const data=JSON.parse(ld[0]);
 expect(data['@type']).toBe('WebPage');expect(data.url).toBe(URL_);expect(data.name).toBe(await p.locator('h1').textContent());
 // a type page's footer leads here, and the page's own link to that type leads back
 await goto(phone,rel('path'));
 await p.locator('footer').getByRole('link',{name:'Leagues for family and friends',exact:true}).click();await p.waitForURL('**/'+FILE);
 await p.locator('main').getByRole('link',{name:'Path',exact:true}).click();await p.waitForURL('**/'+rel('path'));
 await goto(phone,FILE);
 for(const href of await p.locator('main a, footer a').evaluateAll(es=>es.map(e=>e.getAttribute('href')))){
  if(/^(mailto:|https:\/\/)/.test(href))continue;
  expect(fs.existsSync(path.join(H.REPO,href.split(/[?#]/)[0])),href).toBe(true);
 }
 await goto(phone,'about.html');await p.getByRole('link',{name:'How leagues work'}).click();await p.waitForURL('**/'+FILE);
 expect(phone.errors).toEqual([]);expect(phone.missing).toEqual([]);
});
