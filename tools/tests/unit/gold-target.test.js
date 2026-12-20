'use strict';
/* The start card's Gold star row (4 Dec 2026, Alec, option C: the rule, no count): dnCore.goldTarget
   says what earns gold in a few words, and must name the same threshold dnCore.gold applies. */
const {test}=require('node:test'),assert=require('node:assert/strict');
const {gold,goldTarget,goldRow}=require('../../../dn-core');
const DAILY=['mini','doku','sweep','path','link','tangle','borders','reckon','tally','tumbler'];   // Tumbler daily from 21 Dec 2026
// a record gold exactly at its threshold, one just past it, and the words the target must use
const AT={
 mini:[{s:40},{s:41},['0:40','no checks or reveals']],doku:[{s:30},{s:31},['0:30']],sweep:[{o:'win',s:30},{o:'win',s:31},['0:30']],
 path:[{s:20},{s:21},['0:20']],tally:[{s:60},{s:61},['1:00']],tumbler:[{s:20},{s:21},['0:20']],link:[{o:'win',m:0,s:60},{o:'win',m:1,s:30},['no mistakes','1:00']],
 tangle:[{s:40},{s:39},['40 points']],borders:[{c:10,p:1000},{c:10,p:950},['all ten','Show on map']],reckon:[{p:750},{p:749},['750 points']],
};
test('GOLD-TARGET-01: GIVEN each daily type WHEN its target is read THEN it names the threshold gold() applies',()=>{
 for(const type of DAILY){
  const [hit,miss,words]=AT[type],t=goldTarget(type);
  assert.ok(gold(type,hit),type+' gold at its threshold');assert.equal(gold(type,miss),'',type+' not gold just past it');
  for(const w of words)assert.ok(t.includes(w),type+': "'+t+'" says '+w);
  const time=gold(type,hit).match(/\d+:\d\d/);if(time)assert.ok(t.includes(time[0]),type+': same time as the finish sheet');
 }
});
test('GOLD-TARGET-02: GIVEN a Lab or unknown type WHEN asked THEN no target and no row',()=>{
 for(const t of ['tilt','redact','cryptic','nope','__proto__','constructor']){assert.equal(goldTarget(t),'',t);assert.equal(goldRow(t),'',t);}
});
test('GOLD-TARGET-03: GIVEN a daily type WHEN the row is built THEN it has the coin, "Gold star" and the target, with a fresh gradient id each time',()=>{
 const a=goldRow('path'),b=goldRow('path');
 assert.match(a,/^<p class="dn-gold-row"><svg [^>]*aria-hidden="true"/);
 assert.ok(a.includes('<span><b>Gold star</b> · under 0:20</span></p>'));
 const id=h=>h.match(/linearGradient id="([^"]+)"/)[1];
 assert.notEqual(id(a),id(b));assert.ok(a.includes('url(#'+id(a)+')'));
});
