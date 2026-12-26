'use strict';
// Validate the actual emitted sitemap/HTML, rather than trusting generator output.
const fs=require('node:fs'),path=require('node:path');
const ORIGIN='https://dailynoodle.co.uk';
function attr(tag,name){return tag.match(new RegExp('\\b'+name+'\\s*=\\s*(["\\x27])([\\s\\S]*?)\\1','i'))?.[2]||'';}
function decode(s){return s.replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>');}
function check(site){
 const fail=message=>{throw Error('SEO: '+message);};
 const feed=JSON.parse(fs.readFileSync(path.join(site,'feed.json'),'utf8')),xml=fs.readFileSync(path.join(site,'sitemap.xml'),'utf8');
 const urls=Array.from(xml.matchAll(/<loc>([^<]+)<\/loc>/g),m=>decode(m[1]));
 if(!urls.length)fail('empty sitemap');
 const expected=[''];   // the bare address is the Puzzles front page (22 Nov 2026); puzzles.html is its alternate and is not listed
 if(fs.existsSync(path.join(site,'how-to-play.html')))expected.push('how-to-play.html');
 const guidePages=require('./guide-pages');
 for(const page of [...Object.keys(guidePages.PAGES).map(guidePages.rel),...require('./sitemap').PAGES])if(fs.existsSync(path.join(site,page)))expected.push(page);
 for(const it of feed.items||[])if(!it.badge&&(!feed.today||it.date<=feed.today))expected.push(it.path);
 const wanted=new Set(expected.map(file=>ORIGIN+'/'+file)),seen=new Set(),titles=new Map();
 const crawler=require('./crawler-text'),plain=new Map(crawler.entries(feed));   // released daily puzzles: one plain-text line each (#177)
 for(const loc of urls){
  if(seen.has(loc))fail('duplicate sitemap URL '+loc);seen.add(loc);
  if(!wanted.has(loc))fail('unexpected sitemap URL '+loc);
  const url=new URL(loc);
  if(url.origin!==ORIGIN||url.search||url.hash||url.pathname.includes('..'))fail('unclean sitemap URL '+loc);
  const file=url.pathname==='/'?'index.html':url.pathname.slice(1);
  if(!fs.existsSync(path.join(site,file)))fail('broken sitemap link '+loc);
  const html=fs.readFileSync(path.join(site,file),'utf8'),head=html.match(/<head\b[^>]*>[\s\S]*?<\/head\s*>/i)?.[0];
  if(!head)fail('missing head '+file);
  const tags=head.match(/<meta\b[^>]*>/gi)||[];
  for(const tag of tags)if(/^(robots|googlebot|bingbot)$/i.test(attr(tag,'name'))&&/\bnoindex\b|\bnone\b/i.test(attr(tag,'content')))fail('accidental noindex '+file);
  const titleMatches=Array.from(head.matchAll(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/gi));
  if(titleMatches.length!==1||!titleMatches[0][1].trim())fail('missing/duplicate title '+file);
  const title=decode(titleMatches[0][1]).replace(/\s+/g,' ').trim().toLowerCase();
  if(titles.has(title))fail('duplicate title '+file+' and '+titles.get(title));titles.set(title,file);
  const descriptions=tags.filter(tag=>/^description$/i.test(attr(tag,'name')));
  if(descriptions.length!==1||!decode(attr(descriptions[0],'content')).trim())fail('missing/duplicate description '+file);
  // Structured data: at most one block, valid JSON, naming this page; required on Home, the pages structured-data.js
  // describes from themselves (the leagues page, #184, and the comparison page, #180) and every feed item.
  const blocks=Array.from(head.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi));
  if(blocks.length>1)fail('duplicate structured data '+file);
  if(blocks.length){
   let data;try{data=JSON.parse(blocks[0][1]);}catch(e){fail('structured data is not valid JSON '+file);}
   const nodes=data['@graph']||[data];
   if(data['@context']!=='https://schema.org'||!nodes.some(node=>node.url===loc))fail('structured data does not describe '+file);
  }else if(file==='index.html'||require('./structured-data').SELF.includes(file)||file.startsWith('reports/'))fail('missing structured data '+file);
  const canonicals=(head.match(/<link\b[^>]*>/gi)||[]).filter(tag=>attr(tag,'rel').split(/\s+/).some(s=>/^canonical$/i.test(s)));
  if(canonicals.length!==1||decode(attr(canonicals[0],'href'))!==loc)fail('wrong/duplicate canonical '+file);
  // Crawler line (tools/crawler-text.js): exactly one, in the body, naming the puzzle and linking to its type page.
  if(plain.has(file)){
   const it=plain.get(file),lines=html.slice(html.indexOf(head)+head.length).match(/<p class="dn-about" data-dn="about"[^>]*>[\s\S]*?<\/p>/g)||[];
   if(lines.length!==1||(html.match(/data-dn="about"/g)||[]).length!==1)fail((lines.length?'duplicate':'missing')+' crawler line '+file);
   if(!decode(lines[0].replace(/<[^>]+>/g,'')).startsWith(crawler.label(it)+(crawler.longDate(it.date)?', ':': ')))fail('crawler line does not name the puzzle '+file);
   if(!lines[0].includes('href="../'+guidePages.rel(crawler.typeOf(it))+'"'))fail('crawler line does not link to its type page '+file);
  }
 }
 for(const loc of wanted)if(!seen.has(loc))fail('missing sitemap URL '+loc);
 const robots=fs.readFileSync(path.join(site,'robots.txt'),'utf8');
 if(!robots.includes('Sitemap: '+ORIGIN+'/sitemap.xml')||/Disallow:\s*\/\s*$/mi.test(robots))fail('robots blocks discovery or omits sitemap');
 for(const page of ['index.html','puzzles.html']){   // the bare address and its alternate carry the same cards (22 Nov 2026)
  if(!fs.existsSync(path.join(site,page)))continue;
  const hub=fs.readFileSync(path.join(site,page),'utf8');
  for(const it of feed.items||[])if(it.kind==='puzzle'&&!it.badge&&(!feed.today||it.date<=feed.today)){
   if(!hub.includes('href="'+it.path+'"'))fail('puzzle is absent from initial HTML '+it.path+' ('+page+')');
  }
 }
 if(fs.existsSync(path.join(site,'how-to-play.html'))){
  const guide=fs.readFileSync(path.join(site,'how-to-play.html'),'utf8');
  for(const type of ['mini','doku','sweep','path','link','tangle','borders','reckon','tally','tumbler']){
   const latest=(feed.items||[]).find(it=>it.kind==='puzzle'&&!it.badge&&it.type===type&&it.date===feed.today);
   if(latest&&!guide.includes('href="/'+latest.path+'?via=how-to-play"'))fail('guide has no direct daily link for '+type);
   if(!guide.includes('id="'+type+'"'))fail('missing guide section '+type);
  }
  if(!guide.includes('href="puzzles.html"'))fail('guide has no archive/hub link');
  // Each type has a page of its own, linked from its guide section and carrying one <h1> and today's direct link.
  for(const type of Object.keys(guidePages.PAGES)){
   const rel=guidePages.rel(type);
   if(!fs.existsSync(path.join(site,rel)))fail('missing guide page '+rel);
   if(!guide.includes('href="'+rel+'"'))fail('guide does not link to '+rel);
   const doc=fs.readFileSync(path.join(site,rel),'utf8');
   if((doc.match(/<h1\b/g)||[]).length!==1)fail('guide page needs exactly one h1 '+rel);
   const latest=(feed.items||[]).find(it=>it.kind==='puzzle'&&!it.badge&&it.type===type&&it.date===feed.today);
   if(latest&&!doc.includes('href="/'+latest.path+'?via=how-to-play"'))fail('guide page has no direct daily link '+rel);
  }
 }
 console.log('SEO: '+urls.length+' sitemap pages checked; titles, snippets, canonicals, structured data, indexing and static puzzle links OK');
 return urls.length;
}
module.exports={check};
if(require.main===module)check(path.resolve(process.argv[2]||'_site'));
