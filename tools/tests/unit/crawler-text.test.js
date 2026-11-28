'use strict';
// A plain-text line for crawlers on released daily puzzle pages; tools/crawler-text.js (SITE.md › Plain text for crawlers, #177).
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const ROOT=path.resolve(__dirname,'../../..');
const {MODE,entries,label,line,dnLabel,engineLabel,longDate,updateHtml,write}=require('../../crawler-text');
const {puzzleMeta}=require('../../search-meta');
const FEED={today:'2026-11-10',items:[
 {kind:'puzzle',type:'tally',headline:'Tally 15',date:'2026-11-10',path:'reports/tally.html'},
 {kind:'puzzle',type:'sweep',headline:'Sweep 2026-07-17',date:'2026-07-17',path:'reports/DP-SWEEP-2026-07-17.html'},
 {kind:'puzzle',type:'mini',headline:'Mini 123',date:'2026-11-11',path:'reports/mini-future.html'},
 {kind:'puzzle',type:'tilt',headline:'Tilt 3',date:'2026-11-10',path:'reports/tilt.html',badge:'In development'},
 {kind:'puzzle',type:'yarn',headline:'Yarn 1',date:'2026-10-24',path:'reports/yarn.html'},
 {kind:'game',headline:'Paper Planes',date:'2026-10-30',path:'reports/planes.html'},
 {kind:'report',headline:'Rents',date:'2026-11-08',path:'reports/news.html'}
]};
const about=html=>html.match(/<p class="dn-about" data-dn="about"[^>]*>[\s\S]*?<\/p>/g)||[];
const text=html=>about(html)[0].replace(/<[^>]+>/g,'').replace(/&amp;/g,'&');
// A thin engine page, shaped like the real ones (a stale serial in #pid, the build note in the footer).
const page=(type,id,{headline='',extra=''}={})=>'<!doctype html><html lang="en"><head>\n<meta name="dn:headline" content="'+headline+'">\n<title>T</title>\n</head>\n<body class="x">\n'
 +'<div class="meta"><span id="pid">DP·'+type.toUpperCase()+'·0001</span><span id="pband">medium</span></div>\n<main><p>Board</p></main>\n'
 +'<footer>THE DIGI '+type.toUpperCase()+' · SHELL v4 · proved at build &amp; again on load · code, not eye</footer>\n'
 +'<div class="modal" id="modal"><div class="modalcard"><div class="sub" id="modalsub">'+id+' · MEDIUM</div></div></div>\n'+extra
 +'<script>\nwindow.DN_PUZZLE={type:"'+type+'",id:"'+id+'",band:"medium",slots:[{id:"a1"}]};\n</script>\n<script src="../engines/'+type+'.js"></script>\n<script src="../dn-track.js" defer></script>\n</body></html>';

test('CRAWLER-01 only released daily puzzles of a known type get a line: never Lab, held-back, news, game or unknown pages',()=>{
 assert.deepEqual(entries(FEED).map(([file])=>file),['reports/tally.html','reports/DP-SWEEP-2026-07-17.html']);
 assert.equal(MODE,'hidden','stays hidden (no visible change) until Alec picks on #177');
});
test('CRAWLER-02 the line: number, British date, the rules line, the site, and a link to the type page',()=>{
 const [tally,sweep]=entries(FEED).map(([,it])=>it),html=line(tally);
 assert.equal(text(html),'Tally 15, 10 November 2026: Fill the four by four grid with 1 to 4 so no row or column repeats and each cage makes its number. A free daily puzzle from The Daily Noodle. How to play Tally');
 assert.match(html,/<a href="\.\.\/how-to-play\/tally\.html" tabindex="-1">How to play Tally<\/a><\/p>$/,'out of the Tab order while hidden');
 assert.match(html,/style="position:absolute;width:1px;height:1px;[^"]*clip-path:inset\(50%\)/,'visually hidden, out of the layout');
 assert.match(text(line(sweep)),/^Sweep, 17 July 2026: Use the number clues/,'no number in the headline: the name alone');
 assert.equal(longDate('2026-01-05'),'5 January 2026');assert.equal(longDate('soon'),'');
});
test('CRAWLER-03 the line goes straight after <body>; the head and an old self-contained page are otherwise untouched',()=>{
 const it=entries(FEED)[0][1],src=page('tally','DP·TALLY·0015').replace('<script src="../engines/tally.js"></script>','<script>/* its own player */</script>');
 const out=updateHtml(src,it),start=src.indexOf('<body class="x">')+'<body class="x">'.length;
 assert.equal(out.slice(0,start),src.slice(0,start),'head and body tag byte for byte');
 assert.equal(out,src.slice(0,start)+line(it)+src.slice(start),'no engine: the line only (its own player may show its footer)');
});
test('CRAWLER-04 on an engine page the static serial becomes the label the player writes, and the build note goes',()=>{
 const sweep={kind:'puzzle',type:'sweep',headline:'Sweep 135',date:'2026-11-28',path:'reports/s.html'};
 const out=updateHtml(page('sweep','DP·SWEEP·2026-11-28',{headline:'Sweep 0135'}),sweep);
 assert.match(out,/<span id="pid">Sweep 135<\/span>/,'a dated id takes its number from dn:headline, as dnLabel does');
 assert.match(out,/<footer><\/footer>/,'build note emptied, element kept');
 assert.match(out,/<div class="sub" id="modalsub">DP·SWEEP·2026-11-28 · MEDIUM/,'only Path and Tally rewrite #modalsub');
 assert.match(out,/id:"DP·SWEEP·2026-11-28"/,'the puzzle id in the data is never touched');
 const tally=updateHtml(page('tally','DP·TALLY·0035'),{kind:'puzzle',type:'tally',headline:'Tally 35',date:'2026-11-28',path:'reports/t.html'});
 assert.match(tally,/<span id="pid">Tally 35<\/span>/);assert.match(tally,/<div class="sub" id="modalsub">Tally 35 · MEDIUM<\/div>/);
 const path_=updateHtml(page('path','DP·PATH·0133'),{kind:'puzzle',type:'path',headline:'Path 133',date:'2026-11-28',path:'reports/p.html'});
 assert.match(path_,/<span id="pid">Path 133<\/span>/);assert.match(path_,/id="modalsub">Path 133 · MEDIUM</);
 for(const type of ['tangle','borders']){
  const out=updateHtml(page(type,'DP·X·0007'),{kind:'puzzle',type,headline:type[0].toUpperCase()+type.slice(1)+' 7',date:'2026-11-28',path:'reports/x.html'});
  assert.match(out,/<span id="pid">DP·TANGLE·0001|<span id="pid">DP·BORDERS·0001/,type+' writes no #pid, so it is left');assert.match(out,/<footer><\/footer>/,type+' hides its footer');
 }
 const reckon=updateHtml(page('reckon','DP·RECK·0040'),{kind:'puzzle',type:'reckon',headline:'Reckon 40',date:'2026-11-28',path:'reports/r.html'});
 assert.match(reckon,/<footer>THE DIGI RECKON/,'Reckon has no footer rule, so a footer there is left');
 // nothing else in the body changes
 const strip=s=>s.replace(/<p class="dn-about"[\s\S]*?<\/p>/,'').replace(/(<span id="pid">)[^<]*/,'$1').replace(/(id="modalsub">)[^<]*/,'$1').replace(/(<footer>)[^<]*/,'$1');
 assert.equal(strip(tally),strip(page('tally','DP·TALLY·0035')));
});
test('CRAWLER-05 a second run gives the same bytes, and a stale line is replaced, never doubled',()=>{
 const it={kind:'puzzle',type:'mini',headline:'Mini 140',date:'2026-11-28',path:'reports/m.html'};
 const once=updateHtml(page('mini','DP·MINI·0140'),it);
 assert.equal(updateHtml(once,it),once);assert.equal(about(once).length,1);
 const stale=once.replace('Mini 140, 28 November','Mini 139, 27 November');
 assert.equal(updateHtml(stale,it),once);
});
test('CRAWLER-06 anything unexpected is left as it is',()=>{
 const it={kind:'puzzle',type:'mini',headline:'Mini',date:'2026-07-01',path:'reports/m.html'};
 assert.match(updateHtml(page('mini','DP·MINI·X'),it),/<span id="pid">DP·MINI·0001<\/span>/,'no number to show: #pid kept');
 const marked=page('link','DP·LINK·0112').replace(/<footer>[^<]*/,'<footer><b>note</b>');
 assert.match(updateHtml(marked,{kind:'puzzle',type:'link',headline:'Link 112',date:'2026-11-28',path:'reports/l.html'}),/<footer><b>note<\/b><\/footer>/,'a footer with markup in it is left');
 assert.throws(()=>updateHtml('<p>no head</p>',it),/no head and body/);
});
test('CRAWLER-07 the #pid label is exactly what the engines write: their own code, run on every released page',()=>{
 // dnLabel() is one function shared by five engines; run it as written, with the page's dn:headline as its document.
 const sources=['mini','doku','sweep','path','link'].map(t=>fs.readFileSync(path.join(ROOT,'engines',t+'.js'),'utf8').match(/^function dnLabel\(id\)\{.*\}$/m)[0]);
 assert.equal(new Set(sources).size,1,'one dnLabel across the engines');
 const engine=(id,headline)=>vm.runInNewContext(sources[0]+';dnLabel(id)',{id,document:{querySelector:()=>headline?{content:headline}:null}});
 assert.match(fs.readFileSync(path.join(ROOT,'engines/tally.js'),'utf8'),/\$\("pid"\)\.textContent="Tally "\+parseInt\(String\(PUZZLE\.id\)\.split\("·"\)\.pop\(\),10\);/,'Tally writes "Tally " + its number');
 const feed=JSON.parse(fs.readFileSync(path.join(ROOT,'feed.json'),'utf8'));let checked=0;
 for(const [file,it] of entries(feed)){
  const html=fs.readFileSync(path.join(ROOT,file),'utf8');
  if(!new RegExp('<script src="\\.\\./engines/(mini|doku|sweep|path|link|tally)\\.js">').test(html))continue;
  // the id the engine reads (window.DN_PUZZLE, found here as the test harness finds it) and the first dn:headline
  const id=(html.match(/\bid\s*:\s*"(DP·[A-Z]+·[0-9-]+)"/)||[])[1],headline=(html.match(/<meta\s+name="dn:headline"\s+content="([^"]*)"/)||[])[1]||'';
  const want=it.type==='tally'?'Tally '+parseInt(String(id).split('·').pop(),10):engine(id,headline);
  const served=(updateHtml(html,it).match(/<span id="pid">([^<]*)<\/span>/)||[])[1];
  assert.equal(served,want,file);checked++;
 }
 assert.ok(checked>600,'checked '+checked+' released engine pages');
 assert.equal(dnLabel('DP·SWEEP·2026-11-28','Sweep 0135'),engine('DP·SWEEP·2026-11-28','Sweep 0135'));
});
test('CRAWLER-08 write() touches released pages only, and every label is the number the search title uses',t=>{
 const site=fs.mkdtempSync(path.join(os.tmpdir(),'crawler-text-'));t.after(()=>fs.rmSync(site,{recursive:true,force:true}));
 fs.mkdirSync(path.join(site,'reports'));fs.writeFileSync(path.join(site,'feed.json'),JSON.stringify(FEED));
 for(const it of FEED.items)if(it.path!=='reports/DP-SWEEP-2026-07-17.html')fs.writeFileSync(path.join(site,it.path),page(it.type||'x','DP·X·0001'));
 const before=Object.fromEntries(FEED.items.filter(it=>fs.existsSync(path.join(site,it.path))).map(it=>[it.path,fs.readFileSync(path.join(site,it.path),'utf8')]));
 assert.equal(write(site),1,'the held-back file is missing from the site and skipped');
 for(const [file,html] of Object.entries(before))assert.equal(fs.readFileSync(path.join(site,file),'utf8')!==html,file==='reports/tally.html',file);
 const feed=JSON.parse(fs.readFileSync(path.join(ROOT,'feed.json'),'utf8'));
 for(const [,it] of entries(feed))assert.ok(puzzleMeta(it).title.startsWith(label(it)+' '),it.path+': '+label(it)+' vs '+puzzleMeta(it).title);
});
