'use strict';
/* Gold stars in the guide (4 Dec 2026, Alec): how-to-play.html says what earns a gold star on
   each daily puzzle, in that puzzle's section and in the list under every guide. The targets
   must be dn-core.js GOLD's own, so a threshold changed in one place fails here until the guide
   says the same. */
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('fs'),path=require('path');
const {gold}=require('../../../dn-core');
const HTML=fs.readFileSync(path.resolve(__dirname,'../../../how-to-play.html'),'utf8');
const text=s=>s.replace(/<[^>]*>/g,'').replace(/\s+/g,' ').trim();
// one record per type that is gold at exactly its threshold, and the words its target must use
const AT={
 mini:[{s:40},['0:40','Check','Reveal']],doku:[{s:30},['0:30']],sweep:[{o:'win',s:30},['0:30']],
 path:[{s:20},['0:20']],tally:[{s:60},['1:00']],tumbler:[{s:20},['0:20']],link:[{o:'win',m:0,s:60},['no mistakes','1:00']],
 tangle:[{s:40},['40 points or more']],borders:[{c:10,p:1000},['all ten','Show on map','1,000']],
 reckon:[{p:750},['750 points or more']],
};
const NAME={mini:'Mini',doku:'Doku',sweep:'Sweep',path:'Path',link:'Link',tangle:'Tangle',borders:'Borders',reckon:'Reckon',tally:'Tally',tumbler:'Tumbler'};
function panelLine(type){
 const sec=HTML.match(new RegExp('<section class="guide-panel" id="'+type+'"[\\s\\S]*?</section>'));
 assert.ok(sec,'no section for '+type);
 const m=sec[0].match(/<h3>Gold star<\/h3>\s*<p class="guide-tip guide-gold">([\s\S]*?)<\/p>/);
 return m?text(m[1]):null;
}
function listRows(){
 const block=HTML.match(/<section class="guide-gold-all"[\s\S]*?<\/section>/);
 assert.ok(block,'no Gold stars list under the guides');
 return [...block[0].matchAll(/<div><dt>([^<]+)<\/dt><dd>([\s\S]*?)<\/dd><\/div>/g)].map(m=>[m[1],text(m[2])]);
}

test('GUIDE-GOLD-01: GIVEN each daily guide WHEN its gold line is read THEN it names dn-core GOLD\'s own target',()=>{
 for(const [type,[rec,words]] of Object.entries(AT)){
  assert.ok(gold(type,rec),type+': the record is gold at its threshold');
  const line=panelLine(type);
  assert.ok(line,type+' has a Gold star line');
  for(const w of words)assert.ok(line.toLowerCase().includes(w.toLowerCase()),type+': "'+line+'" says '+w);
  const reason=gold(type,rec),t=reason.match(/\d+:\d\d/);
  if(t)assert.ok(line.includes(t[0]),type+': the guide and the finish sheet ("'+reason+'") use the same time');
 }
});
test('GUIDE-GOLD-02: GIVEN the list under the guides WHEN read THEN it has the dailies (ten from 21 Dec 2026) in pill order, each as its own section says',()=>{
 const rows=listRows(),pills=[...HTML.matchAll(/<a class="chip" href="#(\w+)"/g)].map(m=>m[1]);
 assert.deepEqual(rows.map(r=>r[0]),pills.map(t=>NAME[t]));
 for(const [name,line] of rows)assert.equal(line,panelLine(name.toLowerCase()),name);
});
test('GUIDE-GOLD-03: GIVEN a Lab type or a near miss WHEN judged THEN no gold, as the list says',()=>{
 assert.equal(gold('cryptic',{s:1}),'');
 assert.match(text(HTML.match(/<section class="guide-gold-all"[\s\S]*?<\/section>/)[0]),/Lab trials have no gold stars/);
 for(const [type,[rec]] of Object.entries(AT)){
  const miss=type==='borders'?{c:10,p:950}:type==='tangle'||type==='reckon'?(r=>({...r,[r.p!=null?'p':'s']:(r.p??r.s)-1}))(rec):{...rec,s:rec.s+1};
  assert.equal(gold(type,miss),'',type+' just past its target');
 }
});
